/**
 * "Weather the Storm" scene (Canvas 2D). Implements StormSceneAPI from ../types.
 *
 * The voyage: a long strip of coast seen from offshore, a little above the water, with the course's two lanes on the
 * open water in front of it (docs/STORM_VOYAGE_SPEC.md). The camera (camera.ts) follows the convoys along it, easing,
 * zooming out as they spread. What is painted once, at the device's scale for the closest framing: the sea's wash (a
 * tile that repeats along the course, sea.ts), home port (home.ts, the approved town in its harbor frame), the coast
 * in tiles painted ahead as the view comes near them (coast.ts), the far hills, the sky's clouds, the marks' and the
 * weather's sprites, the course's buoys and stakes (course.ts) and the fishermen. Per frame, back to front: paper; the
 * sky (wash, sun, veil, clouds: they move against the land at a third of its pace, being far off); the sea's wash, the
 * sun's sheen on it and its marks; the rain shafts and the far rain; the far hills (hazed by the rain); the coast's
 * tiles; home port; the spray thrown up the walls; at home, the skipper behind his parapet, the foam at the walls, the
 * spray over them and the quay's fishermen (in the harbor frame); the chimneys' smoke; the surf on the rocks; the
 * buoys and the floats behind and between the lanes; the boats; the floats at the near edge; the grade of the light,
 * the lightning, the lamps and the lights; the near rain.
 */
import type { StormFrame, StormLabel, StormSceneAPI, StormScreenPoint, StormBoatPoint } from '../types';
import { ensurePaperTile } from '../../scene/sprites';
import { Rand, clamp } from '../../scene/prng';
import { makeCanvas, paintPaperBackdrop } from '../../scene/watercolor';
import { yieldTask } from '../../shared/yieldTask';
import { settledLayout } from '../../shared/settledLayout';
import { CAMERA, HOME, HOME_PLAN, LABEL_X, LANES, VIEW, fitPaint, frameX, frameY } from './geom';
import type { Insets } from './layout';
import { CourseCamera } from './camera';
import { PanCache } from './pan';
import { envFrom, type Env } from './env';
import { Sky } from './sky';
import { SeaMarks, SeaWash } from './sea';
import { CoastLand } from './coast';
import { LAND_Y0, LAND_Y1, rockAt } from './coastProfile';
import { HARBOR_GEOM, HARBOR_LIFE } from './harbors';
import { CourseMarks } from './course';
import { keepHome, paintHome, restoreHome, type HomePort } from './home';
import { flushArt } from './artCache';
import { shoulderX } from './terrain';
import { Fleet } from './fleet';
import { Weather } from './weather';
import { drawFlashes, setBoltSky } from './lightning';
import { strikes as monthStrikes } from '../engine';
import { HarborLife, SKIPPER_CLIP } from './fishermen';

/** the sky moves against the land at this share of its pace (it is far off) */
const SKY_PARALLAX = 0.32;
/** how far beyond the view the coast's tiles are kept painted (world units): the whole course (about 13 tiles, painted
 *  nearest first in idle time) so a scrub or a jump finds them ready; on a dense screen, where a tile is large, less */
const REACH_ALL = 6000;
const REACH_DENSE = 3200;
/** the most frames the last coast is held for while a tile is painted (about half a second) */
const HOLD_MAX = 36;

const tick = (): Promise<void> => yieldTask();

