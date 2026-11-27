/**
 * A band of the picture that does not move on its own (the sea's wash, the far hills, the coast and home port), painted
 * once into a canvas wider than the screen and then only slid along it: a pan is one copy on whole device pixels, where
 * painting the band again each frame meant resampling every tile and the town (the largest cost of a frame without a
 * GPU). It is painted again when the zoom has settled at a new scale, when the camera has slid out of the spare width,
 * or when something it shows changes (`tag`). While the zoom is moving (a new scale every frame) the band is painted
 * straight onto the screen as before, so a zoom never stalls on a rebuild.
 */
import { makeCanvas } from './cpu';

/** frames the scale must hold before a band is cached for it */
const SETTLE_FRAMES = 6;
/** spare width either side of the screen (device px) */
const SPARE = 640;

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
    let shift = 0;
    let ok = false;
    if (c && tag === this.tag && Math.abs(S - this.S) < S * 1e-6 && Math.abs(m.f - this.f) < 0.01) {
      shift = Math.round(m.e - this.e);
      ok = this.x0 + shift <= 0 && this.x0 + shift + c.width >= cw;
    }
    if (!ok && this.held >= SETTLE_FRAMES) {
      const Y0 = Math.max(0, Math.floor(S * wy0 + m.f));
      const Y1 = Math.min(ch, Math.ceil(S * wy1 + m.f));
      const X0 = -SPARE;
      const W = cw + 2 * SPARE;
      const wx0 = (X0 - m.e) / S;
      const wx1 = (X0 + W - m.e) / S;
      if (Y1 > Y0 && (!ready || ready(wx0, wx1))) {
        const cv = c && c.width === W && c.height === Y1 - Y0 ? c : makeCanvas(W, Y1 - Y0);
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
        shift = 0;
        ok = true;
      }
    }
    if (ok && this.cv) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.cv, this.x0 + shift, this.y0);
      ctx.restore();
      this.showing = true;
      this.shiftNow = shift;
      return;
    }
    draw(ctx, -m.e / S, (cw - m.e) / S);
  }

  /** the slide of the band just shown (device px), for a layer made from it */
  shiftNow = 0;

  /** the band as cached (for a layer made from it), and where it lies on the screen now */
  get image(): { cv: HTMLCanvasElement; x: number; y: number } | null {
    return this.cv && this.showing ? { cv: this.cv, x: this.x0 + this.shiftNow, y: this.y0 } : null;
  }
}
