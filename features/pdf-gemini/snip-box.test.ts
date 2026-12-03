import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boxFromCorners, fitBoxTransform, pointOnPage } from "./snip-box";

describe("pointOnPage", () => {
  const rect = { left: 100, top: 50, width: 200, height: 400 };

  it("maps the page rectangle onto 0-1000", () => {
    assert.deepEqual(pointOnPage(100, 50, rect), { x: 0, y: 0 });
    assert.deepEqual(pointOnPage(200, 250, rect), { x: 500, y: 500 });
    assert.deepEqual(pointOnPage(300, 450, rect), { x: 1000, y: 1000 });
  });

  it("clamps a point outside the page", () => {
    assert.deepEqual(pointOnPage(0, 0, rect), { x: 0, y: 0 });
    assert.deepEqual(pointOnPage(900, 900, rect), { x: 1000, y: 1000 });
  });
});

describe("boxFromCorners", () => {
  it("orders either drag direction into ymin xmin ymax xmax", () => {
    assert.deepEqual(boxFromCorners(100, 200, 400, 800), [200, 100, 800, 400]);
    assert.deepEqual(boxFromCorners(400, 800, 100, 200), [200, 100, 800, 400]);
  });

  it("clamps each edge into 0-1000", () => {
    assert.deepEqual(boxFromCorners(-10, -20, 1100, 500), [0, 0, 500, 1000]);
  });

  it("rejects a flat box", () => {
    assert.equal(boxFromCorners(10, 10, 10, 80), null);
    assert.equal(boxFromCorners(-5, -5, -1, 100), null);
  });
});

describe("fitBoxTransform", () => {
  const viewport = { width: 800, height: 600 };
  const content = { width: 1000, height: 1000 };

  it("centers a partial box and fills the tighter axis", () => {
    assert.deepEqual(fitBoxTransform(viewport, content, [0, 0, 500, 500]), {
      scale: 1.2,
      positionX: 100,
      positionY: 0,
    });
  });

  it("fits a full-page box inside the viewport", () => {
    assert.deepEqual(fitBoxTransform(viewport, content, [0, 0, 1000, 1000]), {
      scale: 0.6,
      positionX: 100,
      positionY: 0,
    });
  });

  it("clamps the scale to the given limits and still centers the box", () => {
    assert.deepEqual(
      fitBoxTransform(viewport, content, [0, 0, 100, 100], {
        minScale: 0.25,
        maxScale: 4,
      }),
      {
        scale: 4,
        positionX: 200,
        positionY: 100,
      },
    );
  });
});
