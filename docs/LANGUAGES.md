# Languages

The site speaks English and Spanish. It was built to take the ten most spoken languages over time (the owner,
2026-12: "let's start with spanish. ideally the top 10 languages would be added in time").

## The owner's decisions
- A first visit asks for the language, on whichever page it starts. The landing page's menu changes it later.
- Demo titles are **idioms that match** in each language, not literal translations ("Nip It in the Bud" is "Cortar de
  raíz").
- The site's name, "Finance is beautiful", stays in English. Its tagline is translated.

## Defaults we chose
- Dollar amounts stay as they are ($10,000.00): the data is American.
- Spanish is neutral Latin American, with an informal "tú" (tasa, auto, computadora, canasta).
- Nothing assumes the gender of Nick, the reader, or the figures (the pickers are "Persona A" and "Persona B").
- Words painted into the scenes are translated too (the shop window, the price board, the harbor's signs).
- `?lang=es` on any link opens it in Spanish, and keeps that choice.

**The Spanish was written by Claude. A fluent speaker should read it before the owner relies on it.**

## How it works
- The English sentence is the key. In code, `` t`Each month, ${x} goes in.` `` looks up `"Each month, {0} goes in."`;
  `plural(n, 'year')` looks up `"year|years"`; `phrase(s)` looks up a string that comes from data. In a page's HTML
  nothing is marked: `src/i18n/page.ts` translates the markup at load, with the element's own HTML as the key.
- The lists are `src/i18n/<code>/common.json` (words several pages share) and one `<page>.json` per page.
  `tools/i18nPlugin.ts` merges them into one hashed file per language and page. English visitors download none.
- `src/i18n/cardHtml.ts` is the script that settles the language before anything is drawn, and the language card.

### Writing phrases
- **Whole sentences, never glued pieces.** Word order differs between languages.
- A translation may be a **list of forms**, picked by the first number in it: `"{0}-year loan": ["préstamo a {0} año",
  "préstamo a {0} años"]`. The order is zero, one, two, few, many, other, with only those the language has.
- `{0^}` gives a value a capital, for a sentence that starts with one: `"{0^}: …"` reads "Marzo de 1980: …".
- Months and dates come from the browser (`monthNames`, `monthYear`, `fullDate`). Don't translate them.
- Don't compare or search translated text in code. Compare the value it came from.
- `data-no-translate` on an element leaves it alone. The hidden `plate-ghost` labels must be translated: they set the
  width of the real ones.
- Labels over a scene have little room on a phone. Where a translation runs longer than the English, shorten it.

## Adding a language
1. Add its entry to `src/i18n/languages.ts` (its own name for itself, its direction, the card's three lines).
2. Copy `src/i18n/es/` to the new folder and translate the values.
3. `npx vitest run tests/i18n` lists what the code can say that the lists lack, and translations that lost a value.
4. `node scripts/i18n-missing.mjs <code> <page>` lists what a page shows that the lists lack (with the dev server on).
5. `npx playwright test tests/e2e/languages.spec.ts` covers every language in the list by itself.
6. Look at every demo at 1440 wide and on a phone, at the start, the middle and the end, with "How this is calculated"
   open.

### What a new language may need first
- **The price board** (Bread and Butter) is hand-lettered: `src/bread/scene/hand.ts` has only the letters English and
  Spanish use. A missing letter leaves a gap. The months on its flaps are `BOARD_MONTHS` in `src/bread/engine/format.ts`.
- **Fonts.** Libre Caslon and Figtree have Latin letters only. Chinese, Japanese, Hindi, Bengali, Arabic, Urdu and
  Russian need a matching serif and sans, loaded for that language alone.
- **Right to left** (Arabic, Urdu). The card and `<html dir>` are ready. The demos' panel, plates and captions are
  placed with left and right, and were not tried.
- **`LOCALE`** in `src/i18n/index.ts` sets how numbers and dates read.

## Finding English that was missed
`?lang=qps` (development only) puts every phrase that went through the lists in ⟦ ⟧. Anything bare was missed.

## Not translated
- The preview pictures on the landing page are baked from the English scenes, so the painted words in them stay English.
- The bakery, smithy and shop family names in the harbor, the tea, cocoa and mustard makers, and the data sources' names.
