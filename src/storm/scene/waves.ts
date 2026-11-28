/**
 * The voyage's waves (docs/STORM_VOYAGE_SPEC.md, Waves), drawn from the painted sprites of waveArt.ts, scaled and placed
 * per frame:
 *  - LaneSea: a lane's own sea. Breaking waves roll in from the right against the boats, their height following the
 *    lane's convoy's monthly fall (eased, so it never pops); a rising month leaves only low, following swells. The
 *    boats read it (rideAt) so they ride up the faces they sail into.
 *  - HitWaves: the waves that strike ONE boat (or the ship), each sized by that boat's own industry's fall. A wave
 *    rises ahead of the bow, breaks over it (the boat pitches hard, the bow buried, green water over the deck, spray
 *    flung up and aft) and passes astern. It adds no damage; the setback is the boat's own x, which the money moves.
 */
import { Rand, clamp } from '../../scene/prng';
import { SQUALL_FALL } from '../types';
import { CREST_LENS, type WaveArt, type WaveKind, type WaveSpr } from './waveArt';

const sm = (v: number): number => {
  const x = clamp(v, 0, 1);
  return x * x * (3 - 2 * x);
};

/** a wave's size, 0 … 1, from the fall that sends it (a 25% fall or worse is the biggest; a small fall is a slap) */
export const waveSize = (fall: number): number => (fall < 0.002 ? 0 : Math.pow(clamp(fall / SQUALL_FALL, 0, 1), 0.7));
/** a lane's sea height from its convoy's squall (its fall over SQUALL_FALL) */
export const seaHeight = (squall: number): number => Math.pow(clamp(squall, 0, 1), 0.75);

/** draw a wave of height a (0 … 1) whose crest is at xc, its waterline at y, blending swell, steep sea and breaker */
function putWave(ctx: CanvasRenderingContext2D, art: WaveArt, a: number, v: number, xc: number, y: number, k: number, alpha: number, flip: boolean, calm: boolean, kx = 1): void {
  const ac = calm ? Math.min(a, 0.4) : a;
  const t = sm((ac - 0.1) / 0.35);
  const u = calm ? 0 : sm((ac - 0.5) / 0.3);
  const put = (kind: WaveKind, al: number): void => {
    if (al < 0.02) return;
    const list = art.waves[kind];
    // (the variant may be negative or not yet a number at the start of play: an undefined sprite here threw, and the
    // throw ended the frame before any boat was drawn)
    if (!list || !list.length) return;
    const n = list.length;
    const s: WaveSpr | undefined = list[Number.isFinite(v) ? ((Math.floor(v) % n) + n) % n : 0];
    if (!s) return;
    ctx.globalAlpha = al;
    if (flip) {
      ctx.save();
      ctx.translate(xc, y - s.base * k);
      ctx.scale(-1, 1);
      ctx.drawImage(s.cv, -s.xc * k * kx, 0, s.w * k * kx, s.h * k);
      ctx.restore();
    } else ctx.drawImage(s.cv, xc - s.xc * k * kx, y - s.base * k, s.w * k * kx, s.h * k);
  };
  if (u < 1) {
    if (t < 1) put('swell', alpha);
    put('steep', alpha * t);
  }
  put('break', alpha * u);
  ctx.globalAlpha = 1;
}
/** a crest's height in sprite units at sea height a (the three kinds' own heights, blended as they are drawn) */
const crestH = (a: number): number => 11 + 9 * sm((a - 0.1) / 0.35) + 10 * sm((a - 0.5) / 0.3);

interface Crest {
  x0: number;
  row: number;
  th: number;
  hgt: number;
  sp: number;
  /** which sprite of art.crests (length class * 2 + variant), its stretch, its length in units and its depth jitter */
  ci: number;
  kx: number;
  len: number;
  yo: number;
}
const SPAN = 3200;

export class LaneSea {
  /** the sea's height now (0 … 1) and the following swell's, eased */
  amp = 0;
  calm = 0.2;
  private phase = 0;
  private fphase = 0;
  private rows: number[] = [];
  private against: Crest[] = [];
  private follow: Crest[] = [];
  /** this frame's crests: centre x, y (waterline), height a, scale, stretch, sprite, half length (px), following */
  private ix = new Float32Array(320);
  private iy = new Float32Array(320);
  private ia = new Float32Array(320);
  private ik = new Float32Array(320);
  private iw = new Float32Array(320);
  private ic = new Uint8Array(320);
  private ih = new Float32Array(320);
  private ifl = new Uint8Array(320);
  private n = 0;
  private reduced = false;

