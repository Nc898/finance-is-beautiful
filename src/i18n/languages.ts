/**
 * The languages the site speaks. English is the source: its words live in the code and the pages, and every other
 * language is a folder of phrase lists (src/i18n/<code>/<page>.json and common.json), served with each page by
 * tools/i18nPlugin.ts. Adding a language: one entry here and its folder (docs/LANGUAGES.md).
 */
export interface Language {
  code: string;
  /** its own name for itself, as the language card lists it */
  name: string;
  dir: 'ltr' | 'rtl';
  /** the language card's heading, its line about changing it later, and its close button's name */
  ask: string;
  later: string;
  close: string;
}

export const LANGUAGES: readonly Language[] = [
  {
    code: 'en',
    name: 'English',
    dir: 'ltr',
    ask: 'Choose your language',
    later: 'You can change it any time from the menu on the home page.',
    close: 'Close',
  },
  {
    code: 'es',
    name: 'Español',
    dir: 'ltr',
    ask: 'Elige tu idioma',
    later: 'Puedes cambiarlo cuando quieras en el menú de la página de inicio.',
    close: 'Cerrar',
  },
];

/** Where the visitor's choice is kept (localStorage, so every page and later visits share it). */
export const LANG_KEY = 'fib-lang';

/** A development-only "language" that marks every phrase that went through the lists, to find the ones that did not. */
export const PSEUDO = 'qps';
