"use client";

import type { FinishVideoResponse } from "./finish-video-message";

export type FinishedVideo = {
  /** True when the picture is too soft. Later code uses this to switch LLM. */
  isBlurry: boolean;
  variance: number;
  blob: Blob;
};

export class FinishVideoAborted extends Error {
  constructor() {
    super("Aborted");
    this.name = "FinishVideoAborted";
  }
}

export function finishVideo(
  file: Blob,
  audio: AudioBuffer,
  onProgress?: (ratio: number) => void,
): { done: Promise<FinishedVideo>; stop: () => void } {
  const worker = new Worker(
    new URL("./finish-video.worker.ts", import.meta.url),
    { type: "module" },
  );
  let settled = false;
  let rejectDone: (error: Error) => void = () => {};

  const done = new Promise<FinishedVideo>((resolve, reject) => {
    rejectDone = reject;

    worker.onmessage = (event: MessageEvent<FinishVideoResponse>) => {
      const message = event.data;
      if (message.ok === "progress") {
        if (!settled) {
          onProgress?.(message.ratio);
        }
        return;
      }
      if (settled) {
        return;
      }
      settled = true;
      worker.terminate();

      if (!message.ok) {
        reject(new Error(message.error));
        return;
      }

      resolve({
        isBlurry: message.isBlurry,
        variance: message.variance,
        blob: new Blob([message.video], { type: message.mimeType }),
      });
    };

    worker.onerror = (event) => {
      if (settled) {
        return;
      }
      settled = true;
      worker.terminate();
      reject(new Error(event.message || "Could not finish this video."));
    };

    void file.arrayBuffer().then(
      (video) => {
        if (settled) {
          return;
        }
        const channels = copyChannels(audio);
        const transfers = [video, ...channels.map((channel) => channel.buffer)];
        worker.postMessage(
          {
            video,
            channels: channels.map((channel) => channel.buffer),
            sampleRate: audio.sampleRate,
          },
          transfers,
        );
      },
      (caught: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        worker.terminate();
        reject(
          caught instanceof Error
            ? caught
            : new Error("Could not read this video."),
        );
      },
    );
  });

  return {
    done,
    stop() {
      if (settled) {
        return;
      }
      settled = true;
      worker.terminate();
      rejectDone(new FinishVideoAborted());
    },
  };
}

function copyChannels(audio: AudioBuffer): Float32Array[] {
  return Array.from({ length: audio.numberOfChannels }, (_, index) => {
    return new Float32Array(audio.getChannelData(index));
  });
}
