/**
 * The town's roads, as geometry and as paint.
 *
 * - The main street leaves the harbor-front road between the net lofts, climbs straight up the slope between the first
 *   terraces, then zigzags up the hillside in two hairpins (the chapel stands at the upper one) to the top of the town.
 *   Granite setts low down, packed earth higher up; a kerb or a low wall on its downhill side with the stone face of
 *   its retaining wall below it, a gutter along its uphill side.
 * - Each terrace has its lane along its foot, in front of its doors, with its retaining wall dropping to the gardens
 *   of the terrace below.
 * - Above the town the street goes on as a farm track between stone walls, winding up through the fields to the moor
 *   (painted with the hill, since it is behind everything in the town).
 *
 * Every road is a band with width in perspective. Buildings are kept off the main street (streetHits); the gardens
 * and lanes are painted with the street cut out of them (withoutStreet), so it always reads as one road on top.
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { HARBOR_FRONT_Y } from './geom';
import { dab, pen, smoothPts, type Pt } from './art';
import { brush, mix } from './boatInk';
import { brushBand } from './paintkit';

/** the building scale (world px per local unit) at a row's base y: about 1.8 on the harbor front, 0.8 at the top of the
 *  town, and on down toward the ridge for the farms above it */
export function townScale(y: number): number {
  if (y < 372) return Math.max(0.42, 0.78 - (372 - y) * 0.0024);
  return 0.78 + 1.0 * Math.pow(clamp((y - 372) / (HARBOR_FRONT_Y - 372), 0, 1), 1.25);
}

/** the main street's centre line, from the harbor-front road (between the lofts) to the top of the town */
export const MAIN_STREET: readonly Pt[] = [
  [1165, 616], [1166, 598], [1168, 580], [1171, 562], [1176, 547], [1184, 535], [1200, 526], [1228, 518], [1262, 509],
  [1298, 500], [1326, 492], [1344, 486], [1354, 480], [1351, 473], [1336, 469], [1306, 464], [1262, 456], [1214, 447], [1166, 439],
  [1124, 431], [1098, 426], [1088, 420], [1094, 414], [1116, 409], [1160, 402], [1210, 395], [1256, 389], [1294, 384],
];
/** the farm track on from the top of the street, between walls, up through the fields to the moor */
export const FARM_TRACK: readonly Pt[] = [
  [1294, 384], [1318, 370], [1326, 352], [1312, 334], [1318, 314], [1342, 292], [1350, 268], [1338, 246], [1352, 222],
  [1376, 196], [1384, 170], [1376, 146], [1392, 120], [1408, 96],
];

const MS = smoothPts(MAIN_STREET, 3);
const FT = smoothPts(FARM_TRACK, 4);

/** half the main street's width at y (world px) */
export const streetHalf = (y: number): number => (y > 570 ? 3.8 : 4.2) * townScale(y);

interface Band {
  /** centre line, its left and right edges */
  c: Pt[];
  l: Pt[];
  r: Pt[];
}

function band(pts: readonly Pt[], half: (y: number) => number): Band {
  const l: Pt[] = [];
  const r: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    // the edges wander a little, as a road's do
    const h = half(pts[i]![1]) * (1 + 0.07 * Math.sin(i * 0.83) + 0.05 * Math.sin(i * 2.1 + 1));
    l.push([pts[i]![0] - ty * h, pts[i]![1] + tx * h]);
    r.push([pts[i]![0] + ty * h, pts[i]![1] - tx * h]);
  }
  return { c: pts.slice(), l, r };
}

const STREET = band(MS, streetHalf);

/** the whole main street as one polygon (world) */
export function streetPoly(): number[] {
  const p: number[] = [];
  for (const [x, y] of STREET.l) p.push(x, y);
  for (let i = STREET.r.length - 1; i >= 0; i--) p.push(STREET.r[i]![0], STREET.r[i]![1]);
  return p;
}

/** does the main street (with a margin) cross the world rectangle? (a building there would stand in the road) */
export function streetHits(x0: number, y0: number, x1: number, y1: number, margin = 0): boolean {
  for (let i = 0; i < MS.length - 1; i++) {
    const a = MS[i]!;
    const b = MS[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n;
      const y = a[1] + ((b[1] - a[1]) * k) / n;
      const h = streetHalf(y) + margin;
      if (x + h > x0 && x - h < x1 && y + h > y0 && y - h < y1) return true;
    }
  }
  return false;
}

/** the x where the main street crosses the level y (there may be none, or several on the zigzag) */
export function streetCrossings(y: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < MS.length - 1; i++) {
    const a = MS[i]!;
    const b = MS[i + 1]!;
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) out.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
  }
  return out;
}

/** paint with the main street cut out (gardens, lanes, walls never run over it) */
export function withoutStreet(ctx: CanvasRenderingContext2D, paint: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-4000, -4000, 9000, 9000);
  const p = streetPoly();
  ctx.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
  ctx.closePath();
  ctx.clip('evenodd');
  paint();
  ctx.restore();
}

