import { describe, expect, it } from 'vitest';
import { armsOf, at, limbsFor, womansTorso, type Torso } from '../../src/shared/cast/shape';

const man: Torso = {
  h: [-10, -5, 2, 12, 22, 30, 34, 37, 39.5, 41.5, 43],
  df: [7.6, 8.2, 8.6, 8.8, 8.5, 7.7, 6.5, 4.7, 2.7, 1.2, 0.4],
  db: [7.0, 7.8, 8.2, 8.6, 8.7, 7.9, 6.7, 4.9, 2.9, 1.4, 0.5],
  w: [9.2, 9.5, 9.6, 9.8, 9.9, 9.5, 8.3, 5.7, 2.8, 1.3, 0.5],
};

describe("a woman's build", () => {
  const w = (t: Torso, h: number): number => at(t.h, t.w, h);

  it('has narrower shoulders, a waist and fuller hips than the man in the same clothes', () => {
    const t = womansTorso(man, 0);
    expect(w(t, 33)).toBeLessThan(w(man, 33) * 0.95);
    expect(w(t, 17)).toBeLessThan(w(t, 28) * 0.9);
    expect(w(t, 17)).toBeLessThan(w(t, -3) * 0.8);
    expect(w(t, -3)).toBeGreaterThan(w(man, -3));
  });

  it('shows less of the waist under looser clothes', () => {
    const [tied, padded, loose] = [0, 0.4, 1].map((e) => w(womansTorso(man, e), 17));
    expect(tied!).toBeLessThan(padded!);
    expect(padded!).toBeLessThan(loose!);
  });

  it('keeps the garment the same length, with no step in its outline', () => {
    const t = womansTorso(man, 0);
    expect([t.h[0], t.h[t.h.length - 1]]).toEqual([man.h[0], man.h[man.h.length - 1]]);
    for (const row of [t.df, t.db, t.w]) {
      for (let i = 1; i < row.length; i++) {
        expect(row[i]!).toBeGreaterThan(0);
        if (t.h[i]! < 30) expect(Math.abs(row[i]! - row[i - 1]!)).toBeLessThan(0.7);
      }
    }
  });

  it("hangs the hands clear of her hips, as far out as a man's hang from his", () => {
    const hip = Math.max(...womansTorso(man, 0).w);
    const hand = (woman: boolean): number => armsOf(woman).shw + 2.2 + armsOf(woman).out;
    expect(hand(true) - hip).toBeGreaterThanOrEqual(hand(false) - Math.max(...man.w));
  });

  it('draws the same limb paintings narrower, and leaves a man’s alone', () => {
    const p = { cv: {}, px: 6, py: 8, w: 36, h: 16 };
    const l = { upper: p, upperFar: p, thigh: p, thighFar: p, shin: p, shinFar: p, knee: p, elbow: p };
    expect(limbsFor(false, l)).toBe(l);
    const s = limbsFor(true, l);
    expect(s.upper.cv).toBe(p.cv);
    expect(s.upper.w).toBe(p.w);
    expect(s.upper.h).toBeLessThan(p.h);
    expect(s.upper.py / s.upper.h).toBeCloseTo(p.py / p.h);
  });
});
