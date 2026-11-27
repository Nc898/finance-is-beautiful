/**
 * How hard a boat has been hit (types.ts DAMAGE), as painted parts shared by every boat (the hulls are all one shape,
 * boatArt.ts: gun, keel), in boat units (bow at x = -50, +y down), painted once in the boats' own ink-and-wash manner:
 *
 *   stump     the mast's tabernacle: the stout housing the mast is stepped in, its cheeks splintered and lashed. The
 *             mast is lowered in it, aft along the boat, and raised in it again (so the same fall from its best always
 *             shows the same mast, and the way down and the way back up are both something a crew does)
 *   jury      a jury rig: a spare spar lashed to the stump with a scrap of other cloth set on it (four of them)
 *   water     the water shipped inside the hull: drawn up to a level, so it pools amidships and rises with the damage
 *   streams   water running out of the scuppers and down the side
 *   wash      the sea breaking over the near rail when the decks are awash
 *
 * And the stages, from a boat's own fall from its best (blended continuously: the same fall paints the same boat).
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { DAMAGE } from '../types';
import { INK, gun, toPart, type Part } from './boatArt';
import { brush, granulate, paintForm, spriteCtx, type Pt } from './boatInk';

const sm = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** the far gunwale (as boatArt paints the interior) */
export const farGun = (x: number): number => gun(x) - 5.5 * (1 - Math.pow(Math.min(1, Math.abs(x / 50)), 4)) - 1;

/** what a fall from its best does to a boat, each 0 … 1, continuous in the fall */
export interface Stages {
  /** the sail torn (cross-fade to the torn sail) */
  torn: number;
  /** how far the water shipped has risen inside (0 dry … 1 to the far gunwale) */
  water: number;
  /** water running from the scuppers */
  streams: number;
  /** the mast lowered: 0 standing … 1 lying aft (the stage's target; fleet.ts moves the mast toward it in time) */
  lower: number;
  /** the jury rig raised: 0 lying on the deck … 1 set (likewise) */
  jury: number;
  /** listing (in-plane, toward its own side) and down by the head */
  list: number;
  /** decks awash: the sea over the rail, lower in the water, barely making way */
  awash: number;
  /** how much lower it floats (boat units) */
  sink: number;
}

export function stages(dd: number): Stages {
  const torn = sm((dd - DAMAGE.torn + 0.04) / 0.14);
  const lower = dd >= DAMAGE.mast ? 1 : 0;
  const jury = lower;
  const awash = sm((dd - DAMAGE.awash + 0.03) / 0.09);
  const water = clamp(0.3 * sm((dd - DAMAGE.torn) / 0.12) + 0.3 * sm((dd - DAMAGE.mast) / 0.2) + 0.4 * awash, 0, 1);
  return {
    torn,
    water,
    streams: sm((dd - DAMAGE.torn - 0.04) / 0.1) * (1 - 0.6 * awash),
    lower,
    jury,
    list: sm((dd - DAMAGE.mast) / 0.25),
    awash,
    sink: 1.6 * sm((dd - DAMAGE.torn) / 0.3) + 1.6 * sm((dd - DAMAGE.mast) / 0.3) + 4.2 * awash,
  };
}

export interface DamageArt {
  stump: Part;
  jury: Part[];
  water: Part;
  streams: Part;
  wash: Part[];
  /** the jury rig's spar length and its scrap's bounds, for the bolt and the flag (units, foot at the origin) */
  juryH: number;
}

/** the tabernacle stands this high above the deck; the mast's pivot is near its top */
export const STUMP_H = 13;
export const PIVOT_H = 10;

/** a coil of rope wound round a spar at y (a few dark turns with a lit edge) */
function lashing(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, turns: number): void {
  for (let k = 0; k < turns; k++) {
    const yy = y + k * 0.9;
    ctx.strokeStyle = rgba('#5A4630', 0.9);
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x - w, yy + 0.3);
    ctx.quadraticCurveTo(x, yy - 0.4, x + w, yy + 0.3);
    ctx.stroke();
    ctx.strokeStyle = rgba('#E8D4A8', 0.55);
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.8, yy);
    ctx.quadraticCurveTo(x, yy - 0.6, x + w * 0.6, yy);
    ctx.stroke();
  }
}

