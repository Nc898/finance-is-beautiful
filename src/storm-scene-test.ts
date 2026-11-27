/** Harness for the boats on the course alone (scene/fleet.ts), on a plain sea band, with the real engine: your convoy of
 *  n industries (0 = cleared), the market's 49, the ghost sails, squalls, strikes, towing, joining and leaving; play at
 *  1x / 5x (the app's pace: 1x is a year every 6 s), scrub, reduced motion, and a stepped clock for frame captures
 *  (window.__h.step). Its camera frames both convoys as the page's does (eased, zooming out as they spread).
 *  Not part of the build. */
import type { StormFrame } from './storm/types';
import { convoy, fleet as engineFleet, ghosts as engineGhosts, marketConvoy, monthCount, strikes as engineStrikes, weather as engineWeather } from './storm/engine';
import { Fleet, type View } from './storm/scene/fleet';
import { envFrom } from './storm/scene/env';
import { drawFlashes } from './storm/scene/lightning';
import { CAMERA, HORIZON, LANES, SHORELINE_Y, VIEW, courseX } from './storm/scene/geom';
import { Rand, clamp } from './scene/prng';

const canvas = document.getElementById('cv') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const monthI = $<HTMLInputElement>('month');
const nI = $<HTMLInputElement>('n');
const zoomI = $<HTMLInputElement>('zoom');
const reduced = $<HTMLInputElement>('reduced');
const speedSel = $<HTMLSelectElement>('speed');
const playBtn = $<HTMLButtonElement>('play');
const params = new URLSearchParams(location.search);
const M = monthCount();
monthI.max = String(M - 1);

const fleet = new Fleet();
(window as unknown as { __fleet: Fleet }).__fleet = fleet;
let W = 0;
let H = 0;
let dpr = 1;
/** css px per world unit at zoom 1 (the page fits VIEW's height between a 70 px header and a 150 px label band) */
let s0 = 1;
const setup = (): void => {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth;
  H = innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  s0 = (H - 70 - 150) / (VIEW.y1 - VIEW.y0);
};
setup();
addEventListener('resize', setup);

let m = +(params.get('month') ?? 0);
let n = +(params.get('n') ?? 10);
let draw = 0;
let playing = false;
let scrubbed = true;
let clock = 0;
let stepped = false;
let ready = false;
let lastSM = -9;
/** the camera: centre (world x) and zoom, eased toward the framing of both convoys; a fixed zoom from the slider */
let camX = 0;
let camZ = 1;
monthI.value = String(m);
nI.value = String(n);

const readyP = (async () => {
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  await document.fonts.ready;
  await fleet.prepare(s0 * dpr * 1.25, tick, () => true, engineFleet(Math.max(1, n), draw));
  fleet.attach();
  ready = true;
})();

/** the app's frame for this moment, from the real engine */
const frameAt = (): StormFrame => {
  const speed = +speedSel.value;
  const mps = 2 * speed;
  const inds = n > 0 ? engineFleet(n, draw) : [];
  const yours = inds.length ? convoy(inds, m) : null;
  const sm = Math.floor(m);
  return {
    timeMs: clock,
    monthsPerSecond: playing ? mps : 0,
    speed: playing ? speed : 1,
    month: m,
    statementMonth: sm,
    boats: yours ? yours.boats : [],
    yours,
    market: marketConvoy(m),
    ghosts: engineGhosts(n, draw, m),
    weather: engineWeather(m),
    strikes: engineStrikes(inds, sm),
    n,
    draw,
    scrubbed,
    reducedMotion: reduced.checked,
  };
};

const view = (): View => {
  const s = s0 * camZ;
  const m2 = 40;
  return { x0: camX - W / 2 / s - m2, x1: camX + W / 2 / s + m2, y0: VIEW.y0 - 200, y1: VIEW.y1 + 200 };
};
const toWorld = (): void => {
  const s = s0 * camZ;
  // the lanes keep their place on the screen as it zooms (as the page's camera)
  const ay = (LANES.market.y0 + LANES.yours.y1) / 2;
  const oy = 70 + (ay - VIEW.y0) * s0 - ay * s;
  ctx.setTransform(s * dpr, 0, 0, s * dpr, (W / 2 - camX * s) * dpr, oy * dpr);
};

