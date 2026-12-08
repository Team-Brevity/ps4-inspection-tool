import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UPLOAD_CHUNK_BYTES,
  assertDirectUploadUrl,
  requireUploadMime,
  requireUploadOrigin,
  requireUploadSize,
  sendBlobToUploadUrl,
  UploadRejected,
} from "./gemini-direct-upload";

const uploadUrl =
  "https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=abc&upload_protocol=resumable";

const fileBody = {
  file: {
    name: "files/abc123",
    uri: "https://generativelanguage.googleapis.com/v1beta/files/abc123",
    mimeType: "video/mp4",
  },
};

describe("upload request checks", () => {
  it("accepts a video size, mime type, and browser origin", () => {
    assert.equal(requireUploadSize(1), 1);
    assert.equal(requireUploadSize(2 * 1024 * 1024 * 1024), 2 * 1024 * 1024 * 1024);
    assert.equal(requireUploadMime("video/mp4"), "video/mp4");
    assert.equal(
      requireUploadOrigin("https://ps4-inspection-tool.ai.studio"),
      "https://ps4-inspection-tool.ai.studio",
    );
    assert.equal(requireUploadOrigin("http://localhost:3000"), "http://localhost:3000");
  });

  it("rejects a body that is not a video in range", () => {
    assert.throws(() => requireUploadSize(0), UploadRejected);
    assert.throws(() => requireUploadSize(1.5), UploadRejected);
    assert.throws(() => requireUploadSize(2 * 1024 * 1024 * 1024 + 1), UploadRejected);
    assert.throws(() => requireUploadMime("application/pdf"), UploadRejected);
    assert.throws(() => requireUploadOrigin("http://example.com"), UploadRejected);
    assert.throws(() => requireUploadOrigin("https://example.com/path"), UploadRejected);
    assert.throws(() => requireUploadOrigin(null), UploadRejected);
  });

  it("accepts only a Gemini resumable upload URL", () => {
    assert.equal(assertDirectUploadUrl(uploadUrl).href, uploadUrl);
    assert.throws(
      () => assertDirectUploadUrl("http://generativelanguage.googleapis.com/upload/v1beta/files"),
      UploadRejected,
    );
    assert.throws(
      () => assertDirectUploadUrl("https://evil.example/upload/v1beta/files"),
      UploadRejected,
    );
    assert.throws(
      () =>
        assertDirectUploadUrl(
          "https://generativelanguage.googleapis.com/upload/v1beta/files?key=secret",
        ),
      UploadRejected,
    );
    assert.throws(
      () => assertDirectUploadUrl(`${uploadUrl}&upload_protocol=resumable`, "abc"),
      UploadRejected,
    );
  });
});

describe("sendBlobToUploadUrl", () => {
  it("sends one finalize request and does not send the API key", async () => {
    const calls: { command: string | null; offset: string | null; key: string | null; bytes: number }[] = [];
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    const file = await sendBlobToUploadUrl(blob, uploadUrl, "video/mp4", {
      sleep: async () => {},
      fetch: async (_input, init) => {
        const headers = new Headers(init?.headers);
        calls.push({
          command: headers.get("x-goog-upload-command"),
          offset: headers.get("x-goog-upload-offset"),
          key: headers.get("x-goog-api-key"),
          bytes: byteLength(init?.body),
        });
        return new Response(JSON.stringify(fileBody), {
          status: 200,
          headers: { "x-goog-upload-status": "final" },
        });
      },
    });
    assert.deepEqual(calls, [
      { command: "upload, finalize", offset: "0", key: null, bytes: 3 },
    ]);
    assert.deepEqual(file, {
      name: "files/abc123",
      uri: fileBody.file.uri,
      mimeType: "video/mp4",
    });
  });

  it("splits the video on the chunk boundary and retries a chunk without a status", async () => {
    const commands: string[] = [];
    let calls = 0;
    const blob = new Blob([new Uint8Array(UPLOAD_CHUNK_BYTES + 1)]);
    await sendBlobToUploadUrl(blob, uploadUrl, "video/mp4", {
      sleep: async () => {},
      fetch: async (_input, init) => {
        calls += 1;
        const headers = new Headers(init?.headers);
        commands.push(
          `${headers.get("x-goog-upload-command")}:${headers.get("x-goog-upload-offset")}:${byteLength(init?.body)}`,
        );
        if (calls === 1) {
          return new Response("{}", { status: 200 });
        }
        const final = headers.get("x-goog-upload-command") === "upload, finalize";
        return new Response(final ? JSON.stringify(fileBody) : "", {
          status: 200,
          headers: { "x-goog-upload-status": final ? "final" : "active" },
        });
      },
    });
    assert.deepEqual(commands, [
      `upload:0:${UPLOAD_CHUNK_BYTES}`,
      `upload:0:${UPLOAD_CHUNK_BYTES}`,
      `upload, finalize:${UPLOAD_CHUNK_BYTES}:1`,
    ]);
  });

  it("reports accepted bytes after each chunk", async () => {
    const ratios: number[] = [];
    const blob = new Blob([new Uint8Array(UPLOAD_CHUNK_BYTES + 1)]);
    await sendBlobToUploadUrl(blob, uploadUrl, "video/mp4", {
      sleep: async () => {},
      onProgress: (ratio) => {
        ratios.push(ratio);
      },
      fetch: async (_input, init) => {
        const headers = new Headers(init?.headers);
        const final = headers.get("x-goog-upload-command") === "upload, finalize";
        return new Response(final ? JSON.stringify(fileBody) : "", {
          status: 200,
          headers: { "x-goog-upload-status": final ? "final" : "active" },
        });
      },
    });
    assert.deepEqual(ratios, [UPLOAD_CHUNK_BYTES / blob.size, 1]);
  });
});

function byteLength(body: BodyInit | null | undefined): number {
  if (body instanceof Uint8Array) {
    return body.byteLength;
  }
  if (body instanceof ArrayBuffer) {
    return body.byteLength;
  }
  return -1;
}
