/**
 * "Weather the Storm" scene (Canvas 2D). Implements StormSceneAPI from ../types.
 *
 * A harbor on a windswept coast, the collection's first sea. Painted once per size, with yields between the steps
 * (screen-space layers drawn under the camera's transform): the paper; the sea's wash and the far island (back); the
 * far headland, the hill and its fields, the town, the headland spur and its cliff, the mole and the lighthouse (land);
 * the lamps behind the town's windows (cropped to the town); the quay in the foreground (quay); the clouds,
 * the sea's brush marks, the boats' sprites, the weather's sprites and the fishermen's (fishermen.ts; their in-between
 * views and hoods after the page shows). Per frame, back to front: paper, sky (the wash, the sun's glow, the clouds),
 * the sea's wash and its marks, the rain shafts over the far water, the land, the skipper on the harbor wall, the
 * foam lapping at the mole, the boats (back to front, riding the swell), the quay, the quay's fishermen and what they
 * handle (in depth order), the spray, the grade of the light and the lamps, the rain. The boats' places and sailing are fleet.ts; the weather's pieces are weather.ts.
 */
import type { StormFrame, StormLabel, StormSceneAPI, StormScreenPoint, StormBoatPoint } from '../types';
import { ensurePaperTile } from '../../scene/sprites';
import { Rand, clamp } from '../../scene/prng';
import { makeCanvas, paintPaperBackdrop, tracePoly } from '../../scene/watercolor';
import { yieldTask } from '../../shared/yieldTask';
import { settledLayout } from '../../shared/settledLayout';
import { LABEL_X, VIEW, fitPaint } from './geom';

/** the screen height (CSS px) a boat's name needs under its hull: its two lines and the gap above the boxes */
const NAME_ROOM = 46;
import { fitCamera, viewRect, type Camera, type Insets } from './layout';
import { envFrom, type Env } from './env';
import { Sky } from './sky';
import { SeaMarks, paintSeaWash, type Coast } from './sea';
import { granulate } from './boatInk';
import { farHeadPoly, headlandPoly, hillPoly, paintHeadland, paintHill } from './terrain';
import { eraseGlow, paintTown, paneGlow, type Chimney, type Glow } from './buildings';
import { paintLighthouse, paintMole } from './mole';
import { QUAY_LANTERN, paintQuay } from './quay';
import { paintLifeboatStation } from './trades';
import { townScale } from './roads';
import { LIFEBOAT } from './geom';
import { Fleet } from './fleet';
import { Weather } from './weather';
import { drawFlashes } from './lightning';
import { strikes as monthStrikes } from '../engine';
import { HarborLife } from './fishermen';

const tick = (): Promise<void> => yieldTask();

