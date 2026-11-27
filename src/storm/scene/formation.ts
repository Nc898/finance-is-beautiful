/**
 * A convoy's formation (pure, deterministic): where each boat sails relative to the convoy's position, so the
 * course's x stays the money (geom.ts: courseX, LANES, boatScale, FORMATION_HALF_D).
 *
 * An orderly fleet in loose, staggered rows: ROWS rows in depth across the lane band (row 0 nearest the viewer, the
 * rows at fixed depths), five places in the even rows and six in the odd ones, set half a place apart, so a nearer boat
 * overlaps only the ends of the boats behind it and there is clear water between hulls. 49 places: the market's 49 and
 * your convoy of 49 are laid out exactly alike. The flagship (the first boat) sails at the front, in the middle, at the
 * convoy's exact position; the k-th boat takes the k-th place, filled from the flag outward and back, so a few boats
 * sail close round the flag.
 *
 * Across the course the places are spaced by the boats' size (boatScale(n)) and squeezed in only as far as the fleet
 * needs to stay within FORMATION_HALF_D. A boat keeps its row (its depth) while it is in the convoy: it only makes more
 * or less way along its heading, so no boat moves sideways, and boats in a row keep their order at least SPACE apart.
 * A tow pulls the towed boat astern of its tower (TOW apart), when both are in one row (the tower next ahead) or in
 * neighbouring rows; a tow the formation cannot hold is not shown (the battered boat lies under its jury rig).
 */
import { COURSE, FORMATION_HALF_D, LANES } from './geom';

export type LaneId = 'yours' | 'market';

/** rows in depth in each lane band */
export const ROWS = 9;
/** world px: the most a boat's offset may be either side of the convoy's position */
export const HALF = FORMATION_HALF_D * COURSE.league;
/** a hull's length at a boat scale (world px); the least distance between two boats in one row; a towed boat astern */
export const hullLen = (s: number): number => 101 * s;
export const spaceOf = (s: number): number => hullLen(s) * 1.06;
export const towOf = (s: number): number => hullLen(s) * 1.3;

export interface Station {
  row: number;
  /** place across the row, in place-widths from the flag (whole in even rows, halves in odd ones) */
  col: number;
}

/** the 49 places in the order boats take them */
export const STATIONS: readonly Station[] = (() => {
  const all: Station[] = [];
  for (let row = 0; row < ROWS; row++) {
    const cols = row % 2 === 0 ? [-2, -1, 0, 1, 2] : [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
    for (const col of cols) all.push({ row, col });
  }
  // nearest the flag first: across a little before back, ahead before astern at equal distance
  const m = (s: Station): number => Math.abs(s.col) + 0.42 * s.row - (s.col > 0 ? 0.01 : 0);
  return all.sort((a, b) => m(a) - m(b));
})();
export const STATION_COUNT = STATIONS.length;

export const stationRT = (k: number): Station => STATIONS[k]!;

/**
 * The depth band the rows span in a lane: the market's band, and for yours a band of the same height set a little above
 * the lane's near edge, so a boat's name hanging under the nearest row clears the labels below, and a convoy of 49 has
 * exactly the market's row gaps.
 */
export function bandOf(lane: LaneId): { y0: number; y1: number } {
  if (lane === 'market') return LANES.market;
  const y0 = LANES.yours.y0 - 4;
  return { y0, y1: y0 + (LANES.market.y1 - LANES.market.y0) };
}

/** the world y of a row in a lane: row 0 at the band's near edge, the last at its far edge */
export function rowY(lane: LaneId, row: number): number {
  const b = bandOf(lane);
  return b.y1 - (row * (b.y1 - b.y0)) / (ROWS - 1);
}

/** each place's own small offsets (in place-widths across, row gaps in depth), so the rows are loose, not ruled */
const jit = (k: number, salt: number): number => (((k * 7919 + salt * 104729) % 1000) / 1000 - 0.5) * 2;
export const jitterX = (k: number): number => (k === 0 ? 0 : jit(k, 1) * 0.09);
/** the world y of a place in a lane (its row's depth, a little off it) */
export function stationY(lane: LaneId, k: number): number {
  const b = bandOf(lane);
  const gap = (b.y1 - b.y0) / (ROWS - 1);
  return rowY(lane, STATIONS[k]!.row) + (k === 0 ? 0 : jit(k, 2) * 0.14 * gap);
}

/** the place-width across the course for these places at this boat scale (squeezed to stay within HALF) */
export function placeWidth(occ: readonly boolean[], s: number): number {
  let maxCol = 0;
  for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) maxCol = Math.max(maxCol, Math.abs(STATIONS[k]!.col));
  const w = hullLen(s) * 1.16;
  return maxCol > 0 ? Math.min(w, HALF / maxCol) : w;
}

