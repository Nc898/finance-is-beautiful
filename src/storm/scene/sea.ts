/**
 * The sea. Two parts:
 *  - SeaWash: the sea as a watercolor, painted once into a tile that repeats along the course (its strokes wrap round
 *    its ends, so no seam shows): a pewter wash graded from the pale horizon to deep slate in front, long dragged bands
 *    of darker and lifted-out colour spaced by perspective, cat's-paw patches where the wind darkens the water; and
 *    the silver of the sky lying on it under the low sun, a sprite that stays under the sun as the view moves;
 *  - (One direction: the wind, the swell and the marks all come from the right and flow left, toward the boats; the marks
 *    are placed in mirrored space, u = -x, so the shore logic below reads as before: a mark drifts toward +u.)
 *  - SeaMarks: the water's life, per frame: a pool of small painted brush-mark sprites (long swell streaks, lifted
 *    pale strokes, chop, whitecaps and breaking crests) that drift with the wind and heave with the swell. Drift is an
 *    integral of the wind (so a change of weather only ever changes the rate), the heave is a sum of travelling
 *    waves that the boats ride too (swellAt), and whitecaps fade in with the storm.
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { makeCanvas, toGpu } from './cpu';
import { artKey, keepValue, restoreValue } from './artCache';
import { HORIZON, PAINT, depthScale } from './geom';
import { granulate, ribbon, spriteCtx } from './boatInk';
import { archLine, brushBand, brushProfile, bloom } from './paintkit';
import type { Env } from './env';

/* ------------------------------------------------------------------ the swell */

/**
 * the surface's height (world px, up is negative) at a point and time: a few travelling waves, longer and lower far
 * away. The boats and the marks both read this, so a boat rises on the swell the brush marks are riding.
 */
export function swellAt(x: number, y: number, t: number, env: Env): number {
  const sc = depthScale(y);
  const a = (1.1 + 4.2 * (env.swell - 1)) * sc;
  const w1 = Math.sin(x * 0.011 + t * 0.9 + y * 0.004);
  const w2 = Math.sin(x * 0.019 + t * 1.37 - y * 0.011 + 1.7);
  const w3 = Math.sin(x * 0.006 + t * 0.55 + y * 0.002 + 4.1);
  return -a * (0.55 * w1 + 0.3 * w2 + 0.6 * w3);
}
/** the slope of the surface along x (radians-ish): boats pitch with it */
export function swellSlope(x: number, y: number, t: number, env: Env): number {
  return (swellAt(x + 6, y, t, env) - swellAt(x - 6, y, t, env)) / 12;
}

/* ------------------------------------------------------------------ the painted wash */

const SEA_STOPS: [number, string, number][] = [
  [HORIZON, '#D9DDD6', 0.72],
  [HORIZON + 50, '#B4C1C3', 0.8],
  [HORIZON + 200, '#8FA6AC', 0.86],
  [HORIZON + 380, '#6A8791', 0.9],
  [PAINT.y1, '#456571', 0.96],
];

/** the wrapped copies of a stroke from x0 to x1 in a tile of period P (itself, and once more past either end) */
const wraps = (x0: number, x1: number, P: number): number[] => {
  const o = [0];
  if (x0 < WM) o.push(P);
  if (x1 > P - WM) o.push(-P);
  return o;
};
/** the tile's margin either side (world units): the wrapped strokes run on into it, so its edges sample real paint */
const WM = 4;

