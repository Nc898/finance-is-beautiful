/**
 * Every language's lists hold every phrase the code can say, with the same values in them. (The pages' own markup is
 * checked in the browser: tests/e2e/languages.spec.ts.)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ITEMS } from '../../src/bread/types';
import { LANGUAGES } from '../../src/i18n/languages';
import { INDUSTRIES } from '../../src/storm/engine/data';
import { shortName } from '../../src/storm/scene/boatArt';
import { pageKeys } from '../../tools/i18nKeys';

const PAGES = readdirSync('.')
  .filter((f: string) => f.endsWith('.html') && !/(-test|^slice)\.html$/.test(f))
  .map((f: string) => f.slice(0, -5));

/** the phrases that come from data, by page (these tests run in English, so shortName gives the English) */
const FROM_DATA: Record<string, string[]> = {
  'bread-and-butter': Object.values(ITEMS).flatMap((i) => [i.label, i.unit]),
  'weather-the-storm': INDUSTRIES.flatMap((x, i) => [x.name, shortName(i)]),
};

type List = Record<string, string | string[]>;
const list = (lang: string, name: string): List => {
  const f = `src/i18n/${lang}/${name}.json`;
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as List) : {};
};
/** the values a phrase holds ("{0}", and "{0^}" at the start of a sentence) */
const values = (s: string): string => [...new Set([...s.matchAll(/\{(\d+)\^?\}/g)].map((m) => m[1]!))].sort().join();
/** the parts of its markup the page's code and styles look for */
const parts = (s: string): string => [...s.matchAll(/(?:id|class|href|data-[a-z]+)="[^"]*"/g)].map((m) => m[0]).sort().join(' ');

vi.setConfig({ testTimeout: 60_000 }); // (the first look at each page parses everything it imports)

it('finds the pages and their phrases', () => {
  expect(PAGES).toContain('time-to-grow');
  expect(PAGES.length).toBe(10);
  expect(pageKeys('bread-and-butter')).toContain('GROCER');
  expect(pageKeys('weather-the-storm')).toContain('Post Office');
  expect(pageKeys('brick-by-brick')).toContain('year|years');
});

for (const { code, name } of LANGUAGES.filter((l) => l.code !== 'en')) {
  describe(name, () => {
    const common = list(code, 'common');
    for (const page of PAGES) {
      it(`${page}: has every phrase the code says`, () => {
        const own = { ...common, ...list(code, page) };
        const missing = [...pageKeys(page), ...(FROM_DATA[page] ?? [])].filter((k) => !(k in own));
        expect(missing).toEqual([]);
      });
    }
    it('every translation holds the same values and the same markup as its English', () => {
      const wrong: string[] = [];
      for (const page of ['common', ...PAGES]) {
        for (const [k, v] of Object.entries(list(code, page))) {
          if (k.includes('|')) {
            if (typeof v === 'string' || v.length < 1) wrong.push(`${page}: ${k} needs its plural forms`);
            continue;
          }
          for (const f of [v].flat()) if (!f.trim() || values(f) !== values(k) || parts(f) !== parts(k)) wrong.push(`${page}: ${k} → ${f}`);
        }
      }
      expect(wrong).toEqual([]);
    });
    it('has no em-dashes (the house style)', () => {
      expect(['common', ...PAGES].flatMap((p) => Object.values(list(code, p)).flat()).filter((s) => s.includes('—'))).toEqual([]);
    });
  });
}
