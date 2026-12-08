import type { UploadedVideo } from "./gemini-direct-upload";
import { shownError } from "./readable-error";
import type { UploadAttempt } from "./video-upload";
import type { VideoUploadResponse } from "./video-upload-message";

export function uploadInspectionVideo(
  blob: Blob,
  mimeType: string,
  signal: AbortSignal,
  onProgress?: (ratio: number) => void,
): Promise<UploadAttempt> {
  if (signal.aborted) {
    return Promise.reject(abortError());
  }
  const task = startWorker(blob, mimeType || "video/mp4", onProgress);
  const onAbort = () => task.stop();
  signal.addEventListener("abort", onAbort, { once: true });
  return task.done.then(
    (file) => {
      signal.removeEventListener("abort", onAbort);
      return { ok: true, file };
    },
    (caught: unknown) => {
      signal.removeEventListener("abort", onAbort);
      if (isAbort(caught) || signal.aborted) {
        throw isAbort(caught) ? caught : abortError();
      }
      return {
        ok: false,
        name: null,
        error: shownError(caught, "Could not upload this video."),
      };
    },
  );
}

function startWorker(
  blob: Blob,
  mimeType: string,
  onProgress?: (ratio: number) => void,
) {
  const worker = new Worker(
    new URL("./video-upload.worker.ts", import.meta.url),
    { type: "module" },
  );
  let settled = false;
  let rejectDone: (error: Error) => void = () => {};

  const done = new Promise<UploadedVideo>(
    (resolve, reject) => {
      rejectDone = reject;
      worker.onmessage = (event: MessageEvent<VideoUploadResponse>) => {
        const message = event.data;
        if ("type" in message) {
          onProgress?.(message.ratio);
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        worker.terminate();
        if (!message.ok) {
          reject(message.aborted ? abortError() : new Error(message.error));
          return;
        }
        resolve(message.file);
      };
      worker.onerror = () => {
        if (settled) {
          return;
        }
        settled = true;
        worker.terminate();
        reject(new Error("Could not upload this video."));
      };
      worker.postMessage({ type: "start", blob, mimeType });
    },
  );

  return {
    done,
    stop() {
      if (settled) {
        return;
      }
      settled = true;
      worker.postMessage({ type: "cancel" });
      worker.terminate();
      rejectDone(abortError());
    },
  };
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "AbortError";
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}