/** a piece of the main street, to be painted at its own depth */
export interface StreetPiece {
  /** depth key: the y of its far edge's middle (it is painted after everything behind that) */
  y: number;
  paint: (ctx: CanvasRenderingContext2D) => void;
}

const SETTS = '#97938A';
const EARTH = '#A69470';

/** the road's surface colour at y: setts on the steep lower street, packed earth higher up */
const surface = (y: number): string => mix(SETTS, EARTH, clamp((520 - y) / 50, 0, 1));

/** cut the main street into short pieces, each painted with its kerb, wall and gutter */
export function streetPieces(seed: number): StreetPiece[] {
  const out: StreetPiece[] = [];
  const step = 3;
  for (let i = 0; i < MS.length - 1; i += step) {
    const j = Math.min(MS.length - 1, i + step);
    const l = STREET.l.slice(i, j + 1);
    const r = STREET.r.slice(i, j + 1);
    const c = STREET.c.slice(i, j + 1);
    const ys = c.map((p) => p[1]);
    const yFar = Math.min(...l.map((p) => p[1]), ...r.map((p) => p[1]));
    const rnd = new Rand(seed + i * 7);
    out.push({
      y: yFar,
      paint: (ctx) => paintStreetPiece(ctx, c, l, r, rnd, ys.reduce((a, b) => a + b, 0) / ys.length),
    });
  }
  return out;
}

