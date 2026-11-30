/**
 * A squall over a convoy (Convoy.squall, eased by fleet.ts so it comes and goes over 0.6 s): a dark, low cloud over the
 * convoy's stretch of the course, its rain falling from its ragged base onto the lane (behind the boats, and a thinner
 * veil in front of them), and the gust that heels the boats under it (boatDraw.ts). And the convoys' flags.
 *
 * The cloud is painted once in two shapes (one a lane) (layered grey washes, a bruised base, lifted light along its top, soft
 * edges), and is drawn stretched to the convoy's stretch, drifting slowly downwind, fading in with the squall.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { makeCanvas, toGpu } from './cpu';
import { HORIZON, LANES } from './geom';
import { INK, toPart, type Part } from './boatArt';
import { granulate, paintForm, spriteCtx } from './boatInk';
import type { LaneId } from './formation';
import type { Env } from './env';

const CW = 420;
const CH = 150;

const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const fbm = (n: (x: number, y: number) => number, x: number, y: number): number => n(x, y) * 0.55 + n(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + n(x * 4.3 + 3, y * 4.3 + 8) * 0.15;
const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
/** the storm deck's tones (as the sky's heavy clouds) */
const HI = rgbOf('#AEB8C0');
const BODY = rgbOf('#66737F');
const SHADE = rgbOf('#252F3B');

/**
 * The squall's cloud, painted as the sky paints its heavy deck: a density field (a low, wide envelope with a flat
 * base, swelling above, broken by two scales of noise), each pixel lit by how much thinner the field is toward the
 * light (upper left), so the swells have lit shoulders and the underside a dark, cool shade; translucent at its edges;
 * the rain hanging from its base in soft veils; granulated.
 */
