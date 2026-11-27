/**
 * The fields on the coast's slopes (world units), in farms: a farm is a patch of farmland laid out in its own way (small
 * closes, long strips running along or down the slope, a few large irregular pieces, each at its own angle), with
 * rough grazing, bracken and moor in the gaps between farms and some fields left rough inside them. A farm's fields
 * are the cells of a scattering of points (so no two are alike and none lie in rows), their walls bending with the
 * land, smaller and paler toward the skyline (further off), larger and fuller in colour lower down. Walls and hedges
 * are broken lines of stone or thorn with a gap, a gate or a bush here and there; no wall is drawn twice.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { tracePoly } from '../../scene/watercolor';
import { dab, pen, wash, type Pt } from './art';
import { brush, flat, mix } from './boatInk';
import { brushBand } from './paintkit';
import { HOME_SPAN, LAND_X0, LAND_X1, cliffY, farmAt, inTownFoot, landAt, rockAt, topY } from './coastProfile';
import { gorse, heathDrift, outcrop, paintTree } from './terrain';
import type { Mark } from './coastPlan';

const HAZE = '#C9CDC6';
const FIELD_PAL: [string, number][] = [
  ['#8A9256', 4],
  ['#7A8850', 4],
  ['#9C9C5E', 3],
  ['#AA9C60', 2.4],
  ['#B8A26A', 2],
  ['#957254', 1.4],
  ['#A2683E', 1],
  ['#6E7C4A', 2],
  ['#8E8A5A', 2],
];
const tot = FIELD_PAL.reduce((s, p) => s + p[1], 0);
const pick = (r: Rand): string => {
  let v = r.next() * tot;
  for (const [c, w] of FIELD_PAL) if ((v -= w) <= 0) return c;
  return FIELD_PAL[0]![0];
};

/** a broken line of wall or hedge: dashes with gaps, a lit stone top or a dark thorn line, its shadow below */
function boundary(ctx: CanvasRenderingContext2D, line: Pt[], r: Rand, st: number, hedge: boolean): void {
  if (line.length < 2) return;
  const wd = 0.6 + 0.9 * st;
  let k = 0;
  while (k < line.length - 1) {
    const n = r.int(2, 6);
    const seg = line.slice(k, Math.min(line.length, k + n + 1));
    k += n + (r.chance(0.3) ? 1 : 0);
    if (seg.length < 2 || r.chance(0.12)) continue;
    if (hedge) {
      brushBand(ctx, seg.map(([a, b]) => [a, b - wd * 0.3] as Pt), () => wd * 1.5, mix(r.pick(['#3E5234', '#4C5838', '#5A4A36']), HAZE, 0.4 * (1 - st)), 0.55 + 0.25 * st, r, { layers: 2, amp: 0.1 });
    } else {
      brushBand(ctx, seg.map(([a, b]) => [a + 0.4, b + wd * 0.7] as Pt), () => wd * 1.1, '#2F3A2C', 0.16 + 0.14 * st, r, { layers: 1 });
      brushBand(ctx, seg, () => wd * 0.8, mix('#ABA696', HAZE, 0.4 * (1 - st)), 0.4 + 0.25 * st, r, { layers: 2, amp: 0.03 });
    }
  }
  if (r.chance(0.35)) {
    const [bx, by] = line[r.int(0, line.length - 1)]!;
    const rr = (1.6 + 3 * st) * r.range(0.6, 1.3);
    dab(ctx, bx, by - rr * 0.4, rr * 1.3, rr * 0.75, mix(r.pick(['#3E5234', '#5A4A3A', '#4C5838']), HAZE, 0.35 * (1 - st)), 0.75, r, 3);
  }
}


/** a vertex of a field's outline in its farm's frame: its place, and the label of the edge leaving it (the seed on the
 *  other side of that edge, or -1 for the farm's own boundary) */
interface V {
  p: number;
  q: number;
  l: number;
}

/** clip a convex polygon to the half-plane n . v <= c; the edge the cut makes takes `lab` */
function clipPoly(poly: V[], nx: number, ny: number, c: number, lab: number): V[] {
  const out: V[] = [];
  const n = poly.length;
  for (let k = 0; k < n; k++) {
    const A = poly[k]!;
    const B = poly[(k + 1) % n]!;
    const da = nx * A.p + ny * A.q - c;
    const db = nx * B.p + ny * B.q - c;
    const ina = da <= 0;
    const inb = db <= 0;
    if (ina) out.push(A);
    if (ina !== inb) {
      const t = da / (da - db);
      out.push({ p: A.p + (B.p - A.p) * t, q: A.q + (B.q - A.q) * t, l: ina ? lab : A.l });
    }
  }
  return out;
}

