/**
 * The sky: a graded wash that goes from calm silver to slate with the weather, painted cloud masses (a pale set and a
 * heavy set, cross-faded), low banks of veil that thicken as it clouds over, slanted rain shafts near the horizon, and
 * the silver glow of a low sun behind the cloud at the upper left. Each cloud is painted once as a volume (see
 * paintCloud for the calm sky's rafts of stratocumulus, paintMass for the storm's deck); per frame the clouds only drift with the wind and fade between the sets.
 * The rain falls from the clouds themselves (see drawRain): none in fair weather, a drizzle as it clouds over, a downpour
 * from the storm's deck.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { makeCanvas, toGpu } from './cpu';
import { artKey, keepValue, paintedOnce, restoreValue } from './artCache';
import { HORIZON, PAINT } from './geom';
import { SEPIA, granulate, inkDashes, ribbon, spriteCtx } from './boatInk';
import { SoftLayer } from './paintkit';
import { mixRgb, type Env } from './env';

type Tone = 'light' | 'heavy';

const TONES: Record<Tone, { body: string; shade: string; hi: string }> = {
  light: { body: '#DDE1DF', shade: '#97A4AE', hi: '#FCFAF2' },
  heavy: { body: '#6F7C88', shade: '#27323F', hi: '#B4BEC6' },
};

const SKY_STOPS = {
  calm: { top: [168, 188, 201], mid: [206, 216, 218], low: [238, 235, 223] },
  over: { top: [140, 156, 166], mid: [177, 187, 191], low: [213, 213, 204] },
  storm: { top: [52, 64, 75], mid: [88, 102, 111], low: [144, 153, 154] },
} as const;

interface CloudSpr {
  cv: HTMLCanvasElement;
  /** the sprite and its halvings, each made once with high-quality smoothing (see cloudLevels) */
  lv: HTMLCanvasElement[];
  w: number;
  h: number;
  tone: Tone;
}

interface CloudInst {
  spr: CloudSpr;
  x0: number;
  y: number;
  k: number;
  /** vertical scale (flattened toward the horizon) */
  ky: number;
  flip: boolean;
  a: number;
  sp: number;
  thr: number;
  /** how near it is: 0 over the horizon … 1 high overhead (its rain lands that much nearer) */
  depth: number;
  /** its raindrops, RAIN_DROPS of them, four numbers each: across its base (0 … 1), where in its fall, speed, length */
  rain: Float32Array;
}

/** the most drops a cloud of ordinary width carries, in the worst of the storm */
const RAIN_DROPS = 90;

/** a cloud's raindrops (see CloudInst.rain), from its own seed so they never move the clouds' own painting */
function rainFor(seed: number): Float32Array {
  const r = new Rand(7700 + seed * 13);
  const a = new Float32Array(RAIN_DROPS * 4);
  for (let j = 0; j < RAIN_DROPS; j++) {
    a[j * 4] = r.next();
    a[j * 4 + 1] = r.next();
    a[j * 4 + 2] = r.range(0.8, 1.2);
    a[j * 4 + 3] = r.range(0.7, 1.3);
  }
  return a;
}

