/**
 * Lightning: a boat whose industry lost 20% or more in the month the play carries the timeline into is struck.
 *
 * One strike, on its own clock (wall time, so it is seen at any speed; about 1.4 s in all):
 *  - the bolt: a forked channel from the cloud base down to the masthead, found by repeated midpoint displacement
 *    (irregular at every scale, never a regular zigzag), with two or three side branches that die in the air; painted
 *    as a wide cool glow, a pale body and a white core, its width wandering along it; it flickers as lightning does
 *    (a first stroke, a dip, a return stroke) and is gone in about 0.4 s;
 *  - the flash: the light it throws lifts the sky and the sea round it and the cloud it came from (after the grade);
 *  - at the masthead: sparks thrown out and falling, then a puff of smoke drifting off downwind;
 *  - the boat (fleet.ts) heels over from the blow and comes back on its own spring, and its sail shows scorched and
 *    torn for a few seconds before it fades back to the boat's own condition.
 * Everything here is a few strokes a frame; the paths are seeded by the boat and the month, so a strike is the same
 * whenever it is replayed.
 */
import { Rand, clamp } from '../../scene/prng';
import { HORIZON } from './geom';
import { ribbon } from './boatInk';

type Pt = [number, number];

export interface Strike {
  /** when it lands (wall seconds) */
  t0: number;
  seed: number;
  /** which way the boat is knocked (+1 / -1) */
  side: 1 | -1;
  /** the bolt's top, relative to the masthead, in units of the boat's scale */
  topDx: number;
  /** how quickly its bolt comes and goes (1 alone; shorter in a volley, so fewer shine at once) */
  pace: number;
}

/** the bolt's brightness at age a (s): a first stroke, a dip, a return stroke, gone by 0.42 s */
export function boltLight(a: number): number {
  if (a < 0 || a > 0.42) return 0;
  const first = a < 0.12 ? (a < 0.015 ? a / 0.015 : a < 0.08 ? 1 : Math.max(0.2, 1 - (a - 0.08) / 0.04)) : 0;
  const second = 0.95 * Math.exp(-(((a - 0.15) / 0.03) ** 2));
  const tail = a > 0.18 ? 0.4 * clamp(1 - (a - 0.18) / 0.24, 0, 1) : 0;
  return clamp(Math.max(first, second, tail), 0, 1);
}

/** the heel the blow gives the boat at age a (radians, before its side): a quick knock, then its own spring settling */
export function strikeHeel(a: number): number {
  if (a < 0 || a > 1.8) return 0;
  return 0.15 * (1 - Math.exp(-a / 0.03)) * Math.exp(-a / 0.4) * Math.cos((2 * Math.PI * (a - 0.08)) / 0.7);
}

/** how much the sail shows scorched and torn at age a: at once, for three seconds, then fading over a second and a half */
export function scorch(a: number): number {
  if (a < 0.02) return 0;
  if (a < 3.2) return 1;
  return clamp(1 - (a - 3.2) / 1.6, 0, 1);
}

/** the channel: midpoint displacement between two points (irregular at every scale) */
function channel(p0: Pt, p1: Pt, rnd: Rand, levels: number, rough: number): Pt[] {
  let pts: Pt[] = [p0, p1];
  let amp = rough;
  for (let l = 0; l < levels; l++) {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const d = rnd.gauss() * amp * len;
      out.push(a, [(a[0] + b[0]) / 2 - (dy / len) * d, (a[1] + b[1]) / 2 + (dx / len) * d]);
    }
    out.push(pts[pts.length - 1]!);
    pts = out;
    amp *= 0.58;
  }
  return pts;
}

interface Bolt {
  /** the channel and its branches in the bolt's own frame: x across (in units of its length), y along it (0 top, 1 masthead) */
  main: Pt[];
  branches: Pt[][];
}

const cache = new Map<number, Bolt>();

/** the bolt's shape for a strike (found once, so it holds its shape while the masthead it ends on rides the swell) */
function boltShape(st: Strike): Bolt {
  const hit = cache.get(st.seed);
  if (hit) return hit;
  const rnd = new Rand(st.seed);
  const main = channel([0, 0], [0, 1], rnd, 7, 0.16);
  const branches: Pt[][] = [];
  const nb = rnd.int(2, 3);
  for (let k = 0; k < nb; k++) {
    const i = Math.floor(main.length * rnd.range(0.15, 0.62));
    const a = main[i]!;
    const L = (1 - a[1]) * rnd.range(0.25, 0.45);
    const ang = Math.PI / 2 + rnd.sign() * rnd.range(0.35, 0.85);
    branches.push(channel(a, [a[0] + Math.cos(ang) * L, a[1] + Math.sin(ang) * L], rnd, 5, 0.22));
  }
  const b = { main, branches };
  if (cache.size > 300) cache.clear();
  cache.set(st.seed, b);
  return b;
}

