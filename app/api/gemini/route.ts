import { GeminiRequestError } from "@/features/pdf-gemini/gemini-config";
import { sendPdfToGemini } from "@/features/pdf-gemini/send-pdf";

export const maxDuration = 120;

const PDF_BYTE_LIMIT = 50 * 1024 * 1024;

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

  const bytes = await entry.arrayBuffer();
  if (!isPdf(entry, new Uint8Array(bytes))) {
    return Response.json({ error: "Choose a PDF file." }, { status: 400 });
  }

  try {
    const text = await sendPdfToGemini(bytes, displayName(entry.name));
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

function isPdf(file: File, bytes: Uint8Array) {
  const namedPdf = /\.pdf$/i.test(file.name);
  const typedPdf = file.type === "application/pdf" || file.type === "";
  if (!namedPdf && file.type !== "application/pdf") {
    return false;
  }
  if (namedPdf && !typedPdf && file.type !== "application/octet-stream") {
    return false;
  }
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function displayName(fileName: string) {
  const base = fileName.split(/[/\\]/).pop() ?? "document.pdf";
  const cleaned = base.replace(/[^\w.\- ()]+/g, "").slice(0, 120);
  return cleaned || "document.pdf";
}
