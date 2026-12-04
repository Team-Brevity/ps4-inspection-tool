import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LAPLACIAN_WEIGHT,
  MOTION_WEIGHT,
  SCORE_LONG_EDGE,
  canvasRange,
  laplacianVariance,
  meanAbsDiff,
  motionsFor,
  pickSharpest,
  scoreSize,
  searchWindows,
  timestampInWindow,
} from "./frame-score";

const ANCHOR = 34;
const DURATION = 120;

describe("searchWindows", () => {
  it("splits the 1.5s on each side of T into 0.75s windows", () => {
    const windows = searchWindows(ANCHOR, DURATION);
    assert.deepEqual(
      windows.map((window) => window.place),
      ["before-far", "before-near", "after-near", "after-far"],
    );
    assert.deepEqual(windows[0], {
      place: "before-far",
      start: 32.5,
      end: 33.25,
      startInclusive: true,
      endInclusive: false,
    });
    assert.deepEqual(windows[1], {
      place: "before-near",
      start: 33.25,
      end: 34,
      startInclusive: true,
      endInclusive: false,
    });
    assert.deepEqual(windows[2], {
      place: "after-near",
      start: 34,
      end: 34.75,
      startInclusive: false,
      endInclusive: true,
    });
    assert.deepEqual(windows[3], {
      place: "after-far",
      start: 34.75,
      end: 35.5,
      startInclusive: false,
      endInclusive: true,
    });
  });

  it("gives a shared edge to the nearer window and leaves T out", () => {
    const windows = searchWindows(ANCHOR, DURATION);
    const placesAt = (timestamp: number) =>
      windows
        .filter((window) => timestampInWindow(timestamp, window))
        .map((window) => window.place);

    assert.deepEqual(placesAt(33.25), ["before-near"]);
    assert.deepEqual(placesAt(34), []);
    assert.deepEqual(placesAt(34.75), ["after-near"]);
    assert.deepEqual(placesAt(35.5), ["after-far"]);
    assert.deepEqual(placesAt(32.5), ["before-far"]);
    assert.deepEqual(placesAt(35.5001), []);
  });

  it("clamps windows to the start and end of the video", () => {
    assert.deepEqual(
      searchWindows(0.5, 2).map((window) => [window.place, window.start, window.end]),
      [
        ["before-near", 0, 0.5],
        ["after-near", 0.5, 1.25],
        ["after-far", 1.25, 2],
      ],
    );
    assert.deepEqual(
      searchWindows(0, 10).map((window) => window.place),
      ["after-near", "after-far"],
    );
    assert.deepEqual(searchWindows(0, 0.4).map((window) => window.place), ["after-near"]);
  });
});

describe("canvasRange", () => {
  it("extends an inclusive end so the sink's exclusive stop still yields it", () => {
    const afterNear = searchWindows(ANCHOR, DURATION)[2];
    assert.ok(afterNear);
    assert.deepEqual(canvasRange(afterNear), { start: 34, end: 34.7501 });
  });
});

describe("scoreSize", () => {
  it("caps the long edge at 160px", () => {
    assert.equal(SCORE_LONG_EDGE, 160);
    assert.deepEqual(scoreSize(1920, 1080), { width: 160, height: 90 });
    assert.deepEqual(scoreSize(100, 80), { width: 100, height: 80 });
  });
});

describe("laplacianVariance", () => {
  it("is zero on a flat frame and positive when one pixel differs", () => {
    const flat = new Float32Array(16).fill(10);
    const sharp = new Float32Array(16);
    sharp[5] = 100;
    assert.equal(laplacianVariance(flat, 4, 4), 0);
    assert.ok(laplacianVariance(sharp, 4, 4) > 0);
    assert.equal(laplacianVariance(sharp, 2, 2), 0);
  });
});

describe("motionsFor", () => {
  it("averages the difference to the previous and next frame", () => {
    const still = new Float32Array([0, 0]);
    const moved = new Float32Array([10, 10]);
    const held = new Float32Array([10, 10]);
    assert.deepEqual(motionsFor([still, moved, held]), [10, 5, 0]);
    assert.deepEqual(motionsFor([still]), [0]);
    assert.equal(meanAbsDiff(still, moved), 10);
  });
});

describe("pickSharpest", () => {
  it("weights sharpness at 0.65 and inverted motion at 0.35", () => {
    assert.equal(LAPLACIAN_WEIGHT, 0.65);
    assert.equal(MOTION_WEIGHT, 0.35);
    const winner = pickSharpest([
      { seconds: 1, laplacian: 0, motion: 0 },
      { seconds: 2, laplacian: 100, motion: 100 },
    ]);
    assert.equal(winner?.seconds, 2);
  });

  it("prefers the still frame when sharpness is equal", () => {
    const winner = pickSharpest([
      { seconds: 1, laplacian: 50, motion: 10 },
      { seconds: 2, laplacian: 50, motion: 0 },
    ]);
    assert.equal(winner?.seconds, 2);
  });

  it("returns the only candidate and nothing when the window is empty", () => {
    const only = { seconds: 4, laplacian: 3, motion: 9 };
    assert.deepEqual(pickSharpest([only]), only);
    assert.equal(pickSharpest([]), null);
  });

  it("keeps the earlier candidate when the scores tie", () => {
    const winner = pickSharpest([
      { seconds: 1, laplacian: 8, motion: 2 },
      { seconds: 2, laplacian: 8, motion: 2 },
    ]);
    assert.equal(winner?.seconds, 1);
  });
});
