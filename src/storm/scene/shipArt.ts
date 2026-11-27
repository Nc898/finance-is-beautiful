/**
 * The market's ship, painted: one three-masted barque of the 1900s (square sails on the fore and main, a gaff spanker on
 * the mizzen, headsails and staysails), in the boats' own manner (boatArt.ts, boatInk.ts): ink under watercolor, glazes
 * that wander at the edge, pooled pigment, granulation, a weathered dark hull with a cream painted band, cream canvas.
 *
 * Ship units: x runs along the hull, +x the bow; y is up negative; the origin is the foot of the MAINMAST at the
 * waterline (the mainmast stands exactly at the market's place on the course). The hull is about 280 units long, some
 * two and a half lone boats. Everything is painted once into Parts (as the boats' parts); shipDraw.ts composes them.
 */
import { Rand, clamp } from '../../scene/prng';
import { deform, rgba, tracePoly } from '../../scene/watercolor';
import { INK, toPart, type Part } from './boatArt';
import { flat, granulate, inkDashes, mix, paintForm, smoothPoly, spriteCtx, streaks, brush, feather, type FormOpts, type Pt } from './boatInk';

export type MastId = 'fore' | 'main' | 'mizzen';
export interface Tier {
  /** the yard's height and the sail's foot (y), its width (the cloth seen a little from the quarter), the yard's slant */
  yard: number;
  foot: number;
  w: number;
  tilt: number;
}
export interface MastDef {
  x: number;
  deck: number;
  /** the lower mast's head (the cap, where the topmast is stepped: the break when it comes down) and the truck */
  cap: number;
  truck: number;
  tiers: Tier[];
}
export const MASTS: Record<MastId, MastDef> = {
  fore: {
    x: 80, deck: -24, cap: -84, truck: -160,
    tiers: [
      { yard: -72, foot: -31, w: 58, tilt: 0.02 },
      { yard: -104, foot: -73, w: 49, tilt: -0.015 },
      { yard: -127, foot: -105, w: 42, tilt: 0.02 },
      { yard: -148, foot: -128, w: 34, tilt: -0.02 },
    ],
  },
  main: {
    x: 0, deck: -23, cap: -94, truck: -178,
    tiers: [
      { yard: -80, foot: -31, w: 64, tilt: -0.02 },
      { yard: -116, foot: -81, w: 54, tilt: 0.02 },
      { yard: -143, foot: -117, w: 46, tilt: -0.015 },
      { yard: -167, foot: -144, w: 37, tilt: 0.02 },
    ],
  },
  mizzen: { x: -88, deck: -35, cap: -86, truck: -140, tiers: [] },
};
/** the dressing line's ends: the jibboom's tip and the taffrail's gaff peak (the line runs over the three trucks) */
export const BOWSPRIT: [Pt, Pt] = [[120, -27], [184, -47]];
export const GAFF = { peak: [-136, -98] as Pt, jaw: [-90, -72] as Pt, boomEnd: [-153, -46] as Pt, boomJaw: [-90, -46] as Pt };
/** every Part's frame: the ship's picture spans these units (the hull, the rig, the bowsprit, the water at the hull) */
export const SHIP_BOX = { x0: -170, x1: 215, y0: -200, y1: 40 } as const;
export const SHIP_N = 49;

