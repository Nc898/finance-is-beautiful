/**
 * "Weather the Storm": the world's geometry. One world, in design pixels (1440 x 900 is the design size; the camera
 * in camera.ts fits VIEW's height between the header and the labels). Every position and size is a named constant.
 *
 * The world is a long strip of coast seen from offshore (the voyage section at the end). Home port, the approved town,
 * is planned in its own frame, the HARBOR FRAME: the units of the picture the town was first painted in, where the
 * hill rises behind the town on the right, the headland spur stands at its left, and the quay lies in front of the
 * harbor front. HOME places that frame on the coast by one uniform scale, so the town's painting (its light from the
 * upper left, its signs) is exactly as approved. In the harbor frame the quay's sea wall faces the viewer, with the
 * lighthouse on the quay's head at its right end and the basin beyond it, whose mouth opens to the right toward the
 * course; the old foreground of the quay is gone. The harbor's constants below (the mole, the lighthouse, the quay,
 * the figures' places) are in the harbor frame.
 */
import { Rand } from '../../scene/prng';

export const WORLD = { width: 1440, height: 900 } as const;
/** what the camera keeps in view between the header and the label band (world px); x is the design width only */
export const VIEW = { x0: 0, x1: 1440, y0: 90, y1: 770 } as const;
/**
 * The sky's and the open sea's period (their marks and clouds repeat across the course every PAINT.x1 - PAINT.x0,
 * wider than any screen sees) and the height they are painted to. Set from the camera's widest framing.
 */
export const PAINT = { x0: -470, x1: 1900, y0: -460, y1: 1080 };
/** widen the painted area to everything a screen can see (a tall or narrow phone sees far more sky and sea than a desktop) */
export function fitPaint(r: { x0: number; x1: number; y0: number; y1: number }): void {
  const w = Math.max(2370, Math.ceil(r.x1 - r.x0 + 600));
  PAINT.x0 = -470;
  PAINT.x1 = -470 + w;
  PAINT.y0 = Math.min(-460, Math.floor(r.y0 - 80));
  PAINT.y1 = Math.max(1080, Math.ceil(r.y1 + 80));
}

export const HORIZON = 262;

/* ------------------------------------------------------------------ home port: the harbor frame on the coast */

/**
 * The harbor frame's point (hx, hy) is drawn at world (x, y), and the frame is scaled by k: world = (x + (h.x - hx) k,
 * y + (h.y - hy) k). The town is painted at its approved size (k = 1). The quay's sea wall stands in the water at the
 * frame's y 740 (the world's shoreline, 556); the breakwater runs on from the quay's head to the light, and the
 * basin's mouth, right of the lighthouse, is at d = 0.
 */
export const HOME = { k: 1, hx: 1600, hy: 740, x: -250, y: 556 } as const;
export const homeX = (hx: number): number => HOME.x + (hx - HOME.hx) * HOME.k;
export const homeY = (hy: number): number => HOME.y + (hy - HOME.hy) * HOME.k;
export const frameX = (x: number): number => HOME.hx + (x - HOME.x) / HOME.k;
export const frameY = (y: number): number => HOME.hy + (y - HOME.y) / HOME.k;
/** the harbor frame's rect the home painting covers (and the world rect it lands on, homeX/homeY of it) */
export const HOME_PLAN = { x0: 420, x1: 2620, y0: -20, y1: 820 } as const;
/** the sea wall along the quay's front, seen from the sea (all harbor frame): the quay's own wall stands tall from the
 *  water (waterY) to its top edge (topY), where the narrow strip of the quay's top lies behind it; from the quay's head
 *  (headX) the low breakwater (coping at copeY) runs on to the light; the basin lies behind that, the east headland beyond */
export const QUAY_FRONT = { copeY: 726, topY: 674, waterY: 740, x0: 1004, headX: 1600 } as const;
/** the basin between the quay's head and the east headland, in front of the harbor front's east end (harbor frame) */
export const BASIN = { x0: 1600, x1: 1880, backY: 646 } as const;

/* ------------------------------------------------------------------ the mole (the harbor wall) and the lighthouse */

/** the quay's sea wall seen from the sea (harbor frame): its foot from the west corner (root) to the quay's head
 *  (tip), where the lighthouse stands; the skipper walks its parapet */
