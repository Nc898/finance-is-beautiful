import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** a worker in this thread: it answers in order, a turn of the event loop later, unless told to fail or stay silent */
type Mode = 'well' | 'dies' | 'silent' | 'throws';
let mode: Mode = 'well';
let hired: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  asked: string[] = [];
  gone = false;
  constructor() {
    hired.push(this);
    if (mode === 'dies') setTimeout(() => this.onerror?.({ message: 'no such file' }));
    else if (mode !== 'silent') this.say({ up: true });
  }
  private say(data: unknown): void {
    setTimeout(() => !this.gone && this.onmessage?.({ data }));
  }
  postMessage(m: { name: string; args: unknown[] }): void {
    this.asked.push(m.name);
    if (mode === 'throws') this.say({ error: 'out of paint' });
    else if (mode === 'well') this.say({ value: `worker:${m.name}:${m.args.join()}`, plain: true });
  }
  terminate(): void {
    this.gone = true;
  }
}

const here: string[] = [];
const paint = (n: number): string => {
  here.push(`page:${n}`);
  return `page:p:${n}`;
};
const tick = (): Promise<void> => new Promise((r) => setTimeout(r));
const load = async () => {
  vi.resetModules();
  return import('../../src/shared/paint/ahead');
};
const hire = (): Worker => new FakeWorker() as unknown as Worker;

beforeEach(() => {
  mode = 'well';
  hired = [];
  here.length = 0;
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('painting on the spare cores', () => {
  it('gives the page what the workers painted, each once', async () => {
    const A = await load();
    A.beginPainting(hire);
    const mine = A.ahead([1, 2, 3].map((n) => A.job('p', paint, n)), 8);
    await Promise.all(mine.map((o) => o.settled));
    expect([1, 2, 3].map((n) => A.made('p', paint, n))).toEqual(['worker:p:1', 'worker:p:2', 'worker:p:3']);
    expect(here).toEqual([]);
    expect(A.made('p', paint, 1)).toBe('page:p:1');
  });

  it('keeps a core for the page, and never starts more workers than there are paintings', async () => {
    const A = await load();
    expect([undefined, 1, 2, 4, 20].map(A.crewSize)).toEqual([2, 1, 1, 3, 4]);
    A.beginPainting(hire);
    A.ahead([A.job('p', paint, 1), A.job('p', paint, 2)], 20);
    expect(hired.length).toBeLessThanOrEqual(2);
    A.ahead(Array.from({ length: 60 }, (_, n) => A.job('p', paint, 10 + n)), 20);
    expect(hired.length).toBe(4);
  });

  it('gives a worker with a landscape nothing else', async () => {
    const A = await load();
    A.beginPainting(hire);
    const mine = A.ahead([A.longJob('land', paint, 0), ...[1, 2, 3, 4].map((n) => A.job('p', paint, n))], 3);
    await Promise.all(mine.map((o) => o.settled));
    const painter = hired.find((w) => w.asked.includes('land'))!;
    expect(painter.asked[0]).toBe('land');
    expect(hired.length).toBe(2);
  });

  it('paints here what no worker has started, without painting anything twice', async () => {
    const A = await load();
    A.beginPainting(hire);
    const mine = A.ahead(Array.from({ length: 30 }, (_, n) => A.job('p', paint, n)), 2);
    await A.finish(mine, tick);
    const got = Array.from({ length: 30 }, (_, n) => A.made('p', paint, n));
    expect(got.every((v, n) => v === `worker:p:${n}` || v === `page:p:${n}`)).toBe(true);
    expect(new Set(here).size).toBe(here.length);
    expect(got.filter((v) => v.startsWith('page')).length).toBe(here.length);
  });

  it('`soon` waits for a worker that is at it', async () => {
    const A = await load();
    A.beginPainting(hire);
    A.ahead([A.longJob('land', paint, 7)], 4);
    await tick();
    expect(await A.soon('land', paint, 7)).toBe('worker:land:7');
  });
});

describe('without help the page paints everything itself', () => {
  const all = async (A: Awaited<ReturnType<typeof load>>): Promise<string[]> => {
    A.beginPainting(hire);
    const mine = A.ahead([A.longJob('land', paint, 0), A.job('p', paint, 1), A.job('p', paint, 2)], 4);
    const land = await A.soon('land', paint, 0);
    await A.finish(mine, tick);
    return [land, A.made('p', paint, 1), A.made('p', paint, 2)];
  };
  const own = ['page:p:0', 'page:p:1', 'page:p:2'];

  it('in a browser without workers', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(await all(await load())).toEqual(own);
  });
  it('in a browser whose workers cannot paint', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    expect(await all(await load())).toEqual(own);
    expect(hired.length).toBe(0);
  });
  it('when the worker does not load', async () => {
    mode = 'dies';
    expect(await all(await load())).toEqual(own);
  });
  it('when a painting fails in the worker', async () => {
    mode = 'throws';
    expect(await all(await load())).toEqual(own);
  });
  it('when the worker says nothing', async () => {
    mode = 'silent';
    vi.useFakeTimers();
    const got = all(await load());
    await vi.advanceTimersByTimeAsync(40000);
    expect(await got).toEqual(own);
  });
});

describe('a build at another size', () => {
  it('drops what the last one still had waiting, and stops a landscape nobody wants', async () => {
    const A = await load();
    mode = 'silent';
    A.beginPainting(hire);
    const old = A.ahead([A.longJob('land', paint, 1), ...Array.from({ length: 20 }, (_, n) => A.job('p', paint, 100 + n))], 2);
    const first = hired[0]!;
    first.onmessage!({ data: { up: true } });
    mode = 'well';
    A.beginPainting(hire);
    const now = A.ahead([A.longJob('land', paint, 2)], 2);
    await Promise.all([...old, ...now].map((o) => o.settled));
    expect(first.gone).toBe(true);
    expect(old.every((o) => o.state === 'failed')).toBe(true);
    expect(await A.soon('land', paint, 2)).toBe('worker:land:2');
  });

  it('keeps a painting both builds ask for', async () => {
    const A = await load();
    A.beginPainting(hire);
    const [a] = A.ahead([A.job('p', paint, 5)], 2);
    A.beginPainting(hire);
    const [b] = A.ahead([A.job('p', paint, 5)], 2);
    await Promise.all([a!.settled, b!.settled]);
    expect(A.made('p', paint, 5)).toBe('worker:p:5');
  });
});
