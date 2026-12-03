import type { PDFPageProxy, PageViewport } from "pdfjs-dist";
import { cropBox, pageStatus } from "./crop-box";
import type { Box, Extraction } from "./parse-extraction";

const SCALE = 3;

export type CapturedImage = {
  page: number;
  name?: string;
  blob: Blob;
};

export type CapturedExtraction = {
  floorplans: CapturedImage[];
  drawings: CapturedImage[];
  details: CapturedImage[];
  notes: string[];
};

export async function renderExtraction(
  pdfBytes: Uint8Array,
  extraction: Extraction,
): Promise<CapturedExtraction> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise;
  const notes: string[] = [];
  const floorplans: CapturedImage[] = [];
  const drawings: CapturedImage[] = [];
  const details: CapturedImage[] = [];

  try {
    for (const pageNumber of extraction.floorplan) {
      if (pageStatus(pageNumber, doc.numPages) === "skip") {
        notes.push(`Skipped floorplan page ${pageNumber}.`);
        continue;
      }
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: SCALE });
      floorplans.push({
        page: pageNumber,
        blob: await paint(page, viewport, viewport.width, viewport.height),
      });
    }

    for (const group of extraction.component_drawings) {
      if (pageStatus(group.page, doc.numPages) === "skip") {
        notes.push(`Skipped component drawings on page ${group.page}.`);
        continue;
      }
      const page = await doc.getPage(group.page);
      const viewport = page.getViewport({ scale: SCALE });
      for (const component of group.components) {
        const blob = await paintCrop(
          page,
          viewport,
          component.bounding_box,
          notes,
        );
        if (blob) {
          drawings.push({
            page: group.page,
            name: component.name,
            blob,
          });
        }
      }
    }

    for (const group of extraction.component_details) {
      if (pageStatus(group.page, doc.numPages) === "skip") {
        notes.push(`Skipped component details on page ${group.page}.`);
        continue;
      }
      const page = await doc.getPage(group.page);
      const viewport = page.getViewport({ scale: SCALE });
      for (const detail of group.details) {
        const blob = await paintCrop(page, viewport, detail.bounding_box, notes);
        if (blob) {
          details.push({ page: group.page, blob });
        }
      }
    }
  } finally {
    await doc.cleanup();
  }

  return { floorplans, drawings, details, notes };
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
