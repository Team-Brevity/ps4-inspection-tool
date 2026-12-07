import { geminiErrorText, geminiHttpStatus } from "@/features/pdf-gemini/gemini-backoff";
import { GeminiRequestError, readGeminiAccess } from "@/features/pdf-gemini/gemini-config";
import { readableError } from "@/features/pdf-gemini/readable-error";
import { geminiFileName } from "@/features/pdf-gemini/gemini-file-name";
import { createGenAI } from "@/features/pdf-gemini/gemini-client";

export const maxDuration = 300;

const VIDEO_BYTE_LIMIT = 2 * 1024 * 1024 * 1024;
const TIMEOUT_MS = 300_000;

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected a video upload." }, { status: 400 });
  }

  const entry = form.get("file");
  if (!(entry instanceof File)) {
    return Response.json({ error: "Choose a video file." }, { status: 400 });
  }
  if (entry.size === 0 || entry.size > VIDEO_BYTE_LIMIT) {
    return Response.json(
      { error: "Video must be between 1 byte and 2 GB." },
      { status: 400 },
    );
  }

  const mimeType = entry.type || "video/mp4";
  try {
    const access = readGeminiAccess();
    const ai = createGenAI(access, TIMEOUT_MS);
    const uploaded = await ai.files.upload({
      file: new Blob([await entry.arrayBuffer()], { type: mimeType }),
      config: { mimeType },
    });
    const name = geminiFileName(uploaded.name);
    if (!name || !uploaded.uri) {
      throw new GeminiRequestError("Gemini did not return a video file.", 502);
    }
    return Response.json({
      name,
      uri: uploaded.uri,
      mimeType: uploaded.mimeType || mimeType,
      state: uploaded.state ?? "PROCESSING",
    });
  } catch (caught) {
    return geminiFailure(caught, "Could not upload this video.");
  }
}

export async function GET(request: Request) {
  const name = geminiFileName(new URL(request.url).searchParams.get("name"));
  if (!name) {
    return Response.json({ error: "Choose an uploaded video." }, { status: 400 });
  }
  try {
    const access = readGeminiAccess();
    const ai = createGenAI(access, TIMEOUT_MS);
    const file = await ai.files.get({ name });
    return Response.json({
      state: file.state ?? "STATE_UNSPECIFIED",
      error: file.error?.message
        ? readableError(file.error.message, "The video failed to process.")
        : null,
    });
  } catch (caught) {
    return geminiFailure(caught, "Could not check this video.");
  }
}

export async function DELETE(request: Request) {
  const name = geminiFileName(new URL(request.url).searchParams.get("name"));
  if (!name) {
    return Response.json({ error: "Choose an uploaded video." }, { status: 400 });
  }
  try {
    const access = readGeminiAccess();
    const ai = createGenAI(access, TIMEOUT_MS);
    await ai.files.delete({ name });
    return Response.json({ ok: true });
  } catch (caught) {
    return geminiFailure(caught, "Could not delete the previous video.");
  }
}

function geminiFailure(caught: unknown, fallback: string) {
  const accessKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  return Response.json(
    { error: geminiErrorText(caught, fallback, accessKey) },
    { status: geminiHttpStatus(caught) },
  );
}
