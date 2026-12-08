"use client";

import { type DragEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { replaceComponentAnalysis } from "../component-remake";
import { shownError } from "../readable-error";
import { detailCaption } from "../detail-links";
import { openFrameCapture } from "../frame-capture";
import { dragStep, formatFrameTime } from "../frame-cycle";
import { createFrameQueue, type CachedNeighbor, type FrameQueue } from "../frame-queue";
import {
  mergeFrames,
  shotsForComponent,
  unitEntries,
  type ManualFrame,
  type SharedShot,
} from "../manual-shots";
import {
  AnalysisParseError,
  matchesDrawingLabel,
  parseAnalysis,
  type AnalysisComponent,
  type AnalysisReason,
  type MatchesDrawing,
} from "../parse-analysis";
import { type CapturedExtraction, type CapturedImage } from "../render-extraction";
import { encodeImageDrag, IMAGE_DRAG_TYPE, type ImageDrag } from "../template-fields";
import { CaptureDialog, type CapturedFrame } from "./capture-dialog";

const buttonClass =
  "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

const actionClass =
  "h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50";

const splitActionClass =
  "min-h-10 min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-2 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50";

type LocalImage = {
  id: string;
  name: string;
  url: string;
};

const sideClass =
  "flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-md border border-stone-200 bg-white p-3";

type HeldQueue = {
  video: Blob;
  queue: FrameQueue;
  captureFull: (seconds: number) => Promise<Blob>;
  close: () => void;
};

type ShownImage = CapturedImage & { url: string };

type CaptureRequest =
  | { kind: "observation"; reasonKey: string; startSeconds: number }
  | { kind: "unit" };

const ANCHOR_ID = "anchor";
const NO_FRAMES: ManualFrame[] = [];

type OpenView = { kind: "reason"; key: string } | { kind: "shot"; id: string };

const arrowClass =
  "flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-lg leading-none text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-40";

export type FrameApi = {
  request: (seconds: number) => Promise<string>;
  cached: (seconds: number) => string | null;
  requestAround: (seconds: number) => Promise<CachedNeighbor[]>;
  cachedAround: (seconds: number) => CachedNeighbor[] | null;
  captureFull: (seconds: number) => Promise<Blob>;
  forget: (seconds: readonly number[]) => void;
};

function openHeld(video: Blob): HeldQueue {
  const session = openFrameCapture(video);
  const queue = createFrameQueue(
    session.capture,
    undefined,
    session.around,
    session.captureFull,
  );
  return {
    video,
    queue,
    captureFull(seconds) {
      return queue.requestPlace(seconds);
    },
    close() {
      queue.dispose();
      session.close();
    },
  };
}

export function useAnalysisFrames(video: Blob | null): FrameApi {
  const held = useRef<HeldQueue | null>(null);

  useEffect(() => {
    return () => {
      held.current?.close();
      held.current = null;
    };
  }, [video]);

  return useMemo<FrameApi>(() => {
    function session() {
      if (!video) {
        return null;
      }
      if (!held.current || held.current.video !== video) {
        held.current?.close();
        held.current = openHeld(video);
      }
      return held.current;
    }
    return {
      request(seconds) {
        const current = session();
        if (!current) {
          return Promise.reject(new Error("Video is not available."));
        }
        return current.queue.request(seconds);
      },
      cached(seconds) {
        if (!held.current || held.current.video !== video) {
          return null;
        }
        return held.current.queue.cached(seconds);
      },
      requestAround(seconds) {
        const current = session();
        if (!current) {
          return Promise.reject(new Error("Video is not available."));
        }
        return current.queue.requestAround(seconds);
      },
      cachedAround(seconds) {
        if (!held.current || held.current.video !== video) {
          return null;
        }
        return held.current.queue.cachedAround(seconds);
      },
      forget(seconds) {
        if (!held.current || held.current.video !== video) {
          return;
        }
        held.current.queue.forget(seconds);
      },
      captureFull(seconds) {
        const current = session();
        if (!current) {
          return Promise.reject(new Error("Video is not available."));
        }
        return current.captureFull(seconds);
      },
    };
  }, [video]);
}

function withUrls(items: CapturedImage[]): ShownImage[] {
  return items.map((item) => ({
    ...item,
    url: URL.createObjectURL(item.blob),
  }));
}

function drawingsFor(drawings: readonly ShownImage[], componentId: string): ShownImage[] {
  const id = componentId.trim();
  return drawings.filter((drawing) => (drawing.name ?? "").trim() === id);
}

function reasonKey(componentId: string, index: number): string {
  return `${componentId}\0${index}`;
}

export function AnalysisFindings({
  text,
  video,
  captured,
  frames,
  canRemake,
  onRemake,
  onAnalysis,
  fadeIn = false,
}: {
  text: string;
  video: Blob | null;
  captured: CapturedExtraction;
  frames: FrameApi;
  canRemake: boolean;
  onRemake: (componentId: string) => Promise<string>;
  onAnalysis: (text: string) => void;
  fadeIn?: boolean;
}) {
  const parsed = readFindings(text);
  const [seenVideo, setSeenVideo] = useState(video);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sharedShots, setSharedShots] = useState<SharedShot[]>([]);
  const [manualByReason, setManualByReason] = useState<Record<string, ManualFrame[]>>({});
  const [capture, setCapture] = useState<CaptureRequest | null>(null);
  const [remakingId, setRemakingId] = useState<string | null>(null);
  const [remakeError, setRemakeError] = useState<{ id: string; message: string } | null>(null);
  const [localImages, setLocalImages] = useState<LocalImage[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const localImagesRef = useRef(localImages);
  const fileRef = useRef<HTMLInputElement>(null);
  localImagesRef.current = localImages;

  useEffect(() => {
    return () => {
      for (const image of localImagesRef.current) {
        URL.revokeObjectURL(image.url);
      }
    };
  }, []);

  if (seenVideo !== video) {
    setSeenVideo(video);
    setSharedShots([]);
    setManualByReason({});
    setCapture(null);
    setRemakingId(null);
    setRemakeError(null);
  }

  const drawings = useShownImages(captured.drawings);
  const details = useShownImages(captured.details);
  const components = parsed.kind === "components" ? parsed.components : [];
  const selected = components.find((component) => component.id === selectedId) ?? null;

  function addManual(key: string, frame: CapturedFrame) {
    setManualByReason((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), { id: crypto.randomUUID(), ...frame }],
    }));
  }

  function addShared(shot: Omit<SharedShot, "id">) {
    setSharedShots((current) => [...current, { id: crypto.randomUUID(), ...shot }]);
  }

  function addLocal(files: FileList) {
    const next: LocalImage[] = [];
    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        continue;
      }
      next.push({
        id: crypto.randomUUID(),
        name: file.name,
        url: URL.createObjectURL(file),
      });
    }
    if (next.length === 0) {
      setLocalError("Choose an image file.");
      return;
    }
    setLocalError(null);
    setLocalImages((current) => [...current, ...next]);
  }

  async function remake(component: AnalysisComponent) {
    if (drawingsFor(drawings, component.id).length === 0) {
      setRemakeError({ id: component.id, message: "No drawing for this component." });
      return;
    }
    setRemakingId(component.id);
    setRemakeError(null);
    try {
      const next = await onRemake(component.id);
      const merged = replaceComponentAnalysis(text, component.id, next);
      frames.forget(component.reasons.map((reason) => reason.seconds));
      setManualByReason((current) => withoutComponent(current, component.id));
      onAnalysis(merged);
    } catch (caught: unknown) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        return;
      }
      setRemakeError({
        id: component.id,
        message: shownError(caught, "Could not analyse this component."),
      });
    } finally {
      setRemakingId((current) => (current === component.id ? null : current));
    }
  }

  return (
    <>
      <section aria-label="Components" className={fadeIn ? `${sideClass} pane-swap` : sideClass}>
        {selected ? (
          <UnitPane
            key={selected.id}
            component={selected}
            drawings={drawings}
            frames={frames}
            video={video}
            sharedShots={sharedShots}
            manualByReason={manualByReason}
            onBack={() => setSelectedId(null)}
            onCaptureReason={(key, startSeconds) =>
              setCapture({ kind: "observation", reasonKey: key, startSeconds })
            }
          />
        ) : parsed.kind === "raw" ? (
          <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-stone-200 bg-stone-50 p-4 text-sm text-stone-900">
            {parsed.text}
          </pre>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCapture({ kind: "unit" })}
                  disabled={!video || components.length === 0}
                  className={splitActionClass}
                >
                  Add screenshot
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={splitActionClass}
                >
                  Add picture
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    const files = event.target.files;
                    if (files && files.length > 0) {
                      addLocal(files);
                    }
                    event.target.value = "";
                  }}
                />
              </div>
              {localError ? (
                <p role="alert" className="text-sm text-red-700">
                  {localError}
                </p>
              ) : null}
              {components.length === 0 ? (
                <p className="text-sm text-stone-600">None.</p>
              ) : (
                components.map((component) => (
                  <div key={component.id} className="flex flex-col gap-1">
                    <div className="flex items-stretch rounded-md border border-stone-200">
                      <button
                        type="button"
                        onClick={() => setSelectedId(component.id)}
                        className={`${buttonClass} min-w-0 flex-1 font-medium`}
                      >
                        <span>{component.id}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Reanalyze ${component.id}`}
                        disabled={!canRemake || remakingId !== null}
                        onClick={() => void remake(component)}
                        className="shrink-0 border-l border-stone-200 px-3 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50"
                      >
                        {remakingId === component.id ? "Reanalyzing…" : "Reanalyze"}
                      </button>
                    </div>
                    {remakeError?.id === component.id ? (
                      <p role="alert" className="text-sm text-red-700">
                        {remakeError.message}
                      </p>
                    ) : null}
                  </div>
                ))
              )}
            </div>
            <ComponentDetails details={details} />
            <AddedImages images={localImages} />
          </div>
        )}
      </section>
      {capture && video
        ? createPortal(
            capture.kind === "observation" ? (
              <CaptureDialog
                key={capture.reasonKey}
                kind="observation"
                video={video}
                startSeconds={capture.startSeconds}
                requestFrame={frames.request}
                onClose={() => setCapture(null)}
                onFrame={(frame) => addManual(capture.reasonKey, frame)}
              />
            ) : (
              <CaptureDialog
                key="unit"
                kind="unit"
                video={video}
                startSeconds={0}
                requestFrame={frames.request}
                units={components.map((component) => component.id)}
                onClose={() => setCapture(null)}
                onSave={addShared}
              />
            ),
            document.body,
          )
        : null}
    </>
  );
}

function useShownImages(images: CapturedImage[]): ShownImage[] {
  const shown = useMemo(() => withUrls(images), [images]);
  useEffect(() => {
    return () => {
      for (const item of shown) {
        URL.revokeObjectURL(item.url);
      }
    };
  }, [shown]);
  return shown;
}

function UnitPane({
  component,
  drawings,
  frames,
  video,
  sharedShots,
  manualByReason,
  onBack,
  onCaptureReason,
}: {
  component: AnalysisComponent;
  drawings: readonly ShownImage[];
  frames: FrameApi;
  video: Blob | null;
  sharedShots: readonly SharedShot[];
  manualByReason: Record<string, ManualFrame[]>;
  onBack: () => void;
  onCaptureReason: (reasonKey: string, startSeconds: number) => void;
}) {
  const matches = drawingsFor(drawings, component.id);
  const linked = shotsForComponent(sharedShots, component.id);
  const entries = unitEntries(component.reasons, linked);
  const [open, setOpen] = useState<OpenView | null>(null);
  const openEntry = open ? (entries.find((entry) => entryMatches(open, component.id, entry)) ?? null) : null;

  function renderEntry(entry: (typeof entries)[number], focused: boolean) {
    if (entry.kind === "shot") {
      return (
        <ShotBox
          key={entry.shot.id}
          shot={entry.shot}
          open={focused}
          onToggle={() => setOpen(focused ? null : { kind: "shot", id: entry.shot.id })}
        />
      );
    }
    const reason = component.reasons[entry.index];
    const key = reasonKey(component.id, entry.index);
    return (
      <ReasonBox
        key={key}
        reason={reason}
        frames={frames}
        video={video}
        manual={manualByReason[key] ?? NO_FRAMES}
        open={focused}
        onToggle={() => setOpen(focused ? null : { kind: "reason", key })}
        onCapture={() => onCaptureReason(key, reason.seconds)}
      />
    );
  }

  return (
    <div
      className={
        openEntry
          ? "flex min-h-0 flex-1 flex-col gap-4 overflow-hidden"
          : "flex min-h-0 flex-1 flex-col gap-4 overflow-auto"
      }
    >
      <button type="button" onClick={onBack} aria-label="Back to components" className={`${actionClass} shrink-0`}>
        Back
      </button>
      <div className={openEntry ? "flex min-h-0 flex-1 flex-col gap-4" : "flex flex-col gap-4"}>
        <h3 className="shrink-0 text-sm font-medium text-stone-900">{component.id}</h3>
        {matches.length === 0 ? (
          <p className="shrink-0 text-sm text-stone-600">No drawing for this component.</p>
        ) : (
          <div className={openEntry ? "flex max-h-36 shrink-0 flex-col gap-2 overflow-auto" : "contents"}>
            {matches.map((drawing) => (
              // Blob URLs cannot go through the image optimizer.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={drawing.url}
                src={drawing.url}
                alt={`${component.id}, page ${drawing.page}`}
                draggable
                onDragStart={(event) =>
                  dragStart(event, {
                    kind: "crop",
                    sourceIndex: drawing.sourceIndex,
                    page: drawing.page,
                    box: drawing.box,
                    alt: `${component.id}, page ${drawing.page}`,
                  })
                }
                className="w-full cursor-grab rounded-md border border-stone-200 bg-white object-contain"
              />
            ))}
          </div>
        )}
        {entries.length === 0 ? (
          <p className="text-sm text-stone-600">No observations.</p>
        ) : openEntry ? (
          <div className="pane-swap flex min-h-0 flex-1 flex-col">{renderEntry(openEntry, true)}</div>
        ) : (
          <div className="pane-swap flex flex-col gap-2">
            {entries.map((entry) => renderEntry(entry, false))}
          </div>
        )}
      </div>
    </div>
  );
}

function entryMatches(open: OpenView, componentId: string, entry: ReturnType<typeof unitEntries>[number]): boolean {
  if (open.kind === "shot") {
    return entry.kind === "shot" && entry.shot.id === open.id;
  }
  return entry.kind === "reason" && reasonKey(componentId, entry.index) === open.key;
}

function ComponentDetails({ details }: { details: readonly ShownImage[] }) {
  return (
    <section aria-label="Component details" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-stone-900">Component details</h3>
      {details.length === 0 ? (
        <p className="text-sm text-stone-600">None.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {details.map((detail) => {
            const caption = detailCaption(detail.components, detail.page);
            return (
              <li key={detail.url} className="flex flex-col gap-1">
                <p className="text-sm text-stone-800">{caption}</p>
                {/* Blob URLs cannot go through the image optimizer. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detail.url}
                  alt={caption}
                  draggable
                  onDragStart={(event) =>
                    dragStart(event, {
                      kind: "crop",
                      sourceIndex: detail.sourceIndex,
                      page: detail.page,
                      box: detail.box,
                      alt: caption,
                    })
                  }
                  className="w-full cursor-grab rounded-md border border-stone-200 object-contain"
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function AddedImages({ images }: { images: readonly LocalImage[] }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const seen = useRef(images.length);
  if (images.length > seen.current) {
    seen.current = images.length;
    if (!open) {
      setOpen(true);
    }
  } else if (images.length !== seen.current) {
    seen.current = images.length;
  }

  return (
    <section aria-label="Added Images" className="rounded-md border border-stone-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={buttonClass}
      >
        <span>Added Images</span>
        <span className="shrink-0 text-xs text-stone-600">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div id={panelId} className="border-t border-stone-200 p-2">
          {images.length === 0 ? (
            <p className="text-sm text-stone-600">None.</p>
          ) : (
            <ul
              className="grid gap-2"
              style={{ gridTemplateColumns: "repeat(auto-fill, minmax(6.5rem, 1fr))" }}
            >
              {images.map((image) => (
                <li key={image.id} className="min-w-0">
                  {/* Blob URLs cannot go through the image optimizer. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={image.name}
                    draggable
                    onDragStart={(event) =>
                      dragStart(event, { kind: "file", url: image.url, alt: image.name })
                    }
                    className="aspect-[4/3] w-full cursor-grab rounded-md border border-stone-200 object-cover"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}

function ShotBox({
  shot,
  open,
  onToggle,
}: {
  shot: SharedShot;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();

  return (
    <div
      className={
        open
          ? "flex min-h-0 flex-1 flex-col rounded-md border border-stone-200 bg-white"
          : "rounded-md border border-stone-200 bg-white"
      }
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={`${buttonClass} shrink-0`}
      >
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span>{shot.title}</span>
          <span className="text-xs text-stone-600">{formatFrameTime(shot.seconds)}</span>
        </span>
        <span className="shrink-0 text-xs text-stone-600">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div id={panelId} className="flex min-h-0 flex-1 flex-col border-t border-stone-200 p-2">
          <div className="frame-stage">
            {/* Blob URLs cannot go through the image optimizer. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={shot.url}
              alt={shot.title}
              draggable
              onDragStart={(event) =>
                dragStart(event, {
                  kind: "frame",
                  seconds: shot.seconds,
                  alt: shot.title,
                  previewUrl: shot.url,
                })
              }
              className="absolute inset-0 h-full w-full cursor-grab rounded-md object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ReasonBox({
  reason,
  frames,
  video,
  manual,
  open,
  onToggle,
  onCapture,
}: {
  reason: AnalysisReason;
  frames: FrameApi;
  video: Blob | null;
  manual: readonly ManualFrame[];
  open: boolean;
  onToggle: () => void;
  onCapture: () => void;
}) {
  const panelId = useId();
  const preview = open ? frames.cached(reason.seconds) : null;

  return (
    <div
      className={
        open
          ? "flex min-h-0 flex-1 flex-col rounded-md border border-stone-200 bg-white"
          : "rounded-md border border-stone-200 bg-white"
      }
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={`${buttonClass} shrink-0`}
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
        <div id={panelId} className="flex min-h-0 flex-1 flex-col gap-2 border-t border-stone-200 p-2">
          {video ? (
            <button type="button" onClick={onCapture} className={`${actionClass} shrink-0`}>
              Capture
            </button>
          ) : null}
          <ReasonFrame
            seconds={reason.seconds}
            timestamp={reason.timestamp}
            frames={frames}
            video={video}
            initialUrl={preview}
            manual={manual}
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
  manual,
}: {
  seconds: number;
  timestamp: string;
  frames: FrameApi;
  video: Blob | null;
  initialUrl: string | null;
  manual: readonly ManualFrame[];
}) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [neighbors, setNeighbors] = useState<CachedNeighbor[] | null>(() =>
    frames.cachedAround(seconds),
  );
  const [aroundError, setAroundError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(ANCHOR_ID);
  const drag = useRef<{ x: number } | null>(null);
  const manualCount = useRef(manual.length);

  useEffect(() => {
    if (manual.length > manualCount.current) {
      const latest = manual[manual.length - 1];
      if (latest) {
        setSelectedId(latest.id);
      }
    }
    manualCount.current = manual.length;
  }, [manual]);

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
          setError(shownError(caught, "Could not read this frame."));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [frames, seconds, url, video]);

  useEffect(() => {
    if (!video || neighbors) {
      return;
    }
    let cancelled = false;
    void frames.requestAround(seconds).then(
      (next) => {
        if (!cancelled) {
          setNeighbors(next);
        }
      },
      (caught: unknown) => {
        if (!cancelled) {
          setAroundError(shownError(caught, "Could not read this frame."));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [frames, neighbors, seconds, video]);

  const slides = url
    ? mergeFrames(
        { id: ANCHOR_ID, seconds, url },
        (neighbors ?? []).map((neighbor) => ({
          id: neighbor.place,
          seconds: neighbor.seconds,
          url: neighbor.url,
        })),
        manual,
      )
    : [];
  const selectedIndex = Math.max(
    0,
    slides.findIndex((slide) => slide.id === selectedId),
  );
  const selected = slides[selectedIndex] ?? null;

  function move(delta: number) {
    const nextIndex = selectedIndex + delta;
    if (nextIndex < 0 || nextIndex >= slides.length) {
      return;
    }
    const next = slides[nextIndex];
    if (next) {
      setSelectedId(next.id);
    }
  }

  function onPointerDown(event: PointerEvent<HTMLImageElement>) {
    if (slides.length < 2) {
      return;
    }
    drag.current = { x: event.clientX };
  }

  function onPointerUp(event: PointerEvent<HTMLImageElement>) {
    const start = drag.current;
    drag.current = null;
    if (!start) {
      return;
    }
    const step = dragStep(event.clientX - start.x);
    if (step !== 0) {
      move(step);
    }
  }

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
  if (!url || !selected) {
    return <p className="text-sm text-stone-600">Capturing frame…</p>;
  }
  const label = selected.role === "anchor" ? timestamp : formatFrameTime(selected.seconds);
  const atStart = selectedIndex <= 0;
  const atEnd = selectedIndex >= slides.length - 1;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="frame-stage [perspective:800px] [transform-style:preserve-3d]">
        {slides.map((slide, index) => {
          const offset = index - selectedIndex;
          if (Math.abs(offset) > 1) {
            return null;
          }
          const slideLabel =
            slide.role === "anchor" ? timestamp : formatFrameTime(slide.seconds);
          const pose = framePose(offset);
          return (
            // Blob URLs cannot go through the image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={slide.id}
              src={slide.url}
              alt={`Frame at ${slideLabel}`}
              draggable={offset === 0}
              onClick={() => {
                if (offset !== 0) {
                  setSelectedId(slide.id);
                }
              }}
              onDragStart={(event) => {
                if (offset !== 0) {
                  event.preventDefault();
                  return;
                }
                drag.current = null;
                dragStart(event, {
                  kind: "frame",
                  seconds: slide.seconds,
                  alt: `Frame at ${slideLabel}`,
                  previewUrl: slide.url,
                });
              }}
              onPointerDown={offset === 0 ? onPointerDown : undefined}
              onPointerUp={offset === 0 ? onPointerUp : undefined}
              onPointerCancel={
                offset === 0
                  ? () => {
                      drag.current = null;
                    }
                  : undefined
              }
              style={{
                transform: pose,
                opacity: offset === 0 ? 1 : 0.86,
                zIndex: offset === 0 ? 2 : 1,
              }}
              className={`absolute top-1/2 left-1/2 origin-center rounded-md object-contain select-none transition-[transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${
                offset === 0
                  ? "h-full w-full max-h-full max-w-full cursor-grab touch-none"
                  : "h-[58%] w-[58%] max-h-[58%] max-w-[58%] cursor-pointer"
              }`}
            />
          );
        })}
      </div>
      {slides.length > 1 ? (
        <div className="flex shrink-0 justify-center gap-2">
          <button
            type="button"
            aria-label="Earlier frame"
            disabled={atStart}
            onClick={() => move(-1)}
            className={arrowClass}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            aria-label="Later frame"
            disabled={atEnd}
            onClick={() => move(1)}
            className={arrowClass}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
      ) : null}
      <p aria-live="polite" className="shrink-0 text-center text-xs text-stone-600">
        {label}
      </p>
      {neighbors === null && !aroundError ? (
        <p role="status" className="text-xs text-stone-600">
          Extra frames are still being chosen.
        </p>
      ) : null}
      {aroundError ? (
        <p role="alert" className="text-sm text-red-700">
          {aroundError}
        </p>
      ) : null}
    </div>
  );
}

function framePose(offset: number): string {
  const x = offset === 0 ? -50 : offset < 0 ? -96 : -4;
  const z = offset === 0 ? 20 : -40;
  const turn = offset < 0 ? 32 : offset > 0 ? -32 : 0;
  const scale = offset === 0 ? 1 : 0.55;
  return `translate(${x}%, -50%) translateZ(${z}px) rotateY(${turn}deg) scale(${scale})`;
}

function dragStart(event: DragEvent<HTMLImageElement>, drag: ImageDrag) {
  event.dataTransfer.effectAllowed = "copy";
  event.dataTransfer.setData(IMAGE_DRAG_TYPE, encodeImageDrag(drag));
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

function withoutComponent(
  current: Record<string, ManualFrame[]>,
  componentId: string,
): Record<string, ManualFrame[]> {
  const prefix = `${componentId}\0`;
  const next: Record<string, ManualFrame[]> = {};
  for (const [key, frames] of Object.entries(current)) {
    if (!key.startsWith(prefix)) {
      next[key] = frames;
    }
  }
  return next;
}

function formatResult(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
