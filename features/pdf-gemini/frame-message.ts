import type { FramePlace } from "./frame-score";

export type AroundFrame = {
  seconds: number;
  place: FramePlace;
  image: ArrayBuffer;
};

export type FrameWorkerRequest =
  | { type: "open"; video: ArrayBuffer }
  | { type: "frame"; id: string; seconds: number }
  | { type: "full"; id: string; seconds: number }
  | { type: "around"; id: string; seconds: number }
  | { type: "close" };

export type FrameWorkerResponse =
  | { type: "ready" }
  | { type: "frame"; id: string; image: ArrayBuffer }
  | { type: "around"; id: string; frames: AroundFrame[] }
  | { type: "error"; id: string | null; error: string }
  | { type: "closed" };
