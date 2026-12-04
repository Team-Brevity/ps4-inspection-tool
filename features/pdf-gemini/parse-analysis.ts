export class AnalysisParseError extends Error {
  readonly raw: string;

  constructor(message: string, raw: string) {
    super(message);
    this.name = "AnalysisParseError";
    this.raw = raw;
  }
}

export type MatchesDrawing = true | false | "uncertain" | "unlisted";

export type AnalysisReason = {
  timestamp: string;
  seconds: number;
  searchWindow: string;
  reason: string;
  matchesDrawing: MatchesDrawing;
};

export type AnalysisComponent = {
  id: string;
  reasons: AnalysisReason[];
};

const TIMESTAMP = /^(\d+):([0-5]\d)$/;

export function timestampSeconds(value: string): number | null {
  const match = TIMESTAMP.exec(value);
  if (!match) {
    return null;
  }
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  return minutes * 60 + seconds;
}

export function matchesDrawingLabel(value: MatchesDrawing): string {
  if (value === true) {
    return "Matches drawing";
  }
  if (value === false) {
    return "Does not match drawing";
  }
  if (value === "uncertain") {
    return "Uncertain";
  }
  return "Not on drawing";
}

export function parseAnalysis(text: string): AnalysisComponent[] {
  const source = unwrapFence(text.trim());
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new AnalysisParseError("Gemini did not return JSON.", text);
  }

  try {
    return readAnalysis(value);
  } catch (caught) {
    const message =
      caught instanceof Error
        ? caught.message
        : "Gemini did not return the analysis object.";
    throw new AnalysisParseError(message, text);
  }
}

function unwrapFence(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  return match ? match[1].trim() : text;
}

function readAnalysis(value: unknown): AnalysisComponent[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Gemini did not return the analysis object.");
  }
  const record = value as Record<string, unknown>;
  return Object.keys(record).map((id) => ({
    id,
    reasons: readReasons(record[id]),
  }));
}

function readReasons(value: unknown): AnalysisReason[] {
  if (!Array.isArray(value)) {
    throw new Error("A component is not a list of observations.");
  }
  const reasons: AnalysisReason[] = [];
  for (const item of value) {
    const reason = readReason(item);
    if (reason) {
      reasons.push(reason);
    }
  }
  return reasons;
}

function readReason(value: unknown): AnalysisReason | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.timestamp !== "string" || typeof record.reason !== "string") {
    return null;
  }
  if (typeof record.search_window !== "string" || record.reason.trim() === "") {
    return null;
  }
  const seconds = timestampSeconds(record.timestamp);
  const searchSeconds = timestampSeconds(record.search_window);
  const matchesDrawing = readMatchesDrawing(record.matches_drawing);
  if (seconds === null || searchSeconds === null || !matchesDrawing) {
    return null;
  }
  return {
    timestamp: record.timestamp,
    seconds,
    searchWindow: record.search_window,
    reason: record.reason,
    matchesDrawing: matchesDrawing.value,
  };
}

function readMatchesDrawing(
  value: unknown,
): { value: MatchesDrawing } | null {
  if (value === true || value === false) {
    return { value };
  }
  if (value === "uncertain" || value === "unlisted") {
    return { value };
  }
  return null;
}