/** one farm's way of laying out its fields */
export interface Layout {
  ang: number;
  sp: number;
  sq: number;
}

export function layoutFor(r: Rand): Layout {
  const k = r.next();
  if (k < 0.34) return { ang: r.range(-0.5, 0.5), sp: r.range(80, 130), sq: r.range(36, 60) };
  if (k < 0.52) return { ang: r.range(-0.18, 0.18), sp: r.range(150, 240), sq: r.range(13, 20) };
  if (k < 0.7) return { ang: r.sign() * r.range(0.95, 1.35), sp: r.range(48, 90), sq: r.range(12, 19) };
  if (k < 0.88) {
    const s = r.range(130, 210);
    return { ang: r.range(0.6, 1.2) * r.sign(), sp: s, sq: s * r.range(0.7, 1) };
  }
  return { ang: r.range(-0.9, 0.9), sp: r.range(42, 62), sq: r.range(28, 42) };
}

/** the depth of the slope in perspective: fields near the skyline are foreshortened, so equal steps of the farm's
 *  depth are short in y up there and long near the cliff */
const WH = 200;
const WEXP = 0.72;

const nz = makeNoise2D(5207);
const nd = makeNoise2D(5213);
const nh = makeNoise2D(5211);

/** a farm to lay out between two skylines: x from fx0 to x1, the slope between top(x) and bottom(x) */
export interface FarmSpec {
  fx0: number;
  x1: number;
  lay: Layout;
  /** the farm's depth range on the slope (0 … WH, in its perspective measure) */
  w0: number;
  w1: number;
  top: (x: number) => number;
  bottom: (x: number) => number;
  /** a field whose middle is here is not painted */
  skip: (cx: number, cy: number) => boolean;
  seed: number;
  seedOf: (k: number, i: number) => number;
  /** a tone the fields are cooled and dimmed toward (the lee shore's light), and how far */
  tone?: string;
  toneA?: number;
  /** how much firmer its walls are drawn (a share of the slope's depth added to their strength) */
  wall?: number;
}

