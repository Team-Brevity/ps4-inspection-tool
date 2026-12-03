import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GeminiRequestError,
  readGeminiConfig,
  type GeminiConfig,
} from "./gemini-config";
import { USER_PROMPT, sendPdfToGemini } from "./send-pdf";

const config: GeminiConfig = {
  apiKey: "secret-key",
  model: "gemini-3.5-flash",
  apiBase: "https://generativelanguage.googleapis.com",
  apiVersion: "v1beta",
  thinkingLevel: "minimal",
  mediaResolution: "low",
};

const pdf = new Uint8Array([37, 80, 68, 70, 45, 1, 2, 255]);

describe("readGeminiConfig", () => {
  it("reads cropping thinking and resolution and ignores video settings", () => {
    const previous = {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      GEMINI_API_BASE: process.env.GEMINI_API_BASE,
      GEMINI_API_VERSION: process.env.GEMINI_API_VERSION,
      GEMINI_THINKING_LEVEL: process.env.GEMINI_THINKING_LEVEL,
      GEMINI_MEDIA_RESOLUTION: process.env.GEMINI_MEDIA_RESOLUTION,
      GEMINI_VIDEO_MODEL: process.env.GEMINI_VIDEO_MODEL,
      GEMINI_VIDEO_THINKING_LEVEL: process.env.GEMINI_VIDEO_THINKING_LEVEL,
      GEMINI_VIDEO_MEDIA_RESOLUTION: process.env.GEMINI_VIDEO_MEDIA_RESOLUTION,
    };
    process.env.GEMINI_API_KEY = "secret-key";
    process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
    process.env.GEMINI_API_BASE = "https://generativelanguage.googleapis.com";
    process.env.GEMINI_API_VERSION = "v1beta";
    process.env.GEMINI_THINKING_LEVEL = "low";
    process.env.GEMINI_MEDIA_RESOLUTION = "high";
    process.env.GEMINI_VIDEO_MODEL = "video-model";
    process.env.GEMINI_VIDEO_THINKING_LEVEL = "high";
    process.env.GEMINI_VIDEO_MEDIA_RESOLUTION = "ultra_high";
    try {
      const loaded = readGeminiConfig();
      assert.equal(loaded.model, "gemini-3.1-flash-lite");
      assert.equal(loaded.thinkingLevel, "low");
      assert.equal(loaded.mediaResolution, "high");
    } finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });
});

describe("sendPdfToGemini", () => {
  it("sends the PDF inline with both prompts and does not store the call", async () => {
    const seen: { body: Record<string, unknown> | null } = { body: null };
    const text = await sendPdfToGemini(pdf, "Extract the components.", {
      config,
      fetchImpl: async (url, init) => {
        assert.equal(
          String(url),
          "https://generativelanguage.googleapis.com/v1beta/interactions",
        );
        seen.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({ output_text: "{\"floorplan\":[]}" });
      },
    });

    assert.equal(text, "{\"floorplan\":[]}");
    assert.equal(seen.body?.store, false);
    assert.equal(seen.body?.model, config.model);
    assert.deepEqual(seen.body?.generation_config, { thinking_level: "minimal" });
    assert.equal(seen.body?.system_instruction, "Extract the components.");
    const input = seen.body?.input as {
      type: string;
      data?: string;
      mime_type?: string;
      resolution?: string;
      text?: string;
    }[];
    assert.equal(input[0]?.type, "document");
    assert.equal(input[0]?.mime_type, "application/pdf");
    assert.equal(input[0]?.resolution, "low");
    assert.equal(input[0]?.data, Buffer.from(pdf).toString("base64"));
    assert.equal(input[1]?.type, "text");
    assert.equal(input[1]?.text, USER_PROMPT);
  });

  it("throws before fetch when the system prompt is blank", async () => {
    let called = false;
    await assert.rejects(
      () =>
        sendPdfToGemini(pdf, "  \n", {
          config,
          fetchImpl: async () => {
            called = true;
            return Response.json({ output_text: "nope" });
          },
        }),
      (error: unknown) => {
        assert.ok(error instanceof GeminiRequestError);
        assert.match(error.message, /prompts\/extract-component\.md/);
        return true;
      },
    );
    assert.equal(called, false);
  });

  it("throws the Gemini error message", async () => {
    await assert.rejects(
      () =>
        sendPdfToGemini(pdf, "Extract.", {
          config,
          fetchImpl: async () =>
            Response.json(
              { error: { message: `nope ${config.apiKey}` } },
              { status: 400 },
            ),
        }),
      (error: unknown) => {
        assert.ok(error instanceof GeminiRequestError);
        assert.match(error.message, /nope/);
        assert.equal(error.message.includes(config.apiKey), false);
        return true;
      },
    );
  });

  it("throws when the body has no text", async () => {
    await assert.rejects(
      () =>
        sendPdfToGemini(pdf, "Extract.", {
          config,
          fetchImpl: async () => Response.json({ status: "completed", outputs: [] }),
        }),
      /no text/,
    );
  });
});
