// REMOVE before publishing. Test-only stand-in for the final analysis page.
export function testAnalysisText(
  appEnv: string | undefined,
  readMock: () => string,
): string | null {
  if (appEnv !== "test") {
    return null;
  }
  return readMock();
}

// REMOVE before publishing. Analyze PDF opens analysis when APP_ENV is test.
export function opensAnalysisOnSend(
  mock: string | null,
  fromAttach: boolean,
): boolean {
  return mock !== null && fromAttach;
}
