"use client";

type ProcessPhase = "idle" | "processing" | "ready" | "error";

type ProcessStatusProps = {
  phase: ProcessPhase;
  error: string | null;
};

export function ProcessStatus({ phase, error }: ProcessStatusProps) {
  if (phase !== "error") {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-danger">
      {error ?? "Could not process this video."}
    </p>
  );
}
