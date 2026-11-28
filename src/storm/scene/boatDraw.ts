/**
 * One boat on the water, drawn from its painted parts (boatArt.ts), its turning views (boatViews.ts) and the shared
 * damage parts (damage.ts): the approved boats' drawing, carried over from the harbor fleet, with what the voyage adds:
 *
 *  - under sail or hove to (`back`, blended): under sail the bow lifts a little and the boat heels to the gust, a bow
 *    wave at the stem and a wake astern; hove to in a headwind the sail is reefed (its yard lowered to a reef band
 *    along the boom) and backed (sheeted flat, shivering), the bow still into the seas, spray thrown over it, pitching;
 *  - its condition from its own fall from its best (damage.ts stages): torn and patched sail, water shipped inside and
 *    running from the scuppers; the mast lowered aft in its tabernacle (the stump) and a jury rig raised, listing;
 *    decks awash, low in the water with the sea over the rail;
 *  - a convoy's flag at the flagship's masthead (or at the jury rig's head), streaming downwind.
 */
import { clamp } from '../../scene/prng';
import { makeDrawCanvas } from './cpu';
import { deckY, gun, type BoatArt, type Cargo, type Part, type WaterSprites } from './boatArt';
import { ELEV, VIEW_COUNT, VIEW_STEP, deckOf, frontWater, halfBeam, hullWidth, projSide, rigTransform, tintView, turnOf, viewIndex, type BaseView, type BoatView, type Deck, type Turn } from './boatViews';
import { PIVOT_H, STUMP_H, JURY_H, drawWater, stages, waterLevel, type DamageArt, type Stages } from './damage';
import { boltLight, boltTop, drawBolt, drawEmbers, drawScorch, scorch, strikeHeel, type Flash, type Strike } from './lightning';
import { swellAt, swellSlope } from './sea';
import type { Env } from './env';

const TAU = Math.PI * 2;
export const wrapPi = (a: number): number => a - TAU * Math.round(a / TAU);
export const sm = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const safeLv = (p: Part, l: number): HTMLCanvasElement => p.lv[Math.min(l, p.lv.length - 1)]!;
const SIDE: Turn = turnOf(0);
const WATER_N = 12;
const WATER0 = frontWater(SIDE, WATER_N);
/** how far down the picture a boat moves for a unit sailed toward the viewer (as the harbor fleet) */
export const DEPTH = 0.3;
/** the mast lies this far over (radians, aft) once it is down */
const LOWERED = 1.47;
/** the convoy flag's staff stands this far above the masthead (boat units) */
const FLAG_STAFF = 12;
/** a boat's body's cache spans these boat units (the hull, the tallest mast, the mast lowered aft past the stern) */
const BODY = { x0: -62, x1: 82, y0: -96, y1: 18 } as const;
/** a whole-boat picture spans these boat units (the body's box, with room for the water at the hull, the spray, the flag) */
const LOD = { x0: -170, x1: 170, y0: -106, y1: 34 } as const;
/** a whole boat painted into one canvas (boat units scaled by sq, ds device px each), its anchors at its origin */
interface Sprite {
  key: string;
  cv: HTMLCanvasElement;
  sq: number;
  ds: number;
  out: Drawn;
}
/** and its sail's (the cloth, torn or whole, and its patches, in the rig's own frame) */
const SAIL = { x0: -58, x1: 58, y0: -92, y1: 4 } as const;

/** what the painter needs of a boat this frame */
export interface BoatPose {
  industry: number;
  /** unique among the boats drawn (an industry sails in both lanes) */
  uid: number;
  seed: number;
  art: BoatArt;
  /** world position of its waterline, its scale */
  x: number;
  y: number;
  s: number;
  /** heading seen from above: 0 bow to the right (the course's way), pi bow to the left, pi/2 toward the viewer */
  hd: number;
  /** smoothed condition: how laden (boatArt load scale), its fall from its best */
  load: number;
  dd: number;
  /** 0 under sail … 1 hove to, driven back */
  back: number;
  /** the mast lowered (0 standing … 1 down) and the jury rig raised (0 … 1): fleet.ts moves them in time, toward
   *  what the boat's fall from its best calls for (DAMAGE.mast), the jury rig only once the mast is down */
  mast: number;
  jury: number;
  /** its speed over the water (world px a second), for the wake and the bow wave */
  speed: number;
  phase: number;
  /** which way it lists (+1 / -1) */
  listSide: number;
  /** a squall's gust over it (0 … 1) and the gust's phase */
  gust: number;
  strike: Strike | null;
  /** the convoy's flag at its masthead (the flagship), and how far it is hoisted in place of its own pennant (0 … 1) */
  flag: Part | null;
  flagA: number;
  /** how bright the boat is drawn (1; less while it is far astern, leaving) */
  alpha: number;
  /** the lane's waves under it (sea.ts's swellAt convention: negative lifts it) and their slope, and what a wave that
   *  strikes it does: an extra pitch (radians, positive bow down) and sinking (boat units) */
  ride: number;
  rideSlope: number;
  knock: number;
  dip: number;
}

/** where a boat was drawn (for its name, its towline and the bolt) */
export interface Drawn {
  /** the waterline under its middle (world) and the masthead or the jury rig's head */
  x: number;
  y: number;
  topX: number;
  topY: number;
  /** its stern and its bow at the waterline's height (for a towline), and the deck's height there */
  sternX: number;
  sternY: number;
  bowX: number;
  bowY: number;
  /** the pitch it was drawn at (radians) */
  pitch: number;
}

