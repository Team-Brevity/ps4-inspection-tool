"use client";

type ProcessPhase = "idle" | "processing" | "ready" | "error";

type ProcessStatusProps = {
  phase: ProcessPhase;
  fileName: string | null;
  error: string | null;
};

export function ProcessStatus({ phase, fileName, error }: ProcessStatusProps) {
  if (phase === "idle" || phase === "ready") {
    return null;
  }

  const text =
    phase === "processing"
      ? `Processing ${fileName ?? "video"}.`
      : (error ?? "Could not process this video.");

  return (
    <p
      role={phase === "error" ? "alert" : "status"}
      className={`text-sm ${
        phase === "error"
          ? "text-red-700 dark:text-red-400"
          : "text-zinc-600 dark:text-zinc-400"
      }`}
    >
      {text}
    </p>
  );
}
