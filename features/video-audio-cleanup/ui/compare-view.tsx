"use client";

import { useEffect, useRef } from "react";
import { attachProcessedAudio } from "../audio/sync-audio-to-video";

type CompareViewProps = {
  videoUrl: string;
  processed: AudioBuffer | null;
};

export function CompareView({ videoUrl, processed }: CompareViewProps) {
  const processedRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = processedRef.current;
    if (!video || !processed) {
      return;
    }
    return attachProcessedAudio(video, processed);
  }, [processed, videoUrl]);

  return (
    <section className="flex flex-col gap-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Compare only. This side-by-side view is not part of the final flow.
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        <figure className="flex flex-col gap-2">
          <figcaption className="text-sm font-medium text-zinc-950 dark:text-zinc-50">
            Original
          </figcaption>
          <video
            key={videoUrl}
            src={videoUrl}
            controls
            playsInline
            preload="metadata"
            aria-label="Original video"
            className="w-full bg-black"
          />
        </figure>
        <figure className="flex flex-col gap-2">
          <figcaption className="text-sm font-medium text-zinc-950 dark:text-zinc-50">
            Processed
          </figcaption>
          {processed ? (
            <video
              key={videoUrl}
              ref={processedRef}
              src={videoUrl}
              controls
              muted
              playsInline
              preload="metadata"
              aria-label="Processed video"
              className="w-full bg-black"
            />
          ) : (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Processed audio is not ready yet.
            </p>
          )}
        </figure>
      </div>
    </section>
  );
}
