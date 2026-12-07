import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PartMediaResolutionLevel, ThinkingLevel } from "@google/genai";
import { buildAnalyseForm, readAnalyseForm } from "./analyse-request";
import { analysisPieces } from "./analysis-pieces";
import { analysisContents } from "./analysis-contents";
import { geminiFileName } from "./gemini-file-name";
import {
  readGeminiConfig,
  readVideoGeminiConfig,
  settingsForVideo,
  type VideoGeminiConfig,
} from "./gemini-config";
import type { CapturedExtraction } from "./render-extraction";
import { sendVideoAnalysis } from "./send-video";
import { withSourceName } from "./source-label";
import {
  onVideoIdentityChange,
  runVideoUpload,
  shouldUploadVideo,
  type UploadAttempt,
  type VideoUploadRef,
} from "./video-upload";

const access = {
  apiKey: "secret-key",
  apiBase: "https://generativelanguage.googleapis.com",
  apiVersion: "v1beta",
};

const videoConfig: VideoGeminiConfig = {
  ...access,
  sharp: {
    model: "sharp-model",
    thinkingLevel: "low",
    mediaResolution: "medium",
  },
  blurry: {
    model: "smart-model",
    thinkingLevel: "high",
    mediaResolution: "ultra_high",
  },
};

const stored: VideoUploadRef = {
  videoId: "walk.mp4:10:20",
  name: "files/abc-123",
  uri: "https://example.test/video",
  mimeType: "video/mp4",
  isBlurry: false,
};

describe("video identity", () => {
  it("keeps the file when the video id is unchanged", () => {
    assert.deepEqual(onVideoIdentityChange(stored, stored.videoId), {
      ref: stored,
      deleteName: null,
    });
    assert.equal(shouldUploadVideo(stored, stored.videoId), false);
  });

  it("clears the file and names it for deletion when the video changes", () => {
    assert.deepEqual(onVideoIdentityChange(stored, "other.mp4:1:2"), {
      ref: null,
      deleteName: stored.name,
    });
    assert.equal(shouldUploadVideo(stored, "other.mp4:1:2"), true);
    assert.deepEqual(onVideoIdentityChange(null, "other.mp4:1:2"), {
      ref: null,
      deleteName: null,
    });
  });
});

describe("runVideoUpload", () => {
  it("retries three times and then reports failure", async () => {
    let calls = 0;
    const deleted: string[] = [];
    const result = await runVideoUpload(
      async () => {
        calls += 1;
        return { ok: false, name: `files/bad-${calls}`, error: "nope" };
      },
      {
        isCancelled: () => false,
        deleteFile: async (name) => {
          deleted.push(name);
        },
      },
    );
    assert.equal(calls, 4);
    assert.equal(result.ok, false);
    assert.deepEqual(deleted, [
      "files/bad-1",
      "files/bad-2",
      "files/bad-3",
      "files/bad-4",
    ]);
  });

  it("stops retrying after a later attempt succeeds", async () => {
    let calls = 0;
    const result = await runVideoUpload(
      async (): Promise<UploadAttempt> => {
        calls += 1;
        if (calls < 3) {
          return { ok: false, name: null, error: "nope" };
        }
        return {
          ok: true,
          file: { name: "files/ok", uri: "uri", mimeType: "video/mp4" },
        };
      },
      { isCancelled: () => false, deleteFile: async () => {} },
    );
    assert.equal(calls, 3);
    assert.equal(result.ok, true);
  });

  it("cancels the remaining retries when the video id changes", async () => {
    let calls = 0;
    let cancelled = false;
    const deleted: string[] = [];
    const result = await runVideoUpload(
      async () => {
        calls += 1;
        cancelled = true;
        return { ok: false, name: "files/late", error: "nope" };
      },
      {
        isCancelled: () => cancelled && calls > 0,
        deleteFile: async (name) => {
          deleted.push(name);
        },
      },
    );
    assert.equal(calls, 1);
    assert.equal(result.ok, false);
    if (result.ok) {
      return;
    }
    assert.equal("cancelled" in result && result.cancelled, true);
    assert.deepEqual(deleted, ["files/late"]);
  });
});

