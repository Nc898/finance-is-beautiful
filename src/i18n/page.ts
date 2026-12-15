/**
 * Puts the page's own markup into the visitor's language. Every page's entry imports this first: by then the page is
 * parsed, and nothing has read or filled it yet. English pages are left exactly as they are.
 *
 * What is looked up: an element that holds words of its own, with only inline markup inside, is one phrase, markup
 * included ("Each <strong>tree</strong> is an investment account."), so a translation can move the bold words to where
 * they belong; anything else is looked through, down to its words. And the attributes people read or hear.
 */
import { LANG, entryOf, isPseudo, noteMissing } from './index';

const INLINE = new Set(['STRONG', 'EM', 'B', 'I', 'SUP', 'SUB', 'SPAN', 'A', 'BR', 'SMALL', 'TIME']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'svg', 'CANVAS', 'NOSCRIPT']);
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt', 'data-label'];
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** something to translate: at least two letters together (not "0.5×", "A", "−") */
const worded = (s: string): boolean => /\p{L}{2}/u.test(s);

function lookUp(key: string): string | undefined {
  const e = entryOf(key);
  if (e === undefined) noteMissing(key);
  return e;
}

function translate(el: Element): void {
  if (SKIP.has(el.tagName) || el.hasAttribute('data-no-translate')) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || !worded(v)) continue;
    if (isPseudo) el.setAttribute(a, `⟦${v}⟧`);
    else {
      const e = lookUp(squash(v));
      if (e !== undefined) el.setAttribute(a, e);
    }
  }
  const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && worded(n.nodeValue ?? ''));
  if (own && !isPseudo && [...el.querySelectorAll('*')].every((c) => INLINE.has(c.tagName))) {
    const e = lookUp(squash(el.innerHTML));
    if (e !== undefined) el.innerHTML = e;
    return;
  }
  for (const n of [...el.childNodes]) {
    if (n.nodeType === Node.ELEMENT_NODE) translate(n as Element);
    else if (n.nodeType === Node.TEXT_NODE && worded(n.nodeValue ?? '')) {
      const v = n.nodeValue!;
      if (isPseudo) n.nodeValue = v.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1⟦$2⟧$3');
      else {
        const e = lookUp(squash(v));
        if (e !== undefined) n.nodeValue = v.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a: string, b: string) => a + e + b);
      }
    }
  }
}

if (LANG !== 'en') {
  translate(document.body);
  const title = lookUp(squash(document.title));
  if (title !== undefined) document.title = title;
  const about = document.querySelector('meta[name="description"]');
  const d = about && lookUp(squash(about.getAttribute('content') ?? ''));
  if (about && d) about.setAttribute('content', d);
}
