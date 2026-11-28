/**
 * DOM layer. The static markup lives in weather-the-storm.html; this module wires it to the store, updates it only
 * when displayed values change, and owns the single polite live region.
 */
import {
  DATA_FETCHED,
  DATA_LAST,
  FLEET_MARKS,
  SOURCES,
  fleet,
  formatCurrency,
  formatFall,
  formatMultiple,
  industryRange,
  monthLabel,
  monthShortLabel,
  yearOf as monthYear,
} from '../engine';
import type { BoatState, Spread, StormFrame, StormLabel, StormLane, StormSnapshot } from '../engine';
import { BOATS_MAX, BOATS_MIN, LAST_MONTH, SPEED_MAX, SPEED_MIN, START_YEAR_MAX, START_YEAR_MIN, type Reason, type Store } from './store';
import { ALL_NOTE_KINDS, noteFor, noteKindOf } from './notes';
import type { Note, NoteKind } from './notes';
import {
  CONVOY_NAMES,
  boatMarks,
  boatName,
  boatRows,
  edgeText,
  industriesPhrase,
  fetchedText,
  filledText,
  fleetFormula,
  fleetSentence,
  ghostCaption,
  ghostEdges,
  labelText,
  positionFormula,
  pricesLine,
  sceneSummary,
  scrubSentence,
  stormRows,
  timelineTicks,
} from './text';

const SCRUB_ANNOUNCE_MS = 600;
const FLEET_ANNOUNCE_MS = 500;
const HIGHLIGHT_MS = 1500;
/** Room kept under the labels, CSS px. */
const BOTTOM_PAD = 12;
/** how near (CSS px) the pointer must be to a boat for its name tag to show */
const TAG_REACH = 30;

export interface Point {
  x: number;
  y: number;
}

export interface UIHooks {
  /** Top centre of a label's place in the bottom band. */
  labelAnchor(label: StormLabel): Point;
  /** A boat on the screen (CSS px): where it sits, just above its mast, and how tall it stands; null when it is not on
   *  the water (sailing in or out). */
  boatAnchor(industry: number): (Point & { top: number; height: number; still?: boolean; hidden?: boolean }) | null;
  /** A convoy's flagship on the screen (CSS px), for the convoy's name under it; null while it is not shown. */
  convoyAnchor(lane: StormLane): (Point & { top: number; height: number; still?: boolean }) | null;
  /** The stretch of the course in view, in doublings (the ghost sails past its edges are counted). */
  viewD(): { d0: number; d1: number };
  /** The ghost sails within the picture on the screen (CSS px), for the caption that says what they are. */
  ghostAnchors?(): (Point & { top: number; height: number })[];
  setInsets(insets: { top: number; bottom: number; side: number }): void;
}

export interface UI {
  /** Called every frame; touches the DOM only where displayed values changed. */
  update(snap: StormSnapshot): void;
  /** Called every frame after the scene rendered: positions the labels from the scene's anchors, and counts the ghosts. */
  place(frame: StormFrame): void;
  /** Force the next place() to recompute everything (after a resize or layout change). */
  invalidate(): void;
  /** Stage size in CSS px. */
  setStageSize(w: number, h: number): void;
  announce(text: string): void;
  /** Draw the eye to the controls (as the introduction closes): the panel, or its toggle when it is folded away. */
  highlight(): void;
}

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(name: string, attrs: Record<string, string>): SVGElement {
  const e = document.createElementNS(SVG_NS, name);
  for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
  return e;
}

/* ---------------------------------------------------------------- the little hand-drawn range */

const CHART_W = 264;
const CHART_MID = 17;
const CHART_PAD = 9;

/**
 * The range for fleets of one size: a hand-inked line from the worst fleet to the best, the middle 80% as a thicker wash
 * over it, a tick for the median, a dot for the reader's fleet and a taller line for the whole fleet. The scale is
 * the same for every size at a month (the least and most any single industry is worth, on a log scale), so the range
 * visibly narrows as the fleet grows. The strokes wobble a little, from a fixed seed, so it reads as drawn.
 */
function createRangeChart(svg: SVGElement) {
  const track = svgEl('path', { class: 'rc-track', fill: 'none' });
  const whisker = svgEl('path', { class: 'rc-whisker', fill: 'none' });
  const wash = svgEl('path', { class: 'rc-wash', fill: 'none' });
  const wash2 = svgEl('path', { class: 'rc-wash rc-wash2', fill: 'none' });
  const median = svgEl('path', { class: 'rc-median', fill: 'none' });
  const whole = svgEl('path', { class: 'rc-whole', fill: 'none' });
  const mine = svgEl('circle', { class: 'rc-mine', r: '4.7', cy: String(CHART_MID) });
  svg.append(track, whisker, wash, wash2, whole, median, mine);

  /** a stroke from x1 to x2 that is not quite straight */
  const stroke = (x1: number, x2: number, y: number, wobble: number, seed: number): string => {
    const dx = x2 - x1;
    if (Math.abs(dx) < 1) return `M${x1.toFixed(1)} ${y}h${Math.max(dx, 0.01).toFixed(2)}`;
    const a = Math.sin(seed * 12.9898) * wobble;
    const b = Math.cos(seed * 78.233) * wobble;
    return `M${x1.toFixed(1)} ${y} C${(x1 + dx * 0.3).toFixed(1)} ${(y + a).toFixed(1)} ${(x1 + dx * 0.7).toFixed(1)} ${(y + b).toFixed(1)} ${x2.toFixed(1)} ${y}`;
  };
  const tick = (x: number, y1: number, y2: number, lean: number): string => `M${(x - lean).toFixed(1)} ${y1}L${(x + lean).toFixed(1)} ${y2}`;

  return {
    draw(sp: Spread, month: number, fleetValue: number, wholeValue: number, seed: number): void {
      const { min, max } = industryRange(month);
      const lo = Math.log(min);
      const span = Math.max(1e-6, Math.log(max) - lo);
      const x = (v: number) => CHART_PAD + ((Math.log(Math.max(min, Math.min(max, v))) - lo) / span) * (CHART_W - 2 * CHART_PAD);
      track.setAttribute('d', `${stroke(CHART_PAD - 3, CHART_W - CHART_PAD + 3, CHART_MID, 0.5, seed + 1)}M${CHART_PAD - 3} ${CHART_MID - 3}v6M${CHART_W - CHART_PAD + 3} ${CHART_MID - 3}v6`);
      whisker.setAttribute('d', stroke(x(sp.worst), x(sp.best), CHART_MID, 0.9, seed + 2));
      wash.setAttribute('d', stroke(x(sp.p10), x(sp.p90), CHART_MID, 0.7, seed + 3));
      wash2.setAttribute('d', stroke(x(sp.p10) + 1.5, x(sp.p90) - 1.5, CHART_MID + 0.8, 0.6, seed + 4));
      median.setAttribute('d', tick(x(sp.median), CHART_MID - 8, CHART_MID + 8, 0.6));
      whole.setAttribute('d', tick(x(wholeValue), CHART_MID - 14, CHART_MID + 14, 0));
      mine.setAttribute('cx', x(fleetValue).toFixed(1));
    },
  };
}

