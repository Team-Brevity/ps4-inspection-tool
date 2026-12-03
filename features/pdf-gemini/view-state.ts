export type AttachScreen = { screen: "attach" };

export type ResultsScreen<T> = { screen: "results"; results: T };

export type AnalysisScreen<T> = { screen: "analysis"; results: T };

export type Screen<T> = AttachScreen | ResultsScreen<T> | AnalysisScreen<T>;

export function screenForResults<T>(results: T | null): Screen<T> {
  if (results === null) {
    return { screen: "attach" };
  }
  return { screen: "results", results };
}

export function clearResults(): null {
  return null;
}

export function openAnalysis<T>(results: T): AnalysisScreen<T> {
  return { screen: "analysis", results };
}

export function backFromAnalysis<T>(results: T): ResultsScreen<T> {
  return { screen: "results", results };
}