const HULL_PTS: Pt[] = [
  [-152, -36], [-126, -36.5], [-101, -36], [-97, -27], [-60, -24.8], [-20, -23.2], [20, -23.6], [60, -25.2], [96, -27.5], [118, -30.5], [133, -34],
  [135, -29], [129, -17], [119, -5], [108, 3], [90, 7.5], [40, 9], [-30, 9], [-90, 8], [-130, 5], [-148, -2], [-153, -14], [-154, -29],
];
const SHEER: Pt[] = [[-154, -36.5], [-101, -36], [-97.5, -27], [-60, -24.8], [-20, -23.2], [20, -23.6], [60, -25.2], [96, -27.5], [118, -30.5], [133, -34]];
/** the top of the hull's side (the rail) at x */
export const gunwale = (x: number): number => {
  if (x <= SHEER[0]![0]) return SHEER[0]![1];
  for (let i = 1; i < SHEER.length; i++) {
    const a = SHEER[i - 1]!;
    const b = SHEER[i]!;
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return SHEER[SHEER.length - 1]![1];
};

/** hand-mixed canvas and hull colours */
const CANVAS = ['#D9B27A', '#D4AA6F', '#DEBE86', '#CCA467', '#D7B176', '#D2AC70', '#DCB982'];
export const HULL_COL = '#2B4152';
const BAND = '#D9BE84';

/** the boats' pen on a big form: the ink as heavy as theirs (their forms are a tenth the size, their contour dashes and
 *  gaps scaled with them), the contour in long dashes with short gaps */
const pf = (ctx: CanvasRenderingContext2D, poly: number[], base: string, rnd: Rand, o: FormOpts = {}): void =>
  paintForm(ctx, poly, base, rnd, { dash: [7, 20], gap: [0.35, 1.3], ...o, inkW: (o.inkW ?? 0.5) * 1.3, inkA: Math.min(0.92, (o.inkA ?? 0.62) + 0.14) });

/** a part's canvas for a box in ship units, painted at q px per unit, origin = the box's top left */
const mk = (x0: number, y0: number, w: number, h: number, q: number) => spriteCtx(w, h, q, -x0, -y0);
const part = (cv: HTMLCanvasElement, q: number, x0: number, y0: number, w: number, h: number): Part => toPart(cv, q, x0, y0, w, h);

/** the dressing line's colours: the scene's own muted pigments (red oxide, ochre, faded blue, sea green, cream, slate,
 *  rust, sage, a dull plum), each pennant washed toward a grey, a cream or a deeper tone by its own amount */
const PENNANT_PAL = ['#B4583F', '#C9923A', '#4F7490', '#5E8068', '#E4D8B4', '#59687A', '#9C5A3E', '#8A9A6C', '#A9644E', '#7C6A78', '#D3B26A', '#6F8C94', '#C98A6A', '#8E8870'];
const PENNANT_WASH = ['#E8DFC8', '#8E948E', '#3E3A34', '#C9B88C', '#A9B2AE', '#6A5A48', '#F0E6CC'];
/** the 49 pennants' colours: one for each industry, all different (the palette's colour i % 14, then a wash that steps
 *  with i / 14 and a fade that wanders), the boats' muted watercolor register */
export function pennantColor(i: number): string {
  const base = PENNANT_PAL[i % PENNANT_PAL.length]!;
  const wash = PENNANT_WASH[(i * 3 + Math.floor(i / 14)) % PENNANT_WASH.length]!;
  const amt = 0.1 + 0.07 * ((i * 5) % 7) + 0.05 * Math.floor(i / 14);
  return mix(base, wash, Math.min(0.5, amt));
}

/* ------------------------------------------------------------------ the hull */

/** the hull: a weathered dark body glazed in layers, a cream painted band with the gunports, copper-red boot topping,
 *  planking, chains and deadeyes at the channels, the poop's stern windows and rail, the deckhouse and the longboat */
export function paintHull(q: number): Part {
  const rnd = new Rand(8801);
  const B = { x0: -164, y0: -52, w: 312, h: 68 };
  const { cv, ctx } = mk(B.x0, B.y0, B.w, B.h, q);
  const hull = smoothPoly(HULL_PTS, 5);
  const lite = { alpha: 0.95, layers: 2, lite: true, ink: INK, inkA: 0.55, inkW: 0.3, speck: 0 } as const;
  // things standing on the deck show over the rail: painted first, the hull's side over their feet
  const house: number[] = [-52, gunwale(-52) + 1, -52, -41, -48, -44.5, -22, -44.5, -18, -41, -18, gunwale(-18) + 1];
  pf(ctx, house, '#B39A72', rnd, { alpha: 0.95, layers: 3, grain: 4, ink: INK, inkA: 0.6, inkW: 0.45, speck: 18, light: '#E6D2A4', shade: '#5A4630' });
  for (const wx of [-44, -34, -26]) pf(ctx, [wx, -39.5, wx + 5, -39.5, wx + 5, -34, wx, -34], '#2C3A42', rnd, lite);
  const boat: number[] = [];
  for (let x = 20; x <= 60; x += 4) boat.push(x, -30 - 6.5 * Math.sin(((x - 20) / 40) * Math.PI) * (1 - 0.3 * Math.abs((x - 40) / 20)));
  boat.push(60, gunwale(60) + 1, 20, gunwale(20) + 1);
  pf(ctx, boat, '#A8864E', rnd, { alpha: 0.95, layers: 3, grain: 3, ink: INK, inkA: 0.6, inkW: 0.45, speck: 12, light: '#E2C88A', shade: '#4F3A22' });
  for (const sx of [-5, 17, 90]) {
    // a capstan, a ventilator and the fore hatch: small dark-wood forms with a lit side
    const h = sx < 0 ? 5 : 4;
    pf(ctx, [sx - 2.2, gunwale(sx) + 1, sx - 1.6, gunwale(sx) - h, sx + 1.6, gunwale(sx) - h, sx + 2.4, gunwale(sx) + 1], '#6D5238', rnd, lite);
  }
  // the stern: a raised poop with a skylight, its taffrail on stanchions
  pf(ctx, [-140, -37, -140, -43, -112, -43, -112, -37], '#A58B63', rnd, { alpha: 0.95, layers: 2, grain: 2, ink: INK, inkA: 0.55, inkW: 0.4, speck: 4, light: '#E4D0A0', shade: '#58432E' });
  // the hull: dark glazes, grain along the planking
  pf(ctx, hull, HULL_COL, rnd, { alpha: 0.97, layers: 5, grain: 12, ink: INK, inkA: 0.72, inkW: 0.8, speck: 160, pool: 1.4, light: mix(HULL_COL, '#F2E6C8', 0.42), shade: mix(HULL_COL, '#1A1620', 0.5) });
  ctx.save();
  tracePoly(ctx, hull);
  ctx.clip();
  // the cream painted band along the waist with a gunport in each panel; the poop's own narrower band
  const band = (x0: number, x1: number, dy: number, hgt: number): void => {
    const top: number[] = [];
    const bot: number[] = [];
    for (let x = x0; x <= x1; x += 6) {
      top.push(x, gunwale(x) + dy);
      bot.unshift(x, gunwale(x) + dy + hgt);
    }
    // (bot was built by unshifting pairs: restore each pair's order)
    const pts: number[] = [...top];
    for (let i = 0; i < bot.length; i += 2) pts.push(bot[i]!, bot[i + 1]!);
    ctx.fillStyle = rgba(BAND, 0.9);
    tracePoly(ctx, deform(pts, rnd, 1, 0.008));
    ctx.fill();
  };
  band(-97, 133, 3.6, 5.6);
  band(-152, -100, 3.2, 5);
  for (let x = -90; x < 128; x += 13.2 + rnd.range(-0.4, 0.4)) {
    const y = gunwale(x) + 4.7;
    pf(ctx, [x, y, x + 5.2, y + 0.2, x + 5.2, y + 3.6, x, y + 3.5], '#1D2229', rnd, { ...lite, alpha: 0.95, layers: 1, inkA: 0.4, inkW: 0.25 });
  }
  // copper-red boot topping at the waterline, weed-stained
  const boot: number[] = [];
  for (let x = -140; x <= 126; x += 6) boot.push(x, -1.4 + Math.abs(x / 140) * 5.2 - 0.8 * Math.sin(x * 0.07));
  for (let x = 126; x >= -140; x -= 6) boot.push(x, 14);
  ctx.fillStyle = rgba('#7C4636', 0.88);
  tracePoly(ctx, deform(boot, rnd, 1, 0.01));
  ctx.fill();
  // planking: long seams under the band, a lit edge above each
  for (let k = 1; k <= 3; k++) {
    const pts: Pt[] = [];
    for (let x = -144; x <= 124; x += 9) pts.push([x, gunwale(x) + 11.6 + k * 3.3 + 0.5 * Math.sin(x * 0.2 + k)]);
    inkDashes(ctx, flat(pts), rnd, { color: '#0F1114', alpha: 0.5, w: 0.5, closed: false, dash: [14, 40], gap: [0.6, 3] });
    brush(ctx, pts.map(([x, y]) => [x, y - 0.8] as Pt), 0.6, '#9CAFB8', 0.2, 0.9);
  }
  streaks(ctx, rnd, (x, r) => gunwale(x) + 12 + r * 14, -130, 120, 16, { color: '#101218', alpha: 0.26, w: 0.7, len: [6, 22], r: [0.1, 1] });
  // wear: scuffed paint where the wood shows, rust weeping from the chain plates and the gunports
  for (let i = 0; i < 46; i++) {
    const x = rnd.range(-146, 126);
    const y = gunwale(x) + rnd.range(9, 24);
    brush(ctx, [[x, y], [x + rnd.range(3, 9), y + rnd.range(-0.5, 0.6)]], rnd.range(0.4, 0.9), i % 3 ? '#7C6446' : '#C7B488', rnd.range(0.14, 0.3), 0.9);
  }
  for (const m of [MASTS.fore, MASTS.main, MASTS.mizzen]) {
    for (let k = -2; k <= 2; k++) {
      const x = m.x + k * 4.6;
      brush(ctx, [[x, gunwale(m.x) + 8], [x + rnd.range(-0.6, 0.6), gunwale(m.x) + rnd.range(16, 24)]], 0.9, '#7A4A2E', 0.3, 0.95);
    }
  }
  for (let x = -90; x < 126; x += 13.2) brush(ctx, [[x + 2.6, gunwale(x) + 8.8], [x + 2.9 + rnd.range(-0.4, 0.4), gunwale(x) + rnd.range(13, 19)]], 0.7, '#6E4630', 0.22, 0.95);
  // wet at the waterline: the hull darkens and shines where the sea has been over it, weed along the foot of the boot
  const wet = ctx.createLinearGradient(0, -3, 0, 10);
  wet.addColorStop(0, rgba('#10161C', 0));
  wet.addColorStop(0.55, rgba('#10161C', 0.28));
  wet.addColorStop(1, rgba('#0A0E12', 0.5));
  ctx.fillStyle = wet;
  ctx.fillRect(B.x0, -3, B.w, 14);
  const weed: Pt[] = [];
  for (let x = -138; x <= 124; x += 7) weed.push([x, 6.6 + Math.abs(x / 140) * 1.8 + rnd.range(-0.7, 0.7)]);
  brush(ctx, weed, 2.2, '#3F5A40', 0.34, 0.8);
  brush(ctx, weed.map(([x, y]) => [x, y - 3.4] as Pt), 0.7, '#B8C8C4', 0.28, 0.9);
  // the light from the upper left, the shade toward the keel
  const g = ctx.createLinearGradient(-60, -40, 20, 12);
  g.addColorStop(0, rgba('#E8DCC0', 0.14));
  g.addColorStop(0.5, rgba('#E8DCC0', 0));
  g.addColorStop(1, rgba('#12161C', 0.26));
  ctx.fillStyle = g;
  ctx.fillRect(B.x0, B.y0, B.w, B.h);
  // the channels: a plank at each mast with deadeyes and the chains running up the side
  for (const m of [MASTS.fore, MASTS.main, MASTS.mizzen]) {
    const y0 = gunwale(m.x) + 1.4;
    ctx.fillStyle = rgba('#5E4A34', 0.9);
    ctx.fillRect(m.x - 11, y0 + 4.2, 22, 1.4);
    for (let k = -2; k <= 2; k++) {
      const dx = m.x + k * 4.6;
      ctx.fillStyle = rgba('#171A1E', 0.85);
      ctx.beginPath();
      ctx.ellipse(dx, y0 + 7.2, 1.15, 1.35, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#C9B88C', 0.55);
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      ctx.moveTo(dx, y0 + 5.8);
      ctx.lineTo(dx + k * 0.5, y0 - 3);
      ctx.stroke();
    }
  }
  ctx.restore();
  // the stern: counter windows in a row; the rail and its stanchions over the poop
  for (let k = 0; k < 4; k++) {
    const wx = -148 + k * 9.2;
    pf(ctx, [wx, -30.8, wx + 5.4, -30.8, wx + 5.4, -25.6, wx, -25.6], '#E9D7A2', rnd, { ...lite, inkA: 0.6 });
  }
  const rail: Pt[] = [];
  for (let x = -154; x <= 135; x += 5) rail.push([x, gunwale(x) - 0.3]);
  brush(ctx, rail, 1.9, '#B79A66', 0.96, 0.9);
  brush(ctx, rail.map(([x, y]) => [x, y - 0.8] as Pt), 0.7, '#F4E4B8', 0.75, 0.9);
  inkDashes(ctx, flat(rail.map(([x, y]) => [x, y + 0.9] as Pt)), rnd, { color: INK, alpha: 0.55, w: 0.4, closed: false, dash: [20, 60], gap: [0.8, 3] });
  for (let x = -152; x <= -102; x += 6.2) {
    ctx.strokeStyle = rgba(INK, 0.55);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(x, gunwale(x) - 0.4);
    ctx.lineTo(x + 0.2, gunwale(x) - 6);
    ctx.stroke();
  }
  const tr: Pt[] = [];
  for (let x = -152; x <= -102; x += 5) tr.push([x, gunwale(x) - 6.2]);
  brush(ctx, tr, 0.9, '#C8AE7C', 0.9, 0.9);
  // the bow: the carved scroll at the stem, the cathead
  pf(ctx, [131, -33, 139, -35, 146, -31, 140, -29.5, 134, -28], '#C9AC72', rnd, lite);
  pf(ctx, [118, -23, 126, -23.5, 126, -21.5, 119, -21], '#2A2D30', rnd, lite);
  granulate(cv, 8810, q, 0.7);
  return part(cv, q, B.x0, B.y0, B.w, B.h);
}

/* ------------------------------------------------------------------ the masts, the yards, the standing rigging */

/** a spar: a tapered wood form from (x0, y0) to (x1, y1), thick at the first end, painted like the boats' masts */
function spar(ctx: CanvasRenderingContext2D, rnd: Rand, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, col = '#8E6C48'): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const poly = [x0 + nx * w0, y0 + ny * w0, x1 + nx * w1, y1 + ny * w1, x1 - nx * w1, y1 - ny * w1, x0 - nx * w0, y0 - ny * w0];
  pf(ctx, poly, col, rnd, { alpha: 0.97, layers: 3, grain: 2, ink: INK, inkA: 0.75, inkW: 0.5, speck: 4, lite: l < 30, light: '#D6BA8C', shade: '#4A3220' });
}

/** a thin rope as a pen line with a few gaps (the standing rigging is drawn, not painted) */
function rope(ctx: CanvasRenderingContext2D, rnd: Rand, pts: Pt[], a = 0.55, w = 0.34): void {
  inkDashes(ctx, flat(pts), rnd, { color: '#241A12', alpha: Math.min(0.9, a + 0.2), w: w * 1.35, closed: false, dash: [60, 160], gap: [0.3, 1.0] });
}

/** the lower masts with their tops and caps, the course yards, the gaff and boom, the bowsprit, shrouds, ratlines and
 *  stays: everything that stands whatever the weather does to the topmasts */
export function paintBase(q: number): Part {
  const rnd = new Rand(8802);
  const B = { x0: -166, y0: -108, w: 384, h: 92 };
  const { cv, ctx } = mk(B.x0, B.y0, B.w, B.h, q);
  const bs = BOWSPRIT;
  // the stays first, behind the spars: forestay to the bowsprit, main and mizzen stays forward to the mast below
  rope(ctx, rnd, [[MASTS.fore.x + 1, -130], [bs[1][0] - 3, bs[1][1] - 0.8]], 0.55, 0.4);
  rope(ctx, rnd, [[MASTS.fore.x + 1, -113], [158, -38.6]], 0.5, 0.36);
  rope(ctx, rnd, [[MASTS.fore.x + 1, -96], [132, -30.4]], 0.5, 0.36);
  rope(ctx, rnd, [[MASTS.main.x + 2, MASTS.main.cap + 3], [MASTS.fore.x - 1, MASTS.fore.cap + 10]], 0.45);
  rope(ctx, rnd, [[MASTS.mizzen.x + 2, MASTS.mizzen.cap + 3], [MASTS.main.x - 1, MASTS.main.cap + 14]], 0.45);
  for (const id of ['fore', 'main', 'mizzen'] as MastId[]) {
    const m = MASTS[id];
    // shrouds to the channels either side, a few ratlines between them
    const y1 = gunwale(m.x) + 1;
    const a: Pt[] = [[m.x - 1, m.cap + 4], [m.x - 12, y1]];
    const b: Pt[] = [[m.x + 1, m.cap + 4], [m.x + 12, y1]];
    rope(ctx, rnd, a, 0.5);
    rope(ctx, rnd, b, 0.5);
    rope(ctx, rnd, [[m.x - 0.5, m.cap + 6], [m.x - 8, y1]], 0.4);
    rope(ctx, rnd, [[m.x + 0.5, m.cap + 6], [m.x + 8, y1]], 0.4);
    ctx.strokeStyle = rgba('#2A2218', 0.32);
    ctx.lineWidth = 0.28;
    for (let k = 1; k <= 6; k++) {
      const f = k / 7.4;
      const yy = m.cap + 4 + (y1 - m.cap - 4) * f;
      ctx.beginPath();
      ctx.moveTo(m.x - 1 - 11 * f, yy);
      ctx.lineTo(m.x + 1 + 11 * f, yy);
      ctx.stroke();
    }
  }
  // the lower masts, a little bigger at the heel
  for (const id of ['fore', 'main', 'mizzen'] as MastId[]) {
    const m = MASTS[id];
    spar(ctx, rnd, m.x, m.deck + 3, m.x, m.cap - 2, 3.2, 2.2);
    ctx.fillStyle = rgba('#2C2A28', 0.7);
    for (const f of [0.3, 0.62]) ctx.fillRect(m.x - 2.6, m.deck + (m.cap - m.deck) * f - 0.4, 5.2, 0.9);
    // the top: a small platform, and the cap above it
    pf(ctx, [m.x - 6.5, m.cap + 2.4, m.x + 6.5, m.cap + 2.4, m.x + 5.4, m.cap + 4.6, m.x - 5.4, m.cap + 4.6], '#7D6040', rnd, { alpha: 0.95, layers: 2, lite: true, ink: INK, inkA: 0.6, inkW: 0.35, speck: 0 });
  }
  // the course yards: a long spar with a lit top, the sail's head bent to it
  for (const id of ['fore', 'main'] as MastId[]) {
    const m = MASTS[id];
    const t = m.tiers[0]!;
    const hw = t.w / 2 + 5;
    spar(ctx, rnd, m.x - hw, t.yard - t.tilt * hw, m.x + hw, t.yard + t.tilt * hw, 1.15, 0.9);
  }
  // the spanker's gaff and boom on the mizzen, the gaff's jaws on the mast, topping lift and sheet
  spar(ctx, rnd, GAFF.jaw[0] - 1, GAFF.jaw[1], GAFF.peak[0], GAFF.peak[1], 1.5, 0.8);
  spar(ctx, rnd, GAFF.boomJaw[0] - 1, GAFF.boomJaw[1], GAFF.boomEnd[0], GAFF.boomEnd[1], 1.6, 0.9);
  rope(ctx, rnd, [[GAFF.peak[0], GAFF.peak[1]], [MASTS.mizzen.x, MASTS.mizzen.cap + 5]], 0.4);
  rope(ctx, rnd, [[GAFF.boomEnd[0], GAFF.boomEnd[1] + 0.4], [GAFF.boomEnd[0] + 4, gunwale(-146) - 0.6]], 0.4);
  // the bowsprit and its jibboom, with the martingale under
  spar(ctx, rnd, bs[0][0] - 8, bs[0][1] + 1.2, bs[1][0], bs[1][1], 2.7, 1.0);
  rope(ctx, rnd, [[bs[1][0] - 12, bs[1][1] + 1.4], [bs[0][0] + 6, gunwale(112) + 7]], 0.4);
  // the backstays from the mastheads aft to the rail
  rope(ctx, rnd, [[MASTS.main.x - 2, MASTS.main.cap + 1], [-116, gunwale(-116) - 1]], 0.4);
  rope(ctx, rnd, [[MASTS.fore.x - 2, MASTS.fore.cap + 1], [-6, gunwale(-6) - 1]], 0.35);
  granulate(cv, 8820, q, 0.6);
  return part(cv, q, B.x0, B.y0, B.w, B.h);
}

/** what stands above a lower mast's cap: the topmast and the topgallant mast, the upper yards, the truck. Painted
 *  in the ship's own frame; when the topmast comes down it is drawn turned about the cap (shipDraw.ts) */
export function paintTop(id: MastId, q: number): Part {
  const rnd = new Rand(8830 + id.length * 3);
  const m = MASTS[id];
  const half = id === 'mizzen' ? 16 : m.tiers[1]!.w / 2 + 6;
  const B = { x0: m.x - half, y0: m.truck - 12, w: half * 2, h: m.cap - m.truck + 20 };
  const { cv, ctx } = mk(B.x0, B.y0, B.w, B.h, q);
  // the shrouds of the topmast, drawn first
  rope(ctx, rnd, [[m.x - 0.4, m.cap - 34], [m.x - 5.5, m.cap + 3]], 0.4);
  rope(ctx, rnd, [[m.x + 0.4, m.cap - 34], [m.x + 5.5, m.cap + 3]], 0.4);
  spar(ctx, rnd, m.x, m.cap + 3, m.x, m.truck + 2, 1.6, 0.95);
  const tiers = m.tiers.slice(1);
  tiers.forEach((t, i) => {
    const hw = t.w / 2 + 4;
    spar(ctx, rnd, m.x - hw, t.yard - t.tilt * hw, m.x + hw, t.yard + t.tilt * hw, 0.95 - i * 0.1, 0.7);
  });
  // the truck at the head: a small turned cap
  pf(ctx, [m.x - 1.7, m.truck + 3, m.x + 1.7, m.truck + 3, m.x + 1.4, m.truck - 1.6, m.x - 1.4, m.truck - 1.6], '#5A3E26', rnd, { alpha: 0.95, layers: 2, lite: true, ink: INK, inkA: 0.6, inkW: 0.3, speck: 0 });
  if (id === 'mizzen') {
    // the signal gaff of the mizzen, short, with its halyard
    rope(ctx, rnd, [[m.x, m.truck + 3], [GAFF.peak[0] + 2, GAFF.peak[1] - 3]], 0.35);
  }
  granulate(cv, 8830 + id.length, q, 0.6);
  return part(cv, q, B.x0, B.y0, B.w, B.h);
}

/* ------------------------------------------------------------------ the canvas */

/** an irregular blob (n points round an ellipse): a stain, a faded patch of canvas */
const blob = (cx: number, cy: number, rx: number, ry: number, rnd: Rand, n = 9): number[] => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = rnd.range(0.7, 1.15);
    out.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r);
  }
  return out;
};

