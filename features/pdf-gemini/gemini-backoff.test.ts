import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "@google/genai";
import { GeminiRequestError } from "./gemini-config";
import {
  BACKOFF_ATTEMPTS,
  backoffWaitMs,
  geminiErrorText,
  withBackoff,
} from "./gemini-backoff";

const HIGH_DEMAND =
  '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}';

function unavailable(): ApiError {
  return new ApiError({ status: 503, message: HIGH_DEMAND });
}

describe("backoffWaitMs", () => {
  it("waits at least half the window and stays under the cap", () => {
    assert.equal(backoffWaitMs(0, 0), 500);
    assert.equal(backoffWaitMs(0, 0.999), 999);
    assert.equal(backoffWaitMs(3, 0), 4_000);
    assert.equal(backoffWaitMs(3, 0.999), 7_996);
    assert.equal(backoffWaitMs(8, 0), 4_000);
  });
});

describe("withBackoff", () => {
  it("retries a 503 with jitter and then returns", async () => {
    const waits: number[] = [];
    let calls = 0;
    const text = await withBackoff(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw unavailable();
        }
        return "ok";
      },
      {
        random: () => 0,
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );
    assert.equal(text, "ok");
    assert.equal(calls, 3);
    assert.deepEqual(waits, [500, 1_000]);
  });

  it("stops after the attempt limit and keeps the last error", async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        withBackoff(
          async () => {
            calls += 1;
            throw unavailable();
          },
          {
            random: () => 0,
            sleep: async () => {},
          },
        ),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 503);
        assert.equal(error.message, HIGH_DEMAND);
        return true;
      },
    );
    assert.equal(calls, BACKOFF_ATTEMPTS);
  });

  it("retries a Gemini 503 from the PDF request", async () => {
    let calls = 0;
    const text = await withBackoff(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new GeminiRequestError(HIGH_DEMAND, 503);
        }
        return "ok";
      },
      { sleep: async () => {}, random: () => 0 },
    );
    assert.equal(text, "ok");
    assert.equal(calls, 3);
  });

  it("does not retry a client error or a local failure", async () => {
    let apiCalls = 0;
    await assert.rejects(
      () =>
        withBackoff(
          async () => {
            apiCalls += 1;
            throw new ApiError({ status: 400, message: "bad request" });
          },
          { sleep: async () => {} },
        ),
      (error: unknown) => error instanceof ApiError && error.status === 400,
    );
    assert.equal(apiCalls, 1);

    let localCalls = 0;
    await assert.rejects(
      () =>
        withBackoff(
          async () => {
            localCalls += 1;
            throw new GeminiRequestError("The video is still processing.", 409);
          },
          { sleep: async () => {} },
        ),
      (error: unknown) => error instanceof GeminiRequestError,
    );
    assert.equal(localCalls, 1);
  });
});

describe("geminiErrorText", () => {
  it("returns the Google message instead of the JSON body", () => {
    assert.equal(
      geminiErrorText(unavailable(), "Could not analyse this video."),
      "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
    );
  });

  it("reads a message prefixed by the SDK status line", () => {
    const error = new ApiError({
      status: 503,
      message: `got status: UNAVAILABLE. ${HIGH_DEMAND}`,
    });
    assert.equal(
      geminiErrorText(error, "Could not analyse this video."),
      "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
    );
  });

  it("redacts the api key and hides an unreadable JSON body", () => {
    const leaked = new Error(`nope secret-key`);
    assert.equal(
      geminiErrorText(leaked, "Could not analyse this video.", "secret-key"),
      "nope [redacted]",
    );
    assert.equal(
      geminiErrorText(new Error('{"error":{"code":503}}'), "Could not analyse this video."),
      "Could not analyse this video.",
    );
  });
});
