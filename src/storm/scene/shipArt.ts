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
import { flat, granulate, inkDashes, mix, paintForm, smoothPoly, spriteCtx, streaks, brush, type Pt } from './boatInk';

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
const CANVAS = ['#E3D4AE', '#DCCBA2', '#E6D9BA', '#D8C698', '#E0D0AA'];
export const HULL_COL = '#2D353E';
const BAND = '#D8C795';

/** a part's canvas for a box in ship units, painted at q px per unit, origin = the box's top left */
const mk = (x0: number, y0: number, w: number, h: number, q: number) => spriteCtx(w, h, q, -x0, -y0);
const part = (cv: HTMLCanvasElement, q: number, x0: number, y0: number, w: number, h: number): Part => toPart(cv, q, x0, y0, w, h);

/** the 49 pennants' colours: one for each industry, all different, in the boats' muted watercolor register */
export function pennantColor(i: number): string {
  const h = (i * 137.508 + 12) % 360;
  const s = 0.5 + 0.12 * ((i * 5) % 3);
  const l = 0.46 + 0.07 * ((i * 7) % 3) + (h > 40 && h < 190 ? -0.03 : 0.03);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (v: number): string => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(b)}`;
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
  paintForm(ctx, house, '#B39A72', rnd, { alpha: 0.95, layers: 3, grain: 4, ink: INK, inkA: 0.6, inkW: 0.45, speck: 18, light: '#E6D2A4', shade: '#5A4630' });
  for (const wx of [-44, -34, -26]) paintForm(ctx, [wx, -39.5, wx + 5, -39.5, wx + 5, -34, wx, -34], '#2C3A42', rnd, lite);
  const boat: number[] = [];
  for (let x = 20; x <= 60; x += 4) boat.push(x, -30 - 6.5 * Math.sin(((x - 20) / 40) * Math.PI) * (1 - 0.3 * Math.abs((x - 40) / 20)));
  boat.push(60, gunwale(60) + 1, 20, gunwale(20) + 1);
  paintForm(ctx, boat, '#A8864E', rnd, { alpha: 0.95, layers: 3, grain: 3, ink: INK, inkA: 0.6, inkW: 0.45, speck: 12, light: '#E2C88A', shade: '#4F3A22' });
  for (const sx of [-5, 17, 90]) {
    // a capstan, a ventilator and the fore hatch: small dark-wood forms with a lit side
    const h = sx < 0 ? 5 : 4;
    paintForm(ctx, [sx - 2.2, gunwale(sx) + 1, sx - 1.6, gunwale(sx) - h, sx + 1.6, gunwale(sx) - h, sx + 2.4, gunwale(sx) + 1], '#6D5238', rnd, lite);
  }
  // the stern: a raised poop with a skylight, its taffrail on stanchions
  paintForm(ctx, [-140, -37, -140, -43, -112, -43, -112, -37], '#A58B63', rnd, { alpha: 0.95, layers: 2, grain: 2, ink: INK, inkA: 0.55, inkW: 0.4, speck: 4, light: '#E4D0A0', shade: '#58432E' });
  // the hull: dark glazes, grain along the planking
  paintForm(ctx, hull, HULL_COL, rnd, { alpha: 0.97, layers: 5, grain: 12, ink: INK, inkA: 0.72, inkW: 0.8, speck: 160, pool: 1.4, light: mix(HULL_COL, '#F2E6C8', 0.42), shade: mix(HULL_COL, '#1A1620', 0.5) });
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
    paintForm(ctx, [x, y, x + 5.2, y + 0.2, x + 5.2, y + 3.6, x, y + 3.5], '#1D2229', rnd, { ...lite, alpha: 0.95, layers: 1, inkA: 0.4, inkW: 0.25 });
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
    paintForm(ctx, [wx, -30.8, wx + 5.4, -30.8, wx + 5.4, -25.6, wx, -25.6], '#E9D7A2', rnd, { ...lite, inkA: 0.6 });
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
  paintForm(ctx, [131, -33, 139, -35, 146, -31, 140, -29.5, 134, -28], '#C9AC72', rnd, lite);
  paintForm(ctx, [118, -23, 126, -23.5, 126, -21.5, 119, -21], '#2A2D30', rnd, lite);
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
  paintForm(ctx, poly, col, rnd, { alpha: 0.97, layers: 3, grain: 2, ink: INK, inkA: 0.75, inkW: 0.5, speck: 4, lite: l < 30, light: '#D6BA8C', shade: '#4A3220' });
}

/** a thin rope as a pen line with a few gaps (the standing rigging is drawn, not painted) */
function rope(ctx: CanvasRenderingContext2D, rnd: Rand, pts: Pt[], a = 0.55, w = 0.34): void {
  inkDashes(ctx, flat(pts), rnd, { color: '#2A2218', alpha: a, w, closed: false, dash: [40, 120], gap: [0.4, 1.6] });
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
    paintForm(ctx, [m.x - 6.5, m.cap + 2.4, m.x + 6.5, m.cap + 2.4, m.x + 5.4, m.cap + 4.6, m.x - 5.4, m.cap + 4.6], '#7D6040', rnd, { alpha: 0.95, layers: 2, lite: true, ink: INK, inkA: 0.6, inkW: 0.35, speck: 0 });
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
  paintForm(ctx, [m.x - 1.7, m.truck + 3, m.x + 1.7, m.truck + 3, m.x + 1.4, m.truck - 1.6, m.x - 1.4, m.truck - 1.6], '#5A3E26', rnd, { alpha: 0.95, layers: 2, lite: true, ink: INK, inkA: 0.6, inkW: 0.3, speck: 0 });
  if (id === 'mizzen') {
    // the signal gaff of the mizzen, short, with its halyard
    rope(ctx, rnd, [[m.x, m.truck + 3], [GAFF.peak[0] + 2, GAFF.peak[1] - 3]], 0.35);
  }
  granulate(cv, 8830 + id.length, q, 0.6);
  return part(cv, q, B.x0, B.y0, B.w, B.h);
}

/* ------------------------------------------------------------------ the canvas */

/** a polygon with its edges a little hand-cut (the sail's own outline, painted over by the glazes) */
const cut = (pts: Pt[], rnd: Rand, amp: number): Pt[] => pts.map(([x, y]) => [x + rnd.gauss() * amp, y + rnd.gauss() * amp] as Pt);

/** a flat sail cloth, painted once (w x h units, a little margin): glazes, wet light toward the upper left, panels sewn
 *  up and down with their seams in ink, a lighter tabling at the edges, reef bands, the damp stain at the foot. The
 *  composer warps it into a belly, so it is painted flat. */
export function paintCloth(w: number, h: number, seed: number, reefs: number, q: number): Part {
  const rnd = new Rand(seed);
  const { cv, ctx } = mk(-4, -4, w + 8, h + 8, q);
  const poly = flat(cut([[0, 0.3], [w * 0.5, -0.4], [w, 0], [w + 0.5, h * 0.5], [w, h], [w * 0.5, h + 0.5], [0, h - 0.3], [-0.4, h * 0.5]], rnd, 0.35));
  const base = rnd.pick(CANVAS);
  ctx.fillStyle = rgba(mix(base, '#B8AE98', 0.25), 0.97);
  tracePoly(ctx, poly);
  ctx.fill();
  paintForm(ctx, poly, base, rnd, { alpha: 0.9, layers: 4, amp: 0.02, ink: INK, inkA: 0.75, inkW: 0.75, speck: Math.round(w * h * 0.1), pool: 1.3, light: '#FFF8E4', shade: mix(base, '#6A5470', 0.5), lightA: 0.3, shadeA: 0.4 });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // the cloths: seams running down from the head, slightly bowed, each lit on one side
  const n = Math.max(5, Math.round(w / 6.5));
  for (let k = 1; k < n; k++) {
    const x = (w * k) / n + rnd.range(-0.5, 0.5);
    const pts: Pt[] = [];
    for (let y = 0; y <= h; y += h / 4) pts.push([x + 0.5 * Math.sin(y * 0.2 + k), y]);
    inkDashes(ctx, flat(pts), rnd, { color: '#4A3C2C', alpha: 0.5, w: 0.42, closed: false, dash: [20, 60], gap: [0.6, 3] });
    brush(ctx, pts.map(([px, py]) => [px + 0.55, py] as Pt), 0.5, '#FFF8E2', 0.2, 0.9);
  }
  // the tabling along the head and the leeches, the foot's rope
  ctx.strokeStyle = rgba('#F7EFD6', 0.5);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(1.1, 0.6, w - 2.2, h - 1.2);
  ctx.strokeStyle = rgba('#4A3C2E', 0.35);
  ctx.lineWidth = 0.35;
  ctx.strokeRect(2.2, 1.4, w - 4.4, h - 2.8);
  // reef bands: a stitched band across with the points (little ties) hanging from it
  for (let r = 1; r <= reefs; r++) {
    const y = (h * r) / (reefs + 1.3);
    ctx.fillStyle = rgba('#B9A67E', 0.45);
    ctx.fillRect(0, y, w, 1.5);
    inkDashes(ctx, [0, y + 0.1, w, y + 0.1], rnd, { color: '#40342A', alpha: 0.5, w: 0.32, closed: false, dash: [12, 40], gap: [0.4, 1.5] });
    for (let x = 3; x < w - 2; x += 4.5) {
      ctx.strokeStyle = rgba('#4A3C2E', 0.45);
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(x, y + 1.4);
      ctx.lineTo(x + 0.3, y + 3.3);
      ctx.stroke();
    }
  }
  // sea-damp and weather: a grey wash at the foot, a few mildew freckles
  const gr = ctx.createLinearGradient(0, h * 0.55, 0, h);
  gr.addColorStop(0, rgba('#8A8470', 0));
  gr.addColorStop(1, rgba('#8A8470', 0.26));
  ctx.fillStyle = gr;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rgba('#7A6E52', rnd.range(0.06, 0.16));
    ctx.beginPath();
    ctx.ellipse(rnd.range(2, w - 2), rnd.range(2, h - 2), rnd.range(1.5, 5), rnd.range(0.8, 2.6), rnd.range(-0.5, 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  granulate(cv, seed + 1, q, 0.8);
  return part(cv, q, -4, -4, w + 8, h + 8);
}

/** a fore-and-aft sail (a jib, a staysail, the spanker, the gaff topsail): its corners given in the ship's frame, the
 *  leech and foot bowed, painted in place */
export function paintFA(corners: Pt[], seed: number, q: number, bow = 0.07): Part {
  const rnd = new Rand(seed);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - 5;
  const y0 = Math.floor(Math.min(...ys)) - 5;
  const w = Math.ceil(Math.max(...xs)) + 5 - x0;
  const h = Math.ceil(Math.max(...ys)) + 5 - y0;
  const { cv, ctx } = mk(x0, y0, w, h, q);
  // each edge bows outward a little (the sail's roach and the belly's curve), so the cloth is not a straight triangle
  const pts: Pt[] = [];
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  corners.forEach((p, i) => {
    const nx = corners[(i + 1) % corners.length]!;
    pts.push(p);
    const mx = (p[0] + nx[0]) / 2;
    const my = (p[1] + nx[1]) / 2;
    const l = Math.hypot(nx[0] - p[0], nx[1] - p[1]);
    const dx = mx - cx;
    const dy = my - cy;
    const dl = Math.hypot(dx, dy) || 1;
    pts.push([mx + (dx / dl) * l * bow, my + (dy / dl) * l * bow]);
  });
  const poly = smoothPoly(cut(pts, rnd, 0.3), 5);
  const base = rnd.pick(CANVAS);
  ctx.fillStyle = rgba(mix(base, '#B8AE98', 0.25), 0.97);
  tracePoly(ctx, poly);
  ctx.fill();
  paintForm(ctx, poly, base, rnd, { alpha: 0.9, layers: 4, amp: 0.02, ink: INK, inkA: 0.75, inkW: 0.75, speck: Math.round(w * h * 0.04), pool: 1.3, light: '#FFF8E4', shade: mix(base, '#6A5470', 0.5), lightA: 0.3, shadeA: 0.4 });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // cloths running parallel to the foot, a lighter tabling and the damp stain
  const A = corners[0]!;
  const Bc = corners[1]!;
  const C = corners[corners.length - 1]!;
  for (let k = 1; k <= 7; k++) {
    const f = k / 8;
    const p0: Pt = [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f];
    const p1: Pt = [Bc[0] + (C[0] - Bc[0]) * f, Bc[1] + (C[1] - Bc[1]) * f];
    inkDashes(ctx, [p0[0], p0[1], p1[0], p1[1]], rnd, { color: '#5A4C3A', alpha: 0.28, w: 0.32, closed: false, dash: [20, 60], gap: [0.6, 3] });
  }
  const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
  g.addColorStop(0, rgba('#FFF8E4', 0.16));
  g.addColorStop(1, rgba('#8A8470', 0.2));
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, w, h);
  ctx.restore();
  granulate(cv, seed + 1, q, 0.8);
  return part(cv, q, x0, y0, w, h);
}

/** torn and patched canvas laid over a sail (the polygon `poly` in the same frame as the cloth, box = its box): ragged
 *  slits in ink with pale frayed edges, patches of tan and tarred cloth stitched on, a loose strip at the foot */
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
  const nP = 2 + (rnd.next() < 0.6 ? 1 : 0);
  for (let i = 0; i < nP; i++) {
    const pw = w * rnd.range(0.18, 0.3);
    const ph = h * rnd.range(0.16, 0.26);
    const px = x0 + rnd.range(0.08, 0.92 - pw / w) * w;
    const py = y0 + rnd.range(0.12, 0.86 - ph / h) * h;
    const col = rnd.pick(['#BFA57A', '#8E6E4C', '#C9B58A', '#A8896B']);
    paintForm(ctx, flat([[px, py], [px + pw, py + rnd.range(-0.6, 0.6)], [px + pw + rnd.range(-0.5, 0.5), py + ph], [px, py + ph + rnd.range(-0.5, 0.5)]]), col, rnd, { alpha: 0.9, layers: 2, lite: true, ink: INK, inkA: 0.6, inkW: 0.34, speck: 3, dash: [2, 5] });
  }
  const nS = 2 + (rnd.next() < 0.5 ? 1 : 0);
  for (let i = 0; i < nS; i++) {
    const sx = x0 + rnd.range(0.14, 0.86) * w;
    const sy = y0 + rnd.range(0.45, 0.8) * h;
    const len = h * rnd.range(0.2, 0.34);
    const wd = rnd.range(0.7, 1.5);
    const pts: number[] = [];
    for (let k = 0; k <= 6; k++) pts.push(sx + (k % 2 ? wd : -wd * 0.4) * (1 - k / 8) + rnd.range(-0.4, 0.4), sy + (len * k) / 6);
    for (let k = 6; k >= 0; k--) pts.push(sx + (k % 2 ? -wd * 0.6 : wd * 0.5) * (1 - k / 8) + rnd.range(-0.3, 0.3), sy + (len * k) / 6);
    ctx.fillStyle = rgba('#241D18', 0.78);
    tracePoly(ctx, pts);
    ctx.fill();
    ctx.strokeStyle = rgba('#F3EAD2', 0.55);
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  ctx.restore();
  granulate(cv, seed + 3, q, 0.6);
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
  paintForm(ctx, flat([...top, ...bot.reverse()]), '#E2D6B8', rnd, { alpha: 0.92, layers: 4, ink: INK, inkA: 0.6, inkW: 0.5, speck: 14, light: '#FFF8E4', shade: '#7A7088' });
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
  paintForm(ctx, flat(pts), '#B69A6A', rnd, { alpha: 0.95, layers: 3, lite: true, ink: INK, inkA: 0.65, inkW: 0.38, speck: 2, light: '#F0E0B4', shade: '#5A4630' });
  granulate(cv, 8861, q, 0.5);
  return part(cv, q, -5, -9, 10, 11);
}

/** one pennant: a swallow-tailed or pointed streamer of its industry's colour, hoist at the origin, flying to +x
 *  (14 x 6 units), painted like the boats' flags (ink under glazes) with a lighter band at the hoist */
export function paintPennant(i: number, q: number): Part {
  const rnd = new Rand(8900 + i * 17);
  const L = 12 + (i % 4);
  const hgt = 5.4 + (i % 3) * 0.5;
  const { cv, ctx } = mk(-1, -1, L + 3, hgt + 2, q * 1.6);
  const col = pennantColor(i);
  const swallow = i % 3 === 0;
  const poly = swallow ? [0, 0, L, 0.4, L * 0.72, hgt / 2, L, hgt - 0.4, 0, hgt] : [0, 0, L, hgt / 2 - 0.3, 0, hgt];
  paintForm(ctx, poly, col, rnd, { alpha: 0.96, layers: 3, lite: true, ink: INK, inkA: 0.5, inkW: 0.3, speck: 2, light: mix(col, '#FFF3D6', 0.55), shade: mix(col, '#2A2038', 0.5) });
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  ctx.fillStyle = rgba('#F4EAD0', 0.55);
  if (i % 2) ctx.fillRect(0, 0, L * 0.3, hgt);
  else ctx.fillRect(L * 0.38, 0, L * 0.12, hgt);
  ctx.restore();
  granulate(cv, 8901 + i, q * 1.6, 0.4);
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
      const cloth = paintCloth(w, h, (seed += 7), i === 0 ? 1 : i === 3 ? 0 : 2, q);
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
  const splinter = paintSplinter(q);
  const pennants: Part[] = [];
  for (let i = 0; i < SHIP_N; i++) {
    pennants.push(paintPennant(i, q));
    if (i % 12 === 11) await tick();
  }
  return { q, hull, base, tops, square, jibs, staysails, spanker, gaffTop, bunt, splinter, pennants };
}

void clamp;