/** the cloth's own tone: a tan from the boats' sails, worn darker on the courses and kept paler aloft, each sail its own */
const clothTone = (rnd: Rand, tier: number): string => {
  const t = mix(rnd.pick(CANVAS), '#C9A56E', rnd.range(0, 0.28));
  return tier === 0 ? mix(t, '#8A6C48', rnd.range(0.12, 0.26)) : tier === 3 ? mix(t, '#F2E6C4', rnd.range(0.2, 0.36)) : mix(t, tier === 1 ? '#A98558' : '#F0DDB0', rnd.range(0.04, 0.2));
};

/** a square sail's outline in the flat: the head straight to the yard, the leeches belly out a little (the cloth full of
 *  wind), the foot scalloped between the bolt ropes, each sail cut its own way */
function clothOutline(w: number, h: number, n: number, rnd: Rand): { poly: number[]; bulge: number } {
  const bulge = w * rnd.range(0.03, 0.055);
  const rise = rnd.range(0.5, 1.15);
  const pts: Pt[] = [];
  for (let i = 0; i <= 6; i++) pts.push([(w * i) / 6, rnd.range(-0.2, 0.25)]);
  for (let i = 1; i <= 5; i++) pts.push([w + bulge * Math.sin((Math.PI * i) / 6) + rnd.range(-0.25, 0.25), (h * i) / 6]);
  for (let k = n - 1; k >= 0; k--) {
    for (let t = k === n - 1 ? 1 : 0.75; t >= 0; t -= 0.25) {
      pts.push([(w * (k + t)) / n + rnd.range(-0.15, 0.15), h - rise * Math.sin(Math.PI * t) * (0.7 + 0.3 * Math.sin(k * 1.9)) + rnd.range(-0.18, 0.18)]);
    }
  }
  for (let i = 5; i >= 1; i--) pts.push([-bulge * Math.sin((Math.PI * i) / 6) + rnd.range(-0.25, 0.25), (h * i) / 6]);
  return { poly: flat(pts), bulge };
}

