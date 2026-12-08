import type { Box } from "./parse-extraction";

export type ImageLayout = "grid" | "row" | "column";

export type FieldBinding =
  | { kind: "text"; line: "single" | "multi" }
  | { kind: "date" }
  | { kind: "images"; max: number; layout: ImageLayout }
  | { kind: "check"; color: "green" | "red" };

export const fieldBindings = {
  Text: { kind: "text", line: "single" },
  textarea: { kind: "text", line: "multi" },
  Date: { kind: "date" },
  Plan_horizontal: { kind: "images", max: 2, layout: "row" },
  Plan_vertical: { kind: "images", max: 2, layout: "column" },
  img: { kind: "images", max: 6, layout: "grid" },
  checkbox_green: { kind: "check", color: "green" },
  checkbox_red: { kind: "check", color: "red" },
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
  color: string;
  align: TextAlign;
};

export type ImageDrag =
  | { kind: "frame"; seconds: number; alt: string; previewUrl?: string }
  | { kind: "crop"; sourceIndex: number; page: number; box: Box; alt: string }
  | { kind: "file"; url: string; alt: string };

const INSET_X = 0.06;
const INSET_Y = 0.02;
const GAP = 0.04;
export const TEXT_SIZE_MIN = 8;
export const TEXT_SIZE_MAX = 38;

export const IMAGE_DRAG_TYPE = "application/x-inspection-image";
export const FIELD_BORDER_PAD_PT = 0;
export const CHECK_COLORS = { green: "#15803d", red: "#b91c1c" } as const;
export const FULL_CROP_SCALE = 8;
export const FULL_CROP_LONG_EDGE = 8192;
export const TEXT_FONTS = ["Arial", "Times New Roman", "Courier New"] as const;

export function bindingFor(name: string): FieldBinding | null {
  const base = name.replace(/_\d+$/, "");
  if (!Object.prototype.hasOwnProperty.call(fieldBindings, base)) {
    return null;
  }
  return fieldBindings[base as keyof typeof fieldBindings];
}

export function checkSibling(name: string): string | null {
  const suffix = name.match(/_\d+$/)?.[0] ?? "";
  const base = name.replace(/_\d+$/, "");
  if (base === "checkbox_green") {
    return `checkbox_red${suffix}`;
  }
  if (base === "checkbox_red") {
    return `checkbox_green${suffix}`;
  }
  return null;
}

export function formatFieldDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
  return `${day}/${month}/${year}`;
}

export function fieldCoverBox(
  box: PagePercent,
  page: { width: number; height: number },
): PagePercent {
  if (!(page.width > 0) || !(page.height > 0)) {
    return box;
  }
  const padX = (FIELD_BORDER_PAD_PT / page.width) * 100;
  const padY = (FIELD_BORDER_PAD_PT / page.height) * 100;
  return {
    left: box.left - padX,
    top: box.top - padY,
    width: box.width + padX * 2,
    height: box.height + padY * 2,
  };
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
  layout: ImageLayout = "grid",
): ImageCell[] {
  const grid = gridFor(count, layout);
  if (!grid || !(field.width > 0) || !(field.height > 0)) {
    return [];
  }
  const shorter = Math.min(field.width, field.height);
  const horizontal = count > 3 ? 0.5 : 1;
  const insetX = (INSET_X * horizontal * shorter) / field.width;
  const insetY = (INSET_Y * shorter) / field.height;
  const gapX = (GAP * horizontal * shorter) / field.width;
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

export function figureIndexes(counts: readonly number[]): number[][] {
  let next = 1;
  return counts.map((count) => {
    const numbers: number[] = [];
    for (let index = 0; index < count; index += 1) {
      numbers.push(next);
      next += 1;
    }
    return numbers;
  });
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
  if (record.kind === "file") {
    if (typeof record.url !== "string" || !record.url.startsWith("blob:")) {
      return null;
    }
    return { kind: "file", url: record.url, alt: record.alt };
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

export function httpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) {
    return TEXT_SIZE_MIN;
  }
  return Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, size));
}

// A half-typed size such as "1" is not committed, so the field can be edited.
export function fontSizeFromInput(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const size = Number(raw);
  if (size < TEXT_SIZE_MIN || size > TEXT_SIZE_MAX) {
    return null;
  }
  return size;
}

export function defaultTextStyle(fieldHeightPx: number): TextStyle {
  return {
    fontFamily: "Arial",
    fontSize: clampFontSize(fieldHeightPx * 0.8),
    color: "#1c1917",
    align: "left",
  };
}

function gridFor(
  count: number,
  layout: ImageLayout,
): { cols: number; rows: number; spots: { col: number; row: number }[] } | null {
  if (count === 2 && layout === "column") {
    return {
      cols: 1,
      rows: 2,
      spots: [
        { col: 0, row: 0 },
        { col: 0, row: 1 },
      ],
    };
  }
  if (count === 2 && layout === "row") {
    return {
      cols: 2,
      rows: 1,
      spots: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
      ],
    };
  }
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
