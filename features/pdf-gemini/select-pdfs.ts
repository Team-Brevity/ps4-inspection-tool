export const PDF_FILE_LIMIT = 10;

export type PdfAddError = "limit" | "type";

export type PdfAddResult<T> = {
  files: T[];
  error: PdfAddError | null;
};

export function addPdfFiles<T>(
  current: readonly T[],
  incoming: readonly T[],
  isPdf: (file: T) => boolean,
): PdfAddResult<T> {
  const valid = incoming.filter(isPdf);
  if (valid.length === 0) {
    return {
      files: [...current],
      error: incoming.length > 0 ? "type" : null,
    };
  }

  const room = PDF_FILE_LIMIT - current.length;
  if (room <= 0) {
    return { files: [...current], error: "limit" };
  }

  return {
    files: [...current, ...valid.slice(0, room)],
    error: valid.length > room ? "limit" : null,
  };
}

export function removePdfFile<T>(files: readonly T[], index: number): T[] {
  return files.filter((_, itemIndex) => itemIndex !== index);
}

export function attachmentsChanged<T>(
  before: readonly T[],
  after: readonly T[],
): boolean {
  return (
    before.length !== after.length ||
    after.some((file, index) => file !== before[index])
  );
}

export function isPdfFile(file: { name: string; type: string }): boolean {
  if (file.type === "application/pdf") {
    return true;
  }
  return /\.pdf$/i.test(file.name);
}
