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
import { deform, rgba, tracePoly } from '../../scene/watercolor';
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

/* ------------------------------------------------------------------ the street's legs (for the houses that front it) */

/** one straight-ish run of the street between hairpins: its centre line (x increasing) */
export interface Leg {
  pts: Pt[];
  /** the leg climbs toward +1 (right) or -1 (left) */
  dir: 1 | -1;
}

/** the street's diagonal legs, split at its hairpins (the first, straight climb from the harbor is not one) */
export const LEGS: readonly Leg[] = (() => {
  const out: Leg[] = [];
  let cur: Pt[] = [];
  let dir = 0;
  for (let i = 1; i < MS.length; i++) {
    const a = MS[i - 1]!;
    const b = MS[i]!;
    const d = Math.sign(b[0] - a[0]);
    const steep = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) * 1.5;
    if (steep || d === 0) {
      if (cur.length > 3) out.push({ pts: cur, dir: dir as 1 | -1 });
      cur = [];
      dir = 0;
      continue;
    }
    if (d !== dir) {
      if (cur.length > 3) out.push({ pts: cur, dir: dir as 1 | -1 });
      cur = [a];
      dir = d;
    }
    cur.push(b);
  }
  if (cur.length > 3) out.push({ pts: cur, dir: dir as 1 | -1 });
  for (const l of out) l.pts.sort((p, q) => p[0] - q[0]);
  return out;
})();

/** the leg's centre y at x (clamped to its ends) */
export function legY(leg: Leg, x: number): number {
  const p = leg.pts;
  if (x <= p[0]![0]) return p[0]![1];
  for (let i = 0; i < p.length - 1; i++) if (x <= p[i + 1]![0]) return p[i]![1] + ((p[i + 1]![1] - p[i]![1]) * (x - p[i]![0])) / (p[i + 1]![0] - p[i]![0] || 1);
  return p[p.length - 1]![1];
}

/* ------------------------------------------------------------------ painting a road */

/** a piece of the main street, to be painted at its own depth */
export interface StreetPiece {
  /** depth key: the y of its far edge (it is painted after everything behind that) */
  y: number;
  paint: (ctx: CanvasRenderingContext2D, wet: CanvasRenderingContext2D | null) => void;
}

const SETTS = '#948F84';
const EARTH = '#A08C68';
const JOINT = '#55524A';

/** the road's surface colour at y: setts on the steep lower street, packed earth higher up */
const surface = (y: number): string => mix(SETTS, EARTH, clamp((520 - y) / 50, 0, 1));

const flatOf = (l: Pt[], r: Pt[]): number[] => {
  const p: number[] = [];
  for (const [x, y] of l) p.push(x, y);
  for (let i = r.length - 1; i >= 0; i--) p.push(r[i]![0], r[i]![1]);
  return p;
};

/**
 * One stretch of road surface (the street or a lane), painted like the quay: a broken-edged wash whose tone moves with
 * the slope and the light; setts in courses with dark joints and a worn crown (lower down) or packed earth with ruts, a
 * grassy crown and stones (higher up); puddles; wet sheen (into the storm's layer). `c` is the centre line, `l` and
 * `r` its edges, `half` the half-width at y.
 */
