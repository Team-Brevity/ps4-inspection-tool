"use client";

import {
  type DragEvent,
  type FocusEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { shownError } from "../readable-error";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
} from "react-zoom-pan-pinch";
import type { CapturedExtraction } from "../render-extraction";
import { loadPdfDocument } from "../render-extraction";
import { renderFullCrop } from "../render-full-crop";
import { SNIP_MAX_SCALE, SNIP_MIN_SCALE } from "../snip-box";
import { composeReport, type ReportField, type ReportImage } from "../compose-report";
import { dropPageKeys, valuesOnPage } from "../drop-page-keys";
import { removePdfPage } from "../remove-pdf-page";
import {
  CHECK_COLORS,
  IMAGE_DRAG_TYPE,
  TEXT_FONTS,
  bindingFor,
  checkSibling,
  clampFontSize,
  decodeImageDrag,
  fontSizeFromInput,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  defaultTextStyle,
  fieldCoverBox,
  figureIndexes,
  formatFieldDate,
  imageCells,
  pdfRectToPercents,
  placeImage,
  removeImage,
  type ImageCell,
  type ImageDrag,
  type PagePercent,
  type TextAlign,
  type TextStyle,
} from "../template-fields";
import { FieldEditor } from "./field-editor";

const TEMPLATE_URL = `/templates/${encodeURIComponent("Construction Monitoring Record - form - V2.0.pdf")}`;
const EXTRA_URL = `/templates/${encodeURIComponent("Construction Monitoring Record - form_2 - V2.0.pdf")}`;
const DOWNLOAD_NAME = "Construction Monitoring Record.pdf";

type ViewTool = "arrow" | "zoom";

const PAGE_GAP = 12;
const FORM_PAGE_COUNT = 3;

type Sheet = {
  id: string;
  bytes: Uint8Array;
  pageCount: number;
};

type Widget = {
  key: string;
  name: string;
  sheetId: string;
  pageIndex: number;
  flatIndex: number;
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
  key: string;
  line: "single" | "multi";
};

const controlClass =
  "h-8 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

const toggleClass = (pressed: boolean) =>
  `h-8 rounded-md border px-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${
    pressed
      ? "border-stone-900 bg-stone-900 text-white"
      : "border-stone-300 bg-white text-stone-900"
  }`;

const toolIdle =
  "grid size-10 place-items-center rounded-md border border-transparent text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-[#57534e]";
