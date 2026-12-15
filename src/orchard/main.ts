import '../i18n/page';
import '@fontsource/libre-caslon-display';
import '@fontsource/libre-caslon-text/400.css';
import '@fontsource/libre-caslon-text/400-italic.css';
import '@fontsource-variable/figtree';
import '../styles/orchard.css';
import '../styles/intro.css';
import '../styles/phone.css';
import { Bleed, stowLoader } from '../shared/bleed';

import { createOrchardScene } from './scene';
import { createStore } from './app/store';
import { createUI } from './app/ui';
import { pickerVisual, startLoop } from './app/loop';
import { allPickers } from './engine';
import { setupIntro } from '../shared/intro';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const store = createStore({ reducedMotion: motionQuery.matches });
const scene = createOrchardScene(canvas);

// (on a phone the canvas runs on under the browser's toolbar: the bleed is added to the scene's bottom inset)
const bleed = new Bleed((i: { top: number; bottom: number; side: number }) => scene.setInsets(i));
const ui = createUI(store, {
  labelAnchor: (id) => scene.labelAnchor(id),
  setInsets: bleed.insets,
});
const loop = startLoop(store, scene, ui);
// (a rebuild may move every anchor: the labels follow it, also when reduced motion draws only on a change)
scene.onRebuilt = () => loop.invalidate();

// Size the canvas to its container.
let fitW = -1;
let fitH = -1;
const fit = () => {
  const w = Math.max(1, Math.round(stage.clientWidth));
  const h = Math.max(1, Math.round(stage.clientHeight));
  const grew = bleed.measure();
  if (w === fitW && h === fitH && !grew) return;
  fitW = w;
  fitH = h;
  scene.resize(w, h + bleed.below, Math.min(window.devicePixelRatio || 1, 2));
  ui.setStageSize(w, h);
  loop.invalidate();
};
// The observer only schedules the work for the next frame, so resizing never happens inside delivery.
let fitQueued = false;
new ResizeObserver(() => {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    fit();
  });
}).observe(stage);
fit();

motionQuery.addEventListener('change', (e) => store.actions.setReducedMotion(e.matches));

/** Resolve once frames are flowing smoothly (the first scene frames settle while only paper shows; capped at 700 ms). */
const whenSmooth = (): Promise<void> =>
  new Promise((resolve) => {
    const start = performance.now();
    let last = start;
    let calm = 0;
    const step = (now: number) => {
      calm = now - last < 26 ? calm + 1 : 0;
      last = now;
      if (calm >= 3 || now - start > 700) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

// The scene waits at month 0, paused. The introduction (the first time this session) explains it over the blurred
// scene; closing it points the eye at the controls.
scene.ready.then(whenSmooth).then(() => {
  document.body.dataset.ready = '1';
  stowLoader();
  setupIntro({
    slug: 'low-hanging-fruit',
    dialog: document.getElementById('intro') as HTMLDialogElement,
    openButton: document.getElementById('btn-about'),
    onClose: () => ui.highlight(),
  });
});

// Test hook: a read-only snapshot plus the action functions.
declare global {
  interface Window {
    __orchard: {
      getState(): unknown;
      actions: typeof store.actions;
      pickers(): ReturnType<typeof allPickers>;
      visuals(): ReturnType<typeof pickerVisual>[];
      anchors(): Record<string, { x: number; y: number }>;
    };
  }
}
window.__orchard = {
  getState() {
    const { state } = store;
    return JSON.parse(
      JSON.stringify({
        inputs: state.inputs,
        draft: state.draft,
        errors: state.errors,
        months: state.months,
        horizon: store.horizon(),
        playing: state.playing,
        speed: state.speed,
        reducedMotion: state.reducedMotion,
        monthsPerSecond: state.monthsPerSecond,
      }),
    );
  },
  actions: store.actions,
  pickers: () => allPickers(store.state.inputs, store.state.months),
  visuals: () => [pickerVisual(store.state.inputs, 'a', store.state.months), pickerVisual(store.state.inputs, 'b', store.state.months)],
  anchors: () => ({ labelA: scene.labelAnchor('a'), labelB: scene.labelAnchor('b') }),
};
