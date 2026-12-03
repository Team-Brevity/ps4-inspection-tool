import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ExtractionParseError, parseExtraction } from "./parse-extraction";

const sample = {
  floorplan: [1],
  component_drawings: [
    {
      page: 2,
      components: [
        {
          name: "Unit A",
          bounding_box: [120, 45, 410, 930],
        },
      ],
    },
  ],
  component_details: [
    {
      page: 2,
      details: [
        {
          components: ["Unit A", "Unit C"],
          bounding_box: [520, 610, 780, 960],
        },
      ],
    },
  ],
};

describe("parseExtraction", () => {
  it("parses floorplans, named drawings, and details", () => {
    assert.deepEqual(parseExtraction(JSON.stringify(sample)), sample);
  });

  it("parses a json fence around the object", () => {
    const fenced = "```json\n" + JSON.stringify(sample) + "\n```";
    assert.deepEqual(parseExtraction(fenced), sample);
  });

  it("throws on invalid JSON and keeps the raw reply", () => {
    assert.throws(
      () => parseExtraction("not json"),
      (error: unknown) => {
        assert.ok(error instanceof ExtractionParseError);
        assert.equal(error.raw, "not json");
        return true;
      },
    );
  });

  it("throws when an array is missing", () => {
    const body = { ...sample } as Partial<typeof sample>;
    delete body.floorplan;
    assert.throws(() => parseExtraction(JSON.stringify(body)), ExtractionParseError);
  });

  it("throws when a page is not an integer", () => {
    const body = {
      ...sample,
      floorplan: [1.5],
    };
    assert.throws(() => parseExtraction(JSON.stringify(body)), ExtractionParseError);
  });

  it("throws when a box is not four numbers", () => {
    const body = {
      floorplan: [],
      component_drawings: [
        {
          page: 1,
          components: [{ name: "Unit A", bounding_box: [1, 2, 3] }],
        },
      ],
      component_details: [],
    };
    assert.throws(() => parseExtraction(JSON.stringify(body)), ExtractionParseError);
  });

  it("throws when a drawing has no name", () => {
    const body = {
      floorplan: [],
      component_drawings: [
        {
          page: 1,
          components: [{ bounding_box: [0, 0, 10, 10] }],
        },
      ],
      component_details: [],
    };
    assert.throws(() => parseExtraction(JSON.stringify(body)), ExtractionParseError);
  });

  it("accepts an empty components list on a detail", () => {
    const body = {
      floorplan: [],
      component_drawings: [],
      component_details: [
        {
          page: 1,
          details: [{ components: [], bounding_box: [0, 0, 10, 10] }],
        },
      ],
    };
    assert.deepEqual(parseExtraction(JSON.stringify(body)), body);
  });

  it("throws when a detail has no components list", () => {
    const body = {
      floorplan: [],
      component_drawings: [],
      component_details: [
        {
          page: 1,
          details: [{ bounding_box: [0, 0, 10, 10] }],
        },
      ],
    };
    assert.throws(
      () => parseExtraction(JSON.stringify(body)),
      (error: unknown) => {
        assert.ok(error instanceof ExtractionParseError);
        assert.equal(error.message, "A detail has no components.");
        return true;
      },
    );
  });

  it("throws when a detail component name is empty", () => {
    const body = {
      floorplan: [],
      component_drawings: [],
      component_details: [
        {
          page: 1,
          details: [{ components: ["Unit A", ""], bounding_box: [0, 0, 10, 10] }],
        },
      ],
    };
    assert.throws(
      () => parseExtraction(JSON.stringify(body)),
      (error: unknown) => {
        assert.ok(error instanceof ExtractionParseError);
        assert.equal(error.message, "A detail component name is empty.");
        return true;
      },
    );
  });

  it("accepts empty arrays", () => {
    assert.deepEqual(
      parseExtraction(
        JSON.stringify({
          floorplan: [],
          component_drawings: [],
          component_details: [],
        }),
      ),
      {
        floorplan: [],
        component_drawings: [],
        component_details: [],
      },
    );
  });

  it("ignores extra fields", () => {
    const body = { ...sample, note: "ignore me" };
    assert.deepEqual(parseExtraction(JSON.stringify(body)), sample);
  });
});
