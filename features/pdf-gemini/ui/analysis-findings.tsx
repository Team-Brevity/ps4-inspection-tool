"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { openFrameCapture } from "../frame-capture";
import { createFrameQueue, type FrameQueue } from "../frame-queue";
import {
  AnalysisParseError,
  matchesDrawingLabel,
  parseAnalysis,
  type AnalysisComponent,
  type AnalysisReason,
  type MatchesDrawing,
} from "../parse-analysis";

const buttonClass =
  "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

type HeldQueue = {
  video: Blob;
  queue: FrameQueue;
  close: () => void;
};

type FrameApi = {
  request: (seconds: number) => Promise<string>;
  cached: (seconds: number) => string | null;
};

function openHeld(video: Blob): HeldQueue {
  const session = openFrameCapture(video);
  const queue = createFrameQueue(session.capture);
  return {
    video,
    queue,
    close() {
      queue.dispose();
      session.close();
    },
  };
}

export function AnalysisFindings({
  text,
  video,
}: {
  text: string;
  video: Blob | null;
}) {
  const held = useRef<HeldQueue | null>(null);
  const parsed = readFindings(text);
  const active = parsed.kind === "components" ? video : null;

  useEffect(() => {
    return () => {
      held.current?.close();
      held.current = null;
    };
  }, [active]);

  const frames = useMemo<FrameApi>(() => {
    return {
      request(seconds) {
        if (!active) {
          return Promise.reject(new Error("Video is not available."));
        }
        if (!held.current || held.current.video !== active) {
          held.current?.close();
          held.current = openHeld(active);
        }
        return held.current.queue.request(seconds);
      },
      cached(seconds) {
        if (!held.current || held.current.video !== active) {
          return null;
        }
        return held.current.queue.cached(seconds);
      },
    };
  }, [active]);

  if (parsed.kind === "raw") {
    return (
      <pre className="min-h-0 overflow-auto whitespace-pre-wrap rounded-md border border-stone-200 bg-stone-50 p-4 text-sm text-stone-900">
        {parsed.text}
      </pre>
    );
  }

  return (
    <section
      aria-label="Components"
      className="flex min-h-0 flex-col gap-2 overflow-auto rounded-md border border-stone-200 bg-white p-3"
    >
      {parsed.components.length === 0 ? (
        <p className="text-sm text-stone-600">No components.</p>
      ) : (
        parsed.components.map((component) => (
          <ComponentBox
            key={component.id}
            component={component}
            frames={frames}
            video={video}
          />
        ))
      )}
    </section>
  );
}

function ComponentBox({
  component,
  frames,
  video,
}: {
  component: AnalysisComponent;
  frames: FrameApi;
  video: Blob | null;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-md border border-stone-200">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={`${buttonClass} font-medium`}
      >
        <span>{component.id}</span>
        <span className="text-xs font-normal text-stone-600">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div id={panelId} className="flex flex-col gap-2 border-t border-stone-200 p-2">
          {component.reasons.length === 0 ? (
            <p className="text-sm text-stone-600">No observations.</p>
          ) : (
            component.reasons.map((reason, index) => (
              <ReasonBox
                key={`${reason.timestamp}-${index}`}
                reason={reason}
                frames={frames}
                video={video}
              />
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function ReasonBox({
  reason,
  frames,
  video,
}: {
  reason: AnalysisReason;
  frames: FrameApi;
  video: Blob | null;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  function toggle() {
    if (!open) {
      setPreview(frames.cached(reason.seconds));
    }
    setOpen((value) => !value);
  }

  return (
    <div className="rounded-md border border-stone-200">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className={buttonClass}
      >
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span>{reason.reason}</span>
          <span className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
            <span>{reason.timestamp}</span>
            <span className={`rounded px-1.5 py-0.5 font-medium ${badgeClass(reason.matchesDrawing)}`}>
              {matchesDrawingLabel(reason.matchesDrawing)}
            </span>
          </span>
        </span>
        <span className="shrink-0 text-xs text-stone-600">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div id={panelId} className="border-t border-stone-200 p-2">
          <ReasonFrame
            seconds={reason.seconds}
            timestamp={reason.timestamp}
            frames={frames}
            video={video}
            initialUrl={preview}
          />
        </div>
      ) : null}
    </div>
  );
}

function ReasonFrame({
  seconds,
  timestamp,
  frames,
  video,
  initialUrl,
}: {
  seconds: number;
  timestamp: string;
  frames: FrameApi;
  video: Blob | null;
  initialUrl: string | null;
}) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!video || url) {
      return;
    }
    let cancelled = false;
    void frames.request(seconds).then(
      (next) => {
        if (!cancelled) {
          setUrl(next);
        }
      },
      (caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not read this frame.");
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [frames, seconds, url, video]);

  if (!video) {
    return <p className="text-sm text-red-700">Video is not available.</p>;
  }
  if (error) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {error}
      </p>
    );
  }
  if (!url) {
    return <p className="text-sm text-stone-600">Capturing frame…</p>;
  }
  return (
    // Blob URLs cannot go through the image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={`Frame at ${timestamp}`}
      className="w-full rounded-md object-contain"
    />
  );
}

function badgeClass(value: MatchesDrawing): string {
  if (value === true) {
    return "bg-emerald-50 text-emerald-900";
  }
  if (value === false) {
    return "bg-red-50 text-red-800";
  }
  return "bg-stone-100 text-stone-700";
}

function readFindings(
  text: string,
): { kind: "components"; components: AnalysisComponent[] } | { kind: "raw"; text: string } {
  try {
    return { kind: "components", components: parseAnalysis(text) };
  } catch (caught: unknown) {
    if (caught instanceof AnalysisParseError) {
      return { kind: "raw", text: formatResult(caught.raw) };
    }
    return { kind: "raw", text: formatResult(text) };
  }
}

function formatResult(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
