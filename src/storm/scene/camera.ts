/**
 * The camera along the course (CAMERA in geom.ts). It frames the comparison: your convoy, the market's and the middle
 * 80% of the ghost sails, with CAMERA.marginD on each side, zooming out as they spread (to CAMERA.minScale) and in as
 * they close (to CAMERA.maxScale). The zoom turns about the lanes' middle, so the lanes keep their place on the screen;
 * the land shrinks back toward them and more sky shows above. It never cuts: the centre and the zoom (in its log) each
 * follow their target on a critically damped spring that settles in about CAMERA.easeSeconds; a scrub, reduced motion
 * or the first frame take the month's framing at once. It never shows past the painted coast.
 *
 * Its base fit is layout.ts's: VIEW's height between the header and the label band, a narrow screen showing at least
 * MIN_VIEW_W of world across, the picture centred on the whole stage (the canvas slides left by half the panel when
 * it opens, so the framing fits the width the panel leaves).
 */
import type { StormFrame } from '../types';
import { CAMERA, COAST, FORMATION_HALF_D, VIEW, courseDAt, courseX } from './geom';
import { bandOf } from './formation';
import type { Camera, Insets } from './layout';

/** your lane's nearest row (its waterline): the zoom turns about it, so the lanes keep their place on the screen at
 *  every zoom and the land and sky above draw down toward them (a wide framing shows less empty sky) */
export const LANE_MID = bandOf('yours').y1;
/** css px kept clear between the nearest row's waterline and the top of the label band: what hangs under the flagship
 *  (the boat's own name, "Your portfolio") and the gap the reader needs above the cards. At every width. */
export const NAMES_PX = 42;
export const CLEAR_PX = 32;
/** the world y at the top of what the picture must show (the far hills; less sky above is fine) */
const SKY_TOP = 130;
const MIN_VIEW_W = 900;
/** the coast is painted from here to there (world x); the camera never shows past it */
export const COAST_X0 = courseX(COAST[0]!.d0);
export const COAST_X1 = courseX(COAST[COAST.length - 1]!.d1);

export interface Framing {
  cx: number;
  z: number;
}

export class CourseCamera {
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  /** css px per world unit at zoom 1, the screen y of the lanes' middle, the width the panel leaves */
  s0 = 1;
  private ys = 0;
  private availW = 1;
  private side = 0;
  cx = 0;
  z = 1;
  private vx = 0;
  private vz = 0;
  private placed = false;
  /** the framing the camera is easing toward (the coast is painted for it before the camera gets there) */
  tgt: Framing = { cx: 0, z: 1 };

