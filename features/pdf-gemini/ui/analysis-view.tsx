"use client";

import { useEffect, useRef, useState } from "react";
import { buildAnalyseForm } from "../analyse-request";
import { shownError } from "../readable-error";
import { captureForComponent } from "../component-remake";
import type { CapturedExtraction } from "../render-extraction";
import type { VideoUploadRef } from "../video-upload";
import { PDF_REVEAL_MS, analysisChrome } from "../analysis-layout";
import { AnalysisFindings, useAnalysisFrames } from "./analysis-findings";
import { DrawingLayout } from "./drawing-layout";

const POLL_MS = 5_000;
const POLL_LIMIT_MS = 10 * 60 * 1000;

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
}: {
  captured: CapturedExtraction;
  upload: VideoUploadRef | null;
  video: Blob | null;
  // REMOVE before publishing. Skips Gemini and shows mock-data.json.
  mockAnalysis?: string | null;
  cachedText?: string | null;
  onComplete?: (text: string) => void;
}) {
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
  const frames = useAnalysisFrames(video);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    return () => remakeAbort.current?.abort();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setElapsedMs(PDF_REVEAL_MS), PDF_REVEAL_MS);
    return () => window.clearTimeout(timer);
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
              message: shownError(
                stringField(record, "error"),
                "Could not check this video.",
              ),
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
              message: shownError(
                stringField(record, "error"),
                "The video failed to process.",
              ),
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
          message: shownError(caught, "Could not check this video."),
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
          message: shownError(caught, "Could not analyse this video."),
        });
      }
    })();
    return () => abort.abort();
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

  const chrome = analysisChrome(phase.kind, elapsedMs);
  const showDrawing = chrome === "drawing" || chrome === "report";

  return (
    <section aria-label="Analysis" className="screen-enter flex min-h-0 flex-1 flex-col overflow-hidden">
      {chrome === "skeleton" || chrome === "drawing" ? (
        <p role="status" className="sr-only">
          {phase.kind === "uploading" ? "Uploading video…" : "Analysing video…"}
        </p>
      ) : null}
      {chrome === "error" && phase.kind === "error" ? (
        <p role="alert" className="text-sm text-red-700">
          {phase.message}
        </p>
      ) : null}
      {chrome !== "error" ? (
        <div className="grid h-0 min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-0 overflow-hidden md:grid-cols-[minmax(0,3fr)_minmax(0,1fr)] md:grid-rows-1">
          {showDrawing ? (
            <section
              aria-label="Drawing layout"
              className={`relative h-full min-h-0 min-w-0 overflow-hidden rounded-md border border-stone-200 bg-stone-50${
                chrome === "drawing" ? " pane-swap" : ""
              }`}
            >
              <DrawingLayout captured={captured} captureFrame={video ? frames.captureFull : null} />
            </section>
          ) : (
            <div
              aria-hidden="true"
              className="h-full min-h-0 animate-pulse rounded-md border border-stone-200 bg-stone-200"
            />
          )}
          {chrome === "report" && phase.kind === "done" ? (
            <AnalysisFindings
              text={phase.text}
              video={video}
              captured={captured}
              frames={frames}
              canRemake={upload !== null}
              onRemake={remakeComponent}
              onAnalysis={applyAnalysis}
              fadeIn={elapsedMs >= PDF_REVEAL_MS}
            />
          ) : (
            <FindingsSkeleton />
          )}
        </div>
      ) : null}
    </section>
  );
}

function FindingsSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden rounded-md border border-stone-200 bg-white p-3"
    >
      <div className="h-4 w-2/3 animate-pulse rounded bg-stone-200" />
      <div className="h-24 animate-pulse rounded-md bg-stone-200" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-stone-200" />
      <div className="h-3 w-full animate-pulse rounded bg-stone-100" />
      <div className="h-3 w-5/6 animate-pulse rounded bg-stone-100" />
      <div className="h-16 animate-pulse rounded-md bg-stone-200" />
      <div className="h-3 w-4/5 animate-pulse rounded bg-stone-100" />
    </div>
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
    throw new Error(
      shownError(stringField(record, "error"), "Could not analyse this video."),
    );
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
