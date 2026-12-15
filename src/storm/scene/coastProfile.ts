/**
 * The coast's shape along the course (world units), from COAST's stretches: for every x, the near land's skyline, the
 * top of its cliff, its shoreline and what it is made of (how rocky and dark, how much farmed, a beach), and the two
 * ranges behind it: the nearer ridges (midY) and the far moors (farY), paler and cooler with distance. The view is
 * from a little above the sea, so the land stands up above the horizon; only past the far headland does the sea run
 * out to it. Each stretch has its own character, varied along it by its own noise, and stretches blend into each
 * other over a short run, so there is never a seam. The shoreline moves: coves cut back toward the horizon, points
 * and headlands stand out, the lee shore runs out in reefs. Home port is painted from the harbor frame (home.ts): the
 * coast's land runs on behind it, its skyline just under home's ridge, and comes out from under it either side.
 */
import { t } from '../../i18n';
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { COAST, HARBORS, HORIZON, SHORELINE_Y, courseX, homeX, homeY } from './geom';
import { COAST_X0, COAST_X1 } from './camera';
import { ridgeY, spurShoreY } from './terrain';

/** the land is painted from here to there (a little past what the camera may show) */
export const LAND_X0 = COAST_X0 - 160;
export const LAND_X1 = COAST_X1 + 160;
/** the near land's tiles cover these heights (world y) */
export const LAND_Y0 = -150;
export const LAND_Y1 = 600;
/** the lowest the shore comes (the lanes' water starts below SHORELINE_Y - 4) */
export const SHORE_MAX = SHORELINE_Y - 4;
/** the home painting's place on the coast (world): the spur's tip on the left, where it gives way on the right */
export const HOME_SPAN = { tip: homeX(694), west: homeX(1004), quayHead: homeX(1600), fade0: homeX(2130), fade1: homeX(2420) };

const STEP = 4;
const N = Math.ceil((LAND_X1 - LAND_X0) / STEP) + 1;

export interface Profile {
  /** skyline, cliff top, shoreline (world y) */
  top: Float32Array;
  cliff: Float32Array;
  shore: Float32Array;
  /** 0 … 1: how rocky and dark (the lee shore), how farmed, how much beach */
  rock: Float32Array;
  farm: Float32Array;
  beach: Float32Array;
  /** 0 … 1: the coast's own land shows here (0 where home port's painting stands in front of it) */
  land: Float32Array;
  /** the nearer ridges' and the far moors' skylines (world y) */
  mid: Float32Array;
  far: Float32Array;
}

export const sstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** the lee shore's knolls (rounded hills with crags on them) and the gullies cut between them, along the course (world x) */
export const LEE_KNOLLS: readonly { x: number; h: number; w: number }[] = (() => {
  const r = new Rand(9911);
  const out: { x: number; h: number; w: number }[] = [];
  for (let x = -3000; x < -260; x += r.range(110, 300)) out.push({ x: x + r.range(-40, 40), h: r.range(30, 92), w: r.range(46, 120) });
  return out;
})();
export const LEE_GULLIES: readonly { x: number; d: number; w: number }[] = (() => {
  const r = new Rand(9917);
  const out: { x: number; d: number; w: number }[] = [];
  for (let x = -2800; x < -500; x += r.range(380, 760)) out.push({ x: x + r.range(-60, 60), d: r.range(14, 30), w: r.range(22, 38) });
  return out;
})();
const gauss2 = (x: number, c: number, w: number): number => Math.exp(-(((x - c) / w) ** 2));
const knollRise = (x: number): number => LEE_KNOLLS.reduce((s, k) => s + k.h * gauss2(x, k.x, k.w), 0);
const gullyCut = (x: number): number => LEE_GULLIES.reduce((s, g) => s + g.d * gauss2(x, g.x, g.w), 0);