export class BoatPainter {
  q = 1;
  water: WaterSprites | null = null;
  cargo: Cargo | null = null;
  damage: DamageArt | null = null;
  /** the turning views of each kind of boat, painted once while the page loads */
  bases = new Map<Deck, BaseView[]>();
  /** each boat's views in its own colours, made the first time it turns through them, let go a while after */
  private views = new Map<number, (BoatView | undefined)[]>();
  private turned = new Map<number, number>();
  /** the flashes of this frame's bolts (for the light they throw, drawn over everything) */
  flashes: Flash[] = [];
  /** the world's device px per unit as drawn now (the fleet sets it each frame), to pick a body's resolution */
  devScale = 1;
  /** dev: how many bodies have been painted into their caches, and a switch to draw every body live */
  renders = 0;
  noCache = false;
  /** how many slow changes may be painted into the caches this frame (the fleet resets it) */
  budget = 12;
  /** each boat's body (hull, shipped water, mast, catch, near side, marks), painted into its own canvas whenever it
   *  changes (the catch grows, the water rises, the mast goes down), so a frame draws it in one stroke */
  private bodies = new Map<number, { key: string; cv: HTMLCanvasElement; half: HTMLCanvasElement | null; stale: boolean }>();

  /** draw a boat's body from its cache (painting it there first if it has changed); false if it cannot be cached */
  private cacheBody(ctx0: CanvasRenderingContext2D, p: BoatPose, art: BoatArt, mir: number, lvl: number, st: Stages, render: () => void, setCtx: (g: CanvasRenderingContext2D) => void): boolean {
    const hard = `${mir}|${st.lower < 0.001 ? 'S' : st.lower > 0.999 ? 'D' : 'M'}|${lvl}|${art.spec.seed}`;
    ctx0.globalAlpha = p.alpha;
    this.cached(ctx0, p, p.uid * 2, hard, `${Math.round(p.load * 50)}|${Math.round(p.dd * 24)}`, BODY, render, setCtx);
    return true;
  }

