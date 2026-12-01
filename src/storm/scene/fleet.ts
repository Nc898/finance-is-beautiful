/**
 * The boats on the course (docs/STORM_VOYAGE_SPEC.md): your convoy in the near lane (frame.yours, geom.ts LANES) and the
 * market as ONE ship in the far lane (frame.market, ship.ts: its boats are not drawn); your boats at boatScale(n); a squall
 * over a convoy that is falling hard; the lightning on your boats.
 *
 * The course's x IS the money: every frame each boat sits at courseX(convoy.d) plus its place in the formation
 * (formation.ts: rows in depth, every boat within FORMATION_HALF_D of the position, the flagship exactly at it, flying
 * the convoy's flag). A boat keeps its row, so it never moves sideways: it only makes more or less way than the convoy
 * to change its place in the row, as a tow pulls it astern of its tower or a boat joins its row. Gaining (dRate > 0)
 * the boats are under sail; driven back (dRate < 0) they are hove to in a headwind (boatDraw.ts), blended over 0.4 s.
 * Damage is each boat's own fall from its best (damage.ts), eased, so the same month paints the same boats. A tow
 * (CourseBoat.towedBy) pulls the towed boat astern of its tower and a line is thrown across (0.6 s) and hauled back
 * when it ends. A joining boat sails in from beyond the picture's left edge along its own row, already under way; a
 * leaving one picks its way out by where the clear water is: ahead along its row if nothing is ahead of it there, else
 * (comes round by its turning views) astern with its bow leading, else, lying between two boats, out along the clear
 * water beside its row; it picks up way from rest to about LEAVE_SPEED and is removed once off the picture. A scrub or
 * reduced motion places everything settled.
 *
 * API (what index.ts calls, in this order each frame):
 *   prepare(q, tick, alive, first)        while building: the boats' sprites, the turning views, the damage parts,
 *                                         the flags and the squall's sprites (`first`: industries to
 *                                         paint first, e.g. frame.yours's)
 *   attach()                              after prepare
 *   update(dt, frame, view, settled, env, tSec)
 *                                         frame: the StormFrame; view: the world rect in view; settled: frame.scrubbed
 *                                         || reducedMotion || the first frame
 *   strike(industry, st) / clearStrikes() as today (frame.strikes are your boats; index.ts times the volley)
 *   drawMarket(ctx, env, tSec, view)      the market's lane: its squall's rain and the ship
 *     (the floats between the lanes here, if they go between the lanes)
 *   drawYours(ctx, env, tSec, view)       your lane: its squall, your boats and towlines
 *   (or draw(ctx, env, tSec, view), both in that order)
 *   flashes                               the bolts' flashes, for drawFlashes after the grade (as today)
 *   position(industry)                    your boat in the world (x, y at its waterline, top = masthead y, s, still),
 *                                         null while it is not on the water: boatAnchor converts it to the screen
 *   flagship(lane)                        the same for a convoy's flagship: convoyAnchor
 * The world transform is set by the caller before each draw.
 */
import type { Convoy, StormFrame } from '../types';
import { DAMAGE, SQUALL_FALL } from '../types';
import { clamp, hashSeed } from '../../scene/prng';
import { artKey, keepValue, paintedOnce, restoreValue } from './artCache';
import { LANES, LIGHTHOUSE, QUAY_FRONT, boatScale, courseX, homeX, homeY } from './geom';
import { boltTop, cellBase, type Strike } from './lightning';
import { paintBoat, paintCargo, paintWater, specFor, type BoatArt, type Part } from './boatArt';
import { VIEW_ANGLES, paintBase, type BaseView, type Deck } from './boatViews';
import { paintDamage } from './damage';
import { BoatPainter, DEPTH, sm, wrapPi, type BoatPose, type Drawn } from './boatDraw';
import { NAME_PX, STATION_COUNT, hullLen, stationY, solve, spaceOf, stationRT, type LaneId, type Solved, type Tow } from './formation';
import { Squalls, paintFlag } from './squall';
import { MarketShip, SHIP_S, SHIP_Y, WAVE_S } from './ship';
import { HitWaves, LaneSea, seaHeight } from './waves';
import { paintWaveArt, type WaveArt } from './waveArt';
import type { Env } from './env';

/**
 * How laden a boat is, 0 … 1: ONE shared, monotonic, compressed scale. The multiples run from under 1 to about 480, so the
 * picture uses their logarithm (a boat at 10 times its stake carries about half a full load, at 100 times about four fifths).
 * The page discloses this as illustrative; the labels carry the exact figures.
 */
export function loadLevel(multiple: number): number {
  const m = Math.max(multiple, 0.5);
  return clamp(0.06 + 0.94 * (Math.log(m / 0.5) / Math.log(480 / 0.5)), 0, 1);
}

