export function shownError(caught: unknown, fallback: string): string {
  const raw =
    typeof caught === "string"
      ? caught
      : caught instanceof Error
        ? caught.message
        : fallback;
  return readableError(raw, fallback);
}

export function readableError(raw: string, fallback: string, apiKey = ""): string {
  const parsed = readGoogleMessage(raw);
  const message = parsed ?? (looksLikeErrorBody(raw) ? fallback : raw);
  const redacted = apiKey ? message.split(apiKey).join("[redacted]") : message;
  return redacted.trim().slice(0, 400) || fallback;
}

function readGoogleMessage(raw: string): string | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) {
    return null;
  }
  try {
    return messageFrom(JSON.parse(raw.slice(start, end + 1)));
  } catch {
    return null;
  }
}

function messageFrom(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const record = body as { error?: unknown; message?: unknown };
  const error = record.error;
  if (typeof error === "string" && error.trim()) {
    return error.trim();
  }
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message.trim();
    }
  }
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message.trim();
  }
  return null;
}

function looksLikeErrorBody(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.includes('{"error"');
}
