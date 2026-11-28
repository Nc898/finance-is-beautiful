/**
 * Weather the Storm: the engine. Pure and deterministic, full float64 precision; nothing in here rounds (display
 * formatting lives in ./format.ts). See docs/STORM_SPEC.md and the contract in ../types.ts.
 *
 * Real industry returns (./data.ts, generated). $10,000 in today's money is put to sea at the end of the month before
 * the start (June 1969 unless the reader picks a later year: see setStart). Per industry i and month m (0 = July 1969):
 *   value_i(m) = 10,000 × Π_{start ≤ k ≤ m} (1 + r_i(k)) × CPI[start] ÷ CPI[m + 1]   (the whole stake in that industry)
 *   fleet S    = mean of value_i over the boats in S                                   (split equally, then buy and hold)
 *   whole      = the mean over all 49
 * Everything is in today's dollars: inflation is taken out month by month. The weather (the whole market's fall from
 * its peak, the squalls) and the storms are the market's own history, whenever the reader starts.
 */
import { FLEET_MAX, FLEET_MIN, SQUALL_FALL, STAKE, TOW_AT, WAVE_AHEAD, courseD } from '../types';
import type { BoatState, Convoy, CourseBoat, Ghost, MonthRow, Spread, StormSnapshot, Weather } from '../types';
import { CPI, DATA_MONTHS, DATA_START, INDUSTRIES, RETURNS_BP } from './data';
import { monthName, monthShort } from './format';

export { FLEET_MARKS, FLEET_MAX, FLEET_MIN, STAKE } from '../types';
export type { BoatState, MonthRow, Spread, StormFrame, StormLabel, StormSceneAPI, StormSnapshot, Weather } from '../types';
export type { Convoy, CourseBoat, Ghost, StormLane } from '../types';
export { DAMAGE, SQUALL_FALL, TOW_AT, WAVE_AHEAD, courseD, courseValue } from '../types';
export { CPI_FILLED, DATA_FETCHED, DATA_LAST, DATA_MONTHS, DATA_START, INDUSTRIES, SOURCES } from './data';
export * from './format';

const N = INDUSTRIES.length;
const M = DATA_MONTHS;

/** the draws of the spread: fleets of one size at random */
export const SPREAD_DRAWS = 2000;

export const monthCount = (): number => M;
/** The month before the first: the moment the money goes to sea at a July 1969 start (the end of June 1969), when
 *  everything is worth the stake itself. The clock may stand there. */
export const SEA = -1;
const clampMonth = (m: number): number => Math.min(M - 1, Math.max(SEA, Number.isFinite(m) ? m : 0));

/** The whole month the clock shows. */
export function statementMonth(month: number): number {
  return Math.floor(clampMonth(month) + 1e-9);
}

export const yearOf = (m: number): number => DATA_START.year + Math.floor((DATA_START.month - 1 + m) / 12);
export const monthOfYear = (m: number): number => (DATA_START.month - 1 + m) % 12;
/** the month index of a calendar month (month 0 … 11; may fall outside the data) */
export const monthIndex = (year: number, monthInYear: number): number => (year - DATA_START.year) * 12 + monthInYear - (DATA_START.month - 1);
export const monthLabel = (m: number): string => `${monthName(monthOfYear(m))} ${yearOf(m)}`;
export const monthShortLabel = (m: number): string => `${monthShort(monthOfYear(m))} ${yearOf(m)}`;

/* ---------------------------------------------------------------- the boats */

/** the stake put to sea in June 1969, at the end of each month (today's dollars): the history every start is cut from */
const VALUE0 = new Float64Array(N * M);
for (let i = 0; i < N; i++) {
  let growth = 1;
  for (let m = 0; m < M; m++) {
    growth *= 1 + RETURNS_BP[i][m] / 10_000;
    VALUE0[i * M + m] = (STAKE * growth * CPI[0]) / CPI[m + 1];
  }
}

