/**
 * The painted waves (docs/STORM_VOYAGE_SPEC.md, Waves): a swell, a steep sea and a breaking wave, each a few
 * variants, painted once into sprites in the boats' watercolor manner (a slate-green wash lit on the face toward the
 * upper left and sunk on the back, broken ink at the contour, foam as dry-brush white, the lip of a breaker curling
 * over a dark hollow), then the green water that comes over a bow and the spray thrown off a hit. Every sprite
 * is in boat units (a hull is 101 long), its waterline at `base`, its crest at `xc`: the waves move left, the face to
 * the left, so the boats sail into them.
 */
import { Rand } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { granulate, paintForm, smoothPoly, spriteCtx, type Pt } from './boatInk';
import { archLine, brushBand, brushProfile } from './paintkit';
import { toGpu } from './cpu';

export type WaveKind = 'swell' | 'steep' | 'break';
export interface WaveSpr {
  cv: HTMLCanvasElement;
  w: number;
  h: number;
  /** the crest's x and the waterline's y in the sprite (units) */
  xc: number;
  base: number;
}
export const WAVE_W = 250;
export const WAVE_H = 140;
export const WAVE_BASE = 124;
/** how tall each kind stands above its waterline (units), before it is scaled */
export const KIND_H: Record<WaveKind, number> = { swell: 30, steep: 62, break: 92 };
export interface CrestSpr extends WaveSpr {
  /** the crest's length in units (the sprite is a little wider) */
  len: number;
}
export const CREST_LENS = [110, 190, 290] as const;
export const CREST_H = 70;
export const CREST_BASE = 58;
export interface WaveArt {
  waves: Record<WaveKind, WaveSpr[]>;
  /** green water over a bow: a rolling sheet with a foam edge, drawn after the boat */
  /** crest lines: a long broken crest and its face, the sea's rows are chains of these (three lengths, a few variants of each kind) */
  crests: Record<WaveKind, CrestSpr[]>;
  sheets: WaveSpr[];
  /** a cloud of spray and a burst thrown up and aft from a bow, drawn after the boat */
  puffs: WaveSpr[];
}

const FOAM = '#FBFAF3';
const dab = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number, rot = 0): void => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  c.fillStyle = rgba(FOAM, a);
  c.fill();
};

/** the profile's height (0 … 1) at u across the sprite: a long back slope to the right of the crest, a steeper face to the left */
const shape = (u: number, uc: number, face: number, round = false): number => {
  if (u <= 0 || u >= 1) return 0;
  if (round) {
    const v = u < uc ? Math.pow(u / uc, face) : Math.pow((1 - u) / (1 - uc), 0.8);
    return Math.sin(Math.min(1, v) * Math.PI * 0.5) ** 1.2;
  }
  // a fin: the face steepens toward the crest, the back runs out long and concave
  return u < uc ? Math.pow(u / uc, face) : Math.pow((1 - u) / (1 - uc), 1.7);
};