/** a farm's fields, as marks (each its own extent, so a tile paints only the ones it reaches) */
export function farmMarks(sp: FarmSpec): Mark[] {
  const out: Mark[] = [];
  const { lay, top, bottom, fx0, x1, w0, w1, seedOf } = sp;
  const pos = new Rand(sp.seed * 13 + 7);
  const rr = new Rand(seedOf(21, sp.seed));
  const fno = sp.seed + 1;
  // (the region is cut wider than the farm, and the fields at its edges left rough or out: no straight side)
  const M = 150;
  const x0 = fx0 - M;
  const A = x1 - fx0 + 2 * M;
  const rw0 = Math.max(0.5, w0 - 40);
  const rw1 = Math.min(WH, w1 + 40);
  const c = Math.cos(lay.ang);
  const sn = Math.sin(lay.ang);
  const toPQ = (a: number, b: number): [number, number] => [(a * c + b * sn) / lay.sp, (-a * sn + b * c) / lay.sq];
  // the farm's region in its frame (a tilted rectangle), its edges labelled -1
  const quad = [toPQ(0, rw0), toPQ(A, rw0), toPQ(A, rw1), toPQ(0, rw1)];
  const pmin = Math.min(...quad.map((v) => v[0]));
  const pmax = Math.max(...quad.map((v) => v[0]));
  const qmin = Math.min(...quad.map((v) => v[1]));
  const qmax = Math.max(...quad.map((v) => v[1]));
  // its seeds: scattered points, each with its own room (some fields large, some small), none too close
  const seeds: { p: number; q: number; r: number }[] = [];
  const inside = (p: number, q: number): boolean => {
    const a = p * lay.sp * c - q * lay.sq * sn;
    const b = p * lay.sp * sn + q * lay.sq * c;
    return a > 0 && a < A && b > rw0 && b < rw1;
  };
  for (let tries = 0; tries < 900 && seeds.length < 70; tries++) {
    const p = rr.range(pmin, pmax);
    const q = rr.range(qmin, qmax);
    if (!inside(p, q)) continue;
    const room = rr.chance(0.18) ? rr.range(1.3, 1.9) : rr.range(0.6, 1.15);
    if (seeds.some((s) => Math.hypot(s.p - p, s.q - q) < 0.48 * (s.r + room))) continue;
    seeds.push({ p, q, r: room });
  }
  // each seed's field: the region cut by the bisector to every near neighbour
  const cells = seeds.map((s, i) => {
    let poly: V[] = quad.map((v) => ({ p: v[0], q: v[1], l: -1 }));
    for (let j = 0; j < seeds.length && poly.length > 2; j++) {
      if (j === i) continue;
      const t = seeds[j]!;
      const dx = t.p - s.p;
      const dy = t.q - s.q;
      if (dx * dx + dy * dy > 16) continue;
      poly = clipPoly(poly, dx, dy, (t.p * t.p + t.q * t.q - s.p * s.p - s.q * s.q) / 2, j);
    }
    return poly;
  });
  // the world's point for a point of the frame: the farm's own slope, bent a little by hand
  const toWorld = (p: number, q: number): Pt => {
    let a = p * lay.sp * c - q * lay.sq * sn;
    let b = p * lay.sp * sn + q * lay.sq * c;
    a += 5 * (nd(a * 0.021 + fno, b * 0.017) - 0.5);
    b += 4 * (nd(a * 0.019, b * 0.023 + fno * 1.7) - 0.5);
    const u = clamp(b, 1, WH) / WH;
    const xw = x0 + a;
    const t = top(xw);
    return [xw, t + Math.pow(u, 1 / WEXP) * (bottom(xw) - t)];
  };
  const edge = (A0: V, B0: V): Pt[] => {
    const L = Math.hypot((B0.p - A0.p) * lay.sp, (B0.q - A0.q) * lay.sq);
    const m = Math.max(1, Math.ceil(L / 11));
    const pts: Pt[] = [];
    for (let k = 0; k <= m; k++) pts.push(toWorld(A0.p + ((B0.p - A0.p) * k) / m, A0.q + ((B0.q - A0.q) * k) / m));
    return pts;
  };
  const taken: string[] = [];
  const kept: boolean[] = [];
  cells.forEach((poly, i) => {
    if (poly.length < 3) return;
    const line: Pt[] = [];
    const walls: { pts: Pt[]; lab: number }[] = [];
    for (let k = 0; k < poly.length; k++) {
      const e = edge(poly[k]!, poly[(k + 1) % poly.length]!);
      line.push(...e.slice(0, -1));
      walls.push({ pts: e, lab: poly[k]!.l });
    }
    let cx = 0;
    let cy = 0;
    let xa = 1e9;
    let xb = -1e9;
    let ya = 1e9;
    let yb = -1e9;
    for (const [px, py] of line) {
      cx += px;
      cy += py;
      xa = Math.min(xa, px);
      xb = Math.max(xb, px);
      ya = Math.min(ya, py);
      yb = Math.max(yb, py);
    }
    cx /= line.length;
    cy /= line.length;
    const h = yb - ya;
    // (a field whose middle is a town's, or off the land, is not painted: the slope runs on round it)
    if (sp.skip(cx, cy) || cy > bottom(cx) - 2 || cy < top(cx) || h < 2 || xb - xa < 4) return;
    // how far inside its farm this field lies: the farm's ends and its upper and lower sides thin out
    const sd = seeds[i]!;
    const sa = sd.p * lay.sp * c - sd.q * lay.sq * sn - M;
    const sb = sd.p * lay.sp * sn + sd.q * lay.sq * c;
    const jit = 0.5 + 0.5 * pos.next();
    const inner = Math.min(Math.min(sa, x1 - fx0 - sa) / 90, Math.min(sb - w0, w1 - sb) / 26);
    if (inner < -0.15 * jit) return;
    const poly2 = flat(line);
    const seed = seedOf(2, sp.seed * 1000 + i);
    const rough = pos.chance(0.2 + 0.7 * clamp(0.9 - inner, 0, 1)) || nz(cx * 0.004, 3.1) > 0.78;
    let col = pick(pos);
    for (let tr = 0; tr < 4 && taken.includes(col); tr++) col = pick(pos);
    taken[i] = col;
    kept[i] = true;
    const hedge = nh(cx * 0.004, 0.3) > 0.32;
    const slant = Math.tan(lay.ang) * 0.3;
    const st = clamp((cy - top(cx)) / Math.max(20, bottom(cx) - top(cx)), 0, 1);
    let c0 = mix(rough ? mix(col, '#8E7A4E', 0.5) : col, HAZE, 0.48 * (1 - st) * (1 - st));
    if (sp.tone) c0 = mix(c0, sp.tone, sp.toneA ?? 0.3);
    const F: FieldCtx = { poly2, xa, xb, ya, yb, cx, cy, h, st, c0, col, rough, seed, slant, hedge };
    // (a field is three marks, each a short slice: its wash and modelling, its grass and crop strokes, its walls and life)
    out.push({ x0: xa - 12, x1: xb + 12, paint: (ctx) => paintFieldBase(ctx, F) });
    out.push({ x0: xa - 12, x1: xb + 12, paint: (ctx) => paintFieldTexture(ctx, F, 0) });
    out.push({ x0: xa - 12, x1: xb + 12, paint: (ctx) => paintFieldTexture(ctx, F, 1) });
    out.push({
      x0: xa - 12,
      x1: xb + 12,
      paint: (ctx) => {
        const r = new Rand(seed + 5);
        // its walls: each shared side once (by the lower label), its own farm's edge now and then
        walls.forEach((w, k) => {
          if (w.pts.length < 2) return;
          if (w.lab >= 0 ? w.lab < i && kept[w.lab] : !r.chance(0.3)) return;
          // (every drawn side gets a faint broken ink line under its wall or hedge: the drawing under the wash)
          pen(ctx, w.pts, r, { color: '#3A4030', alpha: 0.16 + 0.14 * st, w: 0.35, dash: [10, 30], gap: [0.6, 2.5], wob: 0.35 });
          boundary(ctx, w.pts, new Rand(seed + 101 * (k + 1)), Math.min(1, st + (sp.wall ?? 0)), hedge || (rough && r.chance(0.5)));
          alongWall(ctx, w.pts, r, F);
        });
        sheep(ctx, F, r);
      },
    });
  });
  return out;
}


