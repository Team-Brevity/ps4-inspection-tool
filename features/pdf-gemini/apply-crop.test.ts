import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCrop } from "./apply-crop";
import type { CapturedExtraction, CapturedImage } from "./render-extraction";

function image(label: string, name?: string): CapturedImage {
  return {
    sourceIndex: 0,
    page: 1,
    box: [0, 0, 100, 100],
    name,
    blob: new Blob([label]),
  };
}

function captured(
  images: Partial<Pick<CapturedExtraction, "floorplans" | "drawings" | "details">>,
): CapturedExtraction {
  return {
    sources: [{ name: "drawing.pdf", data: new Uint8Array() }],
    floorplans: images.floorplans ?? [],
    drawings: images.drawings ?? [],
    details: images.details ?? [],
    notes: [],
  };
}

describe("applyCrop", () => {
  it("appends a component drawing and leaves the other lists", () => {
    const existing = image("kept", "Unit A");
    const floorplan = image("page");
    const added = image("new", "Unit B");
    const original = captured({ floorplans: [floorplan], drawings: [existing] });

    const updated = applyCrop(original, { mode: "add", image: added });

    assert.deepEqual(updated.drawings, [existing, added]);
    assert.equal(updated.floorplans[0], floorplan);
    assert.equal(updated.details.length, 0);
  });

  it("replaces one image and keeps its name", () => {
    const first = image("a", "Unit A");
    const second = image("b", "Unit B");
    const next = image("c", "ignored");
    next.page = 2;
    next.box = [10, 20, 30, 40];
    const original = captured({ drawings: [first, second] });

    const updated = applyCrop(original, {
      mode: "replace",
      group: "drawings",
      index: 0,
      image: next,
    });

    assert.equal(updated.drawings[0]?.blob, next.blob);
    assert.equal(updated.drawings[0]?.name, "Unit A");
    assert.equal(updated.drawings[0]?.page, 2);
    assert.deepEqual(updated.drawings[0]?.box, [10, 20, 30, 40]);
    assert.equal(updated.drawings[1], second);
  });

  it("replaces a detail without moving it to drawings", () => {
    const detail = image("table");
    const next = image("cropped");
    const original = captured({ details: [detail], drawings: [image("drawing")] });

    const updated = applyCrop(original, {
      mode: "replace",
      group: "details",
      index: 0,
      image: next,
    });

    assert.equal(updated.details[0]?.blob, next.blob);
    assert.equal(updated.details[0]?.name, undefined);
    assert.equal(updated.drawings.length, 1);
  });
});
