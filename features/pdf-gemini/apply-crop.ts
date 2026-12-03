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
    const image =
      action.group === "drawings"
        ? action.image
        : { ...action.image, name: undefined };
    return {
      ...captured,
      [action.group]: [...captured[action.group], image],
    };
  }

  const items = captured[action.group];
  return {
    ...captured,
    [action.group]: items.map((item, index) => {
      if (index !== action.index) {
        return item;
      }
      return { ...action.image, name: item.name };
    }),
  };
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
