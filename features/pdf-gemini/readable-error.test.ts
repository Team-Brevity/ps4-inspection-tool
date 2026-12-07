import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readableError, shownError } from "./readable-error";

function googleError(code: number, message: string, status: string) {
  return JSON.stringify({ error: { code, message, status } });
}

describe("readableError", () => {
  it("returns the message for every status code", () => {
    assert.equal(
      readableError(
        googleError(400, "API key not valid. Please pass a valid API key.", "INVALID_ARGUMENT"),
        "Could not analyse this video.",
      ),
      "API key not valid. Please pass a valid API key.",
    );
    assert.equal(
      readableError(
        googleError(429, "Resource has been exhausted.", "RESOURCE_EXHAUSTED"),
        "Could not analyse this video.",
      ),
      "Resource has been exhausted.",
    );
    assert.equal(
      readableError(
        googleError(
          503,
          "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
          "UNAVAILABLE",
        ),
        "Could not analyse this video.",
      ),
      "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
    );
  });

  it("reads a message after an SDK status prefix", () => {
    const body = googleError(500, "Internal error encountered.", "INTERNAL");
    assert.equal(
      readableError(`got status: INTERNAL. ${body}`, "Could not analyse this video."),
      "Internal error encountered.",
    );
  });

  it("keeps a plain sentence and hides a body with no message", () => {
    assert.equal(
      readableError("The video is still processing.", "Could not analyse this video."),
      "The video is still processing.",
    );
    assert.equal(
      readableError('{"error":{"code":400,"status":"INVALID_ARGUMENT"}}', "Could not analyse this video."),
      "Could not analyse this video.",
    );
    assert.equal(
      shownError(new Error(googleError(403, "Permission denied.", "PERMISSION_DENIED")), "Could not analyse this video."),
      "Permission denied.",
    );
  });
});