/** the tables below have a column for every month and one before the first (SEA): month k is column k + 1 */
const C = M + 1;
/** value[i * C + k + 1]: the whole stake in industry i at the end of month k, put to sea at the start, today's dollars
 *  (up to the start: the stake itself). */
const VALUE = new Float64Array(N * C);
/** peak[i * C + k + 1]: the best that industry has been since the start, up to month k (so the start is calm). */
const PEAK = new Float64Array(N * C);
/** all 49 (from the start), month k at k + 1 */
const WHOLE = new Float64Array(C);
/** all 49 from June 1969: the market's own history (the weather and the storms) */
const WHOLE0 = new Float64Array(M);
for (let m = 0; m < M; m++) {
  let s = 0;
  for (let i = 0; i < N; i++) s += VALUE0[i * M + m];
  WHOLE0[m] = s / N;
}

/** the latest start the page offers: a year and more before the last month */
export const START_LAST = M - 13;
let START = 0;

/** The month the money goes to sea at the start of (0 = July 1969). */
export const startMonth = (): number => START;

/**
 * Put the stake to sea at the start of month `start` instead (the end of the month before it): every value from then
 * on is $10,000 times that industry's real growth since. Recounts the boats, the whole market and the peaks (a few
 * hundred thousand sums, well under a millisecond's worth of work per thousand) and forgets the spreads counted.
 */
export function setStart(start: number): void {
  const S = Math.min(START_LAST, Math.max(0, Math.round(Number.isFinite(start) ? start : 0)));
  START = S;
  for (let i = 0; i < N; i++) {
    const base = S === 0 ? STAKE : VALUE0[i * M + S - 1];
    let peak = STAKE;
    for (let k = SEA; k < M; k++) {
      // up to the start the money is the stake itself; from then it grows with the industry
      const v = k < S ? STAKE : (STAKE * VALUE0[i * M + k]) / base;
      VALUE[i * C + k + 1] = v;
      if (v > peak) peak = v;
      PEAK[i * C + k + 1] = peak;
    }
  }
  for (let k = SEA; k < M; k++) {
    let s = 0;
    for (let i = 0; i < N; i++) s += VALUE[i * C + k + 1];
    WHOLE[k + 1] = s / N;
  }
  for (const c of sizeCache.values()) c.months = new Array<Spread | undefined>(C);
  lastRow = null;
  trackCache.clear();
  ghostCache.clear();
}

/** The whole stake in industry i at month m (a whole month), today's dollars. */
export function industryValue(i: number, m: number): number {
  return VALUE[i * C + statementMonth(m) + 1];
}

/** The stake in industry i at month m, against its own best so far: how far below it is, 0 … 1. */
export function industryDrawdown(i: number, m: number): number {
  const k = statementMonth(m) + 1;
  return 1 - VALUE[i * C + k] / PEAK[i * C + k];
}

/** The fleet's total: the mean of its boats' whole-stake values (today's dollars). */
export function fleetValue(industries: readonly number[], m: number): number {
  const k = statementMonth(m) + 1;
  let s = 0;
  for (const i of industries) s += VALUE[i * C + k];
  return s / industries.length;
}

export const wholeValue = (m: number): number => WHOLE[statementMonth(m) + 1];

/* ---------------------------------------------------------------- the weather */

/** the whole market's drawdown from its running peak since July 1969 (its history, whatever the start) */
const WHOLE_DRAWDOWN = new Float64Array(M);
/** how sharp each month's fall was for the whole fleet, 0 … 1 (October 1987 = 1) */
const SQUALL = new Float64Array(M);
{
  let peak = 0;
  const fall = new Float64Array(M);
  for (let m = 0; m < M; m++) {
    peak = Math.max(peak, WHOLE0[m]);
    WHOLE_DRAWDOWN[m] = 1 - WHOLE0[m] / peak;
    const prev = m === 0 ? STAKE : WHOLE0[m - 1];
    fall[m] = Math.max(0, 1 - WHOLE0[m] / prev);
  }
  // the scale is set by October 1987 itself, so it is 1 there whatever the other months do
  const worst = fall[monthIndex(1987, 9)];
  for (let m = 0; m < M; m++) SQUALL[m] = Math.min(1, fall[m] / worst);
}

