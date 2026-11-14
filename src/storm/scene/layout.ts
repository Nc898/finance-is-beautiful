/**
 * The scene's own camera (as Bread's layout.ts): fit VIEW between the header band and the label band, never zoom
 * in on it. Wider screens see more sea at the left and more hill and quay at the right; taller ones more sky; the
 * water and the quay run on under the label band. On a narrow screen the view is cropped to the bay (the fleet's
 * water) and the cottages, so the boats stay large enough to read.
 */
import { PAINT, VIEW, WORLD } from './geom';

export interface Insets {
  top: number;
  bottom: number;
  side?: number;
}

export interface Camera {
  cssW: number;
  cssH: number;
  dpr: number;
  /** css px per world unit */
  s: number;
  /** screen position of world (0,0) */
  ox: number;
  oy: number;
}

const MIN_VIEW_W = 900;
/** the world x at the centre of a cropped (narrow) view: the bay and the near cottages */
const NARROW_CX = 640;

export function fitCamera(cssW: number, cssH: number, dpr: number, insets: Insets): Camera {
  const availH = Math.max(80, cssH - insets.top - insets.bottom);
  const availW = Math.max(120, cssW - (insets.side ?? 0));
  const vh = VIEW.y1 - VIEW.y0;
  const vwFull = VIEW.x1 - VIEW.x0;
  // the width of world the screen shows: all of it when there is room, a crop to the bay when it is narrow
  const vw = Math.max(MIN_VIEW_W, Math.min(vwFull, (availW / availH) * vh));
  const s = Math.min(availW / vw, availH / vh);
  const crop = Math.max(0, Math.min(1, (vwFull - vw) / (vwFull - MIN_VIEW_W)));
  const cx = WORLD.width / 2 + (NARROW_CX - WORLD.width / 2) * crop;
  // centred on the whole stage (the canvas slides left by half the panel when it opens); the front of the quay
  // and bay on the label band, extra height goes to the sky
  const ox = cssW / 2 - cx * s;
  const oy = insets.top + availH - VIEW.y1 * s;
  return { cssW, cssH, dpr: Math.min(2, dpr || 1), s, ox, oy };
}

/** the world rect the camera sees (with a margin), clipped to what is painted */
export function viewRect(c: Camera, margin = 30): { x0: number; x1: number; y0: number; y1: number } {
  return {
    x0: Math.max(PAINT.x0, -c.ox / c.s - margin),
    x1: Math.min(PAINT.x1, (c.cssW - c.ox) / c.s + margin),
    y0: Math.max(PAINT.y0, -c.oy / c.s - margin),
    y1: Math.min(PAINT.y1, (c.cssH - c.oy) / c.s + margin),
  };
}
