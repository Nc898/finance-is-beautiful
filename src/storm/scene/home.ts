/**
 * Home port, painted once per size into one canvas (it is too woven together to tile): the approved town from its
 * own painters in the harbor frame (geom.ts HOME), placed on the coast by one uniform scale, so its painting and its
 * light are exactly as approved. Back to front: the hill and its fields (its own far headland left out: the coast's
 * far hills stand behind it), the town, the headland spur and its cliff, the east shoulder where the town stops, the
 * quay along the harbor front, the sea wall seen from the sea, and the lighthouse on the quay's head. The lamps
 * behind the windows are painted with the town into their own layers (cropped to the town), and taken out wherever
 * something nearer stands in front of them.
 */
import { Rand } from '../../scene/prng';
import { artKey, keepArt, loadArt } from './artCache';
import { makeCanvas } from './cpu';
import { BASIN, HOME, HOME_PLAN, QUAY_FRONT, homeX, homeY } from './geom';
import { paintHomeBasin } from './harborWorks';
import { WEXP, WH, farmMarks, shoulderLayout } from './coastFields';
import { granulate } from './boatInk';
import { headlandPoly, paintEastShoulder, paintHeadland, paintHill, paintShoulderLife, ridgeY } from './terrain';
import { eraseGlow, paintTown, paneGlow, type Chimney, type FrontFacade, type Glow } from './buildings';
import { paintLighthouse, paintMole } from './mole';
import { QUAY_LANTERN, paintQuay } from './quay';

