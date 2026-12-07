"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
} from "react-zoom-pan-pinch";
import type { ImageGroup } from "../apply-crop";
import { shownError } from "../readable-error";
import type { Box } from "../parse-extraction";
import {
  loadPdfDocument,
  type PdfSource,
} from "../render-extraction";
import {
  boxFromCorners,
  fitBoxTransform,
  pointOnPage,
  SNIP_MAX_SCALE,
  SNIP_MIN_SCALE,
} from "../snip-box";

export type CropSelection = {
  sourceIndex: number;
  page: number;
  box: Box;
  name?: string;
  components?: string[];
  group?: ImageGroup;
};

const ADD_GROUPS: { id: ImageGroup; label: string }[] = [
  { id: "floorplans", label: "Floorplans" },
  { id: "drawings", label: "Component drawings" },
  { id: "details", label: "Component details" },
];

const outline =
  "h-10 rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[#efece7] disabled:text-[#57534e]";
const pressed =
  "h-10 rounded-md border border-accent bg-accent-soft px-4 text-sm font-medium text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[#efece7] disabled:text-[#57534e]";
const primary =
  "h-10 rounded-md bg-accent px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[#efece7] disabled:text-[#57534e]";
const toolIdle =
  "grid size-10 place-items-center rounded-md border border-transparent text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-[#57534e]";
const toolOn =
  "grid size-10 place-items-center rounded-md border border-accent bg-accent-soft text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[#efece7] disabled:text-[#57534e]";

