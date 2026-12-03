import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sourcePageRefs } from "./source-page-refs";

describe("sourcePageRefs", () => {
  it("maps merged pages in file order", () => {
    assert.deepEqual(sourcePageRefs([2, 1]), [
      { sourceIndex: 0, page: 1 },
      { sourceIndex: 0, page: 2 },
      { sourceIndex: 1, page: 1 },
    ]);
  });

  it("returns no refs for an empty list", () => {
    assert.deepEqual(sourcePageRefs([]), []);
  });
});