export interface View {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** the convoys' flags: your portfolio's (a warm vermilion) and the market's (a deep slate blue) */
export const FLAG_COLORS = { yours: '#C4472F', market: '#2C4F6E' } as const;
/** how fast a boat makes way relative to its convoy to change its place, join or leave (world px a second) */
const STATION_SPEED = 34;
const JOIN_SPEED = 430;
/** a leaving boat's cruising way, how fast it picks it up from rest (px/s, px/s/s) and how fast it comes round to sail
 *  off astern (radians a second); the depth it bears off at to reach the clear water beside its row (px/s) */
const LEAVE_SPEED = 250;
const LEAVE_ACC = 330;
const LEAVE_TURN = 2.6;
const BEAR_OFF = 22;
/** the depth (world px) within which two hulls are in one another's water */
const HULL_D = 11;
/**
 * Home port, seen from the lane (world px; geom.ts HOME): the quay's head, the low breakwater running from it to the
 * light (its coping at the top of WALL), and the harbor mouth between the light and the rocks beyond it, at d = 0. A boat
 * sent home sails to the mouth (HOME_WAY), in through it and west inside the breakwater, where the wall covers its
 * hull, until the quay's tall face hides it. Home is "in the picture" when the view reaches the quay's head.
 */
const QUAY_X = homeX(QUAY_FRONT.headX);
const WALL = { x0: QUAY_X, x1: homeX(LIGHTHOUSE.x) - 18, y0: homeY(QUAY_FRONT.copeY), y1: homeY(QUAY_FRONT.waterY) + 4 };
const QUAY = { x0: QUAY_X - 700, x1: QUAY_X, y0: homeY(QUAY_FRONT.topY) - 10, y1: WALL.y1 };
const MOUTH_X = homeX(LIGHTHOUSE.x) + 32;
/** the market ship's hull, seen from above (world px from its position, and its waterline band in y): no boat's hull
 *  enters it. A boat may cross the band's depth only clear of the hull's length (plus its own half length). */
const SHIP_HALF = 150;
const SHIP_BAND = { lo: SHIP_Y - 42, hi: SHIP_Y + 24 };
/** a boat sent home is in the harbor once it has come through the mouth and is running west behind the breakwater:
 *  only then may its wall clip it, its name go, and it be removed (by x alone, a boat still out in the lane west of the
 *  quay's head, sailing round the market ship's stern, vanished in open water) */
const inHarbor = (a: { home: boolean; run: boolean; wp: number; y: number }): boolean => a.home && a.run && a.wp >= 2 && a.y < WALL.y1 + 2;
const HOME_WAY = [
  { x: MOUTH_X, y: WALL.y1 + 6 },
  { x: MOUTH_X, y: WALL.y0 + 6 },
  { x: QUAY_X - 90, y: WALL.y0 + 6 },
] as const;
/** the posture's blend (seconds from under sail to hove to), a tow line's passing, the squall's coming and going */
const POSTURE_S = 0.4;
const LINE_S = 0.6;
const SQUALL_S = 0.6;
/** seconds a tow must have been asked for before it is taken up (at 5x many come and go within a month) */
const TOW_HOLD = 0.9;
/** dRate (doublings a month) beyond which a convoy counts as gaining or being driven back (between, it keeps its way) */
const RATE_EPS = 0.0015;
/** seconds to lower or raise the mast, and the jury rig */
const MAST_S = 1.3;
const JURY_S = 1.1;

interface Agent {
  industry: number;
  seed: number;
  art: BoatArt | null;
  station: number;
  /** 'in' sailing in to its station, 'at' in its place, 'out' leaving ('astern' or 'ahead') */
  mode: 'in' | 'at' | 'out';
  leave: 'astern' | 'ahead';
  /** leaving for the harbor mouth (home in the picture) or off the left edge; sailing its run in the world's frame (wx,
   *  its way spd, the waypoint it steers for); its size at depth */
  home: boolean;
  run: boolean;
  /** asked back while sailing home: it retraces the way (out of the harbor, round the ship's stern, down to the lane)
   *  in the world's frame, and joins only once it is clear below the ship */
  ret: boolean;
  wx: number;
  wp: number;
  spd: number;
  size: number;
  /** the clear water it sails in or out along (world y) */
  outY: number;
  /** its place relative to the convoy's position (world px), how fast that is changing, and its depth */
  off: number;
  vOff: number;
  y: number;
  /** heading (0 bow to the right) and the world x it was at last frame (for its speed through the water) */
  hd: number;
  x: number;
  speed: number;
  load: number;
  dd: number;
  back: number;
  /** the mast lowered and the jury rig raised (0 … 1), moved in time toward what the fall from its best calls for */
  mast: number;
  jury: number;
  flagA: number;
  phase: number;
  listSide: number;
  strike: Strike | null;
  /** its storm cell, 0 … 1: gathering while a strike is coming (this month's or next month's), thinning after the bolt */
  cell: number;
  /** the waves that strike it (waves.ts), and the month and fall of the last one sent */
  hit: HitWaves;
  wDrawn: number;
  drawn: Drawn;
  vis: boolean;
}

interface TowLine {
  tower: number;
  towed: number;
  /** 0 aboard the tower … 1 made fast at the towed boat's bow */
  w: number;
  want: boolean;
  seed: number;
}

interface LaneState {
  id: LaneId;
  /** the boats' scale now (boatScale of the convoy's size, eased when the size changes) */
  scale: number;
  /** when each tow (tower>towed) was first asked for (the fleet's clock): a tow is taken up only once it has held */
  towSeen: Map<string, number>;
  agents: Map<number, Agent>;
  lines: Map<string, TowLine>;
  /** the convoy's position now (world x) and last frame's */
  X: number;
  hasX: boolean;
  flag: number;
  squall: number;
  /** the stretch the convoy's boats cover (world x), for its squall */
  x0: number;
  x1: number;
  key: string;
  solved: Solved | null;
  /** the lane's own sea (waves.ts) */
  sea: LaneSea;
}

const newLane = (id: LaneId): LaneState => ({
  id, scale: boatScale(id === 'market' ? 49 : 1), towSeen: new Map(), agents: new Map(), lines: new Map(), X: 0, hasX: false, flag: -1, squall: 0, x0: 0, x1: 0, key: '', solved: null,
  sea: new LaneSea(LANES[id].y0, LANES[id].y1, id === 'market' ? 3 : 4, id === 'market' ? 4141 : 4242),
});

export class Fleet {
  private arts = new Map<number, BoatArt>();
  private painter = new BoatPainter();
  private lanes = { yours: newLane('yours'), market: newLane('market') };
  /** the fleet's own clock (seconds of frames drawn while not settled) */
  private clock = 0;
  private squalls = new Squalls();
  /** the market: one ship in its lane (ship.ts), not 49 boats */
  private ship = new MarketShip();
  private flags: Record<LaneId, Part | null> = { yours: null, market: null };
  private q = 1;
  /** the painted waves, and this frame's: whole month, playing, the waves' pace */
  private waves: WaveArt | null = null;
  private month = 0;
  private drawId = 0;
  private pace = 1;
  private ride: [number, number] = [0, 0];
  /** dev: milliseconds of the last update, and of each lane's last draw (squalls included) */
  ms = { update: 0, market: 0, yours: 0 };
  /** the zoom the convoys' distance apart asks for (css px per world px; camera.ts zSep), set by the scene each frame
   *  before update: the formation keeps its places a name's width apart on the screen at it */
  pxPerWorld = 1;
  /** the boats a strike is coming to (this month's or next month's), while playing; and the wall clock (s) */
  private strikeSoon = new Set<number>();
  private tSec = 0;

  /** how far each convoy reaches either side of its position (world px): your end boats' places, half a hull and half
   *  a name beyond; the ship's bowsprit or stern. For the camera, which frames what is there. */
  reach(): { yours: number; market: number } {
    const L = this.lanes.yours;
    let yours = -1;
    if (L.solved) {
      for (const a of L.agents.values()) {
        if (a.mode === 'out' || a.ret) continue;
        const x = L.solved.x[a.station]!;
        if (Number.isFinite(x)) yours = Math.max(yours, Math.abs(x));
      }
      if (yours >= 0) yours += hullLen(L.scale) / 2 + NAME_PX / 2 / Math.max(this.pxPerWorld, 0.2);
    }
    const market = this.lanes.market.hasX ? Math.max(this.ship.X - this.ship.x0, this.ship.x1 - this.ship.X) + 40 : -1;
    return { yours, market };
  }

  get flashes() {
    return this.painter.flashes;
  }

  /** strike one of your boats in its place (not sailing in or out); false when it cannot be struck now */
  /** each strike's storm cell, over its boat: drawn in front of the land and before the lanes, so the bolt leaves its
   *  dark base (lightning.ts boltTop, cellAlpha) */
  drawStormCells(ctx: CanvasRenderingContext2D, tSec: number): void {
    void tSec;
    const L = this.lanes.yours;
    for (const a of L.agents.values()) {
      if (a.cell < 0.01 || !a.art || Number.isNaN(a.off)) continue;
      const [x, y] = cellBase(a.industry, a.x);
      this.squalls.drawCell(ctx, x, y + 10 * L.scale, Math.max(0.8, L.scale), (a.industry & 1) === 1, a.cell);
    }
  }

  /** dev (tests): each strike's storm cell now: where its bolt leaves the cloud (world), the masthead it strikes, how
   *  much of the cloud shows, and the strike's age (s) */
  cells(tSec: number): { industry: number; x: number; y: number; mastY: number; alpha: number; age: number }[] {
    const L = this.lanes.yours;
    const out: { industry: number; x: number; y: number; mastY: number; alpha: number; age: number }[] = [];
    for (const a of L.agents.values()) {
      const st = a.strike;
      if (!st && a.cell < 0.01) continue;
      const [x, y] = st ? boltTop(st, a.drawn.topX, L.scale) : cellBase(a.industry, a.x);
      out.push({ industry: a.industry, x, y, mastY: a.drawn.topY, alpha: a.cell, age: st ? tSec - st.t0 : -9 });
    }
    return out;
  }

  strike(industry: number, st: Strike): boolean {
    const a = this.lanes.yours.agents.get(industry);
    if (!a || a.mode !== 'at' || !(a.art ?? this.arts.get(industry))) return false;
    a.strike = { ...st, industry };
    return true;
  }

  /** forget every strike (a scrub or reduced motion places the month without them) */
  clearStrikes(): void {
    for (const a of this.lanes.yours.agents.values()) a.strike = null;
    this.painter.flashes = [];
  }