export function weather(m: number): Weather {
  const k = statementMonth(m);
  // (before the first month: the calm of July 1969 itself)
  return k < 0 ? { drawdown: 0, squall: 0 } : { drawdown: WHOLE_DRAWDOWN[k], squall: SQUALL[k] };
}

/* ---------------------------------------------------------------- lightning */

/** A boat is struck by lightning in a month its industry lost this much or more (0.2 = 20%, in that month's own
 *  return, as the data library publishes it). Since July 1969 that happened 224 times across the 49 industries,
 *  bunched in the real crashes: 40 industries in October 1987, 25 in October 2008, 16 in March 2020. */
export const STRIKE_FALL = 0.2;
const STRIKE_BP = -STRIKE_FALL * 10_000;

/** Was industry i struck by lightning in month m (a whole month)? */
export function struck(i: number, m: number): boolean {
  const k = statementMonth(m);
  return k >= 0 && RETURNS_BP[i]![k]! <= STRIKE_BP;
}

/** The industries among these struck in month m, in the order given. */
export function strikes(industries: readonly number[], m: number): number[] {
  return industries.filter((i) => struck(i, m));
}

/** How many of the 49 industries were struck in month m. */
export function strikeCount(m: number): number {
  let c = 0;
  for (let i = 0; i < N; i++) if (struck(i, m)) c++;
  return c;
}

/** the whole fleet's month-on-month fall at month m (0.26 = it lost 26% that month), for the notes */
export function monthFall(m: number): number {
  const k = statementMonth(m);
  if (k < 0) return 0;
  return 1 - WHOLE0[k] / (k === 0 ? STAKE : WHOLE0[k - 1]);
}

/* ---------------------------------------------------------------- the fleets */

/** A small fast seeded generator (mulberry32), so every fleet is the same on every load. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The seed of the reader's draws. It was chosen once (tests/storm/engine.test.ts checks the result) so that the
 * opening single boat is an ordinary one: behind the whole fleet, like 36 of the 49, and not near either end. Every
 * later draw ("Another fleet") is simply the next seed, with no choosing.
 */
export const DRAW_SEED = 4;

/** A shuffle of all 49 industries: the draw's order of boats. Fleet n is its first n, so one more boat is one boat
 *  sailing in and one fewer is one sailing out (the fleet never reshuffles while the slider moves). */
const orderCache = new Map<number, number[]>();
function order(draw: number): number[] {
  if (draw < 0) return picks.get(Math.floor(draw)) ?? order(0);
  const d = Math.max(0, Math.floor(draw));
  let o = orderCache.get(d);
  if (!o) {
    const rand = rng(Math.imul(DRAW_SEED + d, 0x9e3779b1) ^ 0x51ed270b);
    o = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    if (orderCache.size > 64) orderCache.delete(orderCache.keys().next().value as number);
    orderCache.set(d, o);
  }
  return o;
}

/**
 * The reader's own choices. A fleet the reader picks by hand is registered as an order of all 49 (the picked boats
 * first, then the rest in the order they had) under a draw of its own, below zero, so that everything keyed by (n, draw)
 * keeps working: the slider still adds boats from the rest, and a new pick is a new draw (the caches never mix them).
 */
const picks = new Map<number, number[]>();
let nextPick = -1;

/** Register `boats` (distinct industry indexes, in the fleet's order) and return the draw that sails them. */
export function pickDraw(boats: readonly number[], after: number): number {
  const seen = new Set<number>();
  const head: number[] = [];
  for (const i of boats) {
    if (Number.isInteger(i) && i >= 0 && i < N && !seen.has(i)) {
      seen.add(i);
      head.push(i);
    }
  }
  const o = head.concat(order(after).filter((i) => !seen.has(i)));
  const d = nextPick--;
  picks.set(d, o);
  // keep the last few (the page only ever asks for the newest, and the tests for a handful)
  if (picks.size > 64) picks.delete(picks.keys().next().value as number);
  return d;
}