const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** value-noise fbm (0..1) at a point */
const fbm = (n: (x: number, y: number) => number, x: number, y: number): number => n(x, y) * 0.55 + n(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + n(x * 4.3 + 3, y * 4.3 + 8) * 0.15;

const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/**
 * One cloud, painted as a wash lifted out of the sky. Its form is a field, not a heap of puffs: a flat feathered base
 * and a broad, uneven top (a few wide swells, roughened by noise), broken into cells and gaps by a second noise (the
 * stratocumulus' rolls in calm, torn rags under the heavy deck). Each pixel is lit by how much less dense the field is
 * toward the light (upper left), so the swells have lit shoulders and the base a cool shade; no outline, no repeated
 * scallops. Granulation and a few dragged wisps finish it.
 */
function paintCloud(seed: number, W: number, H: number, q: number, tone: Tone): HTMLCanvasElement {
  const rnd = new Rand(seed);
  const T = TONES[tone];
  const heavy = tone === 'heavy';
  const res = Math.min(q, 0.7);
  const pw = Math.max(8, Math.round(W * res));
  const ph = Math.max(8, Math.round(H * res));
  const noise = makeNoise2D(seed + 17);
  const base = H * (heavy ? 0.8 : 0.78);
  // a broad soft envelope (flatter underneath), broken by two scales of noise into rolls and cells with sky between
  const cx = W * rnd.range(0.42, 0.58);
  const cy = H * 0.56;
  const field = new Float32Array(pw * ph);
  for (let y = 0; y < ph; y++) {
    const wy = y / res;
    let v = (wy - cy) / (H * 0.44);
    if (v > 0) v *= 1.7;
    for (let x = 0; x < pw; x++) {
      const wx = x / res;
      const u = (wx - cx) / (W * 0.5);
      const env = 1 - (u * u + v * v);
      const n1 = fbm(noise, wx * 0.011, wy * 0.028);
      const n2 = fbm(noise, wx * 0.034 + 9, wy * 0.07 + 3);
      const f = env * 0.95 + (n1 - 0.5) * 1.35 + (n2 - 0.5) * 0.5;
      // never cut by the sprite's edge: the noise is faded out before it reaches it
      const edge = smooth(Math.min(x, pw - 1 - x) / (pw * 0.1)) * smooth(Math.min(y, ph - 1 - y) / (ph * 0.14));
      field[y * pw + x] = smooth((f - 0.22) / 0.3) * edge;
    }
  }
  const D = (x: number, y: number): number => field[(Math.max(0, Math.min(ph - 1, y)) * pw + Math.max(0, Math.min(pw - 1, x)))]!;
  const out = makeCanvas(pw, ph);
  const oc = out.getContext('2d')!;
  const img = oc.createImageData(pw, ph);
  const o = img.data;
  const lx = Math.max(2, Math.round(H * 0.07 * res));
  const ly = Math.max(2, Math.round(H * 0.09 * res));
  const [hr, hg, hb] = rgbOf(T.hi);
  const [br, bg, bb] = rgbOf(T.body);
  const [sr, sg, sb] = rgbOf(T.shade);
  const baseY = base * res;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const d = D(x, y);
      if (d <= 0.02) continue;
      const nz = fbm(noise, (x / res) * 0.05, (y / res) * 0.08);
      // lit where the field thins toward the light; the underside cools toward the base
      const lit = d - (D(x - lx, y - ly) + D(x - 2 * lx, y - 2 * ly)) * 0.5;
      let s = 0.5 + lit * 0.9 + (nz - 0.5) * 0.18;
      s -= clamp((y - baseY * 0.45) / (baseY * 0.55 + 1), 0, 1) * (heavy ? 0.42 : 0.3);
      s = clamp(s, 0, 1);
      let r: number;
      let g: number;
      let b: number;
      if (s > 0.55) {
        const k = (s - 0.55) / 0.45;
        r = br + (hr - br) * k;
        g = bg + (hg - bg) * k;
        b = bb + (hb - bb) * k;
      } else {
        const k = s / 0.55;
        r = sr + (br - sr) * k;
        g = sg + (bg - sg) * k;
        b = sb + (bb - sb) * k;
      }
      const i = (y * pw + x) * 4;
      o[i] = r;
      o[i + 1] = g;
      o[i + 2] = b;
      // a wash, not a sticker: the thin edges stay translucent and the body is never quite opaque
      o[i + 3] = clamp(Math.pow(d, 0.7) * 255 * (heavy ? 0.95 : 0.88), 0, 255);
    }
  }
  oc.putImageData(img, 0, 0);
  const { cv, ctx } = spriteCtx(W, H, q, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(out, 0, 0, W, H);
  // wisps dragged off the base by the wind, and (under the heavy deck) the soft fall of distant rain
  ctx.fillStyle = rgba(heavy ? T.shade : T.body, heavy ? 0.16 : 0.22);
  for (let i = 0; i < 5; i++) {
    const x = rnd.range(W * 0.1, W * 0.75);
    const y = base + rnd.range(-H * 0.04, H * 0.03);
    const pts: number[] = [];
    const len = rnd.range(W * 0.1, W * 0.24);
    for (let k = 0; k <= 8; k++) pts.push(x + (len * k) / 8, y + Math.sin(k * 0.8 + i) * 1.2 + k * 0.15);
    ribbon(ctx, pts, rnd.range(1.6, 3.6), 0.9);
  }
  if (heavy) {
    ctx.strokeStyle = rgba(T.shade, 0.1);
    ctx.lineWidth = Math.max(1, H * 0.012);
    for (let i = 0; i < 22; i++) {
      const x = rnd.range(W * 0.15, W * 0.85);
      const l = rnd.range(H * 0.08, H * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, base - 2);
      ctx.lineTo(x - l * 0.3, base + l);
      ctx.stroke();
    }
  }
  granulate(cv, seed + 3, q, 0.8);
  return cv;
}