  constructor(y0: number, y1: number, nRows: number, seed: number) {
    const r = new Rand(seed);
    for (let i = 0; i < nRows; i++) this.rows.push(y0 + 8 + ((y1 - y0 - 16) * i) / Math.max(1, nRows - 1));
    for (let ri = 0; ri < nRows; ri++) {
      // a row is a chain of crests of many lengths, never the same sprite twice running, with gaps and depth jitter;
      // the denser rows come in only as the sea builds
      const rowTh = (ri % 2) * 0.22;
      const sp = (0.8 + 0.4 * (ri / Math.max(1, nRows - 1))) * r.range(0.9, 1.1);
      let x = r.range(0, 260);
      let prev = -1;
      let k = 0;
      while (x < SPAN - 120) {
        let ci = r.int(0, 5);
        if (ci === prev) ci = (ci + 1 + r.int(0, 4)) % 6;
        prev = ci;
        const len = CREST_LENS[ci >> 1]! * r.range(0.65, 1.3);
        const c: Crest = { x0: x, row: ri, th: rowTh + r.next() * 0.55, hgt: r.range(0.7, 1.25), sp, ci, kx: len / CREST_LENS[ci >> 1]!, len, yo: r.range(-4, 4) };
        this.against.push(c);
        if (k++ % 3 === 0) this.follow.push({ ...c, th: 0, hgt: r.range(0.6, 1), kx: c.kx * 1.2, len: len * 1.2 });
        x += len * r.range(1.05, 1.9) + 20;
      }
    }
  }

  /** ease toward this month's height (a scrub or reduced motion places it); the crests slide on their own clock */
  update(dt: number, target: number, settled: boolean, reduced: boolean): void {
    this.reduced = reduced;
    if (settled) this.amp = target;
    else this.amp += clamp(target - this.amp, -dt / 1.4, dt / 0.45);
    this.calm = 0.2 * (1 - sm(this.amp * 3));
    if (!reduced) {
      this.phase += dt * (34 + 46 * this.amp);
      this.fphase += dt * 14;
    }
  }

  /** place this frame's crests for the stretch in view, only about the convoy (reach: the stretch it covers, the sea
   *  rolling in from further to the right); the boats ride them, then draw() paints them. ref is the lane's scale */
  step(view: { x0: number; x1: number }, ref: number, reach: { x0: number; x1: number }, t: number): void {
    this.n = 0;
    const lo = Math.max(view.x0, reach.x0 - 520) - 200;
    const hi = Math.min(view.x1, reach.x1 + 1300) + 200;
    const nr = this.rows.length;
    for (const [cs, travel, dir, flip] of [[this.against, this.phase, -1, 0], [this.follow, this.fphase, 1, 1]] as const) {
      for (const c of cs) {
        const raw = flip ? this.calm : (this.amp - c.th * 0.6) / 0.4;
        const a0 = clamp(raw, 0, 1) * c.hgt;
        if (a0 < 0.04) continue;
        const base = (((c.x0 + dir * travel * c.sp) % SPAN) + SPAN) % SPAN;
        for (let m = Math.floor((lo - base) / SPAN); base + m * SPAN <= hi; m++) {
          const x = base + m * SPAN + c.len * 0.5;
          if (x < lo || this.n >= 320) continue;
          // fades away from the convoy: full over its stretch, thinning to the left and out to the right
          const e = sm((x - (reach.x0 - 520)) / 330) * sm((reach.x1 + 1100 - x) / 450);
          const a = a0 * e;
          if (a < 0.04) continue;
          const o = this.n++;
          const rowT = nr > 1 ? c.row / (nr - 1) : 0.5;
          this.ix[o] = x;
          this.iy[o] = this.rows[c.row]! + c.yo + (this.reduced ? 0 : Math.sin(t * 0.8 + c.x0) * 1.6 * a);
          this.ia[o] = a;
          this.ik[o] = ref * (0.55 + 0.45 * a) * (0.82 + 0.3 * rowT);
          this.iw[o] = c.kx;
          this.ic[o] = c.ci;
          this.ih[o] = ((c.len + 40) * this.ik[o]!) / 2;
          this.ifl[o] = flip;
        }
      }
    }
  }

