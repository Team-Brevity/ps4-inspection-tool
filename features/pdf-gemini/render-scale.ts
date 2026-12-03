import type { ImageGroup } from "./apply-crop";

export const FLOORPLAN_SCALE = 4;
export const CROP_SCALE = 3;

export function renderScale(group: ImageGroup): number {
  return group === "floorplans" ? FLOORPLAN_SCALE : CROP_SCALE;
}