  /**
   * Paint the shared sprites and the boats of the first frame, then the other boats in the background, a few at a
   * time: the promise resolves when the first fleet is ready. A boat not painted yet waits off the picture (it joins
   * when painted), so nothing pops.
   */
  async prepare(q: number, tick: () => Promise<void>, alive: () => boolean, first: number[]): Promise<void> {
    this.q = Math.min(q, 2.2);
    const T0 = performance.now();
    const lap = (name: string): void => {
      if (import.meta.env.DEV) console.debug(`storm fleet ${name}: ${Math.round(performance.now() - T0)} ms`);
    };
    const P = this.painter;
    P.q = this.q;
    this.arts.clear();
    P.cargo = paintCargo(this.q);
    await tick();
    P.water = paintWater(this.q);
    P.damage = paintDamage(this.q);
    this.flags = { yours: paintFlag(this.q, FLAG_COLORS.yours, 1), market: paintFlag(this.q, FLAG_COLORS.market, 2) };
    await tick();
    lap('cargo, water, damage, flags');
    await this.ship.prepare(this.q, tick, P.water, this.flags.market);
    lap('ship');
    await tick();
    await this.squalls.prepare(this.q, tick);
    lap('squalls');
    // (painted every visit, not kept for the next as the rest is: they live on the GPU, and reading some thirty of them
    // back to keep them cost the first visit a dropped frame now and then, for a tenth of a second saved)
    this.waves = await paintWaveArt(this.q, tick);
    this.ship.waves = this.waves;
    lap('waves');
    const order: number[] = [...new Set([...first, ...Array.from({ length: 49 }, (_, i) => i)])].filter((i) => i >= 0 && i < 49);
    const setArt = (i: number, art: BoatArt): void => {
      this.arts.set(i, art);
      for (const l of [this.lanes.yours, this.lanes.market]) {
        const a = l.agents.get(i);
        if (a) a.art = art;
      }
    };
    const boatKey = (i: number): string => artKey(`boat-${i}`, this.q);
    const paintOne = (i: number): void => {
      const art = paintBoat(specFor(i), this.q);
      setArt(i, art);
      keepValue(boatKey(i), art);
    };
    // every boat as kept from an earlier visit at this size (artCache.ts), all at once: the ones not kept are painted
    // as before, those sailing first now and the rest in small slices
    for (const [i, art] of await Promise.all(order.map(async (i) => [i, await restoreValue<BoatArt>(boatKey(i))] as const))) {
      if (art) setArt(i, art);
    }
    if (!alive()) return;
    for (const i of first) {
      if (!alive()) return;
      if (!this.arts.has(i)) {
        paintOne(i);
        await tick();
      }
    }
    lap(`${first.length} boats`);
    // the turning views: twelve angles of each kind of boat, painted once (a boat's own views are these in its colours)
    P.bases.clear();
    const vq = Math.min(this.q, 1.7);
    for (const deck of ['open', 'cabin', 'trawler'] as Deck[]) {
      const list: BaseView[] = [];
      for (const phi of VIEW_ANGLES) {
        if (!alive()) return;
        // (as kept from an earlier visit at this size, artCache.ts)
        list.push(await paintedOnce(artKey(`view-${deck}-${phi.toFixed(4)}`, vq), () => paintBase(deck, vq, phi)));
        await tick();
      }
      P.bases.set(deck, list);
    }
    lap('turning views');
    const rest = order.filter((i) => !this.arts.has(i));
    void (async () => {
      for (const i of rest) {
        if (!alive()) return;
        paintOne(i);
        await tick();
      }
    })();
  }

  /** after prepare: the agents take the new sprites */
  attach(): void {
    for (const l of [this.lanes.yours, this.lanes.market]) for (const a of l.agents.values()) a.art = this.arts.get(a.industry) ?? null;
  }

  /** is every boat of this frame painted (the harness waits for it) */
  painted(): boolean {
    return this.arts.size >= 49 && this.ship.art !== null;
  }

  /** reconcile both convoys with the frame and move them; `settled` places everything (a scrub, reduced motion) */
  update(dt: number, frame: StormFrame, view: View, settled: boolean, env: Env, tSec: number): void {
    const t0 = performance.now();
    if (!settled) this.clock += dt;
    // the boats a strike is coming to, this month or next: their storm cells gather ahead of the bolt (only while
    // playing; a scrub or reduced motion places the month without lightning)
    this.strikeSoon = frame.monthsPerSecond > 0 && !frame.reducedMotion ? new Set([...frame.strikes, ...(frame.strikesNext ?? [])]) : new Set();
    this.tSec = tSec;
    // the waves: played at a pace that follows the timeline (a month is half a second at 1x), never replayed on a scrub
    this.month = frame.month;
    this.ship.month = frame.month;
    this.pace = clamp(frame.monthsPerSecond / 2, 0.45, 2.2);
    this.lanes.market.sea.update(dt, seaHeight(frame.market.squall), settled, frame.reducedMotion);
    this.lanes.yours.sea.update(dt, seaHeight(frame.yours?.squall ?? 0), settled, frame.reducedMotion);
    this.updateShipHit(frame.market.squall * SQUALL_FALL, frame.market.fallsAhead, dt, settled, view.x0);
    this.updateMarket(frame.market, dt, settled);
    this.updateLane(this.lanes.yours, frame.yours, dt, view, settled);
    this.painter.dropViews(tSec);
    this.painter.forget((u) => (u >= 100 ? this.lanes.market.agents.has(u - 100) : this.lanes.yours.agents.has(u)));
    this.painter.flashes = [];
    this.painter.budget = settled ? 400 : 2;
    this.ms.update = performance.now() - t0;
    void env;
  }

  /** the market's ship: it takes the market's convoy (position, posture, condition, squall); the lane keeps its place
   *  and squall for the clouds and the name */
  private updateMarket(cv: Convoy, dt: number, settled: boolean): void {
    const L = this.lanes.market;
    this.ship.update(dt, cv, settled);
    L.X = this.ship.X;
    L.hasX = true;
    L.squall = this.ship.squall;
    L.x0 = this.ship.x0;
    L.x1 = this.ship.x1;
  }

  /** the market's ship meets a wave sized by the market's own fall, set out from the edge on the look-ahead */
  private updateShipHit(fall: number, ahead: readonly number[], dt: number, settled: boolean, leftX: number): void {
    const h = this.ship.hit;
    if (settled) h.clear();
    h.launch(this.month, fall, ahead, 3, settled);
    if (!settled) h.update(dt, this.pace, this.month, { bowX: this.ship.X + 150 * SHIP_S, hull: 101 * WAVE_S * SHIP_S, leftX });
  }

  private spawn(L: LaneState, industry: number, station: number): Agent {
    return {
      industry,
      seed: hashSeed(industry, 77),
      art: this.arts.get(industry) ?? null,
      station,
      mode: 'in',
      leave: 'astern',
      home: false,
      run: false,
      ret: false,
      wx: 0,
      wp: 0,
      spd: 0,
      size: 1,
      outY: 0,
      off: NaN,
      vOff: 0,
      y: stationY(L.id, station),
      hd: 0,
      x: 0,
      speed: 0,
      load: 0,
      dd: 0,
      back: 0,
      mast: 0,
      jury: 0,
      flagA: 0,
      phase: (hashSeed(industry, 5, L.id === 'yours' ? 1 : 2) % 628) / 100,
      listSide: (hashSeed(industry, 8) % 2) * 2 - 1,
      strike: null,
      cell: 0,
      hit: new HitWaves(),
      wDrawn: 0,
      drawn: { x: 0, y: 0, topX: 0, topY: 0, sternX: 0, sternY: 0, bowX: 0, bowY: 0, pitch: 0 },
      vis: false,
    };
  }

  /** a place for a boat joining as the k-th: its own canonical one if free, else the first free one (it sails in
   *  along the clear water between two rows, so it can reach any place) */
  private freeStation(k: number, taken: Set<number>): number {
    if (k < STATION_COUNT && !taken.has(k)) return k;
    for (let j = 0; j < STATION_COUNT; j++) if (!taken.has(j)) return j;
    return k;
  }

  /** the world y of a row now (the formation spreads the rows over the band by how many are in use) */
  private rowAt(L: LaneState, station: number): number {
    return L.solved ? L.solved.y[stationRT(station).row]! : stationY(L.id, station);
  }

  /** the clear water beside a boat's row that it sails in or out along: just in front of its row (between it and the
   *  nearer row, or the convoy's near edge for row 0), never more than 14 px from the row, so always inside the lane */
  private laneY(L: LaneState, station: number): number {
    const sy = L.solved?.y;
    const gap = sy && sy[0]! - sy[1]! > 0.5 ? sy[0]! - sy[1]! : 24;
    return this.rowAt(L, station) + Math.min(gap, 28) / 2;
  }

