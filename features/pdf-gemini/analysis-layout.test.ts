import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDF_REVEAL_MS, analysisChrome } from "./analysis-layout";

describe("analysisChrome", () => {
  it("keeps the skeleton until the reveal delay", () => {
    assert.equal(analysisChrome("uploading", 0), "skeleton");
    assert.equal(analysisChrome("active", PDF_REVEAL_MS - 1), "skeleton");
  });

  it("shows the drawing once the delay passes and the report is still pending", () => {
    assert.equal(analysisChrome("uploading", PDF_REVEAL_MS), "drawing");
    assert.equal(analysisChrome("active", PDF_REVEAL_MS + 1), "drawing");
  });

  it("shows the full report as soon as analysis finishes", () => {
    assert.equal(analysisChrome("done", 0), "report");
    assert.equal(analysisChrome("done", PDF_REVEAL_MS), "report");
  });

  it("shows an error instead of the drawing", () => {
    assert.equal(analysisChrome("error", PDF_REVEAL_MS), "error");
  });
});
