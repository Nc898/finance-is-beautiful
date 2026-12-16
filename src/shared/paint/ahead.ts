/**
 * Painting on the computer's spare cores. A page paints on one thread, so while it paints the scenery the people wait.
 * A demo names the paintings that stand on their own (each is seeded, so the same arguments always give the same
 * strokes), asks for them `ahead` as it starts, and goes on with its scenery; workers (serve.ts) paint them and hand the
 * pixels back. Where the scene needs one:
 *   - `soon` gives the finished painting, waits for it if a worker is at it, or paints it here if none has started it;
 *   - `made` does the same without waiting, for code that cannot (`finish` what `ahead` gave before it).
 * So the page never stands idle while there is something left to paint, and a browser without workers, or with one that
 * fails, loads as it always did, only slower.
 *
 * A worker's canvas smooths edges a shade differently from the page's: the strokes are the same, a few edge pixels are
 * not. Nothing may depend on their being identical.
 */
import { letMessagesIn } from '../yieldTask';
import type { Reply, Request } from './serve';

export interface Job {
  /** takes as long as many others: its worker is given nothing else meanwhile */
  long?: boolean;
  name: string;
  args: unknown[];
  paint: () => unknown;
}

/** a painting to ask for: the name its worker knows it by, the function, and plain arguments */
export function job<A extends unknown[]>(name: string, paint: (...args: A) => unknown, ...args: A): Job {
  return { name, args, paint: () => paint(...args) };
}

/** a whole landscape to ask for: the worker that paints it does nothing else meanwhile. Ask for these first. */
export function longJob<A extends unknown[]>(name: string, paint: (...args: A) => unknown, ...args: A): Job {
  return { ...job(name, paint, ...args), long: true };
}

/** a worker that has not said it is up after this long will not be */
const START = 6000;
/** with a painting asked of a worker and no word from any for this long, the page paints what is left itself */
const SILENCE = 30000;
/** paintings given to a worker at a time: enough to last it through the page's longest steps, between which it answers */
const HAND = 8;
/** the workers are let go when there has been nothing to do for this long */
const LINGER = 1500;

/** how many workers to use: the page's own thread keeps a core, and more than four gain little */
export const crewSize = (cores: number | undefined): number => Math.max(1, Math.min(4, (cores ?? 3) - 1));

/** a worker's picture on an ordinary canvas, where the page's own paintings live */
function toCanvas(b: ImageBitmap): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = b.width;
  cv.height = b.height;
  cv.getContext('2d')!.drawImage(b, 0, 0);
  b.close();
  return cv;
}

/** the value with every bitmap in it on a canvas (one bitmap in two places stays one canvas) */
function unpack(v: unknown): unknown {
  const seen = new Map<object, unknown>();
  const walk = (x: unknown): unknown => {
    if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
    const s = seen.get(x);
    if (s !== undefined) return s;
    if (x instanceof ImageBitmap) {
      const c = toCanvas(x);
      seen.set(x, c);
      return c;
    }
    const o: Record<string, unknown> | unknown[] = Array.isArray(x) ? [] : {};
    seen.set(x, o);
    for (const [k, y] of Object.entries(x)) (o as Record<string, unknown>)[k] = walk(y);
    return o;
  };
  return walk(v);
}

export interface Order {
  key: string;
  job: Job;
  state: 'waiting' | 'painting' | 'done' | 'failed';
  /** asked for by an earlier build, and not (yet) by this one */
  old?: boolean;
  value?: unknown;
  settled: Promise<void>;
  settle: () => void;
}

const keyOf = (name: string, args: unknown[]): string => JSON.stringify([name, ...args]);
const orders = new Map<string, Order>();
let queue: Order[] = [];
interface Hired {
  w: Worker;
  hand: Order[];
  up: boolean;
}
let workers: Hired[] = [];
let hire: (() => Worker) | null = null;
let heard: ReturnType<typeof setTimeout> | undefined;
let linger: ReturnType<typeof setTimeout> | undefined;

const close = (o: Order, state: 'done' | 'failed', value?: unknown): void => {
  o.state = state;
  o.value = value;
  if (state === 'failed') orders.delete(o.key);
  o.settle();
};

function dismiss(): void {
  clearTimeout(heard);
  clearTimeout(linger);
  for (const { w } of workers) w.terminate();
  const left = [...workers.flatMap((x) => x.hand), ...queue];
  workers = [];
  queue = [];
  letMessagesIn(false);
  for (const o of left) close(o, 'failed');
}

/** the workers are no use here: the page paints the rest */
function giveUp(why: string): void {
  if (import.meta.env.DEV) console.warn(`painting ahead: ${why}`);
  hire = null;
  dismiss();
}

