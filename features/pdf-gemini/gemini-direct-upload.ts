import { geminiFileName } from "./gemini-file-name";

export const VIDEO_BYTE_LIMIT = 2 * 1024 * 1024 * 1024;
export const UPLOAD_CHUNK_BYTES = 16 * 1024 * 1024;
export const GEMINI_UPLOAD_HOST = "generativelanguage.googleapis.com";

const CHUNK_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1_000;
const VIDEO_MIME = /^video\/[a-z0-9][a-z0-9.+-]{0,63}$/i;
const UPLOAD_PATH = /^\/upload\/v\d+(?:beta)?\/files$/;
const SECRET_QUERY = new Set(["key", "api_key", "x-goog-api-key"]);

export type UploadedVideo = {
  name: string;
  uri: string;
  mimeType: string;
};

export class UploadRejected extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UploadRejected";
    this.status = status;
  }
}

type SendDeps = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  onProgress?: (ratio: number) => void;
};

export function requireUploadSize(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > VIDEO_BYTE_LIMIT
  ) {
    throw new UploadRejected("Video must be between 1 byte and 2 GB.", 400);
  }
  return value;
}

export function requireUploadMime(value: unknown): string {
  if (typeof value !== "string" || !VIDEO_MIME.test(value)) {
    throw new UploadRejected("Choose a video file.", 400);
  }
  return value.toLowerCase();
}

export function requireUploadOrigin(value: string | null): string {
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new UploadRejected("Could not upload this video.", 400);
  }
  const localhost =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && localhost))
  ) {
    throw new UploadRejected("Could not upload this video.", 400);
  }
  return url.origin;
}

export function assertDirectUploadUrl(value: string, secret = ""): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UploadRejected("Gemini did not return an upload URL.", 502);
  }
  const queryNames = [...url.searchParams.keys()].map((name) => name.toLowerCase());
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.host !== GEMINI_UPLOAD_HOST ||
    !UPLOAD_PATH.test(url.pathname) ||
    queryNames.some((name) => SECRET_QUERY.has(name)) ||
    (secret !== "" && value.includes(secret))
  ) {
    throw new UploadRejected("Gemini did not return an upload URL.", 502);
  }
  return url;
}

export function readUploadedVideo(body: unknown, mimeType: string): UploadedVideo {
  const file =
    body && typeof body === "object" && "file" in body
      ? (body as { file: unknown }).file
      : null;
  const record =
    file && typeof file === "object" ? (file as Record<string, unknown>) : {};
  const name = geminiFileName(record.name);
  const uri = typeof record.uri === "string" ? record.uri : "";
  const type =
    typeof record.mimeType === "string" && record.mimeType
      ? record.mimeType
      : mimeType;
  if (!name || !uri.startsWith("https://")) {
    throw new UploadRejected("Gemini did not return a video file.", 502);
  }
  return { name, uri, mimeType: type };
}

export async function sendBlobToUploadUrl(
  blob: Blob,
  uploadUrl: string,
  mimeType: string,
  deps: SendDeps = {},
): Promise<UploadedVideo> {
  assertDirectUploadUrl(uploadUrl);
  const fetchImpl = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? delay;
  let offset = 0;
  while (offset < blob.size) {
    const end = Math.min(offset + UPLOAD_CHUNK_BYTES, blob.size);
    const bytes = await blob.slice(offset, end).arrayBuffer();
    const command = end >= blob.size ? "upload, finalize" : "upload";
    const response = await postChunk(
      fetchImpl,
      uploadUrl,
      bytes,
      command,
      offset,
      sleep,
      deps.signal,
    );
    const status = response.headers.get("x-goog-upload-status");
    if (end >= blob.size) {
      if (status !== "final") {
        throw new UploadRejected("Could not upload this video.", 502);
      }
      const payload: unknown = await response.json().catch(() => null);
      const uploaded = readUploadedVideo(payload, mimeType);
      deps.onProgress?.(1);
      return uploaded;
    }
    if (status !== "active") {
      throw new UploadRejected("Could not upload this video.", 502);
    }
    await response.arrayBuffer().catch(() => undefined);
    offset = end;
    deps.onProgress?.(offset / blob.size);
  }
  throw new UploadRejected("Could not upload this video.", 502);
}

async function postChunk(
  fetchImpl: typeof fetch,
  uploadUrl: string,
  bytes: ArrayBuffer,
  command: string,
  offset: number,
  sleep: (ms: number) => Promise<void>,
  signal: AbortSignal | undefined,
): Promise<Response> {
  let wait = RETRY_DELAY_MS;
  let last = "Could not upload this video.";
  for (let attempt = 0; attempt < CHUNK_ATTEMPTS; attempt += 1) {
    throwIfAborted(signal);
    try {
      const response = await fetchImpl(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Goog-Upload-Command": command,
          "X-Goog-Upload-Offset": String(offset),
        },
        body: bytes,
        signal,
      });
      if (response.headers.get("x-goog-upload-status") && response.ok) {
        return response;
      }
      last = await uploadFailure(response);
      if (!retryStatus(response.status) && response.headers.get("x-goog-upload-status")) {
        break;
      }
    } catch (caught) {
      if (isAbort(caught)) {
        throw caught;
      }
      last = caught instanceof Error ? caught.message : last;
    }
    if (attempt < CHUNK_ATTEMPTS - 1) {
      await sleep(wait);
      wait *= 2;
    }
  }
  throw new UploadRejected(last, 502);
}

async function uploadFailure(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const body: unknown = JSON.parse(text.slice(start, end + 1));
      const message = messageFrom(body);
      if (message) {
        return message.slice(0, 400);
      }
    } catch {
      // Fall through to the generic upload error.
    }
  }
  return "Could not upload this video.";
}

function messageFrom(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const error = (body as { error?: unknown }).error;
  if (typeof error === "string" && error.trim()) {
    return error.trim();
  }
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message.trim();
    }
  }
  return null;
}

function retryStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function throwIfAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) {
    throw abortError();
  }
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "AbortError";
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