describe("analysis pieces", () => {
  it("emits one labeled pair per floorplan, drawing, and detail", () => {
    const pieces = analysisPieces({
      video: { uri: "uri", mimeType: "video/mp4" },
      floorplans: [
        { label: withSourceName("Page 1", "a.pdf", 2), data: "floor-a" },
        { label: withSourceName("Page 2", "b.pdf", 2), data: "floor-b" },
      ],
      drawings: [{ label: "UNIT A", data: "drawing" }],
      details: [{ label: "UNIT A, page 4", data: "detail" }],
    });
    assert.deepEqual(
      pieces.map((piece) => (piece.kind === "image" ? piece.data : piece.kind === "video" ? piece.uri : piece.text)),
      [
        "Site walkthrough video:",
        "uri",
        "Full room layout (images) — Page 1, a.pdf:",
        "floor-a",
        "Full room layout (images) — Page 2, b.pdf:",
        "floor-b",
        "Cropped view — UNIT A:",
        "drawing",
        "Cropped view — UNIT A, page 4:",
        "detail",
        "Follow the system instruction and return only the JSON object.",
      ],
    );
  });

  it("skips an empty image group", () => {
    const pieces = analysisPieces({
      video: { uri: "uri", mimeType: "video/mp4" },
      floorplans: [],
      drawings: [],
      details: [{ label: "Page 3", data: "detail" }],
    });
    const text = pieces.filter((piece) => piece.kind === "text").map((piece) => piece.text);
    assert.deepEqual(text, [
      "Site walkthrough video:",
      "Cropped view — Page 3:",
      "Follow the system instruction and return only the JSON object.",
    ]);
  });

  it("tells Gemini to return only the named component", () => {
    const pieces = analysisPieces({
      video: { uri: "uri", mimeType: "video/mp4" },
      floorplans: [{ label: "Page 1", data: "floor" }],
      drawings: [{ label: "UNIT A", data: "drawing" }],
      details: [],
      component: "UNIT A",
    });
    const text = pieces.filter((piece) => piece.kind === "text").map((piece) => piece.text);
    assert.deepEqual(text, [
      "Site walkthrough video:",
      "Full room layout (images) — Page 1:",
      "Cropped view — UNIT A:",
      "Follow the system instruction and return only the JSON object.",
      'Analyse only UNIT A. Return a JSON object whose only key is "UNIT A".',
    ]);
  });
});

describe("analyse form", () => {
  it("keeps floorplan order and ignores a model sent with the form", async () => {
    const png = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/png" });
    const captured: CapturedExtraction = {
      sources: [
        { name: "a.pdf", data: new Uint8Array() },
        { name: "b.pdf", data: new Uint8Array() },
      ],
      floorplans: [
        { sourceIndex: 0, page: 1, box: [0, 0, 1000, 1000], blob: png },
        { sourceIndex: 1, page: 2, box: [0, 0, 1000, 1000], blob: png },
      ],
      drawings: [],
      details: [],
      notes: [],
    };
    const form = buildAnalyseForm(
      { name: "files/abc-123", isBlurry: true },
      captured,
    );
    form.set("model", "client-picked-model");
    form.set("thinkingLevel", "minimal");
    form.set("mediaResolution", "low");
    const parsed = await readAnalyseForm(form);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) {
      return;
    }
    assert.equal("model" in parsed.request, false);
    assert.equal(parsed.request.blurry, true);
    assert.deepEqual(
      parsed.request.floorplans.map((image) => image.label),
      ["Page 1, a.pdf", "Page 2, b.pdf"],
    );
    assert.deepEqual(parsed.request.drawings, []);
    assert.equal(parsed.request.component, null);
  });

  it("sends one component id with the same video and images", async () => {
    const png = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/png" });
    const captured: CapturedExtraction = {
      sources: [{ name: "a.pdf", data: new Uint8Array() }],
      floorplans: [],
      drawings: [
        { sourceIndex: 0, page: 1, box: [0, 0, 1, 1], name: "UNIT A", blob: png },
      ],
      details: [],
      notes: [],
    };
    const form = buildAnalyseForm(
      { name: "files/abc-123", isBlurry: false },
      captured,
      "UNIT A",
    );
    const parsed = await readAnalyseForm(form);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) {
      return;
    }
    assert.equal(parsed.request.component, "UNIT A");
    assert.deepEqual(
      parsed.request.drawings.map((image) => image.label),
      ["UNIT A"],
    );
  });
});