export interface HomePort {
  /** the painting and the world rect it covers */
  cv: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the lamps behind the windows (and the street's wet sheen), over their own world rect */
  lamps: { early: HTMLCanvasElement; late: HTMLCanvasElement; wet: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null;
  /** the chimneys you can see (world), the lighthouse's lantern (world), the harbor front (harbor frame) */
  chimneys: Chimney[];
  lamp: { lampX: number; lampY: number };
  front: FrontFacade[];
}

/** the part of the harbor frame painted on the coast: from the spur's tip to where the hill gives way to the coast's own
 *  land on the right (it fades out over the last stretch, the coast's land running on under it) */
const HOME_CROP = { x0: 686, x1: 2420, fade0: 2130 };
/** home's world rect */
export const HOME_RECT = { x0: homeX(HOME_CROP.x0), x1: homeX(HOME_CROP.x1), y0: homeY(HOME_PLAN.y0), y1: homeY(HOME_PLAN.y1) };

/** paint home port at R device px per world unit (yielding between the steps) */
export async function paintHome(R: number, tick: () => Promise<void>, alive: () => boolean): Promise<HomePort | null> {
  const k = HOME.k;
  const { x0, x1, y0, y1 } = HOME_RECT;
  const W = Math.ceil((x1 - x0) * R);
  const H = Math.ceil((y1 - y0) * R);
  /** a layer the size of home's rect, its transform the harbor frame's */
  const layer = (): { cv: HTMLCanvasElement; g: CanvasRenderingContext2D } => {
    const cv = makeCanvas(W, H);
    const g = cv.getContext('2d')!;
    g.setTransform(R * k, 0, 0, R * k, (HOME.x - HOME.hx * k - x0) * R, (HOME.y - HOME.hy * k - y0) * R);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    return { cv, g };
  };
  const wv = { x0: HOME_CROP.x0, x1: HOME_CROP.x1, y0: HOME_PLAN.y0, y1: HOME_PLAN.y1 };
  const ld = layer();
  await paintHill(ld.g, 2203, tick, wv, false);
  if (!alive()) return null;
  const ge = layer();
  const gl = layer();
  const gw = layer();
  const glow: Glow = { early: ge.g, late: gl.g, wet: gw.g };
  const town = await paintTown(ld.g, 3119, tick, wv, glow);
  if (!alive()) return null;
  await paintHeadland(ld.g, 2207, tick);
  eraseGlow(glow, headlandPoly());
  paintEastShoulder(ld.g, 2211);
  // the hill's east shoulder as farmland: walled fields of every size and slant, laid by the coast's own farm code
  {
    const foot = (x: number): number => QUAY_FRONT.waterY + 1 + 2.4 * Math.sin(x * 0.05) + 1.6 * Math.sin(x * 0.13 + 1);
    const pos = new Rand(2215);
    for (let f = 0; f < 2; f++) {
      const fx0 = 1990 + f * 230 + pos.range(0, 30);
      for (const m of farmMarks({
        fx0,
        x1: fx0 + 300,
        lay: shoulderLayout(pos),
        w0: WH * Math.pow(pos.range(0.04, 0.12), WEXP),
        w1: WH * Math.pow(pos.range(0.86, 0.96), WEXP),
        top: (x) => ridgeY(x) + 8,
        bottom: (x) => foot(x) - 26 - 9 * (0.5 + 0.5 * Math.sin(x * 0.021 + 0.7)),
        skip: () => false,
        seed: 900 + f,
        seedOf: (k, i) => (k * 7919 + i * 104729) % 2147483647,
      })) {
        m.paint(ld.g);
      }
    }
  }
  paintShoulderLife(ld.g, 2213);
  await tick();
  if (!alive()) return null;
  // the quay in its own layer first, so the lamps behind it can be taken out where it stands in front
  const qy = layer();
  await paintQuay(qy.g, 5531, tick, wv, town.front);
  if (!alive()) return null;
  // boats moored in the basin and the slipway down its east side, behind the breakwater
  paintHomeBasin(qy.g, BASIN, QUAY_FRONT.waterY, new Rand(4419));
  await paintMole(qy.g, new Rand(4421), tick);
  const lampH = paintLighthouse(qy.g, new Rand(4423));
  granulate(qy.cv, 29, R * k, 0.7);
  granulate(ld.cv, 23, R * k, 0.7);
  const lg = ld.cv.getContext('2d')!;
  lg.save();
  lg.setTransform(1, 0, 0, 1, 0, 0);
  lg.drawImage(qy.cv, 0, 0);
  // the hill gives way to the coast's land on the right: a soft fade, the coast's skyline just under home's ridge
  const fx0 = (homeX(HOME_CROP.fade0) - x0) * R;
  const fade = lg.createLinearGradient(fx0, 0, W, 0);
  // (an eased fade over some 290 px: the slope's own life carries on into the coast's, with no band where they meet)
  for (let k = 0; k <= 8; k++) {
    const u = k / 8;
    fade.addColorStop(u, `rgba(0,0,0,${(u * u * (3 - 2 * u)).toFixed(3)})`);
  }
  lg.globalCompositeOperation = 'destination-out';
  lg.fillStyle = fade;
  lg.fillRect(fx0, 0, W - fx0, H);
  lg.globalCompositeOperation = 'source-over';
  lg.restore();
  await tick();
  // the lamps, cropped to the town (the street and its lanes lie within its panes, give or take its foot)
  let lamps: HomePort['lamps'] = null;
  if (town.panes.length) {
    let px0 = 1120;
    let py0 = 370;
    let px1 = 1380;
    let py1 = 620;
    for (const p of town.panes) {
      px0 = Math.min(px0, p.x - p.w * 2.2);
      py0 = Math.min(py0, p.y - p.h * 2.2);
      px1 = Math.max(px1, p.x + p.w * 3.2);
      py1 = Math.max(py1, p.y + p.h * 3.2);
    }
    const wx0 = homeX(px0);
    const wy0 = homeY(py0);
    const wx1 = homeX(px1);
    const wy1 = homeY(py1);
    const dx0 = Math.max(0, Math.floor((wx0 - x0) * R));
    const dy0 = Math.max(0, Math.floor((wy0 - y0) * R));
    const dx1 = Math.min(W, Math.ceil((wx1 - x0) * R));
    const dy1 = Math.min(H, Math.ceil((wy1 - y0) * R));
    if (dx1 > dx0 && dy1 > dy0) {
      // the lamp post's lantern on the quay is lit with the first windows
      paneGlow(ge.g, QUAY_LANTERN);
      const crop = (src: HTMLCanvasElement): HTMLCanvasElement => {
        const cv = makeCanvas(dx1 - dx0, dy1 - dy0);
        const g = cv.getContext('2d')!;
        g.drawImage(src, -dx0, -dy0);
        g.globalCompositeOperation = 'destination-out';
        g.drawImage(qy.cv, -dx0, -dy0);
        return cv;
      };
      lamps = { early: crop(ge.cv), late: crop(gl.cv), wet: crop(gw.cv), x: x0 + dx0 / R, y: y0 + dy0 / R, w: (dx1 - dx0) / R, h: (dy1 - dy0) / R };
    }
  }
  return {
    cv: ld.cv,
    x: x0,
    y: y0,
    w: W / R,
    h: H / R,
    lamps,
    chimneys: town.chimneys.map((c) => ({ x: homeX(c.x), y: homeY(c.y), s: c.s * k })),
    lamp: { lampX: homeX(lampH.lampX), lampY: homeY(lampH.lampY) },
    front: town.front,
  };
}

/** what a kept home port holds besides its canvases */
interface HomeMeta {
  x: number;
  y: number;
  w: number;
  h: number;
  lamps: { x: number; y: number; w: number; h: number } | null;
  chimneys: Chimney[];
  lamp: { lampX: number; lampY: number };
  front: FrontFacade[];
}

/** home port as kept from an earlier visit at this size (artCache.ts), or null to paint it */
export async function restoreHome(R: number): Promise<HomePort | null> {
  const key = artKey('home', R);
  const got = (await loadArt<HomeMeta>([key])).get(key);
  if (!got) return null;
  const m = got.meta;
  const [cv, early, late, wet] = got.canvases;
  if (!cv) return null;
  let lamps: HomePort['lamps'] = null;
  if (m.lamps) {
    if (!early || !late || !wet) return null;
    lamps = { early, late, wet, ...m.lamps };
  }
  return { cv, x: m.x, y: m.y, w: m.w, h: m.h, lamps, chimneys: m.chimneys, lamp: m.lamp, front: m.front };
}

/** keep a freshly painted home port for the next visit (written once the page shows) */
export function keepHome(R: number, hp: HomePort): void {
  const l = hp.lamps;
  const meta: HomeMeta = {
    x: hp.x,
    y: hp.y,
    w: hp.w,
    h: hp.h,
    lamps: l ? { x: l.x, y: l.y, w: l.w, h: l.h } : null,
    chimneys: hp.chimneys,
    lamp: hp.lamp,
    front: hp.front,
  };
  keepArt(artKey('home', R), meta, l ? [hp.cv, l.early, l.late, l.wet] : [hp.cv]);
}
