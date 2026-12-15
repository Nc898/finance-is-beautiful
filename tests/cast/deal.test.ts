import { describe, expect, it } from 'vitest';
import { castFor, deal, seedIn, visitSeed } from '../../src/shared/cast/deal';
import { CAST } from '../../src/shared/cast/people';

const SEEDS = Array.from({ length: 600 }, (_, i) => i * 7919);

describe('dealing the cast', () => {
  it('has a woman and a man from each background', () => {
    for (const b of new Set(CAST.map((p) => p.from))) {
      expect(CAST.filter((p) => p.from === b).map((p) => p.woman).sort()).toEqual([false, true]);
    }
    expect(new Set(CAST.map((p) => p.id)).size).toBe(CAST.length);
  });

  it('gives the first six in a scene different backgrounds', () => {
    for (const s of SEEDS) for (let n = 1; n <= 6; n++) expect(new Set(deal(n, s).map((p) => p.from)).size).toBe(n);
  });

  it('deals the same people for the same seed', () => {
    for (const s of SEEDS.slice(0, 50)) expect(deal(5, s)).toEqual(deal(5, s));
  });

  it('mixes women and men in a group of three or more', () => {
    for (const s of SEEDS) for (let n = 3; n <= 6; n++) expect(new Set(deal(n, s).map((p) => p.woman)).size).toBe(2);
  });

  it('gives every person each place about equally often', () => {
    for (const place of [0, 1]) {
      const n = new Map<string, number>();
      for (const s of SEEDS) {
        const id = deal(2, s)[place]!.id;
        n.set(id, (n.get(id) ?? 0) + 1);
      }
      expect(n.size).toBe(CAST.length);
      for (const c of n.values()) {
        expect(c).toBeGreaterThan(25); // 50 expected
        expect(c).toBeLessThan(80);
      }
    }
  });

  it('never deals the same person twice, up to the whole cast', () => {
    for (const s of SEEDS) {
      expect(new Set(deal(12, s).map((p) => p.id)).size).toBe(12);
      expect(new Set(deal(6, s).map((p) => p.from)).size).toBe(6);
      expect(deal(12, s).slice(0, 6)).toEqual(deal(6, s));
    }
  });

  it('refuses a bigger scene than it can deal', () => {
    expect(() => deal(13, 1)).toThrow();
  });

  it('reads a fixed deal from the address, and only a number', () => {
    expect(seedIn('?lang=en&cast=12')).toBe(12);
    expect(seedIn('?cast=')).toBeNull();
    expect(seedIn('?cast=abc')).toBeNull();
    expect(seedIn('?lang=en')).toBeNull();
  });

  it('keeps the deal while the page is open', () => {
    expect(visitSeed()).toBe(visitSeed());
    expect(castFor(['a', 'b'])).toEqual(castFor(['a', 'b']));
    expect(castFor(['a', 'b']).a).not.toEqual(castFor(['a', 'b']).b);
  });
});