/** the bolt laid between its top (the cloud base) and the masthead */
function boltFor(st: Strike, mx: number, my: number, s: number): { main: Pt[]; branches: Pt[][] } {
  const sh = boltShape(st);
  const top: Pt = boltTop(st, mx, s);
  const dx = mx - top[0];
  const dy = my - top[1];
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const map = (p: Pt): Pt => [top[0] + dx * p[1] + px * p[0] * len, top[1] + dy * p[1] + py * p[0] * len];
  return { main: sh.main.map(map), branches: sh.branches.map((b) => b.map(map)) };
}

/** the picture's top (world y) and the zoom (css px per world px), set by the scene each frame: a strike's storm cell
 *  hangs where the reader can see it */
const sky = { top: -Infinity, ppw: 1 };
export function setBoltSky(top: number, pxPerWorld: number): void {
  sky.top = top;
  sky.ppw = Math.max(0.2, pxPerWorld);
}

/** where the bolt leaves its cloud: the dark base of the storm cell that gathers over the struck boat (fleet.ts
 *  drawStormCells), high over the boat but never above the picture's top: the cell hangs inside the picture.
 *  (2026-11-28, the owner: "the lightning doesnt strike from the clouds it strikes from the middle of the sky"; a
 *  fixed height left it in open sky when the camera pulled back, and above the frame across the hills when it was close.) */
export function boltTop(st: Strike, mx: number, s: number): Pt {
  const y = Math.max(sky.top + 70 / sky.ppw, HORIZON - 230 * s) - (st.seed % 7) * 3 * s;
  return [mx + st.topDx * s * 40, y];
}

/** how much of a strike's storm cell shows at the strike's age a (s): it gathers over the 0.35 s before the bolt,
 *  hangs while it flickers, and thins away after */
export function cellAlpha(a: number): number {
  if (a < -0.35 || a > 2.2) return 0;
  const k = (x: number): number => x * x * (3 - 2 * x);
  return a < 0 ? k((a + 0.35) / 0.35) : a < 0.9 ? 1 : 1 - k((a - 0.9) / 1.3);
}

const flat = (pts: Pt[]): number[] => {
  const o: number[] = [];
  for (const p of pts) o.push(p[0], p[1]);
  return o;
};

/** paint a strike's bolt at age a (world units; the boat's scale s sets its width) */
export function drawBolt(ctx: CanvasRenderingContext2D, st: Strike, a: number, mx: number, my: number, s: number): void {
  const L = boltLight(a / st.pace);
  if (L < 0.02) return;
  const b = boltFor(st, mx, my, s);
  const w = Math.max(0.6, s);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // the glow, the body and the core; the branches fainter and thinner
  const pass = (pts: Pt[], k: number): void => {
    const f = flat(pts);
    ctx.fillStyle = `rgba(150,170,255,${0.07 * L * k})`;
    ribbon(ctx, f, 18 * w * k, 0.5, 0.25);
    ctx.fillStyle = `rgba(170,190,255,${0.16 * L * k})`;
    ribbon(ctx, f, 8 * w * k, 0.5, 0.3);
    ctx.fillStyle = `rgba(215,225,255,${0.45 * L * k})`;
    ribbon(ctx, f, 3.4 * w * k, 0.4, 0.35);
    ctx.fillStyle = `rgba(255,255,250,${0.95 * L})`;
    ribbon(ctx, f, 1.3 * w * k, 0.3, 0.4);
  };
  for (const br of b.branches) pass(br, 0.55);
  pass(b.main, 1);
  ctx.restore();
}

