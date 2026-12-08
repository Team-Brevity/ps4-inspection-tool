import { ApiError } from "@google/genai";
import { GeminiRequestError } from "./gemini-config";
import { readableError } from "./readable-error";

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

export const BACKOFF_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 8_000;

type BackoffDeps = {
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

export async function withBackoff<T>(
  run: () => Promise<T>,
  deps: BackoffDeps = {},
): Promise<T> {
  const sleep = deps.sleep ?? delay;
  const random = deps.random ?? Math.random;
  let attempt = 0;
  while (true) {
    try {
      return await run();
    } catch (caught) {
      if (!isRetryable(caught) || attempt >= BACKOFF_ATTEMPTS - 1) {
        throw caught;
      }
      await sleep(backoffWaitMs(attempt, random()));
      attempt += 1;
    }
  }
}

export function backoffWaitMs(attempt: number, random: number): number {
  const unit = Math.min(1, Math.max(0, random));
  const ceiling = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** attempt);
  const half = Math.floor(ceiling / 2);
  return half + Math.floor(unit * (ceiling - half));
}

export function geminiHttpStatus(caught: unknown): number {
  if (
    (caught instanceof ApiError || caught instanceof GeminiRequestError) &&
    caught.status >= 400 &&
    caught.status <= 599
  ) {
    return caught.status;
  }
  return 502;
}

export function geminiErrorText(
  caught: unknown,
  fallback: string,
  apiKey = "",
): string {
  const raw = caught instanceof Error ? caught.message : fallback;
  return readableError(raw, fallback, apiKey);
}

function isRetryable(caught: unknown): boolean {
  return (
    (caught instanceof ApiError || caught instanceof GeminiRequestError) &&
    RETRYABLE_STATUS.has(caught.status)
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
