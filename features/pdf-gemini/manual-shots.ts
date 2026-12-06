export type SharedShot = {
  id: string;
  seconds: number;
  url: string;
  title: string;
  componentIds: string[];
};

export type ManualFrame = {
  id: string;
  seconds: number;
  url: string;
};

export type FrameRole = "anchor" | "neighbor" | "manual";

export type MergedFrame = {
  id: string;
  seconds: number;
  url: string;
  role: FrameRole;
};

const ROLE_RANK: Record<FrameRole, number> = {
  anchor: 0,
  neighbor: 1,
  manual: 2,
};

export function mergeFrames(
  anchor: { id: string; seconds: number; url: string },
  neighbors: readonly { id: string; seconds: number; url: string }[],
  manual: readonly ManualFrame[],
): MergedFrame[] {
  const frames: MergedFrame[] = [
    { id: anchor.id, seconds: anchor.seconds, url: anchor.url, role: "anchor" },
    ...neighbors.map((frame) => ({
      id: frame.id,
      seconds: frame.seconds,
      url: frame.url,
      role: "neighbor" as const,
    })),
    ...manual.map((frame) => ({
      id: frame.id,
      seconds: frame.seconds,
      url: frame.url,
      role: "manual" as const,
    })),
  ];
  frames.sort((left, right) => {
    if (left.seconds !== right.seconds) {
      return left.seconds - right.seconds;
    }
    return ROLE_RANK[left.role] - ROLE_RANK[right.role];
  });
  return frames;
}

export function shotsForComponent(
  shots: readonly SharedShot[],
  componentId: string,
): SharedShot[] {
  return shots.filter((shot) => shot.componentIds.includes(componentId));
}

export type UnitEntry =
  | { kind: "reason"; index: number; seconds: number }
  | { kind: "shot"; shot: SharedShot };

export function unitEntries(
  reasons: readonly { seconds: number }[],
  shots: readonly SharedShot[],
): UnitEntry[] {
  const rows: Array<{
    entry: UnitEntry;
    seconds: number;
    tie: number;
    order: number;
  }> = [
    ...reasons.map((reason, index) => ({
      entry: { kind: "reason" as const, index, seconds: reason.seconds },
      seconds: reason.seconds,
      tie: 0,
      order: index,
    })),
    ...shots.map((shot, index) => ({
      entry: { kind: "shot" as const, shot },
      seconds: shot.seconds,
      tie: 1,
      order: index,
    })),
  ];
  rows.sort((left, right) => {
    if (left.seconds !== right.seconds) {
      return left.seconds - right.seconds;
    }
    if (left.tie !== right.tie) {
      return left.tie - right.tie;
    }
    return left.order - right.order;
  });
  return rows.map((row) => row.entry);
}
