/** Longest side of the frame passed to blurMeter. Keeps the variance scale stable. */
export const ANALYSIS_LONG_EDGE = 480;

/** One blur frame per this many seconds of video. */
export const SAMPLE_INTERVAL_SECONDS = 11;

/**
 * Median variance at or below this scores 1 and is blurry.
 * Later routing uses that boolean to pick the LLM.
 */
export const BLURRY_VARIANCE = 1000;

export function varianceIsBlurry(variance: number): boolean {
  return variance <= BLURRY_VARIANCE;
}

/**
 * Variance of the Laplacian. Score 1 is at `thresholdMin`, score 10 at `thresholdMax`.
 * Accepts an ImageBitmap so it can run on a worker OffscreenCanvas.
 */
export async function blurMeter(
  source: ImageBitmap,
  opts: { thresholdMin?: number; thresholdMax?: number } = {},
): Promise<{ score: number; variance: number }> {
  const thresholdMin = opts.thresholdMin ?? BLURRY_VARIANCE;
  const thresholdMax = Math.max(opts.thresholdMax ?? 1000, thresholdMin + 1);
  const width = source.width;
  const height = source.height;

  if (width < 3 || height < 3) {
    throw new Error("Source has invalid dimensions");
  }

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("Could not read a video frame.");
  }

  context.drawImage(source, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);

  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 1) {
    gray[pixel] =
      0.299 * (data[index] ?? 0) +
      0.587 * (data[index + 1] ?? 0) +
      0.114 * (data[index + 2] ?? 0);
  }

  const lap = new Float32Array(width * height);
  const at = (x: number, y: number) => y * width + x;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = at(x, y);
      lap[index] =
        4 * (gray[index] ?? 0) -
        (gray[at(x - 1, y)] ?? 0) -
        (gray[at(x + 1, y)] ?? 0) -
        (gray[at(x, y - 1)] ?? 0) -
        (gray[at(x, y + 1)] ?? 0);
    }
  }

  let sum = 0;
  let sumSq = 0;
  const count = (width - 2) * (height - 2);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const value = lap[at(x, y)] ?? 0;
      sum += value;
      sumSq += value * value;
    }
  }

  const mean = sum / count;
  const variance = sumSq / count - mean * mean;
  const span = thresholdMax - thresholdMin;
  const norm = Math.max(0, Math.min(1, (variance - thresholdMin) / span));
  const score = Math.round(1 + 9 * norm);

  return { score, variance };
}
