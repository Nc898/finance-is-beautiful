/**
 * The coast, painted in tiles (world units): each tile a cached canvas TILE_W wide at the device's scale for the
 * camera's closest framing, painted from the coast's plan (coastPlan.ts, harbors.ts) so neighbours meet without a
 * seam. Tiles are painted ahead in idle time as the view comes near them (a slice at a time, so a frame is never
 * held), and let go when far; a tile that is somehow wanted before it is ready is painted at once. The far hills
 * along the whole back of the coast are one low, soft canvas of their own (the rain hazes them).
 *
 * It also keeps the shore as painted (the land's alpha, coarse, in world units) for the sea's marks, which break on
 * it rather than slide under it, and the points along the rocks where the surf breaks.
 */
import { Rand, clamp } from '../../scene/prng';
import { tracePoly } from '../../scene/watercolor';
import { makeCanvas, makeDrawCanvas } from './cpu';
import { HORIZON } from './geom';
import { granulate } from './boatInk';
import { BACK_Y0, BACK_Y1, paintBack } from './coastBack';
import { gradeFill, type Pt } from './art';
import type { Coast } from './sea';
import { LAND_X0, LAND_X1, LAND_Y0, LAND_Y1, SHORE_MAX, landAt, rockAt, shoreY, topY } from './coastProfile';
import { alongGradient, bodyPoly, coastPlan, facePoly, type Mark } from './coastPlan';
import { PanCache } from './pan';
import { HARBOR_GEOM, basinPoly, prepareTowns, townMarks, worksMarks } from './harbors';
import { artKey, keepArt, loadArt } from './artCache';

export const TILE_W = 512;
const FAR_H = BACK_Y1 - BACK_Y0;
const TH = LAND_Y1 - LAND_Y0;
const I0 = Math.floor(LAND_X0 / TILE_W);
const I1 = Math.floor(LAND_X1 / TILE_W);
/** the shore mask's cell (world units) and extent */
const D = 2;
const MY0 = HORIZON;
const MW = Math.ceil((LAND_X1 - LAND_X0) / D);
const MH = Math.ceil((LAND_Y1 - MY0) / D);
const SOLID = 230;

const lee = (x: number): number => clamp((rockAt(x) - 0.72) / 0.25, 0, 1);

interface Tile {
  cv: HTMLCanvasElement;
  done: boolean;
  job: Generator<void, void, void> | null;
}

export class CoastLand implements Coast {
  private R = 1;
  private tiles = new Map<number, Tile>();
  private far: HTMLCanvasElement | null = null;
  private farTint: { cv: HTMLCanvasElement; key: string } | null = null;
  private farPan = new PanCache();
  private farStrip: { cv: HTMLCanvasElement; key: string } | null = null;
  private mask = new Uint8Array(MW * MH);
  private rows: (Float32Array | null)[] = new Array(MH).fill(null);
  private idleId = 0;
  private gen = 0;
  /** the surf's places along the rocks (world) */
  readonly surf: Pt[] = [];

  constructor() {
    const r = new Rand(6201);
    for (let x = LAND_X0; x < LAND_X1; x += r.range(18, 40)) {
      if (landAt(x) > 0.5 && rockAt(x) > 0.45) this.surf.push([x, shoreY(x) + 0.5]);
    }
  }

  /** set the device scale tiles are painted at (device px per world unit); a change lets every tile go */
  setRes(R: number): void {
    if (Math.abs(R - this.R) < 1e-3 && this.far) return;
    this.R = R;
    this.tiles.clear();
    this.far = null;
    this.farTint = null;
    this.gen++;
  }

  /** the ranges behind the coast: one soft canvas along its whole length (coastBack.ts) */
  async paintFar(tick: () => Promise<void>): Promise<void> {
    const q = Math.min(1.2, this.R * 0.6);
    const W = LAND_X1 - LAND_X0;
    const cv = makeCanvas(Math.ceil(W * q), Math.ceil(FAR_H * q));
    const g = cv.getContext('2d')!;
    g.setTransform(q, 0, 0, q, -LAND_X0 * q, -BACK_Y0 * q);
    await paintBack(g, tick);
    this.far = cv;
    this.farTint = null;
  }

