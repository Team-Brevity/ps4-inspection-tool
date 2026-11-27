"use client";

import { BLURRY_VARIANCE } from "../video/blur-meter";

type ProcessedViewProps = {
  url: string;
  isBlurry: boolean;
  variance: number;
};

export function ProcessedView({ url, isBlurry, variance }: ProcessedViewProps) {
  return (
    <section className="flex flex-col gap-3">
      <video
        key={url}
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label="Processed video"
        className="w-full bg-black"
      />
      <p
        role="status"
        className={`text-sm ${
          isBlurry
            ? "text-amber-800 dark:text-amber-300"
            : "text-zinc-600 dark:text-zinc-400"
        }`}
      >
        {isBlurry ? "This video is blurry." : "This video is not blurry."}{" "}
        Median variance {Math.round(variance)}. Cutoff {BLURRY_VARIANCE}.
      </p>
    </section>
  );
}
