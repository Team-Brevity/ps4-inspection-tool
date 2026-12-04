import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reusedAnalysisText, type SavedAnalysis } from "./analysis-cache";
import type { CapturedExtraction, CapturedImage } from "./render-extraction";

const TEXT = "saved analysis";

function image(
  label: string,
  patch: Partial<CapturedImage> = {},
): CapturedImage {
  return {
    sourceIndex: 0,
    page: 1,
    box: [0, 0, 100, 100],
    blob: new Blob([label]),
    ...patch,
  };
}

function captured(
  images: Partial<Pick<CapturedExtraction, "floorplans" | "drawings" | "details" | "sources">> = {},
): CapturedExtraction {
  return {
    sources: images.sources ?? [{ name: "drawing.pdf", data: new Uint8Array() }],
    floorplans: images.floorplans ?? [],
    drawings: images.drawings ?? [],
    details: images.details ?? [],
    notes: [],
  };
}

function saved(
  images: CapturedExtraction,
  patch: Partial<Pick<SavedAnalysis, "videoName" | "isBlurry" | "text">> = {},
): SavedAnalysis {
  return {
    captured: images,
    videoName: patch.videoName ?? "files/video",
    isBlurry: patch.isBlurry ?? false,
    text: patch.text ?? TEXT,
  };
}

function nextOf(images: CapturedExtraction, isBlurry = false) {
  return { captured: images, videoName: "files/video", isBlurry };
}

describe("reusedAnalysisText", () => {
  it("returns the saved text when the image list and video match", () => {
    const images = captured({
      floorplans: [image("plan")],
      drawings: [image("drawing", { name: "Unit A" })],
      details: [image("detail", { components: ["Unit A"], page: 2 })],
    });

    assert.equal(reusedAnalysisText(saved(images), nextOf(images)), TEXT);
  });

  it("returns null when nothing is saved", () => {
    const images = captured({ drawings: [image("drawing", { name: "Unit A" })] });

    assert.equal(reusedAnalysisText(null, nextOf(images)), null);
  });

  it("returns null when the next video is missing", () => {
    const images = captured({ drawings: [image("drawing", { name: "Unit A" })] });

    assert.equal(reusedAnalysisText(saved(images), null), null);
  });

  it("returns null when an image is added", () => {
    const drawing = image("drawing", { name: "Unit A" });
    const before = captured({ drawings: [drawing] });
    const after = captured({ drawings: [drawing, image("added", { name: "Unit B" })] });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when an image is deleted", () => {
    const kept = image("kept", { name: "Unit A" });
    const before = captured({ drawings: [kept, image("gone", { name: "Unit B" })] });
    const after = captured({ drawings: [kept] });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when images are reordered", () => {
    const first = image("first", { name: "Unit A" });
    const second = image("second", { name: "Unit B" });
    const before = captured({ drawings: [first, second] });
    const after = captured({ drawings: [second, first] });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when a drawing is renamed", () => {
    const blob = new Blob(["drawing"]);
    const before = captured({ drawings: [image("drawing", { name: "Unit A", blob })] });
    const after = captured({ drawings: [image("drawing", { name: "Unit B", blob })] });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when detail components change", () => {
    const blob = new Blob(["detail"]);
    const before = captured({
      details: [image("detail", { components: ["Unit A"], blob })],
    });
    const after = captured({
      details: [image("detail", { components: ["Unit B"], blob })],
    });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when an image blob is replaced", () => {
    const before = captured({ drawings: [image("old", { name: "Unit A" })] });
    const after = captured({ drawings: [image("new", { name: "Unit A" })] });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when the source PDF name changes", () => {
    const plan = image("plan");
    const before = captured({ floorplans: [plan] });
    const after = captured({
      floorplans: [plan],
      sources: [{ name: "other.pdf", data: new Uint8Array() }],
    });

    assert.equal(reusedAnalysisText(saved(before), nextOf(after)), null);
  });

  it("returns null when the video file name changes", () => {
    const images = captured({ drawings: [image("drawing", { name: "Unit A" })] });

    assert.equal(
      reusedAnalysisText(saved(images), {
        captured: images,
        videoName: "files/other",
        isBlurry: false,
      }),
      null,
    );
  });

  it("returns null when the blur flag flips", () => {
    const images = captured({ drawings: [image("drawing", { name: "Unit A" })] });

    assert.equal(reusedAnalysisText(saved(images), nextOf(images, true)), null);
  });
});
