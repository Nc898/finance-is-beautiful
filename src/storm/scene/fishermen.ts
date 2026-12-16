/**
 * The harbor's life: four fishermen at their natural work, looping on the wall clock (independent of the timeline),
 * changed by the weather.
 *  - The net mender, an old man on a fish box beside the spread net, mending a length of net drawn up over his knees
 *    from the heap of it at his side: the netting needle goes through the mesh and the twine is drawn out, the net
 *    lifting under his hands; now and then he stops and looks out to sea (once, then back to his work).
 *  - The hauler climbs the quay steps with a fish box from the punt moored at their foot, carries it along the quay and
 *    sets it on the stack.
 *  - The stacker squares the stack, carries its boxes one at a time to the handcart, and when the cart is full wheels
 *    it off along the harbor front (to the market, out of view) and back empty. The boxes only ever move in hands.
 *  - The skipper on the harbor wall, watching the fleet, hands in his pockets or one on the parapet.
 * The weather (the frame's whole-fleet drawdown and squall, smoothed over a few seconds of the wall clock): in calm they
 * work easily; as it builds the two hands put their hoods up and everyone hunches; in a storm the mender bundles his
 * net under his arm and walks to a net loft's doorway, the hands finish the box in hand and shelter in another; the
 * skipper stays, a hand to his sou'wester, leaning into the wind, his coat flapping; a squall's gust makes him grab the
 * parapet. As it calms they come back out to work. Every change is walked or blended (0.25 s or more).
 * Paused, they keep only a gentle idle life (breathing, small shifts). Scrubbed, or under reduced motion, they are
 * placed settled for the weather (working in calm, sheltering in a storm), the same for the same month.
 */
import { clamp, lerp, sstep } from '../../vine/scene/gardenerMath';
import { KAPPA } from '../../vine/scene/gardenerDims';
import { FIGURE_SPOTS, QUAY_FRONT, QUAY_STEPS } from './geom';
import { CART_HOME, quayK } from './quay';
import { Figure, type Held, type W3 } from './fisherFigure';
import { FISHERS, buildFisherSet, fillHoods, fillViews, type FisherId } from './fisherArt';
import { castFor } from '../../shared/cast/deal';
import { artKey, paintedOnce } from './artCache';
import { BOX, CART, boxSprites, boxView, cartSprites, drawDrape, netSprites, puntSprites, put, type BoxSet, type CartSprites, type NetSprites, type PuntSprites } from './harborProps';
import type { Env } from './env';
import type { FrontFacade } from './buildings';
import type { Pt } from '../../river/scene/boatInk';

type P = { x: number; y: number };

/** who is on the quay today */
const CAST_ON = castFor(FISHERS);

/* ------------------------------------------------------------------ sizes */

/** a person's height on the quay at world y: as tall as the harbor front's doors at its back, and in proportion to
 *  the boats at the same depth (the quay's own perspective, quay.ts) */
const PERSON = 20;
export const personH = (y: number): number => PERSON * quayK(y);
const quayScale = (y: number): number => personH(y) / 122;
/** world px per metre on the quay at y */
const pxm = (y: number): number => personH(y) / 1.75;
/** the skipper on the sea wall */
const SKIPPER_H = 24;
/** how far the parapet in front of him stands above his feet (harbor frame): below it he is hidden */
const SKIPPER_CLIP_H = 6.5;
/** the parapet's top in front of the skipper (harbor frame y): the skipper is drawn clipped above it */
export const SKIPPER_CLIP = QUAY_FRONT.topY - 2 - SKIPPER_CLIP_H;

/* ------------------------------------------------------------------ places (world) */

const MENDER_YAW = 1.75;
/** the mender's box seat (its foot's middle), and the heap of his net beside it */
const SEAT = { x: 1229, y: 663.5 } as const;
const HEAP = { x: 1251, y: 670.5 } as const;
/** where he stands to take up or set down the heap */
const HEAP_STAND = { x: 1242, y: 667.5 } as const;

/** the quay steps, let into the wall's face and running down it (quay wall, mole.ts): one point per tread, top (at the
 *  quay's edge) to the bottom (at the water). The figure keeps the quay's scale down them (quayK is clamped to the strip). */
const TREADS: P[] = (() => {
  const out: P[] = [];
  for (let s = 0; s < QUAY_STEPS.n; s++) {
    const t = (s + 0.5) / QUAY_STEPS.n;
    out.push({ x: QUAY_STEPS.x + QUAY_STEPS.dx * (s + 0.5) + QUAY_STEPS.w / 2, y: QUAY_STEPS.y0 + (QUAY_STEPS.y1 - QUAY_STEPS.y0) * t + 1.2 });
  }
  return out;
})();
const STAIR_HEAD = { x: QUAY_STEPS.x - 6, y: 668 } as const;
/** the punt at the foot of the steps (its waterline's middle), and its hold's hatch (local metres from that) */
const PUNT_AT = { x: QUAY_STEPS.x + QUAY_STEPS.dx * 8.5 + QUAY_STEPS.w / 2 - 21, y: 745 } as const;
const HATCH_X = 1.42;

/** the stack: its foot, the hauler's place to set a box on it, the stacker's place beside it */
const STACK = { x: FIGURE_SPOTS.stack.x - 18, y: FIGURE_SPOTS.stack.y + 8 } as const;
const DROP = { x: STACK.x - 9, y: STACK.y + 1.5 } as const;
const PICK = { x: STACK.x + 8.5, y: STACK.y + 0.6 } as const;
/** the stack's boxes lie end-on to the men who work it (they take them by the ends, at their sides) */
const STACK_YAW = Math.PI / 2;
const STACKER_HOME = { x: PICK.x + 3, y: PICK.y - 1 } as const;
/** where the hauler waits with a box while the stacker is at the stack */
const DROP_WAIT = { x: DROP.x - 26, y: DROP.y - 9 } as const;
/** the handcart: its axle at home, the lane it runs along, where the stacker stands to load it (behind it) */
const CART_Y = CART_HOME.y;
const LOAD = { x: CART_HOME.x - 1, y: CART_Y - 5 } as const;
const CART_MAX = 4;

/** the routes: the hauler's along the front of the quay, the stacker's behind the stack and along the back */
const HAUL_OUT: P[] = [{ x: 1062, y: 664 }, { x: 1100, y: 657 }, { x: 1320, y: 657 }, { x: 1356, y: 662 }, DROP];
const HAUL_BACK: P[] = [{ x: 1356, y: 662 }, { x: 1320, y: 657 }, { x: 1100, y: 657 }, { x: 1060, y: 664 }, STAIR_HEAD];
const STACKER_TO_CART: P[] = [{ x: PICK.x + 2, y: CART_Y - 9 }, { x: 1210, y: CART_Y - 8 }, LOAD];
const STACKER_FROM_CART: P[] = [{ x: 1210, y: CART_Y - 8 }, { x: PICK.x + 2, y: CART_Y - 9 }, PICK];

/* ------------------------------------------------------------------ small helpers */

const ease = (t: number): number => sstep(clamp(t, 0, 1));
const lerpW = (a: W3, b: W3, t: number): W3 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), h: lerp(a.h, b.h, t) });
const yawTo = (a: P, b: P): number => Math.atan2((b.y - a.y) / KAPPA, b.x - a.x);
const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, (a.y - b.y) / KAPPA);

/** a fish box lying somewhere: its foot's middle (world), the turn of its long axis, a nudge off square */
interface Box {
  x: number;
  y: number;
  /** height of its foot above the ground (world px) */
  h: number;
  yaw: number;
  v: number;
}

/** the grips at a box's two ends (world), for a box whose foot is at b */
function grips(b: Box): [W3, W3] {
  const m = pxm(b.y);
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const L = (BOX.L / 2) * 0.92 * m;
  const h = b.h + BOX.H * 0.75 * m;
  return [
    { x: b.x - c * L, y: b.y - s * L * KAPPA, h },
    { x: b.x + c * L, y: b.y + s * L * KAPPA, h },
  ];
}

/* ------------------------------------------------------------------ the weather as they feel it */

interface Mood {
  /** smoothed storm 0 … 1 */
  storm: number;
  shelter: boolean;
  hood: boolean;
  wind: number;
  /** a gust is on (latched for a few seconds after a squall) */
  gust: boolean;
}

/* ------------------------------------------------------------------ a worker */

