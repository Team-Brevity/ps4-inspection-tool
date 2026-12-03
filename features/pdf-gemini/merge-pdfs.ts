import { PDFDocument } from "@cantoo/pdf-lib";

export async function mergePdfs(
  parts: readonly (ArrayBuffer | Uint8Array)[],
): Promise<Uint8Array> {
  if (parts.length === 0) {
    throw new Error("Choose a PDF file.");
  }

  const merged = await PDFDocument.create();
  for (const part of parts) {
    const source = await PDFDocument.load(part);
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) {
      merged.addPage(page);
    }
  }
  return merged.save();
}