function paintWave(kind: WaveKind, seed: number, q: number): WaveSpr {
  const r = new Rand(seed);
  const { cv, ctx: c } = spriteCtx(WAVE_W, WAVE_H, q, 0, 0);
  const B = WAVE_BASE;
  const h = KIND_H[kind] * r.range(0.9, 1.08);
  const uc = kind === 'break' ? r.range(0.34, 0.4) : kind === 'steep' ? r.range(0.36, 0.43) : r.range(0.4, 0.5);
  const face = kind === 'break' ? 2.4 : kind === 'steep' ? 1.7 : 1.1;
  const x0 = 8;
  const x1 = WAVE_W - 8;
  const top: Pt[] = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    top.push([x0 + u * (x1 - x0), B - h * shape(u, uc, face, kind === 'swell') * (1 + 0.035 * Math.sin(i * 1.9 + seed))]);
  }
  const pts: Pt[] = [[x0, B + 1], ...top, [x1, B + 1]];
  const poly = smoothPoly(pts, 4, true);
  const xc = x0 + uc * (x1 - x0);
  // the water: slate-green, lit on the face (toward the light), sunk and cold on the back
  paintForm(c, poly, '#5E8C91', r, { light: '#A9D0C6', shade: '#2D4C5A', alpha: 0.9, layers: 4, lightA: 0.34, shadeA: 0.3, ink: '#2B4651', inkA: 0.5, inkW: 0.55, speck: 160, dash: [6, 16], gap: [1, 4] });
  c.save();
  c.beginPath();
  for (let i = 0; i < poly.length; i += 2) (i ? c.lineTo(poly[i]!, poly[i + 1]!) : c.moveTo(poly[i]!, poly[i + 1]!));
  c.clip();
  // long dragged strokes along the back slope (dark, then lifted), following the swell's line
  for (let k = 0; k < 7; k++) {
    const u = r.range(uc + 0.05, 0.9);
    const y = B - h * shape(u, uc, face, kind === 'swell') * r.range(0.3, 0.85);
    const len = r.range(36, 90);
    const dark = k % 3 !== 2;
    brushBand(c, archLine(x0 + u * (x1 - x0) - len * 0.4, y, len, r.range(-2, 2), 0.7, r.range(0, 6), 10), brushProfile(r.range(1.6, 3.4), 0.3), dark ? '#2F505C' : '#CFE3DD', dark ? 0.3 : 0.4, r, { layers: 2, bristles: 2 });
  }
  // the face: lifted green light on it, and the dark of its foot where it drops to the trough
  for (let k = 0; k < 5; k++) {
    const u = r.range(0.04, uc - 0.02);
    const y = B - h * shape(u, uc, face, kind === 'swell') * r.range(0.25, 0.8);
    brushBand(c, archLine(x0 + u * (x1 - x0), y, r.range(10, 26), r.range(-1, 1), 0.5, r.range(0, 6), 8), brushProfile(r.range(1.4, 2.6), 0.3), '#CFE8DE', 0.4, r, { layers: 2, bristles: 1 });
  }
  c.restore();
  const cx = xc;
  const cy = B - h;
  if (kind !== 'swell') {
    // the foam cap: dry-brush white along the crest, and trailing down the face and over the back
    const n = kind === 'break' ? 70 : 34;
    for (let k = 0; k < n; k++) {
      const u = uc + r.range(-0.12, 0.17) * (kind === 'break' ? 1.2 : 0.8);
      const yy = B - h * shape(u, uc, face, false) + r.range(-1.5, 4.5);
      dab(c, x0 + u * (x1 - x0), yy, r.range(2, 8), r.range(0.8, 2.2), r.range(0.3, 0.7), r.range(-0.3, 0.3));
    }
    for (let k = 0; k < (kind === 'break' ? 30 : 12); k++) {
      const u = r.range(0.06, uc);
      dab(c, x0 + u * (x1 - x0) + r.range(-2, 2), B - h * shape(u, uc, face, false) * r.range(0.35, 0.95), r.range(0.8, 2.4), r.range(1.4, 5), r.range(0.25, 0.55), r.range(-0.4, 0.4));
    }
  } else {
    for (let k = 0; k < 10; k++) dab(c, cx + r.range(-20, 26), cy + r.range(-0.5, 3), r.range(2, 7), r.range(0.7, 1.4), r.range(0.2, 0.45), r.range(-0.15, 0.15));
  }
  if (kind === 'break') {
    // the lip: a crescent of lit water curling out over the face (toward the left) and down, over a dark hollow
    const lx = cx - 2;
    const ly = cy + 3;
    c.beginPath();
    c.moveTo(lx + 14, ly + 1);
    c.bezierCurveTo(lx + 4, ly - 12, lx - 22, ly - 13, lx - 34, ly + 8);
    c.bezierCurveTo(lx - 38, ly + 17, lx - 36, ly + 24, lx - 31, ly + 28);
    c.bezierCurveTo(lx - 30, ly + 16, lx - 18, ly + 8, lx - 4, ly + 12);
    c.bezierCurveTo(lx + 4, ly + 12, lx + 10, ly + 8, lx + 14, ly + 1);
    c.closePath();
    c.fillStyle = rgba('#8FC4B8', 0.78);
    c.fill();
    c.strokeStyle = rgba('#2B4651', 0.42);
    c.lineWidth = 0.6;
    c.stroke();
    // under the lip, the barrel's shadow
    c.beginPath();
    c.moveTo(lx - 28, ly + 22);
    c.bezierCurveTo(lx - 16, ly + 10, lx - 2, ly + 14, lx + 6, ly + 28);
    c.bezierCurveTo(lx - 4, ly + 40, lx - 20, ly + 36, lx - 28, ly + 22);
    c.fillStyle = rgba('#1F3945', 0.2);
    c.fill();
    for (let k = 0; k < 46; k++) {
      const t = r.next();
      const a = Math.PI * (0.05 + 1.0 * t);
      dab(c, lx - 10 + Math.cos(a) * 26 * (0.6 + 0.4 * r.next()) + 4, ly + 2 - Math.sin(a) * 9 + t * 22 * 0.4 + r.range(-2, 3), r.range(1.4, 5), r.range(0.8, 2), r.range(0.35, 0.8), r.range(-0.5, 0.5));
    }
    // spindrift blown off the lip, up and to the left on the wind
    c.strokeStyle = rgba('#FFFFFF', 0.5);
    c.lineWidth = 0.5;
    for (let k = 0; k < 22; k++) {
      const sx = lx - r.range(-6, 34);
      const sy = ly + r.range(-4, 12);
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx - r.range(4, 14), sy - r.range(3, 11));
      c.stroke();
      dab(c, sx - r.range(8, 20), sy - r.range(5, 16), r.range(0.4, 1.1), r.range(0.4, 0.9), r.range(0.4, 0.8));
    }
  }
  // the wave's foot: a thin white line of foam where it meets the sea, then the paper's tooth
  for (let k = 0; k < 24; k++) dab(c, r.range(x0 + 4, x1 - 4), B + r.range(-2, 1.5), r.range(2, 9), r.range(0.5, 1.2), r.range(0.15, 0.4), r.range(-0.1, 0.1));
  // the foot melts into the sea (no hard base): the lower part of the body fades out, the toes thin away
  c.save();
  c.globalCompositeOperation = 'destination-out';
  const fg = c.createLinearGradient(0, B - h * 0.38, 0, B + 3);
  fg.addColorStop(0, 'rgba(0,0,0,0)');
  fg.addColorStop(0.7, 'rgba(0,0,0,0.55)');
  fg.addColorStop(1, 'rgba(0,0,0,0.95)');
  c.fillStyle = fg;
  c.fillRect(0, B - h * 0.38, WAVE_W, h * 0.38 + 6);
  const tg = c.createLinearGradient(x0, 0, x0 + 34, 0);
  tg.addColorStop(0, 'rgba(0,0,0,0.9)');
  tg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = tg;
  c.fillRect(x0 - 8, 0, 44, WAVE_H);
  const rg = c.createLinearGradient(x1 - 70, 0, x1, 0);
  rg.addColorStop(0, 'rgba(0,0,0,0)');
  rg.addColorStop(1, 'rgba(0,0,0,0.95)');
  c.fillStyle = rg;
  c.fillRect(x1 - 70, 0, 80, WAVE_H);
  c.restore();
  granulate(cv, seed, q, 0.5);
  return { cv: toGpu(cv), w: WAVE_W, h: WAVE_H, xc, base: B };
}