function surfaceStretch(ctx: CanvasRenderingContext2D, c: Pt[], l: Pt[], r: Pt[], half: (y: number) => number, rnd: Rand, ym: number, wet: CanvasRenderingContext2D | null): void {
  const s = townScale(ym);
  const poly = flatOf(l, r);
  const col = surface(ym);
  // the wash: two glazes with wandering edges, then a lighter crown and a darker side where the water runs
  ctx.fillStyle = rgba(mix(col, '#5A564C', 0.12), 0.95);
  tracePoly(ctx, poly);
  ctx.fill();
  for (let k = 0; k < 2; k++) {
    ctx.fillStyle = rgba(mix(col, k ? '#D8D0BA' : '#6E685A', rnd.range(0.05, 0.2)), 0.35);
    tracePoly(ctx, deform(poly, rnd, 2, 0.015));
    ctx.fill();
  }
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  const setts = ym > 500;
  const tan = (k: number): Pt => {
    const a = c[Math.max(0, k - 1)]!;
    const b = c[Math.min(c.length - 1, k + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };
  if (setts) {
    // the joints show first, then each sett: granite blocks in courses across the road, lit on their upper left
    for (let k = 0; k < c.length - 1; k++) {
      const a = c[k]!;
      const b = c[k + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [tx, ty] = tan(k);
      const h = half(a[1]);
      for (let u = 0; u < len; u += 1.7 * s) {
        const stagger = (Math.round(u / (1.7 * s)) % 2) * 1.2 * s;
        for (let v = -h - stagger; v < h; v += 2.4 * s) {
          const x = a[0] + tx * u - ty * (v + rnd.range(-0.2, 0.2) * s);
          const y = a[1] + ty * u + tx * (v + rnd.range(-0.2, 0.2) * s);
          const worn = Math.abs(v) < h * 0.35 ? 0.2 : 0;
          ctx.fillStyle = rgba(mix(col, rnd.chance(0.5) ? '#7A7870' : '#C8C2B2', rnd.range(0.05, 0.35) + worn), 0.95);
          ctx.beginPath();
          ctx.ellipse(x, y, 1.05 * s, 0.68 * s, Math.atan2(tx, -ty), 0, Math.PI * 2);
          ctx.fill();
          if (rnd.chance(0.35)) {
            ctx.fillStyle = rgba('#F4EEDC', 0.25);
            ctx.fillRect(x - 0.7 * s, y - 0.45 * s, 0.8 * s, 0.25 * s);
          }
        }
      }
    }
    void JOINT;
  } else {
    // packed earth: two wheel ruts (dark, wet in their bottoms), a grassy crown, stones
    for (const off of [-0.42, 0.42]) {
      const rut: Pt[] = c.map((p, k) => {
        const [tx, ty] = tan(k);
        const h = half(p[1]) * off;
        return [p[0] - ty * h + rnd.range(-0.2, 0.2), p[1] + tx * h + rnd.range(-0.2, 0.2)];
      });
      brush(ctx, rut, 1.0 * s, '#6A5A40', 0.42, 0.5);
      brush(ctx, rut.map(([x, y]) => [x - 0.3 * s, y - 0.5 * s] as Pt), 0.5 * s, '#D8C8A0', 0.35, 0.6);
    }
    for (let k = 0; k < c.length; k++) {
      const [x, y] = c[k]!;
      if (rnd.chance(0.75)) brush(ctx, [[x - 1.4 * s, y + rnd.range(-0.3, 0.3)], [x + 1.4 * s, y + rnd.range(-0.3, 0.3)]], 0.8 * s, rnd.pick(['#7E8A50', '#6E7C46', '#94985A']), 0.55, 0.6);
      if (rnd.chance(0.4)) dab(ctx, x + rnd.range(-1, 1) * half(y), y + rnd.range(-0.6, 0.6) * half(y), 0.45 * s, 0.32 * s, rnd.pick(['#C8C0AC', '#7A7468']), 0.85, rnd, 1);
    }
  }
  // the wet side: water running down the gutter; puddles lying in the low places, holding the sky
  const gut = c.map((p, k) => {
    const [tx, ty] = tan(k);
    const h = half(p[1]) * 0.8;
    return [p[0] + ty * h, p[1] - tx * h] as Pt;
  });
  brush(ctx, gut, 1.2 * s, '#3E4448', 0.22, 0.5);
  for (let k = 1; k < c.length - 1; k++) {
    if (!rnd.chance(setts ? 0.12 : 0.22)) continue;
    const [x, y] = c[k]!;
    const [tx, ty] = tan(k);
    const off = rnd.range(-0.5, 0.5) * half(y);
    const px = x - ty * off;
    const py = y + tx * off;
    const rx = rnd.range(1.4, 3) * s;
    ctx.fillStyle = rgba('#3A424A', 0.4);
    ctx.beginPath();
    ctx.ellipse(px + 0.2 * s, py + 0.2 * s, rx, rx * 0.32, Math.atan2(ty, tx), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#B8C4C6', 0.85);
    ctx.beginPath();
    ctx.ellipse(px, py, rx * 0.85, rx * 0.24, Math.atan2(ty, tx), 0, Math.PI * 2);
    ctx.fill();
    if (wet) {
      wet.fillStyle = 'rgba(214,224,228,0.7)';
      wet.beginPath();
      wet.ellipse(px, py, rx * 0.8, rx * 0.22, Math.atan2(ty, tx), 0, Math.PI * 2);
      wet.fill();
    }
  }
  ctx.restore();
  // wet sheen for the storm: broken pale streaks along the road, where the rain lies on it
  if (wet) {
    wet.save();
    tracePoly(wet, poly);
    wet.clip();
    for (let k = 0; k < c.length - 1; k += 2) {
      if (!rnd.chance(0.7)) continue;
      const [tx, ty] = tan(k);
      const off = rnd.range(-0.6, 0.6) * half(c[k]![1]);
      const p0: Pt = [c[k]![0] - ty * off, c[k]![1] + tx * off];
      const L = rnd.range(2, 6) * s;
      brush(wet, [p0, [p0[0] + tx * L, p0[1] + ty * L]], rnd.range(0.4, 1) * s, '#C8D4D8', rnd.range(0.25, 0.5), 0.8);
    }
    wet.restore();
  }
}

/** grass and weeds along a road's uphill edge, breaking it */
function verge(ctx: CanvasRenderingContext2D, edge: Pt[], s: number, rnd: Rand): void {
  for (let k = 0; k < edge.length; k++) {
    if (!rnd.chance(0.55)) continue;
    const [x, y] = edge[k]!;
    const n = rnd.int(2, 5);
    for (let i = 0; i < n; i++) {
      const px = x + rnd.range(-1.5, 1.5) * s;
      const L = rnd.range(0.8, 2.2) * s;
      brush(ctx, [[px, y + 0.6 * s], [px + 0.4 * L, y + 0.6 * s - L]], 0.45 * s, rnd.pick(['#6E8048', '#8A9452', '#5E7040', '#A89A5E']), 0.7, 0.85);
    }
  }
}

/** a kerb of separate stones along an edge (light tops, dark joints) */
function kerb(ctx: CanvasRenderingContext2D, edge: Pt[], s: number, rnd: Rand): void {
  brush(ctx, edge, 1.1 * s, '#6A665E', 0.8, 0.1);
  for (let k = 0; k < edge.length - 1; k++) {
    const a = edge[k]!;
    const b = edge[k + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let u = 0; u < len - 0.4 * s; ) {
      const w = rnd.range(1.8, 3.6) * s;
      const t0 = u / len;
      const t1 = Math.min(1, (u + w - 0.35 * s) / len);
      const p0: Pt = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1: Pt = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      brush(ctx, [p0, p1], 0.9 * s, mix('#D2CCBA', '#A8A294', rnd.next()), 0.95, 0.05);
      u += w;
    }
  }
}

/** the face of a retaining wall below an edge: courses of stone blocks with dark joints, weed at its foot */
function retainingWall(ctx: CanvasRenderingContext2D, edge: Pt[], s: number, rnd: Rand, height = 3.2): void {
  const H = height * s;
  const poly: number[] = [];
  for (const [x, y] of edge) poly.push(x, y);
  for (let i = edge.length - 1; i >= 0; i--) poly.push(edge[i]![0], edge[i]![1] + H);
  ctx.fillStyle = rgba('#5C5C56', 0.95);
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  const courses = 2;
  for (let cI = 0; cI < courses; cI++) {
    for (let k = 0; k < edge.length - 1; k++) {
      const a = edge[k]!;
      const b = edge[k + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let u = cI % 2 ? -1.2 * s : 0; u < len; ) {
        const w = rnd.range(2, 3.8) * s;
        const t0 = Math.max(0, u) / len;
        const t1 = Math.min(1, (u + w - 0.35 * s) / len);
        if (t1 > t0) {
          const yOff = (H * cI) / courses + 0.3 * s;
          const x0 = a[0] + (b[0] - a[0]) * t0;
          const y0 = a[1] + (b[1] - a[1]) * t0 + yOff;
          const x1 = a[0] + (b[0] - a[0]) * t1;
          const y1 = a[1] + (b[1] - a[1]) * t1 + yOff;
          const hh = H / courses - 0.5 * s;
          ctx.fillStyle = rgba(rnd.pick(['#8E8C84', '#A4A096', '#7E7C76', '#9A968A']), 0.95);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x1, y1 + hh);
          ctx.lineTo(x0, y0 + hh);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = rgba('#F2ECDA', 0.28);
          ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) * 0.7, 0.3 * s);
        }
        u += w;
      }
    }
  }
  ctx.restore();
  for (let k = 0; k < edge.length; k++) if (rnd.chance(0.3)) dab(ctx, edge[k]![0] + rnd.range(-1, 1) * s, edge[k]![1] + H - 0.3 * s, rnd.range(1, 2.4) * s, 0.6 * s, rnd.pick(['#5E6A3E', '#4C5A38', '#6B6A3C']), 0.7, rnd, 2);
  pen(ctx, edge.map(([x, y]) => [x, y + H] as Pt), rnd, { alpha: 0.4, w: 0.25 * s, dash: [3 * s, 5 * s], gap: [0.4, 1.4] });
}

/** cut the main street into short pieces, each painted with its kerb, wall and verge */
export function streetPieces(seed: number): StreetPiece[] {
  const out: StreetPiece[] = [];
  const step = 3;
  for (let i = 0; i < MS.length - 1; i += step) {
    const j = Math.min(MS.length - 1, i + step);
    const l = STREET.l.slice(i, j + 1);
    const r = STREET.r.slice(i, j + 1);
    const c = STREET.c.slice(i, j + 1);
    const ym = c.reduce((a, p) => a + p[1], 0) / c.length;
    const yFar = Math.min(...l.map((p) => p[1]), ...r.map((p) => p[1]));
    const rnd = new Rand(seed + i * 7);
    out.push({
      y: yFar,
      paint: (ctx, wet) => {
        const s = townScale(ym);
        surfaceStretch(ctx, c, l, r, streetHalf, rnd, ym, wet);
        const steep = Math.abs(c[c.length - 1]![1] - c[0]![1]) > Math.abs(c[c.length - 1]![0] - c[0]![0]) * 1.2;
        const ly = l.reduce((a, p) => a + p[1], 0);
        const ry = r.reduce((a, p) => a + p[1], 0);
        if (steep) {
          // climbing straight up the slope: a kerb each side
          kerb(ctx, l, s, rnd);
          kerb(ctx, r, s, rnd);
        } else {
          const down = ly > ry ? l : r;
          const up = ly > ry ? r : l;
          retainingWall(ctx, down.map(([x, y]) => [x, y + 0.5 * s] as Pt), s, rnd, 3.2);
          kerb(ctx, down, s, rnd);
          verge(ctx, up, s, rnd);
        }
      },
    });
  }
  return out;
}

/** a lane along a terrace's foot (world points along the row's base), in front of the doors; its retaining wall below */
export function paintLane(ctx: CanvasRenderingContext2D, pts: Pt[], s: number, rnd: Rand, wet: CanvasRenderingContext2D | null): void {
  if (pts.length < 2) return;
  const w = 4.6 * s;
  const ym = pts[0]![1];
  // the lane's edges: the doors' side wanders a little, the outer edge more
  const l = pts.map(([x, y]) => [x, y + 0.3 * s + rnd.range(-0.15, 0.15) * s] as Pt);
  const r = pts.map(([x, y]) => [x, y + w + rnd.range(-0.4, 0.4) * s] as Pt);
  const c = pts.map(([x, y]) => [x, y + w * 0.5] as Pt);
  surfaceStretch(ctx, c, r, l, () => w * 0.45, rnd, ym + 22, wet);
  retainingWall(ctx, r, s, rnd, 3);
  kerb(ctx, r.map(([x, y]) => [x, y - 0.2 * s] as Pt), s * 0.8, rnd);
  // where the lane stops in the open, a wall's end and a post
  for (const end of [pts[0]!, pts[pts.length - 1]!]) dab(ctx, end[0], end[1] + w * 0.5, 0.9 * s, w * 0.5, '#8E8A7E', 0.9, rnd, 1);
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