export function createStormScene(canvas: HTMLCanvasElement): StormSceneAPI {
  const ctx = canvas.getContext('2d')!;
  let insets: Insets = { top: 0, bottom: 0, side: 0 };
  let size = { w: 0, h: 0, ratio: 1 };
  const camera = new CourseCamera();
  let ready = false;
  let paper: HTMLCanvasElement | null = null;
  let home: HomePort | null = null;
  let sky: Sky | null = null;
  let marks: SeaMarks | null = null;
  const wash = new SeaWash();
  const washPan = new PanCache();
  const landPan = new PanCache();
  const coast = new CoastLand();
  const course = new CourseMarks();
  const fleet = new Fleet();
  const weather = new Weather();
  const life = new HarborLife();
  if (import.meta.env.DEV) {
    const w = window as unknown as Record<string, unknown>;
    w.__stormFleet = fleet;
    w.__stormLife = life;
    w.__stormCoast = coast;
    Object.defineProperty(window, '__stormCam', { get: () => camera.cam, configurable: true });
  }
  let rainT = 0;
  let holdCv: HTMLCanvasElement | null = null;
  let holdN = 0;
  let reach = REACH_DENSE;
  let placed = false;
  let last: StormFrame | null = null;
  let lastMs = -1;
  /** the last whole month played (-9: none yet; -1 is the moment the money goes to sea) */
  let lastSM = -9;
  let destroyed = false;
  let gen = 0;
  let resolveReady: () => void = () => {};
  const readyP = new Promise<void>((r) => (resolveReady = r));
  let readyDone = false;
  /** the wind's integral (drift never jumps) and the weather */
  let windPhase = 0;
  let env: Env = envFrom(0, 0);
  /** the quay's figures are drawn inside this (harbor frame): the road runs on behind the east shoulder */
  const quayClip = new Path2D();
  {
    quayClip.moveTo(HOME_PLAN.x0, HOME_PLAN.y0);
    for (let y = 360; y <= 760; y += 8) quayClip.lineTo(shoulderX(y) + 2, y);
    quayClip.lineTo(HOME_PLAN.x0, 760);
    quayClip.closePath();
  }
  const skipperClip = new Path2D();
  skipperClip.rect(HOME_PLAN.x0, HOME_PLAN.y0, HOME_PLAN.x1 - HOME_PLAN.x0, SKIPPER_CLIP - HOME_PLAN.y0);

  const layout = (): void => {
    if (size.w <= 0 || size.h <= 0) return;
    camera.fit(size.w, size.h, size.ratio, insets);
    // what the widest framing shows sizes the sky's and the sea's period and how far down and up they are painted
    const wide = camera.camAt(0, CAMERA.minScale);
    fitPaint({ x0: -wide.ox / wide.s, x1: (wide.cssW - wide.ox) / wide.s, y0: -wide.oy / wide.s, y1: (wide.cssH - wide.oy) / wide.s });
    const base = camera.camAt(0, 1);
    const my = ++gen;
    const alive = () => !destroyed && my === gen;
    void (async () => {
      const T0 = performance.now();
      const lap = (name: string): void => {
        if (import.meta.env.DEV) console.debug(`storm build ${name}: ${Math.round(performance.now() - T0)} ms`);
      };
      await settledLayout();
      if (!alive()) return;
      const tile = await ensurePaperTile();
      if (!alive()) return;
      await tick();
      const dpr = base.dpr;
      const Wd = Math.round(base.cssW * dpr);
      const Hd = Math.round(base.cssH * dpr);
      // device px per world unit at the closest framing: everything cached is painted at it
      const R = camera.s0 * CAMERA.maxScale * dpr;
      const q = Math.min(3, R * 1.25);
      const pp = makeCanvas(Wd, Hd);
      paintPaperBackdrop(pp.getContext('2d')!, Wd, Hd, tile, dpr);
      // home port as kept from an earlier visit (artCache.ts), read while the sea is painted
      const keptHome = restoreHome(R);
      await tick();
      await wash.prepare(Math.min(1.4, R) * 0.7, new Rand(1217), tick, alive);
      if (!alive()) return;
      lap('sea');
      let hp = await keptHome;
      if (!hp) {
        hp = await paintHome(R, tick, alive);
        if (hp) keepHome(R, hp);
      }
      if (!alive() || !hp) return;
      lap('home');
      coast.setRes(R);
      reach = R > 1.3 ? REACH_DENSE : REACH_ALL;
      coast.toMask(hp.cv, hp.x, hp.y, hp.w, hp.h);
      // the coast either side of home now (the loading screen covers it); the rest is painted ahead in idle time
      const hv = camera.camAt(camera.cx, camera.z);
      const hx0 = -hv.ox / hv.s;
      const hx1 = (hv.cssW - hv.ox) / hv.s;
      await coast.prepare(hx0, hx1, tick, alive);
      if (!alive()) return;
      lap('coast');
      life.setDoors(hp.front);
      course.prepare(R);
      const sk = new Sky();
      await sk.prepare(q, tick, alive);
      if (!alive()) return;
      lap('sky alone');
      await fleet.prepare(q, tick, alive, last?.yours?.boats.map((b) => b.industry) ?? []);
      lap('sky');
      if (!alive()) return;
      fleet.attach();
      await weather.prepare(q, tick);
      if (!alive()) return;
      lap('weather');
      const mk = new SeaMarks();
      mk.setCoast(coast);
      await mk.prepare(q, tick, alive);
      if (!alive()) return;
      lap('marks');
      // the fishermen: painted once per size, at the harbor frame's scale (their hoods after the page shows)
      const fq = R * HOME.k;
      await life.prepare(fq, tick, alive);
      if (!alive()) return;
      lap('figures');
      canvas.width = Wd;
      canvas.height = Hd;
      canvas.style.width = `${base.cssW}px`;
      canvas.style.height = `${base.cssH}px`;
      paper = pp;
      home = hp;
      sky = sk;
      marks = mk;
      ready = true;
      if (!readyDone) {
        readyDone = true;
        resolveReady();
      }
      if (last) api.render(last);
      api.onRebuilt?.();
      const idle = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      const fill = (): void => {
        void (async () => {
          await life.fillLater(fq, tick, alive);
          // the paintings made fresh this time, kept for the next visit
          await flushArt(alive);
        })();
      };
      setTimeout(() => (idle ? idle(fill, { timeout: 2000 }) : fill()), 1500);
    })().catch((e) => console.error('storm scene build failed', e));
  };

  /** a boat of the fleet (world: x, y at its waterline, top at its masthead) on the screen, CSS px */
  const screenOf = (p: ReturnType<Fleet['position']>): StormBoatPoint | null => {
    if (!ready || !p) return null;
    const c = camera.cam;
    const y = c.oy + p.y * c.s;
    const top = c.oy + p.top * c.s;
    return { x: c.ox + p.x * c.s, y, top, height: y - top, still: p.still, hidden: p.hidden };
  };

  const api: StormSceneAPI = {
    get ready() {
      return readyP;
    },
    resize(w, h, ratio) {
      size = { w, h, ratio };
      layout();
    },
    setInsets(i) {
      insets = { top: Math.max(0, i.top), bottom: Math.max(0, i.bottom), side: Math.max(0, i.side ?? 0) };
      layout();
    },
    render(frame) {
      last = frame;
      if (destroyed || !ready || !paper || !sky || !marks || !home) return;
      const dt = lastMs < 0 ? 0 : Math.min(0.1, Math.max(0, (frame.timeMs - lastMs) / 1000));
      lastMs = frame.timeMs;
      const reduced = frame.reducedMotion;
      const tSec = reduced ? 0 : frame.timeMs / 1000;
      env = envFrom(frame.weather.drawdown, frame.weather.squall);
      // the wind's integral: the weather only ever changes the rate of drift
      if (!reduced) {
        windPhase += dt * (6 + 70 * env.wind);
        rainT += dt;
      }
      camera.update(frame, dt);
      // (the zoom the convoys' distance apart asks for, not the camera's own: the camera frames the formation, so spacing
      // it by the live zoom chased the camera out to its floor on a laptop)
      fleet.pxPerWorld = camera.s0 * camera.zSep;
      // (development: where a frame's time goes, read by the harness)
      let pt = performance.now();
      const prof = (name: string): void => {
        if (!import.meta.env.DEV) return;
        const now = performance.now();
        const P = ((window as unknown as { __stormProf?: Record<string, number> }).__stormProf ??= {});
        P[name] = (P[name] ?? 0) + now - pt;
        pt = now;
      };
      const c = camera.cam;
      const S = c.dpr * c.s;
      const m = 40;
      const view = { x0: -c.ox / c.s - m, x1: (c.cssW - c.ox) / c.s + m, y0: -c.oy / c.s - m, y1: (c.cssH - c.oy) / c.s + m };
      const world = (): void => ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      // the sky's own space: the same scale, its centre a third of the way along
      const skyOx = c.cssW / 2 - camera.cx * SKY_PARALLAX * c.s;
      const skyView = { x0: -skyOx / c.s - m, x1: (c.cssW - skyOx) / c.s + m, y0: view.y0, y1: view.y1 };
      const skySpace = (): void => ctx.setTransform(S, 0, 0, S, c.dpr * skyOx, c.dpr * c.oy);
      setBoltSky(-c.oy / c.s, c.s);
      // the harbor frame: home port's own units
      const k = HOME.k;
      const homeSpace = (): void => ctx.setTransform(S * k, 0, 0, S * k, c.dpr * (c.ox + (HOME.x - HOME.hx * k) * c.s), c.dpr * (c.oy + (HOME.y - HOME.hy * k) * c.s));
      const hView = { x0: frameX(view.x0), x1: frameX(view.x1), y0: frameY(view.y0), y1: frameY(view.y1) };
      const homeInView = view.x1 > home.x && view.x0 < home.x + home.w;
      // the coast is painted for where the camera is going as well as where it is (so the tiles are ready before a move)
      const tc = camera.camAt(camera.tgt.cx, camera.tgt.z);
      const goal = { x0: -tc.ox / tc.s - m, x1: (tc.cssW - tc.ox) / tc.s + m };
      coast.schedule({ x0: Math.min(view.x0, goal.x0), x1: Math.max(view.x1, goal.x1) }, reach);
      // tiles under the view that are still unpainted (after a scrub or a jump) get a few ms a frame; until they are done
      // the last frame's coast is held (never one half painted)
      const missing = coast.pump(view, frame.scrubbed ? 10 : 5);
      const holding = missing > 0 && placed && holdN < HOLD_MAX;
      if (holding) {
        if (holdN === 0) {
          if (!holdCv || holdCv.width !== canvas.width || holdCv.height !== canvas.height) holdCv = makeCanvas(canvas.width, canvas.height);
          const hc = holdCv.getContext('2d')!;
          hc.setTransform(1, 0, 0, 1, 0, 0);
          hc.drawImage(canvas, 0, 0);
        }
        holdN++;
      } else holdN = 0;
      const showHome = homeInView && !holding;
      prof('sched');

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(paper, 0, 0);
      skySpace();
      sky.draw(ctx, env, windPhase, skyView);
      prof('sky');
      world();
      prof('paper+skyspace');
      washPan.run(ctx, wash.rows.y0, wash.rows.y1, '', (g, x0, x1) => wash.draw(g, { x0, x1 }));
      prof('wash');
      skySpace();
      wash.drawSheen(ctx, (1 - env.overcast * 0.7) * (1 - env.storm));
      world();
      marks.draw(ctx, env, windPhase, tSec, view);
      prof('marks');
      prof('sheen');
      skySpace();
      sky.drawShafts(ctx, env, windPhase, skyView);
      // the rain from the far clouds, landing on the far sea (behind the land)
      sky.drawRain(ctx, env, windPhase, rainT, skyView, true);
      prof('farrain');
      world();
      // the far hills, fading into the rain as the weather closes in
      // (the ranges behind the coast: the far moors are lost first; the nearer ridges keep some of their form)
      const haze = clamp(env.storm * 0.62 + env.overcast * 0.14, 0, 0.66);
      // a convoy's squall cloud hangs in the sky over its stretch of the coast, behind the land
      fleet.drawSquallSky(ctx, tSec, view);
      coast.drawFar(ctx, view, haze, sky.hazeColor(env));
      prof('far');
      if (holding && holdCv) {
        // the land band of the frame before, as it was
        const y0 = Math.max(0, Math.round((c.oy + LAND_Y0 * c.s) * c.dpr));
        const y1 = Math.min(canvas.height, Math.round((c.oy + LAND_Y1 * c.s) * c.dpr));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (y1 > y0) ctx.drawImage(holdCv, 0, y0, canvas.width, y1 - y0, 0, y0, canvas.width, y1 - y0);
        world();
      } else {
        // the coast's tiles and home port: one band slid along (pan.ts); painted straight when a tile is not ready
        const hm = home;
        landPan.run(
          ctx,
          Math.min(LAND_Y0, hm.y),
          Math.max(LAND_Y1, hm.y + hm.h),
          '',
          (g, x0, x1) => {
            coast.draw(g, { x0, x1, y0: LAND_Y0, y1: LAND_Y1 });
            if (x1 > hm.x && x0 < hm.x + hm.w) {
              g.imageSmoothingEnabled = true;
              g.imageSmoothingQuality = 'medium';
              g.drawImage(hm.cv, hm.x, hm.y, hm.w, hm.h);
            }
          },
          (x0, x1) => coast.allDone(x0, x1),
        );
      }
      prof('coast');
      prof('home');
      // the waves crashing on the cliffs and walls throw their spray up over them
      marks.drawCrashes(ctx);
      // the harbor's life (the fishermen's clock is the wall clock; paused, only their idle life goes on)
      life.update(dt, env, { paused: frame.monthsPerSecond <= 0 && !frame.scrubbed, settle: frame.scrubbed || reduced, reduced, viewX1: 1700 });
      if (showHome) {
        homeSpace();
        // the skipper on the sea wall, his legs behind its parapet
        ctx.save();
        ctx.clip(skipperClip);
        life.drawMole(ctx);
        ctx.restore();
        weather.drawFoam(ctx, env, tSec, hView);
        weather.drawSpray(ctx, env, tSec, hView);
        ctx.save();
        ctx.clip(quayClip);
        life.drawQuay(ctx, env, tSec);
        ctx.restore();
      }
      prof('life');
      world();
      weather.drawSmoke(ctx, home.chimneys, env, tSec, view, reduced);
      weather.drawSmoke(ctx, HARBOR_LIFE.chimneys, env, tSec, view, reduced);
      weather.drawSurf(ctx, coast.surf, (x) => clamp((rockAt(x) - 0.45) / 0.5, 0, 1), env, tSec, view);
      prof('smokesurf');
      // the buoys at the market lane's far edge, the market's lane, the floats between the lanes, your lane, then the
      // near floats
      const laneGap = (LANES.market.y1 + LANES.yours.y0) / 2 + 6;
      const settled = frame.scrubbed || reduced || !placed;
      fleet.update(dt, frame, view, settled, env, tSec);
      camera.reach = fleet.reach();
      fleet.drawStormCells(ctx, tSec);
      course.draw(ctx, env, tSec, view, -Infinity, laneGap);
      fleet.drawMarket(ctx, env, tSec, view);
      course.drawCorks(ctx, env, tSec, view);
      // lightning: only when playing carries the timeline forward INTO a month with strikes (a scrub or reduced motion
      // places the month without them); a volley is staggered so it flickers across the fleet rather than whiting out
      const sm = frame.statementMonth;
      if (reduced || frame.scrubbed) fleet.clearStrikes();
      else if (placed && lastSM > -9 && sm > lastSM && frame.monthsPerSecond > 0) {
        // a slow frame at a high speed can carry the timeline over a month or two (5x is 30 months a second): the
        // months played through count too, so a crash is never skipped. A longer leap is not a play step.
        const list = frame.strikes.slice();
        if (sm - lastSM <= 4) {
          const inds = frame.boats.map((b) => b.industry);
          for (let mm = lastSM + 1; mm < sm; mm++) for (const i of monthStrikes(inds, mm)) if (!list.includes(i)) list.push(i);
        }
        const r = new Rand(sm * 7919 + 13);
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(r.next() * (i + 1));
          [list[i], list[j]] = [list[j]!, list[i]!];
        }
        const spread = Math.min(1.5, 0.08 * (list.length - 1));
        const pace = list.length > 1 ? Math.max(0.6, Math.min(1, (8 * spread) / (list.length * 0.42))) : 1;
        const tNow = frame.timeMs / 1000;
        list.forEach((ind, kk) => {
          // (0.35 s on: the strike's storm cell gathers over the boat before the bolt leaves it)
          const t0 = tNow + 0.35 + (list.length > 1 ? (spread * kk) / (list.length - 1) : 0) + r.range(0, 0.03);
          fleet.strike(ind, { t0, seed: (sm * 131 + ind * 7) | 0, side: r.chance(0.5) ? 1 : -1, topDx: r.range(-1, 1), pace: Math.min(1, pace) });
        });
      }
      lastSM = sm;
      placed = true;
      fleet.drawYours(ctx, env, tSec, view);
      prof('fleet');
      world();
      course.draw(ctx, env, tSec, view, laneGap, Infinity);
      weather.drawGrade(ctx, env, canvas.width, canvas.height);
      world();
      drawFlashes(ctx, fleet.flashes, view);
      if (showHome) weather.drawLamps(ctx, home.lamps, env);
      weather.drawLamp(ctx, home.lamp, env, tSec);
      for (const h of HARBOR_GEOM) if (h.lamp.lampX > view.x0 - 400 && h.lamp.lampX < view.x1 + 400) weather.drawLamp(ctx, h.lamp, env, tSec);
      // the rain from the near clouds, falling in front of everything: in the land's space, so it moves with what it
      // falls in front of (in the sky's, a third as fast, it slid back against the hills whenever the camera moved, and
      // read as rain blowing the wrong way: 2026-11-28, the owner)
      world();
      sky.drawRain(ctx, env, windPhase, rainT, view, false);
      prof('end');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
    labelAnchor(label: StormLabel): StormScreenPoint {
      // the labels keep their places in the bottom band whatever the camera does (as the harbor's design placed them)
      const s0 = camera.s0;
      return { x: size.w / 2 + (LABEL_X[label] - (VIEW.x0 + VIEW.x1) / 2) * s0, y: size.h - insets.bottom + 6 };
    },
    convoyAnchor(lane): StormBoatPoint | null {
      return screenOf(fleet.flagship(lane));
    },
    boatAnchor(industry: number): StormBoatPoint | null {
      if (!ready) return null;
      return screenOf(fleet.position(industry));
    },
    destroy() {
      destroyed = true;
    },
  };
  return api;
}
