/**
 * The market's ship, drawn and moved: ONE three-masted barque (shipArt.ts) sails in the market's lane in place of the
 * market's 49 boats (the owner's decision, 2026-11-27: the convoy crowded into a mass). Its mainmast stands exactly at
 * courseX(market.d): that is the value; "The market" hangs under it (the flagship). It takes the boats' weather:
 *
 *  - gaining (dRate > 0) it is under sail, the bow lifting a little, a bow wave and a wake; driven back (dRate < 0) it
 *    is hove to: the courses clewed up to their yards, the topsails backed (belly the other way), the headsails
 *    hanked down, the bow into the seas, spray breaking over it, drifting astern. Blended over half a second.
 *    It never sails backward under full sail.
 *  - its condition is the market's own fall from its best (types.ts DAMAGE): torn and patched canvas from TORN, the
 *    fore and mizzen topmasts down from MAST (the market reached 55% in 1974), decks awash from AWASH (never reached).
 *    Continuous, repaired as it recovers, the same at the same month. It never sinks; nothing tows it.
 *  - its own squall (squall.ts), as the market's convoy had.
 *
 * As the boats' level-of-detail picture (boatDraw.ts drawLod): the ship's body (hull, rig, canvas, damage) is painted into
 * one canvas when its state steps (posture, topmasts, tears, the picture's scale), and each frame that picture is moved
 * with the swell: bob, pitch and heel. The water at the hull, the bow wave, the spray, the wake, the dressing line's 49
 * pennants and the market's flag at the mainmast head are drawn live over it.
 */
import { clamp } from '../../scene/prng';
import { DAMAGE, type Convoy } from '../types';
import { LANES, courseX } from './geom';
import { makeDrawCanvas, partToGpu } from './cpu';
import { artKey, paintedOnce } from './artCache';
import { swellAt, swellSlope } from './sea';
import { HitWaves } from './waves';
import type { WaveArt } from './waveArt';
import type { Env } from './env';
import type { Part, WaterSprites } from './boatArt';
import { BOWSPRIT, GAFF, MASTS, SHIP_BOX, SHIP_N, paintShipArt, type MastId, type SailArt, type ShipArt, type ForeAft } from './shipArt';

const sm = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** world px per ship unit: the hull (about 280 units) is some two and a half lone boats */
export const SHIP_S = 1;
/** the waterline of the ship in the market's lane (world y), under the lane's middle */
export const SHIP_Y = Math.round(LANES.market.y0 + (LANES.market.y1 - LANES.market.y0) * 0.7);
/** seconds from under sail to hove to, to lower or raise the topmasts, to ease the fall from its best */
/** the scale of the waves that strike the ship (a boat's wave is at the boat's own scale; the ship is far larger) */
export const WAVE_S = 1.7;
const POSTURE_S = 0.5;
const MAST_S = 1.4;
const SQUALL_S = 0.6;
const RATE_EPS = 0.0015;
/** the angle a topmast hangs at once it is down (radians about the cap; the fore's falls forward, the mizzen's aft) */
const FALL: Record<'fore' | 'mizzen', number> = { fore: 1.02, mizzen: -1.0 };

/** the state a picture shows, each 0 … 1 */
interface Look {
  back: number;
  mast: number;
  torn: number;
  awash: number;
}

const lvOf = (p: Part, pxPerUnit: number): HTMLCanvasElement => p.lv[clamp(Math.floor(Math.log2(Math.max(1, p.q / Math.max(0.05, pxPerUnit)))), 0, p.lv.length - 1)]!;

/** a square sail warped into its belly: vertical strips of the flat cloth, their heads on the yard's slant, their feet
 *  sagging in the middle with the belly (backed: the other way) and drawn up toward the yard as it is clewed up. Backed
 *  and hove to (`shv` 0 … 1) the cloth shivers: a small flutter running across it, from `t` and the sail's phase `ph` */
