/**
 * The cast's two builds, for the demos' walking figures (docs/CAST_SPEC.md). The figures share one rig and one way of
 * painting a torso: an ellipse at each height above the hip, with a depth in front, a depth behind and a half width. Each
 * demo has its own such table for its own clothes, drawn for a man; womansTorso turns it into a woman's: narrower
 * shoulders, a waist, fuller hips and seat, a chest. Everything on the body (an apron, buttons, folds) is placed on that
 * surface, so it follows.
 *
 * The limbs are one painting for everyone in a job, drawn narrower for a woman (`slim`), so they cost nothing more to
 * load. Lengths are the same for everyone: the hands still reach what they hold.
 */

/** a torso's table: at each height `h` (rising), half depth in front and behind, and half width */
export interface Torso {
  h: number[];
  df: number[];
  db: number[];
  w: number[];
}

export function at(xs: readonly number[], ys: readonly number[], v: number): number {
  if (v <= xs[0]!) return ys[0]!;
  for (let i = 1; i < xs.length; i++) {
    if (v <= xs[i]!) return ys[i - 1]! + ((ys[i]! - ys[i - 1]!) * (v - xs[i - 1]!)) / (xs[i]! - xs[i - 1]!);
  }
  return ys[ys.length - 1]!;
}

/**
 * Where the arms hang: half the distance between the shoulder joints, and how much further out from its shoulder a hand
 * hangs than the rig's own. A woman's shoulders are narrower and her hands hang clear of the hips (too close in, the rig
 * takes a hand at the side for one behind the back and paints the hip over it).
 */
export interface Arms {
  shw: number;
  out: number;
}
export const armsOf = (woman: boolean): Arms => (woman ? { shw: 7, out: 2.6 } : { shw: 8, out: 0 });
/** how wide a woman's limbs are drawn, of the painted width */
export const WOMAN_LIMB = { arm: 0.8, thigh: 0.98, shin: 0.88 } as const;

/** heights above the hip: the seat, the hips, the waist (17), the chest (27), the shoulders (34), the neck */
const H = [-16, -10, -4, 1, 6, 11, 17, 22, 27, 31, 34, 37, 39.5, 43];
const WIDTH = [1.05, 1.05, 1.08, 1.06, 0.97, 0.85, 0.74, 0.79, 0.91, 0.92, 0.9, 0.89, 0.94, 0.96];
const FRONT = [0.98, 0.98, 0.99, 0.96, 0.91, 0.84, 0.79, 0.95, 1.2, 1.08, 0.91, 0.88, 0.94, 0.96];
const BACK = [1.04, 1.06, 1.14, 1.1, 0.96, 0.82, 0.73, 0.77, 0.86, 0.89, 0.88, 0.9, 0.95, 0.96];

/** a smooth curve through the table's points (no corners in the outline) */
function smooth(ys: readonly number[], v: number): number {
  const D = 1.5;
  return (at(H, ys, v - 2 * D) + 4 * at(H, ys, v - D) + 6 * at(H, ys, v) + 4 * at(H, ys, v + D) + at(H, ys, v + 2 * D)) / 16;
}

/**
 * A woman's torso in the same clothes. `ease` is how far the cloth hangs straight from chest to hip rather than
 * following the waist: 0 for a tied apron, about 0.5 for a padded coat or a smock.
 */
export function womansTorso(t: Torso, ease: number): Torso {
  const CHEST = 28;
  const HIP = -2;
  const factor = (ys: readonly number[], h: number): number => {
    const f = smooth(ys, h);
    if (h >= CHEST || h <= HIP) return f;
    const k = (h - HIP) / (CHEST - HIP);
    const straight = smooth(ys, HIP) + (smooth(ys, CHEST) - smooth(ys, HIP)) * k;
    return f + (straight - f) * ease;
  };
  const lo = t.h[0]!;
  const hi = t.h[t.h.length - 1]!;
  const n = Math.ceil((hi - lo) / 1.5);
  const h = Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
  return {
    h,
    df: h.map((v) => at(t.h, t.df, v) * factor(FRONT, v)),
    db: h.map((v) => at(t.h, t.db, v) * factor(BACK, v)),
    w: h.map((v) => at(t.h, t.w, v) * factor(WIDTH, v)),
  };
}

/** a limb's painting drawn `k` as wide (the same canvas) */
export function slim<P extends { py: number; h: number }>(p: P, k: number): P {
  return k === 1 ? p : { ...p, py: p.py * k, h: p.h * k };
}

/** a joint's round cap, drawn `k` as big (the same canvas) */
export function shrink<P extends { px: number; py: number; w: number; h: number }>(p: P, k: number): P {
  return k === 1 ? p : { ...p, px: p.px * k, py: p.py * k, w: p.w * k, h: p.h * k };
}

interface Limbs<P> {
  upper: P;
  upperFar: P;
  thigh: P;
  thighFar: P;
  shin: P;
  shinFar: P;
  knee: P;
  elbow: P;
}

/** a job's sleeves and trousers on whoever wears them today */
export function limbsFor<P extends { px: number; py: number; w: number; h: number }>(woman: boolean, l: Limbs<P>): Limbs<P> {
  if (!woman) return l;
  const k = WOMAN_LIMB;
  return {
    upper: slim(l.upper, k.arm),
    upperFar: slim(l.upperFar, k.arm),
    thigh: slim(l.thigh, k.thigh),
    thighFar: slim(l.thighFar, k.thigh),
    shin: slim(l.shin, k.shin),
    shinFar: slim(l.shinFar, k.shin),
    knee: shrink(l.knee, (k.thigh + k.shin) / 2),
    elbow: shrink(l.elbow, k.arm),
  };
}

/** the forearm and hand */
export function foreFor<P extends { py: number; h: number }>(woman: boolean, f: { fore: P; foreFar: P }): { fore: P; foreFar: P } {
  return woman ? { fore: slim(f.fore, WOMAN_LIMB.arm), foreFar: slim(f.foreFar, WOMAN_LIMB.arm) } : f;
}
