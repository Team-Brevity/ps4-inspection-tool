"use client";

import {
  type DragEvent,
  type FocusEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
} from "react-zoom-pan-pinch";
import type { CapturedExtraction } from "../render-extraction";
import { loadPdfDocument } from "../render-extraction";
import { renderFullCrop } from "../render-full-crop";
import { SNIP_MAX_SCALE, SNIP_MIN_SCALE } from "../snip-box";
import {
  IMAGE_DRAG_TYPE,
  TEXT_FONTS,
  bindingFor,
  clampFontSize,
  decodeImageDrag,
  defaultTextStyle,
  imageCells,
  pdfRectToPercents,
  placeImage,
  removeImage,
  type ImageDrag,
  type PagePercent,
  type TextAlign,
  type TextStyle,
} from "../template-fields";

const TEMPLATE_URL = `/templates/${encodeURIComponent("Brevity 24111514-03A_test PS4.pdf")}`;
const BORDER_PAD_PT = 3;

type ViewTool = "arrow" | "zoom" | "pinch";

type Widget = {
  name: string;
  pageIndex: number;
  box: PagePercent;
};

type PageSize = {
  width: number;
  height: number;
  cssHeight: number;
};

type Placed = {
  id: string;
  alt: string;
  url: string | null;
};

type TextEntry = {
  value: string;
  style: TextStyle;
};

type FocusedField = {
  name: string;
  pageIndex: number;
};

const controlClass =
  "h-8 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

const toggleClass = (pressed: boolean) =>
  `h-8 rounded-md border px-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${
    pressed
      ? "border-stone-900 bg-stone-900 text-white"
      : "border-stone-300 bg-white text-stone-900"
  }`;