/** a flat sail cloth, painted once (w x h units, a little margin), as the boats' canvas is painted: glazes, a belly (lit
 *  on the upper left, falling to shade toward the leeward leech and the foot, each cloth puckered between its seams),
 *  seams that follow the swell of the cloth, a scalloped foot, a darker weathered edge, stains and sun-fade, reef bands
 *  with their points. The composer warps it further (the foot sags, backed it bellies the other way). `tier`: 0 the
 *  course, 1 and 2 the topsails, 3 the topgallant. */
export function paintCloth(w: number, h: number, seed: number, reefs: number, q: number, tier = 0): Part {
  const rnd = new Rand(seed);
  const { cv, ctx } = mk(-4, -4, w + 8, h + 8, q);
  const n = Math.max(5, Math.round(w / rnd.range(5.8, 7.4)));
  const { poly, bulge } = clothOutline(w, h, n, rnd);
  const base = clothTone(rnd, tier);
  const shade = mix(base, '#7A5060', 0.5);
  ctx.fillStyle = rgba(mix(base, '#C4A878', 0.12), 0.97);
  tracePoly(ctx, poly);
  ctx.fill();
  pf(ctx, poly, base, rnd, { alpha: 0.9, layers: 4, amp: 0.02, ink: INK, inkA: 0.7, inkW: 0.62, speck: Math.round(w * h * 0.035), pool: 1.5, light: '#FFF8E4', shade, lightA: 0.3, shadeA: 0.4 });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // irregular washes: pigment that dried darker in a few places, and a sun-faded patch toward the upper left
  for (let i = 0; i < 5; i++) feather(ctx, blob(rnd.range(0.1, 0.9) * w, rnd.range(0.1, 0.9) * h, rnd.range(0.12, 0.3) * w, rnd.range(0.12, 0.3) * h, rnd), i % 2 ? mix(base, '#7A5A3A', 0.45) : '#FFF6DC', i % 2 ? 0.2 : 0.26, rnd, 4, 0.95, 0.4, 0.12);
  // the belly: a broad light on the upper left, the whole cloth falling to shade toward the leeward leech and the foot
  const lit = ctx.createRadialGradient(w * 0.3, h * 0.36, 0, w * 0.3, h * 0.36, w * 0.78);
  lit.addColorStop(0, rgba('#FFF0CC', 0.26));
  lit.addColorStop(0.55, rgba('#FFF4D6', 0.08));
  lit.addColorStop(1, rgba('#FFF4D6', 0));
  ctx.fillStyle = lit;
  ctx.fillRect(-2, -2, w + 4, h + 4);
  const lee = ctx.createLinearGradient(w * 0.38, 0, w, 0);
  lee.addColorStop(0, rgba(shade, 0));
  lee.addColorStop(1, rgba(shade, 0.62));
  ctx.fillStyle = lee;
  ctx.fillRect(-2, -2, w + 4, h + 4);
  const down = ctx.createLinearGradient(0, h * 0.4, 0, h);
  down.addColorStop(0, rgba(shade, 0));
  down.addColorStop(1, rgba(shade, 0.42));
  ctx.fillStyle = down;
  ctx.fillRect(-2, h * 0.4, w + 4, h * 0.6 + 2);
  // each cloth puckers between its seams: lit along its weather side, shaded toward the next seam, more so toward the lee
  const sx = (k: number): number => (w * k) / n;
  for (let k = 0; k < n; k++) {
    const gp = ctx.createLinearGradient(sx(k), 0, sx(k + 1), 0);
    gp.addColorStop(0, rgba('#FFF4D6', 0.12 * (1.3 - k / n)));
    gp.addColorStop(0.45, rgba('#FFF4D6', 0));
    gp.addColorStop(1, rgba(shade, 0.12 * (0.6 + 0.8 * (k / n)) * rnd.range(0.8, 1.2)));
    ctx.fillStyle = gp;
    ctx.fillRect(sx(k) - 0.1, -1, sx(k + 1) - sx(k) + 0.2, h + 2);
  }
  // the seams: they follow the cloth's swell (fanning out in the middle, as the leeches do), a lit edge beside each
  const fan = bulge / (w / 2);
  for (let k = 1; k < n; k++) {
    const x = sx(k) + rnd.range(-0.25, 0.25);
    const pts: Pt[] = [];
    for (let y = 0; y <= h + 0.1; y += h / 5) pts.push([x + (x - w / 2) * fan * Math.sin((Math.PI * y) / h) + 0.35 * Math.sin(y * 0.3 + k), y]);
    inkDashes(ctx, flat(pts), rnd, { color: '#4A3C2C', alpha: 0.52, w: 0.45, closed: false, dash: [30, 80], gap: [0.5, 2.2] });
    brush(ctx, pts.map(([px, py]) => [px + 0.6, py] as Pt), 0.55, '#FFF8E2', 0.15, 0.9);
    // stitching beside the seam: a faint running line
    inkDashes(ctx, flat(pts.map(([px, py]) => [px - 0.55, py] as Pt)), rnd, { color: '#5A4A38', alpha: 0.22, w: 0.22, closed: false, dash: [1.1, 1.6], gap: [0.8, 1.2] });
  }
  // the weathered edge: the tabling a shade lighter, then the leeches and the foot darkened by sun, salt and tar
  ctx.strokeStyle = rgba('#F7EFD6', 0.42);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(1.4, 0.7, w - 2.8, h - 1.4);
  ctx.strokeStyle = rgba('#4A3C2E', 0.4);
  ctx.lineWidth = 0.4;
  ctx.setLineDash([0.9, 0.7]);
  ctx.strokeRect(2.4, 1.5, w - 4.8, h - 3);
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  for (const [lw, a] of [[4.4, 0.14], [2.2, 0.18], [1, 0.2]] as const) {
    ctx.strokeStyle = rgba(mix(shade, '#3A2C20', 0.4), a);
    ctx.lineWidth = lw;
    tracePoly(ctx, poly);
    ctx.stroke();
  }
  // reef bands: a stitched band across, the reef points hanging from it in knots of different lengths
  for (let r = 1; r <= reefs; r++) {
    const y = (h * r) / (reefs + 1.3);
    ctx.fillStyle = rgba(mix(base, '#9A8456', 0.5), 0.5);
    ctx.fillRect(0, y, w, 1.6);
    for (const dy of [0.12, 1.5]) inkDashes(ctx, [0, y + dy, w, y + dy + rnd.range(-0.15, 0.15)], rnd, { color: '#40342A', alpha: 0.55, w: 0.3, closed: false, dash: [14, 40], gap: [0.4, 1.4] });
    for (let x = 2.5 + rnd.range(0, 1.5); x < w - 1.5; x += 3.6 + rnd.range(0, 1.8)) {
      const l = rnd.range(2.2, 4);
      ctx.strokeStyle = rgba('#3F3022', 0.6);
      ctx.lineWidth = 0.34;
      ctx.beginPath();
      ctx.moveTo(x, y + 1.5);
      ctx.quadraticCurveTo(x + rnd.range(-0.6, 0.9), y + 1.5 + l * 0.5, x + rnd.range(-0.5, 0.8), y + 1.5 + l);
      ctx.stroke();
      ctx.fillStyle = rgba('#3F3022', 0.7);
      ctx.beginPath();
      ctx.arc(x + 0.2, y + 1.5 + l, 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // sea-damp and weather: a grey wash at the foot, tar and rust stains, mildew freckles
  const gr = ctx.createLinearGradient(0, h * 0.6, 0, h);
  gr.addColorStop(0, rgba('#8A8470', 0));
  gr.addColorStop(1, rgba('#7A745F', 0.32));
  ctx.fillStyle = gr;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  for (let i = 0; i < 4; i++) {
    const x = rnd.range(2, w - 2);
    brush(ctx, [[x, 0.4], [x + rnd.range(-0.6, 0.6), rnd.range(0.2, 0.5) * h]], rnd.range(0.7, 1.5), '#8A5A34', rnd.range(0.12, 0.24), 0.95);
  }
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = rgba('#7A6E52', rnd.range(0.06, 0.18));
    ctx.beginPath();
    ctx.ellipse(rnd.range(2, w - 2), rnd.range(2, h - 2), rnd.range(1.2, 4.5), rnd.range(0.7, 2.4), rnd.range(-0.5, 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  granulate(cv, seed + 1, q, 1);
  return part(cv, q, -4, -4, w + 8, h + 8);
}

/** a fore-and-aft sail (a jib, a staysail, the spanker, the gaff topsail): its corners given in the ship's frame, the
 *  luff taut to its stay, the leech and foot bowed out with the belly (the foot scalloped between its cloths), painted
 *  in place: lit toward the upper left and the luff, falling to shade at the leech and the foot */
export function paintFA(corners: Pt[], seed: number, q: number, bow = 0.07): Part {
  const rnd = new Rand(seed);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - 5;
  const y0 = Math.floor(Math.min(...ys)) - 5;
  const w = Math.ceil(Math.max(...xs)) + 5 - x0;
  const h = Math.ceil(Math.max(...ys)) + 5 - y0;
  const { cv, ctx } = mk(x0, y0, w, h, q);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const footEdge = corners.length === 3 ? 1 : 2;
  // each edge bows outward (the sail's roach and the belly's curve); the foot is scalloped, the luff stays nearly straight
  const pts: Pt[] = [];
  corners.forEach((p, i) => {
    const nx = corners[(i + 1) % corners.length]!;
    const l = Math.hypot(nx[0] - p[0], nx[1] - p[1]);
    const mx = (p[0] + nx[0]) / 2;
    const my = (p[1] + nx[1]) / 2;
    const dl = Math.hypot(mx - cx, my - cy) || 1;
    const ox = (mx - cx) / dl;
    const oy = (my - cy) / dl;
    const k = i === 0 ? bow * 0.35 : bow * rnd.range(0.8, 1.25);
    const ns = Math.max(4, Math.round(l / 7));
    pts.push(p);
    for (let s = 1; s < ns; s++) {
      const t = s / ns;
      const sc = i === footEdge ? -0.7 * Math.abs(Math.sin(t * Math.PI * Math.max(2, Math.round(l / 9)))) : 0;
      const d = l * k * Math.sin(Math.PI * t) + sc + rnd.range(-0.15, 0.15);
      pts.push([p[0] + (nx[0] - p[0]) * t + ox * d, p[1] + (nx[1] - p[1]) * t + oy * d]);
    }
  });
  const poly = flat(pts);
  const base = clothTone(rnd, 1);
  const shade = mix(base, '#7A5060', 0.5);
  ctx.fillStyle = rgba(mix(base, '#C4A878', 0.12), 0.97);
  tracePoly(ctx, poly);
  ctx.fill();
  pf(ctx, poly, base, rnd, { alpha: 0.9, layers: 4, amp: 0.02, ink: INK, inkA: 0.7, inkW: 0.6, speck: Math.round(w * h * 0.02), pool: 1.5, light: '#FFF8E4', shade, lightA: 0.3, shadeA: 0.4 });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  for (let i = 0; i < 4; i++) feather(ctx, blob(x0 + rnd.range(0.2, 0.8) * w, y0 + rnd.range(0.2, 0.8) * h, rnd.range(0.1, 0.22) * w, rnd.range(0.1, 0.22) * h, rnd), i % 2 ? mix(base, '#7A5A3A', 0.45) : '#FFF6DC', i % 2 ? 0.2 : 0.26, rnd, 4, 0.95, 0.4, 0.12);
  // the belly: light across the upper left and the luff, shade at the leech and the foot
  const A = corners[0]!;
  const Bc = corners[1]!;
  const C = corners[corners.length - 1]!;
  const lit = ctx.createRadialGradient(A[0] * 0.6 + cx * 0.4 - 4, A[1] * 0.5 + cy * 0.5 - 4, 0, cx, cy, Math.max(w, h) * 0.75);
  lit.addColorStop(0, rgba('#FFF0CC', 0.26));
  lit.addColorStop(0.5, rgba('#FFF4D6', 0.06));
  lit.addColorStop(1, rgba(shade, 0.4));
  ctx.fillStyle = lit;
  ctx.fillRect(x0, y0, w, h);
  // the cloths, parallel to the foot, each puckered a little between its seams; the seams bowed with the belly
  const quad = corners.length === 4;
  const nCl = Math.max(6, Math.round(Math.hypot(Bc[0] - A[0], Bc[1] - A[1]) / 6.5));
  for (let k = 1; k < nCl; k++) {
    const f = k / nCl;
    const p0: Pt = quad ? [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f] : [A[0] + (Bc[0] - A[0]) * f, A[1] + (Bc[1] - A[1]) * f];
    const p1: Pt = quad ? [Bc[0] + (corners[2]![0] - Bc[0]) * f, Bc[1] + (corners[2]![1] - Bc[1]) * f] : [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f];
    const sag = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 0.05;
    const mid: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + sag];
    const seam = smoothPoly([p0, mid, p1], 5, false);
    inkDashes(ctx, seam, rnd, { color: '#5A4C3A', alpha: 0.34, w: 0.34, closed: false, dash: [14, 40], gap: [0.5, 2.2] });
    brush(ctx, [p0, mid, p1].map(([px, py]) => [px, py - 0.6] as Pt), 0.4, '#FFF8E2', 0.2, 0.9);
  }
  ctx.lineJoin = 'round';
  for (const [lw, a] of [[3.4, 0.1], [1.7, 0.14], [0.8, 0.16]] as const) {
    ctx.strokeStyle = rgba(mix(shade, '#3A2C20', 0.4), a);
    ctx.lineWidth = lw;
    tracePoly(ctx, poly);
    ctx.stroke();
  }
  const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
  g.addColorStop(0, rgba('#FFF8E4', 0.1));
  g.addColorStop(1, rgba('#7A745F', 0.22));
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, w, h);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rgba('#7A6E52', rnd.range(0.06, 0.16));
    ctx.beginPath();
    ctx.ellipse(x0 + rnd.range(0.15, 0.85) * w, y0 + rnd.range(0.15, 0.85) * h, rnd.range(1.5, 4.5), rnd.range(0.8, 2.2), rnd.range(-1, 1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  granulate(cv, seed + 1, q, 1);
  return part(cv, q, x0, y0, w, h);
}

/** point in polygon (the corners of a sail) */
function inside(poly: Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** a patch of other cloth sewn on by hand: a rough, many-cornered piece (never a rectangle), a shadow under its curled
 *  edge, a lit upper left, a running stitch round it inset from the edge, cross stitches at its corners, here and there
 *  a seam between two scraps */
function sewnPatch(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, rnd: Rand, col: string): void {
  const n = rnd.int(6, 8);
  const asp = rnd.range(0.7, 1.4);
  const rot = rnd.range(-0.5, 0.5);
  const poly: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd.range(-0.18, 0.18);
    const c = Math.cos(a);
    const s = Math.sin(a);
    // a rounded square's radius: the corners reach out, the sides do not
    const r = (size * rnd.range(0.82, 1.12)) / Math.pow(Math.pow(Math.abs(c), 3.2) + Math.pow(Math.abs(s), 3.2), 1 / 3.2);
    const px = c * r * asp;
    const py = (s * r) / asp;
    poly.push(cx + px * Math.cos(rot) - py * Math.sin(rot), cy + px * Math.sin(rot) + py * Math.cos(rot));
  }
  ctx.fillStyle = rgba('#2A2018', 0.16);
  tracePoly(ctx, poly.map((v, i) => v + (i % 2 ? 0.8 : 0.5)));
  ctx.fill();
  pf(ctx, poly, col, rnd, { alpha: 0.95, layers: 3, lite: true, ink: INK, inkA: 0.6, inkW: 0.4, speck: Math.round(size * 2.5), pool: 1.2, grain: 0 });
  // a scrap's own seam across, the cloth's weave
  if (rnd.next() < 0.5) {
    const sx = cx + rnd.range(-0.3, 0.3) * size;
    inkDashes(ctx, [sx - size * 0.2, cy - size * 0.9, sx + size * 0.2, cy + size * 0.9], rnd, { color: '#3A2A1C', alpha: 0.4, w: 0.3, closed: false, dash: [10, 20], gap: [0.4, 1] });
  }
  // the curled edge, lit on the upper left
  ctx.strokeStyle = rgba('#FFF4D6', 0.45);
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let i = 0; i <= Math.floor(n / 2); i++) {
    const k = ((i + n - 1) % n) * 2;
    if (i) ctx.lineTo(poly[k]!, poly[k + 1]!);
    else ctx.moveTo(poly[k]!, poly[k + 1]!);
  }
  ctx.stroke();
  // the running stitch, inset
  const ins = poly.map((v, i) => (i % 2 ? cy + (v - cy) * 0.78 : cx + (v - cx) * 0.78));
  ctx.setLineDash([0.9, 0.75]);
  ctx.strokeStyle = rgba('#F3E8CA', 0.4);
  ctx.lineWidth = 0.34;
  tracePoly(ctx, ins.map((v, i) => v + (i % 2 ? 0.2 : 0.15)));
  ctx.stroke();
  ctx.strokeStyle = rgba('#241A12', 0.78);
  ctx.lineWidth = 0.3;
  tracePoly(ctx, ins);
  ctx.stroke();
  ctx.setLineDash([]);
  // cross stitches at the corners, a few short ties at the edge
  ctx.lineWidth = 0.28;
  for (let i = 0; i < n; i += 2) {
    const x = ins[i * 2]!;
    const y = ins[i * 2 + 1]!;
    ctx.beginPath();
    ctx.moveTo(x - 0.55, y - 0.55);
    ctx.lineTo(x + 0.55, y + 0.55);
    ctx.moveTo(x + 0.55, y - 0.55);
    ctx.lineTo(x - 0.55, y + 0.55);
    ctx.stroke();
  }
}

/** a ragged tear: a jagged slit along the cloth (a gap, with the sea-toned dark behind it), wide in the middle and
 *  tapering to nothing, its edges notched, pale threads fraying from both lips, a short side-rip off it */
function ragged(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, wid: number, rnd: Rand, branch = 1): void {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const steps = rnd.int(8, 12);
  const L: number[] = [];
  const R: number[] = [];
  let wob = 0;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    wob += rnd.gauss() * wid * 0.35;
    wob *= 0.8;
    const cx = x + dx * len * t - dy * wob;
    const cy = y + dy * len * t + dx * wob;
    const hw = wid * Math.pow(Math.sin(Math.PI * t), 0.8) * rnd.range(0.5, 1.25) + (k % 2 ? 0.25 : 0);
    L.push(cx - dy * hw * rnd.range(0.6, 1.1), cy + dx * hw * rnd.range(0.6, 1.1));
    R.push(cx + dy * hw * rnd.range(0.6, 1.1), cy - dx * hw * rnd.range(0.6, 1.1));
  }
  const poly: number[] = [...L];
  for (let i = R.length - 2; i >= 0; i -= 2) poly.push(R[i]!, R[i + 1]!);
  // the gap, deeper in the middle
  ctx.fillStyle = rgba('#74848C', 0.8);
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.fillStyle = rgba('#38444C', 0.4);
  tracePoly(ctx, poly.map((v, i) => (i % 2 ? y + dy * len * 0.5 + (v - y - dy * len * 0.5) * 0.55 : x + dx * len * 0.5 + (v - x - dx * len * 0.5) * 0.55)));
  ctx.fill();
  ctx.strokeStyle = rgba('#241A12', 0.8);
  ctx.lineWidth = 0.42;
  tracePoly(ctx, poly);
  ctx.stroke();
  // the frayed lips: pale threads standing off the cut, a few long ones hanging
  for (let i = 0; i < poly.length / 2; i++) {
    if (rnd.next() < 0.45) continue;
    const px = poly[i * 2]!;
    const py = poly[i * 2 + 1]!;
    const a = ang + (i < L.length / 2 ? 1 : -1) * rnd.range(0.9, 2.2);
    const l = rnd.range(0.5, 1.5) * (rnd.next() < 0.15 ? 2.2 : 1);
    ctx.strokeStyle = rgba(rnd.next() < 0.7 ? '#F1E6C8' : '#8A7552', 0.62);
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + Math.cos(a) * l * 0.6, py + Math.sin(a) * l * 0.6 + 0.2, px + Math.cos(a) * l, py + Math.sin(a) * l + 0.5);
    ctx.stroke();
  }
  if (branch > 0 && rnd.next() < 0.8) {
    const f = rnd.range(0.35, 0.65);
    ragged(ctx, x + dx * len * f, y + dy * len * f, len * rnd.range(0.2, 0.32), ang + (rnd.next() < 0.5 ? 1 : -1) * rnd.range(0.35, 0.8), wid * 0.5, rnd, 0);
  }
}

/** a corner torn away: a ragged bite out of the clew, the sea-toned dark showing, its edge notched and frayed */
function chunk(ctx: CanvasRenderingContext2D, v: Pt, p: Pt, n: Pt, a: number, b: number, rnd: Rand): void {
  const pts: number[] = [v[0] + (p[0] - v[0]) * a, v[1] + (p[1] - v[1]) * a];
  const m = 5;
  for (let i = 1; i < m; i++) {
    const t = i / m;
    const ex = v[0] + (p[0] - v[0]) * a * (1 - t) + (n[0] - v[0]) * b * t;
    const ey = v[1] + (p[1] - v[1]) * a * (1 - t) + (n[1] - v[1]) * b * t;
    const k = 0.25 + 0.25 * Math.sin(Math.PI * t) + (i % 2 ? 0.1 : -0.06) + rnd.range(-0.05, 0.05);
    pts.push(ex + (v[0] - ex) * k, ey + (v[1] - ey) * k);
  }
  pts.push(v[0] + (n[0] - v[0]) * b, v[1] + (n[1] - v[1]) * b, v[0] + (n[0] - v[0]) * b * 0.5 - (n[0] - v[0]) * 3, v[1] + (n[1] - v[1]) * b * 0.5 - (n[1] - v[1]) * 3, v[0] + (p[0] - v[0]) * a * 0.5 - (p[0] - v[0]) * 3, v[1] + (p[1] - v[1]) * a * 0.5 - (p[1] - v[1]) * 3);
  ctx.fillStyle = rgba('#74848C', 0.8);
  tracePoly(ctx, pts);
  ctx.fill();
  ctx.strokeStyle = rgba('#241A12', 0.7);
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  for (let i = 0; i < m + 1; i++) {
    if (i) ctx.lineTo(pts[i * 2]!, pts[i * 2 + 1]!);
    else ctx.moveTo(pts[0]!, pts[1]!);
  }
  ctx.stroke();
  ctx.strokeStyle = rgba('#F1E6C8', 0.6);
  ctx.lineWidth = 0.22;
  for (let i = 0; i < m; i++) {
    const px = pts[i * 2]!;
    const py = pts[i * 2 + 1]!;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (v[0] - px) * 0.0 + rnd.range(-0.6, 0.6), py + rnd.range(0.4, 1.6));
    ctx.stroke();
  }
}

/** torn and patched canvas laid over a sail (the corners of the sail's own outline in its frame, `box` the Part's box):
 *  several ragged tears of different lengths with a side-rip, a corner torn away, and rough-cut patches of other cloth
 *  stitched on, as damage.ts sews them for the boats */
export function paintTears(box: { x0: number; y0: number; w: number; h: number }, poly: Pt[], seed: number, q: number): Part {
  const rnd = new Rand(seed);
  const { cv, ctx } = mk(box.x0, box.y0, box.w, box.h, q);
  ctx.save();
  tracePoly(ctx, flat(poly));
  ctx.clip();
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const w = x1 - x0;
  const h = y1 - y0;
  const spot = (mx: number, my: number): Pt => {
    for (let i = 0; i < 30; i++) {
      const x = x0 + rnd.range(mx, 1 - mx) * w;
      const y = y0 + rnd.range(my, 1 - my) * h;
      if (inside(poly, x, y) && inside(poly, x + w * 0.04, y + h * 0.06)) return [x, y];
    }
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  };
  const unit = Math.min(w, h);
  const cols = ['#B5683F', '#E8E2D0', '#8A9AA6', '#6F8A60', '#D9B785', '#9C5A3E', '#C99B4A', '#7E8FA0'];
  const nP = 1 + (rnd.next() < 0.7 ? 1 : 0);
  for (let i = 0; i < nP; i++) {
    const [px, py] = spot(0.18, 0.2);
    sewnPatch(ctx, px, py, Math.min(unit * rnd.range(0.12, 0.2), 5.2), rnd, rnd.pick(cols));
  }
  const nS = 2 + (rnd.next() < 0.5 ? 1 : 0);
  for (let i = 0; i < nS; i++) {
    const [sx, sy] = spot(0.12, 0.2);
    const sq = poly.length === 4;
    const ang = sq ? Math.PI / 2 + rnd.range(-0.55, 0.55) : rnd.range(0, Math.PI * 2);
    ragged(ctx, sx, sy, Math.min(h * rnd.range(0.32, 0.5), w * 0.55), ang, rnd.range(1.1, 2), rnd);
  }
  if (poly.length >= 3) {
    const v = poly.length === 4 ? 2 : 2;
    chunk(ctx, poly[v]!, poly[v - 1]!, poly[(v + 1) % poly.length]!, rnd.range(0.12, 0.2), rnd.range(0.12, 0.2), rnd);
  }
  ctx.restore();
  granulate(cv, seed + 3, q, 0.7);
  return part(cv, q, box.x0, box.y0, box.w, box.h);
}

/** canvas gathered up to its yard: a lumpy bundle of folds, lit from the upper left (64 x 9 units) */
export function paintBunt(q: number): Part {
  const rnd = new Rand(8850);
  const w = 64;
  const { cv, ctx } = mk(-3, -3, w + 6, 15, q);
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const x = (w * i) / 16;
    top.push([x, 0.5 + rnd.range(-0.6, 0.6)]);
    bot.push([x, 7.2 + 1.8 * Math.sin(i * 1.7) + rnd.range(-0.8, 0.8) + 1.5 * Math.sin((i / 16) * Math.PI)]);
  }
  pf(ctx, flat([...top, ...bot.reverse()]), '#E2D6B8', rnd, { alpha: 0.92, layers: 4, ink: INK, inkA: 0.6, inkW: 0.5, speck: 14, light: '#FFF8E4', shade: '#7A7088' });
  ctx.save();
  for (let i = 1; i < 14; i++) {
    const x = (w * i) / 14 + rnd.range(-1, 1);
    inkDashes(ctx, [x, 1, x + rnd.range(-1.5, 1.5), 7.5], rnd, { color: '#4A3C2E', alpha: 0.45, w: 0.4, closed: false, dash: [8, 12], gap: [0.3, 0.8] });
  }
  // the gaskets: ties round the bundle
  for (const f of [0.18, 0.5, 0.82]) {
    ctx.strokeStyle = rgba('#3A2E22', 0.6);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(w * f, 0.5);
    ctx.lineTo(w * f + 0.8, 8.4);
    ctx.stroke();
  }
  ctx.restore();
  granulate(cv, 8851, q, 0.7);
  return part(cv, q, -3, -3, w + 6, 15);
}

