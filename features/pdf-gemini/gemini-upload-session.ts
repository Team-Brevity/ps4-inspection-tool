import { GeminiRequestError, type GeminiAccess } from "./gemini-config";
import { readableError } from "./readable-error";
import {
  assertDirectUploadUrl,
  requireUploadMime,
  requireUploadOrigin,
  requireUploadSize,
  UploadRejected,
} from "./gemini-direct-upload";

export async function openGeminiUpload(
  access: GeminiAccess,
  input: { size: unknown; mimeType: unknown; origin: string | null },
  fetchImpl: typeof fetch = fetch,
): Promise<{ uploadUrl: string }> {
  let size: number;
  let mimeType: string;
  let origin: string;
  try {
    size = requireUploadSize(input.size);
    mimeType = requireUploadMime(input.mimeType);
    origin = requireUploadOrigin(input.origin);
  } catch (caught) {
    throw rejected(caught);
  }

  const response = await fetchImpl(
    `${access.apiBase}/upload/${access.apiVersion}/files`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(size),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "x-goog-api-key": access.apiKey,
      },
      body: JSON.stringify({
        file: {
          displayName: "inspection.mp4",
          mimeType,
          sizeBytes: String(size),
        },
      }),
    },
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new GeminiRequestError(
      readableError(text, "Could not upload this video.", access.apiKey),
      response.status,
    );
  }

  const uploadUrl = response.headers.get("x-goog-upload-url")?.trim() ?? "";
  try {
    const url = assertDirectUploadUrl(uploadUrl, access.apiKey);
    if (url.host !== new URL(access.apiBase).host) {
      throw new UploadRejected("Gemini did not return an upload URL.", 502);
    }
  } catch (caught) {
    throw rejected(caught);
  }
  return { uploadUrl };
}

function rejected(caught: unknown): GeminiRequestError {
  if (caught instanceof GeminiRequestError) {
    return caught;
  }
  if (caught instanceof UploadRejected) {
    return new GeminiRequestError(caught.message, caught.status);
  }
  return new GeminiRequestError("Could not upload this video.", 502);
}
