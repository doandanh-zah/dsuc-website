/**
 * Scroll progress (0..1) of a block through the viewport: 0 while its top is still
 * below `start` of the viewport height, 1 once its bottom has passed `end`.
 */
export function revealProgress(
  rect: { top: number; height: number },
  viewportHeight: number,
  start = 0.85,
  end = 0.45,
): number {
  const from = viewportHeight * start;
  const to = viewportHeight * end - rect.height;
  if (from === to) return rect.top <= to ? 1 : 0;
  const p = (from - rect.top) / (from - to);
  return Math.min(1, Math.max(0, p));
}

/** How many of `count` words are lit at `progress`. */
export function litWords(progress: number, count: number): number {
  return Math.round(Math.min(1, Math.max(0, progress)) * count);
}