export function createUI(store: Store, hooks: UIHooks): UI {
  const { state, actions } = store;

  const canvas = $<HTMLCanvasElement>('scene');
  const stage = $('stage');
  const dock = $('dock');
  const how = $<HTMLDetailsElement>('how');
  const announcer = $('announcer');
  const summaryEl = $('summary');
  const playBtn = $<HTMLButtonElement>('btn-play');
  const playLabel = $('play-label');
  const icoPlay = playBtn.querySelector<SVGElement>('.ico-play')!;
  const icoPause = playBtn.querySelector<SVGElement>('.ico-pause')!;
  const timeline = $<HTMLInputElement>('timeline');
  const ageReadout = $('age-readout');
  const yearReadout = $('year-readout');
  const ticksEl = $('scale-ticks');
  const reduceBox = $<HTMLInputElement>('reduce-motion');
  const speedSlider = $<HTMLInputElement>('speed');
  const speedReadout = $('speed-readout');
  const boatsSlider = $<HTMLInputElement>('boats');
  const boatsReadout = $('boats-readout');
  const boatTicks = $('boat-ticks');
  const anotherBtn = $<HTMLButtonElement>('btn-another');
  const pickList = $('pick-list');
  const startSel = $<HTMLSelectElement>('start-year');
  const pickSearch = $<HTMLInputElement>('pick-search');
  const pickEmpty = $('pick-empty');
  const pickClear = $<HTMLButtonElement>('pick-clear');
  const pickNote = $('pick-note');
  const spreadLabel = $('label-spread');
  const boatTag = $('boat-tag');
  // the speed slider runs on a log scale (0..1000), so slow speeds get as much travel as fast ones and 1x sits a
  // little past the middle; near 1x it settles on 1x exactly
  const LOG_SPAN = Math.log(SPEED_MAX / SPEED_MIN);
  const sliderToSpeed = (v: number): number => {
    const s = SPEED_MIN * Math.exp((v / 1000) * LOG_SPAN);
    return Math.abs(s - 1) < 0.06 ? 1 : s;
  };
  const speedToSlider = (s: number): number => Math.round((Math.log(s / SPEED_MIN) / LOG_SPAN) * 1000);
  const speedText = (s: number): string => `${Number.isInteger(s) ? s : s.toFixed(1)}`;

  const labels: Record<StormLabel, { root: HTMLElement; w: number; h: number }> = {
    fleet: { root: $('label-fleet'), w: 0, h: 0 },
    spread: { root: $('label-spread'), w: 0, h: 0 },
    whole: { root: $('label-whole'), w: 0, h: 0 },
  };
  const fleetCount = $('fleet-count');
  const fleetValue = $('fleet-value');
  const fleetCourse = $('fleet-course');
  const fleetNote = $('fleet-note');
  const fleetWorst = $('fleet-worst');
  const spreadHead = $('spread-head');
  const spreadRangeA = $('spread-range-a');
  const spreadRangeB = $('spread-range-b');
  const spreadBehind = $('spread-behind');
  const spreadMin = $('spread-min');
  const spreadMax = $('spread-max');
  const wholeValueEl = $('whole-value');
  const wholeCourse = $('whole-course');
  const wholeSub = $('whole-sub');
  /** the ghost sails counted at the picture's edges: "2 more behind" at the left, "4 more ahead" at the right */
  const edges = {
    behind: { el: $('edge-behind'), w: 0, h: 0, text: '' },
    ahead: { el: $('edge-ahead'), w: 0, h: 0, text: '' },
  };
  const chart = createRangeChart($('spread-chart') as unknown as SVGElement);

  let stageW = 0;
  let stageH = 0;
  /** room between an edge note and the labels under it */
  const EDGE_GAP = 8;
  const narrow = () => stageW < 700;
  /** the least room between two labels in a row */
  const LABEL_GAP = 20;
  /** The spread goes under the fleet and the whole fleet on phones, and wherever the three will not sit side by side
   *  (judged against the room left with the panel open, so opening it never changes the bottom band). */
  const stacked = (): boolean => {
    if (narrow()) return true;
    const room = stageW - 16 - sideReserve();
    // (a little slack for the figures that grow: "$4,778,869")
    return labels.fleet.w + labels.spread.w + 24 + labels.whole.w + 2 * LABEL_GAP > room;
  };

  /* ---------------- live region ---------------- */

  let sayTimer = 0;
  let lastSaid = '';
  /** Single polite live region. The latest message replaces any pending one. */
  function announce(text: string, delay = 0): void {
    window.clearTimeout(sayTimer);
    const fire = () => {
      announcer.textContent = text === lastSaid ? text + ' ' : text;
      lastSaid = announcer.textContent;
    };
    if (delay > 0) sayTimer = window.setTimeout(fire, delay);
    else fire();
  }

  /* ---------------- summary + canvas label (discrete changes only) ---------------- */

  let summaryTimer = 0;
  function refreshSummary(): void {
    const text = sceneSummary(state.n, state.draw, state.month);
    canvas.setAttribute('aria-label', text);
    setText(summaryEl, text);
  }
  function scheduleSummary(delay: number): void {
    window.clearTimeout(summaryTimer);
    summaryTimer = window.setTimeout(refreshSummary, delay);
  }

  /* ---------------- timeline scale bar and the boats' marks ---------------- */

  /** where a month sits along the timeline, which runs from the moment the money goes to sea (the month before the
   *  start) to the last month (0 … 1) */
  const along = (m: number): number => (m - state.start + 1) / Math.max(1, LAST_MONTH - state.start + 1);

  function buildScale(): void {
    timeline.min = String(state.start - 1);
    timeline.max = String(LAST_MONTH);
    ticksEl.textContent = '';
    const frag = document.createDocumentFragment();
    for (const tick of timelineTicks(state.start)) {
      const left = `${along(tick.month) * 100}%`;
      const t = el('span', undefined, tick.major ? 'tick major' : 'tick');
      t.style.left = left;
      frag.appendChild(t);
      if (tick.label) {
        const lab = el('span', tick.label, 'tick-label');
        lab.style.left = left;
        frag.appendChild(lab);
      }
    }
    ticksEl.appendChild(frag);

    boatsSlider.min = String(BOATS_MIN);
    boatsSlider.max = String(BOATS_MAX);
    boatTicks.textContent = '';
    const marks = document.createDocumentFragment();
    for (const m of boatMarks(FLEET_MARKS, BOATS_MIN, BOATS_MAX)) {
      const left = `${m.at * 100}%`;
      const t = el('span', undefined, 'tick major');
      t.style.left = left;
      const lab = el('span', String(m.n), 'tick-label');
      lab.style.left = left;
      marks.append(t, lab);
    }
    boatTicks.appendChild(marks);
  }

  /* ---------------- stable insets for the scene ---------------- */

  const ghostCap = $('cap-ghost');
  let lastInsets = { top: -1, bottom: -1, side: -1 };

  /** Wide screens reserve the side panel's width whether it is open or not, so toggling it only slides the scene.
   *  (read from the stylesheet once per size, never per frame) */
  let panelW = -1;
  function sideReserve(): number {
    if (stageW < 900) return 0;
    if (panelW < 0) panelW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--panel-w')) || 0;
    return panelW;
  }

  /** Tallest note the fleet can produce, at the current width (measured in a hidden twin). */
  function tallestCaption(): number {
    let tallest = 0;
    for (const kind of ALL_NOTE_KINDS) {
      const c = noteFor(kind, state.n, state.draw);
      setText(ghostCap.querySelector<HTMLElement>('.cap-1')!, c.primary);
      setText(ghostCap.querySelector<HTMLElement>('.cap-2')!, c.secondary ?? '');
      tallest = Math.max(tallest, ghostCap.offsetHeight);
    }
    return tallest;
  }

  /** The bottom band holds the labels (the fleet and the whole fleet; on phones the spread too, under them). */
  function bottomBand(): number {
    const row = stacked() ? Math.max(labels.fleet.h, labels.whole.h) + labels.spread.h + 6 : Math.max(labels.fleet.h, labels.spread.h, labels.whole.h);
    return Math.ceil(row + BOTTOM_PAD);
  }

  function applyInsets(): void {
    if (!stageW) return;
    const capEl = $('caption');
    const capTop = parseFloat(getComputedStyle(capEl).getPropertyValue('--cap-top-closed')) || capEl.offsetTop;
    const masthead = (document.querySelector('.masthead') as HTMLElement).offsetHeight;
    const capBottom = capTop + tallestCaption();
    // on phones the year readout sits just under the note
    stage.style.setProperty('--year-top', `${Math.round(capBottom + 4)}px`);
    const top = Math.ceil(Math.max(masthead + 4, capBottom + 4 + (narrow() ? 22 : 0)));
    const bottom = bottomBand();
    const side = sideReserve();
    if (top !== lastInsets.top || bottom !== lastInsets.bottom || side !== lastInsets.side) {
      lastInsets = { top, bottom, side };
      hooks.setInsets({ top, bottom, side });
      invalidate();
    }
  }

  /** Horizontal range (overlay coordinates) in which labels may sit: with the panel open on wide screens the overlay
   *  is slid left by half the panel. */
  function labelRange(): { lo: number; hi: number } {
    const shift = panelOpen() && stageW >= 900 ? sideReserve() / 2 : 0;
    return { lo: 8 + shift, hi: stageW - 8 - shift };
  }

  /* ---------------- the labels ---------------- */

  let labelsKey = '';

  function measureAll(): void {
    for (const k of Object.keys(labels) as StormLabel[]) {
      labels[k].w = labels[k].root.offsetWidth;
      labels[k].h = labels[k].root.offsetHeight;
    }
    for (const e of Object.values(edges)) {
      if (e.text) {
        e.w = e.el.offsetWidth;
        e.h = e.el.offsetHeight;
      }
    }
  }

  function updateLabels(snap: StormSnapshot): void {
    const row = snap.row;
    const t = labelText(state.n, row);
    const key = `${state.n}|${state.draw}|${row.month}`;
    if (key === labelsKey) return;
    labelsKey = key;
    setText(fleetCount, `(${t.fleetCount})`);
    setText(fleetValue, t.fleetValue);
    setText(fleetCourse, t.fleetCourse);
    setText(fleetNote, t.fleetNote);
    setText(fleetWorst, t.fleetWorst);
    setText(spreadHead, t.spreadHead);
    setText(spreadRangeA, t.spreadRange[0]);
    setText(spreadRangeB, t.spreadRange[1]);
    setText(spreadBehind, t.spreadBehind);
    setText(wholeValueEl, t.wholeValue);
    setText(wholeCourse, t.wholeCourse);
    setText(wholeSub, t.wholeSub);
    // (an empty portfolio has no spread to draw: the chart waits, keeping its room)
    spreadLabel.classList.toggle('is-empty', state.n === 0);
    if (state.n > 0) chart.draw(row.spread, row.month, row.fleetValue, row.wholeValue, state.n * 0.37);
    // the ends of the scale: the least and the most any single industry is worth this month
    const ends = industryRange(row.month);
    setText(spreadMin, formatCurrency(ends.min));
    setText(spreadMax, formatCurrency(ends.max));
    // (the sizes are fixed by the stylesheet; they are measured when the layout changes, never per month)
  }

  const lastTransform: Record<string, string> = {};
  /** where each box sits this frame (the boats' names keep clear of them) */
  const cardBoxes: Record<string, { x0: number; x1: number; y0: number; y1: number }> = {};

  /** Sit a box with its top-centre at (cx, top), clamped inside the range. */
  function put(label: StormLabel, cx: number, top: number, range: { lo: number; hi: number }): void {
    const { root, w, h } = labels[label];
    const x = Math.max(range.lo, Math.min(range.hi - w, cx - w / 2));
    cardBoxes[label] = { x0: x, x1: x + w, y0: top, y1: top + h };
    const tf = `translate(${Math.round(x)}px, ${Math.round(top)}px)`;
    if (tf !== lastTransform[label]) {
      lastTransform[label] = tf;
      root.style.transform = tf;
    }
  }

  function placeLabels(): void {
    const range = labelRange();
    const a = hooks.labelAnchor('fleet');
    const b = hooks.labelAnchor('whole');
    const m = hooks.labelAnchor('spread');
    if (stacked()) {
      // the fleet and the whole fleet at their places (pushed apart if they would touch), the spread under them
      const [xa, xb] = row([a.x, b.x], [labels.fleet.w, labels.whole.w], range);
      put('fleet', xa, a.y, range);
      put('whole', xb, b.y, range);
      const below = Math.max(labels.fleet.h, labels.whole.h) + Math.max(a.y, b.y) + 6;
      put('spread', (xa + xb) / 2, below, range);
      return;
    }
    // the three in a row at their places in the scene, pushed apart where they would touch
    const [xa, xm, xb] = row([a.x, m.x, b.x], [labels.fleet.w, labels.spread.w, labels.whole.w], range);
    put('fleet', xa, a.y, range);
    put('spread', xm, m.y, range);
    put('whole', xb, b.y, range);
  }

  /**
   * Centres for boxes in a row, left to right: each as near its wanted centre as it can be, never closer to the next
   * than LABEL_GAP, all inside the range. Boxes that would touch are pushed apart from the middle of their group.
   */
  function row(want: number[], w: number[], range: { lo: number; hi: number }): number[] {
    const n = want.length;
    const left = want.map((c, i) => c - w[i]! / 2);
    // forward: each clear of the one before it; then back from the range's end; then from its start again
    for (let i = 1; i < n; i++) left[i] = Math.max(left[i]!, left[i - 1]! + w[i - 1]! + LABEL_GAP);
    left[n - 1] = Math.min(left[n - 1]!, range.hi - w[n - 1]!);
    for (let i = n - 2; i >= 0; i--) left[i] = Math.min(left[i]!, left[i + 1]! - LABEL_GAP - w[i]!);
    left[0] = Math.max(left[0]!, range.lo);
    for (let i = 1; i < n; i++) left[i] = Math.max(left[i]!, left[i - 1]! + w[i - 1]! + LABEL_GAP);
    return left.map((l, i) => l + w[i]! / 2);
  }

  function invalidate(): void {
    for (const k of Object.keys(lastTransform)) delete lastTransform[k];
  }

  /* ---------------- dock height -> stage height ---------------- */

  let lastDockH = -1;
  function syncDockHeight(): void {
    if (how.open) return; // keep the scene steady while the explanation is open
    const h = dock.offsetHeight;
    if (Math.abs(h - lastDockH) < 0.5) return;
    lastDockH = h;
    document.documentElement.style.setProperty('--dock-h', `${h}px`);
  }
  let passQueued = false;
  const repass = () => {
    if (passQueued) return;
    passQueued = true;
    requestAnimationFrame(() => {
      passQueued = false;
      syncDockHeight();
      measureAll();
      applyInsets();
      invalidate();
    });
  };
  new ResizeObserver(repass).observe(dock);
  const labelObs = new ResizeObserver(repass);
  for (const k of Object.keys(labels) as StormLabel[]) labelObs.observe(labels[k].root);
  how.addEventListener('toggle', () => {
    syncDockHeight();
    if (how.open) updateTables(true);
  });

  /* ---------------- the name tag of the boat under the pointer ---------------- */

  let tagIndustry = -1;
  let pointer: Point | null = null;
  let lastSnap: StormSnapshot | null = null;
  function updateTag(): void {
    if (!pointer || !lastSnap) {
      if (!boatTag.hidden) boatTag.hidden = true;
      tagIndustry = -1;
      return;
    }
    let best: { industry: number; d: number; at: Point } | null = null;
    for (const b of lastSnap.boats) {
      const at = hooks.boatAnchor(b.industry);
      if (!at || at.hidden) continue;
      const d = Math.hypot(at.x - pointer.x, at.y - pointer.y);
      if (d <= TAG_REACH && (!best || d < best.d)) best = { industry: b.industry, d, at };
    }
    if (!best) {
      if (!boatTag.hidden) boatTag.hidden = true;
      tagIndustry = -1;
      return;
    }
    const boat = lastSnap.boats.find((x) => x.industry === best!.industry)!;
    const text = `${boatName(boat.industry)}: ${formatCurrency(boat.multiple * 10_000)} if all in`;
    setText(boatTag, text);
    boatTag.hidden = false;
    const w = boatTag.offsetWidth;
    const x = Math.max(8, Math.min(stageW - 8 - w, best.at.x - w / 2));
    boatTag.style.transform = `translate(${Math.round(x)}px, ${Math.round(best.at.y - 36)}px)`;
    tagIndustry = best.industry;
  }
  let tagQueued = false;
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = stage.getBoundingClientRect();
    // the overlay slides with the scene when the panel is open on wide screens, and so do the boats' anchors
    const shift = panelOpen() && stageW >= 900 ? sideReserve() / 2 : 0;
    pointer = { x: e.clientX - r.left + shift, y: e.clientY - r.top };
    if (tagQueued) return;
    tagQueued = true;
    requestAnimationFrame(() => {
      tagQueued = false;
      updateTag();
    });
  });
  stage.addEventListener('pointerleave', () => {
    pointer = null;
    updateTag();
  });

  /* ---------------- notes ---------------- */

  const layers = Array.from(document.querySelectorAll<HTMLElement>('#caption .cap[data-layer]'));
  let activeLayer = 0;
  let captionKey = '';
  function setCaption(c: Note | null): void {
    // a live secondary line is rewritten in place, so it is not part of the identity of the caption
    const key = c ? `${c.kind}|${c.primary}|${c.live ? '' : (c.secondary ?? '')}` : '';
    if (key === captionKey) {
      if (c?.live) setText(layers[activeLayer].querySelector<HTMLElement>('.cap-2')!, c.secondary ?? '');
      return;
    }
    captionKey = key;
    const cur = layers[activeLayer];
    if (!c) {
      cur.classList.remove('on');
      cur.setAttribute('aria-hidden', 'true');
      return;
    }
    const next = layers[1 - activeLayer];
    setText(next.querySelector<HTMLElement>('.cap-1')!, c.primary);
    setText(next.querySelector<HTMLElement>('.cap-2')!, c.secondary ?? '');
    next.classList.add('on');
    next.removeAttribute('aria-hidden');
    cur.classList.remove('on');
    cur.setAttribute('aria-hidden', 'true');
    activeLayer = 1 - activeLayer;
  }

  /* ---------------- "How this is calculated" ---------------- */

  const cells = new Map<string, HTMLElement>();
  document.querySelectorAll<HTMLElement>('[data-cell]').forEach((c) => cells.set(c.dataset.cell!, c));
  const setCell = (k: string, v: string) => {
    const e = cells.get(k);
    if (e) setText(e, v);
  };
  const boatsBody = $('boats-table').querySelector('tbody')!;
  const stormsBody = $('storms-table').querySelector('tbody')!;

  /** The static parts: the storms, the sources, the months filled in. */
  function fillStatic(): void {
    stormsBody.textContent = '';
    for (const s of stormRows()) {
      const tr = el('tr');
      const th = el('th', s.span);
      th.scope = 'row';
      tr.append(th, el('td', s.fall));
      stormsBody.appendChild(tr);
    }
    const src = $('sources');
    src.textContent = '';
    const returns = el('li', 'Returns: Kenneth R. French Data Library (Tuck School of Business, Dartmouth), "49 Industry Portfolios", average value-weighted monthly returns, July 1969 to ');
    returns.appendChild(document.createTextNode(`${monthLabel(LAST_MONTH)}. Each industry is every US-listed company in it, weighted by size.`));
    src.appendChild(returns);
    const prices = el('li', 'Prices: consumer price index for all urban consumers, all items, not seasonally adjusted, U.S. Bureau of Labor Statistics through FRED (Federal Reserve Bank of St. Louis): ');
    prices.appendChild(el('span', SOURCES.cpi, 'code'));
    prices.appendChild(document.createTextNode('.'));
    src.appendChild(prices);
    src.appendChild(el('li', `Data through ${DATA_LAST}, fetched ${fetchedText(DATA_FETCHED)}.`));
    const filled = filledText();
    setText($('filled-note'), filled ? `The BLS did not publish ${filled}. That month's prices are a straight line between the months either side.` : '');
  }

  let nowNote: NoteKind | null = null;
  let noteMonth = -1;
  let timelineKey = '';
  let tableKey = '';
  let noteFleet = '';

  function updateTables(force = false, snap: StormSnapshot | null = lastSnap): void {
    if (!how.open || !snap) return;
    const row = snap.row;
    const key = `${row.month}|${state.n}|${state.draw}`;
    if (!force && key === tableKey) return;
    tableKey = key;
    setText($('how-month'), row.shortLabel);
    setCell('pricesLine', pricesLine(row.month));
    setCell('fleetFormula', fleetFormula(row));
    setCell('courseYours', state.n === 0 ? 'No industries' : positionFormula(row.fleetValue));
    setCell('courseMarket', positionFormula(row.wholeValue));
    boatsBody.textContent = '';
    const frag = document.createDocumentFragment();
    for (const b of boatRows(row)) {
      const tr = el('tr');
      const th = el('th', b.name);
      th.scope = 'row';
      tr.append(th, el('td', formatCurrency(b.value)), el('td', formatMultiple(b.multiple)), el('td', b.drawdown < 0.005 ? 'at best' : formatFall(b.drawdown)));
      frag.appendChild(tr);
    }
    boatsBody.appendChild(frag);
  }

  /* ---------------- per-frame update ---------------- */

  function update(snap: StormSnapshot): void {
    lastSnap = snap;

    // The note for the month on the clock (announced as it changes while playing; a drag announces the moment it
    // lands on instead).
    const kind = noteKindOf(snap.statementMonth, state.n, state.draw);
    const fleetKey = `${state.n}|${state.draw}`;
    if (snap.statementMonth !== noteMonth || fleetKey !== noteFleet) {
      noteMonth = snap.statementMonth;
      noteFleet = fleetKey;
      const note = noteFor(kind, state.n, state.draw, snap.statementMonth);
      const kindChanged = kind !== nowNote;
      nowNote = kind;
      setCaption(note);
      if (kindChanged && state.playing) announce([note.primary, note.secondary].filter(Boolean).join(' '));
    }

    // the labels' numbers change only when the statement month turns over (or the fleet changes)
    updateLabels(snap);

    // Timeline + readouts (on the statement month: whole months, as a statement moves).
    const m = snap.statementMonth;
    if (String(m) !== timelineKey) {
      timelineKey = String(m);
      if (document.activeElement !== timeline || String(m) !== timeline.value) timeline.value = String(m);
      timeline.style.setProperty('--frac', String(along(m)));
      timeline.setAttribute('aria-valuetext', monthLabel(m));
      setText(ageReadout, monthShortLabel(m));
      setText(yearReadout, monthShortLabel(m));
    }

    updateTables(false, snap);
  }

  /* ---------------- each boat's industry and what it is worth, under its hull ---------------- */

  const namesLayer = $('boat-names');
  /** one name per boat in the fleet, made when the boat first appears, with that boat's money under it; measured
   *  again only when its size or the length of its amount changes (the digits are tabular) */
  /** hid: faded out behind a nearer boat's name; settle: 0 while its boat sails … 1 once it lies at its place (eased) */
  type BoatName = { el: HTMLElement; amt: HTMLElement; size: string; w: number; h: number; tf: string; text: string; state: string; hid: boolean; settle: number; gone: number };
  const names = new Map<number, BoatName>();
  const NAME_GAP = 2;
  /** the names of boats sailing home into the harbor: they fade as the boat shrinks into it (the boat is gone behind the
   *  breakwater when its anchor goes, and the name with it) */
  const fadeOut = new Set<BoatName>();
  /** a long name wraps to a second line past this width (px, by the name's size), so neighbours in a row never touch */
  const NAME_MAX_W = { s: 78, m: 88, l: 104 } as const;
  /** when the names were last placed (for the easing at the edge) */
  let namesAt = 0;
  /** past this many boats the farthest ones keep only their names (the hover tag still gives their money) */
  const FAR_AMOUNTS_UP_TO = 20;
  /** past this many boats the convoy sails in three or more rows, close in depth: a name hangs under its hull as one
   *  line, so it never sits on the next row's hulls (the hover tag and the panel still give the money) */
  const AMOUNTS_UP_TO = 9;

  /** the boxes of the boat names showing now (the ghost caption keeps clear of them) */
  const nameBoxes: { x0: number; x1: number; y0: number; y1: number }[] = [];

  function updateNames(): void {
    if (!lastSnap) return;
    const on = new Set<number>();
    const items: { n: BoatName; at: Point & { top: number; height: number; still?: boolean; hidden?: boolean } }[] = [];
    const crowded = lastSnap.boats.length > FAR_AMOUNTS_UP_TO;
    // the amounts follow the whole month, like every other figure on the page (they change a few times a second
    // while playing, not every frame, so the names are not laid out and repainted each frame)
    const month = new Map<number, BoatState>();
    for (const b of lastSnap.row.boats) month.set(b.industry, b);
    for (const b of lastSnap.boats) {
      on.add(b.industry);
      let n = names.get(b.industry);
      if (n) fadeOut.delete(n);
      if (!n) {
        const el = document.createElement('span');
        el.className = 'boat-name';
        el.style.whiteSpace = 'normal';
        el.style.textWrap = 'balance';
        el.style.lineHeight = '1.05';
        el.dataset.industry = String(b.industry);
        const label = document.createElement('span');
        label.className = 'boat-name-label';
        label.textContent = boatName(b.industry);
        const amt = document.createElement('span');
        amt.className = 'boat-amount';
        el.append(label, amt);
        namesLayer.appendChild(el);
        n = { el, amt, size: '', w: 0, h: 0, tf: '', text: '', state: '', hid: false, settle: 0, gone: 0 };
        names.set(b.industry, n);
      }
      // its share of the stake now, in today's dollars: cream while it is ahead of where it started, a muted red
      // while it is behind
      const mb = month.get(b.industry) ?? b;
      const text = formatCurrency(mb.value);
      let remeasure = false;
      if (text !== n.text) {
        remeasure = text.length !== n.text.length;
        n.text = text;
        n.amt.textContent = text;
      }
      const state = mb.multiple >= 1 ? 'ahead' : 'behind';
      if (state !== n.state) {
        n.state = state;
        n.el.dataset.state = state;
      }
      const at = hooks.boatAnchor(b.industry);
      if (!at) {
        if (!n.el.hidden) n.el.hidden = true;
        continue;
      }
      if (n.el.hidden) n.el.hidden = false;
      // three sizes by how tall the boat stands, so near boats carry larger names than far ones (a boat near a
      // threshold keeps its size, so a name does not flip back and forth as its boat bobs)
      const band = (h: number) => (h > 80 ? 'l' : h > 34 ? 'm' : 's');
      const size = band(at.height * 1.05) === band(at.height * 0.95) || !n.size ? band(at.height) : n.size;
      const quiet = lastSnap.boats.length > AMOUNTS_UP_TO || (crowded && size === 's');
      if (quiet !== (n.el.dataset.quiet === '1')) {
        n.el.dataset.quiet = quiet ? '1' : '';
        remeasure = true;
      }
      if (size !== n.size) {
        n.size = size;
        n.el.dataset.size = size;
        n.el.style.maxWidth = `${NAME_MAX_W[size as keyof typeof NAME_MAX_W]}px`;
        remeasure = true;
      }
      if (remeasure) {
        n.w = n.el.offsetWidth;
        n.h = n.el.offsetHeight;
      }
      n.gone = Math.max(n.gone, at.height);
      items.push({ n, at });
    }
    for (const [k, n] of names) {
      if (on.has(k)) continue;
      // a boat that has left the fleet keeps its name while it sails off (it goes with the boat), and the name is
      // taken down once the boat is gone from the picture
      const at = hooks.boatAnchor(k);
      if (!at) {
        n.el.remove();
        names.delete(k);
      } else {
        if (at.height < n.gone * 0.8) fadeOut.add(n);
        items.push({ n, at });
      }
    }
    // each name sits just under its own hull, centred, always below its boat, and it never moves aside: it is fixed to its
    // boat. Where a nearer boat's name (or a box) covers it, it fades out, as the farther boat is behind, and comes back
    // once its boat is clear (a little later than it went, so it does not flicker as the boats bob).
    items.sort((a, b) => b.at.height - a.at.height);
    const range = labelRange();
    const cards = Object.values(cardBoxes);
    type Box = { x0: number; x1: number; y0: number; y1: number };
    const placed: Box[] = nameBoxes;
    placed.length = 0;
    // how much of a list of boxes a name at (x, y) would cover
    const cover = (list: readonly Box[], x: number, y: number, w: number, h: number): number => {
      let a = 0;
      for (const r of list) {
        const ow = Math.min(x + w, r.x1 + NAME_GAP) - Math.max(x, r.x0 - NAME_GAP);
        const oh = Math.min(y + h, r.y1 + NAME_GAP) - Math.max(y, r.y0 - NAME_GAP);
        if (ow > 0 && oh > 0) a += ow * oh;
      }
      return a;
    };
    const now = performance.now();
    const step = Math.min(1, (now - (namesAt || now)) / 1000 / 0.5);
    namesAt = now;
    for (const { n, at } of items) {
      // centred under its boat. Near the picture's edge it may shift inward to stay readable: while its boat sails, by
      // at most a fifth of its width (so it sails in and out with its boat, past the edge with it, rather than ahead of
      // it); once its boat lies at its place, as far as it needs, keeping only a share of the hull under it (eased in
      // over half a second, so it never jumps)
      n.settle = at.still ? Math.min(1, n.settle + step) : 0;
      const reach = n.w * 0.28 + (Math.min(n.w / 2, at.height * 0.3) - n.w * 0.28) * n.settle;
      const x = Math.max(Math.min(range.lo, at.x - reach), Math.min(Math.max(range.hi, at.x + reach) - n.w, at.x - n.w / 2));
      // (in three or more rows, close in depth, it hangs a little nearer its hull)
      const y = at.y + at.height * (lastSnap.boats.length > AMOUNTS_UP_TO ? 0.11 : 0.17);
      const area = n.w * n.h;
      const over = cover(placed, x, y, n.w, n.h);
      const hid = fadeOut.has(n) || !!at.hidden || cover(cards, x, y, n.w, n.h) > 0 || over > area * (n.hid ? 0.03 : 0.08);
      if (hid !== n.hid) {
        n.hid = hid;
        n.el.dataset.hid = hid ? '1' : '';
      }
      if (!hid) placed.push({ x0: x, x1: x + n.w, y0: y, y1: y + n.h });
      const tf = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (tf !== n.tf) {
        n.tf = tf;
        n.el.style.transform = tf;
      }
    }
  }

  /* ---------------- the ghost sails past the picture's edges ---------------- */

  /** Two quiet notes, just above the bottom band at the picture's left and right edges: the ghost sails out of view,
   *  "2 more behind" (left) and "4 more ahead" (right). Hidden when there are none. */
  function placeEdges(frame: StormFrame): void {
    const counts = ghostEdges(frame.ghosts, hooks.viewD());
    const range = labelRange();
    // the band's top: the highest label (they never rise above the scene's bottom inset)
    let bandTop = stageH - lastInsets.bottom;
    for (const k of ['fleet', 'spread', 'whole']) bandTop = Math.min(bandTop, cardBoxes[k]?.y0 ?? bandTop);
    for (const side of ['behind', 'ahead'] as const) {
      const e = edges[side];
      const text = edgeText(counts[side], side);
      if (text !== e.text) {
        e.text = text;
        e.el.textContent = text;
        e.el.hidden = !text;
        if (text) {
          e.w = e.el.offsetWidth;
          e.h = e.el.offsetHeight;
        }
      }
      if (!text) {
        delete cardBoxes[`edge-${side}`];
        continue;
      }
      const x = side === 'behind' ? range.lo : range.hi - e.w;
      const y = bandTop - e.h - EDGE_GAP;
      cardBoxes[`edge-${side}`] = { x0: x, x1: x + e.w, y0: y, y1: y + e.h };
      const tf = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (tf !== lastTransform[`edge-${side}`]) {
        lastTransform[`edge-${side}`] = tf;
        e.el.style.transform = tf;
      }
    }
  }

  /* ---------------- "Your portfolio" and "The market", under each flagship ---------------- */

  const convoyNames = {} as Record<StormLane, { el: HTMLElement; w: number; h: number; size: string; tf: string }>;
  for (const lane of ['yours', 'market'] as const) {
    const e = document.createElement('span');
    e.className = 'boat-name convoy-name';
    e.dataset.lane = lane;
    e.hidden = true;
    const label = document.createElement('span');
    label.className = 'boat-name-label';
    label.textContent = CONVOY_NAMES[lane];
    e.append(label);
    namesLayer.appendChild(e);
    convoyNames[lane] = { el: e, w: 0, h: 0, size: '', tf: '' };
  }

  function placeConvoyNames(frame: StormFrame): void {
    const range = labelRange();
    for (const lane of ['yours', 'market'] as const) {
      const c = convoyNames[lane];
      const at = lane === 'yours' && !frame.yours ? null : hooks.convoyAnchor(lane);
      if (!at) {
        if (!c.el.hidden) c.el.hidden = true;
        delete cardBoxes[`convoy-${lane}`];
        continue;
      }
      if (c.el.hidden) {
        c.el.hidden = false;
        c.size = '';
      }
      const band = at.height > 90 ? 'l' : at.height > 45 ? 'm' : 's';
      if (band !== c.size) {
        c.size = band;
        c.el.dataset.size = band;
        c.w = c.el.offsetWidth;
        c.h = c.el.offsetHeight;
      }
      // under the flagship's hull, and under that boat's own name when it has one showing
      let y = at.y + at.height * 0.17;
      const own = lane === 'yours' && frame.yours ? names.get(frame.yours.boats[0].industry) : undefined;
      if (own && !own.el.hidden) y += own.h + NAME_GAP;
      const x = Math.max(range.lo, Math.min(range.hi - c.w, at.x - c.w / 2));
      cardBoxes[`convoy-${lane}`] = { x0: x, x1: x + c.w, y0: y, y1: y + c.h };
      const tf = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (tf !== c.tf) {
        c.tf = tf;
        c.el.style.transform = tf;
      }
    }
  }

  /* ---------------- "Other single industries" / "Other portfolios of 10", by the ghost sails ---------------- */

  const ghostName = document.createElement('span');
  ghostName.className = 'ghost-name';
  ghostName.hidden = true;
  ghostName.setAttribute('aria-hidden', 'true');
  ghostName.style.opacity = '0';
  namesLayer.appendChild(ghostName);
  const gc = { text: '', w: 0, h: 0, x: 0, y: 0, shown: false, at: 0, tx: NaN, vis: 0 };
  /** the cluster the caption sits by: ghosts within this many px of one another count as one group */
  const GHOST_GROUP = 70;

  /** the boxes the ghost caption keeps clear of: the cards, the names showing, and the boats and the market's ship */
  function clearOf(): { x0: number; x1: number; y0: number; y1: number }[] {
    const out = [...Object.values(cardBoxes), ...nameBoxes];
    // nothing sits right under "Your portfolio" or "The market" (it would read as part of that name)
    for (const k of ['convoy-yours', 'convoy-market']) {
      const c = cardBoxes[k];
      if (c) out.push({ x0: c.x0, x1: c.x1, y0: c.y1, y1: c.y1 + gc.h + 10 });
    }
    const ship = hooks.convoyAnchor('market');
    if (ship) out.push({ x0: ship.x - ship.height * 1.25, x1: ship.x + ship.height * 1.25, y0: ship.top, y1: ship.y + 6 });
    for (const b of lastSnap?.boats ?? []) {
      const at = hooks.boatAnchor(b.industry);
      if (at) out.push({ x0: at.x - at.height * 0.75, x1: at.x + at.height * 0.75, y0: at.top, y1: at.y + 4 });
    }
    return out;
  }

  /** One caption by the visible ghosts: under the biggest group (the nearer to where it already is on a tie), moved to
   *  the nearest clear place when a name or a box is there (below, then above, then to the sides), eased as the ghosts
   *  move, faded out when there are no ghosts in view or no clear place. */
  function placeGhostCaption(frame: StormFrame): void {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - (gc.at || now)) / 1000));
    gc.at = now;
    const text = frame.ghosts.length ? ghostCaption(state.n) : '';
    if (text !== gc.text) {
      gc.text = text;
      ghostName.textContent = text;
      if (text) {
        ghostName.hidden = false;
        gc.w = ghostName.offsetWidth;
        gc.h = ghostName.offsetHeight;
      }
    }
    const range = labelRange();
    const top = lastInsets.top;
    const bottom = stageH - lastInsets.bottom;
    let goal: { x: number; y: number } | null = null;
    // (only once the ghosts have scattered: piled on your convoy, as at the start, they barely show, and a caption there
    // reads as a label for your own boat)
    const yd = frame.yours?.d;
    const apart = yd === undefined ? frame.ghosts.length : frame.ghosts.filter((g) => Math.abs(g.d - yd) > 0.75).length;
    const pts = text && apart >= 2 ? (hooks.ghostAnchors?.() ?? []).filter((p) => p.x > range.lo && p.x < range.hi) : [];
    if (pts.length) {
      // the group with the most ghosts (a tie goes to the one the caption already sits by)
      let best = -1;
      let bx = 0;
      for (const c of pts) {
        let k = 0;
        let sx = 0;
        for (const o of pts) {
          if (Math.abs(o.x - c.x) > GHOST_GROUP) continue;
          k++;
          sx += o.x;
        }
        const score = k + (gc.shown && Math.abs(sx / k - gc.tx) < GHOST_GROUP ? 1.5 : 0);
        if (score > best) {
          best = score;
          bx = sx / k;
        }
      }
      let hi = -Infinity;
      let lo = Infinity;
      let l = Infinity;
      let r = -Infinity;
      for (const o of pts) {
        if (Math.abs(o.x - bx) > GHOST_GROUP) continue;
        hi = Math.max(hi, o.y);
        lo = Math.min(lo, o.top);
        l = Math.min(l, o.x - 14);
        r = Math.max(r, o.x + 14);
      }
      const obstacles = clearOf();
      const clear = (x: number, y: number): boolean => x >= range.lo && x + gc.w <= range.hi && y >= top && y + gc.h <= bottom && !obstacles.some((r) => x < r.x1 + 12 && x + gc.w > r.x0 - 12 && y < r.y1 + 4 && y + gc.h > r.y0 - 3);
      // the clear place nearest the group, below its hulls rather than above its masts (a grid of places is tried)
      const cost = (x: number, y: number): number => {
        const dx = Math.max(0, l - (x + gc.w), x - r);
        const below = Math.max(0, y - (hi + 7));
        const above = Math.max(0, lo - (y + gc.h));
        return dx + below * 1.4 + above * 1.4 + (y + gc.h < hi ? 25 : 0) + Math.abs(x + gc.w / 2 - bx) * 0.15;
      };
      let bestCost = Infinity;
      for (let y = Math.max(top, lo - gc.h - 20); y <= bottom - gc.h; y += 8) {
        for (let x = range.lo; x + gc.w <= range.hi; x += 12) {
          const c = cost(x, y);
          if (c < bestCost && clear(x, y)) {
            bestCost = c;
            goal = { x, y };
          }
        }
      }
      // it keeps its place while that is still clear and about as near as the best (so it does not hop between places)
      if (goal && gc.shown && clear(gc.x, gc.y) && cost(gc.x, gc.y) < bestCost + 35) goal = { x: gc.x, y: gc.y };
      gc.tx = bx;
    }
    if (goal) {
      if (!gc.shown) {
        gc.x = goal.x;
        gc.y = goal.y;
      } else {
        const k = 1 - Math.exp(-dt * 5);
        gc.x += (goal.x - gc.x) * k;
        gc.y += (goal.y - gc.y) * k;
      }
    }
    // faded out while no clear place exists, or while the eased place still crosses a name or a box
    const crossing = clearOf().some((r) => gc.x < r.x1 + 2 && gc.x + gc.w > r.x0 - 2 && gc.y < r.y1 + 2 && gc.y + gc.h > r.y0 - 2);
    const on = !!goal && !crossing;
    gc.shown = !!goal;
    const op = on ? '1' : '0';
    if (ghostName.style.opacity !== op) {
      // out quickly (when a name or a box comes near), in slowly
      ghostName.style.transition = on ? 'opacity 0.5s ease' : 'opacity 0.12s ease';
      ghostName.style.opacity = op;
    }
    const tf = `translate(${Math.round(gc.x)}px, ${Math.round(gc.y)}px)`;
    if (tf !== lastTransform['ghost-name']) {
      lastTransform['ghost-name'] = tf;
      ghostName.style.transform = tf;
    }
  }

  function place(frame: StormFrame): void {
    placeLabels();
    placeEdges(frame);
    placeConvoyNames(frame);
    updateNames();
    placeGhostCaption(frame);
    // the tag follows its boat while the fleet sails
    if (tagIndustry >= 0 && pointer) updateTag();
  }

  /* ---------------- controls ---------------- */

  function syncPlay(): void {
    setText(playLabel, state.playing ? 'Pause' : 'Play');
    icoPlay.toggleAttribute('hidden', state.playing);
    icoPause.toggleAttribute('hidden', !state.playing);
  }

  function syncSpeed(): void {
    const s = state.speed;
    setText(speedReadout, `${speedText(s)}×`);
    speedSlider.setAttribute('aria-valuetext', `${speedText(s)} times speed`);
    // leave the thumb where the hand put it unless the speed came from elsewhere
    if (Math.abs(sliderToSpeed(Number(speedSlider.value)) - s) > 0.051) speedSlider.value = String(speedToSlider(s));
    speedSlider.style.setProperty('--frac', String(Number(speedSlider.value) / 1000));
  }

  function syncBoats(): void {
    const n = state.n;
    if (Number(boatsSlider.value) !== n) boatsSlider.value = String(n);
    boatsSlider.style.setProperty('--frac', String((n - BOATS_MIN) / (BOATS_MAX - BOATS_MIN)));
    boatsSlider.setAttribute('aria-valuetext', n === 0 ? 'No industries' : industriesPhrase(n));
    setText(boatsReadout, String(n));
  }

  /* ---------------- choosing industries by hand ---------------- */

  // one checkbox per industry, A to Z, two to a row (the list keeps its order whatever the fleet: only the ticks change)
  const pickBoxes: HTMLInputElement[] = [];
  const pickRows: { li: HTMLLIElement; name: string }[] = [];
  {
    const byName = Array.from({ length: BOATS_MAX }, (_, i) => i).sort((a, b) => boatName(a).localeCompare(boatName(b)));
    const frag = document.createDocumentFragment();
    for (const i of byName) {
      const li = document.createElement('li');
      const label = document.createElement('label');
      label.className = 'pick-item';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = String(i);
      const name = document.createElement('span');
      name.textContent = boatName(i);
      label.append(box, name);
      li.append(label);
      frag.append(li);
      pickBoxes[i] = box;
      pickRows.push({ li, name: boatName(i).toLowerCase() });
    }
    pickList.append(frag);
  }
  // the search keeps the industries whose name holds what is typed (anywhere in it: "gas" finds Oil and gas)
  const filterPicks = (): void => {
    const q = pickSearch.value.trim().toLowerCase();
    let shown = 0;
    for (const r of pickRows) {
      const on = !q || r.name.includes(q);
      if (r.li.hidden === on) r.li.hidden = !on;
      if (on) shown++;
    }
    setText(pickEmpty, shown ? '' : `No industry matches “${pickSearch.value.trim()}”.`);
  };
  pickSearch.addEventListener('input', filterPicks);
  pickSearch.addEventListener('keydown', (e) => {
    // Escape clears the search first (and only then, on a phone, closes the panel)
    if (e.key === 'Escape' && pickSearch.value) {
      e.stopPropagation();
      pickSearch.value = '';
      filterPicks();
    }
  });
  // "Clear selection" empties the portfolio: every boat sails out and it is worth $0 until industries are ticked.
  // (aria-disabled rather than disabled, so the button keeps the focus once there is nothing left to clear)
  pickClear.addEventListener('click', () => {
    if (state.n > 0) actions.clearIndustries();
  });
  pickList.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    if (box.type !== 'checkbox') return;
    actions.toggleIndustry(Number(box.value));
    syncPicks(); // a refused change (the last industry) puts the tick back
  });

  /** tick the industries in the fleet (none when it is empty); the last one left cannot be unticked */
  function syncPicks(): void {
    const inFleet = new Set(state.n === 0 ? [] : fleet(state.n, state.draw));
    pickBoxes.forEach((box, i) => {
      const on = inFleet.has(i);
      if (box.checked !== on) box.checked = on;
      box.disabled = on && inFleet.size <= BOATS_MIN;
    });
    pickClear.setAttribute('aria-disabled', String(state.n === 0));
    setText(pickNote, state.n === 0 ? 'Tick industries to set sail.' : '');
  }
  syncPicks();

  function applyReduced(): void {
    document.documentElement.classList.toggle('reduce-motion', state.reducedMotion);
    reduceBox.checked = state.reducedMotion;
  }

  function highlight(): void {
    // Draw the eye to the controls, or to the toggle that reveals them when the panel is closed.
    const target = panelOpen() ? dock : panelToggle;
    target.classList.remove('hl');
    void target.offsetWidth;
    target.classList.add('hl');
    window.setTimeout(() => target.classList.remove('hl'), HIGHLIGHT_MS * 2);
  }

  /* ---------------- side panel ---------------- */

  const appEl = $('app');
  const panelToggle = $<HTMLButtonElement>('panel-toggle');
  const panelToggleLabel = $('panel-toggle-label');
  const wide = window.matchMedia('(min-width: 900px)');
  const panelOpen = () => appEl.classList.contains('panel-open');
  function setPanel(open: boolean): void {
    appEl.classList.toggle('panel-open', open);
    panelToggle.setAttribute('aria-expanded', String(open));
    panelToggleLabel.textContent = open ? 'Hide controls' : 'Show controls';
    panelToggle.title = open ? 'Hide controls' : 'Show controls';
    dock.inert = !open;
    invalidate();
  }
  // Open beside the scene on wide screens; on phones it overlays the scene, so start closed.
  setPanel(wide.matches);
  panelToggle.addEventListener('click', () => setPanel(!panelOpen()));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen() && !wide.matches) {
      setPanel(false);
      panelToggle.focus();
    }
  });

  playBtn.addEventListener('click', () => actions.togglePlay());
  speedSlider.addEventListener('input', () => {
    actions.setSpeed(sliderToSpeed(Number(speedSlider.value)));
    speedSlider.style.setProperty('--frac', String(Number(speedSlider.value) / 1000));
  });
  reduceBox.addEventListener('change', () => actions.setReducedMotion(reduceBox.checked));

  timeline.addEventListener('input', () => actions.scrubTo(Number(timeline.value)));
  timeline.addEventListener('keydown', (e) => {
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      actions.scrubTo(Math.round(state.month) + (e.key === 'PageUp' ? 12 : -12));
      timeline.value = String(Math.round(state.month));
    }
  });

  boatsSlider.addEventListener('input', () => actions.setBoats(Number(boatsSlider.value)));
  // the start year: every year the data allows (July in 1969, January after), latest first offered last
  for (let y = START_YEAR_MIN; y <= START_YEAR_MAX; y++) {
    const o = document.createElement('option');
    o.value = String(y);
    o.textContent = String(y);
    startSel.append(o);
  }
  startSel.value = String(START_YEAR_MIN);
  startSel.addEventListener('change', () => actions.setStartYear(Number(startSel.value)));
  anotherBtn.addEventListener('click', () => actions.anotherFleet());

  // Space toggles play only when focus is not in an interactive control.
  window.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.code !== 'Space') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && t.closest('input, textarea, select, button, summary, a, [contenteditable], dialog')) return;
    e.preventDefault();
    actions.togglePlay();
  });

  /* ---------------- store events (discrete) ---------------- */

  function resetKeys(): void {
    timelineKey = '';
    labelsKey = '';
    tableKey = '';
    nowNote = null;
    noteMonth = -1;
    invalidate();
  }

  store.subscribe((reason: Reason) => {
    switch (reason) {
      case 'fleet': {
        syncBoats();
        syncPicks();
        syncPlay();
        applyInsets();
        resetKeys();
        refreshSummary();
        // (the panel's tables are rebuilt by the next frame's update: the snapshot in hand is of the old fleet)
        announce(fleetSentence(state.n, state.draw, state.month, state.change), FLEET_ANNOUNCE_MS);
        break;
      }
      case 'play':
        syncPlay();
        announce('Playing.');
        break;
      case 'pause':
        syncPlay();
        refreshSummary();
        announce(`Paused. ${monthLabel(Math.floor(state.month))}.`);
        break;
      case 'play-end':
        syncPlay();
        refreshSummary();
        announce(`Reached the end. ${monthLabel(Math.floor(state.month))}.`);
        break;
      case 'speed':
        syncSpeed();
        break;
      case 'start':
        // a new start: the timeline runs from it, every figure is counted from it, and the clock waits there
        if (startSel.value !== String(monthYear(state.start - 1))) startSel.value = String(monthYear(state.start - 1));
        buildScale();
        syncPlay();
        applyInsets();
        resetKeys();
        refreshSummary();
        announce(`${monthLabel(state.start - 1)}: $10,000 goes to sea. Every figure now counts from then.`);
        break;
      case 'scrub':
        syncPlay();
        window.clearTimeout(summaryTimer);
        scheduleSummary(SCRUB_ANNOUNCE_MS);
        announce(scrubSentence(state.n, state.draw, state.month), SCRUB_ANNOUNCE_MS);
        break;
      case 'reduced':
        applyReduced();
        syncPlay();
        nowNote = null;
        refreshSummary();
        announce(state.reducedMotion ? 'Reduced motion on.' : 'Reduced motion off.');
        break;
    }
  });

  // Text metrics change once the web fonts arrive, so measure the reserved bands and labels again (once, not per frame).
  void document.fonts?.ready.then(() => {
    measureAll();
    applyInsets();
    invalidate();
  });

  // Initial paint of static state.
  syncBoats();
  syncSpeed();
  syncPlay();
  applyReduced();
  buildScale();
  fillStatic();
  refreshSummary();
  syncDockHeight();

  return {
    update,
    place,
    invalidate,
    announce: (t) => announce(t),
    highlight: () => highlight(),
    setStageSize(w, h) {
      stageW = w;
      stageH = h;
      panelW = -1;
      measureAll();
      applyInsets();
      invalidate();
    },
  };
}
