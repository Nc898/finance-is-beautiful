/**
 * What the loading screen says, page by page: short lines in the order you would set that scene up, so the wait feels
 * shorter (the owner, 2026-12-15: "similar to real time status updates ... page specific ... doesnt need to ... matchup
 * with whats actually happening"). Each line names something the reader is about to see. There are more than a fast
 * computer gets through, for slower ones. The last one stays until the page is ready. Every line needs its translation in src/i18n/<language>/<page>.json (tests/i18n checks).
 */
export const LOADER_LINES: Record<string, readonly string[]> = {
  'index': [
    'Stretching the paper',
    'Mixing the watercolors',
    'Planting the grove',
    'Hanging the paintings',
    'Opening the gallery',
  ],
  'time-to-grow': [
    'Turning the soil',
    'Setting two starting ages',
    'Planting two young trees',
    'Watering the roots',
    'Painting the bark',
    'Opening the first leaves',
    'Letting the sun in',
  ],
  'against-the-current': [
    'Filling the river',
    'Measuring the current',
    'Painting the far bank',
    'Putting the money in three boats',
    'Handing out the oars',
    'Marking the start line',
    'Lining up the boats',
  ],
  'nip-it-in-the-bud': [
    'Sweeping the garden path',
    'Painting two cottages',
    'Checking the card balance',
    'Training the vines up the walls',
    'Adding up the interest',
    'Sharpening the shears',
    'Raking up the leaves',
  ],
  'on-a-roll': [
    'Covering the hills in snow',
    'Planting the pines',
    'Gathering the three debts',
    'Comparing their rates',
    'Splitting the budget',
    'Rolling up the snowballs',
    'Setting up the finish line',
  ],
  'brick-by-brick': [
    'Sketching two houses',
    'Drawing up two loans',
    'Mixing the mortar',
    "Bringing in the lender's cart",
    'Stacking the bricks',
    'Loading the barrows',
    'Putting up the scaffolding',
  ],
  'low-hanging-fruit': [
    'Ripening the apples',
    'Polishing the golden apples',
    'Sorting red from gold',
    'Counting the match from work',
    'Carrying out the ladders',
    'Sharing out the baskets',
    'Planting the first rows',
  ],
  'bread-and-butter': [
    'Turning on the lamps',
    'Stocking the shelves',
    'Looking up prices since 1980',
    'Chalking them on the board',
    'Filling the pay envelope',
    'Packing the basket',
    'Opening the shop',
  ],
  'weather-the-storm': [
    'Painting the harbor',
    'Looking up returns since 1969',
    'Bringing 49 industries aboard',
    'Setting out the buoys',
    'Reading the barometer',
    'Raising the sails',
    'Casting off',
  ],
};

/**
 * The loading screen every demonstration shows while its watercolor is painted (markup and styles, inlined into
 * each page by the `loader-screen` plugin in vite.config.ts wherever a page has `<!-- loader: Its Title -->`).
 * It appears at once, before scripts, fonts or images, and fades away when the page marks itself ready.
 */
