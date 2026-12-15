/**
 * A return visit's copy of the scene's paintings (the home port, the coast, the sea and sky, the boats and the ship, the
 * fishermen and their gear), kept in the visitor's own browser
 * (IndexedDB; nothing is sent anywhere), so the second visit restores them instead of painting them again. What is kept
 * is the canvases' exact pixels, gzipped, with the plain data painted alongside them (where the chimneys stand, and so
 * on). Each copy is keyed to the site's source (vite.config.ts hashes it into __STORM_ART__: any change to the code
 * paints fresh, and the old copies are cleared) and to the size it was painted at. Everything here is best effort: a
 * copy that cannot be read, or a browser that keeps nothing (a private window), is painted as usual. The copies are
 * written after the page shows, in idle time. Off in development, where the code changes under it (localStorage
 * 'storm-art-cache' = '1' turns it on, for testing). (2026-11-30, the owner: "Cache for return visits")
 */
import { LANG } from '../../i18n';
import { makeCanvas, onGpu, toGpu } from './cpu';

declare const __STORM_ART__: string;

const DB = 'fib-storm-art';
const STORE = 'art';
/** (the paintings carry words, on the boards, the shopfronts and the sterns: a language keeps its own) */
const VERSION = `${typeof __STORM_ART__ === 'string' ? __STORM_ART__ : 'dev'}${LANG === 'en' ? '' : `-${LANG}`}`;

interface Entry {
  key: string;
  ver: string;
  meta: unknown;
  imgs: { w: number; h: number; data: Blob }[];
}

export interface Restored<M> {
  meta: M;
  canvases: HTMLCanvasElement[];
}

/** is the cache in use here */
export function artCacheOn(): boolean {
  if (typeof indexedDB === 'undefined' || typeof CompressionStream === 'undefined') return false;
  if (!import.meta.env.DEV) return true;
  try {
    return localStorage.getItem('storm-art-cache') === '1';
  } catch {
    return false;
  }
}

/** a key for a painting at a size (device px per world unit) */
export function artKey(name: string, R: number): string {
  return `${name}@${R.toFixed(4)}`;
}

let dbp: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  dbp ??= new Promise<IDBDatabase | null>((res) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'key' });
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbp;
}

/** a promise, or null after `ms` (a store that never answers is not waited on) */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((res) => setTimeout(() => res(null), ms))]);
}

/**
 * Every copy kept for this code, read once per page (one read of the store: the pixels themselves stay in it until a
 * copy is unpacked, which loadArt does). Null when the store cannot be read.
 */
let shelf: Promise<Map<string, Entry> | null> | null = null;
function kept(): Promise<Map<string, Entry> | null> {
  shelf ??= (async (): Promise<Map<string, Entry> | null> => {
    const db = await within(open(), 3000);
    if (!db) return null;
    const all = await within(
      new Promise<Entry[]>((res, rej) => {
        const rq = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        rq.onsuccess = () => res(rq.result as Entry[]);
        rq.onerror = () => rej(rq.error);
      }),
      4000,
    );
    if (!all) return null;
    return new Map(all.filter((e) => e.ver === VERSION).map((e) => [e.key, e]));
  })().catch(() => null);
  return shelf;
}

/** in development, the keys not restored (localStorage 'storm-art-cache-skip', a pattern): for finding which copy differs */
function skipped(key: string): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    const p = localStorage.getItem('storm-art-cache-skip');
    return !!p && new RegExp(p).test(key);
  } catch {
    return false;
  }
}

