/**
 * The scene's painted canvases (tiles, sprites, caches) are made here. They are painted once (or now and then) and
 * read back (paper grain, the shore's mask), then drawn each frame: so they live in memory the CPU can read, not on
 * the GPU, where every read back stalls the pipeline (it made the load take twice as long with a GPU as without).
 * The first getContext call fixes this, so it is made here; the page's own canvas stays on the GPU.
 */
export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

/**
 * A canvas that is only ever drawn, never read back: the per-frame caches (the panned bands, the haze strip, the boats'
 * bodies, the smoke strips). It stays on the GPU, so drawing it each frame is a texture draw. (Drawn from memory the
 * CPU can read, as makeCanvas's are, it is uploaded to the GPU again at every draw: with the caches made that way the
 * page ran at half the frame rate with a GPU.)
 */
export function makeDrawCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  onGpu.add(c);
  return c;
}

/** the canvases made by makeDrawCanvas (a return visit's copy of one is put back on the GPU: artCache.ts) */
export const onGpu = new WeakSet<HTMLCanvasElement>();

/**
 * A finished painting, copied once to a canvas the GPU keeps, for drawing every frame. A makeCanvas painting drawn into
 * the page's canvas is uploaded to the GPU again at each draw: at 2x (a dense screen) the sky's clouds, the waves, the
 * sea's marks and the veil came to about 12 million pixels a frame that way, and the page ran at about 23 fps
 * (2026-11-30, the owner: "wave frame rate needs to be worked on during movement"). Only for paintings that are
 * never painted on or read back again.
 */
export function toGpu(c: HTMLCanvasElement): HTMLCanvasElement {
  const g = makeDrawCanvas(c.width, c.height);
  g.getContext('2d')!.drawImage(c, 0, 0);
  return g;
}

/** toGpu for each level of a finished sprite (boatArt's Part: { lv, ... }) */
export function partToGpu<T extends { lv: HTMLCanvasElement[] }>(p: T): T {
  return { ...p, lv: p.lv.map(toGpu) };
}