  fit(cssW: number, cssH: number, dpr: number, insets: Insets): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = Math.min(2, dpr || 1);
    this.side = insets.side ?? 0;
    const availH = Math.max(80, cssH - insets.top - insets.bottom);
    this.availW = Math.max(120, cssW - this.side);
    // the nearest row stands above the label band by what hangs under it and the clear gap, so the lanes always sit in
    // the open water above the cards; what is left above is the picture (the sky gives way first)
    this.ys = insets.top + availH - NAMES_PX - CLEAR_PX;
    const vh = LANE_MID - SKY_TOP;
    // (a phone shows less of the course at once, so its boats are drawn large enough to read)
    const vw = Math.max(cssW < 600 ? 640 : MIN_VIEW_W, Math.min(VIEW.x1 - VIEW.x0, (this.availW / Math.max(60, this.ys - insets.top)) * vh));
    this.s0 = Math.min(this.availW / vw, Math.max(60, this.ys - insets.top) / vh);
    this.clampNow();
  }

  /** the framing a frame asks for (its month's convoys and ghosts) */
  target(f: StormFrame): Framing {
    // both convoys whole, with their names: a lone boat is a hull, a convoy sails within FORMATION_HALF_D and a hull
    const wide = FORMATION_HALF_D + 0.2;
    let lo = f.market.d - wide;
    let hi = f.market.d + wide;
    if (f.yours) {
      const e = f.yours.boats.length > 1 ? wide : 0.2;
      lo = Math.min(lo, f.yours.d - e);
      hi = Math.max(hi, f.yours.d + e);
    }
    const n = f.ghosts.length;
    if (n) {
      const ds = f.ghosts.map((g) => g.d).sort((a, b) => a - b);
      // the middle 80%: from the 10th percentile to the 90th
      const at = (p: number): number => {
        const i = p * (n - 1);
        const a = Math.floor(i);
        const b = Math.min(n - 1, a + 1);
        return ds[a]! + (ds[b]! - ds[a]!) * (i - a);
      };
      lo = Math.min(lo, at(0.1));
      hi = Math.max(hi, at(0.9));
    }
    lo -= CAMERA.marginD;
    hi += CAMERA.marginD;
    const w = (hi - lo) * (courseX(1) - courseX(0));
    const z = Math.max(CAMERA.minScale, Math.min(CAMERA.maxScale, this.availW / (w * this.s0)));
    return { cx: this.clampX(courseX((lo + hi) / 2), z), z };
  }

  /** follow the frame's framing (eased), or take it at once */
  update(f: StormFrame, dt: number): void {
    const t = this.target(f);
    this.tgt = t;
    if (!this.placed || f.scrubbed || f.reducedMotion) {
      this.cx = t.cx;
      this.z = t.z;
      this.vx = 0;
      this.vz = 0;
      this.placed = true;
      return;
    }
    // a critically damped spring on the centre and on the zoom's log: no overshoot, no cut, settles in about easeSeconds
    const w = 5.2 / CAMERA.easeSeconds;
    const lz = Math.log(this.z);
    const lt = Math.log(t.z);
    let x = this.cx;
    let l = lz;
    const steps = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vx += (w * w * (t.cx - x) - 2 * w * this.vx) * h;
      x += this.vx * h;
      this.vz += (w * w * (lt - l) - 2 * w * this.vz) * h;
      l += this.vz * h;
    }
    this.z = Math.max(CAMERA.minScale, Math.min(CAMERA.maxScale, Math.exp(l)));
    this.cx = this.clampX(x, this.z);
  }

  /** the world x range half the canvas shows at a zoom (the whole canvas: it is drawn under the panel too) */
  private half(z: number): number {
    return this.cssW / 2 / (this.s0 * z);
  }

  private clampX(x: number, z: number): number {
    const h = this.half(z);
    if (COAST_X1 - COAST_X0 <= 2 * h) return (COAST_X0 + COAST_X1) / 2;
    return Math.max(COAST_X0 + h, Math.min(COAST_X1 - h, x));
  }

  private clampNow(): void {
    this.cx = this.clampX(this.cx, this.z);
  }

  /** the camera now, as layout.ts's Camera (css px per world unit and the screen position of world 0, 0) */
  get cam(): Camera {
    const s = this.s0 * this.z;
    return { cssW: this.cssW, cssH: this.cssH, dpr: this.dpr, s, ox: this.cssW / 2 - this.cx * s, oy: this.ys - LANE_MID * s };
  }

  /** the camera at another framing (the widest one sizes what is painted) */
  camAt(cx: number, z: number): Camera {
    const s = this.s0 * z;
    return { cssW: this.cssW, cssH: this.cssH, dpr: this.dpr, s, ox: this.cssW / 2 - cx * s, oy: this.ys - LANE_MID * s };
  }

  /** the stretch of the course the reader sees (the stage left of the panel), in doublings */
  viewD(): { d0: number; d1: number } {
    const c = this.cam;
    const x0 = (this.side / 2 - c.ox) / c.s;
    const x1 = (this.cssW - this.side / 2 - c.ox) / c.s;
    return { d0: courseDAt(x0), d1: courseDAt(x1) };
  }
}
