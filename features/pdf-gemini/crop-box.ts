import type { Box } from "./parse-extraction";

/** Normalized page units (0–1000) added on every edge so tight boxes keep dimension lines. */
export const BOX_PAD = 20;

export function clampBox(box: Box): Box {
  return box.map((value) => {
    if (!Number.isFinite(value)) {
      throw new Error("Bounding box values must be finite.");
    }
    return Math.min(1000, Math.max(0, value));
  }) as Box;
}

export type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  transform: [number, number, number, number, number, number];
};

export type CropOutcome =
  | { status: "crop"; rect: CropRect }
  | { status: "skip"; note: string };

export function cropBox(
  box: Box,
  viewport: { width: number; height: number },
): CropOutcome {
  const clamped = clampBox(box);
  const [rawYmin, rawXmin, rawYmax, rawXmax] = clamped;
  if (rawYmax <= rawYmin || rawXmax <= rawXmin) {
    return { status: "skip", note: "Skipped a bounding box with no area." };
  }
  const [ymin, xmin, ymax, xmax] = clampBox([
    rawYmin - BOX_PAD,
    rawXmin - BOX_PAD,
    rawYmax + BOX_PAD,
    rawXmax + BOX_PAD,
  ]);
  const x = (xmin / 1000) * viewport.width;
  const y = (ymin / 1000) * viewport.height;
  const width = ((xmax - xmin) / 1000) * viewport.width;
  const height = ((ymax - ymin) / 1000) * viewport.height;
  return {
    status: "crop",
    rect: {
      x,
      y,
      width,
      height,
      transform: [1, 0, 0, 1, 0 - x, 0 - y],
    },
  };
}

export function pageStatus(page: number, numPages: number): "keep" | "skip" {
  if (!Number.isInteger(page) || page < 1 || page > numPages) {
    return "skip";
  }
  return "keep";
}
