import { clampBox } from "./crop-box";
import type { Box } from "./parse-extraction";

export const SNIP_MIN_SCALE = 0.25;
export const SNIP_MAX_SCALE = 8;

export type PageRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type FitTransform = {
  scale: number;
  positionX: number;
  positionY: number;
};

function clampUnit(value: number): number {
  return Math.min(1000, Math.max(0, value));
}

export function pointOnPage(
  clientX: number,
  clientY: number,
  rect: PageRect,
): { x: number; y: number } {
  const x = ((clientX - rect.left) / rect.width) * 1000;
  const y = ((clientY - rect.top) / rect.height) * 1000;
  return { x: clampUnit(x), y: clampUnit(y) };
}

export function boxFromCorners(
  ax: number,
  ay: number,
  bx: number,
  by: number,
): Box | null {
  const box = clampBox([
    Math.min(ay, by),
    Math.min(ax, bx),
    Math.max(ay, by),
    Math.max(ax, bx),
  ]);
  if (box[2] <= box[0] || box[3] <= box[1]) {
    return null;
  }
  return box;
}

export function fitBoxTransform(
  viewport: { width: number; height: number },
  content: { width: number; height: number },
  box: Box,
  limits: { minScale: number; maxScale: number } = {
    minScale: SNIP_MIN_SCALE,
    maxScale: SNIP_MAX_SCALE,
  },
): FitTransform {
  const [ymin, xmin, ymax, xmax] = box;
  const boxWidth = ((xmax - xmin) / 1000) * content.width;
  const boxHeight = ((ymax - ymin) / 1000) * content.height;
  const centerX = ((xmin + xmax) / 2000) * content.width;
  const centerY = ((ymin + ymax) / 2000) * content.height;
  const rawScale = Math.min(viewport.width / boxWidth, viewport.height / boxHeight);
  const scale = Math.min(limits.maxScale, Math.max(limits.minScale, rawScale));
  return {
    scale,
    positionX: viewport.width / 2 - centerX * scale,
    positionY: viewport.height / 2 - centerY * scale,
  };
}
