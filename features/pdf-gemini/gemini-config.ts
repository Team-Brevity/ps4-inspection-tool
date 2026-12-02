export class GeminiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiRequestError";
    this.status = status;
  }
}

export type GeminiConfig = {
  apiKey: string;
  model: string;
  apiBase: string;
  apiVersion: string;
  prompt: string;
};

const FIELDS = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_API_BASE",
  "GEMINI_API_VERSION",
  "GEMINI_PROMPT",
] as const;

export function readGeminiConfig(): GeminiConfig {
  const missing = FIELDS.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new GeminiRequestError(`Set ${missing.join(", ")} in .env.`, 500);
  }

  const apiBase = process.env.GEMINI_API_BASE!.trim().replace(/\/+$/, "");
  let baseUrl: URL;
  try {
    baseUrl = new URL(apiBase);
  } catch {
    throw new GeminiRequestError("GEMINI_API_BASE must be an https origin.", 500);
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash ||
    baseUrl.pathname !== "/"
  ) {
    throw new GeminiRequestError("GEMINI_API_BASE must be an https origin.", 500);
  }

  const apiVersion = process.env.GEMINI_API_VERSION!.trim();
  if (!/^v\d+(?:beta)?$/.test(apiVersion)) {
    throw new GeminiRequestError(
      "GEMINI_API_VERSION must look like v1beta.",
      500,
    );
  }

  return {
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    model: process.env.GEMINI_MODEL!.trim(),
    apiBase,
    apiVersion,
    prompt: process.env.GEMINI_PROMPT!.trim(),
  };
}
