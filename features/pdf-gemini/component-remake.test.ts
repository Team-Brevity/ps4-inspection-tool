import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AnalysisParseError } from "./parse-analysis";
import { captureForComponent, replaceComponentAnalysis } from "./component-remake";
import type { CapturedExtraction, CapturedImage } from "./render-extraction";

function image(name?: string, components?: string[]): CapturedImage {
  return {
    sourceIndex: 0,
    page: 1,
    box: [0, 0, 1, 1],
    name,
    components,
    blob: new Blob(["x"]),
  };
}

const current = JSON.stringify({
  "UNIT A": [
    {
      timestamp: "00:34",
      search_window: "00:31",
      reason: "Upright height",
      matches_drawing: true,
    },
  ],
  "UNIT B": [],
});

const replacement = [
  {
    timestamp: "01:10",
    search_window: "01:08",
    reason: "New height",
    matches_drawing: false,
  },
];

describe("captureForComponent", () => {
  it("keeps the shared context, that component drawing, and its details", () => {
    const floor = image();
    const unitA = image("UNIT A");
    const unitB = image("UNIT B");
    const detail = image(undefined, ["UNIT A"]);
    const shared = image(undefined, ["UNIT B", " UNIT A "]);
    const other = image(undefined, ["UNIT B"]);
    const unlabeled = image();
    const captured: CapturedExtraction = {
      sources: [{ name: "a.pdf", data: new Uint8Array() }],
      floorplans: [floor],
      drawings: [unitA, unitB, image("  UNIT A  ")],
      details: [detail, shared, other, unlabeled],
      notes: ["kept"],
    };

    const next = captureForComponent(captured, "UNIT A");

    assert.equal(next.sources, captured.sources);
    assert.deepEqual(next.floorplans, [floor]);
    assert.deepEqual(next.drawings, [unitA, captured.drawings[2]]);
    assert.deepEqual(next.details, [detail, shared]);
    assert.deepEqual(next.notes, ["kept"]);
  });
});

describe("replaceComponentAnalysis", () => {
  it("replaces one component and keeps the others", () => {
    const merged = JSON.parse(
      replaceComponentAnalysis(
        current,
        "UNIT A",
        JSON.stringify({ "UNIT A": replacement, "UNIT Z": [] }),
      ),
    );

    assert.deepEqual(Object.keys(merged), ["UNIT A", "UNIT B"]);
    assert.deepEqual(merged["UNIT A"], replacement);
    assert.deepEqual(merged["UNIT B"], []);
  });

  it("accepts a fenced reply that only contains the component", () => {
    const merged = JSON.parse(
      replaceComponentAnalysis(
        current,
        "UNIT A",
        "```json\n" + JSON.stringify({ "UNIT A": replacement }) + "\n```",
      ),
    );

    assert.deepEqual(merged["UNIT A"], replacement);
    assert.deepEqual(merged["UNIT B"], []);
  });

  it("uses the only returned key when the name differs", () => {
    const merged = JSON.parse(
      replaceComponentAnalysis(current, "UNIT A", JSON.stringify({ Other: replacement })),
    );

    assert.deepEqual(merged["UNIT A"], replacement);
  });

  it("throws when the reply has other components but not this one", () => {
    assert.throws(
      () =>
        replaceComponentAnalysis(
          current,
          "UNIT A",
          JSON.stringify({ "UNIT B": [], "UNIT C": replacement }),
        ),
      (error: unknown) => error instanceof AnalysisParseError,
    );
  });

  it("throws when this component is not already in the analysis", () => {
    assert.throws(
      () =>
        replaceComponentAnalysis(
          current,
          "UNIT Z",
          JSON.stringify({ "UNIT Z": replacement }),
        ),
      (error: unknown) => error instanceof AnalysisParseError,
    );
  });
});
