/**
 * The language card, inlined into every page by tools/i18nPlugin.ts: the first visit to the site, on whichever page,
 * opens it over the loading screen, before the scene is painted; the menu on the landing page opens it again. It is
 * inline, with its own styles, because it has to answer before any script, stylesheet or font has loaded.
 */
import { LANGUAGES, LANG_KEY, PSEUDO } from './languages';

const CARD_CSS = `
  dialog.lang { width: min(420px, calc(100% - 32px)); max-height: calc(100% - 40px); margin: auto; padding: 0; border: 0; background: transparent; color: #2f2a22; overflow: visible; }
  dialog.lang::backdrop { background: rgba(251, 246, 234, 0.55); -webkit-backdrop-filter: blur(8px) saturate(0.85); backdrop-filter: blur(8px) saturate(0.85); }
  .lang-card { position: relative; max-height: calc(100vh - 40px); max-height: calc(100dvh - 40px); overflow: auto; overscroll-behavior: contain; padding: 30px 34px 26px; border-radius: 14px; background: #fbf6ea url('/assets/paper-tile.webp') repeat; box-shadow: 0 1px 0 rgba(255, 255, 255, 0.7) inset, 0 18px 50px rgba(47, 42, 34, 0.22), 0 2px 8px rgba(47, 42, 34, 0.12); }
  .lang-h { margin: 0; font: 400 32px/1.12 'Libre Caslon Display', 'Libre Caslon Text', Georgia, serif; letter-spacing: 0.01em; text-wrap: balance; }
  .lang-h2 { margin: 4px 0 0; font: italic 400 18px/1.4 'Libre Caslon Text', Georgia, serif; color: #574e40; }
  .lang-list { margin: 18px 0 0; padding: 0; list-style: none; border-top: 1px solid rgba(47, 42, 34, 0.18); }
  .lang-list button { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 56px; padding: 8px 10px; border: 0; border-bottom: 1px solid rgba(47, 42, 34, 0.18); background-color: transparent; color: inherit; font: 400 21px/1.3 'Libre Caslon Text', Georgia, serif; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: background-color 150ms ease-out; }
  .lang-list button:active { background-color: rgba(30, 127, 92, 0.14); }
  @media (hover: hover) { .lang-list button:hover { background-color: rgba(30, 127, 92, 0.08); } }
  .lang-list button:focus-visible { outline: 2px solid #1e7f5c; outline-offset: -2px; border-radius: 4px; }
  .lang-list svg { width: 22px; height: 16px; color: #14573f; visibility: hidden; }
  .lang-list [aria-current] svg { visibility: visible; }
  .lang-later { margin: 16px 0 0; font: italic 400 15px/1.45 'Libre Caslon Text', Georgia, serif; color: #574e40; }
  .lang-x { position: absolute; top: 12px; inset-inline-end: 12px; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; color: #574e40; cursor: pointer; }
  .lang-x[hidden] { display: none; }
  .lang-x svg { width: 18px; height: 18px; }
  .lang-x:focus-visible { outline: 2px solid #1e7f5c; border-radius: 8px; }
  @media (max-width: 560px) { .lang-card { padding: 26px 22px 22px; } .lang-h { font-size: 28px; } }
`;

const CHECK =
  '<svg viewBox="0 0 22 16" aria-hidden="true"><path d="M2 8.6c2.2 1.7 3.9 3.4 5.7 5.400C11.3 8.8 15.2 4.9 20 1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CROSS =
  '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3.200c4 3.6 8 7.7 12 11.800M15 3c-4.1 3.7-8.2 7.7-12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

/**
 * Runs in <head>, before anything is drawn: the language is the link's (?lang=es), else the one chosen before, else
 * English until the card is answered. Its phrases load with the page (a script the parser waits for, so every module
 * finds them there). `sources` maps each language to this page's phrase file.
 */
