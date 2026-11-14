/**
 * Small shared painting helpers for the harbor (static art, painted once): hand-wobbled lines, a broken pen line along a
 * polyline, washes of a polygon, a lit-and-shaded plane, a brush dab that tapers. All in whatever space the caller set
 * on the context (world units under the camera's transform).
 */
import { Rand, clamp } from '../../scene/prng';
import { deform, rgba, tracePoly } from '../../scene/watercolor';
import { SEPIA, brush, flat, inkDashes, mix, paintForm, type Pt } from './boatInk';

export { SEPIA, brush, flat, mix, paintForm };
export type { Pt };

/** subdivide a polyline and let a hand wobble it (perpendicular noise, smooth) */
export function handLine(pts: Pt[], rnd: Rand, step = 7, amp = 0.5): Pt[] {
  const out: Pt[] = [];
  let ph = rnd.range(0, 6);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / step));
    const nx = -(y1 - y0) / (len || 1);
    const ny = (x1 - x0) / (len || 1);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      ph += 0.9;
      const w = amp * Math.sin(ph) * (0.6 + 0.4 * Math.sin(ph * 0.37));
      out.push([x0 + (x1 - x0) * t + nx * w, y0 + (y1 - y0) * t + ny * w]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** a broken pen line along an open polyline: tapering dashes, heavier on the side away from the light */
export function pen(ctx: CanvasRenderingContext2D, pts: Pt[], rnd: Rand, o: { w?: number; alpha?: number; color?: string; dash?: [number, number]; gap?: [number, number]; wob?: number; center?: Pt } = {}): void {
  const hp = handLine(pts, rnd, 5, o.wob ?? 0.3);
  inkDashes(ctx, flat(hp), rnd, { color: o.color ?? SEPIA, alpha: o.alpha ?? 0.55, w: o.w ?? 0.45, closed: false, dash: o.dash ?? [5, 14], gap: o.gap ?? [0.6, 2.4], center: o.center });
}

/** a wash of a polygon: n re-deformed glazes so the edge builds up unevenly */
export function wash(ctx: CanvasRenderingContext2D, poly: number[], color: string, alpha: number, rnd: Rand, n = 3, amp = 0.025): void {
  ctx.fillStyle = rgba(color, alpha / Math.max(1, n * 0.6));
  for (let i = 0; i < n; i++) {
    tracePoly(ctx, deform(poly, rnd, 2, amp));
    ctx.fill();
  }
}

/** a lit-and-shaded plane: a linear gradient across the polygon's bounds (light from the upper left) */
export function shadePlane(ctx: CanvasRenderingContext2D, poly: number[], light: string, shade: string, la = 0.3, sa = 0.3): void {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]!);
    x1 = Math.max(x1, poly[i]!);
    y0 = Math.min(y0, poly[i + 1]!);
    y1 = Math.max(y1, poly[i + 1]!);
  }
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(light, la));
  g.addColorStop(0.5, rgba(light, 0));
  g.addColorStop(1, rgba(shade, sa));
  ctx.fillStyle = g;
  ctx.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
  ctx.restore();
}

/** a quad (x0,y0 top-left ... clockwise) as a flat polygon */
export const quad = (a: Pt, b: Pt, c: Pt, d: Pt): number[] => [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]];

/** a rounded, slightly irregular block (stone, plank, crate) polygon with its corners eased */
export function block(x: number, y: number, w: number, h: number, rnd: Rand, round = 0.2, jit = 0.06): number[] {
  const r = Math.min(w, h) * round;
  const j = () => rnd.range(-jit, jit) * Math.min(w, h);
  return [
    x + r + j(), y + j(),
    x + w - r + j(), y + j(),
    x + w + j(), y + r + j(),
    x + w + j(), y + h - r + j(),
    x + w - r + j(), y + h + j(),
    x + r + j(), y + h + j(),
    x + j(), y + h - r + j(),
    x + j(), y + r + j(),
  ];
}

/** a soft dab of pigment (a few jittered ellipses), for lichen, weed, bracken, foam, moss */
export function dab(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, alpha: number, rnd: Rand, n = 3, rot = 0): void {
  ctx.fillStyle = rgba(color, alpha / Math.max(1, n * 0.7));
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.ellipse(x + rnd.range(-0.15, 0.15) * rx, y + rnd.range(-0.15, 0.15) * ry, rx * rnd.range(0.7, 1.05), ry * rnd.range(0.7, 1.05), rot + rnd.range(-0.2, 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** pale paper-white lift (a stroke of lifted colour) along a line */
export function lift(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, alpha: number): void {
  brush(ctx, pts, w, '#FFF8E8', alpha, 0.9);
}

export { clamp };