const toolOn =
  "grid size-10 place-items-center rounded-md border border-accent bg-accent-soft text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function DrawingLayout({
  captured,
  captureFrame,
}: {
  captured: CapturedExtraction;
  captureFrame: ((seconds: number) => Promise<Blob>) | null;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const transformRef = useRef<ReactZoomPanPinchContentRef>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const focusedAt = useRef(0);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const addingRef = useRef(false);
  const deletingRef = useRef(false);
  const exportingRef = useRef(false);
  const styleSnapshot = useRef<Record<string, TextStyle>>({});
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [pageSizes, setPageSizes] = useState<PageSize[]>([]);
  const [ready, setReady] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [textByKey, setTextByKey] = useState<Record<string, TextEntry>>({});
  const [imagesByKey, setImagesByKey] = useState<Record<string, Placed[]>>({});
  const [checksByKey, setChecksByKey] = useState<Record<string, boolean>>({});
  const [focused, setFocused] = useState<FocusedField | null>(null);
  const [sizeDraft, setSizeDraft] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [tool, setTool] = useState<ViewTool>("arrow");
  const [page, setPage] = useState(1);
  const [thumbs, setThumbs] = useState<Array<string | null>>([]);
  const jumpTo = useRef<number | null>(null);
  const jumpCount = useRef<number | null>(null);
  const imagesRef = useRef<Record<string, Placed[]>>({});
  const [layoutTick, setLayoutTick] = useState(0);
  const [barPos, setBarPos] = useState({ top: 8, left: 8 });
  const [markSlot, setMarkSlot] = useState<HTMLElement | null>(null);
  imagesRef.current = imagesByKey;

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
    const node = viewRef.current;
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
        const doc = await loadPdfDocument(data);
        const count = doc.numPages;
        await doc.cleanup();
        if (abort.signal.aborted) {
          return;
        }
        setSheets([{ id: "main", bytes: data, pageCount: count }]);
      } catch (caught: unknown) {
        if (abort.signal.aborted || isCancel(caught)) {
          return;
        }
        setPageError(shownError(caught, "Could not open this PDF."));
      }
    })();
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (sheets.length < 1) {
      return;
    }
    const list = sheets;
    let cancelled = false;
    const docs: Array<Awaited<ReturnType<typeof loadPdfDocument>>> = [];

    async function closeDocs() {
      const open = docs.splice(0);
      await Promise.all(open.map((doc) => doc.cleanup()));
    }

    void (async () => {
      try {
        const frame = viewRef.current ?? frameRef.current;
        if (!frame || frame.clientWidth < 1) {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
        }
        if (cancelled) {
          return;
        }
        const found: Widget[] = [];
        const sizes: PageSize[] = [];
        let flat = 0;
        for (const sheet of list) {
          const doc = await loadPdfDocument(sheet.bytes);
          docs.push(doc);
          for (let pageIndex = 0; pageIndex < sheet.pageCount; pageIndex += 1) {
            const host = viewRef.current ?? frameRef.current;
            if (!host || cancelled) {
              await closeDocs();
              return;
            }
            const pdfPage = await doc.getPage(pageIndex + 1);
            const base = pdfPage.getViewport({ scale: 1 });
            const cssWidth = Math.max(1, host.clientWidth);
            const cssHeight = cssWidth * (base.height / base.width);
            if (cancelled) {
              await closeDocs();
              return;
            }
            const annotations: unknown[] = await pdfPage.getAnnotations();
            for (const annotation of annotations) {
              const widget = readWidget(annotation, base);
              if (widget) {
                found.push({
                  ...widget,
                  key: `${sheet.id}:${pageIndex}:${widget.name}`,
                  sheetId: sheet.id,
                  pageIndex,
                  flatIndex: flat,
                });
              }
            }
            sizes.push({ width: base.width, height: base.height, cssHeight });
            flat += 1;
          }
        }
        if (!cancelled) {
          setWidgets(found);
          setPageSizes(sizes);
          setReady(true);
        }
        await closeDocs();
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
        const message = shownError(caught, "Could not open this PDF.");
        if (list.length === 1) {
          setPageError(message);
          return;
        }
        setAddError(message);
      }
    })();

    return () => {
      cancelled = true;
      void closeDocs();
    };
  }, [sheets]);

  useEffect(() => {
    const count = pageSizes.length;
    if (count < 1) {
      return;
    }
    const target = jumpTo.current;
    const expected = jumpCount.current;
    if (target !== null && (expected === null || count === expected) && target <= count) {
      jumpTo.current = null;
      jumpCount.current = null;
      const api = transformRef.current;
      if (api) {
        let y = 0;
        for (let index = 0; index < target - 1; index += 1) {
          y += (pageSizes[index]?.cssHeight ?? 0) + PAGE_GAP;
        }
        const { scale, positionX } = api.state;
        api.setTransform(positionX, -y * scale, scale, 200, "easeOutCubic");
      }
      return;
    }
    if (page > count) {
      setPage(count);
    }
  }, [page, pageSizes]);

  useEffect(() => {
    if (!ready || sheets.length < 1) {
      return;
    }
    const list = sheets;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    const docs: Array<Awaited<ReturnType<typeof loadPdfDocument>>> = [];
    void (async () => {
      try {
        const host = viewRef.current;
        if (!host || cancelled) {
          return;
        }
        const pdfjs = await import("pdfjs-dist");
        const cssWidth = Math.max(1, host.clientWidth);
        const pixelRatio = window.devicePixelRatio || 1;
        for (const sheet of list) {
          const doc = await loadPdfDocument(sheet.bytes);
          docs.push(doc);
          for (let pageIndex = 0; pageIndex < sheet.pageCount; pageIndex += 1) {
            const flat = flatIndexOf(list, sheet.id, pageIndex);
            const canvas = canvasRefs.current[flat];
            if (!canvas || cancelled) {
              return;
            }
            const pdfPage = await doc.getPage(pageIndex + 1);
            const base = pdfPage.getViewport({ scale: 1 });
            const cssHeight = cssWidth * (base.height / base.width);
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
          }
        }
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
      } finally {
        await Promise.all(docs.splice(0).map((doc) => doc.cleanup()));
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [ready, sheets]);

  useEffect(() => {
    if (sheets.length < 1) {
      return;
    }
    const list = sheets;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    const docs: Array<Awaited<ReturnType<typeof loadPdfDocument>>> = [];
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        let flat = 0;
        for (const sheet of list) {
          const doc = await loadPdfDocument(sheet.bytes);
          docs.push(doc);
          for (let pageIndex = 0; pageIndex < sheet.pageCount; pageIndex += 1) {
            if (cancelled) {
              return;
            }
            const pdfPage = await doc.getPage(pageIndex + 1);
            const base = pdfPage.getViewport({ scale: 1 });
            const cssWidth = 96;
            const viewport = pdfPage.getViewport({
              scale: cssWidth / base.width,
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
            if (cancelled) {
              return;
            }
            const url = canvas.toDataURL("image/jpeg", 0.72);
            const index = flat;
            flat += 1;
            setThumbs((current) => {
              const next = current.length === countPages(list) ? current.slice() : Array.from({ length: countPages(list) }, () => null);
              next[index] = url;
              return next;
            });
          }
        }
      } catch (caught: unknown) {
        if (cancelled || isCancel(caught)) {
          return;
        }
      } finally {
        await Promise.all(docs.splice(0).map((doc) => doc.cleanup()));
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [sheets]);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [page, sheets]);

  useEffect(() => {
    if (widgets.length < 1 || pageSizes.length < 1) {
      return;
    }
    setTextByKey((current) => {
      let next = current;
      for (const widget of widgets) {
        if (bindingFor(widget.name)?.kind !== "date" || next[widget.key]) {
          continue;
        }
        const page = pageSizes[widget.flatIndex];
        const height = page ? (widget.box.height / 100) * page.cssHeight : 16;
        const style = defaultTextStyle(height);
        if (next === current) {
          next = { ...current };
        }
        next[widget.key] = {
          value: formatFieldDate(new Date()),
          style,
        };
      }
      return next;
    });
  }, [widgets, pageSizes]);

  useEffect(() => {
    setSizeDraft(null);
  }, [focused?.key]);

  const focusedEntry = focused ? textByKey[focused.key] : null;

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
  }, [focused, focusedEntry, layoutTick, ready, markSlot]);

  function fieldHeight(widget: Widget): number {
    const page = pageSizes[widget.flatIndex];
    if (!page) {
      return 16;
    }
    return (widget.box.height / 100) * page.cssHeight;
  }

  function initialStyle(widget: Widget): TextStyle {
    const style = defaultTextStyle(fieldHeight(widget));
    const binding = bindingFor(widget.name);
    if (binding?.kind === "text" && binding.line === "multi") {
      return { ...style, fontSize: 14 };
    }
    return style;
  }

  function entryFor(widget: Widget): TextEntry {
    const stored = textByKey[widget.key];
    if (stored) {
      return stored;
    }
    const value = bindingFor(widget.name)?.kind === "date" ? formatFieldDate(new Date()) : "";
    return { value, style: initialStyle(widget) };
  }

  function commitText(key: string, fallback: TextStyle, edit: (entry: TextEntry) => TextEntry) {
    setTextByKey((current) => {
      const entry = current[key] ?? { value: "", style: fallback };
      styleSnapshot.current[key] = entry.style;
      return { ...current, [key]: edit(entry) };
    });
  }

  function rejectStyle(key: string) {
    const previous = styleSnapshot.current[key];
    if (!previous) {
      return;
    }
    setTextByKey((current) => {
      const entry = current[key];
      if (!entry || sameStyle(entry.style, previous)) {
        return current;
      }
      return { ...current, [key]: { ...entry, style: previous } };
    });
  }

  function keepFocus(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Element && (next.closest(".field-overlay") || next.closest(".style-bar"))) {
      return;
    }
    if (next instanceof Node && (barRef.current?.contains(next) || focusRef.current === next)) {
      return;
    }
    if (next == null && performance.now() - focusedAt.current < 100) {
      const field = focusRef.current;
      requestAnimationFrame(() => {
        if (field instanceof HTMLElement && field.isConnected && document.activeElement !== field) {
          field.focus();
        }
      });
      return;
    }
    const field = focusRef.current;
    const bar = barRef.current;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (
        active instanceof Element &&
        (active.closest(".field-overlay") || active.closest(".style-bar") || bar?.contains(active))
      ) {
        return;
      }
      if (active instanceof Node && field === active) {
        return;
      }
      setFocused(null);
      focusRef.current = null;
    });
  }

  function forget(url: string) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }

  function removePlaced(key: string, id: string) {
    const gone = (imagesByKey[key] ?? []).find((item) => item.id === id);
    if (gone?.url) {
      forget(gone.url);
    }
    setImagesByKey((current) => ({
      ...current,
      [key]: removeImage(current[key] ?? [], id),
    }));
  }

  function toggleCheck(widget: Widget) {
    const siblingName = checkSibling(widget.name);
    const sibling = widgets.find(
      (item) =>
        item.sheetId === widget.sheetId &&
        item.pageIndex === widget.pageIndex &&
        item.name === siblingName,
    );
    setChecksByKey((current) => {
      const on = !current[widget.key];
      const next = { ...current, [widget.key]: on };
      if (on && sibling) {
        next[sibling.key] = false;
      }
      return next;
    });
  }

  function figureNumbers(widget: Widget): number[] {
    const imgWidgets = widgets.filter((item) => {
      if (item.sheetId !== widget.sheetId || item.pageIndex !== widget.pageIndex) {
        return false;
      }
      const binding = bindingFor(item.name);
      return binding?.kind === "images" && binding.layout === "grid";
    });
    const table = figureIndexes(imgWidgets.map((item) => (imagesByKey[item.key] ?? []).length));
    const position = imgWidgets.findIndex((item) => item.key === widget.key);
    return table[position] ?? [];
  }

  async function acceptDrop(key: string, max: number, event: DragEvent<HTMLDivElement>) {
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
      setImagesByKey((current) => {
        const placed = placeImage(current[key] ?? [], { id, alt: drag.alt, url: null }, max);
        if (!placed) {
          return current;
        }
        accepted = true;
        return { ...current, [key]: placed };
      });
    });
    if (!accepted) {
      return;
    }
    try {
      if (drag.kind === "frame" && drag.previewUrl) {
        await showPreview(key, id, drag.previewUrl);
      }
      const blob = await captureDrag(drag);
      if (!mounted.current) {
        return;
      }
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      setImagesByKey((current) => {
        const items = current[key] ?? [];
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
          [key]: items.map((item) => (item.id === id ? { ...item, url } : item)),
        };
      });
    } catch (caught: unknown) {
      if (!mounted.current) {
        return;
      }
      setImagesByKey((current) => ({
        ...current,
        [key]: removeImage(current[key] ?? [], id),
      }));
      setDropError(shownError(caught, "Could not capture this image."));
    }
  }

  async function showPreview(key: string, id: string, previewUrl: string) {
    const response = await fetch(previewUrl);
    if (!response.ok || !mounted.current) {
      return;
    }
    const preview = await response.blob();
    const shown = URL.createObjectURL(preview);
    urls.current.add(shown);
    setImagesByKey((current) => {
      const items = current[key] ?? [];
      if (!items.some((item) => item.id === id)) {
        queueMicrotask(() => forget(shown));
        return current;
      }
      return {
        ...current,
        [key]: items.map((item) => (item.id === id ? { ...item, url: shown } : item)),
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
    if (drag.kind === "file") {
      const response = await fetch(drag.url);
      if (!response.ok) {
        throw new Error("Could not read this image.");
      }
      return response.blob();
    }
    const source = captured.sources[drag.sourceIndex];
    if (!source) {
      throw new Error("Could not capture this image.");
    }
    return renderFullCrop(source.data, drag.page, drag.box);
  }

  async function addPage() {
    if (addingRef.current || deletingRef.current) {
      return;
    }
    addingRef.current = true;
    setAdding(true);
    setAddError(null);
    try {
      const response = await fetch(EXTRA_URL);
      if (!response.ok) {
        throw new Error("Could not add a page.");
      }
      const data = new Uint8Array(await response.arrayBuffer());
      const doc = await loadPdfDocument(data);
      const count = doc.numPages;
      await doc.cleanup();
      if (!mounted.current) {
        return;
      }
      const nextCount = countPages(sheets) + count;
      jumpTo.current = countPages(sheets) + 1;
      jumpCount.current = nextCount;
      setSheets((current) => [
        ...current,
        { id: crypto.randomUUID(), bytes: data, pageCount: count },
      ]);
    } catch (caught: unknown) {
      if (!mounted.current) {
        return;
      }
      setAddError(shownError(caught, "Could not add a page."));
    } finally {
      addingRef.current = false;
      if (mounted.current) {
        setAdding(false);
      }
    }
  }

  async function deletePage() {
    if (deletingRef.current || addingRef.current || !ready) {
      return;
    }
    const list = sheets;
    const located = locatePage(list, page - 1);
    if (!located || page <= FORM_PAGE_COUNT || countPages(list) <= FORM_PAGE_COUNT) {
      return;
    }
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    const { sheet, pageIndex } = located;
    try {
      let pages: Sheet[];
      if (sheet.pageCount < 2) {
        pages = list.filter((item) => item.id !== sheet.id);
      } else {
        const trimmed = await removePdfPage(sheet.bytes, pageIndex);
        if (!mounted.current) {
          return;
        }
        pages = list.map((item) =>
          item.id === sheet.id
            ? { ...item, bytes: trimmed.bytes, pageCount: trimmed.pageCount }
            : item,
        );
      }
      if (!mounted.current) {
        return;
      }
      const nextCount = countPages(pages);
      const target = Math.min(page, nextCount);
      jumpTo.current = target;
      jumpCount.current = nextCount;
      for (const items of valuesOnPage(imagesRef.current, sheet.id, pageIndex)) {
        for (const item of items) {
          if (item.url) {
            forget(item.url);
          }
        }
      }
      styleSnapshot.current = dropPageKeys(styleSnapshot.current, sheet.id, pageIndex);
      focusRef.current?.blur();
      focusRef.current = null;
      setFocused(null);
      setSizeDraft(null);
      setTextByKey((current) => dropPageKeys(current, sheet.id, pageIndex));
      setChecksByKey((current) => dropPageKeys(current, sheet.id, pageIndex));
      setImagesByKey((current) => dropPageKeys(current, sheet.id, pageIndex));
      setPage(target);
      setSheets(pages);
    } catch (caught: unknown) {
      if (!mounted.current) {
        return;
      }
      setDeleteError(shownError(caught, "Could not delete this page."));
    } finally {
      deletingRef.current = false;
      if (mounted.current) {
        setDeleting(false);
      }
    }
  }

  async function downloadPdf() {
    if (exportingRef.current || !ready) {
      return;
    }
    if (Object.values(imagesByKey).some((items) => items.some((item) => !item.url))) {
      setExportError("Wait for images to finish capturing.");
      return;
    }
    exportingRef.current = true;
    setExporting(true);
    setExportError(null);
    try {
      const fields: ReportField[] = [];
      for (const widget of widgets) {
        const binding = bindingFor(widget.name);
        const page = pageSizes[widget.flatIndex];
        if (!binding || !page) {
          continue;
        }
        if (binding.kind === "check") {
          if (checksByKey[widget.key] === true) {
            fields.push({
              kind: "check",
              pageIndex: widget.flatIndex,
              box: widget.box,
              color: binding.color,
              on: true,
            });
          }
          continue;
        }
        if (binding.kind === "text" || binding.kind === "date") {
          const entry = entryFor(widget);
          fields.push({
            kind: "text",
            pageIndex: widget.flatIndex,
            box: widget.box,
            value: entry.value,
            style: entry.style,
            line: binding.kind === "date" ? "single" : binding.line,
            cssHeight: page.cssHeight,
          });
          continue;
        }
        const items = imagesByKey[widget.key] ?? [];
        const numbers = binding.layout === "grid" ? figureNumbers(widget) : [];
        const images: ReportImage[] = [];
        for (let index = 0; index < items.length; index += 1) {
          const item = items[index];
          if (!item.url) {
            continue;
          }
          images.push({
            bytes: await readBlob(item.url),
            caption: binding.layout === "grid" && numbers[index] ? `Fig. ${numbers[index]}` : null,
          });
        }
        fields.push({
          kind: "images",
          pageIndex: widget.flatIndex,
          box: widget.box,
          layout: binding.layout,
          images,
          cssHeight: page.cssHeight,
        });
      }
      savePdf(
        await composeReport(
          sheets.map((sheet) => ({ bytes: sheet.bytes })),
          fields,
        ),
        DOWNLOAD_NAME,
      );
    } catch (caught: unknown) {
      if (mounted.current) {
        setExportError(shownError(caught, "Could not download this PDF."));
      }
    } finally {
      exportingRef.current = false;
      if (mounted.current) {
        setExporting(false);
      }
    }
  }

  function pageTop(index: number): number {
    let y = 0;
    for (let i = 0; i < index; i += 1) {
      y += (pageSizes[i]?.cssHeight ?? 0) + PAGE_GAP;
    }
    return y;
  }

  function pageInView(): number {
    const api = transformRef.current;
    const host = viewRef.current;
    if (!api || !host || pageSizes.length < 1) {
      return 1;
    }
    const { positionY, scale } = api.state;
    const mid = (-positionY + host.clientHeight / 2) / Math.max(scale, 0.01);
    let y = 0;
    for (let index = 0; index < pageSizes.length; index += 1) {
      const height = pageSizes[index]?.cssHeight ?? 0;
      if (mid < y + height) {
        return index + 1;
      }
      y += height + PAGE_GAP;
    }
    return pageSizes.length;
  }

  function showPage(next: number) {
    const count = countPages(sheets);
    if (next < 1 || next > count) {
      return;
    }
    focusRef.current?.blur();
    focusRef.current = null;
    setFocused(null);
    const api = transformRef.current;
    if (api) {
      const { scale, positionX } = api.state;
      api.setTransform(positionX, -pageTop(next - 1) * scale, scale, 200, "easeOutCubic");
    }
  }

  const pageCount = countPages(sheets);
  const canDeletePage = page > FORM_PAGE_COUNT && pageCount > FORM_PAGE_COUNT;
  const deleteLabel = deleting
    ? "Deleting page"
    : canDeletePage
      ? `Delete page ${page}`
      : "Pages 1–3 stay";

  return (
    <div ref={frameRef} className="absolute inset-0">
      <div ref={viewRef} className="absolute inset-0 right-[4.75rem] overflow-hidden">
      <TransformWrapper
        ref={transformRef}
        minScale={SNIP_MIN_SCALE}
        maxScale={SNIP_MAX_SCALE}
        initialScale={1}
        limitToBounds={true}
        centerOnInit={false}
        centerZoomedOut={false}
        autoAlignment={{ disabled: true }}
        doubleClick={{ disabled: true }}
        panning={{ velocityDisabled: true, excluded: ["field-overlay"] }}
        wheel={tool === "zoom" ? { disabled: false } : { disabled: true }}
        pinch={{ disabled: false }}
        onTransform={() => {
          if (focused) {
            setLayoutTick((value) => value + 1);
          }
          const next = pageInView();
          setPage((current) => (current === next ? current : next));
        }}
      >
        <TransformComponent
          wrapperClass="absolute inset-0 h-full w-full overflow-hidden"
          wrapperStyle={{ width: "100%", height: "100%" }}
          contentStyle={{ width: "fit-content", height: "fit-content" }}
        >
          <div
            className="flex flex-col"
            style={{ gap: PAGE_GAP }}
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
            {sheets.flatMap((sheet) =>
              Array.from({ length: sheet.pageCount }, (_, pageIndex) => {
                const flatIndex = flatIndexOf(sheets, sheet.id, pageIndex);
                return (
                  <div key={`${sheet.id}:${pageIndex}`} className="relative bg-white">
                    <canvas
                      ref={(node) => {
                        canvasRefs.current[flatIndex] = node;
                      }}
                      className="block"
                    />
                    {widgets
                      .filter((widget) => widget.sheetId === sheet.id && widget.pageIndex === pageIndex)
                      .map((widget) => {
                        const binding = bindingFor(widget.name);
                        if (!binding) {
                          return null;
                        }
                        const page = pageSizes[widget.flatIndex];
                        if (binding.kind === "check") {
                          const on = checksByKey[widget.key] === true;
                          return (
                            <button
                              key={widget.key}
                              type="button"
                              aria-label={fieldLabel(widget.name)}
                              aria-pressed={on}
                              onClick={() => toggleCheck(widget)}
                              style={{
                                ...boxStyle(widget.box),
                                background: on ? CHECK_COLORS[binding.color] : "transparent",
                              }}
                              className="field-overlay absolute border-0 p-0"
                            />
                          );
                        }
                        if (binding.kind === "text" || binding.kind === "date") {
                          const entry = entryFor(widget);
                          const line = binding.kind === "date" ? "single" : binding.line;
                          return (
                            <div
                              key={widget.key}
                              style={fieldStyle(widget.box, page)}
                              className="field-overlay absolute overflow-hidden"
                            >
                              <FieldEditor
                                value={entry.value}
                                style={entry.style}
                                line={line}
                                label={fieldLabel(widget.name)}
                                focused={focused?.key === widget.key}
                                markSlot={markSlot}
                                onChange={(next) => {
                                  commitText(widget.key, entry.style, (current) => ({
                                    ...current,
                                    value: next,
                                  }));
                                }}
                                onRejectStyle={() => rejectStyle(widget.key)}
                                onFocus={(node) => {
                                  focusedAt.current = performance.now();
                                  focusRef.current = node;
                                  setTextByKey((current) =>
                                    current[widget.key]
                                      ? current
                                      : {
                                          ...current,
                                          [widget.key]: {
                                            value:
                                              binding.kind === "date"
                                                ? formatFieldDate(new Date())
                                                : "",
                                            style: initialStyle(widget),
                                          },
                                        },
                                  );
                                  setFocused({ key: widget.key, line });
                                }}
                                onBlur={keepFocus}
                              />
                            </div>
                          );
                        }
                        const items = imagesByKey[widget.key] ?? [];
                        const cells = page
                          ? imageCells(
                              items.length,
                              {
                                width: (widget.box.width / 100) * page.width,
                                height: (widget.box.height / 100) * page.height,
                              },
                              binding.layout,
                            )
                          : [];
                        const numbers = binding.layout === "grid" ? figureNumbers(widget) : [];
                        const hot = dragOver === widget.key;
                        return (
                          <div
                            key={widget.key}
                            role="group"
                            aria-label={fieldLabel(widget.name)}
                            style={fieldStyle(widget.box, page)}
                            onDragOver={(event) => {
                              if (!hasImageDrag(event.dataTransfer)) {
                                return;
                              }
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "copy";
                              setDragOver(widget.key);
                            }}
                            onDragLeave={(event) => {
                              if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
                                return;
                              }
                              setDragOver((current) => (current === widget.key ? null : current));
                            }}
                            onDrop={(event) => {
                              if (!hasImageDrag(event.dataTransfer)) {
                                return;
                              }
                              void acceptDrop(widget.key, binding.max, event);
                            }}
                            className="field-overlay absolute"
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
                              const caption =
                                binding.layout === "grid" && numbers[itemIndex]
                                  ? `Fig. ${numbers[itemIndex]}`
                                  : null;
                              return (
                                <PlacedImage
                                  key={item.id}
                                  item={item}
                                  cell={cell}
                                  caption={caption}
                                  stretch={items.length >= 4}
                                  onRemove={() => removePlaced(widget.key, item.id)}
                                />
                              );
                            })}
                          </div>
                        );
                      })}
                  </div>
                );
              }),
            )}
          </div>
        </TransformComponent>
      </TransformWrapper>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
        <div
          role="group"
          aria-label="View tools"
          className="view-tools pointer-events-auto flex gap-1 rounded-md border border-line bg-surface/90 p-1 shadow-[0_1px_2px_rgb(28_25_23/0.06)] backdrop-blur-md [@media(prefers-reduced-transparency:reduce)]:bg-surface [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none"
        >
          {(
            [
              ["arrow", "Arrow"],
              ["zoom", "Zoom"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              aria-label={label}
              title={label}
              className={tool === id ? toolOn : toolIdle}
              onClick={() => setTool(id)}
            >
              {id === "arrow" ? <ArrowIcon /> : <ZoomIcon />}
            </button>
          ))}
          <button
            type="button"
            aria-label={adding ? "Adding page" : "Add page"}
            title={adding ? "Adding page" : "Add page"}
            onClick={() => void addPage()}
            disabled={adding || deleting || !ready}
            className={toolIdle}
          >
            <AddPageIcon />
          </button>
          <button
            type="button"
            aria-label={deleteLabel}
            title={deleteLabel}
            onClick={() => void deletePage()}
            disabled={deleting || adding || !ready || !canDeletePage}
            className={toolIdle}
          >
            <DeletePageIcon />
          </button>
          <button
            type="button"
            aria-label={exporting ? "Downloading" : "Download"}
            title={exporting ? "Downloading" : "Download"}
            onClick={() => void downloadPdf()}
            disabled={!ready || exporting}
            className={toolIdle}
          >
            <DownloadIcon />
          </button>
        </div>
      </div>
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
                commitText(focused.key, focusedEntry.style, (current) => ({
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
              min={TEXT_SIZE_MIN}
              max={TEXT_SIZE_MAX}
              value={sizeDraft ?? String(Math.round(focusedEntry.style.fontSize))}
              onChange={(event) => {
                const raw = event.target.value;
                setSizeDraft(raw);
                const fontSize = fontSizeFromInput(raw);
                if (fontSize === null) {
                  return;
                }
                commitText(focused.key, focusedEntry.style, (current) => ({
                  ...current,
                  style: { ...current.style, fontSize },
                }));
              }}
              onBlur={() => {
                if (sizeDraft !== null) {
                  const fontSize = clampFontSize(Math.round(Number(sizeDraft)));
                  commitText(focused.key, focusedEntry.style, (current) => ({
                    ...current,
                    style: { ...current.style, fontSize },
                  }));
                }
                setSizeDraft(null);
              }}
              className={`${controlClass} w-16`}
            />
          </label>
          <span ref={setMarkSlot} className="contents" />
          <label>
            <span className="sr-only">Color</span>
            <input
              type="color"
              value={focusedEntry.style.color}
              onChange={(event) => {
                const color = event.target.value;
                commitText(focused.key, focusedEntry.style, (current) => ({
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
                commitText(focused.key, focusedEntry.style, (current) => ({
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
      {addError ? (
        <p role="alert" className="absolute right-2 bottom-16 left-2 z-20 text-sm text-red-700">
          {addError}
        </p>
      ) : null}
      {deleteError ? (
        <p role="alert" className="absolute right-2 bottom-16 left-2 z-20 text-sm text-red-700">
          {deleteError}
        </p>
      ) : null}
      {exportError ? (
        <p role="alert" className="absolute top-2 right-2 left-2 z-20 text-sm text-red-700">
          {exportError}
        </p>
      ) : null}
      {dropError ? (
        <p role="alert" className="absolute right-2 bottom-16 left-2 z-20 text-sm text-red-700">
          {dropError}
        </p>
      ) : null}
      </div>
      <nav
        aria-label="Pages"
        className="absolute inset-y-0 right-0 flex w-[4.75rem] flex-col gap-2 overflow-y-auto overscroll-contain border-l border-line bg-canvas p-1"
      >
        {pageCount === 0 ? (
          <p className="text-xs text-muted">Loading pages.</p>
        ) : (
          Array.from({ length: pageCount }, (_, index) => {
            const number = index + 1;
            const current = number === page;
            const url = thumbs[index] ?? null;
            return (
              <button
                key={number}
                ref={current ? activeThumbRef : undefined}
                type="button"
                aria-current={current ? "page" : undefined}
                aria-label={`Page ${number}`}
                onClick={() => showPage(number)}
                className={`flex shrink-0 flex-col items-center gap-1 rounded-md border p-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  current
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-surface text-muted"
                }`}
              >
                <span className="block aspect-[3/4] w-full overflow-hidden rounded-sm bg-canvas">
                  {url ? (
                    // Thumbnails are data URLs from the local PDF.
                    // eslint-disable-next-line @next/next/no-img-element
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
  );
}

function countPages(sheets: readonly Sheet[]): number {
  return sheets.reduce((total, sheet) => total + sheet.pageCount, 0);
}

function locatePage(
  sheets: readonly Sheet[],
  flat: number,
): { sheet: Sheet; pageIndex: number } | null {
  let index = 0;
  for (const sheet of sheets) {
    if (flat < index + sheet.pageCount) {
      return { sheet, pageIndex: flat - index };
    }
    index += sheet.pageCount;
  }
  return null;
}

function ToolSvg({ children }: { children: ReactNode }) {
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
      {children}
    </svg>
  );
}

function ArrowIcon() {
  return (
    <ToolSvg>
      <path d="M4 4l7 16 2-7 7-2z" />
    </ToolSvg>
  );
}

function ZoomIcon() {
  return (
    <ToolSvg>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </ToolSvg>
  );
}

function AddPageIcon() {
  return (
    <ToolSvg>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M12 18v-6" />
      <path d="M9 15h6" />
    </ToolSvg>
  );
}

function DeletePageIcon() {
  return (
    <ToolSvg>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 15h6" />
    </ToolSvg>
  );
}

function DownloadIcon() {
  return (
    <ToolSvg>
      <path d="M12 3v12" />
      <path d="M7 11l5 5 5-5" />
      <path d="M5 21h14" />
    </ToolSvg>
  );
}

function PlacedImage({
  item,
  cell,
  caption,
  stretch,
  onRemove,
}: {
  item: Placed;
  cell: ImageCell;
  caption: string | null;
  stretch: boolean;
  onRemove: () => void;
}) {
  return (
    <div
      className={`absolute overflow-hidden ${caption ? "flex min-h-0 flex-col" : ""}`}
      style={{
        left: `${cell.x * 100}%`,
        top: `${cell.y * 100}%`,
        width: `${cell.width * 100}%`,
        height: `${cell.height * 100}%`,
      }}
    >
      <div className={caption ? "relative min-h-0 flex-1" : "relative h-full w-full"}>
        {item.url ? (
          // Blob URLs cannot go through the image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.url}
            alt={item.alt}
            className={
              stretch
                ? "absolute top-0 left-[12.5%] h-full w-3/4 origin-center scale-x-[1.4] object-contain"
                : "h-full w-full object-contain"
            }
          />
        ) : (
          <p className="flex h-full items-center justify-center text-xs text-stone-500">
            Capturing…
          </p>
        )}
        <button
          type="button"
          aria-label={`Remove ${item.alt}`}
          onClick={onRemove}
          className="absolute top-0.5 right-0.5 rounded bg-white/90 px-1 text-xs text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
        >
          Remove
        </button>
      </div>
      {caption ? (
        <div className="shrink-0 text-center text-[11px] leading-4 text-stone-900">{caption}</div>
      ) : null}
    </div>
  );
}

function fieldStyle(box: PagePercent, page: PageSize | undefined) {
  if (!page) {
    return boxStyle(box);
  }
  return boxStyle(fieldCoverBox(box, page));
}

function boxStyle(box: PagePercent) {
  return {
    left: `${box.left}%`,
    top: `${box.top}%`,
    width: `${box.width}%`,
    height: `${box.height}%`,
  };
}

function flatIndexOf(sheets: readonly Sheet[], sheetId: string, pageIndex: number): number {
  let index = 0;
  for (const sheet of sheets) {
    if (sheet.id === sheetId) {
      return index + pageIndex;
    }
    index += sheet.pageCount;
  }
  return index + pageIndex;
}

function sameStyle(left: TextStyle, right: TextStyle): boolean {
  return (
    left.fontFamily === right.fontFamily &&
    left.fontSize === right.fontSize &&
    left.color === right.color &&
    left.align === right.align
  );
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

async function readBlob(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not download this PDF.");
  }
  return new Uint8Array(await response.arrayBuffer());
}

function savePdf(bytes: Uint8Array, filename: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function isCancel(caught: unknown): boolean {
  return (
    (caught instanceof Error && /cancel|abort/i.test(caught.name)) ||
    (caught instanceof DOMException && caught.name === "AbortError")
  );
}