function paintCloud(q: number, k: number): Part {
  const rnd = new Rand(3131 + k * 71);
  const res = Math.min(q, 0.6);
  const pw = Math.round(CW * res);
  const ph = Math.round(CH * res);
  const noise = makeNoise2D(3133 + k * 7);
  const cx = CW * rnd.range(0.45, 0.55);
  const cy = CH * 0.58;
  const field = new Float32Array(pw * ph);
  for (let y = 0; y < ph; y++) {
    const wy = y / res;
    let v = (wy - cy) / (CH * 0.42);
    if (v > 0) v *= 2.4;
    for (let x = 0; x < pw; x++) {
      const wx = x / res;
      const u = (wx - cx) / (CW * 0.47);
      const env = 1 - (u * u + v * v);
      const f = env * 0.95 + (fbm(noise, wx * 0.012, wy * 0.03) - 0.5) * 1.3 + (fbm(noise, wx * 0.035 + 9, wy * 0.07 + 3) - 0.5) * 0.45;
      const edge = smooth(Math.min(x, pw - 1 - x) / (pw * 0.1)) * smooth(Math.min(y, ph - 1 - y) / (ph * 0.14));
      field[y * pw + x] = smooth((f - 0.2) / 0.3) * edge;
    }
  }
  const D = (x: number, y: number): number => field[Math.max(0, Math.min(ph - 1, y)) * pw + Math.max(0, Math.min(pw - 1, x))]!;
  const out = makeCanvas(pw, ph);
  const oc = out.getContext('2d')!;
  const img = oc.createImageData(pw, ph);
  const o = img.data;
  const lx = Math.max(2, Math.round(CH * 0.07 * res));
  const ly = Math.max(2, Math.round(CH * 0.09 * res));
  const baseY = CH * 0.78 * res;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const d = D(x, y);
      if (d <= 0.02) continue;
      const nz = fbm(noise, (x / res) * 0.05, (y / res) * 0.08);
      const lit = d - (D(x - lx, y - ly) + D(x - 2 * lx, y - 2 * ly)) * 0.5;
      let sh = 0.48 + lit * 0.9 + (nz - 0.5) * 0.18;
      sh -= clamp((y - baseY * 0.4) / (baseY * 0.6 + 1), 0, 1) * 0.45;
      sh = clamp(sh, 0, 1);
      const [A, B, t] = sh > 0.55 ? [BODY, HI, (sh - 0.55) / 0.45] : [SHADE, BODY, sh / 0.55];
      const i = (y * pw + x) * 4;
      o[i] = A[0] + (B[0] - A[0]) * t;
      o[i + 1] = A[1] + (B[1] - A[1]) * t;
      o[i + 2] = A[2] + (B[2] - A[2]) * t;
      o[i + 3] = clamp(Math.pow(d, 0.7) * 255 * 0.94, 0, 255);
    }
  }
  oc.putImageData(img, 0, 0);
  const { cv, ctx } = spriteCtx(CW, CH, q, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(out, 0, 0, CW, CH);
  // the rain hanging from the base in soft veils, slanting downwind
  const base = CH * 0.78;
  for (let i = 0; i < 14; i++) {
    const x = rnd.range(CW * 0.18, CW * 0.82);
    const len = rnd.range(CH * 0.1, CH * 0.2);
    const hw = rnd.range(5, 14);
    const g = ctx.createLinearGradient(0, base - 6, 0, base + len);
    g.addColorStop(0, rgba('#3A4550', rnd.range(0.08, 0.15)));
    g.addColorStop(1, rgba('#3A4550', 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - hw, base - 6);
    ctx.lineTo(x + hw, base - 6);
    ctx.lineTo(x + hw * 0.6 - len * 0.3, base + len);
    ctx.lineTo(x - hw * 1.2 - len * 0.3, base + len);
    ctx.closePath();
    ctx.fill();
  }
  granulate(cv, 3132 + k, q, 0.8);
  return toPart(cv, q, -CW / 2, -base, CW, CH);
}

/** a convoy's flag (units: hoist at x 0, flying to +x, 22 x 13): yours swallow-tailed, the market's square with a band */
export function paintFlag(q: number, color: string, kind: 1 | 2): Part {
  const rnd = new Rand(2020 + kind);
  const w = 22;
  const h = 13;
  const { cv, ctx } = spriteCtx(w + 2, h + 2, q * 1.6, 1, 1);
  const poly = kind === 1 ? [0, 0, w, 0.6, w * 0.68, h / 2, w, h - 0.6, 0, h] : [0, 0, w, 0.4, w - 0.3, h - 0.4, 0, h];
  paintForm(ctx, poly, color, rnd, { alpha: 0.97, layers: 3, ink: INK, inkA: 0.55, inkW: 0.35, speck: 4, lite: true });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  ctx.fillStyle = rgba('#F1E6CB', 0.9);
  if (kind === 1) {
    ctx.beginPath();
    ctx.arc(w * 0.3, h / 2, 2.9, 0, Math.PI * 2);
    ctx.fill();
  } else ctx.fillRect(0, h * 0.4, w, h * 0.2);
  ctx.restore();
  granulate(cv, 2030 + kind, q * 1.6, 0.5);
  return toPart(cv, q * 1.6, -1, -1, w + 2, h + 2);
}

export class Squalls {
  private clouds: Part[] = [];

  async prepare(q: number, tick: () => Promise<void>): Promise<void> {
    this.clouds = [];
    const cq = Math.min(1, q * 0.55);
    for (let k = 0; k < 2; k++) {
      const c = paintCloud(cq, k);
      this.clouds.push({ ...c, lv: c.lv.map(toGpu) });
      await tick();
    }
  }

  /** where the cloud hangs over a lane's convoy: its middle, its width, the y of its base (world). The cloud is in the
   *  sky, low over the horizon behind the land (painted in front of the coast it laid a grey veil over the town and the
   *  hills); its rain falls from high in the picture onto the boats. */
  private place(lane: LaneId, x0: number, x1: number, t: number): { cx: number; w: number; base: number; rainTop: number } {
    const w = Math.max(360, x1 - x0 + 260);
    return { cx: (x0 + x1) / 2 + 18 * Math.sin(t * 0.11 + (lane === 'yours' ? 0 : 2)), w, base: HORIZON - (lane === 'yours' ? 6 : 22), rainTop: 150 };
  }

  /** the rain behind the boats (the cloud is drawn in the sky: drawSky) */
  drawBack(ctx: CanvasRenderingContext2D, lane: LaneId, x0: number, x1: number, sq: number, t: number, env: Env, view: { x0: number; x1: number }): void {
    const { cx, w, rainTop } = this.place(lane, x0, x1, t);
    if (cx + w < view.x0 || cx - w > view.x1) return;
    this.rain(ctx, lane, cx, w, rainTop, LANES[lane].y0 + (LANES[lane].y1 - LANES[lane].y0) * 0.5, sq, t, env, 0);
  }

  /** the squall's cloud, in the sky behind the land (drawn before the coast) */
  drawSky(ctx: CanvasRenderingContext2D, lane: LaneId, x0: number, x1: number, sq: number, t: number, view: { x0: number; x1: number }): void {
    const c = this.clouds[lane === 'yours' ? 0 : 1];
    if (!c) return;
    const { cx, w, base } = this.place(lane, x0, x1, t);
    if (cx + w < view.x0 || cx - w > view.x1) return;
    const k = clamp(sq * 1.2, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.95 * k;
    ctx.translate(cx, base);
    ctx.scale(w / (CW * 0.8), 0.8 + 0.25 * k);
    ctx.drawImage(c.lv[0]!, c.ox, c.oy, c.w, c.h);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** a strike's storm cell: the squall's cloud, its dark base at (x, base), in front of the land (world units) */
  drawCell(ctx: CanvasRenderingContext2D, x: number, base: number, s: number, flip: boolean, alpha: number): void {
    const c = this.clouds[0];
    if (!c || alpha < 0.01) return;
    ctx.save();
    ctx.globalAlpha = 0.92 * alpha;
    ctx.translate(x, base);
    // (tall, so its body runs up past the picture's top and only its heavy underside hangs in view: drawn whole inside
    // the picture it read as a flat pancake of cloud)
    ctx.scale((flip ? -1 : 1) * 1.1 * s, 1.5 * s);
    ctx.drawImage(c.lv[0]!, c.ox, c.oy, c.w, c.h);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** the thinner rain in front of the boats */
  drawFront(ctx: CanvasRenderingContext2D, lane: LaneId, x0: number, x1: number, sq: number, t: number, env: Env, view: { x0: number; x1: number }): void {
    const { cx, w, rainTop } = this.place(lane, x0, x1, t);
    if (cx + w < view.x0 || cx - w > view.x1) return;
    this.rain(ctx, lane, cx, w, rainTop + 30, LANES[lane].y1 + 6, sq * 0.6, t, env, 1);
  }

  /** streaks falling from the cloud's base to the water, slanted downwind, each on its own clock */
  private rain(ctx: CanvasRenderingContext2D, lane: LaneId, cx: number, w: number, y0: number, y1: number, sq: number, t: number, env: Env, layer: number): void {
    const n = Math.round(70 * sq * (w / 400));
    if (n < 1) return;
    const rnd = new Rand(lane === 'yours' ? 515 + layer : 616 + layer);
    const slant = -0.28 - 0.25 * env.wind;
    const fall = y1 - y0;
    ctx.strokeStyle = rgba(layer ? '#C9D1D3' : '#8D979C', layer ? 0.32 : 0.42);
    ctx.lineWidth = layer ? 0.7 : 0.9;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const u = rnd.next();
      const sp = rnd.range(0.9, 1.3);
      const ph = (t * 1.6 * sp + rnd.next()) % 1;
      const x = cx + (u - 0.5) * w * 0.8;
      const y = y0 + ph * fall;
      const len = rnd.range(9, 16);
      ctx.moveTo(x + (y - y0) * slant, y);
      ctx.lineTo(x + (y + len - y0) * slant, Math.min(y1, y + len));
    }
    ctx.stroke();
  }
}