/** true when `draw` is a fleet the reader picked by hand */
export const isPicked = (draw: number): boolean => draw < 0;

const clampN = (n: number): number => Math.min(FLEET_MAX, Math.max(FLEET_MIN, Math.round(Number.isFinite(n) ? n : 1)));

/** The reader's fleet: n industry indexes, in a stable order (draw 0, 1, ...). */
export function fleet(n: number, draw: number): number[] {
  return order(draw).slice(0, clampN(n));
}

/* ---------------------------------------------------------------- the spread */

/** The fleets a spread counts: every possible one for n = 1, 48 and 49, otherwise SPREAD_DRAWS random ones. */
function fleetsFor(n: number): { fleets: number[][]; exact: boolean } {
  const all = Array.from({ length: N }, (_, i) => i);
  if (n === 1) return { fleets: all.map((i) => [i]), exact: true };
  if (n === N) return { fleets: [all], exact: true };
  if (n === N - 1) return { fleets: all.map((out) => all.filter((i) => i !== out)), exact: true };
  const rand = rng(Math.imul(n, 0x85ebca6b) ^ 0x2545f491);
  const pool = all.slice();
  const fleets: number[][] = [];
  for (let f = 0; f < SPREAD_DRAWS; f++) {
    // a partial shuffle: n distinct industries, every set equally likely
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(rand() * (N - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    fleets.push(pool.slice(0, n));
  }
  return { fleets, exact: false };
}

/** the value a fraction of the way through a sorted list (straight between the two nearest) */
function quantile(sorted: Float64Array, q: number): number {
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** one size: its fleets (drawn once) and the months already counted */
interface SizeCache {
  fleets: number[][];
  exact: boolean;
  /** one flat list of the fleets' boats (n each), so a month's sums run over plain typed memory */
  boats: Int16Array;
  months: (Spread | undefined)[];
  column: Float64Array;
}
const sizeCache = new Map<number, SizeCache>();

function sizeFor(n: number): SizeCache {
  let c = sizeCache.get(n);
  if (!c) {
    const { fleets, exact } = fleetsFor(n);
    const boats = new Int16Array(fleets.length * n);
    fleets.forEach((fl, f) => fl.forEach((i, k) => (boats[f * n + k] = i)));
    c = { fleets, exact, boats, months: new Array<Spread | undefined>(C), column: new Float64Array(fleets.length) };
    sizeCache.set(n, c);
  }
  return c;
}

/**
 * Fleets of n boats, across all the fleets of that size, at a whole month, in today's dollars for the whole stake.
 * The fleets of a size are drawn once (a fixed seed) and each month is counted when first asked for, then cached, so
 * a size costs about a millisecond a month and a whole timeline (spreadAll) a fraction of a second.
 */
export function spread(n: number, m: number): Spread {
  const size = clampN(n);
  const k = statementMonth(m) + 1;
  const c = sizeFor(size);
  const hit = c.months[k];
  if (hit) return hit;
  const K = c.fleets.length;
  const col = c.column;
  const whole = WHOLE[k];
  let behind = 0;
  for (let f = 0; f < K; f++) {
    let sum = 0;
    for (let j = f * size, end = j + size; j < end; j++) sum += VALUE[c.boats[j] * C + k];
    const v = sum / size;
    col[f] = v;
    if (v < whole) behind++;
  }
  col.sort();
  const s: Spread = {
    n: size,
    worst: col[0],
    p10: quantile(col, 0.1),
    median: quantile(col, 0.5),
    p90: quantile(col, 0.9),
    best: col[K - 1],
    behindWhole: behind / K,
    exact: c.exact,
  };
  c.months[k] = s;
  return s;
}

/** Count every month of a size at once (tests, and idle time). */
export function spreadAll(n: number): Spread[] {
  return Array.from({ length: M }, (_, m) => spread(n, m));
}

/* ---------------------------------------------------------------- rows and snapshots */

function boatState(n: number, i: number, k: number): BoatState {
  const whole = VALUE[i * C + k + 1];
  return { industry: i, value: whole / n, multiple: whole / STAKE, drawdown: 1 - whole / PEAK[i * C + k + 1] };
}

/** One whole month for the reader's fleet (the last one asked for is kept: the page asks every frame). */
let lastRow: { key: string; row: MonthRow } | null = null;
export function monthRow(n: number, draw: number, m: number): MonthRow {
  const k = statementMonth(m);
  const size = clampN(n);
  const key = `${size}|${Math.floor(draw)}|${k}|${START}`;
  if (lastRow?.key === key) return lastRow.row;
  const row = buildRow(size, draw, k);
  lastRow = { key, row };
  return row;
}

function buildRow(size: number, draw: number, k: number): MonthRow {
  const members = fleet(size, draw);
  return {
    month: k,
    label: monthLabel(k),
    shortLabel: monthShortLabel(k),
    year: yearOf(k),
    boats: members.map((i) => boatState(size, i, k)),
    fleetValue: fleetValue(members, k),
    wholeValue: WHOLE[k + 1],
    spread: spread(size, k),
    weather: weather(k),
  };
}

/** The moment the scene shows: the boats and the weather between whole months, the labels' row at the whole month. */
export function snapshot(n: number, draw: number, month: number): StormSnapshot {
  const t = clampMonth(month);
  const k = statementMonth(t);
  const size = clampN(n);
  const row = monthRow(size, draw, k);
  const next = Math.min(M - 1, k + 1);
  const f = Math.min(1, Math.max(0, t - k));
  if (f === 0 || next === k) return { month: t, statementMonth: k, row, boats: row.boats, weather: row.weather };
  const mix = (a: number, b: number) => a + (b - a) * f;
  const boats = fleet(size, draw).map((i) => {
    const a = boatState(size, i, k);
    const b = boatState(size, i, next);
    return { industry: i, value: mix(a.value, b.value), multiple: mix(a.multiple, b.multiple), drawdown: mix(a.drawdown, b.drawdown) };
  });
  const wa = weather(k);
  const wb = weather(next);
  return { month: t, statementMonth: k, row, boats, weather: { drawdown: mix(wa.drawdown, wb.drawdown), squall: mix(wa.squall, wb.squall) } };
}

/* ---------------------------------------------------------------- landmarks (for notes and tests) */

/** The least and the most any single industry is worth at month m: every fleet's total sits between them. */
export function industryRange(m: number): { min: number; max: number } {
  const k = statementMonth(m) + 1;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < N; i++) {
    const v = VALUE[i * C + k];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/** Industry indexes at a month, best first. */
export function ranking(m: number): number[] {
  const k = statementMonth(m) + 1;
  return Array.from({ length: N }, (_, i) => i).sort((a, b) => VALUE[b * C + k] - VALUE[a * C + k]);
}

/** How many of the 49 single boats are worth less than the whole fleet at month m. */
export function boatsBehindWhole(m: number): number {
  const k = statementMonth(m) + 1;
  let c = 0;
  for (let i = 0; i < N; i++) if (VALUE[i * C + k] < WHOLE[k]) c++;
  return c;
}

export interface Storm {
  /** the last month at the peak, and the month of the low */
  peak: number;
  low: number;
  /** the fall, peak to low (0.55 = 55%) */
  depth: number;
}

/** The whole fleet's falls of more than `threshold` (a fraction), peak to low, in order. */
export function storms(threshold = 0.2): Storm[] {
  const out: Storm[] = [];
  let peakAt = -1;
  let peakVal = 0;
  let current: Storm | null = null;
  for (let m = 0; m < M; m++) {
    const v = WHOLE0[m];
    if (v >= peakVal) {
      if (current) out.push(current);
      current = null;
      peakVal = v;
      peakAt = m;
      continue;
    }
    const depth = 1 - v / peakVal;
    if (depth > threshold && (!current || depth > current.depth)) current = { peak: peakAt, low: m, depth };
  }
  if (current) out.push(current);
  return out;
}

/* ---------------------------------------------------------------- the voyage (docs/STORM_VOYAGE_SPEC.md) */

/** where the clock stands between whole months: the month it is in, the next one and how far on (0 … 1) */
interface Phase {
  t: number;
  k: number;
  next: number;
  f: number;
}
function phaseAt(month: number): Phase {
  const t = clampMonth(month);
  const k = statementMonth(t);
  const next = Math.min(M - 1, k + 1);
  return { t, k, next, f: next === k ? 0 : Math.min(1, Math.max(0, t - k)) };
}
/** a column table's value at a phase (straight between the two whole months, as the boats are); base picks a row */
const atPhase = (col: ArrayLike<number>, base: number, p: Phase): number => {
  const a = col[base + p.k + 1];
  return p.f === 0 ? a : a + (col[base + p.next + 1] - a) * p.f;
};

/** one portfolio's whole history from the start: its value, its fall from its own best and each month's fall */
interface Track {
  value: Float64Array;
  drawdown: Float64Array;
  fall: Float64Array;
}
function trackOf(value: Float64Array): Track {
  const drawdown = new Float64Array(C);
  const fall = new Float64Array(C);
  let peak = 0;
  for (let c = 0; c < C; c++) {
    const v = value[c];
    if (v > peak) peak = v;
    drawdown[c] = 1 - v / peak;
    // (the start is calm: nothing has fallen yet)
    fall[c] = c === 0 ? 0 : Math.max(0, 1 - v / value[c - 1]);
  }
  return { value, drawdown, fall };
}

/** the tracks of the portfolios asked for (the page asks every frame; the reader's and the market's stay cached) */
const trackCache = new Map<string, Track>();
function trackFor(industries: readonly number[]): Track {
  const key = industries.join(',');
  let tr = trackCache.get(key);
  if (!tr) {
    const value = new Float64Array(C);
    for (let c = 0; c < C; c++) {
      let s = 0;
      for (const i of industries) s += VALUE[i * C + c];
      value[c] = s / industries.length;
    }
    tr = trackOf(value);
    if (trackCache.size > 48) trackCache.delete(trackCache.keys().next().value as string);
    trackCache.set(key, tr);
  }
  return tr;
}

/**
 * Who tows whom in a convoy (pure: the same boats always give the same tows). In a convoy of two or more, each boat
 * whose own fall has reached TOW_AT is taken in tow by the nearest boat, in the convoy's order, that is sound (below
 * TOW_AT) and not already towing another (a sound boat tows at most one; ties go to the one earlier in the order).
 * When none is free it stays under its own jury rig. A lone boat is never towed. Returns, for each boat in order, the
 * industry of the boat towing it, or null.
 */
export function towing(boats: readonly { industry: number; drawdown: number }[]): (number | null)[] {
  const out: (number | null)[] = boats.map(() => null);
  if (boats.length < 2) return out;
  const busy = boats.map(() => false);
  for (let i = 0; i < boats.length; i++) {
    if (boats[i].drawdown < TOW_AT) continue;
    let tower = -1;
    for (let r = 1; r < boats.length && tower < 0; r++) {
      for (const j of [i - r, i + r]) {
        if (j >= 0 && j < boats.length && !busy[j] && boats[j].drawdown < TOW_AT) {
          tower = j;
          break;
        }
      }
    }
    if (tower >= 0) {
      busy[tower] = true;
      out[i] = boats[tower].industry;
    }
  }
  return out;
}

/** the months across which dRate is measured, centred on the clock (so it turns smoothly, not with a kink at each month) */
const RATE_WINDOW = 1;

/**
 * A convoy of these industries (equal shares, bought once, never swapped) at a smooth month: the portfolio's value, its
 * place on the course (d = log2(value / STAKE)), its own fall from its best since the start, this month's squall, how
 * fast it is moving, and its boats (in the order given: the first is the flagship) with who tows whom. Everything is a
 * pure function of (industries, month, start); the whole months are exact (value = fleetValue).
 */
export function convoy(industries: readonly number[], month: number): Convoy {
  const p = phaseAt(month);
  const tr = trackFor(industries);
  const n = industries.length;
  const value = atPhase(tr.value, 0, p);
  // the month being sailed: from k to the next while the clock is between them, the month just ended at a whole month
  const m0 = p.f > 0 ? p.k : p.k - 1;
  const m1 = p.f > 0 ? p.next : p.k;
  const fallOf = (i: number): number => (m1 > m0 ? Math.max(0, 1 - industryValue(i, m1) / industryValue(i, m0)) : 0);
  // the months after the one being sailed (none past the data's end)
  const ahead: number[] = [];
  for (let j = 1; j <= WAVE_AHEAD && m1 + j <= M - 1; j++) ahead.push(m1 + j);
  const fallIn = (val: (m: number) => number, m: number): number => Math.max(0, 1 - val(m) / val(m - 1));
  const portfolioAt = (m: number): number => {
    let s = 0;
    for (const i of industries) s += industryValue(i, m);
    return s / Math.max(1, industries.length);
  };
  const boats = industries.map((i): CourseBoat => {
    const a = boatState(n, i, p.k);
    const fallsAhead = ahead.map((m) => fallIn((k) => industryValue(i, k), m));
    if (p.f === 0) return { ...a, towedBy: null, fall: fallOf(i), fallsAhead };
    const b = boatState(n, i, p.next);
    const mix = (x: number, y: number) => x + (y - x) * p.f;
    return { industry: i, value: mix(a.value, b.value), multiple: mix(a.multiple, b.multiple), drawdown: mix(a.drawdown, b.drawdown), towedBy: null, fall: fallOf(i), fallsAhead };
  });
  towing(boats).forEach((by, j) => (boats[j].towedBy = by));
  // the doublings a month it is moving at: the course's slope across a month centred on now
  const t0 = Math.max(SEA, p.t - RATE_WINDOW / 2);
  const t1 = Math.min(M - 1, p.t + RATE_WINDOW / 2);
  const rate = t1 > t0 ? (courseD(atPhase(tr.value, 0, phaseAt(t1))) - courseD(atPhase(tr.value, 0, phaseAt(t0)))) / (t1 - t0) : 0;
  return {
    value,
    d: courseD(value),
    drawdown: atPhase(tr.drawdown, 0, p),
    squall: Math.min(1, Math.max(0, atPhase(tr.fall, 0, p) / SQUALL_FALL)),
    dRate: rate,
    fallsAhead: ahead.map((m) => fallIn(portfolioAt, m)),
    boats,
  };
}

/** A moment on the voyage worth a note: the portfolio reaching a harbor for the first time, or being driven behind home. */
export interface VoyageEvent {
  kind: 'harbor100k' | 'harbor1m' | 'driven';
  /** the whole month it happened */
  month: number;
  /** the portfolio's value that month (today's dollars) */
  value: number;
}
/** the two harbors' values (the destinations) */
export const HARBOR_VALUES = { harbor100k: 100_000, harbor1m: 1_000_000 } as const;
/** "Driven back behind home" is a clear fall below the stake (a tenth), not a flutter about it; and it can happen again
 *  only once the portfolio has been back to home, so one wavering about it is not announced every month */
const DRIVEN_AT = 0.9;

const eventCache = new WeakMap<Track, VoyageEvent[]>();
/** The moments for a portfolio since the start, in month order (a pure function of the portfolio and the start). */
export function voyageEvents(industries: readonly number[]): VoyageEvent[] {
  const tr = trackFor(industries);
  let out = eventCache.get(tr);
  if (!out) {
    out = [];
    let at100k = false;
    let at1m = false;
    let armed = true;
    for (let c = 1; c < C; c++) {
      const v = tr.value[c];
      const month = c - 1;
      if (!at100k && v >= HARBOR_VALUES.harbor100k) {
        at100k = true;
        out.push({ kind: 'harbor100k', month, value: v });
      }
      if (!at1m && v >= HARBOR_VALUES.harbor1m) {
        at1m = true;
        out.push({ kind: 'harbor1m', month, value: v });
      }
      if (armed && v < STAKE * DRIVEN_AT) {
        armed = false;
        out.push({ kind: 'driven', month, value: v });
      } else if (!armed && v >= STAKE) armed = true;
    }
    eventCache.set(tr, out);
  }
  return out;
}

/** The market's convoy: all 49 in a fixed order (the flagship first). */
export const MARKET_INDUSTRIES: readonly number[] = Array.from({ length: N }, (_, i) => i);
export const marketConvoy = (month: number): Convoy => convoy(MARKET_INDUSTRIES, month);

/** The ghost sails: at most this many other portfolios of the reader's size (none for 0 and 49 industries). */
export const GHOST_MAX = 40;

/** The fleets behind the ghost sails for sizes 2 … 48: the first GHOST_MAX of the fixed fleets the spread counts. */
export function ghostFleets(n: number): number[][] {
  const size = Math.round(n);
  return size >= 2 && size < N ? sizeFor(size).fleets.slice(0, GHOST_MAX) : [];
}

/** the ghosts' histories for one size (the same fleets as the spread), so a month costs two reads each */
interface GhostTrack {
  count: number;
  value: Float64Array;
  drawdown: Float64Array;
}
const ghostCache = new Map<number, GhostTrack>();
function ghostTrack(n: number): GhostTrack {
  let g = ghostCache.get(n);
  if (!g) {
    const fleets = ghostFleets(n);
    const value = new Float64Array(fleets.length * C);
    const drawdown = new Float64Array(fleets.length * C);
    fleets.forEach((members, f) => {
      const v = new Float64Array(C);
      for (let c = 0; c < C; c++) {
        let s = 0;
        for (const i of members) s += VALUE[i * C + c];
        v[c] = s / n;
      }
      const tr = trackOf(v);
      value.set(tr.value, f * C);
      drawdown.set(tr.drawdown, f * C);
    });
    g = { count: fleets.length, value, drawdown };
    if (ghostCache.size > 6) ghostCache.delete(ghostCache.keys().next().value as number);
    ghostCache.set(n, g);
  }
  return g;
}

/**
 * The ghost sails for the reader's size n at a smooth month: one for each other portfolio of that size, at its own
 * place on the course. One industry: the 48 other industries (id = industry index). 2 … 48: the first GHOST_MAX of the
 * fixed fleets the spread counts (id = draw index, stable while n is unchanged). None for 0 or 49.
 */
export function ghosts(n: number, draw: number, month: number): Ghost[] {
  const size = Math.round(n);
  if (!(size >= 1) || size >= N) return [];
  const p = phaseAt(month);
  const out: Ghost[] = [];
  if (size === 1) {
    const mine = fleet(1, draw)[0];
    for (let i = 0; i < N; i++) {
      if (i === mine) continue;
      const base = i * C;
      const dd = (c: number) => 1 - VALUE[base + c] / PEAK[base + c];
      const a = dd(p.k + 1);
      out.push({ id: i, d: courseD(atPhase(VALUE, base, p)), drawdown: p.f === 0 ? a : a + (dd(p.next + 1) - a) * p.f });
    }
    return out;
  }
  const g = ghostTrack(size);
  for (let f = 0; f < g.count; f++) out.push({ id: f, d: courseD(atPhase(g.value, f * C, p)), drawdown: atPhase(g.drawdown, f * C, p) });
  return out;
}

// count from June 1969 to begin with
setStart(0);

export { N as INDUSTRY_COUNT };