export function CropDialog({
  sources,
  mode,
  initial,
  componentChoices,
  initialComponents,
  linksDetails,
  onClose,
  onConfirm,
}: {
  sources: PdfSource[];
  mode: "add" | "replace";
  initial: { sourceIndex: number; page: number; box: Box | null };
  componentChoices: string[];
  initialComponents: string[];
  linksDetails: boolean;
  onClose: () => void;
  onConfirm: (selection: CropSelection) => Promise<void>;
}) {
  const titleId = useId();
  const nameId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<ReactZoomPanPinchContentRef>(null);
  const frameBoxRef = useRef<Box | null>(initial.box);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const pendingRef = useRef(false);
  const docRef = useRef<Awaited<ReturnType<typeof loadPdfDocument>> | null>(null);
  const pageTaskRef = useRef<{ cancel: () => void } | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const [sourceIndex, setSourceIndex] = useState(initial.sourceIndex);
  const [page, setPage] = useState(initial.page);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<Array<string | null>>([]);
  const [viewerEpoch, setViewerEpoch] = useState(0);
  const [box, setBox] = useState<Box | null>(initial.box);
  const [tool, setTool] = useState<"move" | "snip">("snip");
  const [group, setGroup] = useState<ImageGroup>("drawings");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>(initialComponents);
  const [pageReady, setPageReady] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const source = sources[sourceIndex];
  const sourceData = source?.data;

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) {
      return;
    }
    const root = document.documentElement;
    const body = document.body;
    const previous = {
      rootOverflow: root.style.overflow,
      bodyOverflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
    };
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const scrollbar = window.innerWidth - root.clientWidth;
    if (!node.open) {
      node.showModal();
    }
    root.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    if (scrollbar > 0) {
      body.style.paddingRight = `${scrollbar}px`;
    }
    return () => {
      root.style.overflow = previous.rootOverflow;
      body.style.overflow = previous.bodyOverflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.left = previous.left;
      body.style.right = previous.right;
      body.style.width = previous.width;
      body.style.paddingRight = previous.paddingRight;
      if (node.open) {
        node.close();
      }
      window.scrollTo(scrollX, scrollY);
    };
  }, []);

  useEffect(() => {
    const doc = docRef.current;
    if (!sourceData || !doc) {
      return;
    }
    let cancelled = false;
    let frameId = 0;

    function fitFrame() {
      const fittedFrame = frameRef.current;
      const canvas = canvasRef.current;
      const api = transformRef.current;
      if (!fittedFrame || !canvas || !api) {
        return;
      }
      if (fittedFrame.clientWidth < 1 || canvas.clientWidth < 1) {
        return;
      }
      const transform = fitBoxTransform(
        {
          width: fittedFrame.clientWidth,
          height: Math.max(1, fittedFrame.clientHeight - 64),
        },
        { width: canvas.clientWidth, height: canvas.clientHeight },
        frameBoxRef.current ?? [0, 0, 1000, 1000],
        { minScale: SNIP_MIN_SCALE, maxScale: SNIP_MAX_SCALE },
      );
      void api.setTransform(
        transform.positionX,
        transform.positionY,
        transform.scale,
        0,
      );
    }

    setPageReady(false);
    void (async () => {
      try {
        if (!frameRef.current || frameRef.current.clientWidth < 1) {
          await new Promise<void>((resolve) => {
            frameId = requestAnimationFrame(() => resolve());
          });
        }
        if (cancelled) {
          return;
        }
        const pageCount = doc.numPages;
        if (pageCount < 1) {
          setPageError("Could not open this PDF.");
          return;
        }
        if (page > pageCount) {
          frameBoxRef.current = null;
          setBox(null);
          setPage(pageCount);
          return;
        }
        const pdfPage = await doc.getPage(page);
        const canvas = canvasRef.current;
        const frame = frameRef.current;
        if (!canvas || !frame || cancelled) {
          return;
        }
        const base = pdfPage.getViewport({ scale: 1 });
        const cssWidth = Math.max(1, frame.clientWidth);
        const cssHeight = cssWidth * (base.height / base.width);
        const pixelRatio = window.devicePixelRatio || 1;
        const viewport = pdfPage.getViewport({
          scale: (cssWidth / base.width) * pixelRatio,
        });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;
        const renderTask = pdfPage.render({ canvas, viewport });
        pageTaskRef.current = renderTask;
        await renderTask.promise;
        if (cancelled) {
          return;
        }
        fitFrame();
        frameId = requestAnimationFrame(() => {
          if (!cancelled) {
            fitFrame();
          }
        });
        setPageReady(true);
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
        setPageError(shownError(caught, "Could not open this PDF."));
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      pageTaskRef.current?.cancel();
      pageTaskRef.current = null;
    };
  }, [sourceData, viewerEpoch, page]);

  useEffect(() => {
    if (!sourceData) {
      return;
    }
    const bytes = sourceData;
    let cancelled = false;
    let doc: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;

    void (async () => {
      try {
        doc = await loadPdfDocument(bytes);
        if (cancelled) {
          await doc.cleanup();
          return;
        }
        const pageCount = doc.numPages;
        docRef.current = doc;
        setNumPages(pageCount);
        setViewerEpoch((current) => current + 1);
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
        setPageError(shownError(caught, "Could not open this PDF."));
      }
    })();

    return () => {
      cancelled = true;
      pageTaskRef.current?.cancel();
      pageTaskRef.current = null;
      docRef.current = null;
      const closing = doc;
      doc = null;
      void closing?.cleanup();
    };
  }, [sourceData]);

  useEffect(() => {
    if (!sourceData) {
      return;
    }
    const bytes = sourceData;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let doc: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;
    setThumbs([]);

    void (async () => {
      try {
        doc = await loadPdfDocument(bytes);
        if (cancelled) {
          await doc.cleanup();
          return;
        }
        const pageCount = doc.numPages;
        const pdfjs = await import("pdfjs-dist");
        for (let number = 1; number <= pageCount; number += 1) {
          if (cancelled) {
            return;
          }
          try {
            const pdfPage = await doc.getPage(number);
            if (cancelled) {
              return;
            }
            const base = pdfPage.getViewport({ scale: 1 });
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            const viewport = pdfPage.getViewport({
              scale: (96 / base.width) * ratio,
            });
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(viewport.width));
            canvas.height = Math.max(1, Math.round(viewport.height));
            const renderTask = pdfPage.render({
              canvas,
              viewport,
              annotationMode: pdfjs.AnnotationMode.DISABLE,
            });
            task = renderTask;
            await renderTask.promise;
            task = null;
            if (cancelled) {
              return;
            }
            const url = canvas.toDataURL("image/jpeg", 0.72);
            setThumbs((current) => {
              const next =
                current.length === pageCount
                  ? current.slice()
                  : Array.from({ length: pageCount }, () => null);
              next[number - 1] = url;
              return next;
            });
          } catch (caught: unknown) {
            if (cancelled || isCancel(caught)) {
              return;
            }
          }
        }
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
      const closing = doc;
      doc = null;
      void closing?.cleanup();
    };
  }, [sourceData]);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [page, numPages]);

  function selectSource(index: number) {
    if (index === sourceIndex) {
      return;
    }
    frameBoxRef.current = null;
    setBox(null);
    setPageReady(false);
    setPageError(null);
    setThumbs([]);
    setNumPages(null);
    setPage(1);
    setSourceIndex(index);
  }

  function showPage(next: number) {
    if (next === page || next < 1 || (numPages !== null && next > numPages)) {
      return;
    }
    frameBoxRef.current = null;
    setBox(null);
    setPageReady(false);
    setPageError(null);
    setPage(next);
  }

  function pointFrom(event: React.PointerEvent<SVGSVGElement>) {
    return pointOnPage(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect(),
    );
  }

  function onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (tool !== "snip" || event.button !== 0 || !pageReady) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore when the pointer id is no longer active.
    }
    const start = pointFrom(event);
    dragRef.current = start;
    setBox(boxFromCorners(start.x, start.y, start.x, start.y));
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const start = dragRef.current;
    if (!start) {
      return;
    }
    const point = pointFrom(event);
    setBox(boxFromCorners(start.x, start.y, point.x, point.y));
  }

  function onPointerUp(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  async function confirm() {
    if (!box || pendingRef.current) {
      return;
    }
    const trimmed = name.trim();
    const showComponents = linksDetails || (mode === "add" && group === "details");
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await onConfirm({
        sourceIndex,
        page,
        box,
        group: mode === "add" ? group : undefined,
        name:
          mode === "add" && group === "drawings" && trimmed !== ""
            ? trimmed
            : undefined,
        components: showComponents
          ? componentChoices.filter((item) => selected.includes(item))
          : undefined,
      });
    } catch (caught: unknown) {
      pendingRef.current = false;
      setPending(false);
      setError(shownError(caught, "Could not capture this page."));
    }
  }

  const title = mode === "add" ? "Add component" : "Adjust image";
  const showComponents = linksDetails || (mode === "add" && group === "details");
  const showInspector = mode === "add" || showComponents;

  function toggleComponent(item: string) {
    setSelected((current) =>
      current.includes(item)
        ? current.filter((name) => name !== item)
        : [...current, item],
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto flex h-[min(100vh-2rem,52rem)] w-[min(100vw-2rem,80rem)] max-w-none flex-col gap-4 overflow-hidden rounded-md border border-line bg-surface p-4 text-ink shadow-[0_1px_2px_rgb(28_25_23/0.06),0_14px_32px_-20px_rgb(28_25_23/0.28)] backdrop:bg-ink/40"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        className="flex min-h-0 flex-1 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          {numPages !== null ? (
            <p className="shrink-0 text-sm text-muted">
              Page {page} of {numPages}
            </p>
          ) : null}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 min-[840px]:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            {sources.length > 1 ? (
              <div role="group" aria-label="Attached PDFs" className="flex flex-wrap gap-2">
                {sources.map((item, index) => (
                  <button
                    key={`${item.name}-${index}`}
                    type="button"
                    aria-pressed={index === sourceIndex}
                    disabled={pending}
                    onClick={() => selectSource(index)}
                    className={index === sourceIndex ? pressed : outline}
                  >
                    PDF {index + 1}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex min-h-0 flex-1 gap-2">
        <div
          ref={frameRef}
          className="relative min-h-48 min-w-0 flex-1 overflow-hidden rounded-md border border-line bg-canvas"
        >
          <TransformWrapper
            ref={transformRef}
            minScale={SNIP_MIN_SCALE}
            maxScale={SNIP_MAX_SCALE}
            initialScale={1}
            limitToBounds={false}
            centerOnInit={false}
            centerZoomedOut={false}
            autoAlignment={{ disabled: true }}
            doubleClick={{ disabled: true }}
            panning={{ disabled: tool === "snip", velocityDisabled: true }}
            wheel={{ disabled: tool === "snip" }}
            pinch={{ disabled: tool === "snip" }}
          >
            <TransformComponent
              wrapperStyle={{ width: "100%", height: "100%" }}
              contentStyle={{ width: "fit-content", height: "fit-content" }}
            >
              <div className="relative">
                <canvas ref={canvasRef} className="block" />
                <svg
                  className={`absolute inset-0 h-full w-full touch-none ${
                    tool === "snip" ? "cursor-crosshair" : "pointer-events-none"
                  }`}
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                >
                  {box ? (
                    <rect
                      x={box[1]}
                      y={box[0]}
                      width={box[3] - box[1]}
                      height={box[2] - box[0]}
                      fill="rgb(6 95 70 / 0.18)"
                      stroke="rgb(6 95 70)"
                      strokeWidth={2}
                    />
                  ) : null}
                </svg>
              </div>
            </TransformComponent>
          </TransformWrapper>
          {!pageReady ? (
            <p
              role={pageError ? "alert" : "status"}
              className="absolute inset-0 z-0 flex items-center justify-center bg-canvas px-4 text-center text-sm text-muted"
            >
              {pageError ?? "Loading page."}
            </p>
          ) : null}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
            <div
              role="group"
              aria-label="Pointer tool"
              className="pointer-events-auto flex gap-1 rounded-md border border-line bg-surface/90 p-1 shadow-[0_1px_2px_rgb(28_25_23/0.06)] backdrop-blur-md [@media(prefers-reduced-transparency:reduce)]:bg-surface [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none"
            >
              <button
                type="button"
                aria-pressed={tool === "move"}
                aria-label="Move"
                title="Move"
                disabled={pending}
                className={tool === "move" ? toolOn : toolIdle}
                onClick={() => setTool("move")}
              >
                <MoveIcon />
              </button>
              <button
                type="button"
                aria-pressed={tool === "snip"}
                aria-label="Snip"
                title="Snip"
                disabled={pending}
                className={tool === "snip" ? toolOn : toolIdle}
                onClick={() => setTool("snip")}
              >
                <SnipIcon />
              </button>
            </div>
          </div>
        </div>
        <nav
          aria-label="Pages"
          className="flex min-h-0 w-[4.75rem] shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain"
        >
          {numPages === null ? (
            <p className="text-xs text-muted">Loading pages.</p>
          ) : (
            Array.from({ length: numPages }, (_, index) => {
              const url = thumbs[index] ?? null;
              const number = index + 1;
              const current = number === page;
              return (
                <button
                  key={number}
                  ref={current ? activeThumbRef : undefined}
                  type="button"
                  aria-current={current ? "page" : undefined}
                  aria-label={`Page ${number}`}
                  disabled={pending}
                  onClick={() => showPage(number)}
                  className={`flex shrink-0 flex-col items-center gap-1 rounded-md border p-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    current
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-line bg-surface text-muted"
                  }`}
                >
                  <span className="block aspect-[3/4] w-full overflow-hidden rounded-sm bg-canvas">
                    {url ? (
                      <img src={url} alt="" className="h-full w-full object-contain" />
                    ) : null}
                  </span>
                  {number}
                </button>
              );
            })
          )}
        </nav>
            </div>
          </div>
          {showInspector ? (
            <aside className="flex min-h-0 w-full shrink-0 flex-col gap-4 overflow-y-auto overscroll-contain max-[839px]:max-h-52 min-[840px]:w-64">
              {mode === "add" ? (
                <div role="group" aria-label="Add to" className="flex flex-col gap-2">
                  {ADD_GROUPS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={group === item.id}
                      disabled={pending}
                      onClick={() => setGroup(item.id)}
                      className={`${group === item.id ? pressed : outline} w-full text-left`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {mode === "add" && group === "drawings" ? (
                <div className="flex flex-col gap-1">
                  <label htmlFor={nameId} className="text-sm font-medium text-ink">
                    Name
                  </label>
                  <input
                    id={nameId}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>
              ) : null}
              {showComponents ? (
                <fieldset className="flex min-h-0 flex-col gap-2" disabled={pending}>
                  <legend className="text-sm font-medium text-ink">
                    Related components
                  </legend>
                  {componentChoices.length === 0 ? (
                    <p className="text-sm text-muted">None.</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {componentChoices.map((item) => (
                        <label
                          key={item}
                          className="flex min-h-10 items-start gap-2 py-2 text-sm text-ink"
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 shrink-0 accent-accent"
                            checked={selected.includes(item)}
                            onChange={() => toggleComponent(item)}
                          />
                          <span className="min-w-0 break-words">{item}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              ) : null}
            </aside>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={outline} onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="submit"
            className={primary}
            disabled={!box || pending || !pageReady}
          >
            {pending ? "Saving…" : "Confirm"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function isCancel(caught: unknown): boolean {
  return caught instanceof Error && /cancel/i.test(caught.name);
}

function MoveIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
      <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
      <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </svg>
  );
}

function SnipIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </svg>
  );
}
