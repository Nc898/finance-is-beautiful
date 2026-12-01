/**
 * A return visit's copy of the scene's slowest paintings (the home port, the coast), kept in the visitor's own browser
 * (IndexedDB; nothing is sent anywhere), so the second visit restores them instead of painting them again. What is kept
 * is the canvases' exact pixels, gzipped, with the plain data painted alongside them (where the chimneys stand, and so
 * on). Each copy is keyed to the site's source (vite.config.ts hashes it into __STORM_ART__: any change to the code
 * paints fresh, and the old copies are cleared) and to the size it was painted at. Everything here is best effort: a
 * copy that cannot be read, or a browser that keeps nothing (a private window), is painted as usual. The copies are
 * written after the page shows, in idle time. Off in development, where the code changes under it (localStorage
 * 'storm-art-cache' = '1' turns it on, for testing). (2026-11-30, the owner: "Cache for return visits")
 */
import { makeCanvas } from './cpu';

declare const __STORM_ART__: string;

const DB = 'fib-storm-art';
const STORE = 'art';
const VERSION = typeof __STORM_ART__ === 'string' ? __STORM_ART__ : 'dev';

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

/** the copies kept under these keys (a key with none, or with one from other code, is left out) */
export async function loadArt<M>(keys: string[]): Promise<Map<string, Restored<M>>> {
  const out = new Map<string, Restored<M>>();
  if (!keys.length || !artCacheOn()) return out;
  try {
    const db = await within(open(), 3000);
    if (!db) return out;
    const recs = await within(
      new Promise<(Entry | undefined)[]>((res, rej) => {
        const tx = db.transaction(STORE, 'readonly');
        const st = tx.objectStore(STORE);
        const got: (Entry | undefined)[] = new Array(keys.length);
        keys.forEach((k, j) => {
          const rq = st.get(k);
          rq.onsuccess = () => (got[j] = rq.result as Entry | undefined);
        });
        tx.oncomplete = () => res(got);
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      }),
      4000,
    );
    if (!recs) return out;
    await Promise.all(
      recs.map(async (r) => {
        if (!r || r.ver !== VERSION) return;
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
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const cs = new CompressionStream('gzip');
  const out = new Response(cs.readable).blob();
  const wr = cs.writable.getWriter();
  const band = Math.max(8, Math.floor(400_000 / Math.max(1, w * 4)));
  for (let y = 0; y < h; y += band) {
    const bh = Math.min(band, h - y);
    const px = g.getImageData(0, y, w, bh).data;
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
