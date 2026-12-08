export class GeminiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiRequestError";
    this.status = status;
  }
}

export const THINKING_LEVELS = ["minimal", "low", "medium", "high"] as const;
export const MEDIA_RESOLUTIONS = ["low", "medium", "high", "ultra_high"] as const;

export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
export type MediaResolution = (typeof MEDIA_RESOLUTIONS)[number];

export type GeminiConfig = {
  apiKey: string;
  model: string;
  apiBase: string;
  apiVersion: string;
  thinkingLevel: ThinkingLevel;
  mediaResolution: MediaResolution;
};

const ACCESS_FIELDS = [
  "API_KEY",
  "API_BASE",
  "API_VERSION",
] as const;

const PDF_FIELDS = [
  ...ACCESS_FIELDS,
  "EXTRACTION_MODEL",
  "THINKING_LEVEL",
  "MEDIA_RESOLUTION",
] as const;

const VIDEO_FIELDS = [
  "VIDEO_MODEL",
  "VIDEO_THINKING_LEVEL",
  "VIDEO_MEDIA_RESOLUTION",
  "VIDEO_MODEL_SMART",
  "VIDEO_THINKING_LEVEL_SMART",
  "VIDEO_MEDIA_RESOLUTION_SMART",
] as const;

export type GeminiAccess = {
  apiKey: string;
  apiBase: string;
  apiVersion: string;
};

export type VideoTierSettings = {
  model: string;
  thinkingLevel: ThinkingLevel;
  mediaResolution: MediaResolution;
};

export type VideoGeminiConfig = GeminiAccess & {
  sharp: VideoTierSettings;
  blurry: VideoTierSettings;
};

export function readGeminiAccess(): GeminiAccess {
  return readAccess(ACCESS_FIELDS);
}

export function readGeminiConfig(): GeminiConfig {
  const access = readAccess(PDF_FIELDS);
  return {
    ...access,
    model: envValue("EXTRACTION_MODEL"),
    thinkingLevel: readThinking("THINKING_LEVEL"),
    mediaResolution: readResolution("MEDIA_RESOLUTION"),
  };
}

export function readVideoGeminiConfig(): VideoGeminiConfig {
  const access = readAccess([...ACCESS_FIELDS, ...VIDEO_FIELDS]);
  return {
    ...access,
    sharp: {
      model: envValue("VIDEO_MODEL"),
      thinkingLevel: readThinking("VIDEO_THINKING_LEVEL"),
      mediaResolution: readResolution("VIDEO_MEDIA_RESOLUTION"),
    },
    blurry: {
      model: envValue("VIDEO_MODEL_SMART"),
      thinkingLevel: readThinking("VIDEO_THINKING_LEVEL_SMART"),
      mediaResolution: readResolution("VIDEO_MEDIA_RESOLUTION_SMART"),
    },
  };
}

export function settingsForVideo(
  config: VideoGeminiConfig,
  isBlurry: boolean,
): VideoTierSettings {
  return isBlurry ? config.blurry : config.sharp;
}

function readAccess(fields: readonly string[]): GeminiAccess {
  const missing = fields.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new GeminiRequestError(`Set ${missing.join(", ")} in .env.`, 500);
  }

  const apiBase = envValue("API_BASE").replace(/\/+$/, "");
  let baseUrl: URL;
  try {
    baseUrl = new URL(apiBase);
  } catch {
    throw new GeminiRequestError("API_BASE must be an https origin.", 500);
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash ||
    baseUrl.pathname !== "/"
  ) {
    throw new GeminiRequestError("API_BASE must be an https origin.", 500);
  }

  const apiVersion = envValue("API_VERSION");
  if (!/^v\d+(?:beta)?$/.test(apiVersion)) {
    throw new GeminiRequestError(
      "API_VERSION must look like v1beta.",
      500,
    );
  }

  return {
    apiKey: envValue("API_KEY"),
    apiBase,
    apiVersion,
  };
}

function readThinking(name: string): ThinkingLevel {
  const value = envValue(name);
  if (!THINKING_LEVELS.includes(value as ThinkingLevel)) {
    throw new GeminiRequestError(
      `${name} must be ${THINKING_LEVELS.join(", ")}.`,
      500,
    );
  }
  return value as ThinkingLevel;
}

function readResolution(name: string): MediaResolution {
  const value = envValue(name);
  if (!MEDIA_RESOLUTIONS.includes(value as MediaResolution)) {
    throw new GeminiRequestError(
      `${name} must be ${MEDIA_RESOLUTIONS.join(", ")}.`,
      500,
    );
  }
  return value as MediaResolution;
}

function envValue(name: string): string {
  return process.env[name]!.trim();
}
