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
    ctx.ellipse(x + rnd.range(-0.15, 0.15) * rx, y + rnd.range(-0.15, 0.15) * ry, Math.abs(rx) * rnd.range(0.7, 1.05) + 0.01, Math.abs(ry) * rnd.range(0.7, 1.05) + 0.01, rot + rnd.range(-0.2, 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** pale paper-white lift (a stroke of lifted colour) along a line */
export function lift(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, alpha: number): void {
  brush(ctx, pts, w, '#FFF8E8', alpha, 0.9);
}

/** a backrun: a pale-cored bloom with a ragged rim of denser pigment, where a wash dried unevenly */
export function backrun(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, col: string, a: number, rnd: Rand): void {
  const base: number[] = [];
  const n = 16;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const j = 1 + rnd.range(-0.32, 0.32);
    base.push(cx + Math.cos(t) * rx * j, cy + Math.sin(t) * ry * j);
  }
  const p = deform(base, rnd, 3, 0.09);
  ctx.fillStyle = rgba(col, a * 0.45);
  tracePoly(ctx, p);
  ctx.fill();
  ctx.strokeStyle = rgba(mix(col, '#3A3040', 0.35), a * 0.3);
  ctx.lineWidth = Math.max(0.3, Math.min(rx, ry) * 0.06);
  tracePoly(ctx, deform(p.map((v, i) => (i % 2 === 0 ? cx + (v - cx) * 0.97 : cy + (v - cy) * 0.97)), rnd, 2, 0.04));
  ctx.stroke();
}

/** points of a polyline (flat or Pt[]) resampled by Catmull-Rom into Pt[] */
export function smoothPts(pts: readonly Pt[], seg = 6): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  const at = (i: number): Pt => pts[Math.max(0, Math.min(n - 1, i))]!;
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let k = 0; k < seg; k++) {
      const t = k / seg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(pts[n - 1]!);
  return out;
}

/** y on a polyline (sorted by x) at x, flat beyond its ends */
export function yOn(line: readonly Pt[], x: number): number {
  if (x <= line[0]![0]) return line[0]![1];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
  }
  return line[line.length - 1]![1];
}

/** x on a polyline (monotonic in y) at y */
export function xOn(line: readonly Pt[], y: number): number {
  const up = line[0]![1] < line[line.length - 1]![1];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const lo = Math.min(a[1], b[1]);
    const hi = Math.max(a[1], b[1]);
    if (y >= lo && y <= hi) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1);
  }
  const first = line[0]!;
  const last = line[line.length - 1]!;
  return (up ? y < first[1] : y > first[1]) ? first[0] : last[0];
}

/** a soft, graded fill of a polygon: a linear gradient between two points, clipped to it */
export function gradeFill(ctx: CanvasRenderingContext2D, poly: number[], x0: number, y0: number, x1: number, y1: number, stops: [number, string, number][]): void {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c, a] of stops) g.addColorStop(t, rgba(c, a));
  ctx.fillStyle = g;
  tracePoly(ctx, poly);
  ctx.fill();
}

export { clamp };
