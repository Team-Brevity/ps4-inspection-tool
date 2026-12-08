export const PDF_REVEAL_MS = 10_000;

export type AnalysisPhase = "uploading" | "active" | "done" | "error";

export type AnalysisChrome = "skeleton" | "drawing" | "report" | "error";

export function analysisChrome(phase: AnalysisPhase, elapsedMs: number): AnalysisChrome {
  if (phase === "error") {
    return "error";
  }
  if (phase === "done") {
    return "report";
  }
  if (elapsedMs >= PDF_REVEAL_MS) {
    return "drawing";
  }
  return "skeleton";
}
