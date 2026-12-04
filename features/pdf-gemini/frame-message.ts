export type FrameWorkerRequest =
  | { type: "open"; video: ArrayBuffer }
  | { type: "frame"; id: string; seconds: number }
  | { type: "close" };

export type FrameWorkerResponse =
  | { type: "ready" }
  | { type: "frame"; id: string; image: ArrayBuffer }
  | { type: "error"; id: string | null; error: string }
  | { type: "closed" };
