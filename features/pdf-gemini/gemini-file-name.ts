const FILE_NAME = /^files\/[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

export function geminiFileName(value: unknown): string | null {
  if (typeof value !== "string" || !FILE_NAME.test(value)) {
    return null;
  }
  return value;
}
