/** Harness for the coast, the course and the camera, driven by stub convoys: your d and the market's, a spread of
 *  ghosts about them, play (the convoys sail a set voyage), scrub, the weather, reduced motion, and a stepped clock for
 *  frame captures and timing (window.__h). Not part of the build. */
import { createStormScene } from './storm/scene/index';
import type { Convoy, Ghost, StormFrame } from './storm/types';
import { courseValue } from './storm/types';

const canvas = document.getElementById('cv') as HTMLCanvasElement;
const scene = createStormScene(canvas);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ydI = $<HTMLInputElement>('yd');
const mdI = $<HTMLInputElement>('md');
const gsI = $<HTMLInputElement>('gs');
const weatherI = $<HTMLInputElement>('weather');
const reduced = $<HTMLInputElement>('reduced');
const playBtn = $<HTMLButtonElement>('play');

const params = new URLSearchParams(location.search);
let insets = { top: 70, bottom: 150, side: 0 };
const setup = () => {
  const r = window.visualViewport;
  scene.setInsets(insets);
  scene.resize(Math.round(r?.width ?? innerWidth), Math.round(r?.height ?? innerHeight), Math.min(2, devicePixelRatio || 1));
};
setup();
addEventListener('resize', setup);

let yd = +(params.get('yd') ?? 0);
let md = +(params.get('md') ?? 0);
let gs = +(params.get('gs') ?? 0);
let wk = +(params.get('weather') ?? 0);
let playing = false;
let scrubbed = true;
let clock = 0;
let stepped = false;
/** a set voyage for play: the time along it (s) drives both convoys */
let vt = 0;
ydI.value = String(yd);
mdI.value = String(md);
gsI.value = String(gs);
weatherI.value = String(wk);

const convoy = (d: number, dd: number): Convoy => ({ value: courseValue(d), d, drawdown: dd, squall: 0, dRate: 0, fallsAhead: [], boats: [] });
const ghosts = (): Ghost[] => {
  if (gs <= 0) return [];
  const out: Ghost[] = [];
  for (let i = 0; i < 40; i++) {
    const u = (i + 0.5) / 40;
    // spread about the midpoint of the two convoys, a little skewed back (most lone boats finish behind)
    const z = Math.tan((u - 0.5) * 2.6) * 0.42;
    out.push({ id: i, d: (yd + md) / 2 + z * gs - 0.15 * gs, drawdown: 0 });
  }
  return out;
};

const frame = (dt: number): void => {
  clock += dt * 1000;
  if (playing) {
    vt += dt;
    // the market climbs steadily with a slump; yours races ahead, is driven back, and recovers
    md = Math.min(8.5, 0.18 * vt - 1.1 * Math.max(0, Math.sin(vt * 0.35)) * (vt > 6 ? 1 : 0));
    yd = Math.min(9, 0.26 * vt + 1.6 * Math.sin(vt * 0.5) * Math.min(1, vt / 6));
    ydI.value = String(yd);
    mdI.value = String(md);
  } else {
    yd = +ydI.value;
    md = +mdI.value;
  }
  gs = +gsI.value;
  wk = +weatherI.value;
  $('yo').textContent = yd.toFixed(2);
  $('mo').textContent = md.toFixed(2);
  $('go').textContent = gs.toFixed(2);
  $('wo').textContent = wk.toFixed(2);
  playBtn.textContent = playing ? 'pause' : 'play';
  const f: StormFrame = {
    timeMs: clock,
    monthsPerSecond: playing ? 6 : 0,
    speed: 1,
    month: 0,
    statementMonth: 0,
    boats: [],
    yours: convoy(yd, 0),
    market: convoy(md, wk),
    ghosts: ghosts(),
    weather: { drawdown: wk, squall: 0 },
    n: 10,
    draw: 0,
    scrubbed,
    reducedMotion: reduced.checked,
    strikes: [],
  };
  scrubbed = false;
  scene.render(f);
};

for (const el of [ydI, mdI, gsI]) {
  el.addEventListener('input', () => {
    playing = false;
    scrubbed = true;
  });
}
playBtn.addEventListener('click', () => (playing = !playing));
$('hide').addEventListener('click', () => $('ui').classList.add('hidden'));

const h = {
  /** set the convoys (a scrub unless ease is true: then the camera eases to it) */
  set(o: { yd?: number; md?: number; gs?: number; weather?: number; reduced?: boolean; ease?: boolean }) {
    if (o.yd !== undefined) ydI.value = String(o.yd);
    if (o.md !== undefined) mdI.value = String(o.md);
    if (o.gs !== undefined) gsI.value = String(o.gs);
    if (o.weather !== undefined) weatherI.value = String(o.weather);
    if (o.reduced !== undefined) reduced.checked = o.reduced;
    playing = false;
    if (!o.ease) scrubbed = true;
  },
  insets(i: { top: number; bottom: number; side: number }) {
    insets = i;
    setup();
  },
  play() {
    vt = 0;
    playing = true;
  },
  pause() {
    playing = false;
  },
  step(dtMs = 1000 / 60, count = 1) {
    stepped = true;
    for (let i = 0; i < count; i++) frame(dtMs / 1000);
  },
  /** milliseconds of scene work for count frames */
  bench(count = 120): { avg: number; max: number; p95: number } {
    stepped = true;
    const ts: number[] = [];
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      frame(1 / 30);
      ts.push(performance.now() - t0);
    }
    ts.sort((a, b) => a - b);
    return { avg: ts.reduce((s, v) => s + v, 0) / count, max: ts[count - 1]!, p95: ts[Math.floor(count * 0.95)]! };
  },
  viewD: () => scene.viewD(),
  cam: () => (window as unknown as { __stormCam: unknown }).__stormCam,
  painted: () => (window as unknown as { __stormCoast: { painted: number } }).__stormCoast.painted,
  ready: scene.ready,
  labelAnchor: (l: 'fleet' | 'spread' | 'whole') => scene.labelAnchor(l),
};
(window as unknown as { __h: typeof h }).__h = h;

let lastMs = -1;
const loop = (ms: number) => {
  if (!stepped) {
    frame(lastMs < 0 ? 0 : Math.min(0.1, (ms - lastMs) / 1000));
    lastMs = ms;
    requestAnimationFrame(loop);
  }
};
requestAnimationFrame(loop);
