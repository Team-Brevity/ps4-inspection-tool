import { GeminiRequestError, readGeminiConfig, type GeminiConfig } from "./gemini-config";

const PDF_MIME = "application/pdf";

export const USER_PROMPT =
  "Follow the system instruction and return only the JSON object.";

type SendDeps = {
  config?: GeminiConfig;
  fetchImpl?: typeof fetch;
};

export async function sendPdfToGemini(
  bytes: Uint8Array,
  systemPrompt: string,
  deps: SendDeps = {},
): Promise<string> {
  const prompt = requireSystemPrompt(systemPrompt);
  const config = deps.config ?? readGeminiConfig();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const response = await fetchImpl(
    `${config.apiBase}/${config.apiVersion}/interactions`,
    {
      method: "POST",
      cache: "no-store",
      headers: {
        "x-goog-api-key": config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        store: false,
        generation_config: {
          thinking_level: config.thinkingLevel,
        },
        system_instruction: prompt,
        input: [
          {
            type: "document",
            data: bytesToBase64(bytes),
            mime_type: PDF_MIME,
            resolution: config.mediaResolution,
          },
          { type: "text", text: USER_PROMPT },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  if (!response.ok) {
    throw new GeminiRequestError(
      await googleError(response, config.apiKey),
      response.status,
    );
  }

  const body: unknown = await response.json();
  const text = interactionText(body);
  if (!text) {
    throw new GeminiRequestError("Gemini returned no text.", 502);
  }
  return text;
}

export function requireSystemPrompt(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new GeminiRequestError(
      "Write the system prompt in prompts/extract-component.md.",
      500,
    );
  }
  return trimmed;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    const slice = bytes.subarray(index, index + size);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function interactionText(body: unknown): string {
  if (!body || typeof body !== "object") {
    return "";
  }
  const record = body as Record<string, unknown>;
  const status = typeof record.status === "string" ? record.status : "";
  if (status === "failed" || status === "FAILED") {
    throw new GeminiRequestError("Gemini could not read this PDF.", 502);
  }
  return (
    collectText(record.outputs) ||
    collectText(record.steps) ||
    (typeof record.output_text === "string" ? record.output_text.trim() : "")
  );
}

function collectText(value: unknown): string {
  const parts: string[] = [];
  walk(value, parts);
  return parts.join("\n").trim();
}

function walk(value: unknown, parts: string[]) {
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, parts);
    }
    return;
  }
  const record = value as Record<string, unknown>;
  if (record.type === "text" && typeof record.text === "string") {
    parts.push(record.text);
  }
  if (Array.isArray(record.content)) {
    walk(record.content, parts);
  }
  if (Array.isArray(record.outputs)) {
    walk(record.outputs, parts);
  }
}

async function googleError(response: Response, apiKey: string) {
  const fallback = `Gemini request failed (${response.status}).`;
  try {
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") {
      return fallback;
    }
    const error = (body as { error?: { message?: unknown } }).error;
    if (typeof error?.message === "string" && error.message.trim()) {
      return error.message.split(apiKey).join("[redacted]").slice(0, 400);
    }
  } catch {
    return fallback;
  }
  return fallback;
}
