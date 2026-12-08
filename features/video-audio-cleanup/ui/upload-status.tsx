"use client";

export function UploadMeter({ progress }: { progress: number }) {
  const ratio = Math.min(1, Math.max(0, progress));
  const uploaded = Math.floor(ratio * 100);
  const left = 100 - uploaded;

  return (
    <div className="upload-meter mx-auto flex w-full max-w-sm flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted">Uploading video</p>
        <p className="text-sm font-medium tabular-nums text-ink">{left}% left</p>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={uploaded}
        aria-valuetext={`${left}% left`}
        aria-label="Video upload"
        className="h-2 overflow-hidden rounded-full bg-accent-soft"
      >
        <div
          className="upload-meter-fill h-full w-full bg-accent"
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>
    </div>
  );
}

export function UploadRetry({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-2">
      <p role="alert" className="text-sm text-danger">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="h-10 rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Upload again
      </button>
    </div>
  );
}
