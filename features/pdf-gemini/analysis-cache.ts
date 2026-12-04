import type { CapturedExtraction, CapturedImage } from "./render-extraction";

export type AnalysisInput = {
  captured: CapturedExtraction;
  videoName: string;
  isBlurry: boolean;
};

export type SavedAnalysis = AnalysisInput & {
  text: string;
};

export function sameAnalysisInput(saved: AnalysisInput, next: AnalysisInput): boolean {
  return (
    saved.videoName === next.videoName &&
    saved.isBlurry === next.isBlurry &&
    sameNames(saved.captured.sources, next.captured.sources) &&
    sameImages(saved.captured.floorplans, next.captured.floorplans) &&
    sameImages(saved.captured.drawings, next.captured.drawings) &&
    sameImages(saved.captured.details, next.captured.details)
  );
}

export function reusedAnalysisText(
  saved: SavedAnalysis | null,
  next: AnalysisInput | null,
): string | null {
  if (!saved || !next || !sameAnalysisInput(saved, next)) {
    return null;
  }
  return saved.text;
}

function sameNames(
  saved: CapturedExtraction["sources"],
  next: CapturedExtraction["sources"],
): boolean {
  if (saved.length !== next.length) {
    return false;
  }
  return saved.every((source, index) => source.name === next[index]?.name);
}

function sameImages(saved: CapturedImage[], next: CapturedImage[]): boolean {
  if (saved.length !== next.length) {
    return false;
  }
  return saved.every((image, index) => {
    const other = next[index];
    return other !== undefined && sameImage(image, other);
  });
}

function sameImage(saved: CapturedImage, next: CapturedImage): boolean {
  return (
    saved.blob === next.blob &&
    saved.page === next.page &&
    saved.sourceIndex === next.sourceIndex &&
    saved.name === next.name &&
    sameBox(saved.box, next.box) &&
    sameComponents(saved.components, next.components)
  );
}

function sameBox(saved: CapturedImage["box"], next: CapturedImage["box"]): boolean {
  return (
    saved[0] === next[0] &&
    saved[1] === next[1] &&
    saved[2] === next[2] &&
    saved[3] === next[3]
  );
}

function sameComponents(saved: string[] | undefined, next: string[] | undefined): boolean {
  const left = saved ?? [];
  const right = next ?? [];
  if (left.length !== right.length) {
    return false;
  }
  return left.every((component, index) => component === right[index]);
}
