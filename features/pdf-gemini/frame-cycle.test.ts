import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cycleIndex, dragStep, formatFrameTime } from "./frame-cycle";

describe("cycleIndex", () => {
  it("wraps the frame list in both directions", () => {
    assert.equal(cycleIndex(5, 0, -1), 4);
    assert.equal(cycleIndex(5, 4, 1), 0);
    assert.equal(cycleIndex(5, 2, 1), 3);
    assert.equal(cycleIndex(1, 0, 1), 0);
    assert.equal(cycleIndex(0, 0, 1), 0);
  });
});

describe("dragStep", () => {
  it("moves one frame after 32px and ignores a shorter drag", () => {
    assert.equal(dragStep(-32), 1);
    assert.equal(dragStep(-31), 0);
    assert.equal(dragStep(32), -1);
    assert.equal(dragStep(31), 0);
    assert.equal(dragStep(0), 0);
  });
});

describe("formatFrameTime", () => {
  it("prints minutes, seconds, and tenths", () => {
    assert.equal(formatFrameTime(34), "0:34.0");
    assert.equal(formatFrameTime(34.46), "0:34.4");
    assert.equal(formatFrameTime(95.16), "1:35.1");
  });
});
