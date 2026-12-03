import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { GeminiRequestError } from "@/features/pdf-gemini/gemini-config";
import { PDF_BYTE_LIMIT, pdfUploadError } from "@/features/pdf-gemini/pdf-upload";
import { sendPdfToGemini } from "@/features/pdf-gemini/send-pdf";

export const maxDuration = 120;

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected a PDF upload." }, { status: 400 });
  }

  const entry = form.get("file");
  if (!(entry instanceof File)) {
    return Response.json({ error: "Choose a PDF file." }, { status: 400 });
  }
  if (entry.size === 0 || entry.size > PDF_BYTE_LIMIT) {
    return Response.json(
      { error: "PDF must be between 1 byte and 50 MB." },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await entry.arrayBuffer());
  const error = pdfUploadError(
    { name: entry.name, type: entry.type, size: entry.size },
    bytes,
  );
  if (error) {
    return Response.json({ error }, { status: 400 });
  }

  try {
    const text = await sendPdfToGemini(bytes, await readSystemPrompt());
    return Response.json({ text });
  } catch (caught) {
    if (caught instanceof GeminiRequestError) {
      const status = caught.status >= 400 && caught.status <= 599 ? caught.status : 502;
      return Response.json({ error: caught.message }, { status });
    }
    return Response.json(
      { error: "Could not send this PDF to Gemini." },
      { status: 502 },
    );
  }
}

async function readSystemPrompt() {
  try {
    return await readFile(
      join(process.cwd(), "prompts", "extract-component.md"),
      "utf8",
    );
  } catch {
    throw new GeminiRequestError(
      "Write the system prompt in prompts/extract-component.md.",
      500,
    );
  }
}
