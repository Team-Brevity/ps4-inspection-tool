import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detailCaption, detailComponentChoices } from "./detail-links";

describe("detailComponentChoices", () => {
  it("lists drawing names once, then linked names that have no drawing", () => {
    assert.deepEqual(
      detailComponentChoices(
        [{ name: "Unit A" }, { name: "Unit A" }, { name: "" }, {}, { name: "Unit B" }],
        ["Unit B", "Type 3"],
      ),
      ["Unit A", "Unit B", "Type 3"],
    );
  });
});

describe("detailCaption", () => {
  it("uses related component names as the title", () => {
    assert.equal(detailCaption(["Unit A", "Unit C"], 2), "Unit A, Unit C, page 2");
  });

  it("falls back to the page when a detail has no components", () => {
    assert.equal(detailCaption([], 4), "Page 4");
    assert.equal(detailCaption(undefined, 4), "Page 4");
  });
});