  /**
   * A boat taken out goes home: it turns (its turning views) to sail left, bow leading, along its row if no boat is astern
   * of it there, else out along the clear water in front of its row; then it makes for the harbor mouth, or, with home
   * out of the picture, sails off the left edge.
   */
  private startLeaving(L: LaneState, a: Agent, view: View): void {
    // not on the water yet, or off the picture already: it is simply not there (nothing is seen to pop)
    if (Number.isNaN(a.off) || (!a.vis && (a.x < view.x0 || a.x > view.x1))) {
      L.agents.delete(a.industry);
      return;
    }
    a.mode = 'out';
    a.strike = null;
    const tol = Math.min(HULL_D, 4 + (L.solved ? Math.max(0, L.solved.y[0]! - L.solved.y[1]!) * 0.2 : 0));
    let astern = false;
    for (const b of L.agents.values()) {
      if (b === a || b.mode === 'out' || Number.isNaN(b.off) || Math.abs(b.y - a.y) > tol) continue;
      if (b.off < a.off) astern = true;
    }
    // it always turns for home, to the left: along its row if no boat is astern of it there, else out along the clear
    // water in front of its row; it steers for the harbor mouth when the quay's head is in the picture
    a.leave = 'astern';
    a.run = false;
    a.wp = 0;
    a.home = view.x0 < QUAY_X - 120;
    a.outY = astern ? this.laneY(L, a.station) : a.y;
  }

  private updateLane(L: LaneState, cv: Convoy | null, dt: number, view: View, settled: boolean): void {
    const boats = cv?.boats ?? [];
    const want = new Map<number, number>();
    boats.forEach((b, k) => want.set(b.industry, k));
    if (cv) {
      L.X = courseX(cv.d);
      L.hasX = true;
    }
    const X = L.X;
    if (settled) for (const k of [...L.agents.keys()]) if (!want.has(k)) L.agents.delete(k);
    for (const a of L.agents.values()) if (!want.has(a.industry) && a.mode !== 'out') this.startLeaving(L, a, view);
    // the stations: canonical when settled; otherwise every boat keeps its own, and a joining one takes a free one
    if (settled) {
      boats.forEach((b, k) => {
        let a = L.agents.get(b.industry);
        if (!a) L.agents.set(b.industry, (a = this.spawn(L, b.industry, 0)));
        a.station = k;
        a.mode = 'at';
        // (placed: whatever way it was making home or back is over)
        a.ret = false;
        a.run = false;
        a.home = false;
        a.size = 1;
      });
    } else {
      const taken = new Set<number>();
      for (const a of L.agents.values()) if (a.mode !== 'out') taken.add(a.station);
      boats.forEach((b, k) => {
        let a = L.agents.get(b.industry);
        if (a && a.mode === 'out') {
          // asked back while leaving: it comes round and sails in again to a free station
          a.mode = 'in';
          // (one bound for the harbor comes back the way it went, never straight across the ship or out through the wall)
          a.ret = a.run && a.home;
          if (!a.ret) {
            a.run = false;
            a.size = 1;
          }
          a.station = this.freeStation(k, taken);
          taken.add(a.station);
        } else if (!a) {
          const st = this.freeStation(k, taken);
          taken.add(st);
          L.agents.set(b.industry, (a = this.spawn(L, b.industry, st)));
        }
      });
    }
    // a portfolio changed by hand leaves boats out of their canonical places: once nobody is sailing in or out, the
    // first boat out of its place moves to it (along the clear water between the rows), one at a time
    if (!settled && ![...L.agents.values()].some((a) => a.mode !== 'at')) {
      const held = new Set([...L.agents.values()].map((a) => a.station));
      for (let k = 0; k < boats.length; k++) {
        const a = L.agents.get(boats[k]!.industry)!;
        if (a.station === k) continue;
        if (!held.has(k)) {
          a.station = k;
          a.mode = 'in';
        }
        break;
      }
    }
    // the boats' size follows the convoy's (eased when it changes)
    const sT = boatScale(cv ? boats.length : 1);
    L.scale = settled ? sT : L.scale + (sT - L.scale) * Math.min(1, dt * 2.2);
    // the formation for these places, this size and the tows that have held a moment (so a tow that comes and goes at
    // 5x is simply not taken up)
    const occ = new Array<boolean>(STATION_COUNT).fill(false);
    const byStation = new Map<number, Agent>();
    for (const a of L.agents.values()) {
      if (a.mode === 'out') continue;
      occ[a.station] = true;
      byStation.set(a.station, a);
    }
    const fa = boats[0] ? L.agents.get(boats[0].industry) : undefined;
    const flagSt = fa && fa.mode !== 'out' ? fa.station : -1;
    L.flag = fa ? fa.industry : -1;
    const tows: Tow[] = [];
    const seen = new Set<string>();
    for (const b of boats) {
      if (b.towedBy === null) continue;
      const tw = L.agents.get(b.towedBy);
      const td = L.agents.get(b.industry);
      if (!tw || !td || tw.mode !== 'at' || td.mode !== 'at') continue;
      const tk = `${b.towedBy}>${b.industry}`;
      seen.add(tk);
      if (!L.towSeen.has(tk)) L.towSeen.set(tk, this.clock);
      if (settled || this.clock - L.towSeen.get(tk)! >= TOW_HOLD) tows.push({ tower: tw.station, towed: td.station });
    }
    for (const k of [...L.towSeen.keys()]) if (!seen.has(k)) L.towSeen.delete(k);
    // (the zoom to a hundredth: the places breathe with the camera's easing, never re-solved for a hair's change)
    const zoom = Math.round(this.pxPerWorld * 100) / 100;
    let key = `${flagSt}|${L.scale.toFixed(3)}|${zoom}|`;
    for (let k = 0; k < STATION_COUNT; k++) key += occ[k] ? '1' : '0';
    for (const t of tows) key += `|${t.tower}>${t.towed}`;
    if (key !== L.key || !L.solved) {
      L.key = key;
      L.solved = solve(occ, tows, flagSt, L.scale, zoom);
    }
    const sol = L.solved;
    // the towlines the formation holds: passed across once both boats are in their tow places, hauled back when done
    for (const ln of L.lines.values()) ln.want = false;
    for (const t of sol.tows) {
      const tw = byStation.get(t.tower)!;
      const td = byStation.get(t.towed)!;
      const k = `${tw.industry}>${td.industry}`;
      let ln = L.lines.get(k);
      if (!ln) L.lines.set(k, (ln = { tower: tw.industry, towed: td.industry, w: settled ? 1 : 0, want: true, seed: hashSeed(tw.industry, td.industry) }));
      const placed = tw.mode === 'at' && td.mode === 'at' && Math.abs(tw.off - sol.x[t.tower]!) < 8 && Math.abs(td.off - sol.x[t.towed]!) < 8;
      ln.want = settled || placed || ln.w > 0.999;
    }
    for (const [k, ln] of L.lines) {
      ln.w = settled ? (ln.want ? 1 : 0) : clamp(ln.w + (ln.want ? 1 : -1) * (dt / LINE_S), 0, 1);
      if (!ln.want && ln.w <= 0) L.lines.delete(k);
    }
    this.moveLane(L, cv, boats, want, X, dt, view, settled);
  }