export interface Tow {
  /** stations of the tower and of the boat in tow */
  tower: number;
  towed: number;
}

export interface Solved {
  /** offset (world px) per station, NaN for an empty one */
  x: Float64Array;
  /** the tows the formation holds (the others are not shown) */
  tows: Tow[];
}

/** the occupied places of each row, ahead (largest col) to astern */
function rowsOf(occ: readonly boolean[]): number[][] {
  const rows: number[][] = Array.from({ length: ROWS }, () => []);
  for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) rows[STATIONS[k]!.row]!.push(k);
  for (const l of rows) l.sort((a, b) => STATIONS[b]!.col - STATIONS[a]!.col);
  return rows;
}

/** can the formation hold this tow: one row with the tower next ahead, or neighbouring rows */
function holdable(t: Tow, rows: number[][]): boolean {
  const a = STATIONS[t.tower]!;
  const b = STATIONS[t.towed]!;
  if (a.row === b.row) {
    const l = rows[a.row]!;
    return l.indexOf(t.tower) + 1 === l.indexOf(t.towed);
  }
  return Math.abs(a.row - b.row) <= 1;
}

/**
 * The offsets of the occupied places (occ[k]) at boat scale s, with these tows and the flagship's place pinned at 0:
 * relaxation from the places' own offsets. Pure: the same places, scale and tows always give the same formation.
 */
export function solve(occ: readonly boolean[], tows: readonly Tow[], flag: number, s: number): Solved {
  const w = placeWidth(occ, s);
  const SPACE = spaceOf(s);
  const TOW = towOf(s);
  const pref = new Float64Array(STATION_COUNT).fill(NaN);
  for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) pref[k] = (STATIONS[k]!.col + jitterX(k)) * w;
  if (flag >= 0 && occ[flag]) pref[flag] = 0;
  const rows = rowsOf(occ);
  const clampH = (x: number): number => Math.max(-HALF, Math.min(HALF, x));
  const run = (list: readonly Tow[]): Float64Array => {
    const x = Float64Array.from(pref);
    const push = (a: number, b: number, gap: number): void => {
      const v = gap - (x[a]! - x[b]!);
      if (v <= 0) return;
      if (a === flag) x[b]! -= v;
      else if (b === flag) x[a]! += v;
      else {
        x[a]! += v / 2;
        x[b]! -= v / 2;
      }
    };
    for (let it = 0; it < 30; it++) {
      for (const t of list) push(t.tower, t.towed, TOW);
      for (const l of rows) for (let i = 1; i < l.length; i++) push(l[i - 1]!, l[i]!, SPACE);
      for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) x[k] = k === flag ? 0 : clampH(x[k]!);
    }
    // last, each row's spacing exactly (never given up for a tow: two boats in one row never overlap)
    for (const l of rows) {
      for (let i = 1; i < l.length; i++) x[l[i]!] = Math.min(x[l[i]!]!, x[l[i - 1]!]! - SPACE);
      for (let i = l.length - 1; i >= 0; i--) {
        const lo = i === l.length - 1 ? -HALF : x[l[i + 1]!]! + SPACE;
        if (x[l[i]!]! < lo && l[i] !== flag) x[l[i]!] = lo;
      }
    }
    return x;
  };
  const cand = tows.filter((t) => occ[t.tower] && occ[t.towed] && holdable(t, rows));
  let x = run(cand);
  const ok = (t: Tow): boolean => x[t.tower]! - x[t.towed]! >= TOW - 1.5;
  const kept = cand.filter(ok);
  if (kept.length < cand.length) x = run(kept);
  return { x, tows: kept.filter(ok) };
}

/** the places of a convoy of n boats (the k-th boat at the k-th place), for the settled formation */
export function canonical(n: number): boolean[] {
  const occ = new Array<boolean>(STATION_COUNT).fill(false);
  for (let k = 0; k < Math.min(n, STATION_COUNT); k++) occ[k] = true;
  return occ;
}
