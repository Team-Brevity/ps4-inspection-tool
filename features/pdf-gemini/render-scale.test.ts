import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CROP_SCALE, FLOORPLAN_SCALE, renderScale } from "./render-scale";

describe("renderScale", () => {
  it("renders room layouts at 4x and other crops at 3x", () => {
    assert.equal(FLOORPLAN_SCALE, 4);
    assert.equal(CROP_SCALE, 3);
    assert.equal(renderScale("floorplans"), 4);
    assert.equal(renderScale("drawings"), 3);
    assert.equal(renderScale("details"), 3);
  });
});
