/**
 * The ghost sails (the spread made visible): in your lane, behind your convoy's boats, a pale wash sail and a hull line
 * at courseX(ghost.d) for each other portfolio of your size, nothing more (no ink, no name). Each is its own painting,
 * from its id: its sail's cut (width, height, peak, rake, belly), its hull's length and sheer, its depth in the lane, so
 * no two are a cloned stamp; its sail sits a little worse with its own fall from its best (sagging, leaning, paler).
 * One sprite each, painted the first time it is needed (well under a millisecond), one drawImage a frame.
 */
import { Rand, clamp, hashSeed } from '../../scene/prng';
import { deform, rgba, tracePoly } from '../../scene/watercolor';
import { makeCanvas } from './cpu';
import type { Ghost } from '../types';
import { COURSE, FORMATION_HALF_D, courseX } from './geom';
import { bandOf } from './formation';
import { brush, granulate, paintForm, spriteCtx } from './boatInk';
import { toPart, type Part } from './boatArt';
import { swellAt } from './sea';
import type { Env } from './env';

interface GhostArt {
  part: Part;
  /** depth in the lane (0 its far edge … 1 its near), its phase, the foot of its mast (units) */
  depth: number;
  phase: number;
}

const W = 116;
const H = 108;

/** a ghost's depth in the lane (0 its far edge ... 1 its near), from its id alone (the page finds the ghost by it) */
export function ghostDepth(id: number): number {
  return new Rand(hashSeed(id, 4443)).range(0, 1);
}

/** a ghost's waterline in the world (before the swell): x on the course, y in your lane behind your boats */
export function ghostWorld(id: number, d: number, s: number): { x: number; y: number } {
  const b = bandOf('yours');
  return { x: courseX(d), y: b.y0 + 2 + ghostDepth(id) * (b.y1 - b.y0) * 0.8 + s };
}

function paintGhost(id: number, q: number): GhostArt {
  const rnd = new Rand(hashSeed(id, 4441));
  const { cv, ctx } = spriteCtx(W, H, q, W / 2, H - 12);
  // the hull: a thin pale sliver, its sheer and its waterline, bow to the right, its own length and spring
  const hl = rnd.range(88, 104);
  const spring = rnd.range(4, 9);
  const sheer: [number, number][] = [];
  const wl: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    const x = -hl / 2 + hl * u;
    sheer.push([x, -15 - spring * Math.pow(Math.abs(u - 0.4) / 0.6, 2.2)]);
    wl.push([x * 0.92, 1 - 9 * Math.pow(Math.abs(u - 0.45) * 2, 2)]);
  }
  // a solid pale hull (a distant boat, toned into the sea, not a see-through shape): its sheer a lighter stroke, its
  // waterline a thin darker one
  ctx.fillStyle = rgba(rnd.pick(['#9CAEB5', '#A5B6B9', '#97AAB3']), 1);
  ctx.beginPath();
  sheer.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = wl.length - 1; i >= 0; i--) ctx.lineTo(wl[i]![0], wl[i]![1]);
  ctx.closePath();
  ctx.fill();
  brush(ctx, sheer, 2.2, '#D9E0DD', 0.95, 0.95);
  brush(ctx, wl, 1.2, '#8FA0A7', 0.5, 0.9);
  // the sail: a lug of its own cut (the throat low at the mast, the peak high aft), bellied, a pale wash pooled at its
  // edges and lit toward the left, no ink
  const mx = rnd.range(-14, 6);
  const sh = rnd.range(42, 58);
  const sw = rnd.range(28, 38) * (rnd.chance(0.25) ? 0.74 : 1);
  const foot = -17 - spring * 0.3;
  const top = foot - sh;
  const throat = top + sh * rnd.range(0.3, 0.46);
  const rake = rnd.range(-4, 4);
  const belly = rnd.range(1.5, 4);
  // the sail's outline: the luff up the mast, the head along the yard, a bellied leech, a curved foot
  const poly: number[] = [];
  const seg = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number): void => {
    for (let i = 0; i < 6; i++) {
      const u = i / 6;
      poly.push((1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * cx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * cy + u * u * y1);
    }
  };
  const peakX = mx - sw * 1.08 + rake;
  seg(mx, foot, mx - sw * 0.5, foot + belly * 0.6, mx - sw, foot - 0.5);
  seg(mx - sw, foot - 0.5, mx - sw - belly + rake * 0.5, (foot + top) / 2, peakX, top);
  seg(peakX, top, mx - sw * 0.5, (top + throat) / 2 + 0.6, mx + 0.4, throat);
  seg(mx + 0.4, throat, mx + 0.6, (throat + foot) / 2, mx, foot);
  // toned into the sea and the weather, never paper white
  const base = rnd.pick(['#BCCACB', '#C5CFCC', '#B3C3C7', '#C9CFC8']);
  // a pale wash with its own wet edge and bloom, no ink: a sail seen through the weather
  paintForm(ctx, deform(poly, rnd, 2, 0.012), base, rnd, { alpha: 0.97, layers: 2, amp: 0.025, ink0: true, speck: 6, pool: 0, light: '#E3E9E6', shade: '#8E9DA4', lightA: 0.2, shadeA: 0.2 });
  // some carry a jib forward of the mast, some a small mizzen aft: other boats, other rigs
  const extra = rnd.next();
  if (extra < 0.4) {
    const jh = sh * rnd.range(0.55, 0.8);
    const jib = [mx + 1.5, foot - jh, mx + 1.5 + jh * rnd.range(0.45, 0.62), foot + 1, mx + 2.5, foot];
    paintForm(ctx, deform(jib, rnd, 2, 0.015), base, rnd, { alpha: 0.95, layers: 2, amp: 0.025, ink0: true, speck: 3, pool: 0, light: '#DCE3E0', shade: '#8E9DA4' });
  } else if (extra < 0.6) {
    const zx = -hl * 0.42;
    const zh = sh * rnd.range(0.35, 0.5);
    const miz = [zx, foot + 2, zx - zh * 0.4, foot + 1, zx - zh * 0.45, foot - zh, zx + 0.5, foot - zh * 0.7];
    paintForm(ctx, deform(miz, rnd, 2, 0.015), base, rnd, { alpha: 0.95, layers: 2, amp: 0.025, ink0: true, speck: 3, pool: 0, light: '#DCE3E0', shade: '#8E9DA4' });
  }
  // a seam or two, faint
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  ctx.strokeStyle = rgba('#93A2A8', 0.24);
  ctx.lineWidth = 0.5;
  for (let k = 1; k < 3; k++) {
    const x = mx - (sw * k) / 3;
    ctx.beginPath();
    ctx.moveTo(x, foot + 2);
    ctx.lineTo(x + rake * 0.4, top - 2);
    ctx.stroke();
  }
  ctx.restore();
  granulate(cv, hashSeed(id, 4442), q, 0.5);
  // a soft edge: the whole wash blurred a little, as seen through the weather
  const soft = makeCanvas(cv.width, cv.height);
  const sc = soft.getContext('2d')!;
  sc.filter = `blur(${Math.max(0.6, q * 0.9).toFixed(2)}px)`;
  sc.drawImage(cv, 0, 0);
  rnd.range(0, 1);
  return { part: toPart(soft, q, -W / 2, -(H - 12), W, H), depth: ghostDepth(id), phase: rnd.range(0, 6.28) };
}

