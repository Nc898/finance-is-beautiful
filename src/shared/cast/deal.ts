/**
 * Who is in the scene today: the cast (people.ts) dealt afresh on each visit, so no group is always the one who pays
 * more or saves less (docs/CAST_SPEC.md, the owner: "lets do different on each visit"). The deal is fixed while the
 * page is open, so a figure painted again (a resize, a scrub) is the same person. `?cast=<number>` fixes it across
 * visits, for the tests and the baked previews.
 */
import { hashSeed, mulberry32 } from '../../scene/prng';
import { CAST, type Background, type Person } from './people';

/**
 * `n` people for a scene, the same ones for the same seed, all of them different. The first six are each from a
 * different background (so the two sides of a comparison, which come first, always are); a bigger scene goes on with
 * the other person from each. Of three or more at least one is a woman and one a man.
 */
export function deal(n: number, seed: number): Person[] {
  if (n > CAST.length) throw new Error(`the cast is ${CAST.length} people, not ${n}`);
  const r = mulberry32(hashSeed(seed, 0x0ca57));
  const shuffled = (): Background[] => {
    const from = [...new Set(CAST.map((p) => p.from))];
    for (let i = from.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [from[i], from[j]] = [from[j]!, from[i]!];
    }
    return from;
  };
  const pick = (b: Background, woman: boolean): Person => CAST.find((p) => p.from === b && p.woman === woman)!;
  const first = shuffled().map((b) => pick(b, r() < 0.5));
  const k = Math.min(n, first.length);
  if (k >= 3 && first.slice(0, k).every((p) => p.woman === first[0]!.woman)) {
    const i = Math.floor(r() * k);
    first[i] = pick(first[i]!.from, !first[i]!.woman);
  }
  const rest = shuffled().map((b) => CAST.find((p) => p.from === b && !first.includes(p))!);
  return [...first, ...rest].slice(0, n);
}

/** the seed in a page's address (`?cast=<number>`), or null */
export function seedIn(search: string): number | null {
  const v = new URLSearchParams(search).get('cast');
  return v !== null && /^\d{1,9}$/.test(v) ? Number(v) : null;
}

let visit: number | null = null;
/** this visit's seed */
export function visitSeed(): number {
  visit ??= seedIn(typeof location === 'undefined' ? '' : location.search) ?? Math.floor(Math.random() * 2 ** 31);
  return visit;
}

/** this visit's people for the named parts of a scene: castFor(['a', 'b']).a is the same person until the page closes */
export function castFor<K extends string>(parts: readonly K[]): Record<K, Person> {
  const dealt = deal(parts.length, visitSeed());
  return Object.fromEntries(parts.map((k, i) => [k, dealt[i]!])) as Record<K, Person>;
}
