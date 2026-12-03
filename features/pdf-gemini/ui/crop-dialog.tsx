"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
} from "react-zoom-pan-pinch";
import type { ImageGroup } from "../apply-crop";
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
  "h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400";
const pressed =
  "h-10 rounded-md border border-stone-900 bg-stone-900 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400";
const primary =
  "h-10 rounded-md bg-emerald-800 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400";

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
  const [sourceIndex, setSourceIndex] = useState(initial.sourceIndex);
  const [page, setPage] = useState(initial.page);
  const [numPages, setNumPages] = useState<number | null>(null);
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
    if (!sourceData) {
      return;
    }
    const bytes = sourceData;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let doc: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;
    let frameId = 0;

    async function closeDoc() {
      const current = doc;
      doc = null;
      if (current) {
        await current.cleanup();
      }
    }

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
        { width: fittedFrame.clientWidth, height: fittedFrame.clientHeight },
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
        doc = await loadPdfDocument(bytes);
        if (cancelled) {
          await closeDoc();
          return;
        }
        const pageCount = doc.numPages;
        setNumPages(pageCount);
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
          await closeDoc();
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
        task = renderTask;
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
        await closeDoc();
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
        setPageError(
          caught instanceof Error ? caught.message : "Could not open this PDF.",
        );
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      task?.cancel();
      void closeDoc();
    };
  }, [sourceData, page]);

  function selectSource(index: number) {
    if (index === sourceIndex) {
      return;
    }
    frameBoxRef.current = null;
    setBox(null);
    setPageReady(false);
    setPageError(null);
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
      setError(
        caught instanceof Error ? caught.message : "Could not capture this page.",
      );
    }
  }

  const title = mode === "add" ? "Add component" : "Adjust image";
  const showComponents = linksDetails || (mode === "add" && group === "details");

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
      className="m-auto flex h-[min(100vh-2rem,52rem)] w-[min(100vw-2rem,64rem)] max-w-none flex-col gap-4 overflow-hidden rounded-md border border-stone-200 bg-white p-4 text-stone-900 backdrop:bg-stone-900/40"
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
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              {title}
            </h2>
            <p className="text-sm text-stone-600">
              Snip draws a box. Move pans and zooms.
            </p>
          </div>
          <p className="shrink-0 text-sm text-stone-600">
            {numPages === null ? "Page" : `Page ${page} of ${numPages}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sources.length > 1 ? (
            <div role="group" aria-label="Attached PDFs" className="flex flex-wrap gap-2">
              {sources.map((item, index) => (
                <button
                  key={`${item.name}-${index}`}
                  type="button"
                  aria-pressed={index === sourceIndex}
                  disabled={pending}
                  onClick={() => selectSource(index)}
                  className={`${index === sourceIndex ? pressed : outline} max-w-56 truncate`}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="max-w-xs truncate text-sm text-stone-700">
              {source?.name}
            </p>
          )}
          <button
            type="button"
            className={outline}
            disabled={pending || page <= 1}
            onClick={() => showPage(page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className={outline}
            disabled={pending || numPages === null || page >= numPages}
            onClick={() => showPage(page + 1)}
          >
            Next
          </button>
          <div role="group" aria-label="Pointer tool" className="flex gap-2">
            <button
              type="button"
              aria-pressed={tool === "move"}
              className={tool === "move" ? pressed : outline}
              onClick={() => setTool("move")}
            >
              Move
            </button>
            <button
              type="button"
              aria-pressed={tool === "snip"}
              className={tool === "snip" ? pressed : outline}
              onClick={() => setTool("snip")}
            >
              Snip
            </button>
          </div>
        </div>
        {mode === "add" ? (
          <div role="group" aria-label="Add to" className="flex flex-wrap gap-2">
            {ADD_GROUPS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={group === item.id}
                disabled={pending}
                onClick={() => setGroup(item.id)}
                className={group === item.id ? pressed : outline}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
        <div
          ref={frameRef}
          className="relative min-h-48 flex-1 overflow-hidden rounded-md border border-stone-200 bg-stone-100"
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
              className="absolute inset-0 flex items-center justify-center bg-stone-100 px-4 text-center text-sm text-stone-600"
            >
              {pageError ?? "Loading page."}
            </p>
          ) : null}
        </div>
        {showComponents ? (
          <fieldset className="flex min-h-0 flex-col gap-2" disabled={pending}>
            <legend className="text-sm font-medium text-stone-800">
              Related components
            </legend>
            {componentChoices.length === 0 ? (
              <p className="text-sm text-stone-600">None.</p>
            ) : (
              <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
                {componentChoices.map((item) => (
                  <label
                    key={item}
                    className="flex min-h-10 items-center gap-2 text-sm text-stone-900"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-emerald-800"
                      checked={selected.includes(item)}
                      onChange={() => toggleComponent(item)}
                    />
                    {item}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        ) : null}
        {mode === "add" && group === "drawings" ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={nameId} className="text-sm font-medium text-stone-800">
              Name
            </label>
            <input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-10 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            />
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-700">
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