  private moveLane(L: LaneState, cv: Convoy | null, boats: Convoy['boats'], want: Map<number, number>, X: number, dt: number, view: View, settled: boolean): void {
    const sol = L.solved!;
    // the convoy's way: under sail while it gains, hove to while it is driven back (between, as it was)
    const rate = cv ? cv.dRate : 0;
    const backT = rate < -RATE_EPS ? 1 : rate > RATE_EPS ? 0 : -1;
    const sqT = cv ? cv.squall : 0;
    L.squall = settled ? sqT : L.squall + clamp(sqT - L.squall, -dt / SQUALL_S, dt / SQUALL_S);
    const kC = Math.min(1, dt * 4);
    let x0 = Infinity;
    let x1 = -Infinity;
    // boats joining together come in one behind another along their own row's clear water (different rows abreast)
    const joinRank = new Map<number, number>();
    for (const [ind, a] of L.agents) {
      const k = want.get(ind);
      const b = k === undefined ? null : boats[k]!;
      if (!a.art) a.art = this.arts.get(ind) ?? null;
      const target = a.mode === 'out' ? NaN : sol.x[a.station]!;
      const isFlag = ind === L.flag ? 1 : 0;
      // sailing in or out it is under sail, unless it is falling back along the convoy to a place astern (hove to)
      const bT = a.mode === 'in' ? (a.vOff < -6 ? 1 : 0) : a.mode === 'out' ? 0 : backT;
      if (settled) {
        if (b) {
          a.load = loadLevel(b.multiple);
          a.dd = b.drawdown;
        }
        a.back = bT < 0 ? a.back : bT;
        a.hit.clear();
        if (b) a.hit.launch(this.month, b.fall, b.fallsAhead, hashSeed(ind, 9), true);
        a.mast = a.jury = a.dd >= DAMAGE.mast ? 1 : 0;
        a.off = target;
        a.vOff = 0;
        a.y = this.rowAt(L, a.station);
        a.hd = 0;
        a.flagA = isFlag;
        a.cell = 0;
        a.speed = cv && cv.dRate > 0 ? 30 : 0;
        a.x = X + a.off;
        continue;
      }
      if (b) {
        a.load += (loadLevel(b.multiple) - a.load) * kC;
        a.dd += clamp((b.drawdown - a.dd) * kC, -0.3 * dt, 0.3 * dt);
      }
      this.rig(a, dt);
      // its storm cell: gathering over half a second while a strike is coming or its bolt is live, thinning after
      const cellOn = (this.strikeSoon.has(ind) && a.mode === 'at') || (a.strike !== null && this.tSec - a.strike.t0 < 0.9);
      a.cell = clamp(a.cell + (cellOn ? dt / 0.5 : -dt / 1.4), 0, 1);
      // (and whole a tenth of a second before its bolt lands, on the bolt's own clock: on a slow page or at 5x, eased
      // by the frame's capped step alone, it was still gathering when the bolt left it)
      if (a.strike && this.tSec < a.strike.t0 + 0.9) a.cell = Math.max(a.cell, clamp(1 - (a.strike.t0 - 0.1 - this.tSec) / 0.3, 0, 1));
      if (b && a.mode === 'at') a.hit.launch(this.month, b.fall, b.fallsAhead, hashSeed(ind, 9), false);
      a.hit.update(dt, this.pace, this.month, { bowX: a.x + 50 * L.scale, hull: 101 * L.scale, leftX: view.x0 });
      if (bT >= 0) a.back = clamp(a.back + clamp(bT - a.back, -dt / POSTURE_S, dt / POSTURE_S), 0, 1);
      // the convoy's flag runs up the new flagship's halyard (and down the old one's) in half a second
      a.flagA = clamp(a.flagA + (isFlag ? 1 : -1) * dt * 2, 0, 1);
      if (a.mode === 'in' && Number.isNaN(a.off)) {
        // a boat joining starts beyond the picture's left edge (and well astern of its place), already under way
        const row = stationRT(a.station).row;
        const rank = joinRank.get(row) ?? 0;
        joinRank.set(row, rank + 1);
        a.off = Math.min(view.x0 - hullLen(L.scale) * 0.55 - X, target - 260) - (rank + ((row * 5) % 9) / 22) * (hullLen(L.scale) * 1.15 + 20);
        a.vOff = JOIN_SPEED * 0.9;
        a.y = this.laneY(L, a.station);
      }
      if (!a.art && a.mode === 'in') {
        // not painted yet: it waits out of sight
        a.x = X + a.off;
        continue;
      }
      const px = a.x;
      this.steer(L, a, target, dt);
      a.x = X + a.off;
      a.speed = Math.max(0, (a.x - px) / Math.max(dt, 1e-3)) * Math.max(0, Math.cos(a.hd)) + Math.max(0, (px - a.x) / Math.max(dt, 1e-3)) * Math.max(0, -Math.cos(a.hd));
      if (a.mode !== 'out' && !a.ret) {
        x0 = Math.min(x0, a.x);
        x1 = Math.max(x1, a.x);
      }
    }
    // keep each row's order and spacing exactly while boats change places (nobody passes through the boat ahead)
    if (!settled) {
      this.keepRows(L);
      this.keepClear(L);
    }
    for (const [k, a] of L.agents) {
      if (a.mode !== 'out') continue;
      // removed once it is off the picture, on the side it is sailing to
      const gone = hullLen(L.scale) * 0.6;
      // (a boat bound for the harbor is removed only once it is in, behind the wall: never at the picture's edge)
      if ((!a.home && a.x < view.x0 - gone) || (inHarbor(a) && a.x < QUAY_X - 40) || Math.abs(a.off) > 2400) L.agents.delete(k);
    }
    L.x0 = Number.isFinite(x0) ? x0 - hullLen(L.scale) / 2 : X;
    L.x1 = Number.isFinite(x1) ? x1 + hullLen(L.scale) / 2 : X;
  }

  /** the mast is lowered (MAST_S) and the jury rig raised after it (JURY_S) once its fall reaches DAMAGE.mast; the jury
   *  rig comes down before the mast is raised again */
  private rig(a: Agent, dt: number): void {
    if (a.dd >= DAMAGE.mast) {
      if (a.mast < 1) a.mast = Math.min(1, a.mast + dt / MAST_S);
      else a.jury = Math.min(1, a.jury + dt / JURY_S);
    } else if (a.jury > 0) a.jury = Math.max(0, a.jury - dt / JURY_S);
    else a.mast = Math.max(0, a.mast - dt / MAST_S);
  }

  /** a boat makes more or less way than the convoy (it never slides sideways): to its place, in, or away. A change
   *  of depth is steered (the bow turns a little toward or away from the viewer as it crosses), and is made only along
   *  the clear water between rows, crossing a row only where no hull of that row is near */
  private steer(L: LaneState, a: Agent, target: number, dt: number): void {
    const s = L.scale;
    const len = hullLen(s);
    const toward = (v: number, acc: number): void => {
      a.vOff += clamp(v - a.vOff, -acc * dt, acc * dt);
    };
    const row = this.rowAt(L, a.station);
    let vy = 0;
    if (a.ret) {
      this.comeBack(L, a, dt);
      return;
    }
    // (back in the lane from the harbor: it comes up to full size again, eased)
    if (!a.run && a.size < 1) a.size = Math.min(1, a.size + dt * 0.6);
    if (a.mode === 'at') {
      toward(clamp((target - a.off) * 1.8, -STATION_SPEED, STATION_SPEED), 50);
      vy = clamp((row - a.y) * 2.5, -12, 12);
    } else if (a.mode === 'in') {
      const lane = this.laneY(L, a.station);
      const d = target - a.off;
      const merge = len * 1.6;
      // where it wants to be in depth: along the clear lane, then (close to its place) into its row
      const want = Math.abs(d) < merge ? row + (lane - row) * clamp(Math.abs(d) / merge, 0, 1) : lane;
      if (Math.abs(want - a.y) > 0.05) {
        const step = clamp(want - a.y, -BEAR_OFF * dt, BEAR_OFF * dt);
        if (this.depthClear(L, a, a.y + step, len)) vy = step / dt;
      }
      const stepping = vy !== 0;
      // it holds its way while it has not reached the lane yet; along the lane it sails (or, falling astern, drifts) on
      const inLane = Math.abs(a.y - lane) < 1.5 || Math.abs(d) < merge;
      // (its way eases off so it comes to its place without overshooting: v = sqrt(2 * 200 * distance))
      const vApp = Math.sign(d) * Math.min(Math.sqrt(400 * Math.abs(d)) + 4, d > 0 ? JOIN_SPEED : 60);
      toward(inLane ? vApp : stepping ? 14 : 0, 260);
      if (Math.abs(d) < 1.5 && Math.abs(a.y - row) < 0.3 && Math.abs(a.vOff) < 10) {
        a.mode = 'at';
        a.y = row;
      }
    } else {
      // leaving: bear off into the clear water beside its row if it lies between two boats (holding its way until it
      // is clear of their water), then pick up way, eased from rest, and sail off the picture: ahead, or, turned round
      // (its turning views), astern with its bow leading
      const dir = a.leave === 'astern' ? -1 : 1;
      const bearing = Math.abs(a.outY - a.y) > 0.3;
      if (bearing) {
        const step = clamp(a.outY - a.y, -BEAR_OFF * dt, BEAR_OFF * dt);
        if (this.depthClear(L, a, a.y + step, len)) vy = step / dt;
      }
      const turned = Math.abs(wrapPi(a.hd - Math.PI)) < 0.9;
      const clear = !bearing || Math.abs(a.outY - a.y) < Math.abs(a.outY - this.rowAt(L, a.station)) * 0.45;
      toward(dir * 12, 60);
      if (turned && clear && !a.run) {
        // clear of its row: its run is made in the world's frame (the convoy's own way no longer carries it)
        a.run = true;
        a.wx = L.X + a.off;
        a.spd = 0;
      }
    }
    if (a.mode === 'out' && a.run) {
      this.run(L, a, dt);
      return;
    }
    a.off += a.vOff * dt;
    a.y += vy * dt;
    // the bow points along the way it is making through the water (relative to its convoy); a boat leaving astern
    // comes round, toward the viewer, to sail off to the left
    const turn = a.mode === 'out' && a.leave === 'astern';
    const goal = turn ? Math.PI : Math.abs(vy) > 0.05 || Math.abs(a.vOff) > 0.5 ? Math.atan2(vy / DEPTH, Math.max(Math.abs(a.vOff), 10)) : 0;
    const rate = turn ? LEAVE_TURN : 1.2;
    a.hd = a.hd + clamp(goal - a.hd, -rate * dt, rate * dt);
  }

