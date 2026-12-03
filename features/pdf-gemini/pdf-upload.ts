export const PDF_BYTE_LIMIT = 50 * 1024 * 1024;

export type PdfUploadEntry = {
  name: string;
  type: string;
  size: number;
};

export function pdfUploadError(
  entry: PdfUploadEntry | null,
  bytes: Uint8Array | null,
): string | null {
  if (!entry) {
    return "Choose a PDF file.";
  }
  if (entry.size === 0 || entry.size > PDF_BYTE_LIMIT) {
    return "PDF must be between 1 byte and 50 MB.";
  }
  if (!bytes || !isPdf(entry, bytes)) {
    return "Choose a PDF file.";
  }
  return null;
}

function isPdf(file: PdfUploadEntry, bytes: Uint8Array) {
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
