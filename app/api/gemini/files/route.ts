import { geminiErrorText, geminiHttpStatus } from "@/features/pdf-gemini/gemini-backoff";
import { readGeminiAccess } from "@/features/pdf-gemini/gemini-config";
import { readableError } from "@/features/pdf-gemini/readable-error";
import { geminiFileName } from "@/features/pdf-gemini/gemini-file-name";
import { createGenAI } from "@/features/pdf-gemini/gemini-client";
import { openGeminiUpload } from "@/features/pdf-gemini/gemini-upload-session";

export const maxDuration = 300;

const TIMEOUT_MS = 300_000;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected a video upload." }, { status: 400 });
  }
  const record =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  try {
    const session = await openGeminiUpload(readGeminiAccess(), {
      size: record.size,
      mimeType: record.mimeType,
      origin: request.headers.get("origin"),
    });
    return Response.json({ uploadUrl: session.uploadUrl });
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
  const accessKey = process.env.API_KEY?.trim() ?? "";
  return Response.json(
    { error: geminiErrorText(caught, fallback, accessKey) },
    { status: geminiHttpStatus(caught) },
  );
}
