import { describe, expect, it } from 'vitest';
import { SLOT_REGIONS, fleetSlots, fleetSlotsFor, waterFree } from '../../src/storm/scene/geom';

describe('the fleet places on a screen with a floor', () => {
  const base = fleetSlots();
  const lowest = Math.max(...base.map((s) => s.y));

  it('are the plain places when the floor is below them all', () => {
    expect(fleetSlotsFor(Infinity)).toBe(base);
    expect(fleetSlotsFor(lowest + 10)).toBe(base);
  });

  for (const floor of [640, 680, 700, 720, 760, 800]) {
    it(`at a floor of ${floor}: none lower, all on open water, each in its own order and column`, () => {
      const slots = fleetSlotsFor(floor);
      expect(slots).toHaveLength(base.length);
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]!;
        const b = base[i]!;
        expect(s.y).toBeLessThanOrEqual(floor + 0.5);
        expect(s.x).toBe(b.x);
        // the open-sea places do not move; the bay's are drawn up, never down
        if (b.y <= SLOT_REGIONS.bay.y0) expect(s).toBe(b);
        else expect(s.y).toBeLessThanOrEqual(b.y);
        expect(waterFree(s.x, s.y, s.s), `place ${i} at (${s.x.toFixed(0)}, ${s.y.toFixed(0)})`).toBe(true);
      }
      // the bay's places keep their order in depth
      const bay = base.map((b, i) => [b.y, slots[i]!.y] as const).filter(([y]) => y > SLOT_REGIONS.bay.y0);
      bay.sort((p, q) => p[0] - q[0]);
      for (let k = 1; k < bay.length; k++) expect(bay[k]![1]).toBeGreaterThanOrEqual(bay[k - 1]![1]);
    });
  }
});
