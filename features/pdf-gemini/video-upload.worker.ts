import { shownError } from "./readable-error";
import {
  sendBlobToUploadUrl,
  UploadRejected,
} from "./gemini-direct-upload";
import type {
  VideoUploadFailure,
  VideoUploadRequest,
  VideoUploadResponse,
} from "./video-upload-message";

type WorkerScope = {
  onmessage: ((event: MessageEvent<VideoUploadRequest>) => void) | null;
  postMessage(message: VideoUploadResponse): void;
};

const scope = globalThis as unknown as WorkerScope;
let controller = new AbortController();

scope.onmessage = (event: MessageEvent<VideoUploadRequest>) => {
  if (event.data.type === "cancel") {
    controller.abort();
    return;
  }
  controller = new AbortController();
  const signal = controller.signal;
  void run(event.data.blob, event.data.mimeType, signal)
    .then((file) => {
      if (signal.aborted) {
        return;
      }
      scope.postMessage({ ok: true, file });
    })
    .catch((caught: unknown) => {
      if (signal.aborted || isAbort(caught)) {
        const aborted: VideoUploadFailure = {
          ok: false,
          aborted: true,
          error: "Aborted",
        };
        scope.postMessage(aborted);
        return;
      }
      const failure: VideoUploadFailure = {
        ok: false,
        error: shownError(caught, "Could not upload this video."),
      };
      scope.postMessage(failure);
    });
};

async function run(blob: Blob, mimeType: string, signal: AbortSignal) {
  const response = await fetch("/api/gemini/files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ size: blob.size, mimeType }),
    signal,
  });
  const payload: unknown = await response.json().catch(() => null);
  const record =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  if (!response.ok || typeof record.uploadUrl !== "string") {
    const error = typeof record.error === "string" ? record.error : null;
    throw new UploadRejected(
      shownError(error, "Could not upload this video."),
      response.status || 502,
    );
  }
  return sendBlobToUploadUrl(blob, record.uploadUrl, mimeType, {
    signal,
    onProgress: (ratio) => {
      scope.postMessage({ type: "progress", ratio });
    },
  });
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "AbortError";
}