function feed(x: Hired): void {
  while (x.hand.length < HAND && !x.hand.some((o) => o.job.long) && !(queue[0]?.job.long && x.hand.length)) {
    const o = queue.shift();
    if (!o) break;
    o.state = 'painting';
    x.hand.push(o);
    x.w.postMessage({ name: o.job.name, args: o.job.args } satisfies Request);
  }
  clearTimeout(heard);
  clearTimeout(linger);
  const busy = workers.some((y) => y.hand.length > 0);
  letMessagesIn(busy);
  if (busy) heard = setTimeout(() => giveUp('no word from the workers'), workers.some((y) => y.up) ? SILENCE : START);
  else linger = setTimeout(dismiss, LINGER);
}

function start(cores: number | undefined): void {
  try {
    // a landscape at a size nobody wants any more is not worth finishing
    for (const x of workers.filter((y) => y.hand.some((o) => o.old && o.job.long))) {
      x.w.terminate();
      workers = workers.filter((y) => y !== x);
      for (const o of x.hand) close(o, 'failed');
    }
    while (hire && workers.length < Math.min(crewSize(cores), workers.length + queue.length)) {
      const x = { w: hire(), hand: [] as Order[], up: false };
      workers.push(x);
      x.w.onerror = (e) => giveUp(e.message || 'a worker did not start');
      x.w.onmessageerror = () => giveUp('a painting could not be handed over');
      x.w.onmessage = (e: MessageEvent<Reply>) => {
        x.up = true;
        if (e.data.up) {
          feed(x);
          return;
        }
        const o = x.hand.shift();
        if (!o) return;
        if (e.data.error === undefined) close(o, 'done', e.data.plain ? e.data.value : unpack(e.data.value));
        else {
          if (import.meta.env.DEV) console.warn(`painting ahead: ${o.job.name}: ${e.data.error}`);
          close(o, 'failed');
        }
        feed(x);
      };
      feed(x);
    }
    for (const x of workers) feed(x);
  } catch (e) {
    giveUp(String(e));
  }
}

/**
 * A scene starts to build: `by` starts one of its workers. What an earlier build (at another size) still had waiting is
 * dropped, and so is what it never collected.
 */
export function beginPainting(by: () => Worker): void {
  hire = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' ? null : by;
  for (const o of queue) close(o, 'failed');
  queue = [];
  for (const [k, o] of orders) {
    if (o.state === 'done') orders.delete(k);
    else o.old = true;
  }
}

/** Have these painted, the first ones first. What it returns is for `finish`. */
export function ahead(jobs: Job[], cores = typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency): Order[] {
  if (!hire) return [];
  const mine: Order[] = [];
  for (const j of jobs) {
    const key = keyOf(j.name, j.args);
    let o = orders.get(key);
    if (!o) {
      let settle = (): void => {};
      const settled = new Promise<void>((r) => (settle = r));
      o = { key, job: j, state: 'waiting', settled, settle };
      orders.set(key, o);
      queue.push(o);
    }
    o.old = false;
    mine.push(o);
  }
  start(cores);
  return mine;
}

/** a painting no worker has started: painted here */
function paintHere(o: Order): void {
  queue = queue.filter((x) => x !== o);
  close(o, 'done', o.job.paint());
}

/** wait for these, painting here whatever no worker has started; `tick` lets the browser breathe between two */
export async function finish(mine: Order[], tick: () => Promise<void>, alive: () => boolean = () => true): Promise<void> {
  // (from the end: the workers take from the front)
  for (let i = mine.length - 1; i >= 0; i--) {
    if (mine[i]!.state !== 'waiting') continue;
    paintHere(mine[i]!);
    await tick();
    if (!alive()) return;
  }
  await Promise.all(mine.map((o) => o.settled));
}

/** the painting, if it has been made ahead; otherwise painted now. Each is given out once: the scene keeps its own. */
export function made<A extends unknown[], R>(name: string, paint: (...args: A) => R, ...args: A): R {
  const key = keyOf(name, args);
  const o = orders.get(key);
  if (o?.state === 'done') {
    orders.delete(key);
    return o.value as R;
  }
  if (o?.state === 'waiting') {
    queue = queue.filter((x) => x !== o);
    close(o, 'failed');
  }
  return paint(...args);
}

/** made, waiting for a worker that is at it */
export async function soon<A extends unknown[], R>(name: string, paint: (...args: A) => R, ...args: A): Promise<Awaited<R>> {
  const o = orders.get(keyOf(name, args));
  if (o?.state === 'painting') await o.settled;
  return await made(name, paint, ...args);
}