/**
 * One heavy cloud (the storm's deck), painted as a volume: many soft puffs build a density field (flat-bottomed, billowing above), and each
 * pixel is lit by how much less dense the field is toward the light (upper left) than at the pixel itself, so every
 * billow has a lit shoulder and a shaded underside and the folds fall where puffs overlap. A flat feathered base,
 * ragged wisps, granulation and a faint broken pen line on the tops finish it.
 */
function paintMass(seed: number, W: number, H: number, q: number, tone: Tone): HTMLCanvasElement {
  const rnd = new Rand(seed);
  const T = TONES[tone];
  const res = Math.min(q, 0.7);
  const pw = Math.max(8, Math.round(W * res));
  const ph = Math.max(8, Math.round(H * res));
  const dens = makeCanvas(pw, ph);
  const dc = dens.getContext('2d', { willReadFrequently: true })!;
  dc.scale(res, res);
  dc.globalCompositeOperation = 'lighter';
  const base = H * (tone === 'heavy' ? 0.8 : 0.74);
  const n = Math.round(W / (tone === 'heavy' ? 6 : 8));
  for (let i = 0; i < n; i++) {
    const t = rnd.next();
    const bell = Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.8);
    const r = H * rnd.range(0.04, 0.17) * (0.5 + 0.9 * bell);
    const cx = W * (0.06 + 0.88 * t);
    const cy = base - r * rnd.range(0.2, 0.7) - bell * H * rnd.range(0, 0.34) * (tone === 'heavy' ? 1.1 : 0.8);
    const g = dc.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    dc.fillStyle = g;
    dc.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const src = dc.getImageData(0, 0, pw, ph).data;
  const noise = makeNoise2D(seed + 17);
  const out = makeCanvas(pw, ph);
  const oc = out.getContext('2d')!;
  const img = oc.createImageData(pw, ph);
  const o = img.data;
  const D = (x: number, y: number): number => src[(Math.max(0, Math.min(ph - 1, y)) * pw + Math.max(0, Math.min(pw - 1, x))) * 4 + 3]! / 255;
  const lx = Math.max(2, Math.round(H * 0.045 * res));
  const ly = Math.max(2, Math.round(H * 0.06 * res));
  const [hr, hg, hb] = rgbOf(T.hi);
  const [br, bg, bb] = rgbOf(T.body);
  const [sr, sg, sb] = rgbOf(T.shade);
  const baseY = base * res;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const nz = fbm(noise, (x / res) * 0.06, (y / res) * 0.09);
      const nf = fbm(noise, (x / res) * 0.16 + 40, (y / res) * 0.2 + 12);
      const d = D(x, y) * (0.5 + 0.75 * nz + 0.4 * nf);
      let a = smooth((d - 0.14) / 0.42);
      const below = (y - baseY) / (H * res * 0.07);
      a *= 1 - smooth(below + 0.15);
      if (a <= 0.02) continue;
      const lit = D(x, y) - D(x - lx, y - ly) * (0.8 + 0.4 * nz);
      const inner = smooth((d - 0.2) / 0.4);
      let s = 0.52 + lit * 1.05 * inner - (1 - inner) * 0.12;
      s -= clamp((y - baseY * 0.5) / (baseY * 0.5 + 1), 0, 1) * 0.3;
      s = clamp(s, 0, 1);
      let r: number;
      let g: number;
      let b: number;
      if (s > 0.55) {
        const k = (s - 0.55) / 0.45;
        r = br + (hr - br) * k;
        g = bg + (hg - bg) * k;
        b = bb + (hb - bb) * k;
      } else {
        const k = s / 0.55;
        r = sr + (br - sr) * k;
        g = sg + (bg - sg) * k;
        b = sb + (bb - sb) * k;
      }
      const i = (y * pw + x) * 4;
      o[i] = r;
      o[i + 1] = g;
      o[i + 2] = b;
      o[i + 3] = clamp(a * 255 * (tone === 'heavy' ? 0.97 : 0.9), 0, 255);
    }
  }
  oc.putImageData(img, 0, 0);
  const { cv, ctx } = spriteCtx(W, H, q, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(out, 0, 0, W, H);
  // a faint, broken pen line along the top edge (found from the field), and wisps trailing off
  const top: number[] = [];
  for (let x = 0; x < pw; x += 4) {
    for (let y = 0; y < ph; y++) {
      if (D(x, y) > 0.34) {
        top.push(x / res, y / res);
        break;
      }
    }
  }
  if (top.length > 8) inkDashes(ctx, top, rnd, { color: tone === 'heavy' ? '#1E2733' : SEPIA, alpha: tone === 'heavy' ? 0.14 : 0.17, w: 0.55, closed: false, dash: [8, 30], gap: [5, 16], center: [W / 2, H * 1.3] });
  ctx.fillStyle = rgba(T.hi, tone === 'heavy' ? 0.16 : 0.34);
  for (let i = 0; i < 6; i++) {
    const x = rnd.range(W * 0.05, W * 0.8);
    const y = base - rnd.range(H * 0.02, H * 0.18);
    const pts: number[] = [];
    const len = rnd.range(W * 0.08, W * 0.2);
    for (let k = 0; k <= 8; k++) pts.push(x + (len * k) / 8, y + Math.sin(k * 0.8 + i) * 1.4 - k * 0.2);
    ribbon(ctx, pts, rnd.range(1.4, 3.2), 0.9);
  }
  if (tone === 'heavy') {
    ctx.strokeStyle = rgba(T.shade, 0.11);
    ctx.lineWidth = Math.max(1, H * 0.01);
    for (let i = 0; i < 22; i++) {
      const x = rnd.range(W * 0.15, W * 0.85);
      const l = rnd.range(H * 0.08, H * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, base - 2);
      ctx.lineTo(x - l * 0.3, base + l);
      ctx.stroke();
    }
  }
  granulate(cv, seed + 3, q, 0.8);
  return cv;
}

