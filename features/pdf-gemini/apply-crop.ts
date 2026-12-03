import type { CapturedExtraction, CapturedImage } from "./render-extraction";

export type ImageGroup = "floorplans" | "drawings" | "details";

export function applyCrop(
  captured: CapturedExtraction,
  action:
    | { mode: "add"; group: ImageGroup; image: CapturedImage }
    | {
        mode: "replace";
        group: ImageGroup;
        index: number;
        image: CapturedImage;
      },
): CapturedExtraction {
  if (action.mode === "add") {
    return {
      ...captured,
      [action.group]: [
        ...captured[action.group],
        imageForGroup(action.group, action.image),
      ],
    };
  }

  const items = captured[action.group];
  return {
    ...captured,
    [action.group]: items.map((item, index) => {
      if (index !== action.index) {
        return item;
      }
      return imageForGroup(action.group, action.image, item);
    }),
  };
}

function imageForGroup(
  group: ImageGroup,
  image: CapturedImage,
  previous?: CapturedImage,
): CapturedImage {
  const stored: CapturedImage = {
    sourceIndex: image.sourceIndex,
    page: image.page,
    box: image.box,
    blob: image.blob,
  };
  if (group === "drawings") {
    const name = previous ? previous.name : image.name;
    if (name !== undefined) {
      stored.name = name;
    }
    return stored;
  }
  if (group === "details") {
    stored.components = image.components ?? [];
  }
  return stored;
}

export function removeImage(
  captured: CapturedExtraction,
  group: ImageGroup,
  index: number,
): CapturedExtraction {
  return {
    ...captured,
    [group]: captured[group].filter((_, itemIndex) => itemIndex !== index),
  };
}