  /** the surface the lane's crests add at a boat: [lift (negative is up), slope along x], as sea.ts's swellAt */
  rideAt(x: number, y: number, out: [number, number]): void {
    let h = 0;
    let dh = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.ifl[i] || Math.abs(this.iy[i]! - y) > 12) continue;
      const w = Math.max(20, this.ih[i]! * 0.55);
      const d = (x - this.ix[i]!) / w;
      if (Math.abs(d) > 2.5) continue;
      const g = Math.exp(-d * d) * crestH(this.ia[i]!) * this.ik[i]! * 0.45;
      h += g;
      dh += (-2 * d * g) / w;
    }
    out[0] = -h;
    out[1] = -dh;
  }

  /** the crests whose waterline lies in (ylo, yhi], far to near */
  draw(ctx: CanvasRenderingContext2D, art: WaveArt, ylo: number, yhi: number): void {
    for (let i = 0; i < this.n; i++) {
      const y = this.iy[i]!;
      if (y <= ylo || y > yhi) continue;
      const fl = this.ifl[i] === 1;
      const a = this.ia[i]!;
      const ac = fl || this.reduced ? Math.min(a, 0.4) : a;
      const t = sm((ac - 0.1) / 0.35);
      const u = fl || this.reduced ? 0 : sm((ac - 0.5) / 0.3);
      const k = this.ik[i]!;
      const put = (kind: WaveKind, al: number): void => {
        if (al < 0.02) return;
        const s = art.crests[kind][this.ic[i]!]!;
        ctx.globalAlpha = al;
        ctx.drawImage(s.cv, this.ix[i]! - this.ih[i]!, y - s.base * k, this.ih[i]! * 2, s.h * k);
      };
      const al = fl ? 0.55 : 0.95;
      if (u < 1) {
        if (t < 1) put('swell', al);
        put('steep', al * t);
      }
      put('break', al * u);
    }
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------------ the waves that strike one boat */

const T1 = 0.34;
const T_END = 2.1;
interface Slot {
  u: number;
  z: number;
  seed: number;
}
export interface HitPose {
  pitch: number;
  /** boat units (times the boat's scale): positive sinks the boat */
  sink: number;
  /** green water over the bow, 0 … 1 */
  water: number;
}

export class HitWaves {
  private slots: Slot[] = [];
  readonly pose: HitPose = { pitch: 0, sink: 0, water: 0 };

  get active(): boolean {
    return this.slots.length > 0;
  }
  clear(): void {
    this.slots.length = 0;
    this.pose.pitch = this.pose.sink = this.pose.water = 0;
  }
  /** a wave of size z strikes (at most three at once: in a long fall the oldest is spent by the time the next comes) */
  spawn(z: number, seed: number): void {
    if (z <= 0.01) return;
    if (this.slots.length >= 3) this.slots.shift();
    // (a seed made from the month is negative at the start, month -1: kept unsigned, so every sprite pick by seed % n
    // is a real index)
    this.slots.push({ u: 0, z, seed: seed >>> 0 });
  }
  /** advance; pace scales their time with the playing speed (a month is shorter at 5x) */
  update(dt: number, pace: number): void {
    const p = this.pose;
    p.pitch = p.sink = p.water = 0;
    for (const s of this.slots) s.u += dt * pace;
    this.slots = this.slots.filter((s) => s.u < T_END);
    for (const s of this.slots) {
      const v = s.u - T1;
      const pre = sm(s.u / T1) * (v < 0 ? 1 : Math.exp(-v / 0.2));
      p.pitch += -0.08 * s.z * pre;
      p.sink += -2 * s.z * pre;
      if (v > 0) {
        p.pitch += 0.34 * s.z * Math.exp(-v / 0.5) * Math.sin((2 * Math.PI * v) / 0.95) * sm(v / 0.12);
        p.sink += 8 * s.z * sm(v / 0.15) * Math.exp(-v / 0.45);
        p.water += s.z * sm(v / 0.1) * (1 - sm((v - 0.3) / 0.8));
      }
    }
    p.pitch = clamp(p.pitch, -0.3, 0.42);
    p.water = Math.min(1, p.water);
  }

  /** each wave's crest, size and brightness now */
  private shape(s: Slot, bowX: number, hull: number): { xc: number; a: number; al: number } {
    const v = s.u - T1;
    const e = sm(s.u / T1);
    const xc = bowX + 1.05 * hull * (1 - e) - Math.max(0, v) * 0.55 * hull;
    const a = s.z * (0.4 + 0.6 * e) * (1 - 0.6 * sm((v - 0.5) / 1.2));
    return { xc, a, al: sm(s.u / 0.12) * (1 - sm((s.u - 1.4) / 0.65)) };
  }

  /** the waves behind the boat (the part of the sea it is in), before it is drawn; y is its waterline */
  drawBehind(ctx: CanvasRenderingContext2D, art: WaveArt, bowX: number, y: number, s: number): void {
    for (const sl of this.slots) {
      const w = this.shape(sl, bowX, 101 * s);
      putWave(ctx, art, w.a, sl.seed % 3, w.xc, y + 2 * s, s * (0.3 + 0.32 * w.a), w.al * 0.96, false, false);
    }
  }

  /** the green water over the bow and the spray flung up and aft, after the boat is drawn (bow at bowX, bowY) */
  drawOver(ctx: CanvasRenderingContext2D, art: WaveArt, bowX: number, bowY: number, pitch: number, s: number): void {
    const wt = this.pose.water;
    if (wt > 0.02) {
      const sh = art.sheets[this.slots[0]!.seed % art.sheets.length]!;
      const ks = s * 0.52 * (0.45 + 0.6 * wt);
      ctx.save();
      ctx.translate(bowX, bowY);
      ctx.rotate(pitch);
      ctx.globalAlpha = clamp(wt * 1.3, 0, 0.85);
      ctx.drawImage(sh.cv, -sh.w * ks * 0.95, -(sh.h - 8) * ks, sh.w * ks, sh.h * ks);
      ctx.restore();
    }
    for (const sl of this.slots) {
      const v = sl.u - T1;
      if (v < 0 || v > 1.1) continue;
      const r = new Rand(sl.seed * 31 + 7);
      const n = Math.round(3 + 4 * Math.min(1, s));
      for (let i = 0; i < n; i++) {
        const ang = Math.PI * (1.1 + 0.4 * r.next());
        const sp = (120 + 170 * r.next()) * s * (0.6 + 0.6 * sl.z);
        const x = bowX + Math.cos(ang) * sp * v;
        const y = bowY - 8 * s + Math.sin(ang) * sp * v + 0.5 * 430 * s * v * v;
        const sz = (12 + 22 * r.next()) * s * (0.6 + 0.8 * sl.z) * clamp(0.5 + v * 1.4, 0, 1.3);
        ctx.globalAlpha = clamp(sl.z * (1 - sm(v / 1.0)) * sm(v / 0.05) * 0.95, 0, 0.95);
        const pf = art.puffs[(sl.seed + i) % art.puffs.length]!;
        ctx.drawImage(pf.cv, x - sz / 2, y - sz / 2, sz, sz);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * A big ship's hit, over the hull (after it is drawn): the breaker runs aft along its side in front of the hull's
   * foot, and green water lies across its deck behind the bow (bow and stern at the waterline, y its height).
   */
  drawShip(ctx: CanvasRenderingContext2D, art: WaveArt, bowX: number, sternX: number, y: number, pitch: number, s: number): void {
    const L = bowX - sternX;
    for (const sl of this.slots) {
      const v = sl.u - T1;
      if (v < -0.04 || v > 1.6) continue;
      const al = sm((v + 0.04) / 0.12) * (1 - sm((v - 0.7) / 0.9)) * sl.z;
      if (al < 0.02) continue;
      const cs = art.crests.break[4 + (sl.seed % 2)]!;
      const cx = bowX - 0.12 * L - Math.max(0, v) * 0.5 * L;
      const k = s * 0.8 * (0.55 + 0.45 * sl.z);
      ctx.save();
      ctx.translate(cx, y);
      ctx.rotate(pitch * 0.6);
      ctx.globalAlpha = clamp(al * 1.1, 0, 0.95);
      const w = L * 0.9;
      ctx.drawImage(cs.cv, -w / 2, -cs.base * k, w, cs.h * k);
      ctx.restore();
    }
    const wt = Math.min(1, this.pose.water * 1.9);
    if (wt > 0.02) {
      const sh = art.sheets[1]!;
      for (let j = 0; j < 3; j++) {
        const ks = s * 0.62 * (0.45 + 0.6 * wt) * (1 - 0.12 * j);
        ctx.save();
        ctx.translate(bowX - j * 0.27 * L, y - (13 + 2 * j) * s);
        ctx.rotate(pitch);
        ctx.globalAlpha = clamp(wt * 1.2 - 0.2 * j, 0, 0.82);
        ctx.drawImage(sh.cv, -sh.w * ks * 0.95, -(sh.h - 8) * ks, sh.w * ks, sh.h * ks);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
}