/**
 * A cloud sprite and its halvings, made once. The clouds are drawn smaller than they were painted (the far ones at
 * a third or less). Asked for 'medium' smoothing, Chrome rebuilt their mipmaps on the GPU every second or so, a
 * frame stalled for a tenth of a second or more on an integrated GPU. Instead each cloud is drawn from the level
 * nearest its size on the screen, with plain bilinear smoothing, which is as smooth and costs nothing per frame.
 */
function cloudLevels(cv: HTMLCanvasElement): HTMLCanvasElement[] {
  const lv = [cv];
  let prev = cv;
  while (lv.length < 4 && prev.width > 96 && prev.height > 24) {
    const next = makeCanvas(Math.ceil(prev.width / 2), Math.ceil(prev.height / 2));
    const g = next.getContext('2d')!;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(prev, 0, 0, next.width, next.height);
    lv.push(next);
    prev = next;
  }
  return lv;
}

export class Sky {
  private sets: Record<Tone, CloudSpr[]> = { light: [], heavy: [] };
  private insts: CloudInst[] = [];
  private veil: SoftLayer | null = null;
  private shaft: HTMLCanvasElement | null = null;

  /** paint the clouds, veil and rain shafts (once per size) */
  async prepare(q: number, tick: () => Promise<void>, alive: () => boolean): Promise<void> {
    const cq = Math.min(q, 1.3);
    const rnd = new Rand(881);
    // the heavy deck's masses, and the calm sky's long flat rafts of stratocumulus (wider, more of them, all different)
    const sizes: Record<Tone, [number, number][]> = {
      light: [
        [900, 190],
        [1120, 220],
        [720, 160],
        [1300, 240],
        [980, 200],
        [820, 170],
        [1200, 210],
        [640, 150],
      ],
      heavy: [
        [760, 210],
        [980, 250],
        [620, 180],
        [1120, 280],
        [840, 230],
        [700, 200],
      ],
    };
    for (const tone of ['light', 'heavy'] as Tone[]) {
      const list = sizes[tone];
      for (let i = 0; i < list.length; i++) {
        const [w, h] = list[i]!;
        const k = tone === 'heavy' ? 1.1 : 1;
        // (as kept from an earlier visit at this size, artCache.ts)
        const cv = await paintedOnce(artKey(`sky-${tone}-${i}`, cq), () =>
          (tone === 'heavy' ? paintMass : paintCloud)(7000 + i * 31 + (tone === 'heavy' ? 500 : 0), w * k, h * k, cq, tone),
        );
        this.sets[tone].push({ cv, lv: cloudLevels(cv).map(toGpu), w: w * k, h: h * k, tone });
        await tick();
        if (!alive()) return;
      }
    }
    const make = (tone: Tone, n: number): void => {
      for (let i = 0; i < n; i++) {
        const u = Math.pow(rnd.next(), 1.5);
        const y = HORIZON - 40 - (HORIZON - 40 - PAINT.y0) * u;
        const depth = clamp((HORIZON - y) / Math.min(HORIZON - PAINT.y0, 700), 0, 1);
        const k = 0.34 + 1.18 * Math.pow(depth, 0.9);
        const spr = rnd.pick(this.sets[tone]);
        const kk = k * rnd.range(0.82, 1.2);
        // toward the horizon the calm rafts flatten (seen edge-on), so the sky recedes
        const ky = kk * (tone === 'light' ? 0.45 + 0.55 * depth : 1);
        this.insts.push({
          spr,
          x0: rnd.range(PAINT.x0 - 400, PAINT.x1 + 400),
          y: y - spr.h * ky * 0.62,
          k: kk,
          ky,
          flip: rnd.chance(0.5),
          a: rnd.range(0.55, 1),
          sp: 0.2 + 0.8 * k * 0.7,
          thr: rnd.next(),
          depth,
          rain: rainFor(this.insts.length + (tone === 'heavy' ? 1000 : 0)),
        });
      }
    };
    const extra = Math.min(2.2, (HORIZON - PAINT.y0) / 720);
    // (as many to the world unit along the course as there were over the harbor)
    const dens = (PAINT.x1 - PAINT.x0 + 800) / 3170;
    make('light', Math.round(30 * extra * dens));
    make('heavy', Math.round(34 * extra * dens));
    // the veil: low banks of cloud, a noise field stretched along the wind and thickening toward the horizon,
    // painted soft (low resolution) and scaled up
    const vw = PAINT.x1 - PAINT.x0;
    const vh = HORIZON - PAINT.y0 + 30;
    const vres = 0.25;
    const veil = new SoftLayer(PAINT.x0, PAINT.y0, vw, vh, vres);
    // (its pixels as kept from an earlier visit, artCache.ts: the same at every size)
    const veilKey = artKey('sky-veil', vres);
    const keptVeil = await restoreValue<HTMLCanvasElement>(veilKey);
    if (keptVeil && keptVeil.width === veil.cv.width && keptVeil.height === veil.cv.height) veil.cv = keptVeil;
    else {
      this.paintVeil(veil, vres);
      keepValue(veilKey, veil.cv);
    }
    veil.freeze();
    this.veil = veil;
    this.paintShaft(rnd);
  }

