import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AnalysisParseError,
  matchesDrawingLabel,
  parseAnalysis,
  timestampSeconds,
} from "./parse-analysis";

const sample = `{
  "UNIT A": [
    {
      "timestamp": "00:34",
      "search_window": "00:31",
      "reason": "Upright height clearly measured at 5180mm",
      "matches_drawing": true
    },
    {
      "timestamp": "00:52",
      "search_window": "00:49",
      "reason": "Base plate with 4 floor anchor bolts",
      "matches_drawing": "unlisted"
    },
    {
      "timestamp": "01:03",
      "search_window": "01:00",
      "reason": "Tape measure held across bay width; no sharper frame exists in shot and blur prevents confirming 1200mm",
      "matches_drawing": "uncertain"
    }
  ],
  "UNIT B": [
    {
      "timestamp": "01:58",
      "search_window": "01:55",
      "reason": "Cantilever arm length clearly measured at 900mm (drawing specifies 1200mm)",
      "matches_drawing": false
    }
  ],
  "UNIT C": []
}`;

describe("timestampSeconds", () => {
  it("reads a zero-padded MM:SS timestamp", () => {
    assert.equal(timestampSeconds("00:47"), 47);
    assert.equal(timestampSeconds("02:12"), 132);
    assert.equal(timestampSeconds("00:00"), 0);
  });

  it("returns null for a timestamp that is not MM:SS", () => {
    assert.equal(timestampSeconds("nope"), null);
    assert.equal(timestampSeconds("2:12:00"), null);
    assert.equal(timestampSeconds("00:60"), null);
  });
});

describe("matchesDrawingLabel", () => {
  it("names each matches_drawing value", () => {
    assert.equal(matchesDrawingLabel(true), "Matches drawing");
    assert.equal(matchesDrawingLabel(false), "Does not match drawing");
    assert.equal(matchesDrawingLabel("uncertain"), "Uncertain");
    assert.equal(matchesDrawingLabel("unlisted"), "Not on drawing");
  });
});

describe("parseAnalysis", () => {
  it("keeps component order and converts each timestamp to seconds", () => {
    assert.deepEqual(parseAnalysis(sample), [
      {
        id: "UNIT A",
        reasons: [
          {
            timestamp: "00:34",
            seconds: 34,
            searchWindow: "00:31",
            reason: "Upright height clearly measured at 5180mm",
            matchesDrawing: true,
          },
          {
            timestamp: "00:52",
            seconds: 52,
            searchWindow: "00:49",
            reason: "Base plate with 4 floor anchor bolts",
            matchesDrawing: "unlisted",
          },
          {
            timestamp: "01:03",
            seconds: 63,
            searchWindow: "01:00",
            reason:
              "Tape measure held across bay width; no sharper frame exists in shot and blur prevents confirming 1200mm",
            matchesDrawing: "uncertain",
          },
        ],
      },
      {
        id: "UNIT B",
        reasons: [
          {
            timestamp: "01:58",
            seconds: 118,
            searchWindow: "01:55",
            reason: "Cantilever arm length clearly measured at 900mm (drawing specifies 1200mm)",
            matchesDrawing: false,
          },
        ],
      },
      { id: "UNIT C", reasons: [] },
    ]);
  });

  it("parses a json fence around the object", () => {
    const parsed = parseAnalysis("```json\n" + sample + "\n```");
    assert.equal(parsed[0]?.id, "UNIT A");
    assert.equal(parsed.length, 3);
  });

  it("skips a bad evidence row and keeps the valid one", () => {
    const text = JSON.stringify({
      "UNIT A": [
        { reason: "missing timestamp", matches_drawing: true },
        {
          timestamp: "00:10",
          search_window: "00:08",
          reason: "Steady frame of the upright",
          matches_drawing: true,
        },
      ],
    });
    assert.deepEqual(parseAnalysis(text), [
      {
        id: "UNIT A",
        reasons: [
          {
            timestamp: "00:10",
            seconds: 10,
            searchWindow: "00:08",
            reason: "Steady frame of the upright",
            matchesDrawing: true,
          },
        ],
      },
    ]);
  });

  it("throws when the root is not an object and keeps the raw reply", () => {
    assert.throws(
      () => parseAnalysis("[]"),
      (error: unknown) => {
        assert.ok(error instanceof AnalysisParseError);
        assert.equal(error.raw, "[]");
        return true;
      },
    );
    assert.throws(
      () => parseAnalysis("not json"),
      (error: unknown) => {
        assert.ok(error instanceof AnalysisParseError);
        assert.equal(error.raw, "not json");
        return true;
      },
    );
  });
});