abstract class Worker {
  phase = '';
  t = 0;
  route: P[] = [];
  constructor(readonly fig: Figure) {}
  go(phase: string): void {
    this.phase = phase;
    this.t = 0;
  }
  setRoute(r: P[]): void {
    this.route = r.map((p) => ({ ...p }));
  }
  /** walk the route (passing each corner without stopping); true once at its end and facing finalYaw */
  walk(finalYaw: number | null, tol = 0.8): boolean {
    const f = this.fig;
    const p = f.pos();
    while (this.route.length > 1 && dist(p, this.route[0]!) < 30) this.route.shift();
    const last = this.route.length <= 1;
    const tgt = this.route[0];
    if (!tgt) return finalYaw === null ? true : f.face(finalYaw);
    return f.goTo(tgt, last ? finalYaw : null, last ? tol : 0.6) && last;
  }
}

/* ------------------------------------------------------------------ the harbor life */

export interface DoorSlot {
  x: number;
  y: number;
}

export class HarborLife {
  readonly mender: Figure;
  readonly hauler: Figure;
  readonly stacker: Figure;
  readonly skipper: Figure;
  private readonly M: Mender;
  private readonly A: Hauler;
  private readonly B: Stacker;
  private readonly K: Skipper;
  boxes: BoxSet | null = null;
  private cartS: CartSprites | null = null;
  private puntS: PuntSprites | null = null;
  netS: NetSprites | null = null;
  /** the stack's boxes, bottom first */
  stack: Box[] = [];
  /** the boxes on the cart (bed slots 0 … CART_MAX-1) */
  cartLoad: number[] = [];
  cart: { x: number; lift: number; moving: boolean } = { x: CART_HOME.x, lift: 0, moving: false };
  private moodS = 0;
  private sheltering = false;
  private hoodOn = false;
  private gustUntil = -1;
  private wall = 0;
  private placed = false;
  private viewX1 = 1480;
  /** the net loft doorways the men shelter in (from the town's harbor front) */
  doors: { mender: DoorSlot; hauler: DoorSlot; stacker: DoorSlot } = {
    mender: { x: 1257, y: 609 },
    hauler: { x: 1376, y: 609 },
    stacker: { x: 1385, y: 609 },
  };
  private ready = false;
  private boxVar = 0;

  constructor() {
    const sk = this.skipperSpot();
    this.mender = new Figure('mender', CAST_ON.mender.woman, SEAT.x, SEAT.y + 2.5, MENDER_YAW, 11, quayScale);
    this.hauler = new Figure('hauler', CAST_ON.hauler.woman, STAIR_HEAD.x + 20, STAIR_HEAD.y - 1, Math.PI, 23, quayScale);
    this.stacker = new Figure('stacker', CAST_ON.stacker.woman, STACKER_HOME.x, STACKER_HOME.y, Math.PI, 37, quayScale);
    this.skipper = new Figure('skipper', CAST_ON.skipper.woman, sk.x, sk.y, sk.yaw, 51, () => SKIPPER_H / 122);
    this.mender.glances = false;
    this.skipper.glances = false;
    this.M = new Mender(this.mender, this);
    this.A = new Hauler(this.hauler, this);
    this.B = new Stacker(this.stacker, this);
    this.K = new Skipper(this.skipper, this);
  }

