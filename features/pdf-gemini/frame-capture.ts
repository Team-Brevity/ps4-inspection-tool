"use client";

import type { AroundFrame, FrameWorkerResponse } from "./frame-message";
import type { FramePlace } from "./frame-score";

export type CapturedNeighbor = {
  seconds: number;
  place: FramePlace;
  image: Blob;
};

export type FrameCapture = {
  capture: (seconds: number) => Promise<Blob>;
  captureFull: (seconds: number) => Promise<Blob>;
  around: (seconds: number) => Promise<CapturedNeighbor[]>;
  close: () => void;
};

type Pending =
  | { kind: "frame" | "full"; resolve: (blob: Blob) => void; reject: (error: Error) => void }
  | {
      kind: "around";
      resolve: (frames: CapturedNeighbor[]) => void;
      reject: (error: Error) => void;
    };

export function openFrameCapture(file: Blob): FrameCapture {
  const worker = new Worker(new URL("./frame.worker.ts", import.meta.url), {
    type: "module",
  });
  let closed = false;
  let seq = 0;
  const pending = new Map<string, Pending>();
  let markReady: () => void = () => {};
  let failReady: (error: Error) => void = () => {};
  const ready = new Promise<void>((resolve, reject) => {
    markReady = resolve;
    failReady = reject;
  });

  worker.onmessage = (event: MessageEvent<FrameWorkerResponse>) => {
    const message = event.data;
    if (message.type === "ready") {
      markReady();
      return;
    }
    if (message.type === "closed") {
      const error = new Error("Closed.");
      failReady(error);
      for (const job of pending.values()) {
        job.reject(error);
      }
      pending.clear();
      worker.terminate();
      return;
    }
    if (message.type === "error") {
      const error = new Error(message.error);
      if (message.id === null) {
        failReady(error);
        return;
      }
      const job = pending.get(message.id);
      pending.delete(message.id);
      job?.reject(error);
      return;
    }
    const job = pending.get(message.id);
    pending.delete(message.id);
    if (message.type === "frame") {
      if (job?.kind === "frame" || job?.kind === "full") {
        job.resolve(new Blob([message.image], { type: "image/jpeg" }));
      }
      return;
    }
    if (job?.kind === "around") {
      job.resolve(message.frames.map(neighborBlob));
    }
  };

  worker.onerror = (event) => {
    const error = new Error(event.message || "Could not read this frame.");
    failReady(error);
    for (const job of pending.values()) {
      job.reject(error);
    }
    pending.clear();
    worker.terminate();
  };

  void file.arrayBuffer().then(
    (video) => {
      if (closed) {
        return;
      }
      worker.postMessage({ type: "open", video }, [video]);
    },
    (caught: unknown) => {
      failReady(
        caught instanceof Error ? caught : new Error("Could not read this frame."),
      );
    },
  );

  function postFrame(seconds: number, type: "frame" | "full") {
    const id = String(++seq);
    return ready.then(
      () =>
        new Promise<Blob>((resolve, reject) => {
          if (closed) {
            reject(new Error("Closed."));
            return;
          }
          pending.set(id, { kind: type, resolve, reject });
          worker.postMessage({ type, id, seconds });
        }),
    );
  }

  return {
    capture(seconds) {
      return postFrame(seconds, "frame");
    },
    captureFull(seconds) {
      return postFrame(seconds, "full");
    },
    around(seconds) {
      const id = String(++seq);
      return ready.then(
        () =>
          new Promise<CapturedNeighbor[]>((resolve, reject) => {
            if (closed) {
              reject(new Error("Closed."));
              return;
            }
            pending.set(id, { kind: "around", resolve, reject });
            worker.postMessage({ type: "around", id, seconds });
          }),
      );
    },
    close() {
      if (closed) {
        return;
      }
      closed = true;
      failReady(new Error("Closed."));
      for (const job of pending.values()) {
        job.reject(new Error("Closed."));
      }
      pending.clear();
      worker.postMessage({ type: "close" });
    },
  };
}

function neighborBlob(frame: AroundFrame): CapturedNeighbor {
  return {
    seconds: frame.seconds,
    place: frame.place,
    image: new Blob([frame.image], { type: "image/jpeg" }),
  };
}