  /** the veil's noise field, into its layer */
  private paintVeil(veil: SoftLayer, vres: number): void {
    const vn = makeNoise2D(5151);
    const vimg = veil.ctx.createImageData(veil.cv.width, veil.cv.height);
    const VW = veil.cv.width;
    // (the sky repeats along the course every PAINT's width: the noise at x is blended with the noise a period back, so
    // the veil's two ends meet without a seam)
    const per = (fx: (x: number) => number, x: number): number => {
      const u = x / VW;
      return fx(x) * (1 - u) + fx(x - VW) * u;
    };
    for (let y = 0; y < veil.cv.height; y++) {
      const wy = PAINT.y0 + y / vres;
      const depth = clamp((HORIZON - wy) / (HORIZON - PAINT.y0), 0, 1);
      const env = 0.3 + 0.7 * Math.pow(1 - depth, 0.7);
      for (let x = 0; x < VW; x++) {
        const f = per((xx) => fbm(vn, xx * 0.022, y * (0.09 + 0.1 * depth)), x) * env * 1.6;
        const a = smooth((f - 0.34) / 0.4);
        const tone = 0.55 + 0.45 * per((xx) => fbm(vn, xx * 0.05 + 31, y * 0.2 + 7), x);
        const i = (y * veil.cv.width + x) * 4;
        vimg.data[i] = 150 + 50 * tone;
        vimg.data[i + 1] = 162 + 46 * tone;
        vimg.data[i + 2] = 170 + 40 * tone;
        vimg.data[i + 3] = a * 190;
      }
    }
    veil.ctx.save();
    veil.ctx.setTransform(1, 0, 0, 1, 0, 0);
    veil.ctx.putImageData(vimg, 0, 0);
    veil.ctx.restore();
  }