/** a little fractal noise along x, about -0.5 … 0.5 */
export function wobble(seed: number): (x: number, scale: number) => number {
  const n = makeNoise2D(seed);
  return (x, scale) => n(x / scale, 0.37) * 0.6 + n((x / scale) * 2.3 + 11, 1.7) * 0.28 + n((x / scale) * 5.1 + 3, 2.9) * 0.12 - 0.5;
}

/** home's ridge in world y at world x (its east shoulder past the town) */
export const homeRidge = (x: number): number => homeY(ridgeY(1600 + (x - homeX(1600))));

interface Shape {
  top: number;
  cliff: number;
  shore: number;
  rock: number;
  farm: number;
  beach: number;
}

/** a cove's bite out of the shore at x: 0 outside, 1 at its back (a rounded, slightly lopsided bay) */
const bite = (x: number, a: number, b: number, skew = 0): number => {
  const u = clamp((x - a) / (b - a), 0, 1);
  const v = Math.pow(u, 1 + skew);
  return Math.pow(Math.sin(Math.PI * v), 0.7);
};

/** each stretch's shape, varied along it by its own noise */
function stretchShape(kind: string, i: number, x0: number, x1: number): (x: number) => Shape {
  const w = wobble(9100 + i * 37);
  const w2 = wobble(9300 + i * 41);
  const mid = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  return (x: number): Shape => {
    switch (kind) {
      case 'leeShore': {
        // low dark country broken into rocky knolls, a ragged bank of black rock along the water; by the spur the
        // shore draws back into a cove at the spur's foot, the land rising toward it
        const knoll = Math.pow(Math.max(0, w(x + 300, 70) + 0.08), 1.4) * 40 + Math.max(0, w2(x + 40, 22)) * 10 + knollRise(x) - gullyCut(x);
        // the land climbs to the spur: home's hill comes down on its west side to the lee shore, its toe the spur's tip,
        // so beyond the spur the lee shore's own slopes run up the hill's flank (no old sea between them)
        const flank = sstep(HOME_SPAN.tip - 820, HOME_SPAN.tip + 10, x);
        const low = 386 + 30 * w(x, 260) + 10 * w2(x, 50) - knoll;
        const toe = x < HOME_SPAN.tip ? homeY(266) + 14 : spurShoreY(x) - 2;
        const top = low + (toe + 6 * w2(x, 24) - low) * Math.pow(flank, 1.35);
        // (the shore lies well back, so its reefs run out over open water in front of it)
        const coves = 30 * bite(x, -2440, -2250, 0.3) + 20 * bite(x, -1760, -1620) + 14 * bite(x, -2000, -1930);
        const inlet = 20 * sstep(HOME_SPAN.west - 90, HOME_SPAN.west - 60, x);
        const back = 30 + 8 * w(x + 50, 70);
        const shore = SHORE_MAX - 1 + 3 * w2(x, 30) - coves - Math.max(inlet, back * (1 - sstep(HOME_SPAN.tip, HOME_SPAN.west - 70, x)));
        return { top, cliff: shore - (8 + 22 * (0.5 + w(x + 900, 110))), shore, rock: 1, farm: 0.05, beach: 0 };
      }
      case 'home': {
        // under home's painting its ridge; past it (its east end) the hill's shoulder running on toward the cliffs
        const rid = homeRidge(Math.min(x, HOME_SPAN.fade1)) + 6;
        const on = sstep(HOME_SPAN.fade0, HOME_SPAN.fade1 + 200, x);
        const top = rid + (196 + 30 * w(x, 200) - rid) * on;
        // (the basin behind the breakwater: open water back to the harbor front, its east side on a slant)
        const basin = sstep(HOME_SPAN.quayHead - 16, HOME_SPAN.quayHead, x) * (1 - sstep(homeX(1790), homeX(1884), x));
        const shore = SHORE_MAX - 1 + 2 * w2(x, 30) - (SHORE_MAX - homeY(650)) * basin;
        return { top, cliff: shore - 30 - 30 * on, shore, rock: 0.5, farm: 0.6, beach: 0 };
      }
      case 'cliffs': {
        // high fields above a tall cliff that steps up and down along its length; a point standing out, a small
        // cove where a stream comes down
        const top = 214 + 52 * w(x, 280) + 12 * w2(x, 60);
        const cove = bite(x, mid + half * 0.12, mid + half * 0.8, -0.35);
        const shore = SHORE_MAX - 1 + 3 * w2(x, 50) - 18 * cove;
        const h = (64 + 52 * (0.5 + w(x + 400, 150)) + 10 * w2(x + 77, 30)) * (1 - 0.5 * cove);
        return { top, cliff: shore - h, shore, rock: 0.55, farm: 0.7, beach: 0.5 * cove };
      }
      case 'cove': {
        // a bay: the shore drawn far back to a beach, the land low behind it, cliffs on its points
        const b = bite(x, x0 - 30, x1 + 30, 0.2);
        const top = 262 + 26 * w(x, 160) + 40 * b;
        const shore = SHORE_MAX - 46 * b + 3 * w2(x, 30);
        return { top, cliff: shore - (28 + 44 * (1 - b)), shore, rock: 0.35, farm: 0.5, beach: b };
      }
      case 'harbor': {
        // a combe running down to the town: the hills either side, the harbor front low by the water
        const c = clamp(1 - Math.pow(Math.abs(x - mid) / (half * 1.15), 2), 0, 1);
        const top = 230 + 60 * c + 16 * w(x, 120);
        const shore = SHORE_MAX - 2;
        return { top, cliff: shore - 8 - 48 * (1 - clamp(c * 1.6, 0, 1)), shore, rock: 0.3, farm: 0.8, beach: 0 };
      }
      case 'fields': {
        // farmland rolling down to a low cliff and a stony shore, a small cove
        const top = 250 + 34 * w(x, 240) + 8 * w2(x, 50);
        const cove = bite(x, mid - half * 0.2, mid + half * 0.15);
        const shore = SHORE_MAX - 1 + 3 * w2(x, 40) - 18 * cove;
        return { top, cliff: shore - (26 + 22 * (0.5 + w(x + 200, 90))) * (1 - 0.6 * cove), shore, rock: 0.3, farm: 1, beach: 0.7 * cove };
      }
      case 'headland':
      default: {
        // the far headland: rising to a high moor, its cliffs the tallest on the coast, ending in a sheer point
        const rise = sstep(x0, x0 + 520, x);
        // (the moor falls away toward the point, then the point drops sheer to the sea: open water past it)
        // (its end: the moor's edge falls steeply to the point, the whole fall a face of rock turned from the light)
        const fall = sstep(3200, 3420, x);
        const end = sstep(3380, 3540, x);
        const shore = SHORE_MAX - 1 + 3 * w2(x, 40) - 10 * fall;
        const top0 = 226 - 90 * rise + 30 * w(x, 200) + 16 * w(x + 50, 90) + 6 * w2(x, 40) + 50 * fall;
        const top = top0 + (shore - top0) * sstep(3330, 3545, x);
        const h = (60 + 70 * rise + 18 * w(x + 300, 80)) * (1 - end);
        const bare = sstep(3300, 3430, x);
        const cliff = Math.min(shore - 6, shore - h) * (1 - bare) + (top + 4) * bare;
        return { top, cliff, shore, rock: 0.6 + 0.3 * rise, farm: 0.35 - 0.25 * rise, beach: 0 };
      }
    }
  };
}