export const MOLE = { rootX: QUAY_FRONT.x0, rootY: QUAY_FRONT.waterY, tipX: QUAY_FRONT.headX, tipY: QUAY_FRONT.waterY } as const;
/** y of the sea wall's waterline at x */
export function moleY(x: number): number {
  void x;
  return QUAY_FRONT.waterY;
}
/** height of the sea wall's face, from the water to the top of its parapet's walkway */
export function moleFace(x: number): number {
  return QUAY_FRONT.waterY - (x < QUAY_FRONT.headX ? QUAY_FRONT.topY : QUAY_FRONT.copeY) + 2;
}
/** the walkway along the top of the sea wall: where the skipper can stand (harbor frame x range) */
export const MOLE_WALK = { x0: 1440, x1: 1580 } as const;
/** the light on the breakwater's round head, as tall as the approved one (the breakwater runs on from the quay's head) */
export const LIGHTHOUSE = { x: 1786, baseY: 723, height: 128, baseW: 34 } as const;

/* ------------------------------------------------------------------ the land: hill, cottages, quay */

/** the hill's shoreline, from the mole's root up to the headland at the horizon (world points, top last) */
export const SHORE: readonly [number, number][] = [
  [990, 566], [962, 528], [930, 486], [902, 450], [880, 418], [846, 386], [812, 358], [776, 334], [742, 312], [716, 292],
  [700, 276], [694, 266],
];
/** the quay: the top edge of its sea wall from the back corner to the front (x grows toward the viewer) */
export const QUAY = {
  backX: 998,
  backY: 618,
  frontX: 1058,
  frontY: 1080,
  /** the back of the quay's paving, where the sheds stand (y at x) */
  backEdgeY: 612,
} as const;
export function quayEdgeX(y: number): number {
  const t = (y - QUAY.backY) / (QUAY.frontY - QUAY.backY);
  return QUAY.backX + (QUAY.frontX - QUAY.backX) * t;
}
/** the sea wall's visible face is this wide (a trapezoid, nearer = wider) */
export function quayFace(y: number): number {
  return 16 + Math.max(0, y - QUAY.backY) * 0.1;
}
/** where fishermen can stand and work on the quay (world rect) and on the harbor wall's walkway */
export const QUAY_FIGURE_ZONE = { x0: 1040, x1: 1440, y0: 650, y1: 673 } as const;
/** the lifeboat station: the foot of its boathouse's front, on a platform at the foot of the headland's cliff; its
 *  slipway runs down to the left into the water between the headland and the mole (no boat sails there) */
export const LIFEBOAT = { x: 906, y: 455 } as const;
/** the flight of steps let into the quay wall's face (harbor frame): n treads running down from the quay's top edge (y0,
 *  at x) to the water (y1), each dx further along and w wide; the hauler climbs them from the punt at their foot */
export const QUAY_STEPS = { x: 1062, y0: 674, y1: 734, n: 9, dx: 4.6, w: 13 } as const;
/** the harbor-front road along the back of the quay: the town's lowest row of buildings stands on it (y of their fronts) */
export const HARBOR_FRONT_Y = 607;
/**
 * The places kept clear for the fishermen a later builder adds (world; x, y = where the feet stand; r = the clear
 * radius around them). The quay painter leaves each one bare paving, with the work it belongs to beside it:
 *  - mend: beside the net spread to dry on the quay (a man kneeling or sitting on a box to mend it);
 *  - haul: at the head of the quay steps, where crates come up from a boat alongside;
 *  - stack: by the crates and pots at the back of the quay;
 *  - skipper: on the mole's walkway (MOLE_WALK), looking out to sea.
 */
export const FIGURE_SPOTS = {
  mend: { x: 1236, y: 667, r: 24 },
  haul: { x: 1052, y: 667, r: 22 },
  stack: { x: 1400, y: 659, r: 20 },
  skipper: { x: 1500, y: 672, r: 14 },
} as const;

/* ------------------------------------------------------------------ the fleet's water */

/** x of the open sea beyond the harbor mouth, where boats leave and enter (off the left of any screen) */
export const SEA_EXIT_X = -520;
/** the harbor mouth: the gate every boat passes between the open sea and its place in the bay */
export const MOUTH = { x: 470, y: 520 } as const;

/** a boat's apparent size at screen y (perspective: the horizon is far, the bottom of the bay is near) */
export function depthScale(y: number): number {
  const t = Math.max(0, (y - HORIZON) / (860 - HORIZON));
  return 0.28 + 1.3 * Math.pow(t, 1.1);
}