  /** a boat sent home under way: eased up from rest to LEAVE_SPEED, bow leading, steering for the harbor mouth, in and
   *  west behind the breakwater (HOME_WAY), or straight off the left edge; smaller as it goes in, as boats are at depth */
  private run(L: LaneState, a: Agent, dt: number): void {
    let gx = -1;
    let gy = 0;
    let v = LEAVE_SPEED;
    if (a.home) {
      let w: { x: number; y: number } = HOME_WAY[Math.min(a.wp, HOME_WAY.length - 1)]!;
      let detour = false;
      if (a.y > SHIP_BAND.lo + 1 && a.wp === 0) {
        detour = true;
        // the way home lies behind the market ship: cross its depth only clear of its stern or its bow (past the bow
        // it then runs on behind the ship, drawn before it), sailing on along its own water until it is clear
        const m = hullLen(L.scale) * a.size * 0.55 + 28;
        const sx0 = this.ship.X - SHIP_HALF - m;
        const sx1 = this.ship.X + SHIP_HALF + m;
        // (at the bow end it rises clear of the hull's far side BEFORE it turns to run behind the ship: switching to
        // its own water partway up ran it along inside the hull's depth)
        if (a.wx > sx1 + 20 || (a.wx > sx1 - 8 && a.y < SHIP_BAND.hi + 4)) w = { x: Math.max(sx1 + 6, Math.min(a.wx, sx1 + 20)), y: SHIP_BAND.lo - 8 };
        else if (a.wx > sx0) w = { x: sx0 - 6, y: a.y };
        else w = { x: Math.min(w.x, sx0 - 6), y: SHIP_BAND.lo - 8 };
      }
      gx = w.x - a.wx;
      gy = (w.y - a.y) / DEPTH;
      const m = Math.hypot(gx, gy);
      // how far it really is on the water (the steering stretches depth by 1/DEPTH; measured that way, a boat turning at
      // speed circled a waypoint for ever without coming within reach of it)
      const dist = Math.hypot(w.x - a.wx, w.y - a.y);
      // (only a waypoint of the way home counts as reached: reaching the point beside the ship's stern did, and the boat
      // then cut straight across the ship's depth for the mouth)
      if (!detour && dist < 12 && a.wp < HOME_WAY.length - 1) a.wp++;
      gx /= m || 1;
      gy /= m || 1;
      // (rounding the ship slower, and easing down near each waypoint so the turn there is tight: never running out of
      // the picture or round in circles)
      v = Math.min(a.wp >= 1 ? 180 : detour ? 210 : LEAVE_SPEED, 60 + dist * 1.9);
    }
    // (a goal dead astern turns it one way, steadily: a turn of ±π flipping each frame held it on its course)
    const e = wrapPi(Math.atan2(gy, gx) - a.hd);
    // it carries way only as it comes onto its heading, as on the way back: at full way the turn for home swung the
    // convoy's end boat out of the picture on a phone
    const align = clamp(0.2 + 0.8 * Math.cos(Math.min(Math.abs(e), Math.PI / 2)), 0.2, 1);
    this.make(L, a, Math.abs(e) > 3 ? Math.abs(e) : e, v * align, dt);
  }

  /** a boat asked back while sailing home retraces its way: from inside the harbor back to the mouth, then, while it is
   *  above the ship's waterline band, west along its own water until clear of the ship's stern (or on, clear of the bow),
   *  and down into the lane; there it is handed to the convoy to sail in to its place as a joining boat does */
  private comeBack(L: LaneState, a: Agent, dt: number): void {
    const lane = this.laneY(L, a.station);
    const m = hullLen(L.scale) * a.size * 0.55 + 28;
    const sx0 = this.ship.X - SHIP_HALF - m;
    const sx1 = this.ship.X + SHIP_HALF + m;
    let w: { x: number; y: number };
    let v = 180;
    let wayPoint = false;
    if (a.wp >= 1) {
      // inside the harbor or in the mouth: back the way it came, waypoint by waypoint
      w = HOME_WAY[a.wp - 1]!;
      wayPoint = true;
    } else if (a.y < SHIP_BAND.hi + 2 && a.wx > sx0 && a.wx < sx1) {
      // behind the ship: along its own water to clear the nearer end (the stern, west, unless it is past the bow)
      const y = Math.min(a.y, SHIP_BAND.lo - 8);
      w = a.wx > this.ship.X + SHIP_HALF * 0.6 ? { x: sx1 + 8, y } : { x: sx0 - 8, y };
      v = 210;
    } else {
      // clear of the ship's length: down into the lane, holding off the ship's ends
      const x = a.wx < this.ship.X ? Math.min(a.wx + 70, sx0 - 6) : Math.max(a.wx + 70, sx1 + 6);
      w = { x, y: lane };
      v = 210;
    }
    const dist = Math.hypot(w.x - a.wx, w.y - a.y);
    if (wayPoint && dist < 12) a.wp--;
    if (!wayPoint && a.y > SHIP_BAND.hi + 2 && Math.abs(a.y - lane) < 6) {
      // in the lane: the convoy takes it from here (its way carried over, so nothing jumps)
      a.ret = false;
      a.run = false;
      a.home = false;
      a.off = a.wx - L.X;
      a.vOff = a.spd * Math.cos(a.hd);
      return;
    }
    let gx = w.x - a.wx;
    let gy = (w.y - a.y) / DEPTH;
    const g = Math.hypot(gx, gy) || 1;
    gx /= g;
    gy /= g;
    // coming about, it turns the way that swings it clear: in the harbor or behind the ship, up (away from the wall and
    // the hull's depth); beside the ship's end, away from it along the course. A turn the short way round swung it into
    // the wall or the ship's stern. (A goal dead astern is always the same way round: ±π flipping each frame, with no
    // side to prefer over the ship's middle, held it crawling on its course.)
    let e = wrapPi(Math.atan2(gy, gx) - a.hd);
    if (Math.abs(e) > 3) e = Math.abs(e);
    if (Math.abs(e) > 2.4) {
      const alt = e - Math.sign(e) * 2 * Math.PI;
      const up = a.wp >= 2 || a.y < SHIP_BAND.lo;
      const away = (h: number): number => (up ? -Math.sin(h) : (a.wx < this.ship.X ? -1 : 1) * Math.cos(h));
      if (away(a.hd + alt / 2) > away(a.hd + e / 2) + 1e-6) e = alt;
    }
    // it carries way only as it comes onto its heading (a boat slows to come about: a turn at speed swings wide), and
    // eases down to each waypoint so it turns there tightly
    const align = clamp(0.2 + 0.8 * Math.cos(Math.min(Math.abs(e), Math.PI / 2)), 0.2, 1);
    this.make(L, a, e, Math.min(v, wayPoint ? 30 + dist * 1.2 : 60 + dist * 1.9) * align, dt);
  }