function paintStump(q: number): Part {
  const rnd = new Rand(5151);
  const W = 14;
  const H = STUMP_H + 6;
  const { cv, ctx } = spriteCtx(W, H, q, W / 2, STUMP_H + 3);
  // the housing: two cheeks either side of the mast's heel, weathered, the top broken and splintered
  const top = -STUMP_H;
  const poly = [-2.6, 1.2, 2.6, 1.2, 2.4, top + 2.4, 1.6, top + 0.6, 0.9, top + 1.8, 0.1, top - 0.6, -0.8, top + 1.4, -1.7, top + 0.2, -2.4, top + 2.2];
  paintForm(ctx, poly, '#86654A', rnd, { alpha: 0.96, layers: 3, grain: 3, ink: INK, inkA: 0.7, inkW: 0.4, speck: 8, light: '#CDAE80', shade: '#4A3424', lite: true });
  // the splintered wood at the break, pale
  brush(ctx, [[-1.7, top + 0.8], [0.1, top - 0.1], [1.6, top + 1.1]], 0.5, '#E6CFA0', 0.8, 0.9);
  // the cheeks' joint, an iron bolt through them, a lashing
  ctx.strokeStyle = rgba('#3A2A1C', 0.55);
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(0, top + 2.2);
  ctx.lineTo(0.1, 0.8);
  ctx.stroke();
  ctx.fillStyle = rgba('#2C2A28', 0.85);
  ctx.beginPath();
  ctx.arc(0, -PIVOT_H, 0.7, 0, Math.PI * 2);
  ctx.fill();
  lashing(ctx, 0, top + 4.2, 2.7, 3);
  granulate(cv, 5152, q, 0.6);
  return toPart(cv, q, -W / 2, -STUMP_H - 3, W, H);
}

const SCRAPS = ['#B5683F', '#E8E2D0', '#8A9AA6', '#C99B4A'];
/** the jury rig, foot at the origin, standing JURY_H: a spare spar and a scrap of cloth set aft of it on a short yard */
export const JURY_H = 34;
function paintJury(q: number, k: number): Part {
  const rnd = new Rand(6161 + k * 17);
  const W = 30;
  const H = JURY_H + 8;
  const { cv, ctx } = spriteCtx(W, H, q, 6, JURY_H + 4);
  const top = -JURY_H;
  // the scrap: an uneven four-sided piece of other cloth, hoisted on a short yard, its foot lashed down
  const sw = 13 + rnd.range(-1.5, 2);
  const sy0 = top + 3;
  const sy1 = -9 - rnd.range(0, 3);
  const scrap: number[] = [0.8, sy0, sw * 0.55, sy0 - 1.2, sw, sy0 + 2.5, sw + rnd.range(-1, 1.5), (sy0 + sy1) / 2, sw * 0.9, sy1, sw * 0.4, sy1 + 0.8, 0.8, sy1];
  ctx.strokeStyle = rgba('#5A4026', 0.95);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-0.5, sy0 + 0.4);
  ctx.lineTo(sw + 0.5, sy0 + 1.6);
  ctx.stroke();
  paintForm(ctx, scrap, SCRAPS[k % SCRAPS.length]!, rnd, { alpha: 0.9, layers: 3, ink: INK, inkA: 0.6, inkW: 0.4, speck: 10, pool: 1.1, lightA: 0.3, shadeA: 0.3, lite: true });
  // stitching where two pieces were sewn together, and a sheet down to the deck
  ctx.strokeStyle = rgba('#2A2218', 0.55);
  ctx.lineWidth = 0.28;
  ctx.setLineDash([0.8, 0.8]);
  ctx.beginPath();
  ctx.moveTo(sw * 0.45, sy0 - 0.6);
  ctx.lineTo(sw * 0.5, sy1 + 0.6);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(sw * 0.92, sy1);
  ctx.lineTo(sw * 1.1, 1);
  ctx.stroke();
  // the spar: a pale spare, thinner than a mast, a little crooked
  paintForm(ctx, [-0.9, 1, 0.9, 1, 0.75, top, -0.6, top - 0.2], '#9C7A52', rnd, { alpha: 0.96, layers: 2, grain: 2, ink: INK, inkA: 0.65, inkW: 0.35, speck: 3, light: '#D8BC8E', lite: true });
  lashing(ctx, 0, -STUMP_H + 1.5, 1.7, 2);
  lashing(ctx, 0, -STUMP_H + 6, 1.4, 2);
  granulate(cv, 6162 + k, q, 0.6);
  return toPart(cv, q, -6, -JURY_H - 4, W, H);
}

/** the water's sprite spans these boat y (the interior, from the far gunwale at the bow to the near one amidships) */
const WATER_Y0 = -26;
const WATER_Y1 = -3;
/** the water's level inside (boat y) for a share 0 … 1: dry at the near gunwale's inner edge, full to the far one */
export const waterLevel = (w: number): number => -5.2 - 9.4 * w;