/** the towns' extents (world x): each stands in a combe, its harbor front low by the water */
const TOWN_SPANS = HARBORS.map((h) => {
  const mouth = courseX(h.d);
  const big = h.id === '1m';
  // (the houses at home's scale: wide enough for them, the rows climbing the combe and drawing in as they go)
  return { mouth, big, x0: mouth - (big ? 440 : 310), x1: mouth + (big ? 70 : 44), rows: big ? 10 : 7, pinch: big ? 0.46 : 0.52, s: big ? 1.85 : 1.7 };
});

let prof: Profile | null = null;

export function profile(): Profile {
  if (prof) return prof;
  const p: Profile = {
    top: new Float32Array(N),
    cliff: new Float32Array(N),
    shore: new Float32Array(N),
    rock: new Float32Array(N),
    farm: new Float32Array(N),
    beach: new Float32Array(N),
    land: new Float32Array(N),
    mid: new Float32Array(N),
    far: new Float32Array(N),
  };
  const shapes = COAST.map((st, i) => stretchShape(st.kind, i, courseX(st.d0), courseX(st.d1)));
  const wm = wobble(9701);
  const wf = wobble(9721);
  // summits: sharpened ridged noise, so the ranges have peaks, saddles and shoulders, not one rolling line
  const rn = makeNoise2D(9733);
  const peak = (x: number, sc: number, sd: number): number => Math.pow(1 - Math.abs(2 * rn(x / sc + sd, sd * 0.37) - 1), 1.7);
  const BL = 60;
  for (let i = 0; i < N; i++) {
    const x = LAND_X0 + i * STEP;
    let tw = 0;
    const acc: Shape = { top: 0, cliff: 0, shore: 0, rock: 0, farm: 0, beach: 0 };
    COAST.forEach((st, k) => {
      const x0 = courseX(st.d0);
      const x1 = courseX(st.d1);
      const wgt = (k === 0 ? 1 : sstep(x0 - BL, x0 + BL, x)) * (k === COAST.length - 1 ? 1 : 1 - sstep(x1 - BL, x1 + BL, x));
      if (wgt <= 0) return;
      const s = shapes[k]!(x);
      tw += wgt;
      acc.top += s.top * wgt;
      acc.cliff += s.cliff * wgt;
      acc.shore += s.shore * wgt;
      acc.rock += s.rock * wgt;
      acc.farm += s.farm * wgt;
      acc.beach += s.beach * wgt;
    });
    let shore = Math.min(SHORE_MAX, acc.shore / tw);
    let top0 = acc.top / tw;
    let cl = acc.cliff / tw;
    // home's hill runs on east of the town as its own slope (its skyline, its low cliff) and gives way to the coast's
    // land only by the end of its fade: so the two skylines and the two cliffs lie one on the other where they overlap
    if (x > HOME_SPAN.quayHead) {
      const kk = sstep(HOME_SPAN.fade1 - 100, HOME_SPAN.fade1, x);
      const rid = homeRidge(Math.min(x, HOME_SPAN.fade1)) + 6;
      top0 = rid + (top0 - rid) * kk;
      const low = sstep(HOME_SPAN.quayHead, HOME_SPAN.quayHead + 80, x) * (1 - sstep(HOME_SPAN.fade1 - 60, HOME_SPAN.fade1 + 420, x));
      cl = shore - ((shore - cl) * (1 - low) + 16 * low);
    }
    // a town's combe: the land opens to it, the cliff comes down to a low harbor front along the town
    for (const t of TOWN_SPANS) {
      const k = sstep(t.x0 - 90, t.x0 + 10, x) * (1 - sstep(t.x1 - 10, t.x1 + 90, x));
      if (k <= 0) continue;
      const u = clamp(1 - Math.abs(x - (t.x0 + t.x1) / 2) / ((t.x1 - t.x0) * 0.62), 0, 1);
      shore = shore + (SHORE_MAX - 2 - shore) * k;
      top0 = top0 + (Math.max(top0, 214 + 60 * Math.sqrt(u)) - top0) * k;
      cl = cl + (shore - 9 - cl) * k;
    }
    const top = Math.min(top0, shore - 0.5);
    p.top[i] = top;
    p.shore[i] = shore;
    p.cliff[i] = clamp(cl, Math.min(top + 8, shore - 0.5), shore - 0.5);
    p.rock[i] = acc.rock / tw;
    p.farm[i] = acc.farm / tw;
    p.beach[i] = acc.beach / tw;
    // home's painting stands in front from its spur to where it gives way on the right
    p.land[i] = 1 - sstep(HOME_SPAN.west - 50, HOME_SPAN.west + 10, x) * (1 - sstep(HOME_SPAN.fade0, HOME_SPAN.fade1, x));
    // the nearer ridges: higher behind home, falling away past the far headland to its own far point
    const behind = sstep(-1500, -900, x) * (1 - sstep(300, 900, x));
    const tail = sstep(3120, 3350, x);
    const m = 156 + 76 * wm(x, 460) + 26 * wm(x + 70, 130) + 8 * wm(x + 9, 40) + 2.5 * wm(x, 9) - 50 * behind;
    p.mid[i] = (m - 14 * peak(x, 210, 3) - 5 * peak(x, 70, 7)) * (1 - tail) + (HORIZON + 6) * tail;
    // the far moors: a long pale range, its passes dipping; gone by the headland's point
    const ftail = sstep(3020, 3330, x);
    const f = 52 + 120 * wf(x, 640) + 40 * wf(x + 30, 170) + 10 * wf(x, 45) + 2 * wf(x, 10);
    p.far[i] = (f - 34 * peak(x, 300, 1) - 12 * peak(x, 110, 5) - 3 * peak(x, 40, 9)) * (1 - ftail) + (HORIZON + 4) * ftail;
  }
  prof = p;
  return p;
}

