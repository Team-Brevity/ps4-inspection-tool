export const LAPLACIAN_WEIGHT = 0.65;
export const MOTION_WEIGHT = 0.35;
export const SCORE_LONG_EDGE = 160;

/** Added to an inclusive window end. CanvasSink stops before its end timestamp. */
export const CANVAS_END_SLACK = 0.0001;

const NEAR_OFFSET_SECONDS = 0.75;
const FAR_OFFSET_SECONDS = 1.5;

export type FramePlace = "before-far" | "before-near" | "after-near" | "after-far";

export type TimeWindow = {
  place: FramePlace;
  start: number;
  end: number;
  startInclusive: boolean;
  endInclusive: boolean;
};

export type RankCandidate = {
  seconds: number;
  laplacian: number;
  motion: number;
};

type WindowDraft = TimeWindow;

export function searchWindows(anchor: number, duration: number): TimeWindow[] {
  const drafts: WindowDraft[] = [
    {
      place: "before-far",
      start: anchor - FAR_OFFSET_SECONDS,
      end: anchor - NEAR_OFFSET_SECONDS,
      startInclusive: true,
      endInclusive: false,
    },
    {
      place: "before-near",
      start: anchor - NEAR_OFFSET_SECONDS,
      end: anchor,
      startInclusive: true,
      endInclusive: false,
    },
    {
      place: "after-near",
      start: anchor,
      end: anchor + NEAR_OFFSET_SECONDS,
      startInclusive: false,
      endInclusive: true,
    },
    {
      place: "after-far",
      start: anchor + NEAR_OFFSET_SECONDS,
      end: anchor + FAR_OFFSET_SECONDS,
      startInclusive: false,
      endInclusive: true,
    },
  ];
  const windows: TimeWindow[] = [];
  for (const draft of drafts) {
    const start = Math.max(0, draft.start);
    const end = Math.min(Math.max(0, duration), draft.end);
    if (!hasSpan(start, end, draft.startInclusive, draft.endInclusive)) {
      continue;
    }
    windows.push({
      place: draft.place,
      start,
      end,
      startInclusive: draft.startInclusive,
      endInclusive: draft.endInclusive,
    });
  }
  return windows;
}

export function timestampInWindow(timestamp: number, window: TimeWindow): boolean {
  const afterStart = window.startInclusive
    ? timestamp >= window.start
    : timestamp > window.start;
  const beforeEnd = window.endInclusive ? timestamp <= window.end : timestamp < window.end;
  return afterStart && beforeEnd;
}

export function canvasRange(window: TimeWindow): { start: number; end: number } | null {
  const end = window.endInclusive ? window.end + CANVAS_END_SLACK : window.end;
  if (end <= window.start) {
    return null;
  }
  return { start: window.start, end };
}

export function scoreSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  const scale = longEdge > SCORE_LONG_EDGE ? SCORE_LONG_EDGE / longEdge : 1;
  return {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
  };
}

export function grayscale(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  const gray = new Float32Array(width * height);
  const pixels = Math.min(gray.length, Math.floor(data.length / 4));
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const index = pixel * 4;
    gray[pixel] =
      0.299 * (data[index] ?? 0) +
      0.587 * (data[index + 1] ?? 0) +
      0.114 * (data[index + 2] ?? 0);
  }
  return gray;
}

export function laplacianVariance(
  gray: Float32Array,
  width: number,
  height: number,
): number {
  if (width < 3 || height < 3) {
    return 0;
  }
  const at = (x: number, y: number) => y * width + x;
  let sum = 0;
  let sumSq = 0;
  const count = (width - 2) * (height - 2);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = at(x, y);
      const value =
        4 * (gray[index] ?? 0) -
        (gray[at(x - 1, y)] ?? 0) -
        (gray[at(x + 1, y)] ?? 0) -
        (gray[at(x, y - 1)] ?? 0) -
        (gray[at(x, y + 1)] ?? 0);
      sum += value;
      sumSq += value * value;
    }
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

export function meanAbsDiff(left: Float32Array, right: Float32Array): number {
  const count = Math.min(left.length, right.length);
  if (count === 0) {
    return 0;
  }
  let sum = 0;
  for (let index = 0; index < count; index += 1) {
    sum += Math.abs((left[index] ?? 0) - (right[index] ?? 0));
  }
  return sum / count;
}

export function motionsFor(frames: Float32Array[]): number[] {
  return frames.map((frame, index) => {
    const diffs: number[] = [];
    const previous = frames[index - 1];
    const next = frames[index + 1];
    if (previous) {
      diffs.push(meanAbsDiff(previous, frame));
    }
    if (next) {
      diffs.push(meanAbsDiff(frame, next));
    }
    if (diffs.length === 0) {
      return 0;
    }
    return diffs.reduce((sum, value) => sum + value, 0) / diffs.length;
  });
}

export function pickSharpest(candidates: RankCandidate[]): RankCandidate | null {
  if (candidates.length === 0) {
    return null;
  }
  if (candidates.length === 1) {
    return candidates[0] ?? null;
  }
  const sharpness = normalize(
    candidates.map((candidate) => candidate.laplacian),
    1,
  );
  const motion = normalize(
    candidates.map((candidate) => candidate.motion),
    0,
  );
  let bestIndex = 0;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < candidates.length; index += 1) {
    const score =
      LAPLACIAN_WEIGHT * (sharpness[index] ?? 0) +
      MOTION_WEIGHT * (1 - (motion[index] ?? 0));
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return candidates[bestIndex] ?? null;
}

function hasSpan(
  start: number,
  end: number,
  startInclusive: boolean,
  endInclusive: boolean,
): boolean {
  if (end > start) {
    return true;
  }
  return end === start && startInclusive && endInclusive;
}

function normalize(values: number[], flat: number): number[] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!(max > min)) {
    return values.map(() => flat);
  }
  const span = max - min;
  return values.map((value) => (value - min) / span);
}