export function createStormScene(canvas: HTMLCanvasElement): StormSceneAPI {
  const ctx = canvas.getContext('2d')!;
  let insets: Insets = { top: 0, bottom: 0, side: 0 };
  let size = { w: 0, h: 0, ratio: 1 };
  let cam: Camera | null = null;
  let paper: HTMLCanvasElement | null = null;
  let back: HTMLCanvasElement | null = null;
  let land: HTMLCanvasElement | null = null;
  /** the far headland where it can be seen (device px, cropped to it), and the rain's haze tinted over it */
  let farMask: { cv: HTMLCanvasElement; x: number; y: number } | null = null;
  let farTint: HTMLCanvasElement | null = null;
  let farTintKey = '';
  let chimneys: Chimney[] = [];
  let quay: HTMLCanvasElement | null = null;
  let lamps: { early: HTMLCanvasElement; late: HTMLCanvasElement; wet?: HTMLCanvasElement; x: number; y: number } | null = null;
  const fleet = new Fleet();
  if (import.meta.env.DEV) (window as unknown as { __stormFleet: Fleet }).__stormFleet = fleet;
  if (import.meta.env.DEV) Object.defineProperty(window, '__stormCam', { get: () => cam, configurable: true });
  const weather = new Weather();
  const life = new HarborLife();
  if (import.meta.env.DEV) (window as unknown as { __stormLife: HarborLife }).__stormLife = life;
  let rainT = 0;
  let placed = false;
  let lampAt = { lampX: 0, lampY: 0 };
  let sky: Sky | null = null;
  let marks: SeaMarks | null = null;
  let last: StormFrame | null = null;
  let lastMs = -1;
  /** the last statement month rendered (lightning strikes only on a forward step into a month) */
  /** the last whole month played (-9: none yet; -1 is the moment the money goes to sea) */
  let lastSM = -9;
  let destroyed = false;
  let gen = 0;
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((r) => (resolveReady = r));
  let readyDone = false;
  /** the wind's integral (drift never jumps) and the smoothed weather */
  let windPhase = 0;
  let env: Env = envFrom(0, 0);

  const layout = () => {
    if (size.w <= 0 || size.h <= 0) return;
    const c = fitCamera(size.w, size.h, size.ratio, insets);
    fitPaint({ x0: -c.ox / c.s, x1: (c.cssW - c.ox) / c.s, y0: -c.oy / c.s, y1: (c.cssH - c.oy) / c.s });
    // the lowest boat's name (two lines, about NAME_ROOM px on screen with its gap) hangs under its hull and must
    // clear the boxes, whose top edge is VIEW.y1: the boats in the bay are drawn up to leave it room (the hull and
    // the swell's lift take a little more, in world units)
    fleet.setFloor(VIEW.y1 - NAME_ROOM / c.s - 13);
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
      const Wd = Math.round(c.cssW * c.dpr);
      const Hd = Math.round(c.cssH * c.dpr);
      const S = c.s * c.dpr;
      const q = Math.min(3, S * 1.25);
      const pp = makeCanvas(Wd, Hd);
      paintPaperBackdrop(pp.getContext('2d')!, Wd, Hd, tile, c.dpr);
      await tick();
      const layer = (): { cv: HTMLCanvasElement; g: CanvasRenderingContext2D } => {
        const cv = makeCanvas(Wd, Hd);
        const g = cv.getContext('2d')!;
        g.setTransform(S, 0, 0, S, c.ox * c.dpr, c.oy * c.dpr);
        g.lineJoin = 'round';
        g.lineCap = 'round';
        return { cv, g };
      };
      const bk = layer();
      await paintSeaWash(bk.g, new Rand(1217), tick);
      if (!alive()) return;
      granulate(bk.cv, 11, S, 0.32);
      lap('sea');
      await tick();
      // what this size shows of the world: the town, the fields and the quay are only painted where they can be seen
      const wv = { x0: -c.ox / c.s, x1: (c.cssW - c.ox) / c.s, y0: -c.oy / c.s, y1: (c.cssH - c.oy) / c.s };
      const ld = layer();
      await paintHill(ld.g, 2203, tick, wv);
      // the far headland as seen past the main hill and the headland spur: in a storm the rain hazes it into the sky
      const farNext = (() => {
        const x0 = Math.floor((c.ox + 560 * c.s) * c.dpr);
        const y0 = Math.max(0, Math.floor((c.oy + 90 * c.s) * c.dpr));
        const x1 = Math.ceil((c.ox + 1200 * c.s) * c.dpr);
        const y1 = Math.ceil((c.oy + 340 * c.s) * c.dpr);
        if (x1 <= x0 || y1 <= y0) return null;
        // its outline softened (the rain's haze reaches a little past its skyline), then the nearer land cut out crisp
        const raw = makeCanvas(x1 - x0, y1 - y0);
        const rg = raw.getContext('2d')!;
        rg.setTransform(S, 0, 0, S, c.ox * c.dpr - x0, c.oy * c.dpr - y0);
        tracePoly(rg, farHeadPoly());
        rg.fillStyle = '#000';
        rg.fill();
        const cv = makeCanvas(x1 - x0, y1 - y0);
        const g = cv.getContext('2d')!;
        g.filter = `blur(${Math.max(1, 2.2 * S).toFixed(1)}px)`;
        g.drawImage(raw, 0, 0);
        g.filter = 'none';
        g.setTransform(S, 0, 0, S, c.ox * c.dpr - x0, c.oy * c.dpr - y0);
        g.globalCompositeOperation = 'destination-out';
        tracePoly(g, hillPoly());
        g.fill();
        tracePoly(g, headlandPoly());
        g.fill();
        return { cv, x: x0, y: y0 };
      })();
      if (!alive()) return;
      lap('hill');
      // the lamps behind the windows are painted with the town, and taken out wherever something nearer stands
      const ge = layer();
      const gl = layer();
      const gw = layer();
      const glow: Glow = { early: ge.g, late: gl.g, wet: gw.g };
      const town = await paintTown(ld.g, 3119, tick, wv, glow);
      lap('town');
      if (!alive()) return;
      await paintHeadland(ld.g, 2207, tick);
      eraseGlow(glow, headlandPoly());
      // the lifeboat station at the headland's foot, its slipway into the water behind the mole
      {
        const lb = paintLifeboatStation(ld.g, LIFEBOAT.x, LIFEBOAT.y, townScale(LIFEBOAT.y), new Rand(2209));
        for (const p of lb.panes) {
          town.panes.push({ ...p });
          paneGlow(ge.g, { ...p });
        }
      }
      await paintMole(ld.g, new Rand(4421), tick);
      const lamp = paintLighthouse(ld.g, new Rand(4423));
      granulate(ld.cv, 23, S, 0.7);
      lap('headland+mole');
      await tick();
      const qy = layer();
      await paintQuay(qy.g, 5531, tick, wv, town.front);
      if (!alive()) return;
      life.setDoors(town.front);
      granulate(qy.cv, 29, S, 0.7);
      lap('quay');
      // crop the lamps (and the street's wet sheen) to the town's extent, with the quay's things standing in front
      let lampsNext: typeof lamps = null;
      if (town.panes.length) {
        // the street and its lanes lie within the town's panes, give or take its foot at the harbor
        let x0 = 1120;
        let y0 = 370;
        let x1 = 1380;
        let y1 = 620;
        for (const p of town.panes) {
          x0 = Math.min(x0, p.x - p.w * 2.2);
          y0 = Math.min(y0, p.y - p.h * 2.2);
          x1 = Math.max(x1, p.x + p.w * 3.2);
          y1 = Math.max(y1, p.y + p.h * 3.2);
        }
        const dx0 = Math.max(0, Math.floor((c.ox + x0 * c.s) * c.dpr));
        const dy0 = Math.max(0, Math.floor((c.oy + y0 * c.s) * c.dpr));
        const dx1 = Math.min(Wd, Math.ceil((c.ox + x1 * c.s) * c.dpr));
        const dy1 = Math.min(Hd, Math.ceil((c.oy + y1 * c.s) * c.dpr));
        if (dx1 > dx0 && dy1 > dy0) {
          const crop = (src: HTMLCanvasElement): HTMLCanvasElement => {
            const cv = makeCanvas(dx1 - dx0, dy1 - dy0);
            const g = cv.getContext('2d')!;
            g.drawImage(src, -dx0, -dy0);
            g.globalCompositeOperation = 'destination-out';
            g.drawImage(qy.cv, -dx0, -dy0);
            return cv;
          };
          const early = crop(ge.cv);
          // the lamp post's lantern on the quay is lit with the first windows
          const eg = early.getContext('2d')!;
          eg.setTransform(S, 0, 0, S, c.ox * c.dpr - dx0, c.oy * c.dpr - dy0);
          paneGlow(eg, QUAY_LANTERN);
          lampsNext = { early, late: crop(gl.cv), wet: crop(gw.cv), x: dx0, y: dy0 };
        }
      }
      const chim = town.chimneys;
      await tick();
      // the open water, row by row, between the land and the quay painted over the sea: the wave marks fade as they come
      // up to the shore and break there, rather than slide under it (and a mark wholly under the land is not drawn)
      const coast = ((): Coast => {
        const D = 2;
        const mw = Math.floor(Wd / D);
        const mh = Math.floor(Hd / D);
        const mcv = makeCanvas(mw, mh);
        const mg = mcv.getContext('2d', { willReadFrequently: true })!;
        mg.imageSmoothingEnabled = true;
        mg.imageSmoothingQuality = 'high';
        mg.drawImage(ld.cv, 0, 0, mw * D, mh * D, 0, 0, mw, mh);
        mg.drawImage(qy.cv, 0, 0, mw * D, mh * D, 0, 0, mw, mh);
        const px = mg.getImageData(0, 0, mw, mh).data;
        // the painted land keeps a little of the paper's grain (alpha 238 to 254 of 255): 90% of paint or more is shore
        const SOLID = 230;
        const wx = (m: number): number => ((m * D) / c.dpr - c.ox) / c.s;
        const rows: Float32Array[] = [];
        for (let j = 0; j < mh; j++) {
          const r: number[] = [];
          let open = -1;
          for (let x = 0; x <= mw; x++) {
            const water = x < mw && px[(j * mw + x) * 4 + 3]! < SOLID;
            if (water && open < 0) open = x;
            else if (!water && open >= 0) {
              r.push(open === 0 ? -Infinity : wx(open), x === mw ? Infinity : wx(x));
              open = -1;
            }
          }
          rows.push(new Float32Array(r));
        }
        return {
          runs(y: number): Float32Array | null {
            const j = Math.floor(((c.oy + y * c.s) * c.dpr) / D);
            return j >= 0 && j < mh ? rows[j]! : null;
          },
        };
      })();
      await tick();
      const sk = new Sky();
      await sk.prepare(q, tick, alive);
      if (!alive()) return;
      await fleet.prepare(q, tick, alive, last ? last.boats.map((b) => b.industry) : []);
      lap('sky');
      if (!alive()) return;
      fleet.attach();
      lap('boats');
      await weather.prepare(q, tick);
      if (!alive()) return;
      const mk = new SeaMarks();
      mk.setCoast(coast);
      weather.setCoast(coast);
      lap('weather');
      await mk.prepare(q, tick, alive);
      if (!alive()) return;
      lap('marks');
      // the fishermen: painted once per size (their hoods, needed only in a blow, after the page shows)
      await life.prepare(c.s * c.dpr, tick, alive);
      if (!alive()) return;
      lap('figures');
      cam = c;
      canvas.width = Wd;
      canvas.height = Hd;
      canvas.style.width = `${c.cssW}px`;
      canvas.style.height = `${c.cssH}px`;
      paper = pp;
      back = bk.cv;
      land = ld.cv;
      farMask = farNext;
      farTint = null;
      farTintKey = '';
      chimneys = chim;
      quay = qy.cv;
      lamps = lampsNext;
      lampAt = lamp;
      sky = sk;
      marks = mk;
      if (!readyDone) {
        readyDone = true;
        resolveReady();
      }
      if (last) api.render(last);
      // (a second and a half after the page shows, in idle time, as Bread and Butter's grocer fills his head views)
      const idle = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      const fill = (): void => void life.fillLater(c.s * c.dpr, tick, alive);
      setTimeout(() => (idle ? idle(fill, { timeout: 2000 }) : fill()), 1500);
    })().catch((e) => console.error('storm scene build failed', e));
  };

  const api: StormSceneAPI = {
    get ready() {
      return ready;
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
      if (destroyed || !cam || !paper || !back || !sky || !marks) return;
      const c = cam;
      const dt = lastMs < 0 ? 0 : Math.min(0.1, Math.max(0, (frame.timeMs - lastMs) / 1000));
      lastMs = frame.timeMs;
      const reduced = frame.reducedMotion;
      const tSec = reduced ? 0 : frame.timeMs / 1000;
      const target = envFrom(frame.weather.drawdown, frame.weather.squall);
      env = target;
      // the wind's integral: the weather only ever changes the rate of drift
      if (!reduced) {
        windPhase += dt * (6 + 70 * env.wind);
        rainT += dt;
      }
      const view = viewRect(c, 40);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(paper, 0, 0);
      const S = c.dpr * c.s;
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      sky.draw(ctx, env, windPhase, view);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(back, 0, 0);
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      marks.draw(ctx, env, windPhase, tSec, view);
      sky.drawShafts(ctx, env, windPhase);
      // the rain from the far clouds, landing on the far sea (behind the land)
      sky.drawRain(ctx, env, windPhase, rainT, view, true);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (land) ctx.drawImage(land, 0, 0);
      // the far headland fading into the rain as the weather closes in (the sky's own colour low down, over it)
      const haze = clamp(env.storm * 0.86 + env.overcast * 0.18, 0, 0.88);
      if (farMask && sky && haze > 0.02) {
        const col = sky.hazeColor(env);
        if (!farTint || col !== farTintKey) {
          if (!farTint) farTint = makeCanvas(farMask.cv.width, farMask.cv.height);
          const g = farTint.getContext('2d')!;
          g.globalCompositeOperation = 'copy';
          g.drawImage(farMask.cv, 0, 0);
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = col;
          g.fillRect(0, 0, farTint.width, farTint.height);
          farTintKey = col;
        }
        ctx.globalAlpha = haze;
        ctx.drawImage(farTint, farMask.x, farMask.y);
        ctx.globalAlpha = 1;
      }
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      // the waves crashing on the cliffs and walls throw their spray up over them
      marks.drawCrashes(ctx);
      // the harbor's life (the fishermen's clock is the wall clock; paused, only their idle life goes on)
      life.update(dt, env, { paused: frame.monthsPerSecond <= 0 && !frame.scrubbed, settle: frame.scrubbed || reduced, reduced, viewX1: view.x1 });
      // the skipper on the harbor wall: over its far side, under the boats and the spray
      life.drawMole(ctx);
      weather.drawFoam(ctx, env, tSec, view);
      weather.drawSmoke(ctx, chimneys, env, tSec, view, reduced);
      weather.drawSpray(ctx, env, tSec, view);
      const settled = frame.scrubbed || reduced || !placed;
      fleet.update(dt, frame.boats, view, settled, env, tSec);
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
        // a volley: spread over up to a second and a half, each bolt quicker, so about eight shine at once at most
        const spread = Math.min(1.5, 0.08 * (list.length - 1));
        const pace = list.length > 1 ? Math.max(0.6, Math.min(1, (8 * spread) / (list.length * 0.42))) : 1;
        const tNow = frame.timeMs / 1000;
        list.forEach((ind, k) => {
          const t0 = tNow + (list.length > 1 ? (spread * k) / (list.length - 1) : 0) + r.range(0, 0.03);
          fleet.strike(ind, { t0, seed: (sm * 131 + ind * 7) | 0, side: r.chance(0.5) ? 1 : -1, topDx: r.range(-1, 1), pace: Math.min(1, pace) });
        });
      }
      lastSM = sm;
      placed = true;
      fleet.draw(ctx, env, tSec, view);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (quay) ctx.drawImage(quay, 0, 0);
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      life.drawQuay(ctx, env, tSec);
      weather.drawGrade(ctx, env, canvas.width, canvas.height);
      drawFlashes(ctx, fleet.flashes, view);
      weather.drawLamps(ctx, lamps, env);
      weather.drawLamp(ctx, lampAt, env, tSec);
      // the rain from the near clouds, falling in front of everything
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      sky.drawRain(ctx, env, windPhase, rainT, view, false);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
    labelAnchor(label: StormLabel): StormScreenPoint {
      const c = cam ?? fitCamera(Math.max(1, size.w), Math.max(1, size.h), 1, insets);
      return { x: c.ox + LABEL_X[label] * c.s, y: c.cssH - insets.bottom + 6 };
    },
    // STUB until the coast builder (the camera) and the boats builder (the convoys)
    convoyAnchor(): StormBoatPoint | null {
      return null;
    },
    viewD() {
      return { d0: -1, d1: 3 };
    },
    boatAnchor(industry: number): StormBoatPoint | null {
      const c = cam;
      const p = fleet.position(industry);
      if (!c || !p) return null;
      // the tallest rig stands about 84 units (times the boat's scale) above the point the fleet reports
      const height = 84 * p.s * c.s;
      const y = c.oy + p.y * c.s;
      return { x: c.ox + p.x * c.s, y, top: y - height, height, still: p.still };
    },
    destroy() {
      destroyed = true;
    },
  };
  void VIEW;
  return api;
}
