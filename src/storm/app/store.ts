/**
 * The single application state object plus small action functions.
 * No DOM access: everything here is unit-testable.
 */
import { DATA_MONTHS, FLEET_MAX, FLEET_MIN, fleet, pickDraw } from '../engine';

/** Playback speed, a multiple of the normal pace: anywhere from SPEED_MIN to SPEED_MAX, in tenths. */
export type Speed = number;
export const SPEED_MIN = 0.1;
export const SPEED_MAX = 5;
/** a speed within the range, rounded to a tenth (so the readout never shows 2.37x) */
export const clampSpeed = (s: number): Speed => {
  const v = Number.isFinite(s) ? s : 1;
  return Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, v)) * 10) / 10;
};

/** the boats slider's range and where the page starts */
export const BOATS_MIN = FLEET_MIN;
export const BOATS_MAX = FLEET_MAX;
export const DEFAULT_BOATS = 10;
export const clampBoats = (n: number): number => Math.min(BOATS_MAX, Math.max(BOATS_MIN, Math.round(Number.isFinite(n) ? n : DEFAULT_BOATS)));

/** The last month on the timeline. */
export const LAST_MONTH = DATA_MONTHS - 1;

/** What last changed the fleet: the slider, "Another portfolio", or an industry ticked or unticked in the list. */
export type FleetChange = { kind: 'size' } | { kind: 'another' } | { kind: 'pick'; industry: number; added: boolean };

/** Why subscribers were notified; discrete events only, never per frame. */
export type Reason = 'fleet' | 'play' | 'pause' | 'speed' | 'scrub' | 'play-end' | 'reduced';

export interface AppState {
  /** boats in the reader's fleet, 1 … 49 */
  n: number;
  /** which fleet of that size (0 first; "Another portfolio" counts up; below 0, one the reader picked by hand) */
  draw: number;
  /** what last changed the fleet (for the announcement) */
  change: FleetChange;
  /** THE clock, in months (float, 0 … LAST_MONTH). It starts at 0 (July 1969), paused: the viewer plays or drags it. */
  month: number;
  playing: boolean;
  speed: Speed;
  reducedMotion: boolean;
  /** How fast the clock moved in the last tick, in months per second (0 when not playing). */
  monthsPerSecond: number;
  /** Counts the jumps (a drag, a restart): the loop tells the scene to place everything settled on the frame it sees one. */
  jumps: number;
}

/** A year takes this long at 1x (as in Bread and Butter: half a second a month, slow enough to follow each boat). */
export const SECONDS_PER_YEAR = 6;
/** A full run of the timeline takes this long at 1x (under six minutes; the speed slider goes to 5x). */
export const PLAY_SECONDS = (LAST_MONTH / 12) * SECONDS_PER_YEAR;
/** Playback at 1x, in months a second. */
export const PLAY_RATE = LAST_MONTH / PLAY_SECONDS;
/** Max time step the clock will take in one frame (so tab switches don't jump). */
export const MAX_DT = 0.1;

export interface Actions {
  /** The number of boats (clamped, whole). The fleet keeps its boats and gains or loses the last ones. */
  setBoats(n: number): void;
  /** The next fleet of the same size. */
  anotherFleet(): void;
  /** Add the industry to the fleet, or take it out (never the last one): the reader's own pick. */
  toggleIndustry(industry: number): void;
  /** Play from where the clock is (from July 1969 again if it is at the end). */
  play(): void;
  pause(): void;
  togglePlay(): void;
  /** Move the clock to `month` (clamped to 0 … LAST_MONTH), paused. */
  scrubTo(month: number): void;
  setSpeed(speed: Speed): void;
  setReducedMotion(on: boolean): void;
}

export interface Store {
  state: AppState;
  actions: Actions;
  subscribe(fn: (reason: Reason) => void): () => void;
  /** Advance the clock by dt seconds (clamped to MAX_DT). Called by the rAF loop. */
  tick(dtSeconds: number): void;
}

export function createStore(opts: { reducedMotion?: boolean; n?: number } = {}): Store {
  const state: AppState = {
    n: clampBoats(opts.n ?? DEFAULT_BOATS),
    draw: 0,
    change: { kind: 'size' },
    month: 0,
    playing: false,
    speed: 1,
    reducedMotion: opts.reducedMotion ?? false,
    monthsPerSecond: 0,
    jumps: 0,
  };
  const listeners = new Set<(r: Reason) => void>();
  const emit = (r: Reason) => listeners.forEach((fn) => fn(r));
  /** the last random draw (a hand-picked fleet has a draw of its own, below zero) */
  let random = 0;

  const actions: Actions = {
    setBoats(n) {
      const next = clampBoats(n);
      if (next === state.n) return;
      state.n = next;
      state.change = { kind: 'size' };
      emit('fleet');
    },

    anotherFleet() {
      random += 1;
      state.draw = random;
      state.change = { kind: 'another' };
      emit('fleet');
    },

    toggleIndustry(industry) {
      const boats = fleet(state.n, state.draw);
      const has = boats.includes(industry);
      if (has && boats.length <= BOATS_MIN) return;
      if (!has && (!Number.isInteger(industry) || industry < 0 || industry >= BOATS_MAX)) return;
      const next = has ? boats.filter((i) => i !== industry) : [...boats, industry];
      state.draw = pickDraw(next, state.draw);
      state.n = next.length;
      state.change = { kind: 'pick', industry, added: !has };
      emit('fleet');
    },

    play() {
      if (state.month >= LAST_MONTH - 1e-6) {
        state.month = 0;
        state.jumps++;
      }
      state.playing = true;
      emit('play');
    },

    pause() {
      if (!state.playing) return;
      state.playing = false;
      state.monthsPerSecond = 0;
      emit('pause');
    },

    togglePlay() {
      if (state.playing) actions.pause();
      else actions.play();
    },

    scrubTo(month) {
      state.playing = false;
      state.month = Math.min(LAST_MONTH, Math.max(0, Number.isFinite(month) ? month : 0));
      state.jumps++;
      emit('scrub');
    },

    setSpeed(speed) {
      const s = clampSpeed(speed);
      if (s === state.speed) return;
      state.speed = s;
      emit('speed');
    },

    setReducedMotion(on) {
      if (state.reducedMotion === on) return;
      state.reducedMotion = on;
      emit('reduced');
    },
  };

  const tick = (dtRaw: number) => {
    const dt = Math.min(MAX_DT, Math.max(0, dtRaw));
    const before = state.month;
    if (state.playing) {
      state.month += PLAY_RATE * state.speed * dt;
      if (state.month >= LAST_MONTH) {
        state.month = LAST_MONTH;
        state.playing = false;
        emit('play-end');
      }
    }
    state.monthsPerSecond = state.playing && dt > 0 ? Math.max(0, (state.month - before) / dt) : 0;
  };

  return {
    state,
    actions,
    tick,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
