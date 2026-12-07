import { USER_PROMPT } from "./send-pdf";

export type AnalysisImage = {
  label: string;
  data: string;
};

export type AnalysisPiece =
  | { kind: "text"; text: string }
  | { kind: "video"; uri: string; mimeType: string }
  | { kind: "image"; data: string };

export function analysisPieces(input: {
  video: { uri: string; mimeType: string };
  floorplans: readonly AnalysisImage[];
  drawings: readonly AnalysisImage[];
  details: readonly AnalysisImage[];
  component?: string | null;
}): AnalysisPiece[] {
  const component = input.component?.trim();
  return [
    { kind: "text", text: "Site walkthrough video:" },
    { kind: "video", uri: input.video.uri, mimeType: input.video.mimeType },
    ...labeled(input.floorplans, (label) => `Full room layout (images) — ${label}:`),
    ...labeled(input.drawings, (label) => `Cropped view — ${label}:`),
    ...labeled(input.details, (label) => `Cropped view — ${label}:`),
    { kind: "text", text: USER_PROMPT },
    ...(component
      ? [{ kind: "text" as const, text: componentOnlyLine(component) }]
      : []),
  ];
}

export function componentOnlyLine(componentId: string): string {
  return `Analyse only ${componentId}. Return a JSON object whose only key is ${JSON.stringify(componentId)}.`;
}

export function drawingAnalysisLabel(name: string | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : "Component";
}

function labeled(
  images: readonly AnalysisImage[],
  caption: (label: string) => string,
): AnalysisPiece[] {
  return images.flatMap((image) => [
    { kind: "text" as const, text: caption(image.label) },
    { kind: "image" as const, data: image.data },
  ]);
}
