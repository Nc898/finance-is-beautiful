/**
 * The worker's side of ahead.ts: it paints what it is asked for and hands the pixels back. The painting code is the
 * demos' own, which makes its canvases with document.createElement; there is no document in a worker, so it gets one
 * that can only make canvases. They are kept in ordinary memory: the paper grain reads them back, and several workers
 * painting through one graphics card would queue for it.
 */
export interface Request {
  name: string;
  args: unknown[];
}
export interface Reply {
  /** the first message: the worker has started */
  up?: true;
  value?: unknown;
  /** there are no pictures in it: it is as the page wants it */
  plain?: boolean;
  error?: string;
}

/** the value with every canvas in it as a bitmap, and the bitmaps, to be handed over without copying */
function pack(v: unknown): { value: unknown; bitmaps: ImageBitmap[] } {
  const bitmaps: ImageBitmap[] = [];
  const seen = new Map<object, unknown>();
  const walk = (x: unknown): unknown => {
    if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
    const s = seen.get(x);
    if (s !== undefined) return s;
    if (x instanceof OffscreenCanvas) {
      const b = x.transferToImageBitmap();
      bitmaps.push(b);
      seen.set(x, b);
      return b;
    }
    const o: Record<string, unknown> | unknown[] = Array.isArray(x) ? [] : {};
    seen.set(x, o);
    for (const [k, y] of Object.entries(x)) (o as Record<string, unknown>)[k] = walk(y);
    return o;
  };
  return { value: walk(v), bitmaps };
}

function canvasesOnly(): unknown {
  return {
    createElement(tag: string): OffscreenCanvas {
      if (tag !== 'canvas') throw new Error(`a worker cannot make a <${tag}>`);
      const cv = new OffscreenCanvas(1, 1);
      const get = cv.getContext.bind(cv) as (t: string, o?: object) => unknown;
      cv.getContext = ((t: string, o?: object) => get(t, { ...o, willReadFrequently: true })) as typeof cv.getContext;
      return cv;
    },
  };
}

/** answer the page's requests, in order, with these paintings */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serve(paints: Record<string, (...args: any[]) => unknown>): void {
  const me = globalThis as unknown as { document?: unknown; onmessage: ((e: MessageEvent<Request>) => void) | null; postMessage(m: Reply, t: Transferable[]): void };
  me.document ??= canvasesOnly();
  const answer = async ({ name, args }: Request): Promise<void> => {
    try {
      const paint = paints[name];
      if (!paint) throw new Error('not one this worker paints');
      const { value, bitmaps } = pack(await paint(...args));
      me.postMessage({ value, plain: bitmaps.length === 0 }, bitmaps);
    } catch (err) {
      me.postMessage({ error: String(err) }, []);
    }
  };
  let last = Promise.resolve();
  me.onmessage = (e) => {
    last = last.then(() => answer(e.data));
  };
  me.postMessage({ up: true }, []);
}