  /** draw a part of a boat from its cache (painted there in boat units when its key changes), in the current frame */
  private cached(ctx0: CanvasRenderingContext2D, p: BoatPose, id: number, hard0: string, soft: string, box: { x0: number; x1: number; y0: number; y1: number }, render: () => void, setCtx: (g: CanvasRenderingContext2D) => void): void {
    // device px per boat unit at the closest framing (the parts are painted for it)
    // (at the largest boat's scale, so a convoy changing size keeps its caches: smaller boats draw them scaled down)
    const cq = (0.7 * this.q) / 1.25;
    const hard = `${hard0}|${cq.toFixed(3)}`;
    const key = `${hard}#${soft}`;
    let b = this.bodies.get(id);
    // a change in what it must match (the mast's angle, the mirror) is painted at once; a slow change (the catch, the
    // water, the cloth's wear) waits its turn when many boats change in one frame (playing fast through a crash)
    const must = !b || b.key.slice(0, b.key.indexOf('#')) !== hard;
    if (b && b.key !== key && !must && this.budget <= 0) {
      // (drawn as it was a frame or two longer)
    } else if (!b || b.key !== key) {
      this.budget--;
      const W = Math.ceil((box.x1 - box.x0) * cq);
      const H = Math.ceil((box.y1 - box.y0) * cq);
      if (!b) this.bodies.set(id, (b = { key: '', cv: makeDrawCanvas(W, H), half: null, stale: true }));
      if (b.cv.width !== W || b.cv.height !== H) {
        b.cv.width = W;
        b.cv.height = H;
      }
      const g = b.cv.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(cq, 0, 0, cq, -box.x0 * cq, -box.y0 * cq);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'medium';
      const a = p.alpha;
      p.alpha = 1;
      setCtx(g);
      render();
      setCtx(ctx0);
      p.alpha = a;
      b.key = key;
      b.stale = true;
      this.renders++;
    }
    let src = b.cv;
    if (this.devScale * p.s < cq * 0.62) {
      if (!b.half || b.stale) {
        // (the half-size canvas is kept and painted over: no new canvas each time the body changes)
        const hw = Math.ceil(b.cv.width / 2);
        const hh = Math.ceil(b.cv.height / 2);
        if (!b.half) b.half = makeDrawCanvas(hw, hh);
        else if (b.half.width !== hw || b.half.height !== hh) {
          b.half.width = hw;
          b.half.height = hh;
        }
        const h = b.half.getContext('2d')!;
        h.setTransform(1, 0, 0, 1, 0, 0);
        h.clearRect(0, 0, hw, hh);
        h.imageSmoothingEnabled = true;
        h.imageSmoothingQuality = 'high';
        h.drawImage(b.cv, 0, 0, hw, hh);
        b.stale = false;
      }
      src = b.half;
    }
    ctx0.drawImage(src, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }

  /** let go of the bodies of boats no longer on the water */
  forget(keep: (uid: number) => boolean): void {
    for (const k of [...this.bodies.keys()]) if (!keep(k >> 1)) this.bodies.delete(k);
    for (const k of [...this.sprites.keys()]) if (!keep(k)) this.sprites.delete(k);
  }

  /** level of detail: a boat whose hull is under this many device px long is drawn as one picture of the whole boat */
  lodPx = 70;
  /** dev: boats drawn as a picture / as their parts (the fleet may zero them), pictures painted in all */
  lodDraws = 0;
  fullDraws = 0;
  lodPaints = 0;
  /** painting a whole-boat picture: the boat is drawn at its origin on a flat sea, its shadow and wake with it */
  private neutral = false;
  private sprites = new Map<number, Sprite>();

  /** the shadow on the water and the wake astern while it makes way (they follow the sea's surface, not the boat) */
  private shadowWake(ctx: CanvasRenderingContext2D, p: BoatPose, yw: number, wide: number, st: Stages): void {
    const water = this.water!;
    const s = p.s;
    ctx.globalAlpha = 0.55 * p.alpha;
    this.put(ctx, water.shadow, p.x, yw + 1.5 * s, s * Math.max(0.35, wide), s, s);
    const wk = clamp(p.speed / 80, 0, 1) * (1 - 0.8 * st.awash);
    if (wk > 0.05) {
      ctx.globalAlpha = wk * 0.8 * p.alpha;
      const k = s * 0.9;
      ctx.save();
      ctx.translate(p.x, yw + 1.5 * s);
      ctx.transform(Math.cos(p.hd) * k, Math.sin(p.hd) * DEPTH * k, -Math.sin(p.hd) * k, Math.cos(p.hd) * k, 0, 0);
      const lvl = this.level(water.wake, k);
      ctx.drawImage(safeLv(water.wake, lvl), water.wake.ox, water.wake.oy, water.wake.w, water.wake.h);
      ctx.restore();
    }
  }

  /**
   * A small boat (a market boat is some 30 to 40 device px long) drawn as one picture: the whole boat painted once
   * (body, rig, flag, damage, the water at its hull) at the size it is drawn, then each frame that picture, moved with
   * the boat's bob, pitch and heel. Repainted when what it shows steps (posture, the mast, the damage, the catch, the
   * flag, the scale), a few at a time (the budget); the shadow and wake are in it. False: draw it in full (a big
   * boat, one turning or struck, one whose picture is not painted yet while the budget is spent).
   */
  private drawLod(ctx0: CanvasRenderingContext2D, p: BoatPose, env: Env, t: number, out: Drawn): boolean {
    if (this.neutral || this.noCache || !this.water || !this.damage || !this.cargo || p.strike) return false;
    if (101 * p.s * this.devScale >= this.lodPx) return false;
    const { mir, pv } = this.seen(p.hd);
    if (Math.abs(pv) >= 0.01) return false;
    // what the picture shows, in steps
    const sq = Math.round(p.s * 20) / 20;
    const ds = Math.pow(2, Math.round(Math.log2(Math.max(0.05, this.devScale)) * 6) / 6);
    const q4 = (v: number): number => Math.round(v * 4);
    const fl = p.flag ? Math.round(p.flagA * 10) : 0;
    const key = `${p.art.spec.seed}|${mir}|${sq}|${ds.toFixed(3)}|${q4(p.back)}|${Math.round(p.mast * 10)}|${Math.round(p.jury * 10)}|${Math.round(p.load * 25)}|${Math.round(p.dd * 24)}|${fl}|${q4(env.wind)}${q4(env.storm)}${q4(env.squall)}${q4(env.swell)}|${Math.round(clamp(p.speed / 70, 0, 1) * 10)}`;
    let e = this.sprites.get(p.uid);
    if (!e && this.budget <= 0) return false;
    if (!e || (e.key !== key && this.budget > 0)) {
      this.budget--;
      if (!e) this.sprites.set(p.uid, (e = { key: '', cv: makeDrawCanvas(1, 1), sq, ds, out: { x: 0, y: 0, topX: 0, topY: 0, sternX: 0, sternY: 0, bowX: 0, bowY: 0, pitch: 0 } }));
      this.paintLod(e, p, env, t, key, sq, ds);
    }
    const st = stages(p.dd);
    st.lower = p.mast;
    st.jury = p.jury;
    const { yw, heave, pitch, sink } = this.motion(p, env, t, st, mir, false);
    const cP = Math.cos(pitch);
    const sP = Math.sin(pitch);
    const ox = p.x;
    const oy = yw + sink + heave;
    const r = p.s / e.sq;
    ctx0.save();
    ctx0.translate(ox, oy);
    ctx0.rotate(pitch);
    ctx0.globalAlpha = p.alpha;
    ctx0.drawImage(e.cv, LOD.x0 * e.sq * r, LOD.y0 * e.sq * r, (e.cv.width / e.ds) * r, (e.cv.height / e.ds) * r);
    ctx0.restore();
    ctx0.globalAlpha = 1;
    // where it was drawn: the picture's anchors (painted at its origin) carried by the same motion
    const o = e.out;
    out.x = p.x;
    out.y = yw;
    out.topX = ox + (o.topX * cP - o.topY * sP) * r;
    out.topY = oy + (o.topX * sP + o.topY * cP) * r;
    out.sternX = ox + (o.sternX * cP - o.sternY * sP) * r;
    out.sternY = oy + (o.sternX * sP + o.sternY * cP) * r;
    out.bowX = ox + (o.bowX * cP - o.bowY * sP) * r;
    out.bowY = oy + (o.bowX * sP + o.bowY * cP) * r;
    out.pitch = pitch;
    this.lodDraws++;
    return true;
  }

  /** paint a boat's whole picture (at the scale and detail its key says) into its canvas */
  private paintLod(e: Sprite, p: BoatPose, env: Env, t: number, key: string, sq: number, ds: number): void {
    const W = Math.ceil((LOD.x1 - LOD.x0) * sq * ds);
    const H = Math.ceil((LOD.y1 - LOD.y0) * sq * ds);
    if (e.cv.width !== W || e.cv.height !== H) {
      e.cv.width = W;
      e.cv.height = H;
    }
    const g = e.cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.setTransform(ds, 0, 0, ds, -LOD.x0 * sq * ds, -LOD.y0 * sq * ds);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'medium';
    const x = p.x;
    const y = p.y;
    const s = p.s;
    const a = p.alpha;
    p.x = 0;
    p.y = 0;
    p.s = sq;
    p.alpha = 1;
    this.neutral = true;
    this.drawFull(g, p, env, t, e.out);
    this.neutral = false;
    p.x = x;
    p.y = y;
    p.s = s;
    p.alpha = a;
    e.key = key;
    e.sq = sq;
    e.ds = ds;
    this.lodPaints++;
  }

  private viewFor(industry: number, art: BoatArt, k: number, t: number): BoatView | null {
    const bases = this.bases.get(deckOf(art.spec));
    if (!bases) return null;
    this.turned.set(industry, t);
    let list = this.views.get(industry);
    if (!list) this.views.set(industry, (list = []));
    const i = viewIndex(k);
    return (list[i] ??= tintView(bases[i]!, art.spec));
  }

  /** let go of the views of boats that have not turned for a while */
  dropViews(t: number): void {
    for (const [k, at] of this.turned) {
      if (t - at > 4) {
        this.turned.delete(k);
        this.views.delete(k);
      }
    }
  }

  /** mip level for a part drawn at this scale */
  level(p: Part, drawScale: number): number {
    const ratio = p.q / Math.max(0.05, drawScale * this.q);
    return clamp(Math.floor(Math.log2(Math.max(1, ratio))), 0, p.lv.length - 1);
  }

  put0(ctx: CanvasRenderingContext2D, p: Part, lvl: number): void {
    ctx.drawImage(p.lv[Math.min(lvl, p.lv.length - 1)]!, p.ox, p.oy, p.w, p.h);
  }

  private put(ctx: CanvasRenderingContext2D, p: Part, x: number, y: number, sx: number, sy: number, s: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.drawImage(p.lv[this.level(p, s)]!, p.ox, p.oy, p.w, p.h);
    ctx.restore();
  }

  /** how a boat is seen at heading hd: the turn, the mirror, the folded angle */
  seen(hd: number): { tn: Turn; mir: number; pv: number } {
    const ph = wrapPi(Math.PI - hd);
    const mir = Math.abs(ph) > Math.PI / 2 ? -1 : 1;
    const pv = mir > 0 ? ph : ph > 0 ? Math.PI - ph : -Math.PI - ph;
    return { tn: turnOf(pv), mir, pv };
  }

  /** where the sea puts the boat now: its waterline's height (yw), how it bobs (heave), its pitch and how low it sits
   *  (sink); `flat` asks for the boat at rest on a flat sea at the origin (the whole-boat picture is painted so) */
  private mo = { yw: 0, heave: 0, pitch: 0, sink: 0 };
  private motion(p: BoatPose, env: Env, t: number, st: Stages, mir: number, flat: boolean): { yw: number; heave: number; pitch: number; sink: number } {
    const m = this.mo;
    if (flat) {
      m.yw = m.heave = m.pitch = m.sink = 0;
      return m;
    }
    const s = p.s;
    const storm = env.storm;
    const ph = p.phase;
    const under = 1 - p.back;
    const windX = under - p.back;
    m.yw = p.y + swellAt(p.x, p.y, t, env) + p.ride;
    const slope = swellSlope(p.x, p.y, t, env);
    m.heave = Math.sin(t * 1.25 + ph) * (0.7 + 2.6 * storm + 1.4 * env.squall + 1.5 * p.back * (1 - 0.6 * st.awash)) * s;
    const strk = p.strike;
    const age = strk ? t - strk.t0 : -1;
    const knock = strk ? strk.side * strikeHeel(age) : 0;
    // pitching: the swell's slope, the boat's own rocking (much more hove to, head to the seas), the bow lifting a little
    // under sail, down by the head and listing as it is battered, and heeled over by a squall's gust
    const rock = Math.sin(t * 1.1 + ph * 1.7) * (0.012 + 0.06 * storm + 0.04 * env.squall + 0.07 * p.back * (1 - 0.5 * st.awash));
    const lift = mir * (0.022 * under * (1 - st.awash) - 0.045 * st.awash);
    const gustK = p.gust * (0.65 + 0.35 * Math.sin(t * 2.1 + ph));
    // a squall's gust heels the whole boat over downwind (rig and all, so the luff stays on its mast)
    const heel = 0.07 * gustK * windX;
    m.pitch = p.knock + clamp((slope + p.rideSlope) * 0.3 + rock + lift + p.listSide * 0.07 * st.list, -0.22, 0.22) + heel + knock;
    m.sink = (-1.6 + 4.4 * p.load + st.sink + p.dip) * s;
    return m;
  }

  /** draw one boat (world transform set by the caller); returns where it was drawn. A boat whose hull is small on
   *  screen is drawn as one cached picture of the whole boat (lod below); every other boat as its parts */
  draw(ctx0: CanvasRenderingContext2D, p: BoatPose, env: Env, t: number, out: Drawn): void {
    if (this.drawLod(ctx0, p, env, t, out)) return;
    this.fullDraws++;
    this.drawFull(ctx0, p, env, t, out);
  }

  private drawFull(ctx0: CanvasRenderingContext2D, p: BoatPose, env: Env, t: number, out: Drawn): void {
    // (neutral: painting the whole-boat picture, the boat at its origin on a flat sea; its motion is applied live)
    const nu = this.neutral;
    // (the boat's body is drawn into its cache when it changes: ctx is whichever it is drawn into)
    let ctx = ctx0;
    const water = this.water;
    const cargo = this.cargo;
    const dmg = this.damage;
    const art = p.art;
    if (!water || !cargo || !dmg) return;
    const s = p.s;
    const st = stages(p.dd);
    st.lower = p.mast;
    st.jury = p.jury;
    const under = 1 - p.back;
    // the wind as the boat feels it: from astern while it gains (blowing to the right), ahead while it is driven back
    const windX = under - p.back;
    // the sea under the boat: where the surface is, and how the boat sits in it
    const storm = env.storm;
    const ph = p.phase;
    const strk = nu ? null : p.strike;
    const age = strk ? t - strk.t0 : -1;
    const { tn: tn0, mir, pv } = this.seen(p.hd);
    const mo = this.motion(p, env, t, st, mir, nu);
    const { yw, heave, pitch, sink } = mo;
    const sc = strk ? scorch(age) : 0;
    const views = Math.abs(pv) > 0.01 && this.bases.has(deckOf(art.spec));
    const flatTurn = !views && Math.abs(pv) > 0.01;
    const tn: Turn = flatTurn ? SIDE : tn0;
    const narrow = flatTurn ? Math.max(0.2, Math.abs(Math.cos(pv))) : 1;
    const wide = hullWidth(tn) * narrow;
    // boat units to the world, through the boat's transform (for its anchors)
    const cP = Math.cos(pitch);
    const sP = Math.sin(pitch);
    const base = yw + sink + heave;
    const toW = (bx: number, by: number): [number, number] => {
      const lx = bx * mir * narrow * s;
      const ly = by * s;
      return [p.x + lx * cP - ly * sP, base + lx * sP + ly * cP];
    };
    this.shadowWake(ctx, p, yw, wide, st);
    ctx.globalAlpha = p.alpha;
    ctx.save();
    ctx.translate(p.x, base);
    ctx.rotate(pitch);
    ctx.scale(mir * s * narrow, s);
    const lvl = this.level(art.back, s * Math.max(0.3, wide));
    // the hull at its angle: the two nearest painted views, the nearer laid first and the other glazed over it
    const kf = pv / VIEW_STEP;
    const k0 = clamp(Math.floor(kf), -VIEW_COUNT, VIEW_COUNT);
    const k1 = Math.min(VIEW_COUNT, k0 + 1);
    const tk = k1 === k0 ? 0 : clamp(kf - k0, 0, 1);
    const layer = (which: 'inner' | 'outer'): void => {
      for (const [k, al] of [[k0, 1 - sm((tk - 0.5) / 0.4)], [k1, sm((tk - 0.2) / 0.5)]] as [number, number][]) {
        if (al < 0.01) continue;
        const part = k === 0 || !views ? (which === 'inner' ? art.back : art.front) : this.viewFor(p.industry, art, k, t)![which];
        const stretch = flatTurn ? 1 : hullWidth(tn) / hullWidth(turnOf(k * VIEW_STEP));
        ctx.globalAlpha = al * p.alpha;
        if (stretch !== 1) {
          ctx.save();
          ctx.scale(stretch, 1);
          this.put0(ctx, part, lvl);
          ctx.restore();
        } else this.put0(ctx, part, lvl);
        if (k1 === k0) break;
      }
      ctx.globalAlpha = p.alpha;
    };
    const sideA = sm((Math.abs(tn.c) - 0.25) / 0.4);
    // seen square on (the boat on its course, not turning): its body and its cloth are drawn from their caches
    const straight = Math.abs(pv) < 0.01 && !flatTurn;
    // the mast where its foot is seen: standing, or lowered aft in its tabernacle (the stump), with a jury rig
    const mx = art.spec.mastX;
    const foot = deckY(mx);
    const pvx = mx;
    const pvy = foot - PIVOT_H;
    const lowA = LOWERED * st.lower;
    const mastShift = (): void => ctx.translate(mx * tn.c - mx, -mx * tn.s * ELEV);
    const aboutPivot = (a: number): void => {
      ctx.translate(pvx, pvy);
      ctx.rotate(a);
      ctx.translate(-pvx, -pvy);
    };
    // the rig, turned in the boat's centre plane: it flutters with the wind (shivers when backed), reefed and sheeted
    // flat hove to, whole or torn (cross-faded), with its patches; it goes down with the mast, furled as it goes
    const rigA = 1 - sm(st.lower / 0.55);
    const [rc, rb] = rigTransform(tn);
    const cs = (rc < 0 ? -1 : 1) * Math.max(0.1, Math.abs(rc));
    const inRig = (): void => {
      ctx.transform(cs, rb, 0, 1, mx * rc - mx * cs, 0);
    };
    const boomY = gun(mx + 16) - 10;
    const rig = (): void => {
      if (!art.sail || rigA < 0.01) return;
      const wind = env.wind;
      const fl = (0.012 + 0.05 * wind + 0.03 * env.squall) * Math.sin(t * (2.2 + wind * 5) + ph) + 0.035 * p.back * Math.sin(t * 9.5 + ph * 3);
      ctx.save();
      inRig();
      aboutPivot(lowA);
      // furled toward the mast as it comes down; reefed (the yard lowered toward the boom) and sheeted flat hove to
      const reef = 1 - 0.46 * p.back;
      const flat = (1 - 0.24 * p.back) * (1 - 0.55 * st.lower);
      ctx.translate(mx, boomY);
      ctx.scale(flat, reef);
      ctx.translate(-mx, -boomY);
      ctx.translate(art.mast[0], art.mast[1]);
      ctx.transform(1, 0, fl, 1, 0, 0);
      ctx.translate(-art.mast[0], -art.mast[1]);
      const a0 = rigA * p.alpha;
      // the cloth: whole and torn cross-faded, with its patches (from its cache while the boat sails straight)
      const cloth = (ca: number): void => {
        if (st.torn < 0.999) {
          ctx.globalAlpha = ca * (1 - st.torn);
          this.put0(ctx, art.sail!, lvl);
        }
        if (st.torn > 0.001 && art.sailTorn) {
          ctx.globalAlpha = ca;
          this.put0(ctx, art.sailTorn, lvl);
        }
        for (const pt of art.patches) {
          const v = sm((p.dd - pt.at) / 0.1);
          if (v <= 0.01) continue;
          ctx.save();
          ctx.translate(pt.part.ox + pt.part.w / 2, pt.part.oy + pt.part.h / 2);
          ctx.scale(v, v);
          ctx.globalAlpha = v * ca;
          ctx.drawImage(safeLv(pt.part, lvl), -pt.part.w / 2, -pt.part.h / 2, pt.part.w, pt.part.h);
          ctx.restore();
        }
      };
      if (straight && !this.noCache) {
        ctx.globalAlpha = a0;
        const main = ctx;
        this.cached(main, p, p.uid * 2 + 1, `${lvl}|${art.spec.seed}`, `${Math.round(st.torn * 16)}|${Math.round(p.dd * 24)}`, SAIL, () => cloth(1), (g) => (ctx = g));
      } else cloth(a0);
      ctx.globalAlpha = a0;
      if (sc > 0.01 && strk) {
        const sp2 = art.sail;
        drawScorch(ctx, sp2.ox + sp2.w * 0.5, sp2.oy + sp2.h * 0.28, Math.min(sp2.w, sp2.h) * 0.16, sc, clamp(1 - age / 1.2, 0, 1), strk.seed);
      }
      ctx.restore();
      // the reefed cloth: a roll bundled along the boom, tied with reef points
      if (p.back > 0.05) {
        ctx.save();
        inRig();
        aboutPivot(lowA);
        ctx.globalAlpha = a0 * sm(p.back / 0.5);
        const bw = art.spec.rig === 'cabin' ? 17 : art.spec.rig === 'ketch' ? 34 : 40;
        ctx.strokeStyle = art.spec.sail;
        ctx.lineWidth = 2.6 * p.back;
        ctx.beginPath();
        ctx.moveTo(mx + 2, boomY - 1.2);
        ctx.quadraticCurveTo(mx + bw * 0.5, boomY - 2.2 * p.back - 1.2, mx + bw * 0.95, boomY - 1.6);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(51,38,28,0.55)';
        ctx.lineWidth = 0.35;
        ctx.stroke();
        for (let k = 1; k < 6; k++) {
          const xx = mx + (bw * 0.9 * k) / 6;
          ctx.beginPath();
          ctx.moveTo(xx, boomY - 2.4 * p.back - 1);
          ctx.lineTo(xx + 0.3, boomY + 0.3);
          ctx.stroke();
        }
        ctx.restore();
      }
    };
    // the jury rig: a spare lashed to the stump, raised from where it lay along the deck, a scrap of cloth set on it
    const jk = clamp(art.spec.mastH / 62, 0.78, 1.1);
    const jury = (): void => {
      if (st.lower < 0.3) return;
      const part = dmg.jury[(art.spec.seed >>> 4) % dmg.jury.length]!;
      ctx.save();
      inRig();
      ctx.globalAlpha = p.alpha * sm((st.lower - 0.3) / 0.3);
      ctx.translate(mx, foot);
      ctx.rotate(-1.32 * (1 - st.jury) + 0.05);
      ctx.scale(jk * (1 - 0.2 * p.back), jk);
      ctx.translate(0, 0);
      this.put0(ctx, part, this.level(part, s * jk));
      ctx.restore();
    };
    // (while the mast is going down or up it is drawn live over the cached body, clipped above the deck)
    const liveMast = straight && !this.noCache && st.lower > 0.001 && st.lower < 0.999;
    const mast = (): void => {
        ctx.save();
        mastShift();
        if (st.lower > 0.002) {
          ctx.globalAlpha = p.alpha * sm(st.lower / 0.35);
          ctx.save();
          ctx.translate(mx, foot);
          this.put0(ctx, dmg.stump, this.level(dmg.stump, s));
          ctx.restore();
          ctx.globalAlpha = p.alpha;
        }
        ctx.save();
        aboutPivot(lowA);
        this.put0(ctx, art.mastPart, lvl);
        ctx.restore();
        ctx.restore();
    };
    // the boat's body: the hull's far side, the water it has shipped, the mast (or the stump and the lowered mast),
    // the catch; then the near side, the net, a broken rail and the marks
    const bodyA = (): void => {
      layer('inner');
      // the water it has shipped, inside, pooled amidships (seen broadside or nearly)
      if (st.water > 0.01 && sideA > 0.01) {
        ctx.save();
        ctx.scale(Math.max(0.05, Math.abs(tn.c)), 1);
        ctx.globalAlpha = sideA * p.alpha * sm(st.water / 0.15);
        drawWater(ctx, dmg.water, this.level(dmg.water, s), waterLevel(st.water));
        ctx.restore();
        ctx.globalAlpha = p.alpha;
      }
      if (!liveMast) mast();
      this.drawCargo(ctx, art, p.load, cargo, lvl, tn);
    };
    const onSide = (px: number, py: number, draw: () => void, upright = false): void => {
      const [X, Y] = projSide(tn, px, py, halfBeam(px));
      ctx.save();
      ctx.translate(X, Y);
      ctx.scale((upright ? mir : 1) * Math.max(0.05, Math.abs(tn.c)), 1);
      draw();
      ctx.restore();
    };
    const bodyB = (): void => {
      layer('outer');
      // the net draped over the near side aft, once the catch is large
      if (p.load > 0.5) {
        const k = sm((p.load - 0.5) / 0.14);
        const net = cargo.nets[(art.spec.seed >>> 3) % cargo.nets.length]!;
        const nx = art.spec.cargo[1] - 8;
        const [npx, npy] = projSide(tn, nx, gun(nx) + 3, halfBeam(nx));
        const g = k * (0.7 + 0.5 * clamp((p.load - 0.5) / 0.5, 0, 1));
        ctx.save();
        ctx.translate(npx, npy);
        ctx.scale(g * Math.max(0.3, Math.abs(tn.c)), g);
        ctx.drawImage(net.lv[this.level(net, s * 0.7)]!, net.ox, net.oy, net.w, net.h);
        ctx.restore();
      }
      // a broken rail when badly battered: snapped stubs and a trailing line
      if (p.dd > 0.45 && sideA > 0.01) {
        ctx.globalAlpha = sm((p.dd - 0.45) / 0.2) * sideA * p.alpha;
        onSide(14, gun(14), () => {
          ctx.fillStyle = '#3A2A1C';
          ctx.beginPath();
          ctx.moveTo(-3, -1.6);
          ctx.lineTo(-1, 1.8);
          ctx.lineTo(0.5, -0.4);
          ctx.lineTo(2.6, 2.2);
          ctx.lineTo(4, -1.4);
          ctx.lineTo(3, -2.4);
          ctx.lineTo(-1, -2.2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40,30,22,0.7)';
          ctx.lineWidth = 0.4;
          ctx.beginPath();
          ctx.moveTo(2, 1.6);
          ctx.quadraticCurveTo(6, 6, 3, 9 + Math.sin(t * 2 + ph));
          ctx.stroke();
        });
        ctx.globalAlpha = p.alpha;
      }
      // the marks, upright (undoing the mirror when the bow points right)
      if (sideA > 0.01) {
        const m = art.marks;
        const ml = this.level(m.bow, s);
        ctx.globalAlpha = sideA * p.alpha;
        for (const [part, px, py] of [[m.bow, m.bowX, m.bowY], [m.stern, m.sternX, m.sternY]] as [Part, number, number][]) {
          onSide(px, py, () => ctx.drawImage(part.lv[Math.min(ml, part.lv.length - 1)]!, part.ox, part.oy, part.w, part.h), true);
        }
        ctx.globalAlpha = p.alpha;
      }
    };
    const astern = pv < -0.05;
    if (straight && !this.noCache && this.cacheBody(ctx0, p, art, mir, lvl, st, () => {
      bodyA();
      bodyB();
    }, (g) => (ctx = g))) {
      if (liveMast) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-60, -120, 140, foot - 1.5 + 120);
        ctx.clip();
        mast();
        ctx.restore();
      }
    } else {
      bodyA();
      if (astern) {
        rig();
        jury();
      }
      bodyB();
    }
    if (!astern) {
      rig();
      jury();
    }
    // the masthead (the mast's, as it goes down with it) or the jury rig's head, in boat units
    const mh = art.spec.mastH + 1;
    const dy0 = -mh - pvy;
    const mastTop: [number, number] = [pvx - dy0 * Math.sin(lowA), pvy + dy0 * Math.cos(lowA)];
    const ja = -1.32 * (1 - st.jury) + 0.05;
    const juryTop: [number, number] = [mx + JURY_H * jk * Math.sin(ja), foot - JURY_H * jk * Math.cos(ja)];
    const mastFlagA = 1 - sm((st.lower - 0.25) / 0.25);
    const juryFlagA = sm((st.jury - 0.45) / 0.4);
    // the pennant (or the convoy's flag) streams downwind: aft in a headwind, ahead in a following wind, limp between
    const streamX = windX * mir;
    const flagAt = (pt: [number, number], al: number): void => {
      if (al < 0.01) return;
      const fx = pt[0] * tn.c;
      const fy = pt[1] - pt[0] * tn.s * ELEV;
      // its own pennant always; the convoy's flag runs up the halyard to its staff (and down again) as it is hoisted
      const fA = p.flag ? p.flagA : 0;
      if (p.flag && fA > 0.005) {
        ctx.globalAlpha = al * p.alpha;
        this.drawFlag(ctx, p.flag, fx, fy, streamX, env.wind, t, ph, s, fA, foot);
      }
      {
        ctx.globalAlpha = al * p.alpha;
        const len = (9 + 4 * env.wind) * streamX;
        const fo = Math.sin(t * (5 + env.wind * 6) + ph) * (0.8 + 1.8 * env.wind);
        ctx.fillStyle = art.spec.accent;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + len * 0.5, fy + fo, fx + len, fy + 1.2 + fo * 1.4 + st.torn * 0.8 + 2.4 * (1 - Math.abs(streamX)));
        ctx.quadraticCurveTo(fx + len * 0.5, fy + 3.4 + fo * 0.6, fx, fy + 3.4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = p.alpha;
    };
    if (art.flag) flagAt(mastTop, mastFlagA);
    flagAt(juryTop, juryFlagA);
    // water running from the scuppers, and the sea over the rail when the decks are awash
    if (sideA > 0.01) {
      ctx.save();
      ctx.scale(Math.max(0.05, Math.abs(tn.c)), 1);
      if (st.streams > 0.01) {
        ctx.globalAlpha = p.alpha * sideA * st.streams * (0.6 + 0.4 * Math.sin(t * 2.3 + ph));
        this.put0(ctx, dmg.streams, this.level(dmg.streams, s));
      }
      if (st.awash > 0.01) {
        const k = Math.sin(t * 1.25 + ph) * 0.5 + 0.5;
        for (let i = 0; i < 2; i++) {
          ctx.globalAlpha = p.alpha * sideA * st.awash * (i === 0 ? 0.55 + 0.45 * k : 0.6 * (1 - k));
          this.put0(ctx, dmg.wash[i]!, this.level(dmg.wash[i]!, s));
        }
      }
      ctx.restore();
      ctx.globalAlpha = p.alpha;
    }
    ctx.restore();
    // where it was drawn: the masthead (or the jury rig's head, or the stump), the stern and the bow
    const topB: [number, number] = st.lower < 0.5 ? mastTop : st.jury > 0.3 ? juryTop : [mx, foot - STUMP_H];
    const [tX, tY] = toW(topB[0] * tn.c, topB[1] - topB[0] * tn.s * ELEV);
    const [sX, sY] = toW(50 * tn.c, gun(50) + 2);
    const [bX, bY] = toW(-50 * tn.c, gun(-50) + 4);
    out.x = p.x;
    out.y = yw;
    out.topX = tX;
    out.topY = tY;
    out.sternX = sX;
    out.sternY = sY;
    out.bowX = bX;
    out.bowY = bY;
    out.pitch = pitch;
    // the bolt to the masthead, the sparks and smoke there, and the flash it throws (drawn later, over everything)
    if (strk && age >= 0 && age < 2.3) {
      drawBolt(ctx, strk, age, tX, tY, s);
      drawEmbers(ctx, strk, age, tX, tY, s, env.wind);
      if (!art.sail && sc > 0.01) drawScorch(ctx, tX, tY + 3 * s, 2.2 * s, sc, clamp(1 - age / 1.2, 0, 1), strk.seed);
      const k = boltLight(age / strk.pace);
      if (k > 0.02) {
        const tp = boltTop(strk, tX, s);
        this.flashes.push({ x: tX, y: tY, topX: tp[0], topY: tp[1], s, k });
      }
    }
    this.drawLip(ctx, p, yw, t, env, tn, mir, pv, flatTurn, narrow);
    // the bow wave under way, and hove to the seas breaking over the bow in bursts as it pitches into them
    const burst = Math.pow(Math.max(0, Math.sin(t * 1.1 + ph * 1.7)), 3);
    const way = clamp(p.speed / 70, 0, 1);
    const spray = (under * (0.25 + 0.6 * way) + storm * 0.3 * burst) * (1 - 0.85 * st.awash) + p.back * (0.35 + 0.65 * burst) + env.squall * 0.3;
    if (spray > 0.04) {
      const bx = -44 * tn.c * narrow;
      const bY = 44 * tn.s * ELEV;
      const hi = 1 + p.back * (0.6 + 1.1 * burst);
      ctx.save();
      ctx.translate(p.x + mir * bx * s, yw + (bY - 2 - 3 * burst * (1 + p.back * 1.5)) * s);
      ctx.scale(-mir * s * (1 + storm * 0.8 + 0.4 * p.back) * Math.max(0.45, Math.abs(tn.c)), s * (1 + storm * 1.2) * hi);
      ctx.globalAlpha = clamp(spray, 0, 1) * p.alpha;
      this.put0(ctx, this.water!.bow, this.level(this.water!.bow, s));
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** the water's lip over the hull's foot, following the front of the waterline as the boat turns */
  private drawLip(ctx: CanvasRenderingContext2D, p: BoatPose, yw: number, t: number, env: Env, tn: Turn, mir: number, pv: number, flatTurn: boolean, narrow: number): void {
    const water = this.water!;
    const s = p.s;
    const lip = water.lip[(p.seed >>> 2) % water.lip.length]!;
    const ll = this.level(lip, s);
    ctx.save();
    ctx.translate(p.x, yw + 1.0 * s + Math.sin(t * 1.7 + p.phase * 2) * 0.5 * s * env.swell);
    ctx.scale(mir * s * (1.0 + 0.18 * Math.sin(p.phase)), s);
    ctx.globalAlpha = 0.95 * p.alpha;
    const src = lip.lv[ll]!;
    if (Math.abs(pv) < 0.01 || flatTurn) {
      if (flatTurn) ctx.scale(narrow, 1);
      ctx.drawImage(src, lip.ox, lip.oy, lip.w, lip.h);
    } else {
      const fw = frontWater(tn, WATER_N);
      const span = (fw.x1 - fw.x0) / (WATER0.x1 - WATER0.x0);
      const mid = (fw.x1 + fw.x0) / 2;
      const N = 10;
      for (let j = 0; j < N; j++) {
        const lx0 = lip.ox + (lip.w * j) / N;
        const lw = lip.w / N;
        const hu = clamp((lx0 + lw / 2 - WATER0.x0) / (WATER0.x1 - WATER0.x0), 0, 0.999);
        const wi = Math.floor(hu * WATER_N);
        const dy = fw.y[wi]! - WATER0.y[wi]!;
        ctx.drawImage(src, (src.width * j) / N, 0, src.width / N + 0.5, src.height, mid + (lx0 - (WATER0.x0 + WATER0.x1) / 2) * span, lip.oy + dy, lw * span + 0.3, lip.h);
      }
    }
    ctx.restore();
  }

  /** a convoy's flag at (x, y) in boat units, its hoist on the staff, flying in slices that ripple with the wind */
  private drawFlag(ctx: CanvasRenderingContext2D, f: Part, x: number, y: number, dir: number, wind: number, t: number, ph: number, s: number, hoist: number, deck: number): void {
    const cv = f.lv[this.level(f, s)]!;
    // a staff lashed above the head, so the flag flies clear of the convoy's other mastheads; the flag's head runs
    // up the halyard from the deck to the staff's top as it is hoisted
    const staffTop = y - FLAG_STAFF;
    const top = deck - 4 + (staffTop - deck + 4) * sm(hoist);
    const a0 = ctx.globalAlpha;
    ctx.globalAlpha = a0 * sm(hoist / 0.2);
    ctx.strokeStyle = 'rgba(58,42,28,0.9)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    ctx.lineTo(x, staffTop - 1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(58,42,28,0.95)';
    ctx.beginPath();
    ctx.arc(x, staffTop - 1.2, 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = a0;
    // the flag in slices that ripple, the whole mirrored as one when it streams the other way (its reverse side)
    const N = 6;
    const len = Math.abs(dir) * (0.45 + 0.55 * Math.min(1, 0.4 + wind));
    const droop = 1 - Math.abs(dir);
    const sw = cv.width / N;
    ctx.save();
    ctx.translate(x, top);
    ctx.scale(dir < 0 ? -1 : 1, 1);
    for (let j = 0; j < N; j++) {
      const u = j / N;
      const wave = Math.sin(t * (5.5 + wind * 6) - u * 4.2 + ph) * (0.35 + 1.1 * wind) * u;
      ctx.drawImage(cv, sw * j, 0, sw + 0.6, cv.height, f.w * u * len, wave + droop * u * f.h * 1.2, (f.w / N) * len + 0.15, f.h);
    }
    ctx.restore();
  }

  /** the catch on the deck, each piece where its spot on the deck is seen at this turn */
  private drawCargo(ctx: CanvasRenderingContext2D, art: BoatArt, L: number, cargo: Cargo, lvl: number, tn: Turn): void {
    const at = (x: number, y: number): void => ctx.translate(x * tn.c, y - x * tn.s * ELEV);
    const [cx0, cx1] = art.spec.cargo;
    if (L > 0.22) {
      const k = sm((L - 0.22) / 0.06);
      const b = cargo.barrels[art.spec.seed % 2]!;
      ctx.save();
      at(cx1 + 3, deckY(cx1) + 1.5);
      ctx.scale(k, k);
      ctx.drawImage(safeLv(b, lvl), b.ox, b.oy, b.w, b.h);
      ctx.restore();
    }
    for (const sl of art.slots) {
      const u = sm((L - sl.at) / 0.07);
      if (u <= 0.01) continue;
      const c = cargo.crates[sl.kind]!;
      ctx.save();
      at(sl.x, deckY(sl.x) + 1.4 - sl.tier * 7.4);
      ctx.scale(sl.s * u * (sl.flip ? -1 : 1), sl.s * u);
      ctx.drawImage(safeLv(c, lvl), c.ox, c.oy, c.w, c.h);
      ctx.restore();
    }
    if (L > 0.86) {
      const k = sm((L - 0.86) / 0.1);
      const h = cargo.heap[art.spec.seed % cargo.heap.length]!;
      const hx = (cx0 + cx1) / 2 - 8;
      ctx.save();
      at(hx, deckY(hx) + 1.4 - 3 * 7.2);
      ctx.scale(k, k);
      ctx.drawImage(safeLv(h, lvl), h.ox, h.oy, h.w, h.h);
      ctx.restore();
    }
  }
}

export type { Stages };
