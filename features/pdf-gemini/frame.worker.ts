import { ALL_FORMATS, BufferSource, CanvasSink, Input, type InputVideoTrack } from "mediabunny";
import { ANALYSIS_LONG_EDGE } from "../video-audio-cleanup/video/blur-meter";
import type { AroundFrame, FrameWorkerRequest, FrameWorkerResponse } from "./frame-message";
import {
  canvasRange,
  grayscale,
  laplacianVariance,
  motionsFor,
  pickSharpest,
  scoreSize,
  searchWindows,
  timestampInWindow,
  type FramePlace,
  type TimeWindow,
} from "./frame-score";

const JPEG_QUALITY = 0.7;
const FULL_JPEG_QUALITY = 0.92;
const NO_PICTURE = "This video has no picture.";
const NO_FRAME = "Could not read this frame.";

type WorkerScope = {
  onmessage: ((event: MessageEvent<FrameWorkerRequest>) => void) | null;
  postMessage(message: FrameWorkerResponse, transfer?: Transferable[]): void;
};

type Sample = {
  seconds: number;
  gray: Float32Array;
  width: number;
  height: number;
};

const scope = globalThis as unknown as WorkerScope;

let input: Input | null = null;
let videoTrack: InputVideoTrack | null = null;
let sink: CanvasSink | null = null;
let scoreSink: CanvasSink | null = null;
let opening = false;
let closing = false;

scope.onmessage = (event: MessageEvent<FrameWorkerRequest>) => {
  const message = event.data;
  if (message.type === "open") {
    void openVideo(message.video);
    return;
  }
  if (message.type === "close") {
    closeVideo();
    return;
  }
  if (message.type === "around") {
    void scanAround(message.id, message.seconds);
    return;
  }
  if (message.type === "full") {
    void grabFull(message.id, message.seconds);
    return;
  }
  void grab(message.id, message.seconds);
};

async function openVideo(video: ArrayBuffer) {
  opening = true;
  const next = new Input({
    source: new BufferSource(video),
    formats: ALL_FORMATS,
  });
  try {
    const track = await next.getPrimaryVideoTrack();
    if (closing) {
      next.dispose();
      scope.postMessage({ type: "closed" });
      return;
    }
    if (!track) {
      throw new Error(NO_PICTURE);
    }
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    if (closing) {
      next.dispose();
      scope.postMessage({ type: "closed" });
      return;
    }
    if (width < 2 || height < 2) {
      throw new Error(NO_FRAME);
    }
    const scored = scoreSize(width, height);
    sink = new CanvasSink(track, {
      width: Math.max(2, Math.round(width)),
      height: Math.max(2, Math.round(height)),
      fit: "fill",
    });
    scoreSink = new CanvasSink(track, {
      width: scored.width,
      height: scored.height,
      fit: "fill",
      poolSize: 1,
    });
    videoTrack = track;
    input = next;
    scope.postMessage({ type: "ready" });
  } catch (caught: unknown) {
    sink = null;
    scoreSink = null;
    videoTrack = null;
    next.dispose();
    if (closing) {
      scope.postMessage({ type: "closed" });
      return;
    }
    scope.postMessage({
      type: "error",
      id: null,
      error: caught instanceof Error ? caught.message : NO_FRAME,
    });
  } finally {
    opening = false;
  }
}

function closeVideo() {
  closing = true;
  sink = null;
  scoreSink = null;
  videoTrack = null;
  if (input) {
    input.dispose();
    input = null;
    scope.postMessage({ type: "closed" });
    return;
  }
  if (!opening) {
    scope.postMessage({ type: "closed" });
  }
}

const fullFrames = new Map<number, ArrayBuffer>();
let tail: Promise<void> = Promise.resolve();

function frameKey(seconds: number): number {
  return Math.round(seconds * 1000);
}

function withSink<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function sendFrame(id: string, image: ArrayBuffer) {
  const copy = image.slice(0);
  scope.postMessage({ type: "frame", id, image: copy }, [copy]);
}

async function drawFull(seconds: number): Promise<HTMLCanvasElement | OffscreenCanvas> {
  if (!sink) {
    throw new Error(NO_FRAME);
  }
  const wrapped = await sink.getCanvas(seconds);
  if (!wrapped) {
    throw new Error(NO_FRAME);
  }
  const full = await canvasJpeg(wrapped.canvas, FULL_JPEG_QUALITY);
  fullFrames.set(frameKey(seconds), full);
  return wrapped.canvas;
}

async function grabFull(id: string, seconds: number) {
  const cached = fullFrames.get(frameKey(seconds));
  if (cached && !closing) {
    sendFrame(id, cached);
    return;
  }
  return withSink(async () => {
    if (closing) {
      scope.postMessage({ type: "error", id, error: NO_FRAME });
      return;
    }
    try {
      const cached = fullFrames.get(frameKey(seconds));
      if (cached) {
        sendFrame(id, cached);
        return;
      }
      if (!sink) {
        scope.postMessage({ type: "error", id, error: NO_FRAME });
        return;
      }
      await drawFull(seconds);
      const image = fullFrames.get(frameKey(seconds));
      if (!image || closing) {
        scope.postMessage({ type: "error", id, error: NO_FRAME });
        return;
      }
      sendFrame(id, image);
    } catch (caught: unknown) {
      postFailure(id, caught);
    }
  });
}

