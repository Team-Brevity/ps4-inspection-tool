export type AttachScreen = { screen: "attach" };

export type ResultsScreen<T> = { screen: "results"; results: T };

export type Screen<T> = AttachScreen | ResultsScreen<T>;

export function screenForResults<T>(results: T | null): Screen<T> {
  if (results === null) {
    return { screen: "attach" };
  }
  return { screen: "results", results };
}

export function clearResults(): null {
  return null;
}