/**
 * A length of crest seen from the front: its line wanders and rises and falls, its face below it is lit green at the
 * crest and sinks to a dark trough wash that fades out; a swell is only a lifted face with a pale edge, a steep sea
 * has foam cap along part of it, a breaker foam, streaks down its face and spindrift blown off to the left.
 */
function paintCrest(kind: WaveKind, len: number, seed: number, q: number): CrestSpr {
  const r = new Rand(seed);
  const W = len + 40;
  const { cv, ctx: c } = spriteCtx(W, CREST_H, q, 0, 0);
  const B = CREST_BASE;
  const hm = ({ swell: 11, steep: 20, break: 30 } as const)[kind] * r.range(0.85, 1.15);
  const ph = r.range(0, 6.28);
  const N = 22;
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const env = Math.pow(Math.sin(Math.PI * t), 0.7) * (0.78 + 0.22 * Math.sin(t * 7 + ph) + 0.12 * Math.sin(t * 17 + ph * 2));
    const x = 20 + t * len;
    const hh = hm * env;
    top.push([x, B - hh + 0.6 * Math.sin(t * 29 + ph)]);
    bot.push([x, B + 4 + hh * 0.35]);
  }
  const poly = smoothPoly([...top, ...bot.reverse()], 3, true);
  const g = c.createLinearGradient(0, B - hm, 0, B + 4 + hm * 0.35);
  g.addColorStop(0, rgba('#A6D1C6', 0.92));
  g.addColorStop(0.25, rgba('#5E8F94', 0.8));
  g.addColorStop(0.55, rgba('#2F5360', 0.28));
  g.addColorStop(0.82, rgba('#2F5360', 0));
  c.beginPath();
  for (let i = 0; i < poly.length; i += 2) (i ? c.lineTo(poly[i]!, poly[i + 1]!) : c.moveTo(poly[i]!, poly[i + 1]!));
  c.closePath();
  c.fillStyle = g;
  c.fill();
  // dragged strokes along the face, dark below and lifted above
  for (let k = 0; k < 6; k++) {
    const t0 = r.range(0, 0.6);
    const i0 = Math.floor(t0 * N);
    const yy = top[i0]![1] + r.range(1.5, 0.5 * hm + 4);
    brushBand(c, archLine(20 + t0 * len, yy, len * r.range(0.2, 0.45), r.range(-1, 1), 0.5, r.range(0, 6), 8), brushProfile(r.range(1, 2.2), 0.3), k % 2 ? '#1F3F4C' : '#CFE8DE', k % 2 ? 0.3 : 0.42, r, { layers: 2, bristles: 1 });
  }
  // the broken ink line and the pale lifted edge along the crest
  c.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    if (r.chance(0.3)) continue;
    c.strokeStyle = rgba('#2B4651', r.range(0.35, 0.6));
    c.lineWidth = r.range(0.4, 0.8);
    c.beginPath();
    c.moveTo(top[i]![0], top[i]![1]);
    c.lineTo(top[i + 1]![0], top[i + 1]![1]);
    c.stroke();
    c.strokeStyle = rgba('#E6F2EC', r.range(0.3, 0.6));
    c.lineWidth = r.range(0.6, 1.4);
    c.beginPath();
    c.moveTo(top[i]![0], top[i]![1] - 1);
    c.lineTo(top[i + 1]![0], top[i + 1]![1] - 1);
    c.stroke();
  }
  if (kind !== 'swell') {
    const f0 = r.range(0.05, 0.4);
    const f1 = Math.min(0.97, f0 + (kind === 'break' ? r.range(0.4, 0.62) : r.range(0.2, 0.36)));
    const n = kind === 'break' ? 90 : 36;
    for (let k = 0; k < n; k++) {
      const t = r.range(f0, f1);
      const i = Math.min(N, Math.round(t * N));
      const e = Math.sin(Math.PI * Math.min(1, (t - f0) / (f1 - f0)));
      dab(c, 20 + t * len, top[i]![1] + r.range(-1.5, 3.5 * e + 1), r.range(1.5, 6.5) * (0.5 + e), r.range(0.7, 1.9), r.range(0.35, 0.8), r.range(-0.3, 0.3));
    }
    if (kind === 'break') {
      for (let k = 0; k < 26; k++) {
        const t = r.range(f0, f1);
        const i = Math.min(N, Math.round(t * N));
        dab(c, 20 + t * len + r.range(-2, 2), top[i]![1] + r.range(3, hm * 0.8), r.range(0.7, 1.8), r.range(1.6, 5.5), r.range(0.25, 0.55), r.range(-0.3, 0.3));
      }
      c.strokeStyle = rgba('#FFFFFF', 0.5);
      c.lineWidth = 0.5;
      for (let k = 0; k < 18; k++) {
        const t = r.range(f0, f1);
        const i = Math.min(N, Math.round(t * N));
        const sx = 20 + t * len;
        const sy = top[i]![1] - 1;
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx - r.range(3, 11), sy - r.range(3, 10));
        c.stroke();
        dab(c, sx - r.range(6, 16), sy - r.range(4, 14), r.range(0.4, 1), r.range(0.4, 0.8), r.range(0.4, 0.8));
      }
    }
  }
  // the ends thin away: fade the first and last stretch
  c.save();
  c.globalCompositeOperation = 'destination-out';
  for (const [x0, x1] of [[0, 34], [W, W - 34]] as const) {
    const lg = c.createLinearGradient(x0, 0, x1, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0.95)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = lg;
    c.fillRect(Math.min(x0, x1), 0, 34, CREST_H);
  }
  c.restore();
  granulate(cv, seed, q, 0.45);
  return { cv: toGpu(cv), w: W, h: CREST_H, xc: W / 2, base: B, len };
}

