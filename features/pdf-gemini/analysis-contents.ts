import {
  createPartFromBase64,
  createPartFromUri,
  PartMediaResolutionLevel,
  ThinkingLevel,
  type Part,
} from "@google/genai";
import type { AnalysisPiece } from "./analysis-pieces";
import type { MediaResolution, ThinkingLevel as AppThinkingLevel } from "./gemini-config";

export function sdkThinkingLevel(level: AppThinkingLevel): ThinkingLevel {
  switch (level) {
    case "minimal":
      return ThinkingLevel.MINIMAL;
    case "low":
      return ThinkingLevel.LOW;
    case "medium":
      return ThinkingLevel.MEDIUM;
    case "high":
      return ThinkingLevel.HIGH;
  }
}

export function sdkMediaResolution(level: MediaResolution): PartMediaResolutionLevel {
  switch (level) {
    case "low":
      return PartMediaResolutionLevel.MEDIA_RESOLUTION_LOW;
    case "medium":
      return PartMediaResolutionLevel.MEDIA_RESOLUTION_MEDIUM;
    case "high":
      return PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH;
    case "ultra_high":
      return PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH;
  }
}

export function analysisContents(
  pieces: readonly AnalysisPiece[],
  resolution: MediaResolution,
): Array<string | Part> {
  const mediaResolution = sdkMediaResolution(resolution);
  return pieces.map((piece) => {
    if (piece.kind === "text") {
      return piece.text;
    }
    if (piece.kind === "video") {
      return createPartFromUri(piece.uri, piece.mimeType, mediaResolution);
    }
    return createPartFromBase64(piece.data, "image/png", mediaResolution);
  });
}
