/** Harness for the harbor scene alone, driven by synthetic frames: a month slider (boats' condition), fleet size 1-49,
 *  another fleet, the weather from calm to the worst storm and squalls, play at 1x / 5x, reduced motion, and a stepped
 *  clock for frame captures (window.__h.step). Not part of the build. */
import { createStormScene } from './storm/scene/index';
import type { BoatState, StormFrame } from './storm/types';
import { FLEET_MAX } from './storm/types';
import { strikes as engineStrikes, weather as engineWeather } from './storm/engine';

const canvas = document.getElementById('cv') as HTMLCanvasElement;
const scene = createStormScene(canvas);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const monthI = $<HTMLInputElement>('month');
const nI = $<HTMLInputElement>('n');
const weatherI = $<HTMLInputElement>('weather');
const squallI = $<HTMLInputElement>('squall');
const reduced = $<HTMLInputElement>('reduced');
const speedSel = $<HTMLSelectElement>('speed');
const playBtn = $<HTMLButtonElement>('play');

const params = new URLSearchParams(location.search);
const setup = () => {
  const r = window.visualViewport;
  scene.setInsets({ top: 70, bottom: 150, side: 0 });
  scene.resize(Math.round(r?.width ?? innerWidth), Math.round(r?.height ?? innerHeight), Math.min(2, devicePixelRatio || 1));
};
setup();
addEventListener('resize', setup);