export class GhostSails {
  private q = 1;
  private arts = new Map<number, GhostArt>();

  /** the ghosts are painted a few at a time in the background (one asked for before that is painted at once) */
  prepare(q: number, tick: () => Promise<void>, alive: () => boolean): void {
    this.q = Math.min(q, 1.6);
    this.arts.clear();
    void (async () => {
      for (let id = 0; id < 49; id++) {
        await tick();
        if (!alive()) return;
        if (!this.arts.has(id)) this.arts.set(id, paintGhost(id, this.q));
      }
    })();
  }

  /**
   * `homeX`: your convoy's place (world x). A ghost among your own boats is drawn fainter, and ghosts lying on top of
   * one another share their ink (each at 1/sqrt of the crowd): at the start every portfolio is at $10,000, and forty
   * pale sails stacked in one place read as a white cloud. The scatter, once they spread, is as before.
   */
  draw(ctx: CanvasRenderingContext2D, ghosts: readonly Ghost[], t: number, env: Env, view: { x0: number; x1: number }, fade = 1, s = 0.7, homeX = NaN): void {
    if (!ghosts.length || fade < 0.01) return;
    const b = bandOf('yours');
    const crowdD = 0.08;
    const halfX = FORMATION_HALF_D * COURSE.league;
    for (const g of ghosts) {
      let crowd = 0;
      for (const o of ghosts) if (Math.abs(o.d - g.d) < crowdD) crowd++;
      const near = Number.isFinite(homeX) ? clamp(Math.abs(courseX(g.d) - homeX) / halfX, 0, 1) : 1;
      const share = (0.35 + 0.65 * near) / Math.sqrt(Math.max(1, crowd));
      const x = courseX(g.d);
      if (x < view.x0 - 80 || x > view.x1 + 80) continue;
      let a = this.arts.get(g.id);
      if (!a) this.arts.set(g.id, (a = paintGhost(g.id, this.q)));
      // behind your boats: the far part of your lane
      const y = b.y0 + 2 + a.depth * (b.y1 - b.y0) * 0.8;
      const yw = y + swellAt(x, y, t, env);
      const dd = clamp(g.drawdown, 0, 1);
      const rock = Math.sin(t * 1.1 + a.phase) * (0.02 + 0.05 * env.storm) - 0.12 * dd * (a.phase > 3.14 ? 1 : -1);
      ctx.save();
      ctx.translate(x, yw + (1 + 3 * dd) * s);
      ctx.rotate(rock);
      ctx.scale(s, s * (1 - 0.18 * dd));
      ctx.globalAlpha = (0.88 - 0.12 * dd) * fade * share;
      const p = a.part;
      const lvl = clamp(Math.floor(Math.log2(Math.max(1, p.q / Math.max(0.05, s * this.q * 1.6)))), 0, p.lv.length - 1);
      ctx.drawImage(p.lv[lvl]!, p.ox, p.oy, p.w, p.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