/** a splintered stump: the jagged break where a topmast has gone (drawn at the cap, 8 x 7 units, the foot at the origin) */
export function paintSplinter(q: number): Part {
  const rnd = new Rand(8860);
  const { cv, ctx } = mk(-5, -9, 10, 11, q);
  const pts: Pt[] = [[-2.4, 1], [-2.1, -3], [-1.4, -4.2], [-1.2, -6.6], [-0.2, -4.4], [0.4, -7.4], [1, -4.2], [1.9, -5.4], [2.3, -2], [2.4, 1]];
  pf(ctx, flat(pts), '#B69A6A', rnd, { alpha: 0.95, layers: 3, lite: true, ink: INK, inkA: 0.65, inkW: 0.38, speck: 2, light: '#F0E0B4', shade: '#5A4630' });
  granulate(cv, 8861, q, 0.5);
  return part(cv, q, -5, -9, 10, 11);
}

/** a headsail furled along its stay: a lumpy roll of canvas, thicker than the stay, wrapped round with creases, ties
 *  (gaskets) every few units, a lit top and a shaded belly (24 x 6 units; drawn in tiles along the stay, three variants) */
export function paintRoll(q: number, k: number): Part {
  const rnd = new Rand(8870 + k * 13);
  const W = 24;
  const { cv, ctx } = mk(-2, -4, W + 4, 10, q);
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = (W * i) / 12;
    const b = 1 + 0.35 * Math.sin(i * 1.3 + k) + rnd.range(-0.18, 0.18);
    top.push([x, -2.2 * b + 0.6]);
    bot.push([x, 2.1 * b + 0.8 + rnd.range(-0.15, 0.15)]);
  }
  const base = mix(rnd.pick(CANVAS), '#C9A56E', 0.2);
  pf(ctx, flat([...top, ...bot.reverse()]), base, rnd, { alpha: 0.94, layers: 4, ink: INK, inkA: 0.65, inkW: 0.5, speck: 14, light: '#FFF8E4', shade: mix(base, '#5A4A5E', 0.55), lightA: 0.4, shadeA: 0.5, dash: [5, 12], gap: [0.3, 0.9] });
  ctx.save();
  // the wrap: slanting creases round the roll, each lit on its upper edge
  for (let x = 0.5; x < W - 0.5; x += rnd.range(1.3, 2.4)) {
    const a = rnd.range(0.5, 1.2);
    inkDashes(ctx, [x, -2.2, x + a * 2, 2.8], rnd, { color: '#4A3C2E', alpha: 0.45, w: 0.34, closed: false, dash: [6, 12], gap: [0.3, 0.8] });
    brush(ctx, [[x + 0.4, -2.1], [x + a * 2 + 0.4, 2.5]], 0.4, '#FFF8E2', 0.28, 0.9);
  }
  // the lower belly in shade, the top lit
  const g = ctx.createLinearGradient(0, -2.5, 0, 3);
  g.addColorStop(0, rgba('#FFF4D6', 0.3));
  g.addColorStop(0.45, rgba('#FFF4D6', 0));
  g.addColorStop(1, rgba('#3A3040', 0.4));
  ctx.fillStyle = g;
  ctx.fillRect(-1, -3, W + 2, 7);
  ctx.restore();
  // the gaskets: ties round the roll, with a knot and a loose end
  for (const f of [0.14, 0.5, 0.86]) {
    const x = W * f + rnd.range(-0.5, 0.5);
    ctx.strokeStyle = rgba('#2E2318', 0.8);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, -2.5);
    ctx.quadraticCurveTo(x + 0.9, 0.4, x + 0.2, 3.1);
    ctx.stroke();
    ctx.strokeStyle = rgba('#EFE0B8', 0.4);
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(x - 0.35, -2.4);
    ctx.quadraticCurveTo(x + 0.5, 0.4, x - 0.1, 3);
    ctx.stroke();
    ctx.strokeStyle = rgba('#2E2318', 0.7);
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    ctx.moveTo(x + 0.2, 3.1);
    ctx.quadraticCurveTo(x + 0.8, 4, x + 0.4, 4.9);
    ctx.stroke();
  }
  granulate(cv, 8871 + k, q, 0.7);
  return part(cv, q, -2, -4, W + 4, 10);
}