interface FieldCtx {
  poly2: number[];
  xa: number;
  xb: number;
  ya: number;
  yb: number;
  cx: number;
  cy: number;
  h: number;
  st: number;
  c0: string;
  col: string;
  rough: boolean;
  seed: number;
  slant: number;
  hedge: boolean;
}

/** a field's wash and its modelling: a lit brow at its upper left, a damp hollow at its foot, blooms of tone between */
function paintFieldBase(ctx: CanvasRenderingContext2D, F: FieldCtx): void {
  const { poly2, xa, xb, cy, h, st, c0, rough } = F;
  const r = new Rand(F.seed);
  const w = xb - xa;
  wash(ctx, poly2, c0, rough ? r.range(0.22, 0.34) : r.range(0.42, 0.66), r, 2, rough ? 0.02 : 0.014);
  ctx.save();
  tracePoly(ctx, poly2);
  ctx.clip();
  dab(ctx, xa + w * 0.28, F.ya + h * 0.22, w * 0.42, h * 0.3, mix(c0, '#FFF6DC', 0.5), 0.2, r, 3);
  dab(ctx, xb - w * 0.24, F.yb - h * 0.2, w * 0.38, h * 0.28, mix(c0, '#2A3A30', 0.45), 0.17, r, 3);
  // (a few long, faint smears along the contour: small round blooms read as blotches dotting every field)
  for (let k = 0; k < 3; k++) {
    const lit = r.chance(0.5);
    dab(ctx, xa + r.range(0.2, 0.8) * w, cy + r.range(-0.35, 0.35) * h, w * r.range(0.28, 0.5), h * r.range(0.05, 0.1), mix(c0, lit ? '#F4E8B8' : '#34443A', 0.3 + 0.2 * st), r.range(0.07, 0.13), r, 2);
  }
  ctx.restore();
}