export class SeaWash {
  private tile: HTMLCanvasElement | null = null;
  private P = 1;
  private res = 1;
  private y0 = HORIZON - 6;
  private y1 = 1080;
  private sheen: { cv: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null = null;

  /** paint the tile (period PAINT's width, from the horizon to PAINT.y1) at `res` device px per world unit */
  async prepare(res: number, rnd: Rand, tick: () => Promise<void>, alive: () => boolean): Promise<void> {
    const P = PAINT.x1 - PAINT.x0;
    const y0 = this.y0;
    const y1 = PAINT.y1;
    // as kept from an earlier visit at this size (artCache.ts): the tile and the sheen before they went to the GPU
    const key = artKey('sea-wash', res);
    const kept = await restoreValue<{ tile: HTMLCanvasElement; sheen: { cv: HTMLCanvasElement; x: number; y: number; w: number; h: number } }>(key);
    if (kept) {
      this.sheen = { ...kept.sheen, cv: toGpu(kept.sheen.cv) };
      this.tile = toGpu(kept.tile);
      this.res = res;
      this.P = P;
      this.y1 = y1;
      return;
    }
    const cv = makeCanvas(Math.ceil((P + 2 * WM) * res), Math.ceil((y1 - y0) * res));
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(res, 0, 0, res, WM * res, -y0 * res);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const dens = P / 2370;
    // 1. the graded wash
    const g = ctx.createLinearGradient(0, HORIZON, 0, y1);
    for (const [y, c, a] of SEA_STOPS) g.addColorStop(clamp((y - HORIZON) / (y1 - HORIZON), 0, 1), rgba(c, a));
    ctx.fillStyle = g;
    ctx.fillRect(-WM, HORIZON, P + 2 * WM, y1 - HORIZON);
    // 2. dragged bands: dark and lifted, rows spaced by perspective, longer and heavier toward the viewer
    let y = HORIZON + 2;
    let row = 0;
    while (y < y1) {
      const t = (y - HORIZON) / (y1 - HORIZON);
      const sc = depthScale(y);
      const nBands = Math.round((5 + 5 * (1 - t)) * dens);
      for (let i = 0; i < nBands; i++) {
        const len = (70 + 420 * sc) * rnd.range(0.6, 1.5);
        const bx = rnd.range(-len * 0.5, P - len * 0.5);
        const by = y + rnd.range(-0.5, 0.5) * (4 + 26 * sc);
        const th = (1.2 + 9 * sc) * rnd.range(0.6, 1.3);
        const dark = rnd.chance(0.55);
        const col = dark ? rnd.pick(['#3F5863', '#4C6872', '#557783']) : rnd.pick(['#D4DFE0', '#E3E9E4', '#C3D3D6']);
        const al = (dark ? 0.2 : 0.3) * rnd.range(0.55, 1) * (dark ? 0.6 + 0.6 * t : 1);
        const line = archLine(bx, by, len, rnd.range(0.2, 1.6) * sc, rnd.range(0.2, 1.2) * sc, rnd.range(0, 6), 10);
        const seed = rnd.int(0, 1e9);
        for (const o of wraps(bx, bx + len, P)) {
          brushBand(ctx, line.map(([px, py]) => [px + o, py] as [number, number]), brushProfile(th, 0.28), col, al, new Rand(seed), { layers: 2, bristles: Math.round(1 + 4 * sc), bristleAlpha: al * 0.8, amp: 0.05 });
        }
      }
      y += 2.4 + 22 * Math.pow(t, 1.25) + rnd.range(0, 3 + 8 * t);
      if (++row % 12 === 0) {
        await tick();
        if (!alive()) return;
      }
    }
    // 3. cat's-paws: soft dark patches where gusts darken the water
    for (let i = 0; i < Math.round(26 * dens); i++) {
      const py = HORIZON + 24 + Math.pow(rnd.next(), 0.8) * (y1 - HORIZON - 40);
      const sc = depthScale(py);
      const px = rnd.range(0, P);
      const rx = rnd.range(120, 360) * (0.5 + sc);
      const ry = rnd.range(5, 22) * (0.4 + sc);
      const col = rnd.pick(['#34505C', '#3E5B66', '#4D6A74']);
      const al = rnd.range(0.11, 0.2);
      const seed = rnd.int(0, 1e9);
      for (const o of wraps(px - rx * 1.4, px + rx * 1.4, P)) bloom(ctx, px + o, py, rx, ry, col, al, new Rand(seed), 5);
    }
    await tick();
    // 4. the far edge: the horizon haze
    const hz = ctx.createLinearGradient(0, HORIZON - 5, 0, HORIZON + 22);
    hz.addColorStop(0, 'rgba(236,233,222,0)');
    hz.addColorStop(0.35, 'rgba(236,233,222,0.7)');
    hz.addColorStop(1, 'rgba(236,233,222,0)');
    ctx.fillStyle = hz;
    ctx.fillRect(-WM, HORIZON - 5, P + 2 * WM, 27);
    granulate(cv, 11, res, 0.32);
    // the sky lying on the water: a pale silver sheen under the low sun, and glints in it (its own small sprite)
    {
      const sx0 = -260;
      const sw = 900;
      const sy0 = HORIZON - 4;
      const sh = 260;
      const q = Math.min(res, 1.2);
      const scv = makeCanvas(Math.ceil(sw * q), Math.ceil(sh * q));
      const sg = scv.getContext('2d')!;
      sg.setTransform(q, 0, 0, q, -sx0 * q, -sy0 * q);
      sg.lineCap = 'round';
      bloom(sg, 190, HORIZON + 48, 420, 44, '#F6F3E6', 0.36, rnd, 6);
      bloom(sg, 250, HORIZON + 130, 320, 36, '#EDEFE6', 0.22, rnd, 5);
      for (let i = 0; i < 120; i++) {
        const px = 190 + rnd.gauss() * 190;
        const py = HORIZON + 6 + Math.pow(rnd.next(), 1.3) * 220;
        const sc = depthScale(py);
        const len = (12 + 70 * sc) * rnd.range(0.5, 1.4);
        brushBand(sg, archLine(px, py, len, 0.4 * sc, 0.5 * sc, rnd.range(0, 6), 6), brushProfile((0.8 + 3 * sc) * rnd.range(0.6, 1.1), 0.3), '#FBF9F0', rnd.range(0.25, 0.55), rnd, { layers: 2, bristles: 1 });
      }
      this.sheen = { cv: toGpu(scv), x: sx0, y: sy0, w: sw, h: sh };
      keepValue(key, { tile: cv, sheen: { cv: scv, x: sx0, y: sy0, w: sw, h: sh } });
    }
    // (drawn into the panned band whenever it is rebuilt, which while the camera moves is often: from the GPU)
    this.tile = toGpu(cv);
    this.res = res;
    this.P = P;
    this.y1 = y1;
  }

  get ready(): boolean {
    return !!this.tile;
  }

  /** the world rows the wash covers */
  get rows(): { y0: number; y1: number } {
    return { y0: this.y0, y1: this.y1 };
  }

  /** the wash across the view (world transform set) */
  draw(ctx: CanvasRenderingContext2D, view: { x0: number; x1: number }): void {
    const t = this.tile;
    if (!t) return;
    const P = this.P;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    // on whole device pixels, each copy's edges rounded as its neighbour's (no hairline between them)
    const m = ctx.getTransform();
    const Y0 = Math.round(m.d * this.y0 + m.f);
    const Y1 = Math.round(m.d * this.y1 + m.f);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let k = Math.floor(view.x0 / P); k * P < view.x1; k++) {
      const X0 = Math.round(m.a * k * P + m.e);
      const X1 = Math.round(m.a * (k + 1) * P + m.e);
      const r = this.res;
      ctx.drawImage(t, WM * r, 0, P * r, t.height, X0, Y0, X1 - X0, Y1 - Y0);
    }
    ctx.restore();
  }

