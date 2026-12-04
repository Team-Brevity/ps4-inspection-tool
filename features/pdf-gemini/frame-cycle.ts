export const DRAG_THRESHOLD_PX = 32;

export function cycleIndex(length: number, index: number, delta: number): number {
  if (length <= 0) {
    return 0;
  }
  const next = (index + delta) % length;
  return next < 0 ? next + length : next;
}

export function dragStep(deltaX: number): -1 | 0 | 1 {
  if (deltaX <= -DRAG_THRESHOLD_PX) {
    return 1;
  }
  if (deltaX >= DRAG_THRESHOLD_PX) {
    return -1;
  }
  return 0;
}

export function formatFrameTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.min(9, Math.floor((rest - whole) * 10 + 1e-9));
  return `${minutes}:${String(whole).padStart(2, "0")}.${tenth}`;
}
