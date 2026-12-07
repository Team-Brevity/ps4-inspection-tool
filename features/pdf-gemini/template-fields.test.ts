import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FULL_CROP_LONG_EDGE,
  FULL_CROP_SCALE,
  IMAGE_DRAG_TYPE,
  bindingFor,
  decodeImageDrag,
  defaultTextStyle,
  encodeImageDrag,
  fullCropScale,
  imageCells,
  pdfRectToPercents,
  placeImage,
  removeImage,
} from "./template-fields";

const PAGE = { width: 764.985826771654, height: 1132.97952755906 };

describe("bindingFor", () => {
  it("maps the template names and ignores the rest", () => {
    assert.deepEqual(bindingFor("Project_name"), { kind: "text" });
    assert.deepEqual(bindingFor("Plan_reference"), { kind: "images", max: 6 });
    assert.equal(bindingFor("Other_field"), null);
  });
});

describe("pdfRectToPercents", () => {
  it("maps Project_name from PDF user space onto the page", () => {
    const box = pdfRectToPercents([244.969, 909.95, 727.031, 960.008], PAGE);

    assert.ok(box);
    assert.ok(Math.abs(box.left - 32.02268479061933) < 1e-9);
    assert.ok(Math.abs(box.top - 15.26695967152357) < 1e-9);
    assert.ok(Math.abs(box.width - 63.01580802279282) < 1e-9);
    assert.ok(Math.abs(box.height - 4.418261652780886) < 1e-9);
  });

  it("accepts a rect stored bottom-right first", () => {
    const forward = pdfRectToPercents([10, 20, 30, 50], { width: 100, height: 100 });
    const backward = pdfRectToPercents([30, 50, 10, 20], { width: 100, height: 100 });

    assert.deepEqual(forward, backward);
  });

  it("rejects a rect that is not four numbers", () => {
    assert.equal(pdfRectToPercents([0, 0, 1], { width: 100, height: 100 }), null);
    assert.equal(pdfRectToPercents([0, 0, 1, Number.NaN], { width: 100, height: 100 }), null);
  });
});

describe("imageCells", () => {
  it("insets by the shorter side on a wide field", () => {
    const [cell] = imageCells(1, { width: 400, height: 100 });

    assert.ok(cell);
    assert.ok(Math.abs(cell.x - 0.015) < 1e-9);
    assert.ok(Math.abs(cell.y - 0.06) < 1e-9);
    assert.ok(Math.abs(cell.width - 0.97) < 1e-9);
    assert.ok(Math.abs(cell.height - 0.88) < 1e-9);
  });

  it("places two cells in one row with a gap", () => {
    const cells = imageCells(2, { width: 400, height: 100 });

    assert.equal(cells.length, 2);
    assert.ok(Math.abs(cells[0].width - 0.48) < 1e-9);
    assert.ok(Math.abs(cells[1].x - 0.505) < 1e-9);
    assert.equal(cells[0].y, cells[1].y);
  });

  it("uses the grids for three through six", () => {
    const field = { width: 689, height: 248 };
    assert.equal(new Set(imageCells(3, field).map((cell) => cell.y)).size, 1);
    assert.equal(new Set(imageCells(4, field).map((cell) => cell.y)).size, 2);
    assert.equal(new Set(imageCells(6, field).map((cell) => cell.x)).size, 3);
    assert.equal(imageCells(6, field).length, 6);
  });

  it("centers the two bottom images when five are placed", () => {
    const cells = imageCells(5, { width: 689, height: 248 });
    const top = cells.filter((cell) => cell.y === cells[0].y);
    const bottom = cells.filter((cell) => cell.y !== cells[0].y);
    const left = Math.min(...bottom.map((cell) => cell.x));
    const right = Math.max(...bottom.map((cell) => cell.x + cell.width));

    assert.equal(top.length, 3);
    assert.equal(bottom.length, 2);
    assert.ok(Math.abs((left + right) / 2 - 0.5) < 1e-9);
  });

  it("keeps every cell inside the field without overlap", () => {
    const field = { width: 689.048, height: 248.058 };
    for (let count = 1; count <= 6; count += 1) {
      const cells = imageCells(count, field);
      assert.equal(cells.length, count);
      for (const cell of cells) {
        assert.ok(cell.x >= 0);
        assert.ok(cell.y >= 0);
        assert.ok(cell.x + cell.width <= 1 + 1e-9);
        assert.ok(cell.y + cell.height <= 1 + 1e-9);
      }
      for (let i = 0; i < cells.length; i += 1) {
        for (let j = i + 1; j < cells.length; j += 1) {
          const a = cells[i];
          const b = cells[j];
          const separated =
            a.x + a.width <= b.x + 1e-9 ||
            b.x + b.width <= a.x + 1e-9 ||
            a.y + a.height <= b.y + 1e-9 ||
            b.y + b.height <= a.y + 1e-9;
          assert.ok(separated);
        }
      }
    }
  });

  it("returns no cells outside 1 to 6", () => {
    assert.deepEqual(imageCells(0, { width: 100, height: 100 }), []);
    assert.deepEqual(imageCells(7, { width: 100, height: 100 }), []);
  });
});

