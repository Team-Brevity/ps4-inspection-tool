import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  backFromAnalysis,
  clearResults,
  openAnalysis,
  screenForResults,
} from "./view-state";

describe("screenForResults", () => {
  it("shows the attachment page when there are no results", () => {
    assert.deepEqual(screenForResults(null), { screen: "attach" });
  });

  it("shows only the results view when results exist", () => {
    const results = { floorplans: [{ page: 1 }] };
    assert.deepEqual(screenForResults(results), {
      screen: "results",
      results,
    });
  });

  it("clears the results and returns to the attachment page", () => {
    const cleared = clearResults();
    assert.equal(cleared, null);
    assert.deepEqual(screenForResults(cleared), { screen: "attach" });
  });

  it("opens analysis from the current results and back returns to them", () => {
    const results = { floorplans: [{ page: 2 }] };
    const analysis = openAnalysis(results);
    assert.deepEqual(analysis, { screen: "analysis", results });
    assert.deepEqual(backFromAnalysis(analysis.results), {
      screen: "results",
      results,
    });
  });
});