  /** the far hills, and the rain's haze over them (the sky's own colour low down, at `haze`) */
  drawFar(ctx: CanvasRenderingContext2D, view: { x0: number; x1: number }, haze: number, hazeColor: string): void {
    // the hills as a band slid along (see pan.ts); the haze over it is the same band in the sky's colour
    this.farPan.run(ctx, BACK_Y0, BACK_Y1, '', (g, x0, x1) => this.drawFarRaw(g, { x0, x1 }, 0, ''));
    const img = this.farPan.image;
    if (!img) {
      this.drawFarRaw(ctx, view, haze, hazeColor);
      return;
    }
    if (haze <= 0.02) return;
    hazeColor = hazeColor.replace(/\d+/g, (v) => String(Math.min(255, Math.round(Number(v) / 4) * 4)));
    const key = `${this.farPan.version}|${hazeColor}`;
    if (!this.farStrip || this.farStrip.key !== key) {
      const cv = this.farStrip?.cv ?? makeDrawCanvas(img.cv.width, img.cv.height);
      if (cv.width !== img.cv.width || cv.height !== img.cv.height) {
        cv.width = img.cv.width;
        cv.height = img.cv.height;
      }
      const g = cv.getContext('2d')!;
      g.globalCompositeOperation = 'copy';
      g.drawImage(img.cv, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = hazeColor;
      g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
      this.farStrip = { cv, key };
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = haze;
    ctx.drawImage(this.farStrip.cv, img.x, img.y, img.w, img.h);
    ctx.restore();
  }

  /** the far hills painted straight onto a context (world transform set) */
  private drawFarRaw(ctx: CanvasRenderingContext2D, view: { x0: number; x1: number }, haze: number, hazeColor: string): void {
    const f = this.far;
    if (!f) return;
    const W = LAND_X1 - LAND_X0;
    const sx = f.width / W;
    const a = Math.max(LAND_X0, view.x0);
    const b = Math.min(LAND_X1, view.x1);
    if (b <= a) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    const src = (img: HTMLCanvasElement) => ctx.drawImage(img, (a - LAND_X0) * sx, 0, (b - a) * sx, img.height, a, BACK_Y0, b - a, FAR_H);
    src(f);
    if (haze > 0.02) {
      // (the colour in steps of 4: a slow change of the sky does not repaint the tint every frame)
      hazeColor = hazeColor.replace(/\d+/g, (v) => String(Math.min(255, Math.round(Number(v) / 4) * 4)));
      if (!this.farTint || this.farTint.key !== hazeColor) {
        const cv = this.farTint?.cv ?? makeCanvas(f.width, f.height);
        const g = cv.getContext('2d')!;
        g.globalCompositeOperation = 'copy';
        g.drawImage(f, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = hazeColor;
        g.fillRect(0, 0, cv.width, cv.height);
        this.farTint = { cv, key: hazeColor };
      }
      ctx.globalAlpha = haze;
      src(this.farTint.cv);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------------------------------------------------------------- tiles */

  private *paintJob(i: number, cv: HTMLCanvasElement): Generator<void, void, void> {
    const R = this.R;
    const g = cv.getContext('2d')!;
    const tx0 = i * TILE_W;
    const tx1 = tx0 + TILE_W;
    g.setTransform(R, 0, 0, R, -tx0 * R, -LAND_Y0 * R);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    // (the canvas keeps its drawing queued and rasterises it all at the first read back, a few hundred ms at once: so each
    // slice ends with a one-pixel read, which settles just what that slice drew, and no slice is longer than its own work)
    const settle = (): void => {
      g.getImageData(0, 0, 1, 1);
    };
    const hold = function* (): Generator<void, void, void> {
      g.getImageData(0, 0, 1, 1);
      yield;
    };
    const a = tx0 - 8;
    const b = tx1 + 8;
    const plan = coastPlan();
    const hits = (m: Mark): boolean => m.x1 > tx0 - 1 && m.x0 < tx1 + 1;
    // the land's body: the coast's one gradient (as home's hill), the lee shore and the headland darker and peatier
    const body = bodyPoly(a, b);
    gradeFill(g, body, 0, 90, 0, 556, [
      [0, '#9DA67A', 0.98],
      [0.25, '#9EA070', 0.98],
      [0.55, '#8E945C', 0.98],
      [0.8, '#78844E', 0.98],
      [1, '#687446', 0.98],
    ]);
    yield* hold();
    g.fillStyle = alongGradient(g, a, b, (x) => ['#2E3632', 0.34 * lee(x) + 0.12 * clamp((rockAt(x) - 0.5) / 0.3, 0, 1)]);
    tracePoly(g, body);
    g.fill();
    yield* hold();
    // every mark stays on the land it belongs to (a little over the skyline for the tufts, a little below the shore
    // for the rocks and foam): none strays over the water where the land runs out
    const keep: number[] = [];
    for (let x = a; x <= b + 0.1; x += 4) keep.push(x, shoreY(x) - topY(x) < 3 ? shoreY(x) + 8 : topY(x) - 5);
    // (down to the reefs' and the stacks' feet, where the lanes' water begins)
    for (let x = b; x >= a - 0.1; x -= 4) keep.push(x, Math.max(shoreY(x) + 8, SHORE_MAX + 6));
    g.save();
    tracePoly(g, keep);
    g.clip();
    // (a mark is settled as it is painted, and the slice ends once enough has been: so a slice is a few ms, never one
    // mark more than its own, whatever it cost to plan and to raster)
    let acc = 0;
    for (const m of plan.land) {
      if (!hits(m)) continue;
      const t0 = performance.now();
      m.paint(g);
      settle();
      acc += performance.now() - t0;
      if (acc > 3) {
        acc = 0;
        yield;
      }
    }
    // (a town is a long job: each on its own slice)
    for (const m of townMarks()) {
      if (!hits(m)) continue;
      yield* hold();
      m.paint(g);
      yield* hold();
    }
    // the cliff's dark face behind its buttresses (so no paper shows between them)
    const face = facePoly(a, b);
    gradeFill(g, face, 0, 400, 0, 556, [
      [0, '#9A9280', 0.98],
      [0.55, '#7A7870', 0.98],
      [1, '#4E5658', 0.98],
    ]);
    g.fillStyle = alongGradient(g, a, b, (x) => ['#22282C', 0.45 * lee(x)]);
    tracePoly(g, face);
    g.fill();
    yield* hold();
    for (const m of plan.foot) {
      if (!hits(m)) continue;
      const t0 = performance.now();
      m.paint(g);
      settle();
      acc += performance.now() - t0;
      if (acc > 3) {
        acc = 0;
        yield;
      }
    }
    g.restore();
    // the harbors: the basin cut out of the land, then the walls, the lights and the boards over it
    g.save();
    g.globalCompositeOperation = 'destination-out';
    for (const h of HARBOR_GEOM) {
      if (h.bw0 > tx1 + 40 || h.arm1 < tx0 - 40) continue;
      g.fillStyle = '#000';
      tracePoly(g, basinPoly(h));
      g.fill();
    }
    g.restore();
    for (const m of worksMarks()) {
      if (!hits(m)) continue;
      m.paint(g);
      yield* hold();
    }
    // the paper's grain in the paint (it lets a little of what is behind breathe through), a band at a time
    const band = 96;
    for (let y = 0; y < cv.height; y += band) {
      granulate(cv, 23 + i + y, R, 0.7, [0, y, cv.width, Math.min(band, cv.height - y)]);
      yield* hold();
    }
  }

  private tile(i: number): Tile {
    let t = this.tiles.get(i);
    if (!t) {
      const cv = makeCanvas(Math.ceil(TILE_W * this.R), Math.ceil(TH * this.R));
      t = { cv, done: false, job: null };
      t.job = this.paintJob(i, cv);
      this.tiles.set(i, t);
    }
    return t;
  }

  private finish(i: number, t: Tile): void {
    if (t.done) return;
    while (t.job && !t.job.next().done) {
      /* paint on */
    }
    t.job = null;
    t.done = true;
    this.toMask(t.cv, i * TILE_W, LAND_Y0, TILE_W, TH);
  }

  /**
   * Paint every tile over [x0, x1] now (at load, behind the loading screen), yielding between slices. The far hills and
   * the tiles kept from an earlier visit at this size are restored instead (artCache.ts), and what is painted fresh is
   * kept for the next.
   */
  async prepare(x0: number, x1: number, tick: () => Promise<void>, alive: () => boolean): Promise<void> {
    const T0 = performance.now();
    const lap = (name: string): void => {
      if (import.meta.env.DEV) console.debug(`storm coast ${name}: ${Math.round(performance.now() - T0)} ms`);
    };
    const R = this.R;
    const i0 = Math.max(I0, Math.floor(x0 / TILE_W));
    const i1 = Math.min(I1, Math.floor(x1 / TILE_W));
    const farKey = artKey('coast-far', R);
    const tileKey = (i: number): string => artKey(`coast-tile-${i}`, R);
    const keys: string[] = [];
    if (!this.far) keys.push(farKey);
    for (let i = i0; i <= i1; i++) if (!this.tiles.get(i)?.done) keys.push(tileKey(i));
    const kept = await loadArt<null>(keys);
    if (!alive()) return;
    lap('kept copies read');
    if (!this.far) {
      const cv = kept.get(farKey)?.canvases[0];
      if (cv) this.far = cv;
      else {
        await this.paintFar(tick);
        if (this.far) keepArt(farKey, null, [this.far]);
      }
    }
    lap('far hills');
    for (let i = i0; i <= i1; i++) {
      const cv = kept.get(tileKey(i))?.canvases[0];
      if (cv && !this.tiles.get(i)?.done) {
        const t: Tile = { cv, done: false, job: null };
        this.tiles.set(i, t);
        this.finish(i, t);
      }
    }
    // (the towns even when every tile here is kept: their chimneys are the harbors' smoke, and the tiles painted later
    // copy them)
    await prepareTowns(R, tick);
    lap('towns');
    for (let i = i0; i <= i1; i++) {
      if (this.tiles.get(i)?.done) continue;
      const t = this.tile(i);
      while (t.job) {
        const r = t.job.next();
        if (r.done) {
          t.job = null;
          break;
        }
        await tick();
        if (!alive()) return;
      }
      this.finish(i, t);
      keepArt(tileKey(i), null, [t.cv]);
    }
    lap('tiles');
  }

  /**
   * Keep the tiles near the view painted (ahead, in idle time, nearest first) and let the far ones go. `reach` is how
   * far either side of the view to keep ready (world units).
   */
  schedule(view: { x0: number; x1: number }, reach: number): void {
    const want: number[] = [];
    // (a little further than asked, so a big move of the camera finds its tiles ready)
    reach = Math.max(reach, 1500);
    const lo = Math.max(I0, Math.floor((view.x0 - reach) / TILE_W));
    const hi = Math.min(I1, Math.floor((view.x1 + reach) / TILE_W));
    const mid = (view.x0 + view.x1) / 2;
    for (let i = lo; i <= hi; i++) if (!this.tiles.get(i)?.done) want.push(i);
    want.sort((p, q) => Math.abs((p + 0.5) * TILE_W - mid) - Math.abs((q + 0.5) * TILE_W - mid));
    // let go of tiles well beyond the reach (keeping a generous band, so a turn back finds them)
    const far = reach * 2 + (view.x1 - view.x0);
    for (const [i, t] of this.tiles) {
      const c = (i + 0.5) * TILE_W;
      if (Math.abs(c - mid) > far + TILE_W && this.tiles.size > 10) {
        void t;
        this.tiles.delete(i);
      }
    }
    if (!want.length || this.idleId) return;
    const ric = (globalThis as unknown as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const gen = this.gen;
    const run = (d: { timeRemaining(): number }): void => {
      this.idleId = 0;
      if (gen !== this.gen) return;
      const i = want[0]!;
      const t = this.tile(i);
      // a slice of the job while the browser has time to spare
      while (t.job && d.timeRemaining() > 6) {
        if (t.job.next().done) t.job = null;
      }
      if (!t.job) this.finish(i, t);
      this.schedule(view, reach);
    };
    if (ric) this.idleId = ric(run, { timeout: 400 });
    else this.idleId = window.setTimeout(() => run({ timeRemaining: () => 8 }), 30) as unknown as number;
  }

  /**
   * Paint the tiles over the view that are not ready (about `ms` milliseconds of the job in all). Returns how many are
   * still missing, so the scene can hold the last frame's coast until they are done rather than show one half painted.
   */
  pump(view: { x0: number; x1: number }, ms: number): number {
    let missing = 0;
    const end = performance.now() + ms;
    for (let i = Math.max(I0, Math.floor(view.x0 / TILE_W)); i <= Math.min(I1, Math.floor(view.x1 / TILE_W)); i++) {
      const t = this.tile(i);
      if (t.done) continue;
      while (t.job && performance.now() < end) {
        if (t.job.next().done) t.job = null;
      }
      if (!t.job) this.finish(i, t);
      else missing++;
    }
    return missing;
  }

  /** the tiles over the view (world transform set); a tile not ready yet is painted on as the frames go (it should not happen) */
  draw(ctx: CanvasRenderingContext2D, view: { x0: number; x1: number; y0: number; y1: number }): void {
    if (view.y0 > LAND_Y1 || view.y1 < LAND_Y0) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    // each tile on whole device pixels, its edges rounded the same way as its neighbour's (no hairline between them)
    const m = ctx.getTransform();
    const Y0 = Math.round(m.d * LAND_Y0 + m.f);
    const Y1 = Math.round(m.d * LAND_Y1 + m.f);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let budget = 6;
    for (let i = Math.max(I0, Math.floor(view.x0 / TILE_W)); i <= Math.min(I1, Math.floor(view.x1 / TILE_W)); i++) {
      const t = this.tile(i);
      if (!t.done) {
        // a tile wanted before it is ready (the view jumped, or was scrubbed): painted a few ms a frame, what is done so far
        // shown, never one frame held for the whole of it
        const t0 = performance.now();
        while (t.job && performance.now() - t0 < Math.max(0, budget)) {
          if (t.job.next().done) t.job = null;
        }
        budget -= performance.now() - t0;
        if (!t.job) this.finish(i, t);
      }
      const X0 = Math.round(m.a * i * TILE_W + m.e);
      const X1 = Math.round(m.a * (i + 1) * TILE_W + m.e);
      ctx.drawImage(t.cv, X0, Y0, X1 - X0, Y1 - Y0);
    }
    ctx.restore();
  }

  /** is every tile over the world x range painted (so a band showing them can be kept) */
  allDone(x0: number, x1: number): boolean {
    for (let i = Math.max(I0, Math.floor(x0 / TILE_W)); i <= Math.min(I1, Math.floor(x1 / TILE_W)); i++) if (!this.tiles.get(i)?.done) return false;
    return true;
  }

  /** how many tiles are painted (for the harness) */
  get painted(): number {
    let n = 0;
    for (const t of this.tiles.values()) if (t.done) n++;
    return n;
  }

  /* ---------------------------------------------------------------- the shore, for the sea's marks */

  /** fold a painted canvas covering the world rect (x, y, w, h) into the shore mask (its alpha, coarse) */
  toMask(cv: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
    const c0 = Math.max(0, Math.floor((x - LAND_X0) / D));
    const c1 = Math.min(MW, Math.ceil((x + w - LAND_X0) / D));
    const r0 = Math.max(0, Math.floor((y - MY0) / D));
    const r1 = Math.min(MH, Math.ceil((y + h - MY0) / D));
    if (c1 <= c0 || r1 <= r0) return;
    const sw = c1 - c0;
    const sh = r1 - r0;
    const tmp = makeCanvas(sw, sh);
    const g = tmp.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'medium';
    // the source rect matching the cells
    const kx = cv.width / w;
    const ky = cv.height / h;
    const wx0 = LAND_X0 + c0 * D;
    const wy0 = MY0 + r0 * D;
    g.drawImage(cv, (wx0 - x) * kx, (wy0 - y) * ky, sw * D * kx, sh * D * ky, 0, 0, sw, sh);
    const px = g.getImageData(0, 0, sw, sh).data;
    for (let r = 0; r < sh; r++) {
      for (let c = 0; c < sw; c++) {
        const a = px[(r * sw + c) * 4 + 3]!;
        const k = (r0 + r) * MW + c0 + c;
        if (a > this.mask[k]!) this.mask[k] = a;
      }
      this.rows[r0 + r] = null;
    }
  }

  /** the open water along a row: [x0, x1, ...] in world x; an end at ±Infinity is the course's end, not a shore */
  runs(y: number): Float32Array | null {
    const r = Math.floor((y - MY0) / D);
    if (r < 0 || r >= MH) return null;
    const cached = this.rows[r];
    if (cached) return cached;
    const out: number[] = [];
    let open = -1;
    const base = r * MW;
    for (let c = 0; c <= MW; c++) {
      const water = c < MW && this.mask[base + c]! < SOLID;
      if (water && open < 0) open = c;
      else if (!water && open >= 0) {
        out.push(open === 0 ? -Infinity : LAND_X0 + open * D, c === MW ? Infinity : LAND_X0 + c * D);
        open = -1;
      }
    }
    const f = new Float32Array(out);
    this.rows[r] = f;
    return f;
  }
}