describe("placeImage", () => {
  it("appends until the max, then rejects", () => {
    const first = placeImage([], { id: "a" }, 2);
    const second = placeImage(first ?? [], { id: "b" }, 2);
    const third = placeImage(second ?? [], { id: "c" }, 2);

    assert.deepEqual(first, [{ id: "a" }]);
    assert.deepEqual(second, [{ id: "a" }, { id: "b" }]);
    assert.equal(third, null);
  });
});

describe("removeImage", () => {
  it("drops only the named copy", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "a" }];

    assert.deepEqual(removeImage(items, "a"), [{ id: "b" }]);
  });
});

describe("image drag payload", () => {
  it("round-trips a frame and a crop", () => {
    const frame = {
      kind: "frame" as const,
      seconds: 12.5,
      alt: "Frame at 0:12.5",
      previewUrl: "blob:frame",
    };
    const crop = {
      kind: "crop" as const,
      sourceIndex: 1,
      page: 3,
      box: [10, 20, 30, 40] as [number, number, number, number],
      alt: "Beam, page 3",
    };

    assert.equal(IMAGE_DRAG_TYPE, "application/x-inspection-image");
    assert.deepEqual(decodeImageDrag(encodeImageDrag(frame)), frame);
    assert.deepEqual(decodeImageDrag(encodeImageDrag(crop)), crop);
  });

  it("rejects a payload that is not a known source", () => {
    assert.equal(decodeImageDrag("nope"), null);
    assert.equal(decodeImageDrag(JSON.stringify({ kind: "url", url: "blob:x" })), null);
    assert.equal(
      decodeImageDrag(JSON.stringify({ kind: "crop", sourceIndex: 0, page: 1, alt: "x" })),
      null,
    );
    assert.equal(
      decodeImageDrag(JSON.stringify({ kind: "frame", seconds: -1, alt: "x" })),
      null,
    );
  });
});

describe("fullCropScale", () => {
  it("stays at 8x until the long edge would pass 8192 px", () => {
    assert.equal(FULL_CROP_SCALE, 8);
    assert.equal(FULL_CROP_LONG_EDGE, 8192);
    assert.equal(fullCropScale({ width: 100, height: 40 }), 8);
    assert.equal(fullCropScale({ width: 2000, height: 10 }), 8192 / 2000);
    assert.equal(fullCropScale({ width: 0, height: 0 }), 8);
  });
});

describe("defaultTextStyle", () => {
  it("starts at 60 percent of the field height inside 8 to 96", () => {
    assert.deepEqual(defaultTextStyle(50), {
      fontFamily: "Arial",
      fontSize: 30,
      bold: false,
      italic: false,
      color: "#1c1917",
      align: "left",
    });
    assert.equal(defaultTextStyle(4).fontSize, 8);
    assert.equal(defaultTextStyle(400).fontSize, 96);
  });
});
