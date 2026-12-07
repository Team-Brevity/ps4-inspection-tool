"use client";

type ProcessedViewProps = {
  url: string;
};

export function ProcessedView({ url }: ProcessedViewProps) {
  return (
    <div className="mx-auto h-60 w-full max-w-sm overflow-hidden rounded-md bg-ink">
      <video
        key={url}
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label="Processed video"
        className="h-full w-full object-contain"
      />
    </div>
  );
}
