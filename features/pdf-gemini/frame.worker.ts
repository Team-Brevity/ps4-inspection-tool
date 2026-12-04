import { ALL_FORMATS, BufferSource, CanvasSink, Input } from "mediabunny";
import { ANALYSIS_LONG_EDGE } from "../video-audio-cleanup/video/blur-meter";
import type { FrameWorkerRequest, FrameWorkerResponse } from "./frame-message";

const JPEG_QUALITY = 0.7;
const NO_PICTURE = "This video has no picture.";
const NO_FRAME = "Could not read this frame.";

type WorkerScope = {
  onmessage: ((event: MessageEvent<FrameWorkerRequest>) => void) | null;
  postMessage(message: FrameWorkerResponse, transfer?: Transferable[]): void;
};

const scope = globalThis as unknown as WorkerScope;

let input: Input | null = null;
let sink: CanvasSink | null = null;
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
    const longEdge = Math.max(width, height);
    const scale = longEdge > ANALYSIS_LONG_EDGE ? ANALYSIS_LONG_EDGE / longEdge : 1;
    sink = new CanvasSink(track, {
      width: Math.max(2, Math.round(width * scale)),
      height: Math.max(2, Math.round(height * scale)),
      fit: "fill",
    });
    input = next;
    scope.postMessage({ type: "ready" });
  } catch (caught: unknown) {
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

async function grab(id: string, seconds: number) {
  if (!sink || closing) {
    scope.postMessage({ type: "error", id, error: NO_FRAME });
    return;
  }
  try {
    const wrapped = await sink.getCanvas(seconds);
    if (!wrapped) {
      throw new Error(NO_FRAME);
    }
    const image = await canvasJpeg(wrapped.canvas);
    if (closing) {
      return;
    }
    scope.postMessage({ type: "frame", id, image }, [image]);
  } catch (caught: unknown) {
    if (closing) {
      return;
    }
    scope.postMessage({
      type: "error",
      id,
      error: caught instanceof Error ? caught.message : NO_FRAME,
    });
  }
}

async function canvasJpeg(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<ArrayBuffer> {
  if (!("convertToBlob" in canvas)) {
    throw new Error(NO_FRAME);
  }
  const blob = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: JPEG_QUALITY,
  });
  return blob.arrayBuffer();
}
