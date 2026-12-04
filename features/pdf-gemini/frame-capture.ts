"use client";

import type { FrameWorkerResponse } from "./frame-message";

export type FrameCapture = {
  capture: (seconds: number) => Promise<Blob>;
  close: () => void;
};

export function openFrameCapture(file: Blob): FrameCapture {
  const worker = new Worker(new URL("./frame.worker.ts", import.meta.url), {
    type: "module",
  });
  let closed = false;
  let seq = 0;
  const pending = new Map<
    string,
    { resolve: (blob: Blob) => void; reject: (error: Error) => void }
  >();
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
    job?.resolve(new Blob([message.image], { type: "image/jpeg" }));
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

  return {
    capture(seconds) {
      const id = String(++seq);
      return ready.then(
        () =>
          new Promise<Blob>((resolve, reject) => {
            if (closed) {
              reject(new Error("Closed."));
              return;
            }
            pending.set(id, { resolve, reject });
            worker.postMessage({ type: "frame", id, seconds });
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
