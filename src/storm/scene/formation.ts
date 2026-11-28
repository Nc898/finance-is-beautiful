/**
 * A convoy's formation (pure, deterministic): where each boat sails relative to the convoy's position, so the
 * course's x stays the money (geom.ts: courseX, LANES, boatScale, FORMATION_HALF_D).
 *
 * An orderly fleet in loose, staggered rows: up to ROWS rows in depth across the lane band (row 0 nearest the viewer),
 * five places in the even rows and four in the odd ones, set half a place apart. The places are a name's width apart
 * ON THE SCREEN (NAME_PX css px at the camera's zoom, and never under NAME_W world px), so the names under the boats
 * read however far the camera has pulled back, and the first nine boats sail in two rows, the next
 * five in a third; only the larger convoys fill the rows beyond, closer in depth. The rows' depths follow how many rows
 * are in use (rowGap): few rows are far apart in depth (a name under one row never sits on the next row's hulls),
 * many share the band. 50 places. The flagship (the first boat) sails at the front, in the middle, at the convoy's
 * exact position; the k-th boat takes the k-th place, filled from the flag outward and back.
 *
 * Across the course the places are NAME_W apart, wider for the few big boats, and squeezed in only as far as the
 * fleet needs to stay within FORMATION_HALF_D. A boat keeps its row (its depth) while it is in the convoy: it only makes more
 * or less way along its heading, so no boat moves sideways, and boats in a row keep their order at least SPACE apart.
 * A tow pulls the towed boat astern of its tower (TOW apart), when both are in one row (the tower next ahead) or in
 * neighbouring rows; a tow the formation cannot hold is not shown (the battered boat lies under its jury rig).
 */
import { COURSE, FORMATION_HALF_D, LANES } from './geom';

export type LaneId = 'yours' | 'market';

/** rows in depth in each lane band */
export const ROWS = 11;
/** world px between the places of a row: room for a name (about 110 px of type) under each boat, at the least */
export const NAME_W = 120;
/** css px between the places of a row on the screen: the widest name (about 88 px) with water either side, so a name
 *  under one boat never covers its neighbour's. (2026-11-28, the owner: half the boats had no name; at the camera's
 *  zoom 120 world px came to 78 css px on a laptop, and the names faded out on top of each other.) */
export const NAME_PX = 104;
/** the most world px between two rows (a convoy of two rows spreads over the whole band: a name of two lines and an
 *  amount hangs clear of the next row's hulls) */
const ROW_GAP_MAX = 84;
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
    const cols = row % 2 === 0 ? [-2, -1, 0, 1, 2] : [-1.5, -0.5, 0.5, 1.5];
    for (const col of cols) all.push({ row, col });
  }
  // nearest the flag first, the first two rows (nine boats) before the third (fourteen), then the rest: ahead before
  // astern at equal distance
  const depth = (r: number): number => (r < 2 ? 0.95 * r : r === 2 ? 4.1 : 7 + 0.95 * r);
  const m = (s: Station): number => Math.abs(s.col) + depth(s.row) - (s.col > 0 ? 0.01 : 0);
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

/** the world px between two neighbouring rows when `used` rows are in use: wide for two, sharing the band for more */
export function rowGap(lane: LaneId, used: number): number {
  const b = bandOf(lane);
  return used < 2 ? 0 : Math.min(ROW_GAP_MAX, (b.y1 - b.y0) / (used - 1));
}

/** the world y of a row in a lane when `used` rows are in use: row 0 at the band's near edge, the rest behind it */
export function rowY(lane: LaneId, row: number, used = ROWS): number {
  return bandOf(lane).y1 - row * rowGap(lane, used);
}

/** how many rows the occupied places use (down to the farthest occupied row) */
export function rowsUsed(occ: readonly boolean[]): number {
  let used = 1;
  for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) used = Math.max(used, STATIONS[k]!.row + 1);
  return used;
}

/** each place's own small offset across (in place-widths), so the rows are loose, not ruled */
const jit = (k: number, salt: number): number => (((k * 7919 + salt * 104729) % 1000) / 1000 - 0.5) * 2;
export const jitterX = (k: number): number => (k === 0 ? 0 : jit(k, 1) * 0.03);
/** the world y of a place in a lane (its row's depth) */
export function stationY(lane: LaneId, k: number, used = ROWS): number {
  return rowY(lane, STATIONS[k]!.row, used);
}

/** the place-width across the course for these places at this boat scale and the camera's zoom (css px per world px):
 *  a name's width on the screen (more for a few big boats), squeezed to stay within HALF */
export function placeWidth(occ: readonly boolean[], s: number, pxPerWorld = 1): number {
  let maxCol = 0;
  for (let k = 0; k < STATION_COUNT; k++) if (occ[k]) maxCol = Math.max(maxCol, Math.abs(STATIONS[k]!.col));
  const w = Math.max(NAME_W, hullLen(s) * 1.4, NAME_PX / Math.max(pxPerWorld, 0.2));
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
  /** the world y of each row, for the rows in use */
  y: Float64Array;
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
 * The offsets of the occupied places (occ[k]) at boat scale s and the camera's zoom, with these tows and the flagship's
 * place pinned at 0: relaxation from the places' own offsets. Pure: the same places, scale, zoom and tows always give
 * the same formation.
 */
export function solve(occ: readonly boolean[], tows: readonly Tow[], flag: number, s: number, pxPerWorld = 1): Solved {
  const w = placeWidth(occ, s, pxPerWorld);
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
  const used = rowsUsed(occ);
  const y = Float64Array.from({ length: ROWS }, (_, r) => rowY('yours', r, used));
  return { x, y, tows: kept.filter(ok) };
}

/** the places of a convoy of n boats (the k-th boat at the k-th place), for the settled formation */
export function canonical(n: number): boolean[] {
  const occ = new Array<boolean>(STATION_COUNT).fill(false);
  for (let k = 0; k < Math.min(n, STATION_COUNT); k++) occ[k] = true;
  return occ;
}