/** green water coming over a bow: its lit upper edge rolling toward the left, a foam fringe, falling in streaks */
function paintSheet(seed: number, q: number): WaveSpr {
  const r = new Rand(seed);
  const W = 130;
  const H = 60;
  const { cv, ctx: c } = spriteCtx(W, H, q, 0, 0);
  const top: Pt[] = [[W - 6, H - 6], [W - 10, 30], [W - 30, 18], [W - 58, 13], [W - 86, 16], [W - 108, 26], [W - 122, 38], [W - 118, H - 8]];
  const poly = smoothPoly(top, 5, true);
  paintForm(c, poly, '#69A39B', r, { light: '#BDE0D3', shade: '#2F5A62', alpha: 0.78, layers: 4, lightA: 0.4, shadeA: 0.3, ink: '#2B4651', inkA: 0.4, inkW: 0.5, speck: 80, dash: [5, 14], gap: [1.5, 5] });
  for (let k = 0; k < 40; k++) {
    const u = r.next();
    dab(c, W - 14 - u * 108, 14 + 18 * Math.sin(Math.PI * Math.min(1, u * 1.05)) * (1 - u) * 0.6 + r.range(-1, 6), r.range(2, 7), r.range(0.9, 2.2), r.range(0.35, 0.8), r.range(-0.3, 0.3));
  }
  for (let k = 0; k < 16; k++) dab(c, r.range(12, W - 14), r.range(26, H - 8), r.range(0.8, 2), r.range(2, 7), r.range(0.25, 0.5), r.range(-0.2, 0.2));
  granulate(cv, seed, q, 0.5);
  return { cv: toGpu(cv), w: W, h: H, xc: 0, base: H };
}

