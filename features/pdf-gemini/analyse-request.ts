import type { CapturedExtraction } from "./render-extraction";
import { bytesToBase64 } from "./bytes-to-base64";
import { detailCaption } from "./detail-links";
import { drawingAnalysisLabel } from "./analysis-pieces";
import { geminiFileName } from "./gemini-file-name";
import { withSourceName } from "./source-label";

export type AnalyseImage = {
  label: string;
  data: string;
};

export type AnalyseRequest = {
  name: string;
  blurry: boolean;
  component: string | null;
  floorplans: AnalyseImage[];
  drawings: AnalyseImage[];
  details: AnalyseImage[];
};

export function buildAnalyseForm(
  file: { name: string; isBlurry: boolean },
  captured: CapturedExtraction,
  componentId?: string,
): FormData {
  const form = new FormData();
  form.set("name", file.name);
  form.set("blurry", file.isBlurry ? "true" : "false");
  const component = componentId?.trim();
  if (component) {
    form.set("component", component);
  }
  const sourceCount = captured.sources.length;
  for (const image of captured.floorplans) {
    form.append("floorplan", pngFile(image.blob));
    form.append(
      "floorplanLabel",
      withSourceName(
        `Page ${image.page}`,
        captured.sources[image.sourceIndex]?.name,
        sourceCount,
      ),
    );
  }
  for (const image of captured.drawings) {
    form.append("drawing", pngFile(image.blob));
    form.append("drawingLabel", drawingAnalysisLabel(image.name));
  }
  for (const image of captured.details) {
    form.append("detail", pngFile(image.blob));
    form.append("detailLabel", detailCaption(image.components, image.page));
  }
  return form;
}

export async function readAnalyseForm(
  form: FormData,
): Promise<
  { ok: true; request: AnalyseRequest } | { ok: false; status: number; error: string }
> {
  const name = geminiFileName(form.get("name"));
  if (!name) {
    return { ok: false, status: 400, error: "Choose an uploaded video." };
  }
  const blurry = form.get("blurry");
  if (blurry !== "true" && blurry !== "false") {
    return { ok: false, status: 400, error: "Video blur must be true or false." };
  }
  const floorplans = await readImages(form, "floorplan", "floorplanLabel");
  if (!floorplans.ok) {
    return { ok: false, status: 400, error: floorplans.error };
  }
  const drawings = await readImages(form, "drawing", "drawingLabel");
  if (!drawings.ok) {
    return { ok: false, status: 400, error: drawings.error };
  }
  const details = await readImages(form, "detail", "detailLabel");
  if (!details.ok) {
    return { ok: false, status: 400, error: details.error };
  }
  const component = readComponent(form.get("component"));
  if (!component.ok) {
    return { ok: false, status: 400, error: component.error };
  }
  return {
    ok: true,
    request: {
      name,
      blurry: blurry === "true",
      component: component.value,
      floorplans: floorplans.images,
      drawings: drawings.images,
      details: details.images,
    },
  };
}

function readComponent(
  value: FormDataEntryValue | null,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string" || value.trim() === "") {
    return { ok: false, error: "Name the component to analyse." };
  }
  return { ok: true, value: value.trim() };
}

function pngFile(blob: Blob): File {
  return new File([blob], "image.png", { type: "image/png" });
}

async function readImages(form: FormData, fileField: string, labelField: string) {
  const files = form.getAll(fileField);
  const labels = form.getAll(labelField);
  if (files.length !== labels.length) {
    return { ok: false as const, error: "Image labels do not match the images." };
  }
  const images: AnalyseImage[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const entry = files[index];
    const label = labels[index];
    if (!(entry instanceof File) || typeof label !== "string" || label.trim() === "") {
      return { ok: false as const, error: "Each image needs a label." };
    }
    if (entry.size === 0 || entry.type !== "image/png") {
      return { ok: false as const, error: "Images must be PNG files." };
    }
    images.push({
      label: label.trim(),
      data: bytesToBase64(new Uint8Array(await entry.arrayBuffer())),
    });
  }
  return { ok: true as const, images };
}
