import {
  AnalysisParseError,
  parseAnalysis,
  type AnalysisReason,
} from "./parse-analysis";
import type { CapturedExtraction } from "./render-extraction";

export function captureForComponent(
  captured: CapturedExtraction,
  componentId: string,
): CapturedExtraction {
  const id = componentId.trim();
  return {
    ...captured,
    drawings: captured.drawings.filter((image) => (image.name ?? "").trim() === id),
    details: captured.details.filter((image) =>
      (image.components ?? []).some((name) => name.trim() === id),
    ),
  };
}

export function replaceComponentAnalysis(
  current: string,
  componentId: string,
  next: string,
): string {
  const id = componentId.trim();
  const existing = readObject(current);
  if (!id || !Object.prototype.hasOwnProperty.call(existing, id)) {
    throw new AnalysisParseError("That component is not in the analysis.", current);
  }
  const incoming = readObject(next);
  const raw = componentValue(incoming, id, next);
  const parsed = parseAnalysis(JSON.stringify({ [id]: raw }));
  const component = parsed[0];
  if (!component || component.id !== id) {
    throw new AnalysisParseError("Gemini did not return this component.", next);
  }
  existing[id] = component.reasons.map(reasonToWire);
  return JSON.stringify(existing);
}

function reasonToWire(reason: AnalysisReason) {
  return {
    timestamp: reason.timestamp,
    search_window: reason.searchWindow,
    reason: reason.reason,
    matches_drawing: reason.matchesDrawing,
  };
}

function componentValue(
  record: Record<string, unknown>,
  id: string,
  raw: string,
): unknown {
  if (Object.prototype.hasOwnProperty.call(record, id)) {
    return record[id];
  }
  const keys = Object.keys(record);
  const only = keys[0];
  if (keys.length === 1 && only !== undefined) {
    return record[only];
  }
  throw new AnalysisParseError("Gemini did not return this component.", raw);
}

function readObject(text: string): Record<string, unknown> {
  const source = unwrap(text.trim());
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new AnalysisParseError("Gemini did not return JSON.", text);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AnalysisParseError("Gemini did not return the analysis object.", text);
  }
  return value as Record<string, unknown>;
}

function unwrap(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  return match ? match[1].trim() : text;
}
