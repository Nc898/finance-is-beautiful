/**
 * A band of the picture that does not move on its own (the sea's wash, the far hills, the coast and home port), painted
 * once into a canvas wider than the screen and then only slid along it: a pan is one copy on whole device pixels, where
 * painting the band again each frame meant resampling every tile and the town (the largest cost of a frame without a
 * GPU). It is painted again when the zoom has settled at a new scale, when the camera has slid out of the spare width,
 * or when something it shows changes (`tag`). While the zoom is moving (a new scale every frame) the band is painted
 * straight onto the screen as before, so a zoom never stalls on a rebuild.
 */
import { makeDrawCanvas } from './cpu';

/** frames the scale must hold before a band is cached for it */
const SETTLE_FRAMES = 6;
/** spare width either side of the screen (device px) */
const SPARE = 640;
/** how much smaller or larger a cached band may be drawn while the zoom moves (smaller stays sharp; larger softens) */
const SCALE_LO = 0.88;
const SCALE_HI = 1.04;

export class PanCache {
  private cv: HTMLCanvasElement | null = null;
  private S = 0;
  private e = 0;
  private f = 0;
  private x0 = 0;
  private y0 = 0;
  private tag = '';
  private seenS = 0;
  private seenF = 0;
  private held = 0;
  /** how many times the band has been painted into the cache (it changes when the cached image does) */
  version = 0;

  /** is a cached band showing for the current frame (set by run) */
  showing = false;

  /** forget the cache (the picture will be painted again) */
  clear(): void {
    this.cv = null;
    this.version++;
  }

  /**
   * Draw the world band [wy0, wy1] with `draw(g, x0, x1)` (a context with the world transform set, and the world x range
   * it is to cover). The context's current transform is the world's (scale, scale, offset). `ready` says whether the
   * band may be cached over a world x range (everything it shows is painted).
   */
  run(
    ctx: CanvasRenderingContext2D,
    wy0: number,
    wy1: number,
    tag: string,
    draw: (g: CanvasRenderingContext2D, x0: number, x1: number) => void,
    ready?: (x0: number, x1: number) => boolean,
  ): void {
    const m = ctx.getTransform();
    const S = m.a;
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    // how long the scale (and the height) have held
    if (Math.abs(S - this.seenS) < S * 1e-6 && Math.abs(m.f - this.seenF) < 0.01) this.held++;
    else this.held = 0;
    this.seenS = S;
    this.seenF = m.f;
    this.showing = false;
    const c = this.cv;
    // where the cached band lands on the screen now: at its own scale a slide on whole pixels; while the camera zooms
    // (during play it eases all the time) the same band drawn a little smaller or larger, within SCALE_LO … SCALE_HI
    let r = 1;
    let dx = 0;
    let dy = 0;
    let ok = false;
    if (c && tag === this.tag) {
      r = S / this.S;
      const exact = Math.abs(r - 1) < 1e-6 && Math.abs(m.f - this.f) < 0.01;
      dx = exact ? this.x0 + Math.round(m.e - this.e) : r * (this.x0 - this.e) + m.e;
      dy = exact ? this.y0 : r * (this.y0 - this.f) + m.f;
      const ny0 = Math.max(0, S * wy0 + m.f);
      const ny1 = Math.min(ch, S * wy1 + m.f);
      // (a scaled band is sharp enough within the tolerance; once the zoom settles it is painted again at its scale)
      const inTol = exact || (r >= SCALE_LO && r <= SCALE_HI && this.held < SETTLE_FRAMES);
      ok = inTol && dx <= 0.5 && dx + c.width * r >= cw - 0.5 && dy <= ny0 + 0.5 && dy + c.height * r >= ny1 - 0.5;
      if (exact) r = 1;
    }
    // out of tolerance, slid past the spare width, or settled at a new scale: paint the band again (at once: painting it
    // into the cache costs what painting it straight would, and the frames after are one copy)
    if (!ok) {
      const Y0 = Math.max(0, Math.floor(S * wy0 + m.f));
      const Y1 = Math.min(ch, Math.ceil(S * wy1 + m.f));
      const X0 = -SPARE;
      const W = cw + 2 * SPARE;
      const wx0 = (X0 - m.e) / S;
      const wx1 = (X0 + W - m.e) / S;
      if (Y1 > Y0 && (!ready || ready(wx0, wx1))) {
        const cv = c && c.width === W && c.height === Y1 - Y0 ? c : makeDrawCanvas(W, Y1 - Y0);
        const g = cv.getContext('2d')!;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cv.width, cv.height);
        g.setTransform(S, 0, 0, S, m.e - X0, m.f - Y0);
        draw(g, wx0, wx1);
        this.cv = cv;
        this.S = S;
        this.e = m.e;
        this.f = m.f;
        this.x0 = X0;
        this.y0 = Y0;
        this.tag = tag;
        this.version++;
        r = 1;
        dx = X0;
        dy = Y0;
        ok = true;
      }
    }
    if (ok && this.cv) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      if (r === 1) ctx.drawImage(this.cv, dx, dy);
      else {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(this.cv, dx, dy, this.cv.width * r, this.cv.height * r);
      }
      ctx.restore();
      this.showing = true;
      this.drawn = { x: dx, y: dy, w: this.cv.width * r, h: this.cv.height * r };
      return;
    }
    draw(ctx, -m.e / S, (cw - m.e) / S);
  }

  /** where the band just shown lies on the screen (device px) */
  private drawn = { x: 0, y: 0, w: 0, h: 0 };

  /** the band as cached (for a layer made from it), and where it lies on the screen now (its size as drawn) */
  get image(): { cv: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null {
    return this.cv && this.showing ? { cv: this.cv, ...this.drawn } : null;
  }
}
