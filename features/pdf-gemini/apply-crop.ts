import type { CapturedExtraction, CapturedImage } from "./render-extraction";

export type ImageGroup = "floorplans" | "drawings" | "details";

export function applyCrop(
  captured: CapturedExtraction,
  action:
    | { mode: "add"; image: CapturedImage }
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
      drawings: [...captured.drawings, action.image],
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