export function headScript(sources: Record<string, string>, dev: boolean): string {
  const langs = LANGUAGES.map(({ code, dir, ask, later, close }) => ({ code, dir, ask, later, close }));
  return `<script>(function (w, d) {
  var langs = ${JSON.stringify(langs)}, src = ${JSON.stringify(sources)}, K = '${LANG_KEY}', asked = null, saved = null, after = [];
  var known = function (l) { return !!l && (langs.some(function (x) { return x.code === l; })${dev ? ` || l === '${PSEUDO}'` : ''}); };
  try { asked = new URL(location.href).searchParams.get('lang'); } catch (e) {}
  try { saved = localStorage.getItem(K); } catch (e) {}
  if (known(asked)) { try { localStorage.setItem(K, asked); } catch (e) {} }
  var lang = known(asked) ? asked : known(saved) ? saved : null;
  var I = w.__fibI18n = { lang: lang || 'en', chosen: !!lang, dict: {}, langs: langs,
    ask: function () { w.__fibLangCard && w.__fibLangCard(); },
    whenChosen: function (f) { I.chosen ? f() : after.push(f); },
    choose: function (l) {
      try { localStorage.setItem(K, l); } catch (e) {}
      I.chosen = true;
      if (l === I.lang) { after.splice(0).forEach(function (f) { f(); }); return false; }
      var u = new URL(location.href), kept = null;
      try { kept = localStorage.getItem(K); } catch (e) {}
      u.searchParams.delete('lang');
      if (kept !== l) u.searchParams.set('lang', l); /* (no storage, as in some private windows: the address carries it) */
      u.href === location.href ? location.reload() : location.replace(u.href);
      return true;
    } };
  var e = d.documentElement;
  e.lang = I.lang === '${PSEUDO}' ? 'en' : I.lang;
  langs.forEach(function (x) { if (x.code === I.lang) e.dir = x.dir; });
  if (src[I.lang]) d.write('<script src="' + src[I.lang] + '"><\\/script>');
})(window, document);</script>`;
}

/** The card and the script that runs it, placed right after <body> opens. */
export const CARD_HTML = `<style>${CARD_CSS}</style>
<dialog class="lang" id="lang-card" aria-labelledby="lang-h" data-no-translate>
  <div class="lang-card">
    <button type="button" class="lang-x" id="lang-x" hidden>${CROSS}</button>
    <h2 class="lang-h" id="lang-h"></h2>
    <p class="lang-h2" id="lang-h2"></p>
    <ul class="lang-list">${LANGUAGES.map((l) => `<li><button type="button" lang="${l.code}" dir="${l.dir}" data-lang="${l.code}"><span>${l.name}</span>${CHECK}</button></li>`).join('')}</ul>
    <p class="lang-later" id="lang-later"></p>
  </div>
</dialog>
<script>(function (w, d) {
  var I = w.__fibI18n, c = d.getElementById('lang-card');
  if (!I || !c || !c.showModal) return;
  var of = function (l) { return I.langs.filter(function (x) { return x.code === l; })[0]; };
  var $ = function (id) { return d.getElementById(id); };
  var first = false;
  w.__fibLangCard = function () {
    if (c.open) return;
    first = !I.chosen;
    /* a first visit is asked in the browser's own language where the site speaks it, with the question once more in the next */
    var mine = null;
    if (first) (navigator.languages || [navigator.language]).some(function (l) { return (mine = of(String(l).slice(0, 2).toLowerCase())); });
    var say = mine || of(I.lang) || I.langs[0];
    var other = first && I.langs.filter(function (x) { return x !== say; })[0];
    $('lang-h').textContent = say.ask; $('lang-h').lang = say.code;
    $('lang-h2').textContent = other ? other.ask : ''; $('lang-h2').lang = other ? other.code : say.code; $('lang-h2').hidden = !other;
    $('lang-later').textContent = say.later; $('lang-later').lang = say.code; $('lang-later').hidden = !first;
    $('lang-x').hidden = first; $('lang-x').setAttribute('aria-label', say.close);
    var now = first ? say.code : I.lang, b = null;
    c.querySelectorAll('[data-lang]').forEach(function (x) {
      if (!first && x.dataset.lang === now) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current');
      if (x.dataset.lang === now) b = x;
    });
    c.showModal();
    if (b) b.focus({ preventScroll: true });
  };
  c.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-lang]');
    if (b) { if (!I.choose(b.dataset.lang)) c.close(); }
    else if (!first && (e.target === c || e.target.closest('#lang-x'))) c.close();
  });
  /* Escape on a first visit keeps the page as it is, in English */
  c.addEventListener('cancel', function () { if (first) I.choose(I.lang); });
  if (!I.chosen) w.__fibLangCard();
})(window, document);</script>`;

/** Puts the loading screen's words into the page's language as soon as they are parsed. */
export const LOADER_SCRIPT = `<script>(function (D) {
  document.querySelectorAll('.loader-title, .loader-sr, .loader-note').forEach(function (p) {
    var n = p.firstChild, v = n && D[n.nodeValue.trim()];
    if (typeof v === 'string') n.nodeValue = v;
  });
})((window.__fibI18n || { dict: {} }).dict);</script>`;