  /** a boat under way in the world's frame: its bow turns toward (gx, gy), its way eases toward v, and it is smaller in
   *  the harbor at depth */
  private make(L: LaneState, a: Agent, e: number, v: number, dt: number): void {
    a.hd += clamp(e, -2.4 * dt, 2.4 * dt);
    a.spd += clamp(v - a.spd, -LEAVE_ACC * dt, LEAVE_ACC * dt);
    a.vOff = a.spd * Math.cos(a.hd);
    a.wx += a.vOff * dt;
    a.y += a.spd * Math.sin(a.hd) * DEPTH * dt;
    a.off = a.wx - L.X;
    const sT = a.home ? 0.55 + 0.45 * clamp((a.y - WALL.y0) / (LANES.yours.y1 - 30 - WALL.y0), 0, 1) : 1;
    a.size += (sT - a.size) * Math.min(1, dt * 4);
  }

  /** is the water at depth y free of every other hull of the lane near this boat's x */
  private depthClear(L: LaneState, a: Agent, y: number, len: number): boolean {
    const beam = 30 * L.scale * DEPTH * 0.9;
    for (const b of L.agents.values()) {
      if (b === a || Number.isNaN(b.off)) continue;
      if (Math.abs(b.y - y) < beam && Math.abs(b.off - a.off) < len * 1.05) return false;
    }
    return true;
  }

  /** a boat sailing in or out never runs into the boat ahead of it in the same water: it holds back (its way is no more
   *  than that boat's), whatever either is doing */
  private keepClear(L: LaneState): void {
    const SPACE = spaceOf(L.scale);
    const all = [...L.agents.values()].filter((a) => !Number.isNaN(a.off));
    // how near in depth counts as "the same water": a leaver sailing between two rows is clear of both
    const gap = L.solved ? L.solved.y[0]! - L.solved.y[1]! : 0;
    const tol = gap > 0.5 ? Math.min(HULL_D, gap * 0.4) : HULL_D;
    for (const a of all) {
      if (a.mode === 'at' || a.ret) continue;
      const outAstern = a.mode === 'out' && a.leave === 'astern';
      for (const b of all) {
        if (b === a || Math.abs(b.y - a.y) > (a.mode === 'out' ? tol : 3.5)) continue;
        if (outAstern) {
          // sailing off astern: never into a boat astern of it
          if (b.off < a.off && a.off < b.off + SPACE) {
            a.off = b.off + SPACE;
            a.vOff = Math.max(a.vOff, b.vOff);
          }
        } else if (b.off > a.off && a.off > b.off - SPACE) {
          a.off = b.off - SPACE;
          a.vOff = Math.min(a.vOff, b.vOff);
        }
      }
    }
  }

  /** each row's order and spacing, exactly: a boat astern holds back from the one ahead of it */
  private keepRows(L: LaneState): void {
    const SPACE = spaceOf(L.scale);
    const rows = new Map<number, Agent[]>();
    for (const a of L.agents.values()) {
      if (a.mode !== 'at' || Number.isNaN(a.off)) continue;
      const r = stationRT(a.station).row;
      let l = rows.get(r);
      if (!l) rows.set(r, (l = []));
      l.push(a);
    }
    for (const l of rows.values()) {
      if (l.length < 2) continue;
      l.sort((p, q) => stationRT(q.station).col - stationRT(p.station).col);
      for (let i = 1; i < l.length; i++) {
        const ah = l[i - 1]!;
        const as = l[i]!;
        if (as.off > ah.off - SPACE) {
          as.off = ah.off - SPACE;
          as.vOff = Math.min(as.vOff, ah.vOff);
        }
      }
    }
  }

  /** both lanes, far to near: the market's, then yours */
  draw(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    this.drawMarket(ctx, env, t, view);
    this.drawYours(ctx, env, t, view);
  }

  /** the squalls' clouds, in the sky behind the land: index.ts draws them before the coast */
  drawSquallSky(ctx: CanvasRenderingContext2D, t: number, view: View): void {
    for (const L of [this.lanes.market, this.lanes.yours]) if (L.squall > 0.01) this.squalls.drawSky(ctx, L.id, L.x0, L.x1, L.squall, t, view);
  }

  /** the market's lane: its squall's rain behind, the ship, the rain in front */
  drawMarket(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    const L = this.lanes.market;
    const t0 = performance.now();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const sq = L.squall;
    if (sq > 0.01) this.squalls.drawBack(ctx, L.id, L.x0, L.x1, sq, t, env, view);
    const wv = this.waves;
    if (wv) {
      L.sea.step(view, 1.0, L, t);
      L.sea.draw(ctx, wv, -Infinity, SHIP_Y);
      L.sea.rideAt(this.ship.X, SHIP_Y, this.ride);
      this.ship.ride = this.ride[0];
      this.ship.rideSlope = this.ride[1];
    }
    // a boat of yours farther away than the ship (sailing home behind it) is drawn before it, so the ship hides it
    this.drawLane(ctx, this.lanes.yours, env, t, view, 1);
    this.ship.draw(ctx, env, t, view);
    if (wv) L.sea.draw(ctx, wv, SHIP_Y, Infinity);
    if (sq > 0.01) this.squalls.drawFront(ctx, L.id, L.x0, L.x1, sq, t, env, view);
    this.ms.market = performance.now() - t0;
  }

  drawYours(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    this.drawLane(ctx, this.lanes.yours, env, t, view, 2);
  }

  /** dev: the hulls (world rects) of the market ship and of every boat of yours on the water, for the tests that no
   *  hull ever enters the ship's */
  hulls(): { ship: { x0: number; x1: number; y0: number; y1: number }; boats: { industry: number; x0: number; x1: number; y0: number; y1: number }[] } {
    const L = this.lanes.yours;
    const boats = [...L.agents.values()]
      .filter((a) => a.vis && !Number.isNaN(a.off))
      .map((a) => {
        const s = L.scale * a.size;
        return { industry: a.industry, x0: a.x - hullLen(s) / 2, x1: a.x + hullLen(s) / 2, y0: a.y - 14 * s, y1: a.y + 2 };
      });
    return { ship: { x0: this.ship.X - SHIP_HALF, x1: this.ship.X + SHIP_HALF, y0: SHIP_Y - 34, y1: SHIP_Y + 4 }, boats };
  }

  private pose: BoatPose = {
    industry: 0, uid: 0, seed: 0, art: null as unknown as BoatArt, x: 0, y: 0, s: 0.7, hd: 0, load: 0, dd: 0, back: 0, speed: 0,
    mast: 0, jury: 0, phase: 0, listSide: 1, gust: 0, strike: null, flag: null, flagA: 0, alpha: 1, ride: 0, rideSlope: 0, knock: 0, dip: 0,
  };