  /** the loft doorways nearest the mender and the stack, from the town's harbor front */
  setDoors(front: readonly FrontFacade[]): void {
    const cellars = front.filter((f) => f.cellar).map((f) => f.cellar!);
    if (!cellars.length) return;
    const near = (x: number) => cellars.slice().sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - x) - Math.abs((b.x0 + b.x1) / 2 - x))[0]!;
    const a = near(1257);
    const b = near(1380);
    const am = (a.x0 + a.x1) / 2;
    const bm = (b.x0 + b.x1) / 2;
    const w = b.x1 - b.x0;
    this.doors = {
      mender: { x: am, y: a.y + 2.2 },
      hauler: { x: bm - w * 0.24, y: b.y + 2.4 },
      stacker: { x: bm + w * 0.24, y: b.y + 2.0 },
    };
  }

  /** the skipper on the sea wall's walkway, behind its parapet (his legs hidden by it: see SKIPPER_CLIP), looking out
   *  over the water toward the course */
  skipperSpot(): { x: number; y: number; yaw: number } {
    return { x: FIGURE_SPOTS.skipper.x, y: QUAY_FRONT.topY - 2, yaw: Math.PI / 2 - 0.5 };
  }

  /** the top of the parapet beside the skipper (world), for a hand */
  parapet(dx: number): W3 {
    const x = FIGURE_SPOTS.skipper.x + dx;
    return { x, y: QUAY_FRONT.topY - 1.8, h: SKIPPER_CLIP_H + 0.6 };
  }

  /* ---------------------------------------------------------------- painting */

  /** paint every figure's set and the props (q: screen px per world unit, the scene's scale times the dpr) */
  async prepare(q: number, tick0: () => Promise<void>, check: () => boolean): Promise<void> {
    // yield to the browser only once a slice of work has run (each yield can wait on a frame)
    let last = performance.now();
    const tick = async (): Promise<void> => {
      if (performance.now() - last < 28) return;
      await tick0();
      last = performance.now();
    };
    // px per rig unit of the largest figure, oversampled as the pickers' are
    const unit = q * quayScale(760);
    const qf = Math.min(3, Math.max(1, unit * 1.7));
    const qs = Math.min(3, Math.max(1, q * (SKIPPER_H / 122) * 1.9));
    const ids: FisherId[] = ['mender', 'hauler', 'stacker'];
    for (const id of ids) {
      const t0 = performance.now();
      const set = await buildFisherSet(id, CAST_ON[id], Math.round(qf * 4) / 4, tick, check);
      if (import.meta.env.DEV) console.debug(`storm build fisher ${id}: ${Math.round(performance.now() - t0)} ms`);
      if (!set || !check()) return;
      this.fig(id).sprites(set);
    }
    const ss = await buildFisherSet('skipper', CAST_ON.skipper, Math.round(qs * 4) / 4, tick, check);
    if (!ss || !check()) return;
    this.skipper.sprites(ss);
    const qm = q * pxm(760) * 1.6;
    // (as kept from an earlier visit at this size, artCache.ts)
    this.boxes = await paintedOnce(artKey('props-boxes', qm), () => boxSprites(qm));
    this.cartS = await paintedOnce(artKey('props-cart', qm), () => cartSprites(qm));
    await tick();
    this.puntS = await paintedOnce(artKey('props-punt', qm), () => puntSprites(qm));
    this.netS = await paintedOnce(artKey('props-net', qm), () => netSprites(qm));
    this.ready = true;
  }

  /** the hoods (painted after the page shows; until then the hoods stay down) */
  async fillLater(q: number, tick: () => Promise<void>, check: () => boolean): Promise<void> {
    const unit = q * quayScale(760);
    const qf = Math.round(Math.min(3, Math.max(1, unit * 1.7)) * 4) / 4;
    const qs = Math.round(Math.min(3, Math.max(1, q * (SKIPPER_H / 122) * 1.9)) * 4) / 4;
    // the in-between views first, then the hoods
    for (const id of ['mender', 'hauler', 'stacker', 'skipper'] as const) {
      const qq = id === 'skipper' ? qs : qf;
      const set = await buildFisherSet(id, CAST_ON[id], qq, tick, check);
      if (!set || !check()) return;
      await fillViews(id, CAST_ON[id], set, qq, tick, check);
      this.fig(id).touch();
    }
    for (const id of ['hauler', 'stacker'] as const) {
      const set = await buildFisherSet(id, CAST_ON[id], qf, tick, check);
      if (!set || !check()) return;
      await fillHoods(id, CAST_ON[id], set, qf, tick, check);
      this.fig(id).touch();
    }
  }

  private fig(id: FisherId): Figure {
    return id === 'mender' ? this.mender : id === 'hauler' ? this.hauler : id === 'stacker' ? this.stacker : this.skipper;
  }

  get painted(): boolean {
    return this.ready;
  }

  /* ---------------------------------------------------------------- the weather */

  mood(): Mood {
    return { storm: this.moodS, shelter: this.sheltering, hood: this.hoodOn, wind: clamp(this.moodS * 1.1, 0, 1), gust: this.wall < this.gustUntil };
  }

  /* ---------------------------------------------------------------- per frame */

  /**
   * Advance the harbor's life. `dt` is wall-clock seconds; `paused` keeps only their idle life; `settle` places
   * everyone settled for the weather (a scrub, reduced motion, the first frame).
   */
  update(dt: number, env: Env, o: { paused: boolean; settle: boolean; reduced: boolean; viewX1: number }): void {
    this.viewX1 = o.viewX1;
    if (o.settle || !this.placed) {
      this.place(env);
      this.placed = true;
      return;
    }
    if (o.reduced) return;
    this.wall += dt;
    // the weather as they feel it: smoothed over a few seconds (a storm that comes and goes at 5x hardly moves them),
    // with room between going to shelter and coming out again
    const k = 1 - Math.exp(-dt / 2.4);
    this.moodS += (env.storm - this.moodS) * k;
    if (!this.sheltering && this.moodS > 0.42) this.sheltering = true;
    else if (this.sheltering && this.moodS < 0.22) this.sheltering = false;
    if (!this.hoodOn && this.moodS > 0.16) this.hoodOn = true;
    else if (this.hoodOn && this.moodS < 0.07) this.hoodOn = false;
    if (env.squall > 0.12) this.gustUntil = Math.max(this.gustUntil, this.wall + 2.8);
    const n = Math.max(1, Math.ceil(dt / (1 / 45)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      for (const w of [this.M, this.A, this.B, this.K]) {
        w.fig.begin();
        if (!o.paused) {
          w.t += h;
          w.step(h);
        } else {
          w.fig.stopSoon();
          w.hold(h);
        }
        w.attach();
        w.fig.step(h);
      }
    }
    for (const w of [this.M, this.A, this.B, this.K]) {
      w.fig.finish();
      w.attach();
    }
    this.syncCart();
  }

  /** everyone settled for the weather: working in calm, sheltering in a storm (the same for the same weather) */
  private place(env: Env): void {
    const storm = env.storm;
    this.moodS = storm;
    this.sheltering = storm > 0.32;
    this.hoodOn = storm > 0.12;
    this.gustUntil = env.squall > 0.12 ? this.wall + 2.8 : -1;
    this.stack = [0, 1].map((i) => ({ x: STACK.x, y: STACK.y, h: 0, yaw: STACK_YAW, v: i }));
    this.restack();
    this.cartLoad = [2];
    this.boxVar = 0;
    this.cart = { x: CART_HOME.x, lift: 0, moving: false };
    this.M.place();
    this.A.place();
    this.B.place();
    this.K.place();
    for (const w of [this.M, this.A, this.B, this.K]) w.attach();
    this.syncCart();
  }

  /** the stack's boxes at their places (each on the one below) */
  restack(): void {
    const m = pxm(STACK.y);
    this.stack.forEach((b, i) => {
      b.h = i * BOX.H * m;
    });
  }

  nextBoxVariant(): number {
    return (this.boxVar = (this.boxVar + 1) % 4);
  }

  get busyAtStack(): boolean {
    return this.B.atStack;
  }

  get haulerNearDrop(): boolean {
    return this.A.nearDrop;
  }

  get haulerCarrying(): boolean {
    return this.A.carrying;
  }

  /** the cart's place for the stacker's hands */
  cartHandles(): [W3, W3] {
    const m = pxm(CART_Y);
    const th = this.cartTilt();
    const c = Math.cos(th);
    const s = Math.sin(th);
    const hx = CART.shaftEnd;
    const hy = -CART.shaftEndH;
    const x = this.cart.x + (hx * c - hy * s) * m;
    const yUp = -(hx * s + hy * c) * m + CART.axleH * m;
    const d = 0.32 * m * KAPPA;
    return [
      { x: x - 0.03 * m, y: CART_Y - d, h: yUp + 0.04 * m },
      { x, y: CART_Y + d, h: yUp },
    ];
  }

  /** the cart body's turn on its axle (radians, negative lifts the shafts) */
  cartTilt(): number {
    // at rest the shafts' ends lie on the flags; lifted, they come up to the hands (about 0.75 m)
    return -0.37 * this.cart.lift;
  }

  /** the foot of a box in bed slot i (world) */
  cartSlot(i: number): Box {
    const m = pxm(CART_Y);
    const th = this.cartTilt();
    const lx = i % 2 === 0 ? -0.5 : 0.32;
    const ly = -CART.bedTop - Math.floor(i / 2) * BOX.H;
    const x = this.cart.x + (lx * Math.cos(th) - ly * Math.sin(th)) * m;
    const up = -(lx * Math.sin(th) + ly * Math.cos(th)) * m + CART.axleH * m;
    return { x, y: CART_Y, h: up, yaw: 0, v: this.cartLoad[i] ?? 0 };
  }

  private syncCart(): void {
    void 0;
  }

  get exitX(): number {
    return this.viewX1 + 90;
  }

  /* ---------------------------------------------------------------- drawing */

  /** the skipper, on the harbor wall (drawn over the land, under the boats and the spray) */
  drawMole(ctx: CanvasRenderingContext2D): void {
    if (!this.ready) return;
    this.skipper.drawShadow(ctx, 0.12);
    this.skipper.drawCached(ctx);
  }

  /** the quay's figures and what they handle, back to front (drawn over the quay) */
  drawQuay(ctx: CanvasRenderingContext2D, env: Env, tSec: number): void {
    if (!this.ready) return;
    const items: Array<{ y: number; f: () => void }> = [];
    const boxes = this.boxes!;
    const drawBox = (b: Box) => {
      const m = pxm(b.y);
      put(ctx, boxView(boxes, b.v, b.yaw), b.x, b.y - b.h, m);
    };
    // the punt rides the swell at the foot of the steps
    const sw = env.swell;
    const bob = Math.sin(tSec * 1.3) * 0.5 * sw + Math.sin(tSec * 0.71 + 1) * 0.3 * sw;
    const roll = Math.sin(tSec * 1.05 + 0.4) * 0.012 * sw;
    const pm = pxm(PUNT_AT.y);
    const punt = this.puntS!;
    items.push({ y: PUNT_AT.y - 22, f: () => put(ctx, punt.back, PUNT_AT.x, PUNT_AT.y + bob, pm, roll) });
    items.push({ y: PUNT_AT.y, f: () => put(ctx, punt.front, PUNT_AT.x, PUNT_AT.y + bob, pm, roll) });
    // the mender's seat and his net
    items.push({ y: SEAT.y - 0.2, f: () => drawBox({ x: SEAT.x, y: SEAT.y, h: 0, yaw: 0.12, v: 2 }) });
    if (this.M.heapShown > 0.01) {
      const a = this.M.heapShown;
      items.push({ y: HEAP.y, f: () => put(ctx, this.netS!.heap, HEAP.x, HEAP.y, pxm(HEAP.y), 0, a) });
    }
    // the stack
    items.push({
      y: STACK.y,
      f: () => {
        for (const b of this.stack) drawBox(b);
      },
    });
    // the handcart
    items.push({ y: CART_Y, f: () => this.drawCart(ctx, drawBox) });
    for (const fg of [this.mender, this.hauler, this.stacker]) {
      items.push({
        y: fg.footY,
        f: () => {
          fg.drawShadow(ctx);
          fg.drawCached(ctx);
        },
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.f();
  }

  private drawCart(ctx: CanvasRenderingContext2D, drawBox: (b: Box) => void): void {
    const cs = this.cartS!;
    const m = pxm(CART_Y);
    const ax = this.cart.x;
    const ay = CART_Y - CART.axleH * m;
    // its shadow on the flags
    ctx.fillStyle = 'rgba(32,38,42,0.26)';
    ctx.beginPath();
    ctx.ellipse(ax + 0.4 * m, CART_Y + 0.6, 1.5 * m, 0.22 * m, 0, 0, Math.PI * 2);
    ctx.fill();
    put(ctx, cs.body, ax, ay, m, this.cartTilt());
    for (let i = 0; i < this.cartLoad.length; i++) drawBox(this.cartSlot(i));
    put(ctx, cs.wheel, ax, ay, m, (ax - CART_HOME.x) / (CART.wheelR * m));
  }
}

/* ------------------------------------------------------------------ the workers */

interface WorkerBase {
  fig: Figure;
  t: number;
  step(h: number): void;
  hold(h: number): void;
  attach(): void;
  place(): void;
}

/* ---------------- the net mender */

class Mender extends Worker implements WorkerBase {
  /** the length of net over his knees: 0 gathered into the heap … 1 drawn up over his lap */
  private drape = 1;
  /** the heap on the flags (1) or in his arms as a bundle (0) */
  heapShown = 1;
  private bundled = false;
  private stitch = 0;
  private nextLook = 14;
  constructor(fig: Figure, private readonly life: HarborLife) {
    super(fig);
  }

  private standSpot(): P {
    const S = quayScale(SEAT.y);
    const back = this.fig.sitBack * S;
    return { x: SEAT.x + Math.cos(MENDER_YAW) * back, y: SEAT.y + Math.sin(MENDER_YAW) * back * KAPPA };
  }

  private seatHip(): number {
    const S = quayScale(SEAT.y);
    return (BOX.H * pxm(SEAT.y)) / S + 4;
  }

  /** where his hands work the net (rig units in the torso frame: forward, left, up) */
  private work(phase: number): [W3, W3] {
    const f = this.fig;
    const left = f.torsoPoint(15, 5, 14 + 1.2 * Math.sin(phase * Math.PI * 2));
    // the needle hand: through the mesh, the twine drawn out to the right and up, back round to start the next
    const keys: Array<[number, number, number]> = [[13, -4, 16], [18, -1, 11], [12, -13, 21], [11, -8, 18]];
    const u = (((phase % 1) + 1) % 1) * 4;
    const i = Math.floor(u);
    const fr = sstep(u - i);
    const a = keys[i]!;
    const b = keys[(i + 1) % 4]!;
    const right = f.torsoPoint(lerp(a[0], b[0], fr), lerp(a[1], b[1], fr), lerp(a[2], b[2], fr));
    return [left, right];
  }

  place(): void {
    const f = this.fig;
    const m = this.life.mood();
    f.seatHip = this.seatHip();
    if (m.shelter) {
      const d = this.life.doors.mender;
      f.placeAt(d.x, d.y, Math.PI / 2, { hunch: 0.9, look: null });
      this.bundled = true;
      this.heapShown = 0;
      this.drape = 0;
      f.placeAt(d.x, d.y, Math.PI / 2, { hunch: 0.9, hands: [this.bundleGrip(), null] });
      this.go('sheltered');
      return;
    }
    const s = this.standSpot();
    this.bundled = false;
    this.heapShown = 1;
    this.drape = 1;
    this.stitch = 0.1;
    f.placeAt(s.x, s.y, MENDER_YAW, { seat: true, look: { pitch: 0.38, yaw: -0.25 } });
    const [l, r] = this.work(this.stitch);
    f.placeAt(s.x, s.y, MENDER_YAW, { seat: true, look: { pitch: 0.38, yaw: -0.25 }, hands: [l, r], hunch: clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.7 });
    this.nextLook = 12;
    this.go('mend');
  }

  private bundleGrip(): W3 {
    return this.fig.torsoPoint(3, 11, 9);
  }

  hold(_h = 0): void {
    void _h;
    // paused: the hands rest where they are on the work
  }

  step(h: number): void {
    const f = this.fig;
    const m = this.life.mood();
    f.hunchT = clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.85;
    switch (this.phase) {
      case 'mend': {
        if (m.shelter) {
          this.go('gather');
          break;
        }
        f.lookT = { pitch: 0.38, yaw: -0.25 };
        this.stitch += h / 1.9;
        const [l, r] = this.work(this.stitch);
        f.hold(0, l, 1, 0.5);
        f.hold(1, r, 1, 0.5);
        if (this.t > this.nextLook && (this.stitch % 1) < 0.05) this.go('look');
        break;
      }
      case 'look': {
        // the work rests on his knees, and he looks out over the harbor to the sea, once, then back to the net
        const [l, r] = this.work(Math.floor(this.stitch));
        f.hold(0, l, 1, 0.6);
        f.hold(1, { ...r, h: r.h - 3 * f.scale }, 1, 0.6);
        f.lookT = this.t > 0.5 && this.t < 3.6 ? { pitch: -0.06, yaw: 1.2 } : { pitch: 0.38, yaw: -0.25 };
        if (this.t > 4.4) {
          this.nextLook = 15 + 9 * ((this.stitch * 7.31) % 1);
          this.go('mend');
        }
        if (m.shelter) this.go('gather');
        break;
      }
      case 'gather': {
        // the length over his knees gathered back down onto the heap, hand over hand
        f.lookT = { pitch: 0.4, yaw: -0.6 };
        this.drape = Math.max(0, 1 - this.t / 1.8);
        const top = this.drapeTop();
        f.hold(0, top[0], 1, 0.4);
        f.hold(1, top[1], 1, 0.4);
        if (this.drape <= 0 && this.t > 2.0) {
          f.hold(0, null, 0, 0.5);
          f.hold(1, null, 0, 0.5);
          this.go('rise');
        }
        break;
      }
      case 'rise': {
        f.lookT = null;
        f.sit(false, 1.3);
        if (f.seat.v < 0.01 && !f.seat.moving && this.t > 1.4) {
          this.setRoute([HEAP_STAND]);
          this.go('toHeap');
        }
        break;
      }
      case 'toHeap': {
        if (this.walk(0, 0.8)) this.go(this.bundled ? 'putDown' : 'takeUp');
        break;
      }
      case 'takeUp': {
        // stoop to the heap, both hands under it, and up with it rolled into a bundle under the left arm
        const hp = { x: HEAP.x, y: HEAP.y, h: 0.12 * pxm(HEAP.y) };
        const sc = f.scale;
        f.crouchT = this.t < 2.2 ? 0.75 : 0;
        f.leanT = this.t < 2.2 ? 0.35 : 0;
        const gA = { x: hp.x - 4 * sc * 5, y: hp.y - 0.6, h: hp.h };
        const gB = { x: hp.x + 2 * sc * 5, y: hp.y + 0.6, h: hp.h };
        if (this.t < 1.4) {
          f.hold(0, gA, 1, 0.6);
          f.hold(1, gB, 1, 0.6);
        } else {
          // the heap comes up between the hands and is rolled under the arm
          const u = ease((this.t - 1.4) / 1.4);
          this.heapShown = 1 - u;
          this.bundled = u > 0.5;
          f.hold(0, lerpW(gA, this.bundleGrip(), u), 1, 0.3);
          f.hold(1, lerpW(gB, f.torsoPoint(8, 4, 14), u), 1, 0.3);
        }
        if (this.t > 3.0) {
          this.bundled = true;
          this.heapShown = 0;
          f.hold(1, null, 0, 0.6);
          const d = this.life.doors.mender;
          this.setRoute([{ x: HEAP_STAND.x + 4, y: 661 }, { x: d.x - 4, y: 642 }, d]);
          this.go('toDoor');
        }
        break;
      }
      case 'toDoor': {
        f.hold(0, this.bundleGrip(), 1, 0.3);
        if (!m.shelter) {
          this.setRoute([HEAP_STAND]);
          this.go('toHeap');
          break;
        }
        if (this.walk(Math.PI / 2, 0.6)) this.go('sheltered');
        break;
      }
      case 'sheltered': {
        f.hold(0, this.bundleGrip(), 1, 0.3);
        if (!m.shelter && this.t > 3) {
          const d = this.life.doors.mender;
          this.setRoute([{ x: d.x - 4, y: 642 }, { x: HEAP_STAND.x + 4, y: 661 }, HEAP_STAND]);
          this.go('toHeap');
        }
        break;
      }
      case 'putDown': {
        const hp = { x: HEAP.x, y: HEAP.y, h: 0.12 * pxm(HEAP.y) };
        const sc = f.scale;
        const gA = { x: hp.x - 4 * sc * 5, y: hp.y - 0.6, h: hp.h };
        const gB = { x: hp.x + 2 * sc * 5, y: hp.y + 0.6, h: hp.h };
        f.crouchT = this.t < 2.4 ? 0.75 : 0;
        f.leanT = this.t < 2.4 ? 0.35 : 0;
        const u = ease(this.t / 1.5);
        f.hold(0, lerpW(this.bundleGrip(), gA, u), 1, 0.3);
        f.hold(1, lerpW(f.torsoPoint(8, 4, 14), gB, u), 1, 0.4);
        if (this.t > 1.5) {
          this.bundled = false;
          this.heapShown = ease((this.t - 1.2) / 0.6);
        }
        if (this.t > 2.6) {
          f.hold(0, null, 0, 0.5);
          f.hold(1, null, 0, 0.5);
          this.setRoute([this.standSpot()]);
          this.go('toSeat');
        }
        break;
      }
      case 'toSeat': {
        if (this.walk(MENDER_YAW, 0.5)) {
          f.seatHip = this.seatHip();
          this.go('sit');
        }
        break;
      }
      case 'sit': {
        f.sit(true, 1.4);
        if (this.t > 1.5) this.go('draw');
        break;
      }
      case 'draw': {
        // a length of net drawn up from the heap over his knees
        f.lookT = { pitch: 0.4, yaw: -0.6 };
        this.drape = Math.min(1, this.t / 1.8);
        const top = this.drapeTop();
        f.hold(0, top[0], 1, 0.4);
        f.hold(1, top[1], 1, 0.4);
        if (this.t > 2.1) {
          this.stitch = 0;
          this.nextLook = 10;
          this.go('mend');
        }
        break;
      }
    }
  }

  /** the drape's near edge (in his hands) for a drape length: from the heap's top up to his lap */
  private drapeTop(): [W3, W3] {
    const [l, r] = this.work(Math.floor(this.stitch));
    const hp = { x: HEAP.x, y: HEAP.y, h: 0.2 * pxm(HEAP.y) };
    const u = ease(this.drape);
    return [lerpW({ ...hp, x: hp.x - 2 }, l, u), lerpW({ ...hp, x: hp.x + 1 }, r, u)];
  }

  attach(): void {
    const f = this.fig;
    const held: Held[] = [];
    const net = this.life.netS;
    if (this.drape > 0.02 && !this.bundled) {
      const hp = { x: HEAP.x, y: HEAP.y };
      const m = pxm(HEAP.y);
      // the length of net lies from the heap across his lap; over his knees the part he is working is lifted in his hands
      const u = ease(this.drape);
      const scr = (w: W3): Pt => [w.x, w.y - w.h];
      const lapL = scr(f.torsoPoint(15, 9, 4));
      const lapR = scr(f.torsoPoint(15, -9, 4));
      const a: Pt = [hp.x - 5, hp.y - 2.5];
      const b: Pt = [hp.x + 4, hp.y - 2.2];
      const dL: Pt = [lerp(a[0], lapL[0], u), lerp(a[1], lapL[1], u)];
      const dR: Pt = [lerp(b[0], lapR[0], u), lerp(b[1], lapR[1], u)];
      const working = u > 0.95 && (this.phase === 'mend' || this.phase === 'look');
      const h0 = scr(f.hand(0));
      const h1 = scr(f.hand(1));
      held.push({
        at: f.torsoPoint(14, -2, 6),
        bias: -0.6,
        draw: (ctx) => {
          drawDrape(ctx, a, b, dR, dL, 1.5 * u, m);
          // the mesh between his knees and his hands, drawn up a little as he works it
          if (working) drawDrape(ctx, dL, dR, [lerp(dR[0], h1[0], 0.5), lerp(dR[1], h1[1], 0.6)], h0, -0.4, m);
        },
      });
      // the netting needle in his right hand, a pale sliver of wood along the line of the hand
      if (this.phase === 'mend' || this.phase === 'look') {
        const h1 = f.hand(1);
        const e1 = f.torsoPoint(4, -9, 14);
        held.push({
          at: h1,
          bias: 0.4,
          draw: (ctx) => {
            const sx = h1.x;
            const sy = h1.y - h1.h;
            let dx = sx - e1.x;
            let dy = sy - (e1.y - e1.h);
            const l = Math.hypot(dx, dy) || 1;
            dx /= l;
            dy /= l;
            const L = 0.16 * m;
            ctx.strokeStyle = 'rgba(214,190,140,0.95)';
            ctx.lineWidth = 0.022 * m;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sx - dx * L * 0.3, sy - dy * L * 0.3);
            ctx.lineTo(sx + dx * L, sy + dy * L);
            ctx.stroke();
          },
        });
      }
    }
    if (this.bundled && net) {
      const g = this.bundleGrip();
      const m = pxm(g.y);
      held.push({ at: g, bias: 0.6, draw: (ctx) => put(ctx, net.bundle, g.x, g.y - g.h, m, 0.15) });
    }
    f.held = held;
  }
}

/* ---------------- the hauler */

class Hauler extends Worker implements WorkerBase {
  /** the box in his hands, or null */
  box: Box | null = null;
  /** the box comes up out of the punt's hold */
  private inHold = false;
  private hoodAct = -1;
  constructor(fig: Figure, private readonly life: HarborLife) {
    super(fig);
  }

  get carrying(): boolean {
    return !!this.box && !this.inHold;
  }

  get nearDrop(): boolean {
    return this.phase === 'set' || (this.phase === 'toStack' && dist(this.fig.pos(), DROP) < 40);
  }

  place(): void {
    const f = this.fig;
    const m = this.life.mood();
    this.box = null;
    this.inHold = false;
    this.hoodAct = -1;
    if (m.shelter) {
      const d = this.life.doors.hauler;
      f.placeAt(d.x, d.y, Math.PI / 2, { hunch: 0.9, hood: f.hasHood && m.hood ? 1 : 0 });
      this.go('sheltered');
      return;
    }
    const at = { x: STAIR_HEAD.x + 24, y: STAIR_HEAD.y - 1 };
    f.placeAt(at.x, at.y, Math.PI - 0.3, { hood: f.hasHood && m.hood ? 1 : 0, hunch: clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.8 });
    this.setRoute([STAIR_HEAD]);
    this.go('toSteps');
  }

  /** where he carries a box: in front, at the forearms' height (rig units in the torso frame) */
  private carryGrips(): [W3, W3] {
    const f = this.fig;
    const half = (BOX.L / 2) * 0.92 * 70;
    return [f.torsoPoint(16, half * 0.62, 6), f.torsoPoint(16, -half * 0.62, 6)];
  }

  hold(_h = 0): void {
    void _h;
    // paused: he stands, holding what he holds
    if (this.box && !this.inHold) {
      const g = this.carryGrips();
      this.fig.hold(0, g[0], 1, 0.4);
      this.fig.hold(1, g[1], 1, 0.4);
    }
  }

  private hoodWork(h: number): boolean {
    // the hood goes up (or down) by hand, when his hands are free
    const f = this.fig;
    const want = this.life.mood().hood && f.hasHood ? 1 : 0;
    if (this.hoodAct < 0 && f.hood.target !== want && !this.box && f.still) this.hoodAct = 0;
    if (this.hoodAct < 0) return false;
    this.hoodAct += h;
    const t = this.hoodAct;
    // up the front of the body to the hood's edge at the back of the head, over it, and down the same way
    const at = (i: 0 | 1): W3 => {
      const sg = i === 0 ? 1 : -1;
      if (t < 0.3 || t > 1.05) return f.torsoPoint(12, sg * 6, 30);
      return f.headPoint(1, sg * 8, t < 0.8 ? 22 : 16);
    };
    f.hold(1, at(1), t < 1.3 ? 1 : 0, 0.35);
    f.hold(0, at(0), t < 1.3 ? 1 : 0, 0.35);
    if (t > 0.42 && f.hood.target !== want) f.hood.go(want, 0.45);
    if (t > 1.8) this.hoodAct = -1;
    return true;
  }

  step(h: number): void {
    const f = this.fig;
    const m = this.life.mood();
    f.hunchT = clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.8;
    // empty-handed and walking: the hands swing free
    if (!this.box && this.hoodAct < 0 && this.phase !== 'reach' && this.phase !== 'set') {
      f.hold(0, null, 0, 0.5);
      f.hold(1, null, 0, 0.5);
    }
    if (this.phase !== 'reach' && this.phase !== 'lift' && this.phase !== 'set') {
      f.crouchT = 0;
      f.leanT = 0;
    }
    switch (this.phase) {
      case 'toSteps': {
        if (m.shelter) {
          this.toShelter();
          break;
        }
        if (this.hoodWork(h)) break;
        if (this.walk(Math.PI / 2 + 0.25, 1)) {
          this.setRoute(TREADS.slice());
          this.go('down');
        }
        break;
      }
      case 'down': {
        if (m.shelter) {
          this.setRoute([...TREADS.slice(0, this.treadIndex() + 1).reverse(), STAIR_HEAD]);
          this.go('up');
          break;
        }
        if (this.walk(Math.PI, 1.2)) this.go('reach');
        break;
      }
      case 'reach': {
        // a stoop over the punt's gunwale, both hands down the hatch to a box in the hold
        f.crouchT = 1;
        f.leanT = 0.8;
        const hb = this.holdBox();
        const g = grips(hb);
        f.hold(0, g[0], 1, 0.7);
        f.hold(1, g[1], 1, 0.7);
        if (this.t > 1.2 && f.wHold[0].v > 0.98 && f.wHold[1].v > 0.98) {
          this.box = hb;
          this.inHold = true;
          this.go('lift');
        }
        break;
      }
      case 'lift': {
        const u = ease(this.t / 1.3);
        f.crouchT = 1 - u;
        f.leanT = 0.8 * (1 - u);
        const from = grips(this.holdBox());
        const to = this.carryGrips();
        f.hold(0, lerpW(from[0], to[0], u), 1, 0.2);
        f.hold(1, lerpW(from[1], to[1], u), 1, 0.2);
        if (this.t > 0.8) this.inHold = false;
        if (this.t > 1.5) {
          this.setRoute([...TREADS.slice().reverse(), STAIR_HEAD, ...HAUL_OUT]);
          this.go('up');
        }
        break;
      }
      case 'up':
      case 'toStack': {
        if (this.box) {
          const g = this.carryGrips();
          f.hold(0, g[0], 1, 0.3);
          f.hold(1, g[1], 1, 0.3);
        }
        if (!this.box) {
          // (empty-handed, back up the steps for shelter)
          if (this.walk(0, 1)) this.toShelter();
          break;
        }
        // the stacker is at the stack (taking a box from it): wait with this one a little way off
        if (this.life.busyAtStack && this.route.length <= 2) {
          this.setRoute([DROP_WAIT]);
          this.go('wait');
          break;
        }
        if (this.walk(yawTo(DROP, STACK), 0.8)) this.go('set');
        break;
      }
      case 'wait': {
        const g = this.carryGrips();
        f.hold(0, g[0], 1, 0.3);
        f.hold(1, g[1], 1, 0.3);
        const there = this.walk(yawTo(DROP_WAIT, STACK), 1);
        if (there && !this.life.busyAtStack && this.t > 1) {
          this.setRoute([DROP]);
          this.go('toStack');
        }
        break;
      }
      case 'set': {
        // set it square on the top of the stack, stooping as low as the stack is
        const st = this.life.stack;
        const mm = pxm(STACK.y);
        const top: Box = { x: STACK.x, y: STACK.y, h: st.length * BOX.H * mm, yaw: STACK_YAW, v: this.box?.v ?? 0 };
        const u = ease(this.t / 1.2);
        const low = 1 - Math.min(1, st.length / 3);
        f.crouchT = 0.6 * low * Math.sin(Math.PI * Math.min(1, this.t / 1.8));
        f.leanT = 0.3 * Math.sin(Math.PI * Math.min(1, this.t / 1.8));
        const from = this.carryGrips();
        const to = grips(top);
        if (this.box) {
          f.hold(0, lerpW(from[0], to[0], u), 1, 0.2);
          f.hold(1, lerpW(from[1], to[1], u), 1, 0.2);
        }
        if (this.t > 1.25 && this.box) {
          // it rests where his hands put it (a little off square: the stacker squares it)
          const b = this.box;
          st.push({ x: b.x, y: STACK.y, h: top.h, yaw: b.yaw, v: b.v });
          this.box = null;
          f.hold(0, null, 0, 0.6);
          f.hold(1, null, 0, 0.6);
        }
        if (this.t > 1.9) {
          if (m.shelter) this.toShelter();
          else {
            this.setRoute(HAUL_BACK);
            this.go('toSteps');
          }
        }
        break;
      }
      case 'toShelter': {
        if (!m.shelter) {
          this.setRoute([...HAUL_BACK.slice(1)]);
          this.go('toSteps');
          break;
        }
        if (this.hoodWork(h)) break;
        if (this.walk(Math.PI / 2, 0.6)) this.go('sheltered');
        break;
      }
      case 'sheltered': {
        if (this.hoodWork(h)) break;
        if (!m.shelter && this.t > 3) {
          const d = this.life.doors.hauler;
          this.setRoute([{ x: d.x - 6, y: 648 }, { x: DROP.x - 2, y: DROP.y - 8 }, ...HAUL_BACK]);
          this.go('toSteps');
        }
        break;
      }
    }
  }

  private toShelter(): void {
    const d = this.life.doors.hauler;
    const p = this.fig.pos();
    const r: P[] = [];
    if (p.x < 1300) r.push({ x: 1300, y: Math.max(657, Math.min(664, p.y)) });
    r.push({ x: DROP.x - 2, y: DROP.y - 8 }, { x: d.x - 6, y: 648 }, d);
    this.setRoute(r);
    this.go('toShelter');
  }

  private treadIndex(): number {
    const p = this.fig.pos();
    let best = 0;
    for (let i = 0; i < TREADS.length; i++) if (Math.abs(TREADS[i]!.y - p.y) < Math.abs(TREADS[best]!.y - p.y)) best = i;
    return best;
  }

  /** a box at the bottom of the punt's hold (its top just under the near gunwale) */
  private holdBox(): Box {
    const m = pxm(PUNT_AT.y);
    // (its foot a quarter of a metre above the water, in the hold under the deck at the bow)
    const y = TREADS[8]!.y + 1.5;
    return { x: PUNT_AT.x + HATCH_X * m, y, h: y - (PUNT_AT.y - 0.25 * m), yaw: Math.PI / 2 + 0.2, v: this.box?.v ?? this.life.nextBoxVariant() };
  }

  attach(): void {
    const f = this.fig;
    const held: Held[] = [];
    if (this.box) {
      const b = this.box;
      if (!this.inHold || this.phase === 'lift') {
        const a = f.hand(0);
        const c = f.hand(1);
        const m = pxm(b.y);
        b.x = (a.x + c.x) / 2;
        b.y = (a.y + c.y) / 2;
        b.h = (a.h + c.h) / 2 - BOX.H * 0.75 * m;
        b.yaw = Math.atan2((c.y - a.y) / KAPPA, c.x - a.x);
      }
      const boxes = this.life.boxes;
      if (boxes) {
        const bb = { ...b };
        held.push({ at: { x: bb.x, y: bb.y, h: bb.h + 0.15 * pxm(bb.y) }, bias: -0.8, draw: (ctx) => put(ctx, boxView(boxes, bb.v, bb.yaw), bb.x, bb.y - bb.h, pxm(bb.y)) });
      }
    }
    f.held = held;
  }
}

/* ---------------- the stacker */

class Stacker extends Worker implements WorkerBase {
  box: Box | null = null;
  private hoodAct = -1;
  private squared = 0;
  private awayFor = 0;
  private liftFrom: [W3, W3] | null = null;
  constructor(fig: Figure, private readonly life: HarborLife) {
    super(fig);
  }

  get atStack(): boolean {
    return this.phase === 'pick' || this.phase === 'square' || (this.phase === 'toPick' && dist(this.fig.pos(), PICK) < 30);
  }

  place(): void {
    const f = this.fig;
    const m = this.life.mood();
    this.box = null;
    this.hoodAct = -1;
    this.squared = this.life.stack.length;
    if (m.shelter) {
      const d = this.life.doors.stacker;
      f.placeAt(d.x, d.y, Math.PI / 2 - 0.15, { hunch: 0.9, hood: f.hasHood && m.hood ? 1 : 0 });
      this.go('sheltered');
      return;
    }
    f.placeAt(STACKER_HOME.x, STACKER_HOME.y, Math.PI - 0.15, { hood: f.hasHood && m.hood ? 1 : 0, hunch: clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.8 });
    this.go('idle');
  }

  private carryGrips(): [W3, W3] {
    const f = this.fig;
    const half = (BOX.L / 2) * 0.92 * 70;
    return [f.torsoPoint(16, half * 0.62, 6), f.torsoPoint(16, -half * 0.62, 6)];
  }

  hold(_h = 0): void {
    void _h;
    if (this.box) {
      const g = this.carryGrips();
      this.fig.hold(0, g[0], 1, 0.4);
      this.fig.hold(1, g[1], 1, 0.4);
    }
    if (this.phase === 'pull' || this.phase === 'push') this.dragCart(this.phase === 'push');
    if (this.phase === 'pull' || this.phase === 'push' || this.phase === 'lift' || this.phase === 'lower') {
      const hd = this.life.cartHandles();
      this.fig.hold(0, hd[0], 1, 0.3);
      this.fig.hold(1, hd[1], 1, 0.3);
    }
  }

  private hoodWork(h: number): boolean {
    const f = this.fig;
    const want = this.life.mood().hood && f.hasHood ? 1 : 0;
    if (this.hoodAct < 0 && f.hood.target !== want && !this.box && f.still && f.wHold[0].v < 0.05) this.hoodAct = 0;
    if (this.hoodAct < 0) return false;
    this.hoodAct += h;
    const t = this.hoodAct;
    // up the front of the body to the hood's edge at the back of the head, over it, and down the same way
    const at = (i: 0 | 1): W3 => {
      const sg = i === 0 ? 1 : -1;
      if (t < 0.3 || t > 1.05) return f.torsoPoint(12, sg * 6, 30);
      return f.headPoint(1, sg * 8, t < 0.8 ? 22 : 16);
    };
    f.hold(1, at(1), t < 1.3 ? 1 : 0, 0.35);
    f.hold(0, at(0), t < 1.3 ? 1 : 0, 0.35);
    if (t > 0.42 && f.hood.target !== want) f.hood.go(want, 0.45);
    if (t > 1.8) this.hoodAct = -1;
    return true;
  }

  private cartAt(): number {
    return this.life.cart.x;
  }

  /** where he stands at the shafts: pulling (facing right, between the shafts' ends) or pushing (behind them) */
  private handleStand(push: boolean): P {
    const hd = this.life.cartHandles();
    const m = pxm(CART_Y);
    return { x: (hd[0].x + hd[1].x) / 2 + (push ? 0.55 : 0.12) * m, y: CART_Y + 0.3 };
  }

  step(h: number): void {
    const f = this.fig;
    const m = this.life.mood();
    const L = this.life;
    f.hunchT = clamp((m.storm - 0.08) / 0.4, 0, 1) * 0.8;
    const handsBusy = ['square', 'pick', 'load', 'lift', 'liftPush', 'pull', 'push', 'lower', 'away'].includes(this.phase);
    if (!this.box && this.hoodAct < 0 && !handsBusy) {
      f.hold(0, null, 0, 0.5);
      f.hold(1, null, 0, 0.5);
    }
    if (!handsBusy) {
      f.crouchT = 0;
      f.leanT = 0;
    }
    switch (this.phase) {
      case 'idle': {
        f.lookT = null;
        if (this.hoodWork(h)) break;
        if (m.shelter) {
          this.toShelter();
          break;
        }
        if (!f.goTo(STACKER_HOME, Math.PI - 0.15, 1)) break;
        const home = Math.abs(this.cartAt() - CART_HOME.x) < 1;
        if (!home) {
          // the cart was left out (a storm came while it was on its way): take it on again
          this.setRoute([{ x: PICK.x + 2, y: CART_Y - 9 }, this.handleStand(L.cartLoad.length === 0)]);
          this.go(L.cartLoad.length === 0 ? 'toPush' : 'toPull');
        } else if (L.stack.length > this.squared && !L.haulerNearDrop && this.t > 0.6) {
          this.setRoute([PICK]);
          this.go('toPick');
        } else if (L.cartLoad.length >= CART_MAX && this.t > 1) {
          this.setRoute([...STACKER_TO_CART.slice(0, 2), this.handleStand(false)]);
          this.go('toPull');
        } else if (L.stack.length >= 2 && L.cartLoad.length < CART_MAX && !L.haulerNearDrop && this.t > 2.5) {
          this.setRoute([PICK]);
          this.go('toPick');
        } else if (this.t < 0.1) this.squared = Math.min(this.squared, L.stack.length);
        break;
      }
      case 'toPick': {
        if (m.shelter) {
          this.toShelter();
          break;
        }
        if (this.walk(Math.PI, 0.6)) this.go(L.stack.length > this.squared ? 'square' : 'pick');
        break;
      }
      case 'square': {
        // both hands on the newest box, and it is pushed square on the one below
        const b = L.stack[L.stack.length - 1];
        if (!b) {
          this.go('idle');
          break;
        }
        const g = grips({ ...b, x: STACK.x, yaw: STACK_YAW });
        const low = 1 - Math.min(1, (L.stack.length - 1) / 3);
        f.crouchT = 0.55 * low * Math.sin(Math.PI * Math.min(1, this.t / 2));
        f.leanT = 0.3 * Math.sin(Math.PI * Math.min(1, this.t / 2));
        f.hold(0, g[0], this.t < 1.6 ? 1 : 0, 0.45);
        f.hold(1, g[1], this.t < 1.6 ? 1 : 0, 0.45);
        if (this.t > 0.6 && this.t < 1.3) {
          const k = 1 - Math.exp(-h / 0.18);
          b.x += (STACK.x - b.x) * k;
          b.yaw += (STACK_YAW - b.yaw) * k;
        }
        if (this.t > 1.3) {
          b.x = STACK.x;
          b.yaw = STACK_YAW;
        }
        if (this.t > 2.1) {
          this.squared = L.stack.length;
          this.go('idle');
        }
        break;
      }
      case 'pick': {
        const b = L.stack[L.stack.length - 1];
        if ((!b && !this.box) || (!this.box && L.cartLoad.length >= CART_MAX)) {
          this.go('idle');
          break;
        }
        // stoop, a hand to each end of the top box; once both are on it (never before), up with it
        const low = 1 - Math.min(1, (L.stack.length - (this.box ? 0 : 1)) / 3);
        if (!this.box) {
          const g = grips(b!);
          f.crouchT = 0.6 * low;
          f.leanT = 0.35;
          f.hold(0, g[0], 1, 0.6);
          f.hold(1, g[1], 1, 0.6);
          if (this.t > 1.1 && ((f.wHold[0].v > 0.98 && f.wHold[1].v > 0.98 && f.reachErr < 0.5) || this.t > 2.6)) {
            this.box = L.stack.pop()!;
            this.squared = Math.min(this.squared, L.stack.length);
            this.liftFrom = grips(this.box);
            this.t = 0;
          }
          break;
        }
        const u = ease(this.t / 1.1);
        f.crouchT = 0.6 * low * (1 - u);
        f.leanT = 0.35 * (1 - u);
        const to = this.carryGrips();
        const from = this.liftFrom ?? to;
        f.hold(0, lerpW(from[0], to[0], u), 1, 0.2);
        f.hold(1, lerpW(from[1], to[1], u), 1, 0.2);
        if (this.t > 1.3) {
          this.setRoute(STACKER_TO_CART);
          this.go('toCart');
        }
        break;
      }
      case 'toCart': {
        const g = this.carryGrips();
        f.hold(0, g[0], 1, 0.3);
        f.hold(1, g[1], 1, 0.3);
        if (this.walk(Math.PI / 2, 0.6)) this.go('load');
        break;
      }
      case 'load': {
        // set it in the bed, from behind the cart
        const i = L.cartLoad.length;
        const slot = L.cartSlot(i);
        const u = ease(this.t / 1.3);
        const from = this.carryGrips();
        const to = grips({ ...slot, yaw: 0 });
        f.leanT = 0.25 * Math.sin(Math.PI * Math.min(1, this.t / 1.9));
        if (this.box) {
          f.hold(0, lerpW(from[0], to[0], u), 1, 0.2);
          f.hold(1, lerpW(from[1], to[1], u), 1, 0.2);
        }
        if (this.t > 1.35 && this.box) {
          L.cartLoad.push(this.box.v);
          this.box = null;
          f.hold(0, null, 0, 0.6);
          f.hold(1, null, 0, 0.6);
        }
        if (this.t > 2) {
          if (m.shelter) this.toShelter();
          else if (L.cartLoad.length >= CART_MAX) {
            this.setRoute([{ x: LOAD.x + 30, y: LOAD.y }, this.handleStand(false)]);
            this.go('toPull');
          } else {
            this.setRoute(STACKER_FROM_CART);
            this.go('back');
          }
        }
        break;
      }
      case 'back': {
        if (m.shelter) {
          this.toShelter();
          break;
        }
        if (this.walk(Math.PI, 0.8)) this.go(L.stack.length >= 1 && L.cartLoad.length < CART_MAX && !L.haulerNearDrop ? 'pick' : 'idle');
        break;
      }
      case 'toPull':
      case 'toPush': {
        const push = this.phase === 'toPush';
        this.route[this.route.length - 1] = this.handleStand(push);
        if (this.walk(push ? Math.PI : 0, 0.5)) this.go(push ? 'liftPush' : 'lift');
        break;
      }
      case 'lift':
      case 'liftPush': {
        // stoop, a hand to each shaft, and up: the cart tips back onto its wheels
        const hd = L.cartHandles();
        f.crouchT = this.t < 1.0 ? 0.7 : 0.7 * (1 - ease((this.t - 1.0) / 0.9));
        f.hold(0, hd[0], 1, 0.6);
        f.hold(1, hd[1], 1, 0.6);
        if (this.t > 1.0) L.cart.lift = ease((this.t - 1.0) / 0.9);
        if (this.t > 2.0) {
          L.cart.lift = 1;
          this.go(this.phase === 'lift' ? 'pull' : 'push');
        }
        break;
      }
      case 'pull': {
        // off along the harbor front to the market (out of view), the cart rolling behind him
        const hd = L.cartHandles();
        f.hold(0, hd[0], 1, 0.3);
        f.hold(1, hd[1], 1, 0.3);
        const tx = L.exitX;
        f.goTo({ x: tx, y: CART_Y + 0.3 }, 0, 2);
        this.dragCart(false);
        if (f.pos().x > L.exitX - 3) {
          this.awayFor = 9;
          this.go('away');
        }
        break;
      }
      case 'away': {
        // out of view: the boxes are left at the market; he comes back with the cart empty
        if (this.t > this.awayFor) {
          L.cartLoad = [];
          const m2 = pxm(CART_Y);
          L.cart.x = L.exitX + 30;
          const hd = L.cartHandles();
          const st = { x: (hd[0].x + hd[1].x) / 2 + 0.55 * m2, y: CART_Y + 0.3 };
          f.placeAt(st.x, st.y, Math.PI, { hands: [hd[0], hd[1]], hood: f.hood.v, hunch: f.hunchT });
          L.cart.lift = 1;
          this.go('push');
        }
        break;
      }
      case 'push': {
        const hd = L.cartHandles();
        f.hold(0, hd[0], 1, 0.3);
        f.hold(1, hd[1], 1, 0.3);
        const m2 = pxm(CART_Y);
        const stand = { x: CART_HOME.x + (CART.shaftEnd + 0.55) * m2, y: CART_Y + 0.3 };
        const there = f.goTo(stand, Math.PI, 1.2);
        this.dragCart(true);
        if (there || (m.shelter && !f.walking)) this.go('lower');
        break;
      }
      case 'lower': {
        const hd = L.cartHandles();
        f.crouchT = 0.7 * ease(this.t / 0.9);
        f.hold(0, hd[0], 1, 0.3);
        f.hold(1, hd[1], 1, 0.3);
        L.cart.lift = 1 - ease(this.t / 1.0);
        if (this.t > 1.1) {
          L.cart.lift = 0;
          f.hold(0, null, 0, 0.5);
          f.hold(1, null, 0, 0.5);
          f.crouchT = 0;
          if (this.t > 1.5) {
            if (m.shelter) this.toShelter();
            else {
              this.setRoute([{ x: f.pos().x, y: CART_Y - 8 }, { x: PICK.x + 2, y: CART_Y - 9 }, STACKER_HOME]);
              this.go('home');
            }
          }
        }
        break;
      }
      case 'home': {
        if (m.shelter) {
          this.toShelter();
          break;
        }
        if (this.walk(Math.PI - 0.15, 1)) this.go('idle');
        break;
      }
      case 'toShelter': {
        if (this.box) {
          const g = this.carryGrips();
          f.hold(0, g[0], 1, 0.3);
          f.hold(1, g[1], 1, 0.3);
        }
        if (!m.shelter) {
          this.setRoute([{ x: PICK.x + 2, y: CART_Y - 9 }, STACKER_HOME]);
          this.go('home');
          break;
        }
        if (this.hoodWork(h)) break;
        if (this.walk(Math.PI / 2 - 0.15, 0.6)) this.go('sheltered');
        break;
      }
      case 'sheltered': {
        if (this.hoodWork(h)) break;
        if (!m.shelter && this.t > 4) {
          this.setRoute([{ x: this.life.doors.stacker.x + 4, y: 648 }, STACKER_HOME]);
          this.go('home');
        }
        break;
      }
    }
  }

  /** the cart follows his hands (it is moved only by him) */
  private dragCart(push: boolean): void {
    const L = this.life;
    const f = this.fig;
    const m = pxm(CART_Y);
    const p = f.pos();
    const off = (CART.shaftEnd + (push ? 0.55 : 0.12)) * m;
    // the cart's axle keeps its distance behind (or ahead of) his hips along the lane
    L.cart.x = p.x - off;
    L.cart.moving = f.walking;
  }

  private toShelter(): void {
    const d = this.life.doors.stacker;
    const p = this.fig.pos();
    const r: P[] = [];
    if (p.x < PICK.x - 10) r.push({ x: PICK.x + 2, y: CART_Y - 9 });
    r.push({ x: d.x + 4, y: 648 }, d);
    this.setRoute(r);
    this.go('toShelter');
  }

  attach(): void {
    const f = this.fig;
    const held: Held[] = [];
    if (this.box) {
      const b = this.box;
      const a = f.hand(0);
      const c = f.hand(1);
      const m = pxm(b.y);
      b.x = (a.x + c.x) / 2;
      b.y = (a.y + c.y) / 2;
      b.h = (a.h + c.h) / 2 - BOX.H * 0.75 * m;
      b.yaw = Math.atan2((c.y - a.y) / KAPPA, c.x - a.x);
      const boxes = this.life.boxes;
      if (boxes) {
        const bb = { ...b };
        held.push({ at: { x: bb.x, y: bb.y, h: bb.h + 0.15 * pxm(bb.y) }, bias: -0.8, draw: (ctx) => put(ctx, boxView(boxes, bb.v, bb.yaw), bb.x, bb.y - bb.h, pxm(bb.y)) });
      }
    }
    f.held = held;
  }
}

/* ---------------- the skipper */

class Skipper extends Worker implements WorkerBase {
  private railAt = 0;
  private gaze = 0;
  private gazeAt = 6;
  constructor(fig: Figure, private readonly life: HarborLife) {
    super(fig);
  }

  private pocket(i: 0 | 1): W3 {
    return this.fig.torsoPoint(5, i === 0 ? 8.5 : -8.5, 3);
  }

  private hat(): W3 {
    return this.fig.headPoint(3, -6, 22);
  }

  place(): void {
    const f = this.fig;
    const m = this.life.mood();
    const s = this.life.skipperSpot();
    f.placeAt(s.x, s.y, s.yaw, { look: { pitch: -0.05, yaw: 0 } });
    const storm = m.storm > 0.3;
    const hands: [W3 | null, W3 | null] = [m.gust ? this.life.parapet(-3) : this.pocket(0), storm ? this.hat() : this.pocket(1)];
    f.placeAt(s.x, s.y, s.yaw, { hands, lean: storm ? 0.14 : 0, hunch: storm ? 0.4 : 0, crouch: m.gust ? 0.12 : 0, look: { pitch: -0.05, yaw: 0 } });
    f.flap = 0;
    this.railAt = 0;
    this.go('watch');
  }

  hold(_h = 0): void {
    void _h;
    // paused: as he was
  }

  step(h: number): void {
    const f = this.fig;
    const m = this.life.mood();
    const storm = m.storm > 0.3;
    f.flap = clamp((m.storm - 0.15) / 0.5, 0, 1);
    // watching the fleet: a long look toward the harbor mouth, then across the bay, a while each
    this.gazeAt -= h;
    if (this.gazeAt <= 0) {
      this.gaze = this.gaze === 0 ? 1 : 0;
      this.gazeAt = 9 + 7 * ((this.t * 0.37) % 1);
    }
    f.lookT = { pitch: -0.05, yaw: this.gaze ? 0.55 : -0.15 };
    f.leanT = storm ? 0.14 * clamp(m.storm / 0.5, 0, 1) - (m.gust ? 0.08 : 0) : 0;
    f.hunchT = storm ? 0.4 : 0;
    f.crouchT = m.gust ? 0.12 : 0;
    // a hand to his sou'wester in the wind
    f.hold(1, storm ? this.hat() : this.pocket(1), 1, 0.55);
    // calm: now and then a hand out of his pocket to rest on the parapet a while; a gust: he grabs it
    this.railAt += h;
    const resting = !storm && this.railAt % 30 > 18;
    f.hold(0, m.gust || resting ? this.life.parapet(-3) : this.pocket(0), 1, m.gust ? 0.3 : 0.8);
  }

  attach(): void {
    this.fig.held = [];
  }
}