/** whether a point is inside a polygon (flat x, y list) */
function inside(poly: number[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i]!;
    const yi = poly[i + 1]!;
    const xj = poly[j]!;
    const yj = poly[j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** a field's inside life: mown or ploughed stripes along the slope, tussocks, blades and grain */
function paintFieldTexture(ctx: CanvasRenderingContext2D, F: FieldCtx, part: 0 | 1): void {
  const { poly2, xa, xb, ya, cx, cy, h, st, c0, col, rough, slant } = F;
  const r = new Rand(F.seed + 3 + part);
  const w = xb - xa;
  const area = w * h;
  // (only the stripes and furrows are clipped to the field: the strokes are kept inside by a test, which is far cheaper)
  if (part === 0) {
    ctx.save();
    tracePoly(ctx, poly2);
    ctx.clip();
  }
  if (part === 0 && (col === '#957254' || col === '#A2683E')) {
    const m = Math.min(16, Math.max(3, Math.round(h / 3)));
    for (let f = 1; f < m; f++) {
      const ln: Pt[] = [];
      for (let xx = xa - 4; xx <= xb + 4; xx += 8) ln.push([xx, ya + (h * f) / m + (xx - cx) * slant]);
      pen(ctx, ln, r, { color: '#4A3428', alpha: 0.26, w: 0.4, dash: [6, 14], gap: [0.6, 3], wob: 0.15 });
      brush(ctx, ln.map(([a, b]) => [a, b - 0.8] as Pt), 0.5, '#D8B88A', 0.14, 0.7);
    }
  } else if (part === 0 && !rough) {
    // stripes of a mown or grazed field, alternate light and dark along the contour, each its own width
    const m = Math.min(8, Math.max(2, Math.round(h / (4.6 + 3 * st))));
    for (let f = 0; f < m; f++) {
      if (r.chance(0.35)) continue;
      const ln: Pt[] = [];
      const yy = ya + (h * (f + 0.5)) / m;
      for (let xx = xa - 4; xx <= xb + 4; xx += 10) ln.push([xx, yy + (xx - cx) * slant + 0.8 * Math.sin(xx * 0.09 + f)]);
      brush(ctx, ln, (h / m) * r.range(0.35, 0.6), mix(c0, f % 2 ? '#F2EAB8' : '#2E3E30', 0.4), r.range(0.13, 0.24), 0.6);
    }
  }
  if (part === 0) ctx.restore();
  if (part === 0 && rough) {
    const sc = 0.5 + 0.35 * st;
    for (let k = 0; k < 2; k++) heathDrift(ctx, cx + r.gauss() * w * 0.18, cy + r.gauss() * h * 0.15, w * 0.2, h * 0.16, r.pick(['#B8693C', '#A8582E', '#C9A65A', '#8A6260', '#7A8A4A', '#9C8A50']), r, Math.round(16 + 16 * sc), sc);
    if (r.chance(0.4)) outcrop(ctx, cx + r.gauss() * w * 0.15, cy + r.gauss() * h * 0.12, 0.45 + 0.4 * st, r);
  }
  // tussocks and blades, denser the nearer and the rougher
  // (low tufts leaning along the slope, faint: upright blades read as rain falling on the fields)
  const n = Math.round(clamp(area / (rough ? 120 : 190), 5, 34) * (0.7 + 0.6 * st));
  for (let j = 0; j < n; j++) {
    const px = xa + r.next() * w;
    const py = cy + r.range(-0.5, 0.5) * h;
    if (!inside(poly2, px, py)) continue;
    const dk = r.chance(0.5);
    const L = (rough ? 3.4 : 2.4) * (0.7 + st) * r.range(0.7, 1.3);
    brush(ctx, [[px, py], [px + L * r.range(0.6, 1.1), py - L * r.range(0.2, 0.4)]], 0.6 + 0.5 * st, mix(c0, dk ? '#2A3622' : '#F2E8A8', 0.6), r.range(0.18, 0.3), 0.85);
    if (rough && j % 4 === 0) dab(ctx, px, py + 0.4, L * 1.2, L * 0.4, mix(c0, '#6A5A36', 0.5), 0.3, r, 2);
  }
  if (part === 1) {
    const ns = Math.round(clamp(area / 12, 14, 160));
    for (let j = 0; j < ns; j++) {
      const px = xa + r.next() * w;
      const py = ya + r.next() * h;
      if (!inside(poly2, px, py)) continue;
      ctx.fillStyle = r.chance(0.35) ? `rgba(255,246,220,${(0.2 * r.range(0.5, 1)).toFixed(2)})` : `rgba(42,50,40,${(0.22 * r.range(0.5, 1)).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, (0.2 + 0.2 * st) * r.range(0.8, 1.6), 0.2 + 0.2 * st, r.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** along a wall: gorse and an odd thorn or ash standing on it, a stone or two fallen */
function alongWall(ctx: CanvasRenderingContext2D, pts: Pt[], r: Rand, F: FieldCtx): void {
  const sc = 0.45 + 0.6 * F.st;
  for (let k = 1; k < pts.length - 1; k++) {
    if (!r.chance(0.16)) continue;
    const [x, y] = pts[k]!;
    const q = r.next();
    if (q < 0.5) gorse(ctx, x, y - 0.5, r.range(1.8, 3.6) * sc, r);
    else if (q < 0.7) paintTree(ctx, x, y, sc * r.range(0.3, 0.5), r, r.pick<'thorn' | 'sycamore'>(['thorn', 'sycamore']));
    else dab(ctx, x + r.range(-1, 1), y + 0.5, r.range(0.8, 1.6) * sc, r.range(0.5, 0.9) * sc, '#B8B2A0', 0.8, r, 1);
  }
}

/** sheep: tiny pale dabs with a dark head, a few in some of the fields */
function sheep(ctx: CanvasRenderingContext2D, F: FieldCtx, r: Rand): void {
  if (F.h < 8 || !r.chance(0.5)) return;
  const sc = 0.5 + 0.7 * F.st;
  const n = r.int(1, 4);
  const bx = F.xa + r.range(0.2, 0.8) * (F.xb - F.xa);
  const by = F.cy + r.range(-0.2, 0.3) * F.h;
  for (let k = 0; k < n; k++) {
    const x = bx + r.range(-8, 8) * sc;
    const y = by + r.range(-2, 2) * sc;
    dab(ctx, x, y + 0.5, 1.5 * sc, 0.6 * sc, '#2A3228', 0.3, r, 1);
    dab(ctx, x, y, 1.3 * sc, 0.9 * sc, '#F2EEE2', 0.92, r, 1);
    dab(ctx, x - 1.4 * sc, y - 0.2 * sc, 0.5 * sc, 0.45 * sc, '#3A342E', 0.85, r, 1);
  }
}

/** the farms along the coast: each its own length, its own layout, the rough ground between them */
export function fieldMarks(seedOf: (k: number, i: number) => number): Mark[] {
  const out: Mark[] = [];
  const pos = new Rand(5203);
  let farmNo = 0;
  let x = LAND_X0 + pos.range(0, 160);
  while (x < LAND_X1) {
    const len = pos.range(380, 920);
    const fx0 = x;
    const x1 = Math.min(LAND_X1, x + len);
    // the rough ground between farms: moor, bracken and open grazing, 60 to 380 across
    x = x1 + pos.range(60, 380);
    const mx = (fx0 + x1) / 2;
    if (farmAt(mx) < 0.4 || landAt(mx) < 0.6 || pos.chance(0.14)) continue;
    // (closes smaller than a farm's whole slope would give: the land is a patchwork, not a few great pieces)
    const l0 = layoutFor(pos);
    const lay = { ang: l0.ang, sp: l0.sp * 0.72, sq: l0.sq * 0.8 };
    const w0 = WH * Math.pow(pos.range(0.03, 0.2), WEXP);
    const w1 = WH * Math.pow(pos.range(0.78, 0.97), WEXP);
    out.push(
      ...farmMarks({
        fx0,
        x1,
        lay,
        w0,
        w1,
        top: topY,
        bottom: cliffY,
        skip: (cx, cy) => inTownFoot(cx, cy, 6) || landAt(cx) < 0.6,
        seed: farmNo++,
        seedOf,
      }),
    );
  }
  return out;
}

/**
 * The lee shore's farms: fewer and smaller than the farmland ahead, on the lower slopes with the moor above and
 * between them, rougher (many plots left to bracken and rush), their colours cooled and dimmed toward the shore's
 * light. Like the sister demos' hills, a patchwork of walled closes with the moor breaking in.
 */
export function leeFarmMarks(seedOf: (k: number, i: number) => number): Mark[] {
  const out: Mark[] = [];
  const pos = new Rand(5223);
  let farmNo = 100;
  let x = LAND_X0 + pos.range(40, 200);
  const xEnd = HOME_SPAN.west - 60;
  while (x < xEnd) {
    const fx0 = x;
    const x1 = Math.min(xEnd, x + pos.range(300, 720));
    x = x1 + pos.range(50, 240);
    if (pos.chance(0.08)) continue;
    out.push(
      ...farmMarks({
        fx0,
        x1,
        // (small, rough closes: no long strips running the slope's whole height, the lee land is tall)
        lay: pos.chance(0.25) ? { ang: pos.range(-0.5, 0.5), sp: pos.range(40, 62), sq: pos.range(16, 24) } : { ang: pos.range(-0.5, 0.5), sp: pos.range(56, 110), sq: pos.range(15, 26) },
        w0: WH * Math.pow(pos.range(0.1, 0.36), WEXP),
        w1: WH * Math.pow(pos.range(0.8, 0.96), WEXP),
        top: topY,
        bottom: cliffY,
        skip: (cx, cy) => landAt(cx) < 0.6 || cy > cliffY(cx) - 8,
        seed: farmNo++,
        seedOf,
        tone: '#46504A',
        toneA: 0.16,
        wall: 0.3,
      }),
    );
  }
  return out;
}

/**
 * The ground between and under the farms: rough pasture with its own life, in small patches of tussocks and blades
 * lit on the upper left, damp darker hollows, bare turf, a gorse bush or a ewe now and then. Laid under the fields so
 * the land between farms is never a flat wash.
 */
export function groundMarks(seedOf: (k: number, i: number) => number): Mark[] {
  const out: Mark[] = [];
  const pos = new Rand(5233);
  let i = 0;
  for (let x = LAND_X0; x < LAND_X1; x += pos.range(10, 22)) {
    if (landAt(x) < 0.5 || rockAt(x) > 0.85) continue;
    const span = cliffY(x) - topY(x);
    if (span < 20) continue;
    for (let q = 0; q < 2; q++) {
      const y = topY(x) + 3 + (span - 6) * Math.pow(pos.next(), 0.85);
      if (inTownFoot(x, y, 6)) continue;
      const st = clamp((y - topY(x)) / Math.max(10, span), 0, 1);
      const seed = seedOf(31, i++);
      const w = pos.range(16, 40) * (0.6 + 0.8 * st);
      out.push({
        x0: x - w - 6,
        x1: x + w + 6,
        paint: (ctx) => {
          const r = new Rand(seed);
          const hz = 0.45 * (1 - st);
          dab(ctx, x - w * 0.2, y - 1, w * 0.8, (2 + 3 * st) * 1.4, mix('#E8E0A0', HAZE, hz), 0.16, r, 3);
          dab(ctx, x + w * 0.3, y + 2 + 2 * st, w * 0.7, (1.6 + 2.4 * st) * 1.3, mix('#3A4A30', HAZE, hz), 0.15, r, 3);
          const n = Math.round(9 + 12 * st);
          for (let k = 0; k < n; k++) {
            const px = x + r.gauss() * w * 0.5;
            const py = y + r.gauss() * (2 + 3 * st);
            const dk = r.chance(0.5);
            const L = (1.6 + 2 * st) * r.range(0.7, 1.4);
            brush(ctx, [[px, py], [px + r.range(0.3, 1.5), py - L]], 0.6 + 0.5 * st, mix(dk ? '#3E5030' : '#D8D08C', HAZE, hz), r.range(0.3, 0.5), 0.85);
          }
          if (r.chance(0.12)) gorse(ctx, x + r.gauss() * w * 0.4, y, r.range(2, 4.4) * (0.5 + st), r);
          else if (r.chance(0.08)) dab(ctx, x + r.gauss() * w * 0.4, y, 1.2 * (0.5 + st), 0.9 * (0.5 + st), '#F2EEE2', 0.9, r, 1);
        },
      });
    }
  }
  return out;
}

/** a layout for the farm on home's east shoulder (its slope is far taller on the page than the coast's: cells are cut to suit) */
export const shoulderLayout = (r: Rand): Layout => (r.chance(0.35) ? { ang: r.range(-0.2, 0.2), sp: r.range(110, 150), sq: r.range(18, 24) } : { ang: r.range(-0.3, 0.3), sp: r.range(50, 85), sq: r.range(9, 15) });
export { WEXP, WH };