/** is open water at (x, y) free for a boat of this scale (clear of the mole, the quay, the shore)? */
export function waterFree(x: number, y: number, sc: number): boolean {
  if (x < -600) return true;
  // the quay's sea wall and its wake of foam
  if (y > QUAY.backY - 30 && x > quayEdgeX(y) - 70 * sc) return false;
  // the mole and the shore: nothing behind the mole except open sea to the left of the lighthouse
  if (x > MOLE.tipX - 70 * sc) {
    if (y < moleY(Math.min(x, MOLE.rootX)) + 34 * sc) return false;
  }
  // the shore's foot (the headland)
  if (x > 690 && y < 340) return false;
  return true;
}

export interface Slot {
  x: number;
  y: number;
  /** depth scale at the slot */
  s: number;
}

/**
 * The fleet's places, in the order boats take them: slot 0 is the single boat, large and near; the rest come from a
 * best-candidate scatter (each new place as far as possible, in boat lengths, from the ones before), so 5, 10, 20 or
 * 49 boats are each a loose, uneven formation spread from the bay to the horizon. Deterministic.
 */
export const SLOT_REGIONS = {
  bay: { x0: 130, x1: 890, y0: 580, y1: 828 },
  open: { x0: 90, x1: 506, y0: 296, y1: 548 },
} as const;

let slotsCache: Slot[] | null = null;
export function fleetSlots(): readonly Slot[] {
  if (slotsCache) return slotsCache;
  const rnd = new Rand(4917);
  const out: Slot[] = [{ x: 560, y: 742, s: depthScale(742) * 1.14 }];
  const cand = (): Slot => {
    for (;;) {
      // more candidates toward the near water: depth is sampled evenly in perspective, not in screen y
      const bay = rnd.chance(0.74);
      const r = bay ? SLOT_REGIONS.bay : SLOT_REGIONS.open;
      const u = Math.pow(rnd.next(), bay ? 0.8 : 1);
      const y = r.y0 + (r.y1 - r.y0) * u;
      const x = r.x0 + (r.x1 - r.x0) * rnd.next();
      const s = depthScale(y);
      if (waterFree(x, y, s)) return { x, y, s };
    }
  };
  // the distance between two places in boat lengths: wide in x (boats are long), narrower in y
  const dist = (a: Slot, b: Slot): number => {
    const sc = (a.s + b.s) / 2;
    return Math.hypot((a.x - b.x) / (sc * 96), (a.y - b.y) / (sc * 40));
  };
  while (out.length < 49) {
    let best: Slot | null = null;
    let bd = -1;
    for (let k = 0; k < 90; k++) {
      const c = cand();
      let d = Infinity;
      for (const o of out) d = Math.min(d, dist(c, o));
      if (d > bd) {
        bd = d;
        best = c;
      }
    }
    out.push(best!);
  }
  slotsCache = out;
  return out;
}

/**
 * The fleet's places for one screen: the bay's places drawn up toward the open sea, in proportion (each keeps its
 * order in depth and its x), so that no place lies below `floor`. The scene sets the floor from its camera so that
 * every boat's name, hung under its hull, clears the boxes along the foot of the picture (a name is a fixed size on
 * screen, so a small screen needs a higher floor). The places above the bay's top edge do not move.
 */
let floorCache: { floor: number; slots: Slot[] } | null = null;
export function fleetSlotsFor(floor: number): readonly Slot[] {
  const base = fleetSlots();
  const y0: number = SLOT_REGIONS.bay.y0;
  let maxY: number = y0;
  for (const sl of base) maxY = Math.max(maxY, sl.y);
  const f = Math.max(y0 + 40, Math.round(floor));
  if (f >= maxY) return base;
  if (floorCache && floorCache.floor === f) return floorCache.slots;
  const k = (f - y0) / (maxY - y0);
  const slots = base.map((sl, i) => {
    if (sl.y <= y0) return sl;
    const y = y0 + (sl.y - y0) * k;
    return { x: sl.x, y, s: depthScale(y) * (i === 0 ? 1.14 : 1) };
  });
  floorCache = { floor: f, slots };
  return slots;
}

/** the bottom band's label places (world x; the bottom band's top edge is y = VIEW.y1) */
export const LABEL_X = { fleet: 330, spread: 720, whole: 1110 } as const;

/* ================================================================== the voyage: the course along the coast
 * CONTRACT (docs/STORM_VOYAGE_SPEC.md). Builders read these and never change them; tune only with the coordinator.
 *
 * The world becomes a long strip of coast seen from offshore, a little above the water: the land (the lee shore,
 * home port, the coast ahead, the two harbors) runs along the back, from the horizon down to its shoreline; the two
 * lanes run along the open water in front of it, the whole course long. Home port is seen from the sea: its
 * breakwater and lighthouse face the viewer with the mouth opening to the right, and its quay and fishermen lie
 * inside the breakwater (the harbor's own constants above are the coast builder's to move into that layout; the
 * old foreground quay goes).
 *
 * x along the course: world x = courseX(d). y as before (HORIZON 262; the lanes in the near water).
 */

