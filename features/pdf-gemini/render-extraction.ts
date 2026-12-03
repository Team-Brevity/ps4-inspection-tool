import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from "pdfjs-dist";
import { cropBox, pageStatus } from "./crop-box";
import type { Box, Extraction } from "./parse-extraction";
import { CROP_SCALE, FLOORPLAN_SCALE } from "./render-scale";
import type { PageRef } from "./source-page-refs";

const FULL_PAGE: Box = [0, 0, 1000, 1000];

export type PdfSource = {
  name: string;
  data: Uint8Array;
};

export type CapturedImage = {
  sourceIndex: number;
  page: number;
  box: Box;
  name?: string;
  components?: string[];
  blob: Blob;
};

export type CapturedExtraction = {
  sources: PdfSource[];
  floorplans: CapturedImage[];
  drawings: CapturedImage[];
  details: CapturedImage[];
  notes: string[];
};

export async function loadPdfDocument(data: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs.getDocument({ data: data.slice() }).promise;
}

export async function renderExtraction(
  pdfBytes: Uint8Array,
  extraction: Extraction,
  pageRefs: readonly PageRef[],
): Promise<Omit<CapturedExtraction, "sources">> {
  const doc = await loadPdfDocument(pdfBytes);
  const notes: string[] = [];
  const floorplans: CapturedImage[] = [];
  const drawings: CapturedImage[] = [];
  const details: CapturedImage[] = [];

  try {
    for (const pageNumber of extraction.floorplan) {
      const ref = keptRef(pageNumber, doc.numPages, pageRefs);
      if (!ref) {
        notes.push(`Skipped floorplan page ${pageNumber}.`);
        continue;
      }
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: FLOORPLAN_SCALE });
      floorplans.push({
        sourceIndex: ref.sourceIndex,
        page: ref.page,
        box: FULL_PAGE,
        blob: await paint(page, viewport, viewport.width, viewport.height),
      });
    }

    for (const group of extraction.component_drawings) {
      const ref = keptRef(group.page, doc.numPages, pageRefs);
      if (!ref) {
        notes.push(`Skipped component drawings on page ${group.page}.`);
        continue;
      }
      const page = await doc.getPage(group.page);
      const viewport = page.getViewport({ scale: CROP_SCALE });
      for (const component of group.components) {
        const blob = await paintCrop(
          page,
          viewport,
          component.bounding_box,
          notes,
        );
        if (blob) {
          drawings.push({
            sourceIndex: ref.sourceIndex,
            page: ref.page,
            box: component.bounding_box,
            name: component.name,
            blob,
          });
        }
      }
    }

    for (const group of extraction.component_details) {
      const ref = keptRef(group.page, doc.numPages, pageRefs);
      if (!ref) {
        notes.push(`Skipped component details on page ${group.page}.`);
        continue;
      }
      const page = await doc.getPage(group.page);
      const viewport = page.getViewport({ scale: CROP_SCALE });
      for (const detail of group.details) {
        const blob = await paintCrop(page, viewport, detail.bounding_box, notes);
        if (blob) {
          details.push({
            sourceIndex: ref.sourceIndex,
            page: ref.page,
            box: detail.bounding_box,
            components: detail.components,
            blob,
          });
        }
      }
    }
  } finally {
    await doc.cleanup();
  }

  return { floorplans, drawings, details, notes };
}

export async function captureCrop(
  pdfBytes: Uint8Array,
  pageNumber: number,
  box: Box,
  scale: number,
): Promise<Blob> {
  const doc = await loadPdfDocument(pdfBytes);
  try {
    if (pageStatus(pageNumber, doc.numPages) === "skip") {
      throw new Error("Could not capture this page.");
    }
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const notes: string[] = [];
    const blob = await paintCrop(page, viewport, box, notes);
    if (!blob) {
      throw new Error(notes[0] ?? "Could not capture this page.");
    }
    return blob;
  } finally {
    await doc.cleanup();
  }
}

function keptRef(
  pageNumber: number,
  numPages: number,
  pageRefs: readonly PageRef[],
): PageRef | undefined {
  if (pageStatus(pageNumber, numPages) === "skip") {
    return undefined;
  }
  return pageRefs[pageNumber - 1];
}

async function paintCrop(
  page: PDFPageProxy,
  viewport: PageViewport,
  box: Box,
  notes: string[],
) {
  const outcome = cropBox(box, viewport);
  if (outcome.status === "skip") {
    notes.push(outcome.note);
    return null;
  }
  const { rect } = outcome;
  if (Math.round(rect.width) < 1 || Math.round(rect.height) < 1) {
    notes.push("Skipped a bounding box with no area.");
    return null;
  }
  return paint(page, viewport, rect.width, rect.height, rect.transform);
}

async function paint(
  page: PDFPageProxy,
  viewport: PageViewport,
  width: number,
  height: number,
  transform?: number[],
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  await page.render({ canvas, viewport, transform }).promise;
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) {
    throw new Error("Could not capture this page.");
  }
  return blob;
}