/** one pennant: a swallow-tailed or pointed streamer of its industry's washed colour, hoist at the origin, flying to +x
 *  (14 x 6 units), painted like the boats' flags (ink under glazes): a cream or ochre band at the hoist, some with a
 *  stripe, a few sun-faded toward the fly, the fly's edge a little frayed; they read as a line of signal flags, not bunting */
export function paintPennant(i: number, q: number): Part {
  const rnd = new Rand(8900 + i * 17);
  const L = 12 + (i % 4);
  const hgt = 5.4 + (i % 3) * 0.5;
  const { cv, ctx } = mk(-1, -1, L + 3, hgt + 2, q * 1.6);
  const col = pennantColor(i);
  const swallow = i % 3 === 0;
  const j = (): number => rnd.range(-0.18, 0.18);
  const poly = swallow
    ? [0, 0, L * 0.5, 0.1 + j(), L, 0.4 + j(), L * 0.72, hgt / 2 + j(), L, hgt - 0.4 + j(), L * 0.5, hgt - 0.1 + j(), 0, hgt]
    : [0, 0, L * 0.5, hgt * 0.25 + j(), L, hgt / 2 - 0.3 + j(), L * 0.5, hgt * 0.75 + j(), 0, hgt];
  pf(ctx, poly, col, rnd, { alpha: 0.95, layers: 3, lite: true, ink: INK, inkA: 0.55, inkW: 0.32, speck: 3, light: mix(col, '#FFF3D6', 0.5), shade: mix(col, '#2A2038', 0.45), dash: [3, 8], gap: [0.3, 0.8] });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // the sun-faded ones: bleached toward the fly
  if (i % 5 === 1 || i % 7 === 3) {
    const g = ctx.createLinearGradient(L * 0.25, 0, L, 0);
    g.addColorStop(0, rgba('#F2E8CE', 0));
    g.addColorStop(1, rgba('#F2E8CE', 0.5));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, L, hgt);
  }
  // the hoist's band (cream or ochre) and, on some, a stripe along the fly
  ctx.fillStyle = rgba(i % 2 ? '#EFE4C4' : '#C9A25A', 0.62);
  ctx.fillRect(0, 0, L * (i % 2 ? 0.26 : 0.2), hgt);
  if (i % 3 === 1) {
    ctx.fillStyle = rgba(i % 2 ? '#2F3F52' : '#EFE4C4', 0.5);
    ctx.fillRect(L * 0.45, 0, L * 0.14, hgt);
  }
  // the weave and the sewn hem at the hoist
  ctx.strokeStyle = rgba('#2A2218', 0.4);
  ctx.lineWidth = 0.22;
  ctx.setLineDash([0.7, 0.6]);
  ctx.beginPath();
  ctx.moveTo(L * 0.27, 0.3);
  ctx.lineTo(L * 0.27, hgt - 0.3);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // the fray: a few threads off the fly's edge
  ctx.strokeStyle = rgba(mix(col, '#F2E8CE', 0.5), 0.6);
  ctx.lineWidth = 0.2;
  for (let k = 0; k < 3; k++) {
    const t = rnd.range(0.2, 0.8);
    const x = L * (swallow ? 0.9 : 0.9 - 0.8 * Math.abs(t - 0.5));
    ctx.beginPath();
    ctx.moveTo(x, hgt * t);
    ctx.lineTo(x + rnd.range(0.3, 1), hgt * t + rnd.range(-0.4, 0.5));
    ctx.stroke();
  }
  granulate(cv, 8901 + i, q * 1.6, 0.5);
  return part(cv, q * 1.6, -1, -1, L + 3, hgt + 2);
}