/** the plain sea band: a pale sky, a grey shore line, the sea darkening toward the viewer */
const paintBack = (v: View, env: ReturnType<typeof envFrom>): void => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#FBF6EA';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  toWorld();
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, env.storm > 0.3 ? '#9AA3A6' : '#D9DCD6');
  sky.addColorStop(1, '#E8E6DC');
  ctx.fillStyle = sky;
  ctx.fillRect(v.x0, -400, v.x1 - v.x0, HORIZON + 400);
  const sea = ctx.createLinearGradient(0, HORIZON, 0, 1000);
  sea.addColorStop(0, '#C9D0CC');
  sea.addColorStop(0.35, '#8FA6AC');
  sea.addColorStop(1, '#456571');
  ctx.fillStyle = sea;
  ctx.fillRect(v.x0, HORIZON, v.x1 - v.x0, 1000);
  ctx.fillStyle = 'rgba(90,96,84,0.5)';
  ctx.fillRect(v.x0, SHORELINE_Y - 60, v.x1 - v.x0, 60);
  // the buoys' doublings, as ticks along the course (for reading positions in captures)
  ctx.strokeStyle = 'rgba(40,30,20,0.35)';
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui';
  ctx.fillStyle = 'rgba(40,30,20,0.6)';
  for (let d = Math.ceil((v.x0 - courseX(0)) / courseX(1)) - 1; courseX(d) < v.x1; d++) {
    ctx.beginPath();
    ctx.moveTo(courseX(d), LANES.market.y0 - 18);
    ctx.lineTo(courseX(d), LANES.yours.y1 + 18);
    ctx.stroke();
    ctx.fillText(String(d), courseX(d) + 3, LANES.yours.y1 + 30);
  }
};

/** (time spent in the fleet's update and draw, for the harness's bench) */
let fleetMs = 0;
let zoomFixed = +(params.get('zoom') ?? 0);
zoomI.value = String(zoomFixed);

const render = (dt: number): void => {
  clock += dt * 1000;
  const speed = +speedSel.value;
  if (playing) {
    m = Math.min(M - 1, m + 2 * speed * dt);
    monthI.value = String(Math.floor(m));
    if (m >= M - 1) playing = false;
  }
  n = +nI.value;
  zoomFixed = +zoomI.value;
  $('mo').textContent = String(Math.floor(m));
  $('no').textContent = String(n);
  $('zo').textContent = zoomFixed ? zoomFixed.toFixed(2) : 'auto';
  playBtn.textContent = playing ? 'pause' : 'play';
  if (!ready) return;
  const f = frameAt();
  const red = f.reducedMotion;
  const tSec = red ? 0 : clock / 1000;
  const settled = f.scrubbed || red;
  // the camera frames both convoys (and the middle of the ghosts), eased; a scrub takes the framing at once
  const ds = [f.market.d, ...(f.yours ? [f.yours.d] : [])];
  const g = f.ghosts.map((q) => q.d).sort((a, b) => a - b);
  if (g.length > 4) ds.push(g[Math.floor(g.length * 0.1)]!, g[Math.floor(g.length * 0.9)]!);
  const d0 = Math.min(...ds) - CAMERA.marginD;
  const d1 = Math.max(...ds) + CAMERA.marginD;
  const want = (W / s0) / ((d1 - d0) * courseX(1) + 200);
  const zT = zoomFixed > 0 ? zoomFixed : clamp(want, CAMERA.minScale, CAMERA.maxScale);
  const xT = courseX((d0 + d1) / 2);
  const k = settled ? 1 : 1 - Math.exp(-dt / (CAMERA.easeSeconds * 0.5));
  camX += (xT - camX) * k;
  camZ += (zT - camZ) * k;
  const env = envFrom(f.weather.drawdown, f.weather.squall);
  const v = view();
  paintBack(v, env);
  toWorld();
  const t0 = performance.now();
  fleet.update(dt, f, v, settled, env, tSec);
  // lightning: only when playing carries the timeline INTO a month with strikes (index.ts's rule)
  const smo = f.statementMonth;
  if (settled) fleet.clearStrikes();
  else if (lastSM > -9 && smo > lastSM && f.monthsPerSecond > 0) {
    const r = new Rand(smo * 7919 + 13);
    const list = f.strikes.slice();
    const spread = Math.min(1.5, 0.08 * (list.length - 1));
    list.forEach((ind, kk) => {
      const at = clock / 1000 + (list.length > 1 ? (spread * kk) / (list.length - 1) : 0);
      fleet.strike(ind, { t0: at, seed: (smo * 131 + ind * 7) | 0, side: r.chance(0.5) ? 1 : -1, topDx: r.range(-1, 1), pace: 1 });
    });
  }
  lastSM = smo;
  fleet.draw(ctx, env, tSec, v);
  fleetMs = performance.now() - t0;
  drawFlashes(ctx, fleet.flashes, v);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  scrubbed = false;
  const dy = fleet.debug('yours');
  const dm = fleet.debug('market');
  $('info').textContent = `m ${m.toFixed(2)}  yours d ${f.yours ? f.yours.d.toFixed(2) : '-'} rate ${f.yours ? f.yours.dRate.toFixed(3) : '-'} sq ${dy.squall.toFixed(2)} lines ${dy.shown}/${dy.lines}  market d ${f.market.d.toFixed(2)} sq ${dm.squall.toFixed(2)} lines ${dm.shown}/${dm.lines}  fleet ${fleetMs.toFixed(2)} ms`;
};