  /** one rain shaft (a soft slanted band, drawn at several widths) */
  private paintShaft(rnd: Rand): void {
    const sw = 170;
    const sh = 220;
    const sc = makeCanvas(sw * 0.5, sh * 0.5);
    const sx = sc.getContext('2d')!;
    sx.scale(0.5, 0.5);
    for (let i = 0; i < 46; i++) {
      const x = rnd.range(30, sw - 30);
      sx.strokeStyle = rgba('#7C8A94', rnd.range(0.05, 0.14));
      sx.lineWidth = rnd.range(1.5, 4);
      sx.beginPath();
      sx.moveTo(x, rnd.range(0, 30));
      sx.lineTo(x - 28, sh - rnd.range(0, 40));
      sx.stroke();
    }
    sx.globalCompositeOperation = 'destination-in';
    const mg = sx.createLinearGradient(0, 0, 0, sh);
    mg.addColorStop(0, 'rgba(0,0,0,0.9)');
    mg.addColorStop(0.7, 'rgba(0,0,0,0.6)');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = mg;
    sx.fillRect(0, 0, sw, sh);
    const eg = sx.createLinearGradient(0, 0, sw, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(0.3, 'rgba(0,0,0,1)');
    eg.addColorStop(0.7, 'rgba(0,0,0,1)');
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = eg;
    sx.fillRect(0, 0, sw, sh);
    this.shaft = sc;
  }

  /** the sky's colour low down, near the horizon (where the far headland stands), for the rain's haze over it */
  hazeColor(env: Env): string {
    const { storm, overcast } = env;
    const at = (k: 'mid' | 'low') => {
      const a = SKY_STOPS.calm[k];
      const b = SKY_STOPS.over[k];
      const c = SKY_STOPS.storm[k];
      return [a[0] + (b[0] - a[0]) * overcast, a[1] + (b[1] - a[1]) * overcast, a[2] + (b[2] - a[2]) * overcast].map((v, i) => v + (c[i]! - v) * storm);
    };
    const lo = at('low');
    const mid = at('mid');
    return mixRgb(lo, mid, 0.12);
  }

  /** the sky wash, the sun's glow, the clouds and the veil; `phase` is the wind's integral (never jumps) */
  draw(ctx: CanvasRenderingContext2D, env: Env, phase: number, view: { x0: number; x1: number; y0: number; y1: number }): void {
    const { storm, overcast } = env;
    const mix3 = (k: 'top' | 'mid' | 'low') => {
      const a = SKY_STOPS.calm[k];
      const b = SKY_STOPS.over[k];
      const c = SKY_STOPS.storm[k];
      const ab = [a[0] + (b[0] - a[0]) * overcast, a[1] + (b[1] - a[1]) * overcast, a[2] + (b[2] - a[2]) * overcast];
      return mixRgb(ab, c, storm);
    };
    const y0 = Math.min(view.y0, PAINT.y0);
    const g = ctx.createLinearGradient(0, y0, 0, HORIZON + 6);
    g.addColorStop(0, mix3('top'));
    g.addColorStop(0.55, mix3('mid'));
    g.addColorStop(1, mix3('low'));
    ctx.globalAlpha = 0.93;
    ctx.fillStyle = g;
    ctx.fillRect(view.x0, y0, view.x1 - view.x0, HORIZON + 6 - y0);
    ctx.globalAlpha = 1;
    const glow = (1 - overcast * 0.7) * (1 - storm);
    if (glow > 0.01) {
      const gx = 190;
      const gy = HORIZON - 70;
      const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 520);
      rg.addColorStop(0, `rgba(255,248,226,${0.62 * glow})`);
      rg.addColorStop(0.35, `rgba(250,240,214,${0.26 * glow})`);
      rg.addColorStop(1, 'rgba(250,240,214,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(gx - 520, gy - 520, 1040, 640);
    }
    if (this.veil && overcast > 0.02) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      // the veil repeats along the course: its copies across the view
      const P = PAINT.x1 - PAINT.x0;
      for (let k = Math.floor((view.x0 - PAINT.x0) / P); PAINT.x0 + k * P < view.x1; k++) {
        ctx.save();
        ctx.translate(k * P, 0);
        this.veil.draw(ctx, overcast * (0.5 + 0.35 * storm));
        ctx.restore();
      }
    }
    const lightA = (1 - storm) * (0.66 + 0.3 * overcast);
    const heavyA = clamp(storm * 1.05 + overcast * 0.12, 0, 1);
    this.drawSet(ctx, 'light', lightA, phase, 0, view);
    this.drawSet(ctx, 'heavy', heavyA, phase, storm, view);
  }

