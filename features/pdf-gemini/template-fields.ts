import type { Box } from "./parse-extraction";

export type FieldBinding = { kind: "text" } | { kind: "images"; max: number };

export const fieldBindings = {
  Project_name: { kind: "text" },
  Plan_reference: { kind: "images", max: 6 },
} as const satisfies Record<string, FieldBinding>;

export type PagePercent = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ImageCell = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TextAlign = "left" | "center" | "right";

export type TextStyle = {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  align: TextAlign;
};

export type ImageDrag =
  | { kind: "frame"; seconds: number; alt: string; previewUrl?: string }
  | { kind: "crop"; sourceIndex: number; page: number; box: Box; alt: string };

const INSET = 0.06;
const GAP = 0.04;
const TEXT_SIZE_MIN = 8;
const TEXT_SIZE_MAX = 96;

export const IMAGE_DRAG_TYPE = "application/x-inspection-image";
export const FULL_CROP_SCALE = 8;
export const FULL_CROP_LONG_EDGE = 8192;
export const TEXT_FONTS = ["Arial", "Times New Roman", "Courier New"] as const;

export function bindingFor(name: string): FieldBinding | null {
  if (!Object.prototype.hasOwnProperty.call(fieldBindings, name)) {
    return null;
  }
  return fieldBindings[name as keyof typeof fieldBindings];
}

export function pdfRectToPercents(
  rect: ArrayLike<number>,
  page: { width: number; height: number },
): PagePercent | null {
  if (rect.length !== 4 || !(page.width > 0) || !(page.height > 0)) {
    return null;
  }
  const values = [rect[0], rect[1], rect[2], rect[3], page.width, page.height];
  if (values.some((value) => !Number.isFinite(value))) {
    return null;
  }
  const leftPt = Math.min(rect[0], rect[2]);
  const rightPt = Math.max(rect[0], rect[2]);
  const bottomPt = Math.min(rect[1], rect[3]);
  const topPt = Math.max(rect[1], rect[3]);
  return {
    left: (leftPt / page.width) * 100,
    top: ((page.height - topPt) / page.height) * 100,
    width: ((rightPt - leftPt) / page.width) * 100,
    height: ((topPt - bottomPt) / page.height) * 100,
  };
}

export function imageCells(
  count: number,
  field: { width: number; height: number },
): ImageCell[] {
  const grid = gridFor(count);
  if (!grid || !(field.width > 0) || !(field.height > 0)) {
    return [];
  }
  const shorter = Math.min(field.width, field.height);
  const insetX = (INSET * shorter) / field.width;
  const insetY = (INSET * shorter) / field.height;
  const gapX = (GAP * shorter) / field.width;
  const gapY = (GAP * shorter) / field.height;
  const innerWidth = 1 - insetX * 2;
  const innerHeight = 1 - insetY * 2;
  const cellWidth = (innerWidth - gapX * (grid.cols - 1)) / grid.cols;
  const cellHeight = (innerHeight - gapY * (grid.rows - 1)) / grid.rows;
  return grid.spots.map((spot) => ({
    x: insetX + spot.col * (cellWidth + gapX),
    y: insetY + spot.row * (cellHeight + gapY),
    width: cellWidth,
    height: cellHeight,
  }));
}

export function placeImage<T>(items: readonly T[], next: T, max: number): T[] | null {
  if (items.length >= max) {
    return null;
  }
  return [...items, next];
}

export function removeImage<T extends { id: string }>(items: readonly T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

export function encodeImageDrag(drag: ImageDrag): string {
  return JSON.stringify(drag);
}

export function decodeImageDrag(raw: string): ImageDrag | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.alt !== "string") {
    return null;
  }
  if (record.kind === "frame") {
    if (typeof record.seconds !== "number" || !Number.isFinite(record.seconds) || record.seconds < 0) {
      return null;
    }
    if (record.previewUrl !== undefined && typeof record.previewUrl !== "string") {
      return null;
    }
    return {
      kind: "frame",
      seconds: record.seconds,
      alt: record.alt,
      ...(typeof record.previewUrl === "string" && record.previewUrl !== ""
        ? { previewUrl: record.previewUrl }
        : {}),
    };
  }
  if (record.kind === "crop") {
    if (
      typeof record.sourceIndex !== "number" ||
      !Number.isInteger(record.sourceIndex) ||
      record.sourceIndex < 0 ||
      typeof record.page !== "number" ||
      !Number.isInteger(record.page) ||
      record.page < 1 ||
      !isBox(record.box)
    ) {
      return null;
    }
    return {
      kind: "crop",
      sourceIndex: record.sourceIndex,
      page: record.page,
      box: record.box,
      alt: record.alt,
    };
  }
  return null;
}

export function fullCropScale(crop: { width: number; height: number }): number {
  const longEdge = Math.max(crop.width, crop.height);
  if (!(longEdge > 0)) {
    return FULL_CROP_SCALE;
  }
  if (longEdge * FULL_CROP_SCALE <= FULL_CROP_LONG_EDGE) {
    return FULL_CROP_SCALE;
  }
  return FULL_CROP_LONG_EDGE / longEdge;
}

export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) {
    return TEXT_SIZE_MIN;
  }
  return Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, size));
}

export function defaultTextStyle(fieldHeightPx: number): TextStyle {
  return {
    fontFamily: "Arial",
    fontSize: clampFontSize(fieldHeightPx * 0.6),
    bold: false,
    italic: false,
    color: "#1c1917",
    align: "left",
  };
}

function gridFor(count: number): { cols: number; rows: number; spots: { col: number; row: number }[] } | null {
  if (count === 5) {
    return {
      cols: 3,
      rows: 2,
      spots: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 2, row: 0 },
        { col: 0.5, row: 1 },
        { col: 1.5, row: 1 },
      ],
    };
  }
  const shape: Record<number, { cols: number; rows: number }> = {
    1: { cols: 1, rows: 1 },
    2: { cols: 2, rows: 1 },
    3: { cols: 3, rows: 1 },
    4: { cols: 2, rows: 2 },
    6: { cols: 3, rows: 2 },
  };
  const grid = shape[count];
  if (!grid) {
    return null;
  }
  const spots: { col: number; row: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      spots.push({ col, row });
    }
  }
  return { ...grid, spots };
}

function isBox(value: unknown): value is Box {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}
