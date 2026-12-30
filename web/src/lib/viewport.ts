/** Map view: world point (metres, y north) at the centre of the screen plus pixels per metre. */
export interface View { cx: number; cy: number; scale: number }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 40;

export function boundsOf(xs: ArrayLike<number>, ys: ArrayLike<number>): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  return { minX, minY, maxX, maxY };
}

export interface Padding { left: number; right: number; top: number; bottom: number }

/** Scale and centre that fit `b` inside the screen rectangle left after removing `padding` (one number or per side). */
export function fitView(b: Bounds, width: number, height: number, padding: number | Padding = 48): View {
  const p = typeof padding === 'number' ? { left: padding, right: padding, top: padding, bottom: padding } : padding;
  const w = Math.max(b.maxX - b.minX, 1), h = Math.max(b.maxY - b.minY, 1);
  const scale = clamp(Math.min((width - p.left - p.right) / w, (height - p.top - p.bottom) / h), MIN_SCALE, MAX_SCALE);
  // The bounds' centre must land in the middle of the free rectangle, which is offset from the screen centre by half the padding difference.
  return {
    cx: (b.minX + b.maxX) / 2 - (p.left - p.right) / (2 * scale),
    cy: (b.minY + b.maxY) / 2 + (p.top - p.bottom) / (2 * scale),
    scale,
  };
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function worldToScreen(v: View, width: number, height: number, x: number, y: number): [number, number] {
  return [width / 2 + (x - v.cx) * v.scale, height / 2 - (y - v.cy) * v.scale];
}

export function screenToWorld(v: View, width: number, height: number, sx: number, sy: number): [number, number] {
  return [v.cx + (sx - width / 2) / v.scale, v.cy - (sy - height / 2) / v.scale];
}

/** Zooms by `factor` keeping the world point under screen position (sx, sy) fixed. */
export function zoomAt(v: View, width: number, height: number, sx: number, sy: number, factor: number): View {
  const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
  const [wx, wy] = screenToWorld(v, width, height, sx, sy);
  return { scale, cx: wx - (sx - width / 2) / scale, cy: wy + (sy - height / 2) / scale };
}

export function panBy(v: View, dxPx: number, dyPx: number): View {
  return { ...v, cx: v.cx - dxPx / v.scale, cy: v.cy + dyPx / v.scale };
}

/** 1, 2 or 5 times a power of ten: a readable scale-bar length not exceeding `maxMetres`. */
export function niceLength(maxMetres: number): number {
  if (!(maxMetres > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(maxMetres)));
  for (const m of [5, 2, 1]) if (m * pow <= maxMetres) return m * pow;
  return pow;
}

export interface LabelBox { id: string; x: number; y: number; w: number; h: number; priority: number }

/** Greedy label placement: highest priority first, skipping any label that overlaps one already placed. */
export function placeLabels(items: LabelBox[], pad = 2): Set<string> {
  const placed: LabelBox[] = [];
  const shown = new Set<string>();
  for (const it of [...items].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))) {
    const hit = placed.some((p) => it.x < p.x + p.w + pad && it.x + it.w + pad > p.x && it.y < p.y + p.h + pad && it.y + it.h + pad > p.y);
    if (!hit) { placed.push(it); shown.add(it.id); }
  }
  return shown;
}

/** Distance from point to segment, and the segment parameter of the closest point. */
export function pointSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