  private drawSet(ctx: CanvasRenderingContext2D, tone: Tone, alpha: number, phase: number, level: number, view: { x0: number; x1: number; y0: number; y1: number }): void {
    if (alpha < 0.01) return;
    const span = PAINT.x1 - PAINT.x0 + 800;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    // device pixels per world unit
    const S = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
    for (const c of this.insts) {
      if (c.spr.tone !== tone) continue;
      // the heavy clouds come in one by one with the storm; the light ones are all there
      const appear = tone === 'heavy' ? clamp((level * 1.25 + 0.1 - c.thr * 0.9) / 0.25, 0, 1) : 1;
      if (appear <= 0) continue;
      const w = c.spr.w * c.k;
      const h = c.spr.h * c.ky;
      // the clouds repeat every span along the course: this one's copy nearest the view
      const vl = view.x0 - 400;
      const x = vl + (((c.x0 - vl - phase * c.sp) % span) + span) % span;
      if (x + w < view.x0 || x > view.x1 || c.y + h < view.y0 || c.y > HORIZON + 4) continue;
      ctx.globalAlpha = clamp(alpha * c.a * appear, 0, 1);
      // the level whose pixels are closest to (and no fewer than) the screen's, along the axis that needs more
      const shrink = Math.min(c.spr.cv.width / Math.max(1, w * S), c.spr.cv.height / Math.max(1, h * S));
      const img = c.spr.lv[Math.min(c.spr.lv.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, shrink)))))]!;
      if (c.flip) {
        ctx.save();
        ctx.translate(x + w, c.y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
      } else ctx.drawImage(img, x, c.y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The rain, falling from the clouds' bases. Each cloud carries its own drops, drifting with it, as many as the weather
   * gives: none in fair weather, a drizzle from the grey rafts as it clouds over, a downpour from the storm's deck, slanted
   * by the wind. A cloud rains down to the ground under it: one over the horizon on the far sea (short, thin, slow, and
   * drawn before the land, `far`), one high overhead down to the foreground (long, fast, drawn over everything).
   * `rainT` is the rain's own clock (an integral of time, so it never jumps).
   */
  drawRain(ctx: CanvasRenderingContext2D, env: Env, phase: number, rainT: number, view: { x0: number; x1: number; y0: number; y1: number }, far: boolean): void {
    const wet = clamp(env.storm * 1.1 + env.squall * 0.3, 0, 1);
    const drizzle = clamp((env.overcast - 0.3) / 0.7, 0, 1) * (1 - env.storm);
    if (wet < 0.01 && drizzle < 0.01) return;
    const heavyA = clamp(env.storm * 1.05 + env.overcast * 0.12, 0, 1);
    const lightA = (1 - env.storm) * (0.66 + 0.3 * env.overcast);
    const slant = 0.16 + 0.34 * env.wind;
    const span = PAINT.x1 - PAINT.x0 + 800;
    const bottom = view.y1 + 10;
    // three strokes by nearness: the far rain thin and pale, the near bold
    const paths = [new Path2D(), new Path2D(), new Path2D()];
    const used = [false, false, false];
    for (const c of this.insts) {
      const u = c.depth;
      if (far !== u < 0.3) continue;
      const heavy = c.spr.tone === 'heavy';
      // how much it rains from this cloud: the storm's deck as it gathers (each cloud as it comes in), the calm rafts
      // only a drizzle, and only once it has clouded over
      const dens = heavy
        ? clamp((env.storm * 1.25 + 0.1 - c.thr * 0.9) / 0.25, 0, 1) * clamp(heavyA * c.a * 1.3, 0, 1) * (0.12 + 0.88 * wet)
        : drizzle * 0.2 * clamp(lightA * c.a * 1.3, 0, 1);
      const w = c.spr.w * c.k;
      const n = Math.floor(RAIN_DROPS * dens * clamp(w / 900, 0.4, 1.4));
      if (n < 1) continue;
      const vl = view.x0 - 400;
      const x = vl + (((c.x0 - vl - phase * c.sp) % span) + span) % span;
      if (x + w < view.x0 - 120 || x > view.x1 + 40) continue;
      const h = c.spr.h * c.ky;
      const yb = c.y + h * (heavy ? 0.79 : 0.75);
      const yl = Math.min(bottom, HORIZON + 6 + (bottom - HORIZON) * Math.pow(u, 1.4));
      const L = yl - yb;
      if (L < 12) continue;
      // nearer rain falls faster across the picture and draws longer streaks; a storm's falls harder still
      const v = (240 + 900 * u) * (0.85 + 0.35 * wet);
      const len0 = (4 + 17 * u) * (0.65 + 0.6 * wet);
      const b = u < 0.3 ? 0 : u < 0.62 ? 1 : 2;
      const p = paths[b]!;
      const r = c.rain;
      for (let j = 0; j < n; j++) {
        const fall = (r[j * 4 + 1]! * L + rainT * v * r[j * 4 + 2]!) % L;
        const y = yb + fall;
        const len = Math.min(len0 * r[j * 4 + 3]!, yl - y);
        if (len < 1) continue;
        // under the body of the cloud (its sprite has a margin), drifting with the wind as it falls
        const dx = x + w * (0.14 + 0.72 * r[j * 4]!) - fall * slant;
        p.moveTo(dx, y);
        p.lineTo(dx - slant * len, y + len);
        used[b] = true;
      }
    }
    ctx.save();
    ctx.lineCap = 'round';
    const looks: [string, number][] = [['rgba(204,215,222,0.3)', 0.5], ['rgba(214,226,232,0.38)', 0.8], ['rgba(228,238,244,0.46)', 1.15]];
    for (let b = 0; b < 3; b++) {
      if (!used[b]) continue;
      ctx.strokeStyle = looks[b]![0];
      ctx.lineWidth = looks[b]![1];
      ctx.stroke(paths[b]!);
    }
    ctx.restore();
  }

  /** slanted rain shafts hanging from the cloud over the far sea (drawn after the sea, before the land) */
  drawShafts(ctx: CanvasRenderingContext2D, env: Env, phase: number, view: { x0: number; x1: number }): void {
    const a = clamp(env.storm * 1.2 - 0.05, 0, 1) * 0.8;
    if (!this.shaft || a < 0.02) return;
    ctx.imageSmoothingEnabled = true;
    const span = 2600;
    const n = Math.ceil((9 * (view.x1 - view.x0 + 600)) / span);
    for (let i = 0; i < n; i++) {
      const sc = 0.8 + ((i * 37) % 10) / 10;
      const w = 170 * sc * 1.8;
      const h = 220 * sc * 0.9;
      const vl = view.x0 - 420;
      const x = vl + ((((i * 311 * (span / 2600) - phase * (0.5 + 0.04 * (i % 9)) - vl) % (span * n / 9)) + span * n / 9) % (span * n / 9));
      const y = HORIZON - h * 0.86 + (i % 3) * 8;
      ctx.globalAlpha = a * (0.55 + 0.45 * (((i * 17) % 7) / 7));
      ctx.drawImage(this.shaft, x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }
}