describe("settingsForVideo", () => {
  it("uses the sharp trio or the smart trio and never the cropping model", () => {
    assert.deepEqual(settingsForVideo(videoConfig, false), videoConfig.sharp);
    assert.deepEqual(settingsForVideo(videoConfig, true), videoConfig.blurry);
    assert.notEqual(videoConfig.sharp.model, "crop-model");
    assert.notEqual(videoConfig.blurry.model, "crop-model");
  });

  it("reads video settings from env without using the cropping model", () => {
    const names = [
      "GEMINI_API_KEY",
      "GEMINI_MODEL",
      "GEMINI_API_BASE",
      "GEMINI_API_VERSION",
      "GEMINI_THINKING_LEVEL",
      "GEMINI_MEDIA_RESOLUTION",
      "GEMINI_VIDEO_MODEL",
      "GEMINI_VIDEO_THINKING_LEVEL",
      "GEMINI_VIDEO_MEDIA_RESOLUTION",
      "GEMINI_VIDEO_MODEL_SMART",
      "GEMINI_VIDEO_THINKING_LEVEL_SMART",
      "GEMINI_VIDEO_MEDIA_RESOLUTION_SMART",
    ];
    const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
    process.env.GEMINI_API_KEY = "secret-key";
    process.env.GEMINI_MODEL = "crop-model";
    process.env.GEMINI_API_BASE = "https://generativelanguage.googleapis.com";
    process.env.GEMINI_API_VERSION = "v1beta";
    process.env.GEMINI_THINKING_LEVEL = "minimal";
    process.env.GEMINI_MEDIA_RESOLUTION = "medium";
    process.env.GEMINI_VIDEO_MODEL = "sharp-model";
    process.env.GEMINI_VIDEO_THINKING_LEVEL = "low";
    process.env.GEMINI_VIDEO_MEDIA_RESOLUTION = "medium";
    process.env.GEMINI_VIDEO_MODEL_SMART = "smart-model";
    process.env.GEMINI_VIDEO_THINKING_LEVEL_SMART = "high";
    process.env.GEMINI_VIDEO_MEDIA_RESOLUTION_SMART = "ultra_high";
    try {
      const loaded = readVideoGeminiConfig();
      assert.equal(settingsForVideo(loaded, false).model, "sharp-model");
      assert.equal(settingsForVideo(loaded, true).model, "smart-model");
      assert.equal(settingsForVideo(loaded, true).thinkingLevel, "high");
      assert.equal(settingsForVideo(loaded, true).mediaResolution, "ultra_high");
      assert.equal(readGeminiConfig().model, "crop-model");
      delete process.env.GEMINI_VIDEO_MODEL;
      assert.throws(() => readVideoGeminiConfig(), /GEMINI_VIDEO_MODEL/);
      assert.equal(readGeminiConfig().model, "crop-model");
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

describe("sendVideoAnalysis", () => {
  it("sends the blurry tier and ignores any other model choice", async () => {
    const pieces = analysisPieces({
      video: { uri: "uri", mimeType: "video/mp4" },
      floorplans: [{ label: "Page 1", data: "aaaa" }],
      drawings: [],
      details: [],
    });
    let seen: {
      model?: string;
      thinking?: string;
      resolution?: string;
    } = {};
    const text = await sendVideoAnalysis(
      { blurry: true, pieces, systemPrompt: "Watch the video." },
      {
        config: videoConfig,
        generate: async (params) => {
          const image = params.contents[3];
          seen = {
            model: params.model,
            thinking: params.config.thinkingConfig.thinkingLevel,
            resolution:
              image && typeof image !== "string"
                ? image.mediaResolution?.level
                : undefined,
          };
          return { text: "{\"UNIT A\":[]}" };
        },
      },
    );
    assert.equal(text, "{\"UNIT A\":[]}");
    assert.equal(seen.model, "smart-model");
    assert.equal(seen.thinking, ThinkingLevel.HIGH);
    assert.equal(seen.resolution, PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH);
    const sharpContents = analysisContents(pieces, "medium");
    const sharpImage = sharpContents[3];
    assert.equal(
      sharpImage && typeof sharpImage !== "string"
        ? sharpImage.mediaResolution?.level
        : undefined,
      PartMediaResolutionLevel.MEDIA_RESOLUTION_MEDIUM,
    );
  });
});

describe("geminiFileName", () => {
  it("accepts a files id and rejects anything else", () => {
    assert.equal(geminiFileName("files/abc-123"), "files/abc-123");
    assert.equal(geminiFileName("files/ABC"), null);
    assert.equal(geminiFileName("files/../secret"), null);
    assert.equal(geminiFileName("abc-123"), null);
  });
});