function paintWater(q: number): Part {
  const rnd = new Rand(7272);
  const { cv, ctx } = spriteCtx(104, WATER_Y1 - WATER_Y0, q, 52, -WATER_Y0);
  const inner: number[] = [];
  for (let x = -49; x <= 49; x += 3) inner.push(x, farGun(x) + 0.4);
  for (let x = 49; x >= -49; x -= 3) inner.push(x, gun(x) + 1.6);
  ctx.save();
  tracePoly(ctx, inner);
  ctx.clip();
  // grey-green bilge water: darker toward the far side, a cold light along it, a little foam and floating litter
  const g = ctx.createLinearGradient(0, -18, 0, -5);
  g.addColorStop(0, rgba('#3E5A60', 0.92));
  g.addColorStop(0.6, rgba('#56747A', 0.88));
  g.addColorStop(1, rgba('#6E8C8E', 0.84));
  ctx.fillStyle = g;
  ctx.fillRect(-52, WATER_Y0, 104, WATER_Y1 - WATER_Y0);
  for (let k = 0; k < 26; k++) {
    const x = rnd.range(-44, 46);
    const y = rnd.range(-16, -6);
    const pts: Pt[] = [[x, y], [x + rnd.range(3, 8), y + rnd.range(-0.3, 0.3)], [x + rnd.range(9, 15), y + rnd.range(-0.4, 0.4)]];
    brush(ctx, pts, rnd.range(0.3, 0.7), rnd.pick(['#D9E4E0', '#A9BEBC', '#F3F5EE']), rnd.range(0.25, 0.6), 0.9);
  }
  for (let k = 0; k < 5; k++) {
    const x = rnd.range(-30, 36);
    ctx.fillStyle = rgba(rnd.pick(['#8A6644', '#B9A57E', '#6A5A48']), 0.8);
    ctx.beginPath();
    ctx.ellipse(x, rnd.range(-12, -7), rnd.range(0.8, 2), rnd.range(0.3, 0.6), rnd.range(-0.2, 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  granulate(cv, 7273, q, 0.6);
  return toPart(cv, q, -52, WATER_Y0, 104, WATER_Y1 - WATER_Y0);
}

/** draw the shipped water up to a level (boat y): the sprite's rows below it */
export function drawWater(ctx: CanvasRenderingContext2D, p: Part, lvl: number, level: number): void {
  const cv = p.lv[Math.min(lvl, p.lv.length - 1)]!;
  const f = clamp((level - p.oy) / p.h, 0, 1);
  if (f >= 0.999) return;
  const sy = f * cv.height;
  ctx.drawImage(cv, 0, sy, cv.width, cv.height - sy, p.ox, level, p.w, p.oy + p.h - level);
  // the surface's edge: a lit line where the water meets the air
  ctx.fillStyle = 'rgba(236,240,232,0.5)';
  ctx.fillRect(-44, level - 0.15, 88, 0.35);
}

function paintStreams(q: number): Part {
  const rnd = new Rand(8383);
  const { cv, ctx } = spriteCtx(104, 16, q, 52, 14);
  for (const x0 of [-30, -12, 6, 22, 36]) {
    const x = x0 + rnd.range(-3, 3);
    const y0 = gun(x) + 3.2;
    for (let k = 0; k < 3; k++) {
      const dx = rnd.range(-0.6, 0.6);
      const pts: Pt[] = [[x + dx, y0], [x + dx + rnd.range(-0.5, 0.5), y0 + 2.5], [x + dx + rnd.range(-0.8, 0.8), -rnd.range(0, 1.5)]];
      brush(ctx, pts, rnd.range(0.35, 0.7), rnd.pick(['#EEF2EC', '#C9D7D4']), rnd.range(0.35, 0.65), 0.7);
    }
    ctx.fillStyle = rgba('#1E2A2E', 0.6);
    ctx.beginPath();
    ctx.ellipse(x, y0 - 0.2, 0.9, 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toPart(cv, q, -52, -14, 104, 16);
}

function paintWash(q: number, k: number): Part {
  const rnd = new Rand(9494 + k * 31);
  const { cv, ctx } = spriteCtx(110, 18, q, 55, 15);
  // the sea coming over the near rail: broken white along the gunwale, sheets of it spilling down the side
  for (let i = 0; i < 34; i++) {
    const x = rnd.range(-38, 48);
    const y = gun(x) - rnd.range(-0.6, 1.4);
    brush(ctx, [[x, y], [x + rnd.range(3, 7), y + rnd.range(-0.8, 0.8)], [x + rnd.range(7, 12), y + rnd.range(-0.4, 1)]], rnd.range(0.6, 1.5), rnd.pick(['#FBFAF3', '#E6EEEA', '#CFDCDA']), rnd.range(0.4, 0.85), 0.85);
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd.range(-30, 44);
    const y = gun(x);
    brush(ctx, [[x, y], [x + rnd.range(-1, 1), y + 3], [x + rnd.range(-1.5, 1.5), y + rnd.range(5, 8)]], rnd.range(0.5, 1.1), '#EEF3EE', rnd.range(0.3, 0.6), 0.6);
  }
  return toPart(cv, q, -55, -15, 110, 18);
}

let cache: { q: number; art: DamageArt } | null = null;
/** the shared damage parts at this resolution (painted once, a few milliseconds) */
export function paintDamage(q: number): DamageArt {
  if (cache && cache.q === q) return cache.art;
  const art: DamageArt = {
    stump: paintStump(q),
    jury: [0, 1, 2, 3].map((k) => paintJury(q, k)),
    water: paintWater(q),
    streams: paintStreams(q),
    wash: [0, 1].map((k) => paintWash(q, k)),
    juryH: JURY_H,
  };
  cache = { q, art };
  return art;
}

