"use client";

import { useEffect, useId, useRef, useState } from "react";
import { buildAnalyseForm } from "../analyse-request";
import { captureForComponent } from "../component-remake";
import type { CapturedExtraction } from "../render-extraction";
import type { VideoUploadRef } from "../video-upload";
import { AnalysisFindings, useAnalysisFrames } from "./analysis-findings";
import { DrawingLayout } from "./drawing-layout";

const STAGES = [
  "Analysing video",
  "Breaking it down",
  "Looking at component drawings",
  "Taking screenshots",
  "Finalising",
] as const;

const POLL_MS = 5_000;
const POLL_LIMIT_MS = 10 * 60 * 1000;
const STAGE_MS = 8_000;

type Phase =
  | { kind: "uploading" }
  | { kind: "active" }
  | { kind: "error"; message: string }
  | { kind: "done"; text: string };

export function AnalysisView({
  captured,
  upload,
  video,
  mockAnalysis = null,
  cachedText = null,
  onComplete,
  onBack,
}: {
  captured: CapturedExtraction;
  upload: VideoUploadRef | null;
  video: Blob | null;
  // REMOVE before publishing. Skips Gemini and shows mock-data.json.
  mockAnalysis?: string | null;
  cachedText?: string | null;
  onComplete?: (text: string) => void;
  onBack: () => void;
}) {
  const headingId = useId();
  const onCompleteRef = useRef(onComplete);
  const remakeAbort = useRef<AbortController | null>(null);
  onCompleteRef.current = onComplete;
  const [phase, setPhase] = useState<Phase>(
    mockAnalysis
      ? { kind: "done", text: mockAnalysis }
      : cachedText
        ? { kind: "done", text: cachedText }
        : { kind: "uploading" },
  );
  const [stageIndex, setStageIndex] = useState(0);
  const frames = useAnalysisFrames(video);

  useEffect(() => {
    return () => remakeAbort.current?.abort();
  }, []);

  useEffect(() => {
    if (mockAnalysis || !upload || phase.kind !== "uploading") {
      return;
    }
    const abort = new AbortController();
    const started = Date.now();
    void (async () => {
      try {
        while (!abort.signal.aborted) {
          if (Date.now() - started > POLL_LIMIT_MS) {
            setPhase({ kind: "error", message: "The video took too long to process." });
            return;
          }
          const response = await fetch(
            `/api/gemini/files?name=${encodeURIComponent(upload.name)}`,
            { signal: abort.signal },
          );
          const payload: unknown = await response.json();
          if (abort.signal.aborted) {
            return;
          }
          const record = asRecord(payload);
          if (!response.ok) {
            setPhase({
              kind: "error",
              message: stringField(record, "error") ?? "Could not check this video.",
            });
            return;
          }
          const state = stringField(record, "state");
          if (state === "ACTIVE") {
            setPhase({ kind: "active" });
            return;
          }
          if (state === "FAILED") {
            setPhase({
              kind: "error",
              message: stringField(record, "error") ?? "The video failed to process.",
            });
            return;
          }
          await delay(POLL_MS, abort.signal);
        }
      } catch (caught: unknown) {
        if (abort.signal.aborted) {
          return;
        }
        setPhase({
          kind: "error",
          message: caught instanceof Error ? caught.message : "Could not check this video.",
        });
      }
    })();
    return () => abort.abort();
  }, [mockAnalysis, phase.kind, upload]);

  useEffect(() => {
    if (mockAnalysis || phase.kind !== "active" || !upload) {
      return;
    }
    const abort = new AbortController();
    let stage = 0;
    setStageIndex(0);
    const timer = setInterval(() => {
      stage = Math.min(stage + 1, STAGES.length - 1);
      setStageIndex(stage);
    }, STAGE_MS);
    void (async () => {
      try {
        const text = await postAnalysis(
          buildAnalyseForm({ name: upload.name, isBlurry: upload.isBlurry }, captured),
          abort.signal,
        );
        if (abort.signal.aborted) {
          return;
        }
        applyAnalysis(text);
      } catch (caught: unknown) {
        if (abort.signal.aborted) {
          return;
        }
        setPhase({
          kind: "error",
          message: caught instanceof Error ? caught.message : "Could not analyse this video.",
        });
      } finally {
        clearInterval(timer);
      }
    })();
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [captured, mockAnalysis, phase.kind, upload]);

  function applyAnalysis(text: string) {
    setPhase({ kind: "done", text });
    onCompleteRef.current?.(text);
  }

  async function remakeComponent(componentId: string) {
    if (!upload) {
      throw new Error("Video is not available.");
    }
    remakeAbort.current?.abort();
    const abort = new AbortController();
    remakeAbort.current = abort;
    return postAnalysis(
      buildAnalyseForm(
        { name: upload.name, isBlurry: upload.isBlurry },
        captureForComponent(captured, componentId),
        componentId,
      ),
      abort.signal,
    );
  }

  const showStages = phase.kind === "active";

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          Analysis
        </h2>
        <button
          type="button"
          onClick={onBack}
          className="h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
        >
          Back
        </button>
      </div>
      {phase.kind === "uploading" ? (
        <p role="status" className="text-sm text-stone-600">
          Uploading video…
        </p>
      ) : null}
      {showStages ? (
        <ol className="flex flex-col gap-2" aria-live="polite">
          {STAGES.map((stage, index) => (
            <li
              key={stage}
              aria-current={index === stageIndex ? "step" : undefined}
              className={`text-sm ${
                index === stageIndex
                  ? "font-medium text-stone-900"
                  : index < stageIndex
                    ? "text-stone-600"
                    : "text-stone-400"
              }`}
            >
              {stage}
            </li>
          ))}
        </ol>
      ) : null}
      {phase.kind === "error" ? (
        <p role="alert" className="text-sm text-red-700">
          {phase.message}
        </p>
      ) : null}
      {phase.kind === "done" ? (
        <div className="grid h-[70vh] min-h-0 grid-cols-1 grid-rows-2 gap-0 md:grid-cols-[3fr_1fr] md:grid-rows-1">
          <section
            aria-label="Drawing layout"
            className="relative h-full min-h-0 min-w-0 overflow-hidden rounded-md border border-stone-200 bg-stone-50"
          >
            <DrawingLayout captured={captured} captureFrame={video ? frames.captureFull : null} />
          </section>
            <AnalysisFindings
              text={phase.text}
              video={video}
              captured={captured}
              frames={frames}
              canRemake={upload !== null}
              onRemake={remakeComponent}
              onAnalysis={applyAnalysis}
            />
        </div>
      ) : null}
    </section>
  );
}

async function postAnalysis(body: FormData, signal: AbortSignal): Promise<string> {
  const response = await fetch("/api/gemini/analyse", {
    method: "POST",
    body,
    signal,
  });
  const payload: unknown = await response.json();
  const record = asRecord(payload);
  const text = stringField(record, "text");
  if (!response.ok || !text) {
    throw new Error(stringField(record, "error") ?? "Could not analyse this video.");
  }
  return text;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    return {};
  }
  return value as Record<string, unknown>;
}

function stringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => resolve(), ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}