/** world x of d = 0 (home port's mouth) and world px per doubling */
export const COURSE = {
  homeX: 0,
  league: 320,
  /** the course's ends, in doublings: room for every start year (the data needs -6.5 … +8.9) */
  dMin: -7,
  dMax: 9.5,
} as const;
export const courseX = (d: number): number => COURSE.homeX + d * COURSE.league;
export const courseDAt = (x: number): number => (x - COURSE.homeX) / COURSE.league;

/** the land's foot along the whole course: no lane water above this y (the coast builder may vary it locally above
 *  LANES.market.y0 - 30, never below) */
export const SHORELINE_Y = 560;

/**
 * The two lanes, bands of open water the whole course long. A convoy's boats sit in depth rows inside its band (the
 * formation is deep, not long, so the course's x stays the money). A boat's size depends only on how many boats its
 * convoy has (boatScale(n), not depthScale), the same rule in both lanes: so your convoy of 49 is drawn exactly as the
 * market's, and a few boats are drawn large enough to read. (Revised 2026-11-26: at one size for every count, 49 boats
 * could only pile into a raft.)
 */
export const LANES = {
  market: { y0: 568, y1: 652 },
  yours: { y0: 672, y1: 772 },
} as const;
/** the size a boat is drawn at in a convoy of n boats: 1.1 for a lone boat (it must read when the camera is zoomed
 *  out over the whole spread), easing down to 0.48 at 49 (revised 2026-11-26: at 0.7 a lone boat was a speck) */
export function boatScale(n: number): number {
  const t = Math.max(0, Math.min(1, (n - 1) / 48));
  return 1.1 - 0.62 * Math.sqrt(t);
}
/** @deprecated the scale of a convoy of up to 5; use boatScale(n) */
export const BOAT_SCALE = 0.7;
/** a convoy's boats stay within this many doublings of its position (its flagship exactly at it, flying its flag).
 *  (Revised 2026-11-27: the market is one ship now, so only your convoy uses it, and at 0.42 ten boats sat too close
 *  to tell which industries were there. 2026-11-28: 1.2, so the places can stay a name's width apart on the screen
 *  when the camera pulls back; the camera frames the convoy's actual reach, so a small convoy is not framed wide.) */
export const FORMATION_HALF_D = 1.2;

/** a buoy at every doubling ahead, a stake on the rocks at every halving behind (the amounts painted on them) */
export const BUOYS_D: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const STAKES_D: readonly number[] = [-1, -2, -3, -4, -5, -6, -7];
/** the two destinations: towns on the coast with a breakwater and a light, their mouths on the course */
export const HARBORS = [
  { id: '100k', value: 100_000, d: Math.log2(10) },
  { id: '1m', value: 1_000_000, d: Math.log2(100) },
] as const;

/** the coast's stretches, behind the lanes, from the far end behind home to the far headland (doublings) */
export const COAST: readonly { kind: 'leeShore' | 'home' | 'cliffs' | 'cove' | 'fields' | 'harbor' | 'headland'; d0: number; d1: number }[] = [
  { kind: 'leeShore', d0: -9, d1: -1.6 },
  { kind: 'home', d0: -1.6, d1: 1.2 },
  { kind: 'cliffs', d0: 1.2, d1: 2.4 },
  { kind: 'cove', d0: 2.4, d1: 2.85 },
  { kind: 'harbor', d0: 2.85, d1: 3.8 },
  { kind: 'fields', d0: 3.8, d1: 5.0 },
  { kind: 'cliffs', d0: 5.0, d1: 6.15 },
  { kind: 'harbor', d0: 6.15, d1: 7.2 },
  { kind: 'cove', d0: 7.2, d1: 8.2 },
  { kind: 'headland', d0: 8.2, d1: 11.5 },
];

/**
 * The camera frames the comparison: both convoys, with MARGIN_D on each side,
 * eased (never cut). Scale between MIN_SCALE (spread far apart) and 1 (close together); the lanes keep their place on
 * the screen as it zooms. Opens on home port. Scrubbing and reduced motion take that month's framing at once.
 */
export const CAMERA = { marginD: 0.3, minScale: 0.55, maxScale: 1, easeSeconds: 0.9 } as const;