const hash = (a: number, b: number): number => {
  let h = (Math.imul(a + 7, 374761393) + Math.imul(b + 13, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** a synthetic fleet: a shuffle of the 49 industries per draw, so a fleet of n is the first n (10 -> 20 keeps 10) */
const fleetOf = (n: number, draw: number): number[] => {
  const idx = Array.from({ length: FLEET_MAX }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(hash(i, draw + 1) * (i + 1));
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx.slice(0, n);
};

/** a boat's synthetic condition at a month: a smooth multiple spanning about 1 ... 480, and a drawdown */
const boatAt = (industry: number, month: number): BoatState => {
  const g = hash(industry, 3);
  const growth = Math.log(480) * (0.15 + 0.85 * g) * (month / 686);
  const wob = Math.sin(month * 0.045 + industry * 1.7) * 0.5 + Math.sin(month * 0.013 + industry) * 0.6;
  const multiple = Math.max(0.4, Math.exp(growth + wob * (0.3 + 0.7 * (month / 686))));
  const dd = Math.max(0, Math.min(0.95, 0.5 * (0.5 + 0.5 * Math.sin(month * 0.031 + industry * 2.3)) * (0.3 + g)));
  return { industry, value: 10000 * multiple, multiple, drawdown: dd };
};

let m = +(params.get('month') ?? 0);
let n = +(params.get('n') ?? 10);
let draw = 0;
let playing = false;
let scrubbed = true;
let clock = 0;
let stepped = false;
let autoWeather = false;
/** lightning: the real strikes of the month played into (the engine's), or k boats struck on demand */
let bump = 0;
let forced: number[] | null = null;
let wk = +(params.get('weather') ?? 0);
let sq = +(params.get('squall') ?? 0);
monthI.value = String(m);
nI.value = String(n);
weatherI.value = String(wk);
squallI.value = String(sq);

const frame = (dt: number): void => {
  clock += dt * 1000;
  const speed = +speedSel.value;
  const mps = 6 * speed * 0.5; // months per second: slower than the app's year per 2 s so frames can be watched
  if (playing) { // the app plays in reduced motion too (the scene then settles rather than animates)
    m = Math.min(686, m + mps * dt);
    monthI.value = String(Math.floor(m));
    if (m >= 686) playing = false;
  } else if (!playing) m = +monthI.value;
  if (autoWeather) {
    // the real whole fleet's weather, as the app gives it
    const w = engineWeather(m);
    wk = w.drawdown;
    sq = w.squall;
    weatherI.value = String(wk);
    squallI.value = String(sq);
  } else {
    wk = +weatherI.value;
    sq = +squallI.value;
  }
  n = +nI.value;
  $('mo').textContent = String(Math.floor(m));
  $('no').textContent = String(n);
  $('wo').textContent = wk.toFixed(2);
  $('so').textContent = sq.toFixed(2);
  playBtn.textContent = playing ? 'pause' : 'play';
  const inds = fleetOf(n, draw);
  const f: StormFrame = {
    timeMs: clock,
    monthsPerSecond: playing ? mps : 0,
    speed: playing ? speed : 1,
    month: m,
    statementMonth: Math.floor(m) + bump,
    boats: inds.map((i) => boatAt(i, m)),
    // STUB until the boats-on-the-course builder rewrites this harness
    yours: null,
    market: { value: 10_000, d: 0, drawdown: wk, squall: sq, dRate: 0, boats: [] },
    ghosts: [],
    weather: { drawdown: wk, squall: sq },
    n,
    draw,
    scrubbed,
    reducedMotion: reduced.checked,
    strikes: forced ?? engineStrikes(inds, Math.floor(m)),
  };
  if (forced) {
    f.monthsPerSecond = Math.max(f.monthsPerSecond, 1);
    f.scrubbed = false;
    forced = null;
  }
  scrubbed = false;
  scene.render(f);
};

monthI.addEventListener('input', () => {
  playing = false;
  m = +monthI.value;
  scrubbed = true;
});
playBtn.addEventListener('click', () => (playing = !playing));
$('another').addEventListener('click', () => draw++);
$('auto').addEventListener('click', () => (autoWeather = !autoWeather));
$('hide').addEventListener('click', () => $('ui').classList.add('hidden'));
/** strike the k boats nearest the viewer now (the next frame steps the month forward with them in it) */
const strikeNearest = (k: number): void => {
  const inds = fleetOf(+nI.value, draw)
    .map((i) => ({ i, p: scene.boatAnchor(i) }))
    .filter((o) => o.p)
    .sort((a, b) => b.p!.y - a.p!.y)
    .slice(0, k)
    .map((o) => o.i);
  bump++;
  forced = inds;
};
/** October 1987, the worst month: 49 boats, the weather following the months, played in from a few months before */
const october1987 = (speed: number): void => {
  nI.value = '49';
  autoWeather = true;
  m = 214;
  monthI.value = '214';
  scrubbed = true;
  speedSel.value = String(speed);
  playing = true;
};
$('strike').addEventListener('click', () => strikeNearest(3));
$('oct87').addEventListener('click', () => october1987(1));

const h = {
  /** go to a month at once (a scrub) */
  jump(to: number) {
    m = to;
    monthI.value = String(to);
    playing = false;
    scrubbed = true;
  },
  set(o: { n?: number; weather?: number; squall?: number; draw?: number; month?: number; reduced?: boolean; scrub?: boolean; auto?: boolean }) {
    if (o.n !== undefined) nI.value = String(o.n);
    if (o.weather !== undefined) weatherI.value = String(o.weather);
    if (o.squall !== undefined) squallI.value = String(o.squall);
    if (o.draw !== undefined) draw = o.draw;
    if (o.month !== undefined) {
      m = o.month;
      monthI.value = String(o.month);
    }
    if (o.reduced !== undefined) reduced.checked = o.reduced;
    if (o.auto !== undefined) autoWeather = o.auto;
    if (o.scrub) scrubbed = true;
  },
  play(speed: number) {
    speedSel.value = String(speed);
    playing = true;
  },
  pause() {
    playing = false;
  },
  /** stepped clock: stop the rAF loop and advance by dtMs per call */
  step(dtMs = 1000 / 60, count = 1) {
    stepped = true;
    for (let i = 0; i < count; i++) frame(dtMs / 1000);
  },
  /** milliseconds of work for count frames (render only) */
  bench(count = 120): { avg: number; max: number } {
    stepped = true;
    let tot = 0;
    let mx = 0;
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      frame(1 / 60);
      const dt = performance.now() - t0;
      tot += dt;
      mx = Math.max(mx, dt);
    }
    return { avg: tot / count, max: mx };
  },
  clock: () => clock,
  strike: strikeNearest,
  october1987,
  boatAnchor: (i: number) => scene.boatAnchor(i),
  labelAnchor: (l: 'fleet' | 'spread' | 'whole') => scene.labelAnchor(l),
  ready: scene.ready,
  state: () => ({ m, n, draw }),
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