const at = (arr: Float32Array, x: number): number => {
  const f = (x - LAND_X0) / STEP;
  const i = Math.max(0, Math.min(N - 2, Math.floor(f)));
  const t = clamp(f - i, 0, 1);
  return arr[i]! + (arr[i + 1]! - arr[i]!) * t;
};

export const topY = (x: number): number => at(profile().top, x);
export const cliffY = (x: number): number => at(profile().cliff, x);
export const shoreY = (x: number): number => at(profile().shore, x);
export const rockAt = (x: number): number => at(profile().rock, x);
export const farmAt = (x: number): number => at(profile().farm, x);
export const beachAt = (x: number): number => at(profile().beach, x);
export const landAt = (x: number): number => at(profile().land, x);
export const midY = (x: number): number => at(profile().mid, x);
export const farY = (x: number): number => at(profile().far, x);

/** the destination harbors' places: the mouth (on the course) and the town's extent beside it */
export const HARBOR_TOWNS = HARBORS.map((h, i) => ({
  id: h.id,
  value: h.value,
  ...TOWN_SPANS[i]!,
  label: TOWN_SPANS[i]!.big ? t`$1 million harbor` : t`$100,000 harbor`,
}));

/** whether (x, y) is inside a town's footprint (a wedge: the harbor front wide, the rows drawing in as they climb the
 *  combe, its edge ragged), grown by `pad`: the fields and the heath leave it to the houses and run on round it */
export function inTownFoot(x: number, y: number, pad = 0): boolean {
  for (const t of HARBOR_TOWNS) {
    if (x < t.x0 - 60 || x > t.x1 + 60) continue;
    const front = shoreY(t.mouth) + 0.5 - 60;
    const ht = t.rows * 12.5 * t.s * 0.82;
    const dy = front + 12 - y;
    if (dy < -24 || dy > ht + pad) continue;
    const u = clamp(dy / ht, 0, 1);
    const w = t.x1 - t.x0;
    const cx = (t.x0 + t.x1) / 2;
    const ragged = 12 * Math.sin(y * 0.11 + t.mouth) + 7 * Math.sin(y * 0.29 + 1.7);
    const half = (w / 2) * (1 - t.pinch * Math.pow(u, 1.1)) + pad + ragged * (0.3 + u);
    if (Math.abs(x - cx) < half) return true;
  }
  return false;
}