/* ------------------------------------------------------------------ the whole ship's art */

export interface SailArt {
  cloth: Part;
  tears: Part;
}
/** a fore-and-aft sail with the point it is hoisted from (its tack: where it shrinks to when it is lowered) */
export interface ForeAft extends SailArt {
  tack: Pt;
  /** the luff's head: the sail is doused by drawing it squeezed in toward the line from tack to head */
  head: Pt;
}
export interface ShipArt {
  q: number;
  hull: Part;
  base: Part;
  tops: Record<MastId, Part>;
  /** the square sails of the fore and the main, the course first */
  square: Record<'fore' | 'main', SailArt[]>;
  jibs: ForeAft[];
  staysails: ForeAft[];
  spanker: ForeAft;
  gaffTop: ForeAft;
  bunt: Part;
  /** the furled headsail's roll, three variants tiled along a stay */
  rolls: Part[];
  splinter: Part;
  pennants: Part[];
}

const FA_DEFS: Record<'jibs' | 'staysails', Pt[][]> = {
  jibs: [
    [[88, -126], [180, -48.5], [114, -56]],
    [[88, -109], [154, -40], [110, -46]],
    [[87, -93], [129, -31], [99, -36]],
  ],
  staysails: [
    [[7, -106], [73, -42], [30, -46]],
    [[-11, -114], [-80, -54], [-40, -49]],
  ],
};

