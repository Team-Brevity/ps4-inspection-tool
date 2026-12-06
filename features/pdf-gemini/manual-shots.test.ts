import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mergeFrames,
  shotsForComponent,
  unitEntries,
  type SharedShot,
} from "./manual-shots";

const UNIT_A = "UNIT A";
const UNIT_B = "UNIT B";

function shot(
  id: string,
  seconds: number,
  componentIds: string[],
): SharedShot {
  return { id, seconds, url: `blob:${id}`, title: id, componentIds };
}

describe("mergeFrames", () => {
  it("orders anchor, neighbors, and manual frames by time", () => {
    const merged = mergeFrames(
      { id: "anchor", seconds: 70, url: "blob:anchor" },
      [
        { id: "near", seconds: 74, url: "blob:near" },
        { id: "early", seconds: 68, url: "blob:early" },
      ],
      [
        { id: "manual-late", seconds: 74, url: "blob:manual-late" },
        { id: "manual-mid", seconds: 70, url: "blob:manual-mid" },
      ],
    );

    assert.deepEqual(
      merged.map((frame) => [frame.id, frame.role]),
      [
        ["early", "neighbor"],
        ["anchor", "anchor"],
        ["manual-mid", "manual"],
        ["near", "neighbor"],
        ["manual-late", "manual"],
      ],
    );
  });

  it("keeps a frame at 1:14 after a frame at 1:10", () => {
    const merged = mergeFrames(
      { id: "anchor", seconds: 34, url: "blob:anchor" },
      [],
      [
        { id: "at-1-14", seconds: 74, url: "blob:1-14" },
        { id: "at-1-10", seconds: 70, url: "blob:1-10" },
      ],
    );

    assert.deepEqual(
      merged.map((frame) => frame.id),
      ["anchor", "at-1-10", "at-1-14"],
    );
  });
});

describe("shotsForComponent", () => {
  it("returns the same shot objects for the components they belong to", () => {
    const shared = shot("shared", 12, [UNIT_A, UNIT_B]);
    const onlyB = shot("only-b", 20, [UNIT_B]);
    const shots = [shared, onlyB];

    const forA = shotsForComponent(shots, UNIT_A);

    assert.equal(forA.length, 1);
    assert.equal(forA[0], shared);
    assert.equal(shotsForComponent(shots, UNIT_B)[1], onlyB);
  });
});

describe("unitEntries", () => {
  it("interleaves observations and shared shots by time", () => {
    const early = shot("early", 34, [UNIT_A]);
    const late = shot("late", 90, [UNIT_A]);
    const entries = unitEntries(
      [{ seconds: 52 }, { seconds: 34 }, { seconds: 63 }],
      [late, early],
    );

    assert.deepEqual(
      entries.map((entry) =>
        entry.kind === "reason" ? `reason:${entry.index}` : entry.shot.id,
      ),
      ["reason:1", "early", "reason:0", "reason:2", "late"],
    );
  });
});
