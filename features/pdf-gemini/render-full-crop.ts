import type { Box } from "./parse-extraction";
import { cropBox } from "./crop-box";
import { loadPdfDocument } from "./render-extraction";
import { fullCropScale } from "./template-fields";

export async function renderFullCrop(
  data: Uint8Array,
  pageNumber: number,
  box: Box,
): Promise<Blob> {
  const doc = await loadPdfDocument(data);
  try {
    if (pageNumber < 1 || pageNumber > doc.numPages) {
      throw new Error("Could not capture this image.");
    }
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const probe = cropBox(box, { width: base.width, height: base.height });
    if (probe.status === "skip") {
      throw new Error("Could not capture this image.");
    }
    const scale = fullCropScale({ width: probe.rect.width, height: probe.rect.height });
    const viewport = page.getViewport({ scale });
    const outcome = cropBox(box, { width: viewport.width, height: viewport.height });
    if (outcome.status === "skip") {
      throw new Error("Could not capture this image.");
    }
    const { rect } = outcome;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(rect.width));
    canvas.height = Math.max(1, Math.round(rect.height));
    await page.render({ canvas, viewport, transform: rect.transform }).promise;
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) {
      throw new Error("Could not capture this image.");
    }
    return blob;
  } finally {
    await doc.cleanup();
  }
}