function drawSquare(g: CanvasRenderingContext2D, s: SailArt, x: number, yard: number, w: number, h: number, tilt: number, belly: number, clew: number, torn: number, px: number, shv = 0, t = 0, ph = 0): void {
  const N = 11;
  const lvC = lvOf(s.cloth, px);
  const lvT = lvOf(s.tears, px);
  const hh = h * (1 - 0.86 * clew);
  const m = 3.6;
  const full = (u: number): number => clamp(u, 0, 1);
  const draw = (src: HTMLCanvasElement, p: Part): void => {
    const pq = src.width / p.w;
    for (let j = 0; j < N; j++) {
      const u0 = j / N;
      const u1 = (j + 1) / N;
      const um = (u0 + u1) / 2;
      // the flutter travels across the cloth: two slow waves of different pace, strongest in the middle of the sail
      const fl = shv > 0 ? shv * (0.38 * Math.sin(t * 6.3 + ph - um * 4.1) + 0.22 * Math.sin(t * 10.1 + ph * 1.7 + um * 5.3)) * (0.55 + 0.45 * Math.sin(Math.PI * full(um))) : 0;
      const b = belly + fl;
      const sag = Math.pow(Math.sin(Math.PI * full(um)), 0.75) * 0.1 * h * b * (1 - clew);
      const head = yard + tilt * (um - 0.5) * w * 2 - 0.012 * h * b * Math.sin(Math.PI * full(um));
      const foot = head + hh + sag;
      const sx0 = (-m - p.ox + u0 * (w + 2 * m)) * pq;
      const sxw = ((w + 2 * m) / N) * pq;
      // seen from the quarter the cloth's lee half is foreshortened, its weather half broad: the cloth reads as curved
      const bx = (u: number): number => u + 0.055 * clamp(b, -1, 1) * Math.sin(Math.PI * u);
      g.drawImage(src, sx0, (-m - p.oy) * pq, sxw, (h + 2 * m) * pq, x - m + bx(u0) * (w + 2 * m), head - m, (bx(u1) - bx(u0)) * (w + 2 * m) + 0.45, foot - head + 2 * m);
    }
  };
  draw(lvC, s.cloth);
  if (torn > 0.02) {
    g.globalAlpha = torn;
    draw(lvT, s.tears);
    g.globalAlpha = 1;
  }
}

/** a headsail furled along its stay: the roll of canvas tiled from the tack toward the head (three variants, each tile
 *  a little thicker or thinner), grown as the sail is drawn in */
function furl(g: CanvasRenderingContext2D, s: ForeAft, rolls: Part[], sq: number, px: number): void {
  const dx = s.head[0] - s.tack[0];
  const dy = s.head[1] - s.tack[1];
  const len = Math.hypot(dx, dy) || 1;
  const n = Math.max(2, Math.round(len / 21));
  const ang = Math.atan2(dy, dx);
  const seg = len / n;
  g.globalAlpha = clamp((sq - 0.08) / 0.5, 0, 1);
  for (let i = 0; i < n; i++) {
    const p = rolls[(i + Math.round(len)) % rolls.length]!;
    const f = (i + 0.5) / n;
    const th = (0.5 + 0.7 * sq) * (0.88 + 0.24 * (((i * 7) % 5) / 4)) * (1.12 - 0.22 * f);
    g.save();
    g.translate(s.tack[0] + dx * f, s.tack[1] + dy * f);
    g.rotate(ang);
    g.scale((seg + 1.6) / 24, th);
    g.drawImage(lvOf(p, px), -14, -4.5, 28, 10);
    g.restore();
  }
  g.globalAlpha = 1;
}

/** a fore-and-aft sail, drawn whole, or doused as `down` goes to 1: squeezed in toward its luff (the line from its tack to
 *  its head) while a roll of canvas grows along the stay, until it hangs furled, tied with gaskets */
function drawFA(g: CanvasRenderingContext2D, s: ForeAft, down: number, torn: number, px: number, rolls: Part[]): void {
  const sq = sm(down);
  g.save();
  if (down > 0.001) {
    const k = 1 - 0.92 * sq;
    let ux = s.head[0] - s.tack[0];
    let uy = s.head[1] - s.tack[1];
    const l = Math.hypot(ux, uy) || 1;
    ux /= l;
    uy /= l;
    const m12 = ux * uy * (1 - k);
    g.translate(s.tack[0], s.tack[1]);
    g.transform(ux * ux + k * uy * uy, m12, m12, uy * uy + k * ux * ux, 0, 0);
    g.translate(-s.tack[0], -s.tack[1]);
  }
  const c = s.cloth;
  g.drawImage(lvOf(c, px), c.ox, c.oy, c.w, c.h);
  if (torn > 0.02) {
    g.globalAlpha = torn;
    g.drawImage(lvOf(s.tears, px), s.tears.ox, s.tears.oy, s.tears.w, s.tears.h);
    g.globalAlpha = 1;
  }
  g.restore();
  if (sq > 0.08) furl(g, s, rolls, sq, px);
}