/** the copies kept under these keys (a key with none, or with one from other code, is left out) */
export async function loadArt<M>(keys: string[]): Promise<Map<string, Restored<M>>> {
  const out = new Map<string, Restored<M>>();
  if (!keys.length || !artCacheOn()) return out;
  try {
    const all = await kept();
    if (!all) return out;
    await Promise.all(
      keys.map(async (k) => {
        const r = all.get(k);
        if (!r || skipped(k)) return;
        const canvases: HTMLCanvasElement[] = [];
        for (const im of r.imgs) {
          const buf = await new Response(im.data.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
          if (buf.byteLength !== im.w * im.h * 4) return;
          const cv = makeCanvas(im.w, im.h);
          cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(buf), im.w, im.h), 0, 0);
          canvases.push(cv);
        }
        out.set(r.key, { meta: r.meta as M, canvases });
      }),
    );
  } catch {
    /* painted as usual */
  }
  return out;
}

const queue: { key: string; meta: unknown; canvases: HTMLCanvasElement[] }[] = [];

/** keep these paintings for the next visit (written by flushArt, once the page shows) */
export function keepArt(key: string, meta: unknown, canvases: HTMLCanvasElement[]): void {
  if (!artCacheOn()) return;
  const j = queue.findIndex((e) => e.key === key);
  if (j >= 0) queue.splice(j, 1);
  // (the data as it is now: it is written later, and the scene may change its own copy meanwhile)
  queue.push({ key, meta: structuredClone(meta), canvases });
}

/* ---------------------------------------------------------------- whole sprite sets */

/** where a canvas stood in a packed value (its index among the value's canvases) */
const SLOT = '__keptCanvas';
interface Packed {
  shape: unknown;
  /** which of the canvases lived on the GPU (cpu.ts makeDrawCanvas): put back there on restoring */
  gpu: boolean[];
}

/**
 * Keep a painted value for the next visit: anything made of numbers, strings, booleans, arrays, plain objects and
 * canvases (a sprite set, a cloud and its sizes). Its shape is kept as it is now, the same canvas or object in two
 * places stays the same one; the canvases' pixels are read when the copies are written. A value holding anything else
 * (a function, a class's instance) is not kept.
 */
export function keepValue(key: string, value: unknown): void {
  if (!artCacheOn()) return;
  const canvases: HTMLCanvasElement[] = [];
  const gpu: boolean[] = [];
  const seen = new Map<object, unknown>();
  const walk = (x: unknown): unknown => {
    if (typeof x === 'function' || typeof x === 'symbol' || typeof x === 'bigint') throw new Error('a ' + typeof x);
    if (x === null || typeof x !== 'object') return x;
    const s = seen.get(x);
    if (s !== undefined) return s;
    if (x instanceof HTMLCanvasElement) {
      const ref = { [SLOT]: canvases.length };
      canvases.push(x);
      gpu.push(onGpu.has(x));
      seen.set(x, ref);
      return ref;
    }
    if (Array.isArray(x)) {
      const a: unknown[] = new Array(x.length);
      seen.set(x, a);
      for (let i = 0; i < x.length; i++) a[i] = walk(x[i]);
      return a;
    }
    const proto = Object.getPrototypeOf(x) as object | null;
    if (proto !== Object.prototype && proto !== null) throw new Error('a ' + ((x as object).constructor?.name ?? 'class'));
    const o: { [k: string]: unknown } = {};
    seen.set(x, o);
    for (const [k, v] of Object.entries(x)) o[k] = walk(v);
    return o;
  };
  try {
    const p: Packed = { shape: walk(value), gpu };
    keepArt(key, p, canvases);
  } catch (e) {
    if (import.meta.env.DEV) console.warn('storm art cache: ' + key + ' not kept (' + (e as Error).message + ')');
  }
}

