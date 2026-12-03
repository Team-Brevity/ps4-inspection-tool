import type { Box } from "./parse-extraction";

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
  const [ymin, xmin, ymax, xmax] = clampBox(box);
  const x = (xmin / 1000) * viewport.width;
  const y = (ymin / 1000) * viewport.height;
  const width = ((xmax - xmin) / 1000) * viewport.width;
  const height = ((ymax - ymin) / 1000) * viewport.height;
  if (width <= 0 || height <= 0) {
    return { status: "skip", note: "Skipped a bounding box with no area." };
  }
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