/** sparks thrown from the masthead and falling, and a puff of smoke drifting off downwind (world units) */
export function drawEmbers(ctx: CanvasRenderingContext2D, st: Strike, a: number, mx: number, my: number, s: number, wind: number): void {
  if (a < 0 || a > 2.2) return;
  const rnd = new Rand(st.seed + 9);
  // sparks: ballistic, orange to dark, gone in 0.7 s
  if (a < 0.7) {
    for (let k = 0; k < 12; k++) {
      const ang = rnd.range(-Math.PI, 0) + rnd.range(-0.3, 0.3);
      const v = rnd.range(14, 38) * s;
      const life = rnd.range(0.35, 0.7);
      if (a > life) continue;
      const x = mx + Math.cos(ang) * v * a + wind * 10 * s * a;
      const y = my + Math.sin(ang) * v * a + 60 * s * a * a;
      const f = 1 - a / life;
      ctx.fillStyle = `rgba(255,${Math.round(150 + 90 * f)},${Math.round(60 + 120 * f)},${0.9 * f})`;
      ctx.beginPath();
      ctx.arc(x, y, (0.5 + 0.5 * f) * Math.max(0.7, s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // smoke: a few soft puffs rising, swelling and leaning away downwind, thinning as they go
  if (a > 0.05) {
    for (let k = 0; k < 5; k++) {
      const ak = a - 0.05 - k * 0.1;
      if (ak < 0 || ak > 2) continue;
      const u = ak / 2;
      const x = mx + (6 + 34 * wind) * s * u * (1 + k * 0.15) + rnd.range(-2, 2) * s;
      const y = my - 18 * s * Math.sqrt(u) - k * 1.2 * s;
      const r = (3 + 12 * u) * s;
      const al = 0.32 * (1 - u) * Math.min(1, ak * 5);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(78,74,72,${al})`);
      g.addColorStop(0.6, `rgba(90,86,84,${al * 0.5})`);
      g.addColorStop(1, 'rgba(90,86,84,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
}

/** the scorch and the hole burnt in the sail near its head (boat-local units, inside the rig's transform) */
export function drawScorch(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, k: number, ember: number, seed: number): void {
  if (k < 0.01) return;
  const rnd = new Rand(seed + 3);
  ctx.save();
  ctx.globalAlpha = k;
  // the brown scorch spreading round the hole
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6);
  g.addColorStop(0, 'rgba(40,26,18,0.9)');
  g.addColorStop(0.45, 'rgba(90,56,30,0.55)');
  g.addColorStop(1, 'rgba(120,80,40,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 1.6, r * 1.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // the hole: a ragged gap with the dark sea showing through, a charred rim and a thin ink edge. Each outline is a low,
  // lumpy wave plus a little per-spoke tear, traced through the spoke midpoints so it is soft-cornered, not a polygon.
  const n = 18;
  const f1 = rnd.range(0, 6.28);
  const f2 = rnd.range(0, 6.28);
  const ragged = (scale: number, tear: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const w = 1 + 0.22 * Math.sin(2 * t + f1) + 0.14 * Math.sin(3 * t + f2);
      const rr = r * 0.58 * scale * w * rnd.range(1 - tear, 1 + tear * 0.6);
      out.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr * 0.85]);
    }
    return out;
  };
  const trace = (pts: [number, number][]): void => {
    ctx.beginPath();
    ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
    }
    ctx.closePath();
  };
  // the charred cloth round the gap: two loose brown washes, each a little larger and more torn than the hole
  ctx.fillStyle = 'rgba(70,44,24,0.42)';
  trace(ragged(1.5, 0.22));
  ctx.fill();
  ctx.fillStyle = 'rgba(48,30,18,0.55)';
  trace(ragged(1.22, 0.16));
  ctx.fill();
  // the gap itself, with the dark sea showing through, and a fine ink edge
  const hole = ragged(1, 0.12);
  const hg = ctx.createRadialGradient(cx - r * 0.15, cy - r * 0.2, 0, cx, cy, r * 0.75);
  hg.addColorStop(0, 'rgba(62,74,82,0.92)');
  hg.addColorStop(1, 'rgba(34,32,34,0.95)');
  ctx.fillStyle = hg;
  trace(hole);
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(30,20,16,0.8)';
  ctx.lineWidth = Math.max(0.6, r * 0.05);
  ctx.stroke();
  // embers still glowing in the rim, for the first moments
  if (ember > 0.01) {
    for (let i = 0; i < 6; i++) {
      const t = rnd.range(0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,${Math.round(rnd.range(120, 190))},60,${0.85 * ember})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(t) * r * 0.66, cy + Math.sin(t) * r * 0.56, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** a flash in the picture: where (world), how bright, and the boat's scale */
export interface Flash {
  x: number;
  y: number;
  topX: number;
  topY: number;
  s: number;
  k: number;
}

/**
 * The light the bolts throw, over everything (after the grade): a glow round each masthead and where each bolt left
 * the cloud, and a lift of the whole picture that is capped, so a volley flickers rather than whites out.
 */
export function drawFlashes(ctx: CanvasRenderingContext2D, flashes: Flash[], view: { x0: number; x1: number; y0: number; y1: number }): void {
  if (!flashes.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  let total = 0;
  for (const f of flashes) {
    total += f.k;
    const r1 = 90 * Math.max(0.5, f.s);
    const g1 = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r1);
    g1.addColorStop(0, `rgba(210,220,255,${0.32 * f.k})`);
    g1.addColorStop(1, 'rgba(210,220,255,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(f.x - r1, f.y - r1, r1 * 2, r1 * 2);
    const r2 = 220 * Math.max(0.5, f.s);
    const g2 = ctx.createRadialGradient(f.topX, f.topY, 0, f.topX, f.topY, r2);
    g2.addColorStop(0, `rgba(200,210,240,${0.28 * f.k})`);
    g2.addColorStop(1, 'rgba(200,210,240,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(f.topX - r2, f.topY - r2, r2 * 2, r2 * 2);
  }
  const lift = Math.min(0.16, total * 0.07);
  if (lift > 0.005) {
    ctx.fillStyle = `rgba(200,212,236,${lift})`;
    ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  }
  ctx.restore();
}