/** a value kept by keepValue, as it was (its GPU canvases back on the GPU), or null to paint it */
export async function restoreValue<T>(key: string): Promise<T | null> {
  const got = (await loadArt<Packed>([key])).get(key);
  if (!got) return null;
  const { shape, gpu } = got.meta;
  const cvs = got.canvases.map((c, i) => (gpu[i] ? toGpu(c) : c));
  const seen = new Map<object, unknown>();
  const walk = (x: unknown): unknown => {
    if (x === null || typeof x !== 'object') return x;
    const s = seen.get(x);
    if (s !== undefined) return s;
    if (SLOT in x) {
      const c = cvs[(x as { [SLOT]: number })[SLOT]];
      if (!c) throw new Error('a canvas missing');
      seen.set(x, c);
      return c;
    }
    if (Array.isArray(x)) {
      const a: unknown[] = new Array(x.length);
      seen.set(x, a);
      for (let i = 0; i < x.length; i++) a[i] = walk(x[i]);
      return a;
    }
    const o: { [k: string]: unknown } = {};
    seen.set(x, o);
    for (const [k, v] of Object.entries(x)) o[k] = walk(v);
    return o;
  };
  try {
    return walk(shape) as T;
  } catch {
    return null;
  }
}

/** a painted value as kept from an earlier visit, or painted now (and kept for the next) */
export async function paintedOnce<T>(key: string, paint: () => T | Promise<T>): Promise<T> {
  const k = await restoreValue<T>(key);
  if (k !== null) return k;
  const v = await paint();
  if (v !== null && v !== undefined) keepValue(key, v);
  return v;
}

/** a moment between slices of the work, when the browser has one */
const idle = (): Promise<void> =>
  new Promise((res) => {
    const ric = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(() => res(), { timeout: 1000 });
    else setTimeout(res, 16);
  });

/**
 * A canvas's pixels, gzipped: read and compressed a band at a time between idle moments. (The compression runs on the
 * page's own thread: a whole home port at 2x, 26 MB, in one go held two frames for some 80 ms each as the page showed.)
 */
async function packed(cv: HTMLCanvasElement): Promise<Blob> {
  const { width: w, height: h } = cv;
  // a canvas on the GPU is copied out once (each read of it in bands would be a stall, and the browser may give up
  // keeping it on the GPU)
  let g: CanvasRenderingContext2D | null = null;
  const src = (): CanvasRenderingContext2D => {
    if (g) return g;
    if (onGpu.has(cv)) {
      const c = makeCanvas(w, h);
      g = c.getContext('2d')!;
      g.drawImage(cv, 0, 0);
    } else g = cv.getContext('2d', { willReadFrequently: true })!;
    return g;
  };
  const cs = new CompressionStream('gzip');
  const out = new Response(cs.readable).blob();
  const wr = cs.writable.getWriter();
  const band = Math.max(8, Math.floor(400_000 / Math.max(1, w * 4)));
  for (let y = 0; y < h; y += band) {
    const bh = Math.min(band, h - y);
    const px = src().getImageData(0, y, w, bh).data;
    await wr.write(new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
    await idle();
  }
  await wr.close();
  return out;
}

let flushing = false;
let pruned = false;

/** write what was kept, in idle time (and clear copies from other code, once) */
export async function flushArt(alive: () => boolean = () => true): Promise<void> {
  if (flushing || !artCacheOn()) return;
  flushing = true;
  try {
    const db = await within(open(), 3000);
    if (!db) return;
    if (!pruned) {
      pruned = true;
      await new Promise<void>((res) => {
        const tx = db.transaction(STORE, 'readwrite');
        const rq = tx.objectStore(STORE).openCursor();
        rq.onsuccess = () => {
          const c = rq.result;
          if (!c) return;
          if ((c.value as Entry).ver !== VERSION) c.delete();
          c.continue();
        };
        tx.oncomplete = () => res();
        tx.onerror = () => res();
        tx.onabort = () => res();
      });
    }
    while (queue.length && alive()) {
      const e = queue.shift()!;
      const imgs: Entry['imgs'] = [];
      for (const cv of e.canvases) {
        imgs.push({ w: cv.width, h: cv.height, data: await packed(cv) });
      }
      const rec: Entry = { key: e.key, ver: VERSION, meta: e.meta, imgs };
      await new Promise<void>((res) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(rec);
        tx.oncomplete = () => res();
        tx.onerror = () => res();
        tx.onabort = () => res();
      });
      await idle();
    }
  } catch {
    /* kept next time, perhaps */
  } finally {
    flushing = false;
  }
}
