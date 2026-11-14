/**
 * What the weather is doing, as the painters use it: derived from the frame's `weather` (the whole fleet's drawdown
 * and the month's squall) and smoothed so a jump of the timeline never jumps the sea. Pure and cheap.
 */
import { clamp } from '../../scene/prng';

export interface Env {
  /** 0 calm silver light … 1 the worst storm */
  storm: number;
  /** 0 clear … 1 fully overcast (reached well before the storm) */
  overcast: number;
  /** 0 … 1 a sudden gust: heavy spray, a wave over the harbor wall */
  squall: number;
  /** the sea's swell height multiplier (1 in calm) */
  swell: number;
  /** wind strength 0 … 1 (drives drift, rain slant, the flags) */
  wind: number;
}

const sm = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** the weather from the whole fleet's drawdown (0 … 0.55) and the squall (0 … 1) */
export function envFrom(drawdown: number, squall: number): Env {
  const overcast = sm(drawdown / 0.16);
  const storm = sm((drawdown - 0.1) / 0.36);
  const q = clamp(squall, 0, 1);
  const wind = clamp(0.12 + 0.55 * overcast * 0.5 + 0.5 * storm + 0.45 * q, 0, 1);
  return { storm: clamp(storm + q * 0.3 * (1 - storm), 0, 1), overcast: Math.max(overcast, q), squall: q, swell: 1 + 1.4 * storm + 0.9 * q, wind };
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mixRgb = (a: readonly number[], b: readonly number[], t: number): string =>
  `rgb(${Math.round(a[0]! + (b[0]! - a[0]!) * t)},${Math.round(a[1]! + (b[1]! - a[1]!) * t)},${Math.round(a[2]! + (b[2]! - a[2]!) * t)})`;
