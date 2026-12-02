import {
  GeminiRequestError,
  readGeminiConfig,
  type GeminiConfig,
} from "./gemini-config";

const PDF_MIME = "application/pdf";
const POLL_INTERVAL_MS = 2000;
const POLL_DEADLINE_MS = 90_000;

type GeminiFile = {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: unknown;
};

export async function sendPdfToGemini(bytes: ArrayBuffer, displayName: string) {
  const config = readGeminiConfig();
  let fileName: string | null = null;

  try {
    const uploaded = await uploadPdf(config, bytes, displayName);
    if (!uploaded.name || !/^files\/[A-Za-z0-9._-]+$/.test(uploaded.name)) {
      throw new GeminiRequestError("Gemini returned an unexpected file.", 502);
    }
    fileName = uploaded.name;

    const ready =
      fileState(uploaded.state) === "ACTIVE" && uploaded.uri
        ? uploaded
        : await waitUntilActive(config, uploaded.name);
    if (!ready.uri) {
      throw new GeminiRequestError("Gemini returned an unexpected file.", 502);
    }
    assertFileUri(config, ready.uri);

    return await createInteraction(config, ready.uri, ready.mimeType ?? PDF_MIME);
  } finally {
    if (fileName) {
      await deleteFile(config, fileName);
    }
  }
}

async function uploadPdf(
  config: GeminiConfig,
  bytes: ArrayBuffer,
  displayName: string,
): Promise<GeminiFile> {
  const start = await fetch(
    `${config.apiBase}/upload/${config.apiVersion}/files`,
    {
      method: "POST",
      cache: "no-store",
      headers: {
        "x-goog-api-key": config.apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
        "X-Goog-Upload-Header-Content-Type": PDF_MIME,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!start.ok) {
    throw new GeminiRequestError(await googleError(start, config.apiKey), start.status);
  }

  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new GeminiRequestError("Gemini did not accept the upload.", 502);
  }
  assertSameOrigin(config, uploadUrl, "Gemini did not accept the upload.");

  const uploaded = await fetch(uploadUrl, {
    method: "POST",
    cache: "no-store",
    headers: {
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Blob([bytes]),
    signal: AbortSignal.timeout(120_000),
  });
  if (!uploaded.ok) {
    throw new GeminiRequestError(
      await googleError(uploaded, config.apiKey),
      uploaded.status,
    );
  }

  const file = asFile(await uploaded.json());
  if (!file) {
    throw new GeminiRequestError("Gemini did not accept the upload.", 502);
  }
  return file;
}

async function waitUntilActive(config: GeminiConfig, name: string) {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  while (Date.now() < deadline) {
    await delay(POLL_INTERVAL_MS);
    const file = await getFile(config, name);
    const state = fileState(file.state);
    if (state === "FAILED") {
      throw new GeminiRequestError("Gemini could not accept this PDF.", 502);
    }
    if (state === "ACTIVE") {
      return file;
    }
  }
  throw new GeminiRequestError("Gemini is still processing this PDF.", 504);
}

async function getFile(config: GeminiConfig, name: string): Promise<GeminiFile> {
  const response = await fetch(`${config.apiBase}/${config.apiVersion}/${name}`, {
    cache: "no-store",
    headers: { "x-goog-api-key": config.apiKey },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new GeminiRequestError(
      await googleError(response, config.apiKey),
      response.status,
    );
  }
  const file = asFile(await response.json());
  if (!file) {
    throw new GeminiRequestError("Gemini returned an unexpected file.", 502);
  }
  return file;
}

async function createInteraction(
  config: GeminiConfig,
  uri: string,
  mimeType: string,
) {
  const response = await fetch(
    `${config.apiBase}/${config.apiVersion}/interactions`,
    {
      method: "POST",
      cache: "no-store",
      headers: {
        "x-goog-api-key": config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        input: [
          { type: "document", uri, mime_type: mimeType },
          { type: "text", text: config.prompt },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  if (!response.ok) {
    throw new GeminiRequestError(
      await googleError(response, config.apiKey),
      response.status,
    );
  }

  const body: unknown = await response.json();
  const text = interactionText(body);
  if (!text) {
    throw new GeminiRequestError("Gemini returned no text.", 502);
  }
  return text;
}

async function deleteFile(config: GeminiConfig, name: string) {
  try {
    await fetch(`${config.apiBase}/${config.apiVersion}/${name}`, {
      method: "DELETE",
      cache: "no-store",
      headers: { "x-goog-api-key": config.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // The file expires on its own. A failed delete must not hide the reply.
  }
}

function asFile(body: unknown): GeminiFile | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const record = body as Record<string, unknown>;
  const source =
    record.file && typeof record.file === "object"
      ? (record.file as Record<string, unknown>)
      : record;
  const name = typeof source.name === "string" ? source.name : undefined;
  const uri = typeof source.uri === "string" ? source.uri : undefined;
  const mimeType =
    typeof source.mimeType === "string"
      ? source.mimeType
      : typeof source.mime_type === "string"
        ? source.mime_type
        : undefined;
  if (!name && !uri) {
    return null;
  }
  return { name, uri, mimeType, state: source.state };
}

function fileState(state: unknown): string | null {
  if (typeof state === "string") {
    return state;
  }
  if (state && typeof state === "object" && "name" in state) {
    const name = (state as { name?: unknown }).name;
    return typeof name === "string" ? name : null;
  }
  return null;
}

function assertSameOrigin(config: GeminiConfig, value: string, message: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new GeminiRequestError(message, 502);
  }
  if (url.protocol !== "https:" || url.host !== new URL(config.apiBase).host) {
    throw new GeminiRequestError(message, 502);
  }
}

function assertFileUri(config: GeminiConfig, uri: string) {
  assertSameOrigin(config, uri, "Gemini returned an unexpected file address.");
  if (!new URL(uri).pathname.includes("/files/")) {
    throw new GeminiRequestError("Gemini returned an unexpected file address.", 502);
  }
}

function interactionText(body: unknown): string {
  if (!body || typeof body !== "object") {
    return "";
  }
  const record = body as Record<string, unknown>;
  const status = typeof record.status === "string" ? record.status : "";
  if (status === "failed" || status === "FAILED") {
    throw new GeminiRequestError("Gemini could not read this PDF.", 502);
  }
  return (
    collectText(record.outputs) ||
    collectText(record.steps) ||
    (typeof record.output_text === "string" ? record.output_text.trim() : "")
  );
}

function collectText(value: unknown): string {
  const parts: string[] = [];
  walk(value, parts);
  return parts.join("\n").trim();
}

function walk(value: unknown, parts: string[]) {
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, parts);
    }
    return;
  }
  const record = value as Record<string, unknown>;
  if (record.type === "text" && typeof record.text === "string") {
    parts.push(record.text);
  }
  if (Array.isArray(record.content)) {
    walk(record.content, parts);
  }
  if (Array.isArray(record.outputs)) {
    walk(record.outputs, parts);
  }
}

async function googleError(response: Response, apiKey: string) {
  const fallback = `Gemini request failed (${response.status}).`;
  try {
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") {
      return fallback;
    }
    const error = (body as { error?: { message?: unknown } }).error;
    if (typeof error?.message === "string" && error.message.trim()) {
      return error.message.split(apiKey).join("[redacted]").slice(0, 400);
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function delay(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