monthI.addEventListener('input', () => {
  playing = false;
  m = +monthI.value;
  scrubbed = true;
});
playBtn.addEventListener('click', () => (playing = !playing));
$('another').addEventListener('click', () => draw++);
$('hide').addEventListener('click', () => $('ui').classList.add('hidden'));

const h = {
  /** go to a month at once (a scrub) */
  jump(to: number) {
    m = to;
    monthI.value = String(Math.floor(to));
    playing = false;
    scrubbed = true;
  },
  set(o: { n?: number; draw?: number; month?: number; reduced?: boolean; scrub?: boolean; zoom?: number }) {
    if (o.n !== undefined) nI.value = String(o.n);
    if (o.draw !== undefined) draw = o.draw;
    if (o.month !== undefined) {
      m = o.month;
      monthI.value = String(Math.floor(o.month));
    }
    if (o.reduced !== undefined) reduced.checked = o.reduced;
    if (o.zoom !== undefined) zoomI.value = String(o.zoom);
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
    for (let i = 0; i < count; i++) render(dtMs / 1000);
  },
  /** milliseconds for count frames: the whole frame, and the fleet's update and draw alone */
  bench(count = 120): Record<string, number> {
    stepped = true;
    let tot = 0;
    let mx = 0;
    let fl = 0;
    let flm = 0;
    const parts = { update: 0, market: 0, yours: 0, ghosts: 0 };
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      render(1 / 60);

      const dt = performance.now() - t0;
      tot += dt;
      mx = Math.max(mx, dt);
      fl += fleetMs;
      flm = Math.max(flm, fleetMs);
      for (const k of Object.keys(parts) as (keyof typeof parts)[]) parts[k] += fleet.ms[k] / count;
    }
    return { avg: tot / count, max: mx, fleet: fl / count, fleetMax: flm, ...parts };
  },
  /** where the world maps on the screen (css px), for crops */
  toScreen(x: number, y: number) {
    const s = s0 * camZ;
    const ay = (LANES.market.y0 + LANES.yours.y1) / 2;
    const oy = 70 + (ay - VIEW.y0) * s0 - ay * s;
    return { x: W / 2 + (x - camX) * s, y: oy + y * s };
  },
  position: (i: number) => fleet.position(i),
  flagship: (l: 'yours' | 'market') => fleet.flagship(l),
  minGap: (l: 'yours' | 'market') => fleet.minGap(l),
  debug: (l: 'yours' | 'market') => fleet.debug(l),
  painted: () => fleet.painted(),
  ready: readyP,
  state: () => ({ m, n, draw, camX, camZ }),
};
(window as unknown as { __h: typeof h }).__h = h;

let lastMs = -1;
const loop = (ms: number) => {
  if (!stepped) {
    render(lastMs < 0 ? 0 : Math.min(0.1, (ms - lastMs) / 1000));
    lastMs = ms;
    requestAnimationFrame(loop);
  }
};
requestAnimationFrame(loop);
