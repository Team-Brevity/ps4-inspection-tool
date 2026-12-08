import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropPageKeys, valuesOnPage } from "./drop-page-keys";

describe("dropPageKeys", () => {
  it("drops the page and shifts later pages on that sheet", () => {
    const next = dropPageKeys(
      {
        "main:0:title": "keep",
        "main:1:note": "gone",
        "main:2:note": "shift",
        "extra:0:note": "other",
        "main:10:note": "ten",
      },
      "main",
      1,
    );
    assert.deepEqual(next, {
      "main:0:title": "keep",
      "main:1:note": "shift",
      "extra:0:note": "other",
      "main:9:note": "ten",
    });
  });

  it("reads only the values stored on that page", () => {
    assert.deepEqual(valuesOnPage({ "main:1:a": "a", "main:1:b": "b", "main:2:a": "c" }, "main", 1), [
      "a",
      "b",
    ]);
  });
});
