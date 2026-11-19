import { describe, expect, it } from 'vitest';
import { BEAM, ELEV, frontWater, halfBeam, hullWidth, proj, turnOf } from '../../src/storm/scene/boatViews';

describe("a turning boat's geometry", () => {
  it('the hull is fine at the bow, full amidships and square at the transom', () => {
    expect(halfBeam(-50)).toBeCloseTo(0, 6);
    expect(halfBeam(0)).toBeCloseTo(BEAM, 6);
    expect(halfBeam(50)).toBeGreaterThan(BEAM * 0.5);
    for (let x = -49; x < 0; x += 7) expect(halfBeam(x + 7)).toBeGreaterThan(halfBeam(x));
  });

  it('broadside is the side painting: x is x, and the far side stands higher by the camera\'s lift', () => {
    const t = turnOf(0);
    expect(proj(t, -30, -4, 0)).toEqual([-30, -4]);
    const [, nearY] = proj(t, 0, 0, BEAM);
    const [, farY] = proj(t, 0, 0, -BEAM);
    expect(nearY - farY).toBeCloseTo(2 * BEAM * ELEV, 9);
  });

  it('turned bow toward the viewer, the bow comes lower (nearer) and the stern higher; turned away, the other way', () => {
    const bowOn = turnOf(Math.PI / 2);
    expect(proj(bowOn, -50, 0, 0)[1]).toBeGreaterThan(0);
    expect(proj(bowOn, 50, 0, 0)[1]).toBeLessThan(0);
    expect(Math.abs(proj(bowOn, -50, 0, 0)[0])).toBeLessThan(1e-9);
    const sternOn = turnOf(-Math.PI / 2);
    expect(proj(sternOn, 50, 0, 0)[1]).toBeGreaterThan(0);
  });

  it('the hull narrows from its length to its beam as it turns, and the waterline front dips at the bow', () => {
    expect(hullWidth(turnOf(0))).toBeCloseTo(1, 9);
    expect(hullWidth(turnOf(Math.PI / 2))).toBeCloseTo(BEAM / 50, 9);
    // (a little off broadside the hull's diagonal is longer than its length; from 45 degrees on it only narrows)
    let last = Infinity;
    for (let k = 3; k <= 6; k++) {
      const w = hullWidth(turnOf((k * Math.PI) / 12));
      expect(w).toBeLessThanOrEqual(last + 1e-9);
      last = w;
    }
    const fw = frontWater(turnOf(Math.PI / 2), 12);
    const mid = fw.y[6]!;
    expect(mid).toBeGreaterThan(fw.y[0]!);
    expect(mid).toBeGreaterThan(fw.y[11]!);
  });
});
