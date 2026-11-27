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
