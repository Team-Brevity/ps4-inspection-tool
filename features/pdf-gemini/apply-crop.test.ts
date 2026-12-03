import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCrop, removeImage } from "./apply-crop";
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
  it("appends to the chosen list and leaves the others", () => {
    const existing = image("kept", "Unit A");
    const floorplan = image("page");
    const added = image("new", "Unit B");
    const original = captured({ floorplans: [floorplan], drawings: [existing] });

    const updated = applyCrop(original, {
      mode: "add",
      group: "drawings",
      image: added,
    });

    assert.deepEqual(updated.drawings, [existing, added]);
    assert.equal(updated.floorplans[0], floorplan);
    assert.equal(updated.details.length, 0);
  });

  it("appends a floorplan or detail without keeping a drawing name", () => {
    const named = image("crop", "Unit B");
    const original = captured({ drawings: [image("kept", "Unit A")] });

    const floorplan = applyCrop(original, {
      mode: "add",
      group: "floorplans",
      image: named,
    });
    const detail = applyCrop(original, {
      mode: "add",
      group: "details",
      image: named,
    });

    assert.equal(floorplan.floorplans[0]?.blob, named.blob);
    assert.equal(floorplan.floorplans[0]?.name, undefined);
    assert.equal(floorplan.drawings.length, 1);
    assert.equal(detail.details[0]?.blob, named.blob);
    assert.equal(detail.details[0]?.name, undefined);
    assert.equal(detail.drawings.length, 1);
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

  it("keeps components only on a detail", () => {
    const named = image("crop", "Unit B");
    named.components = ["Unit A", "Unit C"];
    const original = captured({});

    const detail = applyCrop(original, {
      mode: "add",
      group: "details",
      image: named,
    });
    const floorplan = applyCrop(original, {
      mode: "add",
      group: "floorplans",
      image: named,
    });
    const drawing = applyCrop(original, {
      mode: "add",
      group: "drawings",
      image: named,
    });

    assert.deepEqual(detail.details[0]?.components, ["Unit A", "Unit C"]);
    assert.equal(detail.details[0]?.name, undefined);
    assert.equal(floorplan.floorplans[0]?.components, undefined);
    assert.equal(floorplan.floorplans[0]?.name, undefined);
    assert.equal(drawing.drawings[0]?.components, undefined);
    assert.equal(drawing.drawings[0]?.name, "Unit B");
  });

  it("replaces a detail's components from the new image", () => {
    const detail = image("table");
    detail.components = ["Unit A"];
    const next = image("cropped");
    next.components = ["Unit C"];
    const original = captured({ details: [detail] });

    const updated = applyCrop(original, {
      mode: "replace",
      group: "details",
      index: 0,
      image: next,
    });

    assert.deepEqual(updated.details[0]?.components, ["Unit C"]);
    assert.equal(updated.details[0]?.name, undefined);
    assert.equal(updated.details[0]?.blob, next.blob);
  });

  it("keeps a drawing name and drops components on replace", () => {
    const first = image("a", "Unit A");
    first.components = ["stale"];
    const next = image("c");
    next.components = ["Unit B"];
    const original = captured({ drawings: [first] });

    const updated = applyCrop(original, {
      mode: "replace",
      group: "drawings",
      index: 0,
      image: next,
    });

    assert.equal(updated.drawings[0]?.name, "Unit A");
    assert.equal(updated.drawings[0]?.components, undefined);
    assert.equal(updated.drawings[0]?.blob, next.blob);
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

describe("removeImage", () => {
  it("removes one image and leaves the other lists", () => {
    const first = image("a");
    const second = image("b");
    const detail = image("d");
    const original = captured({
      drawings: [first, second],
      details: [detail],
    });

    const updated = removeImage(original, "drawings", 0);

    assert.deepEqual(updated.drawings, [second]);
    assert.equal(updated.details[0], detail);
    assert.equal(updated.floorplans.length, 0);
  });
});
