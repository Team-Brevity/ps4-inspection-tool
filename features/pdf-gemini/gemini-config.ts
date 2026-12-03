export class GeminiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiRequestError";
    this.status = status;
  }
}

export const THINKING_LEVEL = "minimal" as const;
export const MEDIA_RESOLUTION = "medium" as const;

export type ThinkingLevel = "minimal" | "low" | "medium" | "high";
export type MediaResolution = "low" | "medium" | "high" | "ultra_high";

export type GeminiConfig = {
  apiKey: string;
  model: string;
  apiBase: string;
  apiVersion: string;
  thinkingLevel: ThinkingLevel;
  mediaResolution: MediaResolution;
};

const FIELDS = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_API_BASE",
  "GEMINI_API_VERSION",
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
    thinkingLevel: THINKING_LEVEL,
    mediaResolution: MEDIA_RESOLUTION,
  };
}
