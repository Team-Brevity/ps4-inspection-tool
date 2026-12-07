import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { opensAnalysisOnSend, testAnalysisText } from "./test-analysis";

describe("testAnalysisText", () => {
  it("returns null unless APP_ENV is test", () => {
    let reads = 0;
    const readMock = () => {
      reads += 1;
      return "{\"UNIT A\":[]}";
    };

    assert.equal(testAnalysisText(undefined, readMock), null);
    assert.equal(testAnalysisText("production", readMock), null);
    assert.equal(reads, 0);
  });

  it("returns the mock analysis text when APP_ENV is test", () => {
    const text = "{\"UNIT A\":[]}";
    assert.equal(
      testAnalysisText("test", () => text),
      text,
    );
  });
});

describe("opensAnalysisOnSend", () => {
  it("opens analysis only after Analyze PDF when the mock is on", () => {
    assert.equal(opensAnalysisOnSend("{\"UNIT A\":[]}", true), true);
    assert.equal(opensAnalysisOnSend("{\"UNIT A\":[]}", false), false);
    assert.equal(opensAnalysisOnSend(null, true), false);
  });
});
