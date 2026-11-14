/**
 * "Weather the Storm" scene (Canvas 2D). Implements StormSceneAPI from ../types.
 *
 * A harbor on a windswept coast, the collection's first sea. Painted once per size, with yields between the steps
 * (screen-space layers drawn under the camera's transform): the paper; the sea's wash and the far headland (back); the
 * hill with its cottages and sheds, the mole and the lighthouse (land); the quay in the foreground (quay); the clouds,
 * the sea's brush marks, the boats' sprites and the weather's sprites. Per frame, back to front: paper, sky (the wash,
 * the sun's glow, the clouds), the sea's wash and its marks, the rain shafts over the far water, the land, the foam
 * lapping at the mole, the boats (back to front, riding the swell), the quay, the spray, the grade of the light and
 * the rain. The boats' places and sailing are fleet.ts; the weather's pieces are weather.ts.
 */
import type { StormFrame, StormLabel, StormSceneAPI, StormScreenPoint } from '../types';
import { ensurePaperTile } from '../../scene/sprites';
import { Rand } from '../../scene/prng';
import { makeCanvas, paintPaperBackdrop } from '../../scene/watercolor';
import { yieldTask } from '../../shared/yieldTask';
import { settledLayout } from '../../shared/settledLayout';
import { LABEL_X, VIEW, fitPaint } from './geom';
import { fitCamera, viewRect, type Camera, type Insets } from './layout';
import { envFrom, type Env } from './env';
import { Sky } from './sky';
import { SeaMarks, paintSeaWash } from './sea';
import { granulate } from './boatInk';
import { PATH, paintHill } from './terrain';
import { paintTown, type Chimney } from './buildings';
import { paintLighthouse, paintMole } from './mole';
import { paintQuay } from './quay';
import { Fleet } from './fleet';
import { Weather } from './weather';

const tick = (): Promise<void> => yieldTask();

export function createStormScene(canvas: HTMLCanvasElement): StormSceneAPI {
  const ctx = canvas.getContext('2d')!;
  let insets: Insets = { top: 0, bottom: 0, side: 0 };
  let size = { w: 0, h: 0, ratio: 1 };
  let cam: Camera | null = null;
  let paper: HTMLCanvasElement | null = null;
  let back: HTMLCanvasElement | null = null;
  let land: HTMLCanvasElement | null = null;
  let chimneys: Chimney[] = [];
  let quay: HTMLCanvasElement | null = null;
  const fleet = new Fleet();
  if (import.meta.env.DEV) (window as unknown as { __stormFleet: Fleet }).__stormFleet = fleet;
  const weather = new Weather();
  let rainT = 0;
  let placed = false;
  let lampAt = { lampX: 0, lampY: 0 };
  let sky: Sky | null = null;
  let marks: SeaMarks | null = null;
  let last: StormFrame | null = null;
  let lastMs = -1;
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
      const ld = layer();
      await paintHill(ld.g, new Rand(2203), tick);
      const chim = await paintTown(ld.g, new Rand(3119), tick, PATH);
      lap('hill+town');
      if (!alive()) return;
      await paintMole(ld.g, new Rand(4421), tick);
      const lamp = paintLighthouse(ld.g, new Rand(4423));
      granulate(ld.cv, 23, S, 0.7);
      lap('mole+lighthouse');
      await tick();
      const qy = layer();
      await paintQuay(qy.g, new Rand(5531), tick);
      if (!alive()) return;
      granulate(qy.cv, 29, S, 0.7);
      lap('quay');
      await tick();
      const sk = new Sky();
      await sk.prepare(q, tick, alive);
      lap('sky');
      if (!alive()) return;
      await fleet.prepare(q, tick, alive, last ? last.boats.map((b) => b.industry) : []);
      lap('sky');
      if (!alive()) return;
      fleet.attach();
      lap('boats');
      await weather.prepare(q, tick);
      if (!alive()) return;
      const mk = new SeaMarks();
      lap('weather');
      await mk.prepare(q, tick, alive);
      if (!alive()) return;
      lap('marks');
      cam = c;
      canvas.width = Wd;
      canvas.height = Hd;
      canvas.style.width = `${c.cssW}px`;
      canvas.style.height = `${c.cssH}px`;
      paper = pp;
      back = bk.cv;
      land = ld.cv;
      chimneys = chim;
      quay = qy.cv;
      lampAt = lamp;
      sky = sk;
      marks = mk;
      if (!readyDone) {
        readyDone = true;
        resolveReady();
      }
      if (last) api.render(last);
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
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (land) ctx.drawImage(land, 0, 0);
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      weather.drawFoam(ctx, env, tSec, view);
      weather.drawSmoke(ctx, chimneys, env, tSec, view, reduced);
      weather.drawSpray(ctx, env, tSec, view);
      const settled = frame.scrubbed || reduced || !placed;
      fleet.update(dt, frame.boats, view, settled, env, tSec);
      placed = true;
      fleet.draw(ctx, env, tSec, view);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (quay) ctx.drawImage(quay, 0, 0);
      ctx.setTransform(S, 0, 0, S, c.dpr * c.ox, c.dpr * c.oy);
      weather.drawGrade(ctx, env, canvas.width, canvas.height);
      weather.drawLamp(ctx, lampAt, env, tSec);
      weather.drawRain(ctx, env, rainT, c.cssW, c.cssH, c.dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
    labelAnchor(label: StormLabel): StormScreenPoint {
      const c = cam ?? fitCamera(Math.max(1, size.w), Math.max(1, size.h), 1, insets);
      return { x: c.ox + LABEL_X[label] * c.s, y: c.cssH - insets.bottom + 6 };
    },
    boatAnchor(industry: number): StormScreenPoint | null {
      const c = cam;
      const p = fleet.position(industry);
      if (!c || !p) return null;
      return { x: c.ox + p.x * c.s, y: c.oy + p.y * c.s };
    },
    destroy() {
      destroyed = true;
    },
  };
  void VIEW;
  return api;
}
