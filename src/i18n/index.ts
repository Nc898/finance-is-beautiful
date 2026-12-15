/**
 * Phrases in the visitor's language. The English sentence in the code is the key:
 *
 *   t`Each month, ${money} goes in.`      looks up "Each month, {0} goes in." and fills {0}
 *   plural(n, 'year')                     looks up "year|years", whose entry holds one form per plural category
 *   phrase(name)                          looks up a string that comes from data
 *
 * A translation may use {0}, {1} … in any order, or twice. A phrase with no translation stays English (and is noted
 * in development, so the tests can list it). The language and its phrases are set before any module runs, by the
 * script tools/i18nPlugin.ts puts at the head of every page, so a module-level constant may use t too. Outside a page
 * (the unit tests) everything is English.
 */
import { LANGUAGES, PSEUDO } from './languages';

export type Entry = string | readonly string[];

export interface PageLanguage {
  lang: string;
  /** false until the visitor has chosen: the language card is open */
  chosen: boolean;
  dict: Record<string, Entry>;
  /** opens the language card (the landing page's menu) */
  ask(): void;
  /** runs f now, or once the first-visit question is answered */
  whenChosen(f: () => void): void;
  /** development: phrases looked up and not found */
  missing?: Set<string>;
}

declare global {
  interface Window {
    __fibI18n?: PageLanguage;
  }
}

const page: PageLanguage | undefined = typeof window === 'undefined' ? undefined : window.__fibI18n;

export const LANG: string = page?.lang ?? 'en';
const dict: Record<string, Entry> = page?.dict ?? {};
const pseudo = LANG === PSEUDO;

/** Number and date formats: dollars read $10,000.00 in US and Latin American Spanish too. */
export const LOCALE: string = LANG === 'es' ? 'es-US' : LANG === 'en' || pseudo ? 'en-US' : LANG;

const rules = new Intl.PluralRules(LOCALE);
/** The plural categories of this language, in the order its entries list their forms. */
const ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
const categories = rules.resolvedOptions().pluralCategories.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

function miss(key: string): void {
  if (page && LANG !== 'en' && !pseudo) (page.missing ??= new Set()).add(key);
}

const fill = (s: string, values: readonly unknown[]): string => s.replace(/\{(\d+)\}/g, (_m, i: string) => String(values[Number(i)]));

function look(key: string, values: readonly unknown[]): string {
  if (LANG === 'en') return fill(key, values);
  if (pseudo) return `⟦${fill(key, values)}⟧`;
  const e = dict[key];
  if (typeof e === 'string') return fill(e, values);
  miss(key);
  return fill(key, values);
}

/** each template's key, made once (labels are written many times a second) */
const keys = new WeakMap<TemplateStringsArray, string>();

/** A sentence, as a tagged template. */
export function t(strings: TemplateStringsArray, ...values: unknown[]): string {
  if (LANG === 'en') return strings.reduce((out, s, i) => out + String(values[i - 1]) + s);
  let key = keys.get(strings);
  if (key === undefined) keys.set(strings, (key = strings.reduce((k, s, i) => `${k}{${i - 1}}${s}`)));
  return look(key, values);
}

/** A phrase that comes from data (an industry's or a grocery's name), looked up as it is. */
export const phrase = (s: string): string => look(s, []);

/** The word for n of something: "year" or "years". */
export function plural(n: number, one: string, many = `${one}s`): string {
  if (LANG === 'en') return n === 1 ? one : many;
  const key = `${one}|${many}`;
  if (pseudo) return `⟦${n === 1 ? one : many}⟧`;
  const e = dict[key];
  if (Array.isArray(e)) {
    // (Spanish has "many" for a million and up; a list may stop at the forms it needs, its last one serving the rest)
    // (Spanish, French and others have a "many" for whole millions, the same word as "other": a list may leave it out)
    const forms = e as readonly string[];
    const cats = forms.length < categories.length ? categories.filter((c) => c !== 'many') : categories;
    const i = cats.indexOf(rules.select(n));
    return forms[i < 0 || i >= forms.length ? forms.length - 1 : i]!;
  }
  miss(key);
  return n === 1 ? one : many;
}

/** The language's own entry, when there is one (for the page translator). */
export const entryOf = (key: string): string | undefined => {
  const e = dict[key];
  return typeof e === 'string' ? e : undefined;
};
export const noteMissing = miss;
export const isPseudo = pseudo;
export const language = LANGUAGES.find((l) => l.code === LANG) ?? LANGUAGES[0]!;

/** Opens the language card. */
export const askLanguage = (): void => page?.ask();
/** Runs f now, or once a first visit's question is answered. */
export const whenLanguageChosen = (f: () => void): void => (page ? page.whenChosen(f) : f());