  /** the sun's sheen on the water (drawn in the sky's space, so it stays under the sun) */
  drawSheen(ctx: CanvasRenderingContext2D, alpha: number): void {
    const s = this.sheen;
    if (!s || alpha < 0.01) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(s.cv, s.x, s.y, s.w, s.h);
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------------ the animated marks */

type Kind = 'swell' | 'lift' | 'chop' | 'cap' | 'crest';

interface Spr {
  cv: HTMLCanvasElement;
  /** size in units */
  w: number;
  h: number;
}

interface Mark {
  spr: Spr;
  kind: Kind;
  /** y at rest (world), x at wind-phase 0 */
  y: number;
  x0: number;
  sc: number;
  /** how fast it drifts per unit of the wind's integral */
  sp: number;
  alpha: number;
  phase: number;
  /** storm level at which a cap or crest shows */
  thr: number;
}

/** The open water along one row of the picture: [x0, x1, x0, x1, ...] in world x, from left to right. An end at
 *  -Infinity or Infinity is the picture's edge, not a shore. */
export interface Coast {
  runs(y: number): Float32Array | null;
}

/** the open water of a row mirrored (u = -x), cached per row: the marks are placed and run into walls in that space */
const mirrored = new WeakMap<Float32Array, Float32Array>();
function mirrorRuns(r: Float32Array | null): Float32Array | null {
  if (!r) return null;
  let m = mirrored.get(r);
  if (!m) {
    m = new Float32Array(r.length);
    for (let k = 0; k < r.length; k += 2) {
      m[r.length - 2 - k] = -r[k + 1]!;
      m[r.length - 1 - k] = -r[k]!;
    }
    mirrored.set(r, m);
  }
  return m;
}

const smooth = (v: number): number => {
  const q = clamp(v, 0, 1);
  return q * q * (3 - 2 * q);
};

export class SeaMarks {
  private sprs: Record<Kind, Spr[]> = { swell: [], lift: [], chop: [], cap: [], crest: [] };
  /** foam piled against a wall as a wave breaks on it (its right edge is the wall) */
  private washes: Spr[] = [];
  /** the spray a wave throws up as it crashes into a wall (the wall at its right edge, the water line at its foot) */
  private splashes: Spr[] = [];
  /** this frame's crashes, drawn over the land and the quay by drawCrashes: [x, y, w, h, alpha, sprite] each */
  private crashes = new Float32Array(6 * 96);
  private nCrash = 0;
  private marks: Mark[] = [];

  async prepare(q: number, tick: () => Promise<void>, alive: () => boolean): Promise<void> {
    const mq = Math.min(q, 1.6);
    const rnd = new Rand(3301);
    const mk = (w: number, h: number, paint: (c: CanvasRenderingContext2D, r: Rand) => void, seed: number): Spr => {
      const { cv, ctx } = spriteCtx(w, h, mq, 0, 0);
      paint(ctx, new Rand(seed));
      granulate(cv, seed, mq, 0.5);
      return { cv: toGpu(cv), w, h };
    };
    for (let i = 0; i < 5; i++) {
      // a long swell streak: a dragged stroke of slate with a lifted edge on its lit upper side
      this.sprs.swell.push(
        mk(180, 22, (c, r) => {
          const len = 150 + r.range(0, 22);
          const cl = archLine(14, 11, len, r.range(1, 3), r.range(0.4, 1.4), r.range(0, 6), 14);
          brushBand(c, cl, brushProfile(r.range(6, 10), 0.3), '#33505C', 0.34, r, { layers: 3, bristles: 5, bristleAlpha: 0.2 });
          brushBand(c, cl.map(([x, y]) => [x + 3, y - 3.2] as [number, number]), brushProfile(r.range(2, 3.2), 0.4), '#E8EEEB', 0.5, r, { layers: 2, bristles: 1 });
        }, 100 + i),
      );
      this.sprs.lift.push(
        mk(150, 14, (c, r) => {
          const len = 110 + r.range(0, 30);
          brushBand(c, archLine(10, 7, len, r.range(0.5, 2), 0.8, r.range(0, 6), 12), brushProfile(r.range(2.4, 4.4), 0.25), '#EDF1EC', 0.55, r, { layers: 3, bristles: 3, bristleAlpha: 0.3 });
        }, 200 + i),
      );
      this.sprs.chop.push(
        mk(60, 12, (c, r) => {
          for (let k = 0; k < 3; k++) {
            const x = 4 + k * r.range(12, 18) + r.range(0, 4);
            brushBand(c, archLine(x, 6 + r.range(-2, 2), r.range(10, 20), r.range(1, 2.4), 0.4, r.range(0, 6), 6), brushProfile(r.range(1.4, 2.6), 0.3), k % 2 ? '#3D5966' : '#E9EFEA', 0.38, r, { layers: 2, bristles: 1 });
          }
        }, 300 + i),
      );
    }
    await tick();
    for (let i = 0; i < 5; i++) {
      // a whitecap: a wedge of broken foam on the wave's back with a grey shadow under its lip
      this.sprs.cap.push(
        mk(110, 26, (c, r) => {
          // a whitecap: a broken streak of foam lying along the wave, dragged by the wind, with a grey shadow beneath
          const len = 70 + r.range(0, 28);
          const x0 = 12;
          brushBand(c, archLine(x0 + 3, 17, len, r.range(0.6, 1.6), 0.8, r.range(0, 6), 12), brushProfile(r.range(3.4, 5), 0.3), '#3C5A66', 0.3, r, { layers: 2, bristles: 2 });
          for (let k = 0; k < 26; k++) {
            const t = r.next();
            const fw = 3 + 15 * Math.sin(Math.PI * t) * r.range(0.4, 1);
            const fx = x0 + t * len;
            const fy = 12 + r.range(-3, 2.5) * Math.sin(Math.PI * t) + (t - 0.5) * 1.5;
            c.fillStyle = rgba('#FBFAF3', r.range(0.22, 0.55));
            c.beginPath();
            c.ellipse(fx, fy, fw, r.range(0.9, 2.3), r.range(-0.12, 0.12), 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = rgba('#FFFFFF', 0.6);
          for (let k = 0; k < 18; k++) {
            c.beginPath();
            c.ellipse(x0 + r.range(0.1, 0.95) * len, 11 + r.range(-1, 5), r.range(0.5, 1.4), r.range(0.3, 0.8), r.range(0, 3), 0, Math.PI * 2);
            c.fill();
          }
        }, 400 + i),
      );
      this.sprs.crest.push(
        mk(220, 52, (c, r) => {
          // a breaking crest: a long dark face with a ragged lip of foam streaming off it and spindrift above
          const len = 150 + r.range(0, 40);
          const x0 = 20;
          brushBand(c, archLine(x0, 34, len, r.range(2, 4), 1.2, r.range(0, 6), 14), brushProfile(r.range(9, 12), 0.35), '#2D4955', 0.36, r, { layers: 3, bristles: 4 });
          for (let k = 0; k < 70; k++) {
            const t = r.next();
            const env = Math.sin(Math.PI * t);
            const fw = 3 + 18 * env * r.range(0.35, 1);
            const fx = x0 + t * len;
            const fy = 26 + r.range(-6, 4) * env - 2 * (t - 0.5);
            c.fillStyle = rgba('#FBFAF3', r.range(0.2, 0.5));
            c.beginPath();
            c.ellipse(fx, fy, fw, r.range(1, 3), r.range(-0.15, 0.1), 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = rgba('#FFFFFF', 0.6);
          for (let k = 0; k < 40; k++) {
            c.beginPath();
            c.ellipse(x0 + r.range(0.05, 1) * len, 22 + r.range(-4, 12), r.range(0.5, 1.6), r.range(0.3, 0.9), r.range(0, 3), 0, Math.PI * 2);
            c.fill();
          }
          c.strokeStyle = rgba('#FFFFFF', 0.4);
          c.lineWidth = 0.6;
          for (let k = 0; k < 16; k++) {
            const sx = x0 + len * r.range(0.25, 0.9);
            c.beginPath();
            c.moveTo(sx, 20);
            c.lineTo(sx + r.range(3, 12), 20 - r.range(4, 13));
            c.stroke();
          }
        }, 500 + i),
      );
      if (!alive()) return;
    }
    // the wash of a wave breaking on a wall: foam heaped against it (higher and brighter toward the wall), a dark wet
    // band at its foot where the water drains back, and a few flecks thrown up the face
    for (let i = 0; i < 4; i++) {
      this.washes.push(
        mk(48, 30, (c, r) => {
          brushBand(c, archLine(6, 24, 40, r.range(0.4, 1.2), 0.6, r.range(0, 6), 10), brushProfile(r.range(2.6, 3.6), 0.3), '#3C5A66', 0.28, r, { layers: 2, bristles: 2 });
          for (let k = 0; k < 46; k++) {
            const t = Math.pow(r.next(), 0.55);
            const fx = 5 + t * 40;
            const fy = 21 - t * t * 13 * r.range(0.35, 1) + r.range(-1.5, 1.5);
            c.fillStyle = rgba('#FBFAF3', r.range(0.2, 0.5));
            c.beginPath();
            c.ellipse(fx, fy, 1.6 + 4.4 * t * r.range(0.5, 1), 0.8 + 2.2 * t * r.range(0.5, 1), r.range(-0.5, 0.5), 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = rgba('#FFFFFF', 0.62);
          for (let k = 0; k < 16; k++) {
            const t = Math.pow(r.next(), 0.35);
            c.beginPath();
            c.ellipse(8 + t * 38, 18 - t * r.range(6, 16), r.range(0.4, 1.1), r.range(0.3, 0.8), r.range(0, 3), 0, Math.PI * 2);
            c.fill();
          }
        }, 600 + i),
      );
    }
    // the crash: a column of broken water heaved up the wall's face, leaning out from it as it rises and flinging
    // drops off its top, over a grey-green heave of water at its foot
    for (let i = 0; i < 4; i++) {
      this.splashes.push(
        mk(48, 56, (c, r) => {
          c.fillStyle = rgba('#4E6C77', 0.3);
          c.beginPath();
          c.ellipse(38, 49, 11, 7, 0, 0, Math.PI * 2);
          c.fill();
          for (let k = 0; k < 64; k++) {
            const t = Math.pow(r.next(), 0.85);
            const spread = 4 + t * 15;
            const fx = 45 - r.next() * spread - t * 5;
            const fy = 52 - t * 44 + r.range(-2, 2);
            const rad = 1.6 + (1 - t) * 4.2 + r.range(0, 1.8);
            c.fillStyle = rgba('#FBFAF3', r.range(0.22, 0.55));
            c.beginPath();
            c.ellipse(fx, fy, rad, rad * r.range(0.6, 1), r.range(0, 3), 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = rgba('#FFFFFF', 0.75);
          for (let k = 0; k < 24; k++) {
            const t = r.range(0.55, 1.04);
            c.beginPath();
            c.ellipse(45 - r.range(0, 24) * t, 53 - t * 50, r.range(0.5, 1.3), r.range(0.4, 1), r.range(0, 3), 0, Math.PI * 2);
            c.fill();
          }
        }, 700 + i),
      );
    }
    await tick();
    // the pool: more of the gentle marks, fewer of the heavy ones; perspective sets their size and drift
    const add = (kind: Kind, n: number, kScale: number, alpha: [number, number], depthPow: number): void => {
      for (let i = 0; i < n; i++) {
        const u = Math.pow(rnd.next(), depthPow);
        const y = HORIZON + 7 + (PAINT.y1 - HORIZON - 7) * u;
        const sc = depthScale(y) * kScale * rnd.range(0.75, 1.3);
        this.marks.push({
          spr: rnd.pick(this.sprs[kind]),
          kind,
          y,
          x0: rnd.range(PAINT.x0 - 300, PAINT.x1 + 300),
          sc,
          sp: (0.35 + 0.9 * depthScale(y)) * rnd.range(0.8, 1.2),
          alpha: rnd.range(alpha[0], alpha[1]),
          phase: rnd.range(0, 6.28),
          thr: rnd.next(),
        });
      }
    };
    // (as many to the world unit along the course as there were across the harbor)
    const k = (PAINT.x1 - PAINT.x0 + 600) / 2970;
    add('swell', Math.round(190 * k), 1, [0.45, 0.9], 1.5);
    add('lift', Math.round(150 * k), 1, [0.4, 0.85], 1.35);
    add('chop', Math.round(150 * k), 1, [0.4, 0.8], 1.2);
    add('cap', Math.round(200 * k), 0.85, [0.55, 1], 1.35);
    add('crest', Math.round(70 * k), 0.95, [0.6, 1], 1.15);
    // draw order: far to near
    this.marks.sort((a, b) => a.y - b.y);
  }

  /**
   * The shore: the open water row by row, from the land and the quay that are painted over the sea. The marks drift
   * with the wind toward it; rather than slide under the cliffs and walls, a mark runs into the shore ahead and
   * crashes there: it fades out as its spray bursts up the wall (see drawCrashes) and its foam spreads and drains at the
   * wall's foot, and in the lee of a wall a mark only shows once it is clear of it. A mark under the land is not drawn at all.
   */
  private coast: Coast | null = null;
  setCoast(c: Coast): void {
    this.coast = c;
  }

  /** draw every mark in view; `phase` is the wind's integral, `t` seconds of wall clock */
  draw(ctx: CanvasRenderingContext2D, env: Env, phase: number, t: number, viewW: { x0: number; x1: number; y0: number; y1: number }): void {
    const view = { x0: -viewW.x1, x1: -viewW.x0, y0: viewW.y0, y1: viewW.y1 };
    ctx.save();
    ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const span = PAINT.x1 - PAINT.x0 + 600;
    const vl = view.x0 - 300;
    const storm = env.storm;
    // the gentle marks are always there; caps come in with the wind; crests with the storm
    const capLevel = clamp(env.wind * 1.15 - 0.12, 0, 1);
    const coast = this.coast;
    this.nCrash = 0;
    // how far the marks drift a second, per unit of their own speed (the scene's wind integral runs at this rate)
    const driftRate = 6 + 70 * env.wind;
    for (const m of this.marks) {
      if (m.y < view.y0 - 30 || m.y > view.y1 + 30) continue;
      let a = m.alpha;
      if (m.kind === 'cap') {
        a *= clamp((capLevel - m.thr * 0.85) / 0.18, 0, 1);
        if (a <= 0.01) continue;
      } else if (m.kind === 'crest') {
        a *= clamp((storm * 1.1 - 0.12 - m.thr * 0.85) / 0.2, 0, 1);
        if (a <= 0.01) continue;
      } else if (m.kind === 'chop') a *= 0.55 + 0.5 * env.wind;
      const w = m.spr.w * m.sc;
      const h = m.spr.h * m.sc;
      // the marks repeat every span along the course: this one's copy nearest the view
      const x = vl + ((((m.x0 - vl + phase * m.sp) % span) + span) % span);
      if (x + w < view.x0 || x > view.x1) continue;
      // the swell lifts and drops each mark; the larger the swell the more it rolls (and a cap runs with its wave)
      const y = m.y + swellAt(-(x + w / 2), m.y, t, env) * 1.3 + Math.sin(t * 1.1 + m.phase) * 0.35 * m.sc * env.swell;
      // the shore: which stretch of open water each end of the mark is in
      let wash = 0;
      let wallX = 0;
      let cut = x + w;
      // seconds since the wave's front hit the wall (it has drifted that far into it at its own speed)
      let hit = -1;
      const runs = coast ? mirrorRuns(coast.runs(m.y)) : null;
      if (runs) {
        const xr = x + w;
        let inL = -1;
        let inR = -1;
        for (let k = 0; k < runs.length; k += 2) {
          if (x >= runs[k]! && x < runs[k + 1]!) inL = k;
          if (xr > runs[k]! && xr <= runs[k + 1]!) inR = k;
        }
        if (inL < 0 && inR < 0) continue;
        // in the lee of a wall: shown only once wholly clear of it, coming up over the mark's own length
        if (inL < 0) a = 0;
        else if (runs[inL]! > -Infinity) a *= smooth((x - runs[inL]!) / w);
        // the shore ahead: the nearest wall across the height of the stroke as it rides the swell (a slanting wall, or
        // the swell lifting the stroke against a wall's foot, meets it above or below its own row first)
        if (inL >= 0) {
          let shore = runs[inL + 1]!;
          for (let r = -1; r <= 1; r++) {
            const rr = mirrorRuns(coast!.runs(y + r * h * 0.24));
            if (!rr || rr === runs) continue;
            for (let k = 0; k < rr.length; k += 2) {
              if (x >= rr[k]! && x < rr[k + 1]!) {
                if (rr[k + 1]! < shore) shore = rr[k + 1]!;
                break;
              }
            }
          }
          if (shore < Infinity) {
            // the wave runs on at full strength until its front meets the wall; then it crashes: it fades out in a
            // third of a second as its spray bursts up the wall and its foam spreads at the foot, then drains away
            const d = shore - (x + w * 0.98);
            const near = Math.max(3 * m.sc, w * 0.12);
            if (d >= 0) {
              if (d < near) {
                wash = 0.3 * (1 - d / near);
                wallX = shore;
              }
            } else {
              const tc = -d / Math.max(1, driftRate * m.sp);
              a *= 1 - smooth(tc / 0.35);
              if (tc < 1.6) {
                hit = tc;
                wallX = shore;
                wash = tc < 0.15 ? 0.3 + 0.7 * (tc / 0.15) : 1 - smooth((tc - 0.15) / 1.45);
              }
            }
            cut = Math.min(cut, shore);
          }
        }
      }
      if (a > 0.01 && cut - x > 0.5) {
        ctx.globalAlpha = a;
        if (cut >= x + w) ctx.drawImage(m.spr.cv, x, y - h * 0.5, w, h);
        else {
          const cv = m.spr.cv;
          ctx.drawImage(cv, 0, 0, (cv.width * (cut - x)) / w, cv.height, x, y - h * 0.5, cut - x, h);
        }
      }
      if (wash <= 0.02) continue;
      // the swell at the wall lifts the foam up its face and lets it drain back (the same swell the boats ride)
      const amp = Math.max(0.3, (1.1 + 4.2 * (env.swell - 1)) * depthScale(m.y) * 1.45);
      const surge = clamp(0.5 - (swellAt(-wallX + 2, m.y, t, env) / amp) * 0.5, 0, 1);
      if (hit >= 0 && this.splashes.length && this.nCrash < 96) {
        // the crash: the spray bursts up the wall the moment the wave hits (rising in a fifth of a second, while the
        // wave itself fades), then falls back over the next second; a higher swell at the wall throws it higher
        const tc = hit;
        const al = tc < 0.2 ? tc / 0.2 : Math.max(0, 1 - (tc - 0.2) / 1.0);
        const rise = (tc < 0.2 ? 0.25 + 0.75 * (1 - (1 - tc / 0.2) * (1 - tc / 0.2)) : 1 + 0.3 * (tc - 0.2)) * (0.8 + 0.35 * surge);
        const si = Math.floor(m.phase * 100) % this.splashes.length;
        const fk = (m.kind === 'crest' ? 1 : m.kind === 'cap' ? 0.85 : m.kind === 'chop' ? 0.35 : 0.6) * (0.55 + 0.45 * storm);
        const alpha = clamp(al * fk * Math.min(1, m.alpha * 1.25), 0, 0.95);
        if (alpha > 0.02) {
          const sp = this.splashes[si]!;
          const k = m.sc * (0.5 + 0.6 * fk);
          const sw = sp.w * k * 1.2;
          const sh = sp.h * k * rise * (0.5 + 0.4 * storm);
          const o = this.nCrash++ * 6;
          const cr = this.crashes;
          cr[o] = wallX - sw * 0.93;
          cr[o + 1] = y + h * 0.18 - sh;
          cr[o + 2] = sw;
          cr[o + 3] = sh;
          cr[o + 4] = alpha;
          cr[o + 5] = si;
        }
      }
      if (m.kind !== 'chop' && this.washes.length) {
        const force = (m.kind === 'crest' ? 1 : m.kind === 'cap' ? 0.8 : 0.6) * (0.6 + 0.4 * storm);
        const ws = this.washes[Math.floor(m.phase * 100) % this.washes.length]!;
        const k = m.sc * (0.6 + 0.5 * force);
        const ww = ws.w * k;
        const hh = ws.h * k * (0.7 + 0.45 * surge + 0.5 * storm);
        ctx.globalAlpha = clamp(wash * force * (0.65 + 0.35 * surge) * Math.min(1, m.alpha * 1.15), 0, 0.95);
        // its right edge tucked a little under the wall, which is painted over it
        ctx.drawImage(ws.cv, wallX - ww * 0.86, y - hh * (0.72 + 0.22 * surge), ww, hh);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** the spray of this frame's crashes, over the land and the quay (it is flung up the walls' faces) */
  drawCrashes(ctx: CanvasRenderingContext2D): void {
    if (!this.nCrash) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.save();
    ctx.scale(-1, 1);
    const cr = this.crashes;
    for (let i = 0; i < this.nCrash; i++) {
      const o = i * 6;
      ctx.globalAlpha = cr[o + 4]!;
      ctx.drawImage(this.splashes[cr[o + 5]!]!.cv, cr[o]!, cr[o + 1]!, cr[o + 2]!, cr[o + 3]!);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

/** a soft cache-friendly ribbon for callers that need a stray wave line (spray, wakes) */
export function waveLine(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, w: number, color: string, alpha: number): void {
  const pts: number[] = [];
  for (let k = 0; k <= 10; k++) pts.push(x + (len * k) / 10, y + Math.sin(k * 0.7) * w * 0.3);
  ctx.fillStyle = rgba(color, alpha);
  ribbon(ctx, pts, w, 0.95);
}

export { makeCanvas };