/** the topmast's fall as an angle about its cap (0 standing) */
export const fallAngle = (id: MastId, mast: number): number => (id === 'main' ? 0 : FALL[id] * sm(mast));

/** where a point of a mast's top (ship frame, standing) is once the topmast is down by `mast` */
export function topPoint(id: MastId, x: number, y: number, mast: number): [number, number] {
  const a = fallAngle(id, mast);
  if (a === 0) return [x, y];
  const m = MASTS[id];
  const dx = x - m.x;
  const dy = y - m.cap;
  return [m.x + dx * Math.cos(a) - dy * Math.sin(a), m.cap + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** one square sail in its place: its belly, its clewing up, its fall with the topmast and the bunt it gathers into */
function drawTier(g: CanvasRenderingContext2D, art: ShipArt, id: 'fore' | 'main', i: number, back: number, mast: number, torn: number, px: number, t: number): void {
  const m = MASTS[id];
  const tr = m.tiers[i]!;
  const upper = i > 0;
  const a = upper ? fallAngle(id, mast) : 0;
  const furled = i === 0 || i === 3 ? sm(back) : 0;
  const wreck = sm(mast) * (upper ? 1 : 0);
  const clew = Math.max(furled, 0.55 * wreck);
  // the topsails are backed hove to (their belly the other way), and shiver while they are
  const backed = i === 1 || i === 2;
  const belly = (backed ? 1 - 1.7 * sm(back) : 1 - back) * (1 - 0.8 * wreck);
  const shv = backed ? sm(back) * (1 - wreck) : 0;
  g.save();
  if (a !== 0) {
    g.translate(m.x, m.cap);
    g.rotate(a);
    g.translate(-m.x, -m.cap);
  }
  drawSquare(g, art.square[id][i]!, m.x - tr.w / 2, tr.yard, tr.w, tr.foot - tr.yard, tr.tilt, belly, clew, Math.max(torn, wreck), px, shv, t, (id === 'main' ? 0.7 : 2.9) + i * 1.9);
  if (clew > 0.08) {
    g.globalAlpha = sm((clew - 0.08) / 0.4);
    const b = art.bunt;
    g.save();
    g.translate(m.x - tr.w / 2, tr.yard);
    g.scale(tr.w / 64, 1);
    g.drawImage(lvOf(b, px), b.ox, b.oy, b.w, b.h);
    g.restore();
    g.globalAlpha = 1;
  }
  g.restore();
}

/** the body, in two pictures with the topsails between them (drawn live: they shiver hove to). `under`: the hull, the
 *  headsails, the courses and topgallants, the gaff topsail. `over`: the standing rig, the topmasts and the stumps.
 *  (the origin at the mainmast's foot on the waterline) */
function composeUnder(g: CanvasRenderingContext2D, art: ShipArt, L: Look, px: number): void {
  const down = sm(L.back);
  const T = L.torn;
  const hull = art.hull;
  g.drawImage(lvOf(hull, px), hull.ox, hull.oy, hull.w, hull.h);
  // headsails and staysails (hanked down hove to, furled along their stays), the spanker
  art.staysails.forEach((s) => drawFA(g, s, down, T, px, art.rolls));
  art.jibs.forEach((s) => drawFA(g, s, down, T, px, art.rolls));
  drawFA(g, art.spanker, 0, T, px, art.rolls);
  // the courses clew up hove to, the topgallants are furled
  for (const id of ['main', 'fore'] as const) for (const i of [0, 3]) drawTier(g, art, id, i, L.back, L.mast, T, px, 0);
  // the gaff topsail goes down with the mizzen's topmast
  g.save();
  const am = fallAngle('mizzen', L.mast);
  if (am !== 0) {
    g.translate(MASTS.mizzen.x, MASTS.mizzen.cap);
    g.rotate(am);
    g.translate(-MASTS.mizzen.x, -MASTS.mizzen.cap);
  }
  drawFA(g, art.gaffTop, Math.max(down * 0.9, 0.7 * sm(L.mast)), Math.max(T, sm(L.mast)), px, art.rolls);
  g.restore();
}

/** the topsails of both masts, live: continuous in the posture, the fall and the tearing, shivering while backed */
function drawTopsails(g: CanvasRenderingContext2D, art: ShipArt, back: number, mast: number, torn: number, px: number, t: number): void {
  for (const id of ['main', 'fore'] as const) for (const i of [1, 2]) drawTier(g, art, id, i, back, mast, torn, px, t);
}

function composeOver(g: CanvasRenderingContext2D, art: ShipArt, L: Look, px: number): void {
  // the standing rig over the canvas, then the topmasts (turned about the cap once they are down)
  const base = art.base;
  g.drawImage(lvOf(base, px), base.ox, base.oy, base.w, base.h);
  for (const id of ['fore', 'main', 'mizzen'] as MastId[]) {
    const a = fallAngle(id, L.mast);
    const m = MASTS[id];
    g.save();
    if (a !== 0) {
      g.translate(m.x, m.cap);
      g.rotate(a);
      g.translate(-m.x, -m.cap);
    }
    const top = art.tops[id];
    g.drawImage(lvOf(top, px), top.ox, top.oy, top.w, top.h);
    g.restore();
    if (a !== 0 && id !== 'main') {
      // the break: the jagged stump left at the cap
      g.save();
      g.globalAlpha = sm(L.mast / 0.3);
      g.translate(m.x, m.cap + 3);
      g.rotate(a * 0.12);
      g.drawImage(lvOf(art.splinter, px), art.splinter.ox, art.splinter.oy, art.splinter.w, art.splinter.h);
      g.restore();
    }
  }
  void GAFF;
}

/** where the ship was drawn, for its name ("The market" hangs under the mainmast) */
export interface ShipAnchor {
  x: number;
  y: number;
  top: number;
  s: number;
  still: boolean;
}

export class MarketShip {
  art: ShipArt | null = null;
  private water: WaterSprites | null = null;
  private flag: Part | null = null;
  /** the mainmast's world x (courseX of the market's d) and the picture's stepped state */
  X = 0;
  hasX = false;
  private back = 0;
  private mast = 0;
  private dd = 0;
  squall = 0;
  /** the waves: the lane's under it (set by the fleet each frame) and the one that strikes it, sized by the market's own fall */
  ride = 0;
  rideSlope = 0;
  /** the smooth month (a travelling wave's place is a function of it) */
  month = 0;
  waves: WaveArt | null = null;
  readonly hit = new HitWaves();
  private speed = 0;
  private phase = 1.7;
  /** the stretch the hull covers (world x), for its squall */
  x0 = 0;
  x1 = 0;
  private cv: HTMLCanvasElement | null = null;
  /** the picture's second layer, the standing rig over the topsails */
  private cvT: HTMLCanvasElement | null = null;
  private key = '';
  private ds = 1;
  /** how the picture was last drawn (the mainmast's foot and the truck, in the world) */
  private out = { x: 0, y: 0, top: 0, still: false, vis: false };
  /** dev: pictures painted */
  paints = 0;
  devScale = 1;

  async prepare(q: number, tick: () => Promise<void>, water: WaterSprites | null, flag: Part | null): Promise<void> {
    this.water = water;
    this.flag = flag ? partToGpu(flag) : null;
    // (the parts drawn live each frame, on the GPU: drawn from CPU canvases they were uploaded again at every draw)
    // (as kept from an earlier visit at this size, artCache.ts: the art before its parts go to the GPU)
    const art = await paintedOnce(artKey('ship', Math.min(q, 2.2)), () => paintShipArt(Math.min(q, 2.2), tick));
    for (const id of ['fore', 'main'] as const) art.square[id] = art.square[id].map((s) => ({ ...s, cloth: partToGpu(s.cloth), tears: partToGpu(s.tears) }));
    art.bunt = partToGpu(art.bunt);
    art.rolls = art.rolls.map(partToGpu);
    art.pennants = art.pennants.map(partToGpu);
    this.art = art;
    this.key = '';
  }

  /** the ship takes the market's convoy: its position, its posture, its condition and its squall (the market's boats
   *  are not drawn: one ship carries all 49 industries) */
  update(dt: number, cv: Convoy, settled: boolean): void {
    const X = courseX(cv.d);
    const px = this.X;
    this.X = X;
    const first = !this.hasX;
    this.hasX = true;
    const rate = cv.dRate;
    const backT = rate < -RATE_EPS ? 1 : rate > RATE_EPS ? 0 : -1;
    const mastT = cv.drawdown >= DAMAGE.mast ? 1 : 0;
    if (settled || first) {
      if (backT >= 0) this.back = backT;
      this.mast = mastT;
      this.dd = cv.drawdown;
      this.squall = cv.squall;
      this.speed = rate > 0 ? 30 : 0;
    } else {
      if (backT >= 0) this.back = clamp(this.back + clamp(backT - this.back, -dt / POSTURE_S, dt / POSTURE_S), 0, 1);
      this.mast = clamp(this.mast + clamp(mastT - this.mast, -dt / MAST_S, dt / MAST_S), 0, 1);
      this.dd += clamp((cv.drawdown - this.dd) * Math.min(1, dt * 4), -0.3 * dt, 0.3 * dt);
      this.squall += clamp(cv.squall - this.squall, -dt / SQUALL_S, dt / SQUALL_S);
      // its way through the water: forward only (driven back it drifts astern, it makes no way)
      this.speed = Math.max(0, (X - px) / Math.max(dt, 1e-3));
    }
    this.x0 = X - 156 * SHIP_S;
    this.x1 = X + 190 * SHIP_S;
  }

  private look(): Look {
    const dd = this.dd;
    return {
      back: Math.round(this.back * 4) / 4,
      mast: Math.round(this.mast * 12) / 12,
      torn: Math.round(sm((dd - DAMAGE.torn + 0.04) / 0.14) * 12) / 12,
      awash: Math.round(sm((dd - DAMAGE.awash + 0.03) / 0.09) * 6) / 6,
    };
  }

  /** repaint the picture when its state has stepped */
  private paint(ds: number): void {
    const art = this.art!;
    const L = this.look();
    const key = `${ds.toFixed(3)}|${L.back}|${L.mast}|${L.torn}`;
    if (key === this.key && this.cv) return;
    const B = SHIP_BOX;
    const W = Math.ceil((B.x1 - B.x0) * SHIP_S * ds);
    const H = Math.ceil((B.y1 - B.y0) * SHIP_S * ds);
    if (!this.cv) this.cv = makeDrawCanvas(W, H);
    if (!this.cvT) this.cvT = makeDrawCanvas(W, H);
    // two pictures: the body under the topsails and the rig over them (the topsails are drawn live between, they shiver)
    [this.cv, this.cvT].forEach((cv, k) => {
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const g = cv.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(SHIP_S * ds, 0, 0, SHIP_S * ds, -B.x0 * SHIP_S * ds, -B.y0 * SHIP_S * ds);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'medium';
      if (k === 0) composeUnder(g, art, L, SHIP_S * ds);
      else composeOver(g, art, L, SHIP_S * ds);
    });
    this.key = key;
    this.ds = ds;
    this.paints++;
  }

  /** the squall's gust over the ship and the way it is moving, for the picture's heel: the sea's own motion */
  draw(ctx: CanvasRenderingContext2D, env: Env, t: number, view: { x0: number; x1: number }): void {
    const art = this.art;
    const water = this.water;
    this.out.vis = false;
    if (!art || !water || !this.hasX) return;
    if (this.X + 230 < view.x0 || this.X - 260 > view.x1) return;
    const tf = ctx.getTransform();
    const dev = Math.hypot(tf.a, tf.b);
    this.devScale = dev;
    const ds = clamp(Math.pow(2, Math.round(Math.log2(Math.max(0.2, dev)) * 6) / 6), 0.2, 2.2);
    this.paint(ds);
    const cvs = this.cv!;
    const L = this.look();
    const back = this.back;
    const under = 1 - back;
    const storm = env.storm;
    const ph = this.phase;
    const sq = this.squall;
    const awash = sm((this.dd - DAMAGE.awash + 0.03) / 0.09);
    // the sea under the ship: the surface at the hull's middle, its slope, its own slow rocking (more hove to)
    const y = SHIP_Y;
    const yw = y + swellAt(this.X, y, t, env) + this.ride;
    const slope = swellSlope(this.X, y, t, env) + this.rideSlope;
    const heave = Math.sin(t * 0.82 + ph) * (0.9 + 2.4 * storm + 1.2 * env.squall + 1.4 * back * (1 - 0.6 * awash));
    const rock = Math.sin(t * 0.74 + ph * 1.7) * (0.007 + 0.028 * storm + 0.02 * env.squall + 0.034 * back * (1 - 0.5 * awash));
    const lift = -0.016 * under * (1 - awash) + 0.02 * awash;
    const gust = sq * (0.65 + 0.35 * Math.sin(t * 2 + ph));
    const hp = this.hit.pose;
    const pitch = clamp(slope * 0.22 + rock + lift, -0.12, 0.12) + 0.035 * gust * (-1) + hp.pitch * 0.5;
    const sink = (1.2 + 1.6 * sm((this.dd - DAMAGE.torn) / 0.3) + 1.6 * sm((this.dd - DAMAGE.mast) / 0.3) + 6 * awash + hp.sink * 3) * SHIP_S;
    const oy = yw + heave + sink;
    const lean = (0.028 * under * (1 - awash) - 0.026 * back + 0.05 * gust * (-1)) * (1 + storm * 0.6);
    const burst = Math.pow(Math.max(0, Math.sin(t * 0.95 + ph * 1.7)), 3);
    const wv = this.waves;
    const hitting = wv !== null && this.hit.active;
    if (hitting) this.hit.drawBehind(ctx, wv, this.X + 150 * SHIP_S, y, WAVE_S * SHIP_S, view.x1, this.month, true, true);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.translate(this.X, oy);
    // the shadow on the water and the wake astern while it makes way, in the water's own frame (they do not pitch)
    ctx.globalAlpha = 0.6;
    ctx.save();
    ctx.translate(0, 1.5 * SHIP_S - sink - heave);
    ctx.scale(2.1 * SHIP_S, 1.5 * SHIP_S);
    const sh = water.shadow;
    ctx.drawImage(lvOf(sh, 2.1 * SHIP_S * ds), sh.ox, sh.oy, sh.w, sh.h);
    ctx.restore();
    const way = clamp(this.speed / 70, 0, 1) * under * (1 - 0.8 * awash);
    if (way > 0.05) {
      ctx.globalAlpha = way * 0.8;
      ctx.save();
      ctx.translate(-118 * SHIP_S, 1.5 * SHIP_S - sink - heave);
      ctx.scale(1.9 * SHIP_S, 1.7 * SHIP_S);
      const wk = water.wake;
      ctx.drawImage(lvOf(wk, 1.9 * SHIP_S * ds), wk.ox, wk.oy, wk.w, wk.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // the body: the cached picture, pitching about the waterline at the mainmast, leaning to the gust
    ctx.save();
    ctx.rotate(pitch);
    ctx.transform(1, 0, -lean, 1, 0, 0);
    const bw = cvs.width / this.ds;
    const bh = cvs.height / this.ds;
    ctx.drawImage(cvs, SHIP_BOX.x0 * SHIP_S, SHIP_BOX.y0 * SHIP_S, bw, bh);
    // the topsails, live (they shiver hove to), then the rig over them
    ctx.save();
    ctx.scale(SHIP_S, SHIP_S);
    drawTopsails(ctx, art, this.back, this.mast, L.torn, SHIP_S * ds, t);
    ctx.restore();
    ctx.drawImage(this.cvT!, SHIP_BOX.x0 * SHIP_S, SHIP_BOX.y0 * SHIP_S, bw, bh);
    this.dressed(ctx, art, L, t, env, gust, ds);
    this.lip(ctx, water, t, env, awash, ds);
    this.spray(ctx, water, env, under, back, awash, burst, ds);
    ctx.restore();
    ctx.restore();
    if (hitting) this.hit.drawOver(ctx, wv, this.X + 100 * SHIP_S * Math.cos(pitch), oy + 100 * SHIP_S * Math.sin(pitch), pitch, WAVE_S * SHIP_S);
    if (hitting) this.hit.drawShip(ctx, wv, this.X + 100 * SHIP_S * Math.cos(pitch), this.X - 118 * SHIP_S, oy + 100 * SHIP_S * Math.sin(pitch), pitch, WAVE_S * SHIP_S);
    // where it was drawn: the mainmast's foot at the waterline and the flag's staff, carried by the same motion
    const cP = Math.cos(pitch);
    const sP = Math.sin(pitch);
    const topY = (-212 - 0) * SHIP_S;
    this.out.x = this.X + (-lean * topY) * cP - topY * sP;
    this.out.y = oy;
    this.out.top = oy + topY * cP;
    this.out.still = Math.abs(this.speed) < 4;
    this.out.vis = true;
  }

  /** the dressing line: 49 small pennants strung over the masts from the jibboom to the mizzen's gaff peak, one for each
   *  industry, bow to stern, flying downwind, and the market's flag at the mainmast head. Drawn live in the ship's
   *  frame (they flutter), over the picture. */
  private dressed(ctx: CanvasRenderingContext2D, art: ShipArt, L: Look, t: number, env: Env, gust: number, ds: number): void {
    const mast = this.mast;
    const A: [number, number] = [BOWSPRIT[1][0] - 1, BOWSPRIT[1][1] + 0.4];
    const F = topPoint('fore', MASTS.fore.x, MASTS.fore.truck + 1, mast);
    const M: [number, number] = [MASTS.main.x, MASTS.main.truck + 1];
    const Z = topPoint('mizzen', MASTS.mizzen.x, MASTS.mizzen.truck + 1, mast);
    const E: [number, number] = [GAFF.peak[0] + 0.5, GAFF.peak[1] - 0.5];
    const nodes = [A, F, M, Z, E];
    // each leg hangs in a shallow sag, more where a topmast has come down (the line is slack there) and in the lulls
    const pts: number[] = [];
    const slackLeg = [mast, mast, 0, mast];
    for (let k = 0; k < 4; k++) {
      const a = nodes[k]!;
      const b = nodes[k + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const sag = len * (0.04 + 0.05 * (1 - env.wind) + 0.1 * slackLeg[k]!);
      for (let i = 0; i < 18; i++) {
        const f = i / 18;
        pts.push(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + sag * 4 * f * (1 - f));
      }
    }
    pts.push(E[0], E[1]);
    const n = pts.length / 2;
    const cum = new Array<number>(n).fill(0);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1]! + Math.hypot(pts[2 * i]! - pts[2 * i - 2]!, pts[2 * i + 1]! - pts[2 * i - 1]!);
    const total = cum[n - 1]!;
    ctx.strokeStyle = 'rgba(46,36,26,0.78)';
    ctx.lineWidth = 0.55 * SHIP_S;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[2 * i]!, pts[2 * i + 1]!);
    ctx.stroke();
    // the pennants stream the way the wind blows: always astern (to the left), the wind comes from the right
    const dir = -1;
    const wind = env.wind;
    const px = SHIP_S * ds;
    const lvl = clamp(Math.floor(Math.log2(Math.max(1, art.pennants[0]!.q / Math.max(0.05, px)))), 0, art.pennants[0]!.lv.length - 1);
    let seg = 1;
    for (let i = 0; i < SHIP_N; i++) {
      const s = ((i + 0.5) / SHIP_N) * total;
      while (seg < n - 1 && cum[seg]! < s) seg++;
      const f = (s - cum[seg - 1]!) / Math.max(1e-6, cum[seg]! - cum[seg - 1]!);
      const x = pts[2 * seg - 2]! + (pts[2 * seg]! - pts[2 * seg - 2]!) * f;
      const y = pts[2 * seg - 1]! + (pts[2 * seg + 1]! - pts[2 * seg - 1]!) * f;
      const p = art.pennants[i]!;
      const flut = Math.sin(t * (4.2 + 2.4 * wind) + i * 0.93) * (0.1 + 0.16 * wind) + Math.sin(t * 2.3 + i * 2.1) * 0.05;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir * SHIP_S, SHIP_S);
      ctx.rotate(0.3 * (1 - wind) + 0.06 + flut);
      ctx.scale(1, 1 + 0.12 * Math.sin(t * 6 + i));
      ctx.drawImage(p.lv[lvl]!, p.ox, p.oy, p.w, p.h);
      ctx.restore();
    }
    // the market's flag at the mainmast head, on a short staff, flying in slices that ripple with the wind
    const fl = this.flag;
    if (fl) {
      const hx = M[0];
      const top = M[1] - 16;
      ctx.strokeStyle = 'rgba(58,42,28,0.9)';
      ctx.lineWidth = 0.7 * SHIP_S;
      ctx.beginPath();
      ctx.moveTo(hx, M[1] + 1);
      ctx.lineTo(hx, top - 1.5);
      ctx.stroke();
      const k = 1.75 * SHIP_S;
      const fq = clamp(Math.floor(Math.log2(Math.max(1, fl.q / Math.max(0.05, k * ds)))), 0, fl.lv.length - 1);
      const src = fl.lv[fq]!;
      const N = 8;
      const pw = src.width / fl.w;
      ctx.save();
      ctx.translate(hx, 0);
      ctx.scale(dir, 1);
      for (let j = 0; j < N; j++) {
        const u = j / N;
        const off = Math.sin(t * (3.4 + 2 * wind) - u * 3.1 + 1.3) * (0.4 + 2.6 * wind + 1.2 * gust) * u * k;
        ctx.drawImage(src, (1 + u * 22) * pw, pw, (22 / N) * pw + 0.4, 13 * pw, u * 22 * k - 0.2, top + off, (22 / N) * k + 0.35, 13 * k);
      }
      ctx.restore();
    }
    void L;
  }

  /** the water's lip over the hull's foot, along its whole length: four of the boats' lip sprites overlapping, rising
   *  over the rail as the decks go awash */
  private lip(ctx: CanvasRenderingContext2D, water: WaterSprites, t: number, env: Env, awash: number, ds: number): void {
    const px = SHIP_S * ds;
    for (let k = 0; k < 4; k++) {
      const lip = water.lip[(k * 2 + 1) % water.lip.length]!;
      const cx = (-100 + k * 72) * SHIP_S;
      ctx.save();
      ctx.translate(cx, 1.3 * SHIP_S + Math.sin(t * 1.7 + k * 1.9) * 0.6 * env.swell - awash * 15 * SHIP_S);
      ctx.scale(SHIP_S * (1.02 + 0.08 * Math.sin(k * 2.3)), SHIP_S * 1.25);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(lvOf(lip, px), lip.ox, lip.oy, lip.w, lip.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** the bow wave under way; hove to, the seas breaking over the bow in bursts as it pitches into them */
  private spray(ctx: CanvasRenderingContext2D, water: WaterSprites, env: Env, under: number, back: number, awash: number, burst: number, ds: number): void {
    const storm = env.storm;
    const way = clamp(this.speed / 70, 0, 1);
    const a = (under * (0.25 + 0.6 * way) + storm * 0.3 * burst) * (1 - 0.85 * awash) + back * (0.35 + 0.65 * burst) + env.squall * 0.3;
    if (a < 0.04) return;
    const bow = water.bow;
    const hi = 1 + back * (0.6 + 1.4 * burst);
    const k = SHIP_S * (1 + storm * 0.6 + 0.4 * back);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.save();
    ctx.translate(124 * SHIP_S, (2 - 4 * burst * (1 + back * 1.5)) * SHIP_S);
    ctx.scale(2.3 * k, 2.0 * k * hi);
    ctx.drawImage(lvOf(bow, 2.0 * k * SHIP_S * ds), bow.ox, bow.oy, bow.w, bow.h);
    ctx.restore();
    if (back > 0.05 || way > 0.4) {
      // a second sheet higher up the stem, thrown over the bow
      ctx.globalAlpha = clamp(a * (0.4 + 0.5 * back), 0, 1);
      ctx.save();
      ctx.translate(120 * SHIP_S, (-12 - 8 * burst * back) * SHIP_S);
      ctx.scale(1.7 * k, 1.5 * k * hi);
      ctx.drawImage(lvOf(bow, 1.5 * k * SHIP_S * ds), bow.ox, bow.oy, bow.w, bow.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** the ship in the world: the mainmast's foot at the waterline, a masthead-like height for the name to hang under */
  anchor(): ShipAnchor | null {
    const o = this.out;
    if (!o.vis) return null;
    // (top: just above the market's flag at the mainmast's truck, 178 above the waterline; "The market" sits over it)
    return { x: this.X, y: o.y, top: o.y - 200 * SHIP_S, s: SHIP_S, still: o.still };
  }
}