const LOADER_HTML = `<style>
  /* The loading screen every demonstration shows while its watercolor is painted. Inline so it appears at once,
     before scripts, fonts or images; it fades away when the page marks itself ready (body or html data-ready). */
  .loader {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    place-items: center;
    background: #fbf6ea url('/assets/paper-tile.webp') repeat;
    color: #2f2a22;
    transition: opacity 0.7s ease 0.15s, visibility 0s linear 0.85s;
  }
  body[data-ready] .loader,
  html[data-ready] .loader {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }
  .loader-inner {
    display: grid;
    justify-items: center;
    gap: 14px;
    text-align: center;
    padding: 0 24px;
  }
  .loader svg {
    width: 112px;
    height: 112px;
    overflow: visible;
  }
  .loader-title {
    margin: 6px 0 0;
    font: 400 34px/1.1 'Libre Caslon Display', 'Libre Caslon Text', Georgia, serif;
    letter-spacing: 0.01em;
  }
  /* What is being set up, one line after another, all in the same place. Only opacity and transform move, so the lines
     keep their pace while the page is busy painting (a timer would stall and then jump). Most pages are ready in 2 to
     3 seconds, so a line lasts just under one: long enough to read, short enough that the wait shows two or three.
     One leaves before the next arrives: two lines crossing in one place are a smudge. */
  .loader-says {
    --say: 0.95s;
    --rise: 7px;
    display: grid;
  }
  .loader-note {
    grid-area: 1 / 1;
    margin: 0;
    font: italic 400 min(18px, 4.7vw)/1.4 'Libre Caslon Text', Georgia, serif;
    color: #574e40;
    opacity: 0;
    animation: loader-say var(--say) linear calc(var(--n) * var(--say)) both;
  }
  .loader-note:first-child {
    animation-name: loader-say-first;
  }
  .loader-note:last-child {
    animation: loader-say-last 0.25s ease-out calc(var(--n) * var(--say)) both;
  }
  /* each line's dots come up one by one; the last line's keep going */
  .loader-note i {
    font-style: normal;
    opacity: 0;
    animation: loader-dot-in 0.2s ease-out calc(var(--n) * var(--say) + var(--d) * 0.17s) both;
  }
  .loader-note:last-child i {
    animation: loader-dot 1.8s ease-in-out calc(var(--n) * var(--say) + var(--d) * 0.3s) infinite;
  }
  .loader-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  /* the ink ring is drawn round and round, like a brush going over it again */
  .loader-ring {
    stroke-dasharray: 300;
    stroke-dashoffset: 300;
    animation: loader-ring 2.6s cubic-bezier(0.45, 0.05, 0.4, 0.95) infinite;
  }
  /* the sprout grows up out of the soil and its leaves open, then rests and sways */
  .loader-stem {
    stroke-dasharray: 40;
    stroke-dashoffset: 40;
    animation: loader-stem 2.6s ease-out infinite;
  }
  .loader-leaf {
    transform-box: fill-box;
    opacity: 0;
    animation: loader-leaf 2.6s ease-out infinite;
  }
  .loader-leaf.l {
    transform-origin: 100% 100%;
  }
  .loader-leaf.r {
    transform-origin: 0% 100%;
  }
  .loader-wash {
    animation: loader-wash 2.6s ease-in-out infinite;
  }
  @keyframes loader-ring {
    0% { stroke-dashoffset: 300; opacity: 0.85; }
    55% { stroke-dashoffset: 0; opacity: 0.85; }
    85% { stroke-dashoffset: 0; opacity: 0.85; }
    100% { stroke-dashoffset: 0; opacity: 0; }
  }
  @keyframes loader-stem {
    0%, 10% { stroke-dashoffset: 40; }
    45%, 100% { stroke-dashoffset: 0; }
  }
  @keyframes loader-leaf {
    0%, 35% { opacity: 0; transform: scale(0.2) rotate(0deg); }
    60% { opacity: 1; transform: scale(1) rotate(0deg); }
    78% { opacity: 1; transform: scale(1) rotate(-4deg); }
    92% { opacity: 1; transform: scale(1) rotate(2deg); }
    100% { opacity: 0; transform: scale(1) rotate(0deg); }
  }
  @keyframes loader-wash {
    0%, 100% { opacity: 0.55; }
    50% { opacity: 0.8; }
  }
  @keyframes loader-say {
    0% { opacity: 0; transform: translateY(var(--rise)); animation-timing-function: ease-out; }
    18% { opacity: 1; transform: none; }
    88% { opacity: 1; transform: none; animation-timing-function: ease-out; }
    100% { opacity: 0; transform: translateY(calc(var(--rise) * -0.6)); }
  }
  @keyframes loader-say-first {
    0%, 88% { opacity: 1; transform: none; animation-timing-function: ease-out; }
    100% { opacity: 0; transform: translateY(calc(var(--rise) * -0.6)); }
  }
  @keyframes loader-say-last {
    0% { opacity: 0; transform: translateY(var(--rise)); }
    100% { opacity: 1; transform: none; }
  }
  @keyframes loader-dot-in {
    0% { opacity: 0; }
    100% { opacity: 1; }
  }
  @keyframes loader-dot {
    0%, 100% { opacity: 0; }
    40%, 60% { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    /* (the lines still change, by fading alone) */
    .loader-says { --rise: 0px; }
    .loader-ring, .loader-stem, .loader-leaf, .loader-wash, .loader-note i, .loader-note:last-child i {
      animation: none;
      stroke-dashoffset: 0;
      opacity: 1;
    }
  }
</style>
<div class="loader" role="status" aria-live="polite" data-no-translate>
  <div class="loader-inner">
    <svg viewBox="0 0 112 112" aria-hidden="true">
      <!-- a soft wash of paper green behind, two glazes slightly offset like watercolor -->
      <g class="loader-wash">
        <ellipse cx="56" cy="60" rx="38" ry="36" fill="#c6da55" fill-opacity="0.22" />
        <ellipse cx="53" cy="57" rx="33" ry="32" fill="#7db343" fill-opacity="0.14" />
      </g>
      <!-- the hand-drawn ink ring -->
      <path class="loader-ring" d="M56 12c25 0 45 19 45 44s-20 45-45 45S11 81 11 56 31 11 58 13" fill="none" stroke="#3a2a20" stroke-width="1.6" stroke-linecap="round" />
      <!-- a mound of soil -->
      <path d="M30 80c8-6 18-8 26-8s19 2 26 8c-9 3-17 4-26 4s-18-1-26-4z" fill="#8a6a48" fill-opacity="0.55" />
      <path d="M34 80c7-4 14-5 22-5s16 1 22 5" fill="none" stroke="#5a4030" stroke-width="0.9" stroke-opacity="0.6" stroke-linecap="round" />
      <!-- the sprout -->
      <path class="loader-stem" d="M56 77c-1-10 0-20 1-28" fill="none" stroke="#4f8a3a" stroke-width="2.2" stroke-linecap="round" />
      <g class="loader-leaf l">
        <path d="M56 52c-4-9-13-12-21-10 2 8 10 13 21 10z" fill="#7db343" fill-opacity="0.85" />
        <path d="M56 52c-5-7-11-9-18-9" fill="none" stroke="#3f6e2e" stroke-width="0.9" stroke-linecap="round" />
      </g>
      <g class="loader-leaf r">
        <path d="M57 49c5-9 14-11 22-8-3 8-11 12-22 8z" fill="#58a03f" fill-opacity="0.85" />
        <path d="M57 49c6-6 12-8 19-7" fill="none" stroke="#2f5f24" stroke-width="0.9" stroke-linecap="round" />
      </g>
    </svg>
    <p class="loader-title">%LOADER_TITLE%</p>
    <p class="loader-sr">Painting the scene</p>
    <div class="loader-says" aria-hidden="true">%LOADER_LINES%</div>
  </div>
</div>`;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The loading screen of a page ("time-to-grow"), with its title and its lines. Screen readers hear one line, once. */
export function loaderHtml(title: string, page: string): string {
  const lines = LOADER_LINES[page] ?? ['Painting the scene'];
  const dots = [1, 2, 3].map((d) => `<i style="--d:${d}">.</i>`).join('');
  return LOADER_HTML.replace('%LOADER_TITLE%', () => esc(title)).replace('%LOADER_LINES%', () =>
    lines.map((l, n) => `<p class="loader-note" style="--n:${n}">${esc(l)}${dots}</p>`).join(''),
  );
}
