import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clampBox, cropBox, pageStatus } from "./crop-box";

const viewport = { width: 3000, height: 1500 };

describe("clampBox", () => {
  it("leaves a box inside 0-1000 unchanged", () => {
    assert.deepEqual(clampBox([120, 45, 410, 930]), [120, 45, 410, 930]);
  });

  it("clamps each edge into 0-1000", () => {
    assert.deepEqual(clampBox([-1, 1001, 1002, -2]), [0, 1000, 1000, 0]);
  });

  it("throws on NaN and Infinity", () => {
    assert.throws(() => clampBox([Number.NaN, 0, 1, 1]));
    assert.throws(() => clampBox([0, Number.POSITIVE_INFINITY, 1, 1]));
  });
});

describe("cropBox", () => {
  it("skips a box with no area after clamping", () => {
    const flat = cropBox([5, 10, 5, 800], viewport);
    const collapsed = cropBox([0, 1200, 100, 1300], viewport);

    assert.equal(flat.status, "skip");
    assert.equal(collapsed.status, "skip");
  });

  it("crops the top-left quarter of a 3000 by 1500 viewport", () => {
    const result = cropBox([0, 0, 500, 250], viewport);

    assert.deepEqual(result, {
      status: "crop",
      rect: {
        x: 0,
        y: 0,
        width: 750,
        height: 750,
        transform: [1, 0, 0, 1, 0, 0],
      },
    });
  });

  it("offsets the transform by the scaled top-left", () => {
    const result = cropBox([100, 200, 400, 800], viewport);

    assert.deepEqual(result, {
      status: "crop",
      rect: {
        x: 600,
        y: 150,
        width: 1800,
        height: 450,
        transform: [1, 0, 0, 1, -600, -150],
      },
    });
  });
});

describe("pageStatus", () => {
  it("skips pages outside 1..numPages and keeps the ends", () => {
    assert.equal(pageStatus(0, 3), "skip");
    assert.equal(pageStatus(4, 3), "skip");
    assert.equal(pageStatus(1, 3), "keep");
    assert.equal(pageStatus(3, 3), "keep");
  });
});