async function grab(id: string, seconds: number) {
  return withSink(async () => {
    if (!sink || closing) {
      scope.postMessage({ type: "error", id, error: NO_FRAME });
      return;
    }
    try {
      const canvas = await drawFull(seconds);
      if (closing) {
        scope.postMessage({ type: "error", id, error: NO_FRAME });
        return;
      }
      const image = await previewJpeg(canvas);
      scope.postMessage({ type: "frame", id, image }, [image]);
    } catch (caught: unknown) {
      postFailure(id, caught);
    }
  });
}

async function scanAround(id: string, seconds: number) {
  if (!sink || !scoreSink || !videoTrack || closing) {
    scope.postMessage({ type: "error", id, error: NO_FRAME });
    return;
  }
  try {
      const duration = await videoTrack.computeDuration();
      if (closing) {
        scope.postMessage({ type: "error", id, error: NO_FRAME });
        return;
      }
      const windows = searchWindows(seconds, duration);
      const grouped = await collectSamples(windows);
      if (closing || !grouped) {
        if (closing) {
          scope.postMessage({ type: "error", id, error: NO_FRAME });
        }
        return;
      }
      const frames: AroundFrame[] = [];
      for (const window of windows) {
        const encoded = await encodeWinner(window.place, grouped.get(window.place) ?? []);
        if (closing) {
          scope.postMessage({ type: "error", id, error: NO_FRAME });
          return;
        }
        if (encoded) {
          frames.push(encoded);
        }
      }
      scope.postMessage(
        { type: "around", id, frames },
        frames.map((frame) => frame.image),
      );
  } catch (caught: unknown) {
    postFailure(id, caught);
  }
}

async function collectSamples(
  windows: TimeWindow[],
): Promise<Map<FramePlace, Sample[]> | null> {
  const grouped = new Map<FramePlace, Sample[]>();
  for (const window of windows) {
    grouped.set(window.place, []);
  }
  const range = scanRange(windows);
  if (!range || !scoreSink) {
    return grouped;
  }
  for await (const wrapped of scoreSink.canvases(range.start, range.end)) {
    if (closing) {
      return null;
    }
    const window = windows.find((item) => timestampInWindow(wrapped.timestamp, item));
    if (!window) {
      continue;
    }
    const canvas = wrapped.canvas;
    grouped.get(window.place)?.push({
      seconds: wrapped.timestamp,
      gray: readGray(canvas),
      width: canvas.width,
      height: canvas.height,
    });
  }
  return grouped;
}

async function encodeWinner(
  place: FramePlace,
  samples: Sample[],
): Promise<AroundFrame | null> {
  const motions = motionsFor(samples.map((sample) => sample.gray));
  const winner = pickSharpest(
    samples.map((sample, index) => ({
      seconds: sample.seconds,
      laplacian: laplacianVariance(sample.gray, sample.width, sample.height),
      motion: motions[index] ?? 0,
    })),
  );
  if (!winner || !sink) {
    return null;
  }
  const canvas = await withSink(() => drawFull(winner.seconds));
  const image = await previewJpeg(canvas);
  return { seconds: winner.seconds, place, image };
}

function scanRange(windows: TimeWindow[]): { start: number; end: number } | null {
  let start = Infinity;
  let end = -Infinity;
  for (const window of windows) {
    const range = canvasRange(window);
    if (!range) {
      continue;
    }
    start = Math.min(start, range.start);
    end = Math.max(end, range.end);
  }
  if (!(end > start)) {
    return null;
  }
  return { start, end };
}

function readGray(canvas: HTMLCanvasElement | OffscreenCanvas): Float32Array {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !("getImageData" in context)) {
    throw new Error(NO_FRAME);
  }
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return grayscale(data, canvas.width, canvas.height);
}

function postFailure(id: string, caught: unknown) {
  if (closing) {
    return;
  }
  scope.postMessage({
    type: "error",
    id,
    error: caught instanceof Error ? caught.message : NO_FRAME,
  });
}

async function previewJpeg(
  canvas: HTMLCanvasElement | OffscreenCanvas,
): Promise<ArrayBuffer> {
  const longEdge = Math.max(canvas.width, canvas.height);
  if (longEdge <= ANALYSIS_LONG_EDGE) {
    return canvasJpeg(canvas, JPEG_QUALITY);
  }
  const scale = ANALYSIS_LONG_EDGE / longEdge;
  const width = Math.max(2, Math.round(canvas.width * scale));
  const height = Math.max(2, Math.round(canvas.height * scale));
  const small = new OffscreenCanvas(width, height);
  const context = small.getContext("2d");
  if (!context) {
    throw new Error(NO_FRAME);
  }
  context.drawImage(canvas, 0, 0, width, height);
  return canvasJpeg(small, JPEG_QUALITY);
}

async function jpegAt(
  source: CanvasSink,
  seconds: number,
  quality = JPEG_QUALITY,
): Promise<ArrayBuffer> {
  const wrapped = await source.getCanvas(seconds);
  if (!wrapped) {
    throw new Error(NO_FRAME);
  }
  return canvasJpeg(wrapped.canvas, quality);
}

async function canvasJpeg(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  quality: number,
): Promise<ArrayBuffer> {
  if (!("convertToBlob" in canvas)) {
    throw new Error(NO_FRAME);
  }
  const blob = await canvas.convertToBlob({
    type: "image/jpeg",
    quality,
  });
  return blob.arrayBuffer();
}