  /** part: 0 the whole lane; 1 only the boats farther than the market ship (drawn in its pass, before it); 2 the rest */
  private drawLane(ctx: CanvasRenderingContext2D, L: LaneState, env: Env, t: number, view: View, part: 0 | 1 | 2 = 0): void {
    const P = this.painter;
    if (!P.water || !P.cargo || !P.damage) return;
    const t0 = performance.now();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const tf = ctx.getTransform();
    P.devScale = Math.hypot(tf.a, tf.b);
    const sq = L.squall;
    if (sq > 0.01 && part !== 1) this.squalls.drawBack(ctx, L.id, L.x0, L.x1, sq, t, env, view);
    const list = [...L.agents.values()]
      .filter((a) => a.art && !Number.isNaN(a.off) && (part === 0 || (part === 1) === a.y < SHIP_Y))
      .sort((a, b) => a.y - b.y || a.industry - b.industry);
    if (part !== 2) for (const a of L.agents.values()) a.vis = false;
    const lines = [...L.lines.values()];
    const wv = part === 1 ? null : this.waves;
    const sea = L.sea;
    if (wv) sea.step(view, clamp(L.scale * 0.9 + 0.25, 0.6, 1.1), L, t);
    let seaY = -Infinity;
    const drawId = ++this.drawId;
    const anyTravel = wv !== null && list.some((b) => b.hit.active);
    // every wave's crest on the water now, by the boat it belongs to: the other boats of its row ride it as it passes
    // under them (lifted as it comes under the bow, the bow dropping as it passes astern), but it breaks only on its own
    const crests = new Map<Agent, { xc: number; a: number }[]>();
    if (wv) for (const b of list) if (b.hit.active) crests.set(b, b.hit.crests(b.x + 50 * L.scale, 101 * L.scale, view.x1, this.month));
    for (const a of list) {
      if (wv) {
        sea.draw(ctx, wv, seaY, a.y);
        seaY = a.y;
      }
      if (a.x < view.x0 - 160 || a.x > view.x1 + 160) continue;
      const p = this.pose;
      p.industry = a.industry;
      p.uid = a.industry + (L.id === 'market' ? 100 : 0);
      p.seed = a.seed;
      p.art = a.art!;
      p.x = a.x;
      p.y = a.y;
      p.hd = a.hd;
      p.load = a.load;
      p.dd = a.dd;
      p.back = a.back;
      p.mast = sm(a.mast);
      p.jury = sm(a.jury);
      p.speed = a.speed;
      p.phase = a.phase;
      p.listSide = a.listSide;
      p.gust = sq;
      p.strike = a.strike;
      if (a.strike && t - a.strike.t0 > 5) a.strike = null;
      p.flag = this.flags[L.id];
      p.flagA = a.flagA;
      p.alpha = 1;
      p.s = L.scale * a.size;
      sea.rideAt(a.x, a.y, this.ride);
      p.ride = this.ride[0];
      p.rideSlope = this.ride[1];
      let rideP = 0;
      let rideY = 0;
      for (const [b, cs] of crests) {
        if (b === a || Math.abs(b.y - a.y) > 2) continue;
        for (const c of cs) {
          const d = (c.xc - a.x) / (101 * L.scale * a.size) / 0.75;
          if (Math.abs(d) > 3) continue;
          const g = Math.exp(-d * d);
          rideY -= 7 * c.a * g;
          rideP -= 0.3 * c.a * d * g * Math.sign(Math.cos(a.hd) || 1);
        }
      }
      p.knock = clamp(a.hit.pose.pitch + rideP, -0.3, 0.42);
      p.dip = a.hit.pose.sink + rideY;
      const hit = wv && a.hit.active;
      // the waves of this row, coming in and rolling on, behind every boat of it (the boats ride them as they pass)
      if (anyTravel) {
        for (const b of list) {
          if (b.wDrawn === drawId || Math.abs(b.y - a.y) > 2 || !b.hit.active) continue;
          b.wDrawn = drawId;
          b.hit.drawBehind(ctx, wv, b.x + 50 * L.scale, b.y, L.scale, view.x1, this.month, true, true);
        }
      }
      // a boat sailing in to the harbor is covered by the breakwater and then the quay's face (clipped out of its drawing)
      // (only once it is farther away than the wall's foot: a boat out in front of the quay is drawn whole)
      const behind = a.home && a.run && a.y < WALL.y1 + 2 && a.x < WALL.x1 + 60;
      if (behind) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(view.x0 - 200, view.y0 - 200, view.x1 - view.x0 + 400, view.y1 - view.y0 + 400);
        ctx.rect(WALL.x0, WALL.y0, WALL.x1 - WALL.x0, WALL.y1 - WALL.y0);
        ctx.rect(QUAY.x0, QUAY.y0, QUAY.x1 - QUAY.x0, QUAY.y1 - QUAY.y0);
        ctx.clip('evenodd');
      }
      P.draw(ctx, p, env, t, a.drawn);
      if (behind) ctx.restore();
      if (hit) a.hit.drawOver(ctx, wv, a.drawn.bowX, a.drawn.bowY, a.drawn.pitch, L.scale);
      a.vis = true;
      // a towline whose nearer boat this is: drawn now, so nearer boats still cover it
      for (const ln of lines) {
        if (ln.tower !== a.industry && ln.towed !== a.industry) continue;
        const o = L.agents.get(ln.tower === a.industry ? ln.towed : ln.tower);
        if (!o || !o.vis || o.y > a.y) continue;
        this.drawLine(ctx, ln, L.agents.get(ln.tower)!, L.agents.get(ln.towed)!, t, L.scale);
      }
    }
    if (wv) sea.draw(ctx, wv, seaY, Infinity);
    if (sq > 0.01 && part !== 1) this.squalls.drawFront(ctx, L.id, L.x0, L.x1, sq, t, env, view);
    if (part === 1) return;
    this.ms[L.id] = performance.now() - t0;
  }

  /** a towline from the tower's stern to the towed boat's bow, sagging and lifting with the swell; thrown across as it
   *  starts (the end flying over in an arc), hauled back aboard as it ends */
  private drawLine(ctx: CanvasRenderingContext2D, ln: TowLine, tw: Agent, td: Agent, t: number, s: number): void {
    if (ln.w <= 0.005) return;
    const x0 = tw.drawn.sternX;
    const y0 = tw.drawn.sternY;
    const e = sm(ln.w);
    const x1 = x0 + (td.drawn.bowX - x0) * e;
    const y1 = y0 + (td.drawn.bowY - y0) * e;
    const len = Math.hypot(x1 - x0, y1 - y0);
    // made fast it sags a little and lifts as the boats ride the swell; in flight it arcs up
    const sag = e > 0.999 ? (1.6 + 1.3 * Math.sin(t * 1.25 + (ln.seed % 7))) * s + len * 0.04 : -(1 - e) * e * 4 * 10 * s;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2 + sag;
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#3B2D20';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mx, my, x1, y1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(214,190,146,0.55)';
    ctx.lineWidth = 0.35 * s;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 0.3 * s);
    ctx.quadraticCurveTo(mx, my - 0.3 * s, x1, y1 - 0.3 * s);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private anchor(a: Agent | undefined, s: number): { x: number; y: number; top: number; s: number; still: boolean; hidden: boolean } | null {
    if (!a || !a.vis || (inHarbor(a) && a.x < QUAY_X + 10)) return null;
    const still = a.mode === 'at' && Math.abs(a.vOff) < 4;
    // out of sight behind the market's ship (drawn before it): its name fades while it is there, never printed on the
    // ship's sails
    const hidden = a.y < SHIP_Y && a.x > this.ship.x0 && a.x < this.ship.x1;
    return { x: a.drawn.x, y: a.drawn.y, top: Math.min(a.drawn.topY, a.drawn.y - 20 * s), s, still, hidden };
  }

  /** one of your boats in the world (its waterline under its middle, its masthead's y), null while not on the water */
  position(industry: number): { x: number; y: number; top: number; s: number; still: boolean; hidden?: boolean } | null {
    return this.anchor(this.lanes.yours.agents.get(industry), this.lanes.yours.scale);
  }

  /** a convoy's flagship in the world, null while it is not on the water */
  flagship(lane: LaneId): { x: number; y: number; top: number; s: number; still: boolean; hidden?: boolean } | null {
    if (lane === 'market') return this.ship.anchor();
    const L = this.lanes[lane];
    return this.anchor(L.agents.get(L.flag), L.scale);
  }

  /** dev: the closest two boats of one row in a lane (centre to centre, world px; below HULL_LEN they would touch) */
  minGap(lane: LaneId = 'yours'): number {
    const L = this.lanes[lane];
    let m = Infinity;
    const l = [...L.agents.values()].filter((a) => a.vis);
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const a = l[i]!;
        const b = l[j]!;
        if (Math.abs(a.y - b.y) < 2.5) m = Math.min(m, Math.abs(a.x - b.x));
      }
    }
    return m;
  }

  /** dev: what the harness reads */
  debug(lane: LaneId): { n: number; lines: number; shown: number; squall: number; x0: number; x1: number } {
    const L = this.lanes[lane];
    return { n: lane === 'market' ? 1 : L.agents.size, lines: L.lines.size, shown: [...L.lines.values()].filter((l) => l.w > 0.99).length, squall: L.squall, x0: L.x0, x1: L.x1 };
  }

  renders(): number {
    return this.painter.renders;
  }

  /** dev: draw every boat's body live (no caches) */
  set live(v: boolean) {
    this.painter.noCache = v;
  }

  count(): number {
    return this.lanes.yours.agents.size + this.lanes.market.agents.size;
  }
}