function paintStreetPiece(ctx: CanvasRenderingContext2D, c: Pt[], l: Pt[], r: Pt[], rnd: Rand, ym: number): void {
  const poly: number[] = [];
  for (const [x, y] of l) poly.push(x, y);
  for (let i = r.length - 1; i >= 0; i--) poly.push(r[i]![0], r[i]![1]);
  const s = townScale(ym);
  const col = surface(ym);
  ctx.fillStyle = rgba(col, 0.97);
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  const setts = ym > 500;
  if (setts) {
    // setts in courses across the road, lit on their upper left
    for (let k = 0; k < c.length - 1; k++) {
      const a = c[k]!;
      const b = c[k + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const tx = (b[0] - a[0]) / (len || 1);
      const ty = (b[1] - a[1]) / (len || 1);
      for (let u = 0; u < len; u += 1.6 * s) {
        const half = streetHalf(a[1]);
        for (let v = -half; v < half; v += 2.3 * s) {
          const x = a[0] + tx * u - ty * (v + rnd.range(-0.3, 0.3) * s);
          const y = a[1] + ty * u + tx * (v + rnd.range(-0.3, 0.3) * s);
          ctx.fillStyle = rgba(mix(col, rnd.chance(0.5) ? '#6A6C70' : '#D2CCBC', rnd.range(0.1, 0.35)), 0.8);
          ctx.beginPath();
          ctx.ellipse(x, y, 1.0 * s, 0.6 * s, Math.atan2(tx, -ty), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else {
    // packed earth: two wheel ruts, a grassy crown between them, stones
    for (const off of [-0.45, 0.45]) {
      const rut: Pt[] = c.map((p, k) => {
        const a = c[Math.max(0, k - 1)]!;
        const b = c[Math.min(c.length - 1, k + 1)]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const h = streetHalf(p[1]) * off;
        return [p[0] - ((b[1] - a[1]) / len) * h, p[1] + ((b[0] - a[0]) / len) * h];
      });
      brush(ctx, rut, 0.9 * s, '#7A6A4E', 0.35, 0.6);
    }
    for (const [x, y] of c) dab(ctx, x + rnd.range(-1, 1), y, 1.6 * s, 0.6 * s, '#7E8A50', 0.35, rnd, 2);
  }
  // wet and wear: a darker drift along the gutter side, a lit crown
  brush(ctx, c, streetHalf(ym) * 0.8, '#F2ECDA', 0.12, 0.5);
  ctx.restore();
  // the edges: which side is downhill (nearer, lower on the screen) decides kerb-and-wall or gutter
  const steep = Math.abs(c[c.length - 1]![1] - c[0]![1]) > Math.abs(c[c.length - 1]![0] - c[0]![0]) * 1.2;
  const ly = l.reduce((a, p) => a + p[1], 0);
  const ry = r.reduce((a, p) => a + p[1], 0);
  const down = steep ? null : ly > ry ? l : r;
  const up = steep ? null : ly > ry ? r : l;
  if (down && up) {
    // the retaining wall's face below the downhill edge, then the kerb (or a low wall) along it
    brushBand(ctx, down.map(([x, y]) => [x, y + 1.6 * s] as Pt), () => 2.8 * s, '#6E6E68', 0.85, rnd, { layers: 2, amp: 0.01 });
    pen(ctx, down.map(([x, y]) => [x, y + 2.9 * s] as Pt), rnd, { alpha: 0.4, w: 0.3 * s, dash: [2 * s, 3 * s], gap: [0.3, 1] });
    brush(ctx, down, 1.1 * s, '#D8D2C0', 0.9, 0.2);
    pen(ctx, down.map(([x, y]) => [x, y - 0.4 * s] as Pt), rnd, { alpha: 0.45, w: 0.28 * s, dash: [4 * s, 8 * s], gap: [0.4, 1.2] });
    brush(ctx, up, 0.8 * s, '#3E4440', 0.45, 0.2);
  } else {
    // climbing straight up the slope: a kerb on each side
    for (const side of [l, r]) {
      brush(ctx, side, 1 * s, '#D8D2C0', 0.85, 0.2);
      pen(ctx, side, rnd, { alpha: 0.45, w: 0.28 * s, dash: [4 * s, 8 * s], gap: [0.4, 1.2] });
    }
  }
}

/** a terrace's lane along its foot (world points along the row's base): earth or setts, its retaining wall below */
export function paintLane(ctx: CanvasRenderingContext2D, pts: Pt[], s: number, rnd: Rand): void {
  if (pts.length < 2) return;
  const w = 3.6 * s;
  const ym = pts[0]![1];
  const col = surface(ym + 10);
  // the lane runs just in front of the doors: from the row's base down by its width
  const top = pts.map(([x, y]) => [x, y + 0.4 * s] as Pt);
  const poly: number[] = [];
  for (const [x, y] of top) poly.push(x, y);
  for (let i = top.length - 1; i >= 0; i--) poly.push(top[i]![0], top[i]![1] + w);
  ctx.fillStyle = rgba(col, 0.95);
  tracePoly(ctx, poly);
  ctx.fill();
  // ruts or setts suggested along it, a gutter at the doors' side, puddles here and there
  brush(ctx, top.map(([x, y]) => [x, y + w * 0.62] as Pt), 0.7 * s, mix(col, '#5A5040', 0.4), 0.3, 0.3);
  brush(ctx, top.map(([x, y]) => [x, y + 0.5 * s] as Pt), 0.6 * s, '#3E4440', 0.35, 0.3);
  for (let i = 0; i < pts.length; i += 3) if (rnd.chance(0.3)) dab(ctx, pts[i]![0], pts[i]![1] + w * 0.5, 2.4 * s, 0.6 * s, rnd.chance(0.5) ? '#C8CCC8' : '#7E8A50', 0.45, rnd, 2);
  // the retaining wall's face dropping from the lane's edge to the gardens below
  const edge = top.map(([x, y]) => [x, y + w] as Pt);
  brushBand(ctx, edge.map(([x, y]) => [x, y + 1.5 * s] as Pt), () => 3 * s, '#706E66', 0.9, rnd, { layers: 2, amp: 0.008 });
  for (let i = 0; i < edge.length - 1; i++) {
    const [x, y] = edge[i]!;
    if (rnd.chance(0.5)) pen(ctx, [[x, y + 0.6 * s], [x + rnd.range(-0.3, 0.3), y + 2.8 * s]], rnd, { alpha: 0.3, w: 0.22 * s, dash: [1, 1], gap: [0.2, 0.5] });
  }
  pen(ctx, edge.map(([x, y]) => [x, y + 1.6 * s] as Pt), rnd, { alpha: 0.3, w: 0.22 * s, dash: [2 * s, 3 * s], gap: [0.3, 1] });
  brush(ctx, edge, 0.9 * s, '#D0CABA', 0.85, 0.2);
  pen(ctx, edge.map(([x, y]) => [x, y + 3 * s] as Pt), rnd, { alpha: 0.4, w: 0.28 * s, dash: [3 * s, 6 * s], gap: [0.4, 1.2] });
}

/** the farm track above the town: earth with a grass crown, a stone wall along each side, gorse at the walls */
export function paintFarmTrack(ctx: CanvasRenderingContext2D, rnd: Rand): void {
  const half = (y: number): number => 2.8 * townScale(y);
  const b = band(FT, half);
  const poly: number[] = [];
  for (const [x, y] of b.l) poly.push(x, y);
  for (let i = b.r.length - 1; i >= 0; i--) poly.push(b.r[i]![0], b.r[i]![1]);
  ctx.fillStyle = rgba(EARTH, 0.92);
  tracePoly(ctx, poly);
  ctx.fill();
  brush(ctx, FT, 1.2, '#8A9452', 0.4, 0.4);
  for (const side of [b.l, b.r]) {
    const s0 = (p: Pt) => townScale(p[1]);
    brushBand(ctx, side.map(([x, y]) => [x + 0.6, y + 1] as Pt), (t) => 1.4 * s0(side[Math.floor(t * (side.length - 1))]!), '#2E3A2C', 0.25, rnd, { layers: 1 });
    brushBand(ctx, side, (t) => 1.6 * s0(side[Math.floor(t * (side.length - 1))]!), '#C2B9A2', 0.85, rnd, { layers: 2, amp: 0.01 });
    for (let i = 0; i < side.length; i += 4) {
      if (!rnd.chance(0.35)) continue;
      const [x, y] = side[i]!;
      const sc = townScale(y);
      dab(ctx, x + rnd.range(-1, 1), y - 1.2 * sc, 2.6 * sc, 1.5 * sc, '#3E5234', 0.75, rnd, 3);
      dab(ctx, x, y - 1.8 * sc, 0.5 * sc, 0.4 * sc, '#E2BE3C', 0.85, rnd, 1);
    }
  }
}
