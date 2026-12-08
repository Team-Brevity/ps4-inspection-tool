import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GeminiRequestError } from "./gemini-config";
import { openGeminiUpload } from "./gemini-upload-session";

const access = {
  apiKey: "secret-key",
  apiBase: "https://generativelanguage.googleapis.com",
  apiVersion: "v1beta",
};

const uploadUrl =
  "https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=abc&upload_protocol=resumable";

describe("openGeminiUpload", () => {
  it("starts a resumable upload and returns only the upload URL", async () => {
    let seen: { url: string; headers: Headers; body: string } | null = null;
    const session = await openGeminiUpload(
      access,
      { size: 12, mimeType: "video/mp4", origin: "http://localhost:3000" },
      async (input, init) => {
        seen = {
          url: String(input),
          headers: new Headers(init?.headers),
          body: String(init?.body),
        };
        return new Response(null, {
          status: 200,
          headers: { "x-goog-upload-url": uploadUrl },
        });
      },
    );
    assert.equal(session.uploadUrl, uploadUrl);
    assert.ok(seen);
    const request = seen as { url: string; headers: Headers; body: string };
    assert.equal(
      request.url,
      "https://generativelanguage.googleapis.com/upload/v1beta/files",
    );
    assert.equal(request.headers.get("x-goog-api-key"), "secret-key");
    assert.equal(request.headers.get("origin"), "http://localhost:3000");
    assert.equal(request.headers.get("x-goog-upload-command"), "start");
    assert.equal(request.headers.get("x-goog-upload-header-content-length"), "12");
    assert.equal(request.headers.get("x-goog-upload-header-content-type"), "video/mp4");
    assert.deepEqual(JSON.parse(request.body), {
      file: { displayName: "inspection.mp4", mimeType: "video/mp4", sizeBytes: "12" },
    });
    assert.equal(request.body.includes("secret-key"), false);
  });

  it("refuses an upload URL that carries the API key", async () => {
    await assert.rejects(
      () =>
        openGeminiUpload(
          access,
          { size: 12, mimeType: "video/mp4", origin: "https://ps4-inspection-tool.ai.studio" },
          async () =>
            new Response(null, {
              status: 200,
              headers: {
                "x-goog-upload-url": `${uploadUrl}&key=secret-key`,
              },
            }),
        ),
      (caught: unknown) =>
        caught instanceof GeminiRequestError && caught.status === 502,
    );
  });

  it("does not call Gemini when the video is too large", async () => {
    let called = false;
    await assert.rejects(
      () =>
        openGeminiUpload(
          access,
          { size: 0, mimeType: "video/mp4", origin: "http://localhost:3000" },
          async () => {
            called = true;
            return new Response(null, { status: 500 });
          },
        ),
      (caught: unknown) =>
        caught instanceof GeminiRequestError &&
        caught.status === 400 &&
        caught.message === "Video must be between 1 byte and 2 GB.",
    );
    assert.equal(called, false);
  });
});