export function DrawingLayout({
  captured,
  captureFrame,
}: {
  captured: CapturedExtraction;
  captureFrame: ((seconds: number) => Promise<Blob>) | null;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<ReactZoomPanPinchContentRef>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLInputElement | null>(null);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const [pageCount, setPageCount] = useState(0);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [pageSizes, setPageSizes] = useState<PageSize[]>([]);
  const [ready, setReady] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [textByName, setTextByName] = useState<Record<string, TextEntry>>({});
  const [imagesByName, setImagesByName] = useState<Record<string, Placed[]>>({});
  const [focused, setFocused] = useState<FocusedField | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [tool, setTool] = useState<ViewTool>("arrow");
  const [layoutTick, setLayoutTick] = useState(0);
  const [barPos, setBarPos] = useState({ top: 8, left: 8 });

  useEffect(() => {
    const held = urls.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const url of held) {
        URL.revokeObjectURL(url);
      }
      held.clear();
    };
  }, []);

  useEffect(() => {
    const node = frameRef.current;
    if (!node || tool !== "arrow") {
      return;
    }
    const frame = node;
    function onWheel(event: WheelEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest(".style-bar, .view-tools")) {
        return;
      }
      event.preventDefault();
      const api = transformRef.current;
      if (!api) {
        return;
      }
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
      void api.panBy(-event.deltaX * unit, -event.deltaY * unit, 0);
    }
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [tool]);

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(TEMPLATE_URL, { signal: abort.signal });
        if (!response.ok) {
          throw new Error("Could not open this PDF.");
        }
        const data = new Uint8Array(await response.arrayBuffer());
        if (abort.signal.aborted) {
          return;
        }
        const doc = await loadPdfDocument(data);
        const count = doc.numPages;
        await doc.cleanup();
        if (abort.signal.aborted) {
          return;
        }
        setBytes(data);
        setPageCount(count);
      } catch (caught: unknown) {
        if (abort.signal.aborted || isCancel(caught)) {
          return;
        }
        setPageError(caught instanceof Error ? caught.message : "Could not open this PDF.");
      }
    })();
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (!bytes || pageCount < 1) {
      return;
    }
    const data = bytes;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let doc: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;

    async function closeDoc() {
      const current = doc;
      doc = null;
      if (current) {
        await current.cleanup();
      }
    }

    void (async () => {
      try {
        const frame = frameRef.current;
        if (!frame || frame.clientWidth < 1) {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
        }
        if (cancelled) {
          return;
        }
        doc = await loadPdfDocument(data);
        const pdfjs = await import("pdfjs-dist");
        const found: Widget[] = [];
        const sizes: PageSize[] = [];
        for (let index = 0; index < pageCount; index += 1) {
          const canvas = canvasRefs.current[index];
          const host = frameRef.current;
          if (!canvas || !host || cancelled) {
            await closeDoc();
            return;
          }
          const pdfPage = await doc.getPage(index + 1);
          const base = pdfPage.getViewport({ scale: 1 });
          const cssWidth = Math.max(1, host.clientWidth);
          const cssHeight = cssWidth * (base.height / base.width);
          const pixelRatio = window.devicePixelRatio || 1;
          const viewport = pdfPage.getViewport({
            scale: (cssWidth / base.width) * pixelRatio,
          });
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          canvas.style.width = `${cssWidth}px`;
          canvas.style.height = `${cssHeight}px`;
          const renderTask = pdfPage.render({
            canvas,
            viewport,
            annotationMode: pdfjs.AnnotationMode.DISABLE,
          });
          task = renderTask;
          await renderTask.promise;
          if (cancelled) {
            await closeDoc();
            return;
          }
          const annotations: unknown[] = await pdfPage.getAnnotations();
          for (const annotation of annotations) {
            const widget = readWidget(annotation, base);
            if (widget) {
              found.push({ ...widget, pageIndex: index });
            }
          }
          sizes.push({ width: base.width, height: base.height, cssHeight });
        }
        if (!cancelled) {
          setWidgets(found);
          setPageSizes(sizes);
          setReady(true);
        }
        await closeDoc();
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
        setPageError(caught instanceof Error ? caught.message : "Could not open this PDF.");
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
      void closeDoc();
    };
  }, [bytes, pageCount]);

  const focusedEntry = focused ? textByName[focused.name] : null;

  useLayoutEffect(() => {
    const field = focusRef.current;
    const frame = frameRef.current;
    const bar = barRef.current;
    if (!focused || !field || !frame || !bar) {
      return;
    }
    const next = placeBar(field, frame, bar);
    setBarPos((current) =>
      current.top === next.top && current.left === next.left ? current : next,
    );
  }, [focused, focusedEntry, layoutTick, ready]);

  function fieldHeight(widget: Widget): number {
    const page = pageSizes[widget.pageIndex];
    if (!page) {
      return 16;
    }
    return (widget.box.height / 100) * page.cssHeight;
  }

  function entryFor(widget: Widget): TextEntry {
    return textByName[widget.name] ?? { value: "", style: defaultTextStyle(fieldHeight(widget)) };
  }

  function commitText(name: string, heightPx: number, edit: (entry: TextEntry) => TextEntry) {
    setTextByName((current) => {
      const entry = current[name] ?? { value: "", style: defaultTextStyle(heightPx) };
      return { ...current, [name]: edit(entry) };
    });
  }

  function keepFocus(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && (barRef.current?.contains(next) || focusRef.current === next)) {
      return;
    }
    setFocused(null);
    focusRef.current = null;
  }

  function forget(url: string) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }

  function removePlaced(name: string, id: string) {
    const gone = (imagesByName[name] ?? []).find((item) => item.id === id);
    if (gone?.url) {
      forget(gone.url);
    }
    setImagesByName((current) => ({
      ...current,
      [name]: removeImage(current[name] ?? [], id),
    }));
  }

  async function acceptDrop(name: string, max: number, event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(null);
    setDropError(null);
    const drag = decodeImageDrag(event.dataTransfer.getData(IMAGE_DRAG_TYPE));
    if (!drag) {
      return;
    }
    const id = crypto.randomUUID();
    let accepted = false;
    flushSync(() => {
      setImagesByName((current) => {
        const placed = placeImage(current[name] ?? [], { id, alt: drag.alt, url: null }, max);
        if (!placed) {
          return current;
        }
        accepted = true;
        return { ...current, [name]: placed };
      });
    });
    if (!accepted) {
      return;
    }
    try {
      if (drag.kind === "frame" && drag.previewUrl) {
        await showPreview(name, id, drag.previewUrl);
      }
      const blob = await captureDrag(drag);
      if (!mounted.current) {
        return;
      }
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      setImagesByName((current) => {
        const items = current[name] ?? [];
        const previous = items.find((item) => item.id === id);
        if (!previous) {
          queueMicrotask(() => forget(url));
          return current;
        }
        if (previous.url && previous.url !== url) {
          const previousUrl = previous.url;
          queueMicrotask(() => forget(previousUrl));
        }
        return {
          ...current,
          [name]: items.map((item) => (item.id === id ? { ...item, url } : item)),
        };
      });
    } catch (caught: unknown) {
      if (!mounted.current) {
        return;
      }
      setImagesByName((current) => ({
        ...current,
        [name]: removeImage(current[name] ?? [], id),
      }));
      setDropError(caught instanceof Error ? caught.message : "Could not capture this image.");
    }
  }

  async function showPreview(name: string, id: string, previewUrl: string) {
    const response = await fetch(previewUrl);
    if (!response.ok || !mounted.current) {
      return;
    }
    const preview = await response.blob();
    const shown = URL.createObjectURL(preview);
    urls.current.add(shown);
    setImagesByName((current) => {
      const items = current[name] ?? [];
      if (!items.some((item) => item.id === id)) {
        queueMicrotask(() => forget(shown));
        return current;
      }
      return {
        ...current,
        [name]: items.map((item) => (item.id === id ? { ...item, url: shown } : item)),
      };
    });
  }

  async function captureDrag(drag: ImageDrag): Promise<Blob> {
    if (drag.kind === "frame") {
      if (!captureFrame) {
        throw new Error("Video is not available.");
      }
      return captureFrame(drag.seconds);
    }
    const source = captured.sources[drag.sourceIndex];
    if (!source) {
      throw new Error("Could not capture this image.");
    }
    return renderFullCrop(source.data, drag.page, drag.box);
  }

  return (
    <div ref={frameRef} className="absolute inset-0">
      <div
        role="group"
        aria-label="View tools"
        className="view-tools absolute top-2 left-2 z-20 flex gap-1 rounded-md border border-stone-300 bg-white p-1 shadow-sm"
      >
        {(
          [
            ["arrow", "Arrow"],
            ["zoom", "Zoom"],
            ["pinch", "Pinch"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tool === id}
            onClick={() => setTool(id)}
            className={toggleClass(tool === id)}
          >
            {label}
          </button>
        ))}
      </div>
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
        panning={{ velocityDisabled: true, excluded: ["field-overlay"] }}
        wheel={
          tool === "zoom"
            ? { disabled: false }
            : tool === "pinch"
              ? { wheelDisabled: true, touchPadDisabled: false }
              : { disabled: true }
        }
        pinch={{ disabled: tool !== "pinch" }}
        onTransform={() => {
          if (focused) {
            setLayoutTick((value) => value + 1);
          }
        }}
      >
        <TransformComponent
          wrapperClass="h-full w-full"
          wrapperStyle={{ width: "100%", height: "100%" }}
          contentStyle={{ width: "fit-content", height: "fit-content" }}
        >
          <div
            className="flex flex-col gap-3"
            onPointerDown={(event) => {
              const target = event.target;
              if (target instanceof Element && target.closest(".field-overlay, .style-bar")) {
                return;
              }
              focusRef.current?.blur();
              focusRef.current = null;
              setFocused(null);
            }}
          >
            {Array.from({ length: pageCount }, (_, index) => (
              <div key={index} className="relative bg-white">
                <canvas
                  ref={(node) => {
                    canvasRefs.current[index] = node;
                  }}
                  className="block"
                />
                {widgets
                  .filter((widget) => widget.pageIndex === index)
                  .map((widget) => {
                    const binding = bindingFor(widget.name);
                    if (!binding) {
                      return null;
                    }
                    if (binding.kind === "text") {
                      const entry = entryFor(widget);
                      const page = pageSizes[widget.pageIndex];
                      return (
                        <input
                          key={widget.name}
                          ref={
                            focused?.name === widget.name && focused.pageIndex === widget.pageIndex
                              ? focusRef
                              : undefined
                          }
                          type="text"
                          aria-label={fieldLabel(widget.name)}
                          value={entry.value}
                          onChange={(event) => {
                            const heightPx = fieldHeight(widget);
                            commitText(widget.name, heightPx, (current) => ({
                              ...current,
                              value: event.target.value,
                            }));
                          }}
                          onFocus={(event) => {
                            focusRef.current = event.currentTarget;
                            const heightPx = fieldHeight(widget);
                            setTextByName((current) =>
                              current[widget.name]
                                ? current
                                : {
                                    ...current,
                                    [widget.name]: {
                                      value: "",
                                      style: defaultTextStyle(heightPx),
                                    },
                                  },
                            );
                            setFocused({ name: widget.name, pageIndex: widget.pageIndex });
                          }}
                          onBlur={keepFocus}
                          style={{ ...fieldStyle(widget.box, page), ...textCss(entry.style) }}
                          className="field-overlay absolute box-border min-h-0 appearance-none overflow-hidden border-0 bg-white px-1 whitespace-nowrap outline-none"
                          spellCheck
                        />
                      );
                    }
                    const items = imagesByName[widget.name] ?? [];
                    const page = pageSizes[widget.pageIndex];
                    const cells = page
                      ? imageCells(items.length, {
                          width: (widget.box.width / 100) * page.width,
                          height: (widget.box.height / 100) * page.height,
                        })
                      : [];
                    const hot = dragOver === widget.name;
                    return (
                      <div
                        key={widget.name}
                        role="group"
                        aria-label={fieldLabel(widget.name)}
                        style={fieldStyle(widget.box, page)}
                        onDragOver={(event) => {
                          if (!hasImageDrag(event.dataTransfer)) {
                            return;
                          }
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "copy";
                          setDragOver(widget.name);
                        }}
                        onDragLeave={(event) => {
                          if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
                            return;
                          }
                          setDragOver((current) => (current === widget.name ? null : current));
                        }}
                        onDrop={(event) => {
                          if (!hasImageDrag(event.dataTransfer)) {
                            return;
                          }
                          void acceptDrop(widget.name, binding.max, event);
                        }}
                        className="field-overlay absolute bg-white"
                      >
                        {items.length === 0 ? (
                          <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-2 text-center text-xs text-stone-500">
                            Drop images
                          </p>
                        ) : null}
                        {items.length >= binding.max && hot ? (
                          <p className="pointer-events-none absolute inset-x-1 bottom-1 text-center text-xs text-stone-700">
                            This field holds {binding.max} images.
                          </p>
                        ) : null}
                        {items.map((item, itemIndex) => {
                          const cell = cells[itemIndex];
                          if (!cell) {
                            return null;
                          }
                          return (
                            <div
                              key={item.id}
                              className="absolute overflow-hidden"
                              style={{
                                left: `${cell.x * 100}%`,
                                top: `${cell.y * 100}%`,
                                width: `${cell.width * 100}%`,
                                height: `${cell.height * 100}%`,
                              }}
                            >
                              {item.url ? (
                                // Blob URLs cannot go through the image optimizer.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.url}
                                  alt={item.alt}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <p className="flex h-full items-center justify-center text-xs text-stone-500">
                                  Capturing…
                                </p>
                              )}
                              <button
                                type="button"
                                aria-label={`Remove ${item.alt}`}
                                onClick={() => removePlaced(widget.name, item.id)}
                                className="absolute top-0.5 right-0.5 rounded bg-white/90 px-1 text-xs text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                              >
                                Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        </TransformComponent>
      </TransformWrapper>
      {focused && focusedEntry ? (
        <div
          ref={barRef}
          role="toolbar"
          aria-label="Text style"
          onMouseDown={(event) => {
            const target = event.target;
            if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
              return;
            }
            event.preventDefault();
          }}
          onBlur={keepFocus}
          style={{ top: barPos.top, left: barPos.left }}
          className="style-bar absolute z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1 rounded-md border border-stone-300 bg-white p-2 shadow-sm"
        >
          <label>
            <span className="sr-only">Font</span>
            <select
              value={focusedEntry.style.fontFamily}
              onChange={(event) => {
                const fontFamily = event.target.value;
                commitText(focused.name, 16, (current) => ({
                  ...current,
                  style: { ...current.style, fontFamily },
                }));
              }}
              className={controlClass}
            >
              {TEXT_FONTS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Font size</span>
            <input
              type="number"
              min={8}
              max={96}
              value={Math.round(focusedEntry.style.fontSize)}
              onChange={(event) => {
                const fontSize = clampFontSize(Number(event.target.value));
                commitText(focused.name, 16, (current) => ({
                  ...current,
                  style: { ...current.style, fontSize },
                }));
              }}
              className={`${controlClass} w-16`}
            />
          </label>
          <button
            type="button"
            aria-pressed={focusedEntry.style.bold}
            onClick={() =>
              commitText(focused.name, 16, (current) => ({
                ...current,
                style: { ...current.style, bold: !current.style.bold },
              }))
            }
            className={toggleClass(focusedEntry.style.bold)}
          >
            Bold
          </button>
          <button
            type="button"
            aria-pressed={focusedEntry.style.italic}
            onClick={() =>
              commitText(focused.name, 16, (current) => ({
                ...current,
                style: { ...current.style, italic: !current.style.italic },
              }))
            }
            className={toggleClass(focusedEntry.style.italic)}
          >
            Italic
          </button>
          <label>
            <span className="sr-only">Color</span>
            <input
              type="color"
              value={focusedEntry.style.color}
              onChange={(event) => {
                const color = event.target.value;
                commitText(focused.name, 16, (current) => ({
                  ...current,
                  style: { ...current.style, color },
                }));
              }}
              className="h-8 w-8 cursor-pointer rounded-md border border-stone-300 bg-white p-0.5"
            />
          </label>
          {(["left", "center", "right"] as const).map((align) => (
            <button
              key={align}
              type="button"
              aria-pressed={focusedEntry.style.align === align}
              aria-label={`Align ${align}`}
              onClick={() =>
                commitText(focused.name, 16, (current) => ({
                  ...current,
                  style: { ...current.style, align },
                }))
              }
              className={toggleClass(focusedEntry.style.align === align)}
            >
              {alignLabel(align)}
            </button>
          ))}
        </div>
      ) : null}
      {!ready ? (
        <p
          role={pageError ? "alert" : "status"}
          className="absolute inset-0 flex items-center justify-center bg-stone-50 px-4 text-center text-sm text-stone-600"
        >
          {pageError ?? "Loading page."}
        </p>
      ) : null}
      {dropError ? (
        <p role="alert" className="absolute right-2 bottom-2 left-2 text-sm text-red-700">
          {dropError}
        </p>
      ) : null}
    </div>
  );
}

function fieldStyle(box: PagePercent, page: PageSize | undefined) {
  const covered = coverBox(box, page);
  return {
    left: `${covered.left}%`,
    top: `${covered.top}%`,
    width: `${covered.width}%`,
    height: `${covered.height}%`,
  };
}

function coverBox(box: PagePercent, page: PageSize | undefined): PagePercent {
  if (!page || !(page.width > 0) || !(page.height > 0)) {
    return box;
  }
  const padX = (BORDER_PAD_PT / page.width) * 100;
  const padY = (BORDER_PAD_PT / page.height) * 100;
  return {
    left: box.left - padX,
    top: box.top - padY,
    width: box.width + padX * 2,
    height: box.height + padY * 2,
  };
}

function textCss(style: TextStyle): {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle: "italic" | "normal";
  color: string;
  textAlign: TextAlign;
} {
  return {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? "italic" : "normal",
    color: style.color,
    textAlign: style.align,
  };
}

function fieldLabel(name: string): string {
  return name.replaceAll("_", " ");
}

function alignLabel(align: TextAlign): string {
  if (align === "left") {
    return "Left";
  }
  if (align === "center") {
    return "Center";
  }
  return "Right";
}

function hasImageDrag(data: DataTransfer): boolean {
  return Array.from(data.types).includes(IMAGE_DRAG_TYPE);
}

function readWidget(
  annotation: unknown,
  page: { width: number; height: number },
): { name: string; box: PagePercent } | null {
  if (!annotation || typeof annotation !== "object") {
    return null;
  }
  const record = annotation as { subtype?: unknown; fieldName?: unknown; rect?: unknown };
  if (record.subtype !== "Widget" || typeof record.fieldName !== "string" || !bindingFor(record.fieldName)) {
    return null;
  }
  const rect = record.rect;
  if (!rect || typeof rect !== "object" || !("length" in rect)) {
    return null;
  }
  const box = pdfRectToPercents(rect as ArrayLike<number>, page);
  if (!box) {
    return null;
  }
  return { name: record.fieldName, box };
}

function placeBar(field: HTMLElement, frame: HTMLElement, bar: HTMLElement) {
  const fieldRect = field.getBoundingClientRect();
  const frameRect = frame.getBoundingClientRect();
  const width = bar.offsetWidth;
  const height = bar.offsetHeight;
  let top = fieldRect.top - frameRect.top - height - 8;
  if (top < 8) {
    top = fieldRect.bottom - frameRect.top + 8;
  }
  const maxLeft = Math.max(8, frameRect.width - width - 8);
  const left = Math.min(Math.max(8, fieldRect.left - frameRect.left), maxLeft);
  return { top, left };
}

function isCancel(caught: unknown): boolean {
  return (
    (caught instanceof Error && /cancel|abort/i.test(caught.name)) ||
    (caught instanceof DOMException && caught.name === "AbortError")
  );
}