const faSail = (corners: Pt[], seed: number, q: number, bow: number): ForeAft => {
  const cloth = paintFA(corners, seed, q, bow);
  const tears = paintTears({ x0: cloth.ox, y0: cloth.oy, w: cloth.w, h: cloth.h }, corners, seed + 50, q);
  // the tack is the corner lowest on the page nearest the bow (the jibs) or the one the sail is set from
  return { cloth, tears, tack: corners[1]!, head: corners[0]! };
};

/** paint everything (a few parts at a time: `tick` lets the page breathe between them) */
export async function paintShipArt(q: number, tick: () => Promise<void>): Promise<ShipArt> {
  const hull = paintHull(q);
  await tick();
  const base = paintBase(q);
  await tick();
  const tops = { fore: paintTop('fore', q), main: paintTop('main', q), mizzen: paintTop('mizzen', q) };
  await tick();
  const square = { fore: [] as SailArt[], main: [] as SailArt[] };
  let seed = 8700;
  for (const id of ['fore', 'main'] as const) {
    MASTS[id].tiers.forEach((t, i) => {
      const w = t.w;
      const h = t.foot - t.yard;
      const cloth = paintCloth(w, h, (seed += 7), i === 0 ? 1 : i === 3 ? 0 : 2, q, i);
      const tears = paintTears({ x0: -4, y0: -4, w: w + 8, h: h + 8 }, [[0, 0], [w, 0], [w, h], [0, h]], seed + 3, q);
      square[id].push({ cloth, tears });
    });
    await tick();
  }
  const jibs = FA_DEFS.jibs.map((c, i) => faSail(c, 8750 + i * 9, q, 0.05));
  const staysails = FA_DEFS.staysails.map((c, i) => faSail(c, 8780 + i * 9, q, 0.05));
  const spanker = faSail([GAFF.jaw, GAFF.peak, GAFF.boomEnd, GAFF.boomJaw], 8800 + 5, q, 0.04);
  const gaffTop = faSail([[-90.6, -77], [-90.4, -123], [-130, -100.6]], 8840, q, 0.05);
  // the corners that matter for lowering: a jib's tack is its second corner; the spanker's the jaw end, the topsail's its foot
  spanker.tack = [GAFF.jaw[0], GAFF.jaw[1]];
  gaffTop.tack = [-90.6, -77];
  gaffTop.head = [-90.4, -123];
  await tick();
  const bunt = paintBunt(q);
  const rolls = [0, 1, 2].map((k) => paintRoll(q, k));
  const splinter = paintSplinter(q);
  const pennants: Part[] = [];
  for (let i = 0; i < SHIP_N; i++) {
    pennants.push(paintPennant(i, q));
    if (i % 12 === 11) await tick();
  }
  return { q, hull, base, tops, square, jibs, staysails, spanker, gaffTop, bunt, rolls, splinter, pennants };
}

void clamp;