/** a cloud of spray: drops and a few fine streaks, brighter at its core */
function paintPuff(seed: number, q: number): WaveSpr {
  const r = new Rand(seed);
  const S = 54;
  const { cv, ctx: c } = spriteCtx(S, S, q, 0, 0);
  for (let k = 0; k < 44; k++) {
    const a = r.range(0, 6.28);
    const d = Math.pow(r.next(), 0.8) * S * 0.42;
    dab(c, S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d * 0.8, r.range(0.8, 3.6) * (1 - d / (S * 0.6)), r.range(0.7, 2.6) * (1 - d / (S * 0.6)), r.range(0.3, 0.75));
  }
  c.fillStyle = rgba('#CFE2DF', 0.2);
  c.beginPath();
  c.ellipse(S / 2, S / 2, S * 0.28, S * 0.22, 0.4, 0, Math.PI * 2);
  c.fill();
  granulate(cv, seed, q, 0.35);
  return { cv: toGpu(cv), w: S, h: S, xc: S / 2, base: S / 2 };
}

export async function paintWaveArt(q: number, tick: () => Promise<void>): Promise<WaveArt> {
  const mq = Math.min(q, 1.6);
  const art: WaveArt = { waves: { swell: [], steep: [], break: [] }, crests: { swell: [], steep: [], break: [] }, sheets: [], puffs: [] };
  let s = 8100;
  for (const kind of ['swell', 'steep', 'break'] as WaveKind[]) {
    for (let i = 0; i < 3; i++) art.waves[kind].push(paintWave(kind, (s += 17), mq));
    await tick();
  }
  for (const kind of ['swell', 'steep', 'break'] as WaveKind[]) {
    for (const len of CREST_LENS) for (let v = 0; v < 2; v++) art.crests[kind].push(paintCrest(kind, len, (s += 17), mq));
    await tick();
  }
  for (let i = 0; i < 3; i++) art.sheets.push(paintSheet((s += 17), mq));
  for (let i = 0; i < 4; i++) art.puffs.push(paintPuff((s += 17), mq));
  await tick();
  return art;
}
