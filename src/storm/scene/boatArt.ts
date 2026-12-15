/**
 * The fishing boats, painted once per size. Every boat is its own painting (ink under watercolor, the house boat
 * technique of Against the Current: glazes, pooled edges, dry-brush grain, a broken sepia contour):
 *
 *   back    the far gunwale and the deck's interior
 *   mastPart the mast (its own sprite, so a turning boat can carry it to where its foot is seen)
 *   front   the clinker hull's near side (two-tone, a boot-topping band at the waterline), the sheer stripe, the rail,
 *           the wheelhouse or gantry, and the lantern
 *   sail    the rig (a lugsail, or two, or none), whole; and `sailTorn`, the same sail with holes and torn edges cut
 *           out of it (the two are cross-faded by how battered the boat is, so holes appear continuously)
 *   patches small stitched patches of other cloth, each with the battered level at which it appears
 *   marks   the number on the bow and the industry's short name on the stern, drawn upright (never mirrored)
 *
 * What the boat carries is not baked in: the shared cargo sprites (crates of silver fish, bulging nets, barrels, a
 * heap of catch) are stacked on the deck slots below, a few more as the boat's value grows.
 *
 * Boat units: origin amidships on the waterline, +x toward the stern, +y down; the bow points left; length 100.
 * Each part has mip levels so a far, small boat is drawn from a small sprite.
 */
import { phrase } from '../../i18n';
import { Rand, clamp, hashSeed } from '../../scene/prng';
import { deform, rgba, tracePoly } from '../../scene/watercolor';
import { makeCanvas } from './cpu';
import { INDUSTRIES } from '../engine/data';
import { PAPER, SEPIA, brush, feather, flat, granulate, inkDashes, mix, paintForm, smoothPoly, speckle, spriteCtx, streaks, type Pt } from './boatInk';

/* ------------------------------------------------------------------ the boats' looks */

/** short names for the stern (the library's plain names are too long for a transom) */
export const SHORT: Record<string, string> = {
  'Candy and soda': 'Sweets',
  'Beer and liquor': 'Brewer',
  'Toys and recreation': 'Pastimes',
  'Household goods': 'Hearth',
  'Medical equipment': 'Surgeon',
  'Rubber and plastics': 'Resin',
  'Building materials': 'Mason',
  'Electrical equipment': 'Spark',
  'Cars and trucks': 'Motor',
  'Ships and railcars': 'Rails',
  'Gold and silver': 'Bullion',
  'Oil and gas': 'Crude',
  'Telephone and media': 'Signal',
  'Personal services': 'Barber',
  'Business services': 'Clerk',
  'Chips and electronics': 'Silicon',
  'Paper and supplies': 'Quire',
  Wholesale: 'Trader',
  'Restaurants and hotels': 'Inn',
  'Finance and trading': 'Broker',
  'Everything else': 'Odds',
  'Real estate': 'Landlord',
  'Health care': 'Nurse',
  Medicines: 'Physic',
};
export const shortName = (industry: number): string => {
  const n = INDUSTRIES[industry]?.name ?? `No ${industry + 1}`;
  return phrase(SHORT[n] ?? (n.length > 9 ? n.split(' ')[0]! : n));
};

const HULLS: { hull: string; accent: string }[] = [
  { hull: '#B4583F', accent: '#EFE6CF' }, // red oxide, weathered white
  { hull: '#C9923A', accent: '#2F4F66' }, // ochre, slate blue
  { hull: '#2F5A6E', accent: '#E8D9B0' }, // deep sea blue, cream
  { hull: '#4E6B52', accent: '#E6D9B8' }, // bottle green
  { hull: '#E8E1CF', accent: '#B4583F' }, // weathered white, oxide
  { hull: '#7A3F38', accent: '#D9B97A' }, // oxblood, straw
  { hull: '#3F4F66', accent: '#C9923A' }, // storm blue, ochre
  { hull: '#D8C9A4', accent: '#4C6B52' }, // sandy, green
  { hull: '#A5553E', accent: '#E8E1CF' }, // brick, white
  { hull: '#6E7A80', accent: '#E9C46A' }, // pewter, yellow
];
const SAILS = ['#D9B785', '#B5683F', '#E8E2D0', '#C99B4A', '#CBA877', '#9C5A3E', '#DCD2B6', '#B98E5C'];

export type Rig = 'lug' | 'cabin' | 'trawler' | 'ketch';

export interface BoatSpec {
  industry: number;
  hull: string;
  accent: string;
  rig: Rig;
  sail: string;
  cabin: string;
  num: number;
  name: string;
  mastX: number;
  mastH: number;
  seed: number;
  /** x range of the open deck where cargo is stacked */
  cargo: [number, number];
}

export function specFor(industry: number): BoatSpec {
  const seed = hashSeed(industry, 9173);
  const r = new Rand(seed);
  const h = HULLS[(industry * 7 + 3) % HULLS.length]!;
  const roll = r.next();
  const rig: Rig = roll < 0.4 ? 'lug' : roll < 0.62 ? 'cabin' : roll < 0.78 ? 'ketch' : 'trawler';
  const cabinCols = ['#E8E1CF', '#C9C2AE', '#B4583F', '#2F5A6E', '#D9B97A'];
  return {
    industry,
    hull: h.hull,
    accent: h.accent,
    rig,
    sail: r.pick(SAILS),
    cabin: r.pick(cabinCols),
    num: industry * 3 + r.int(1, 3),
    name: shortName(industry),
    mastX: rig === 'ketch' ? -20 : rig === 'cabin' ? -26 : rig === 'trawler' ? -14 : r.range(-16, -10),
    mastH: rig === 'lug' ? r.range(66, 76) : rig === 'ketch' ? r.range(60, 68) : r.range(40, 50),
    seed,
    cargo: rig === 'lug' ? [4, 38] : rig === 'ketch' ? [-4, 30] : rig === 'cabin' ? [-40, -8] : [-30, 6],
  };
}

/* ------------------------------------------------------------------ geometry */

export const gun = (x: number): number => {
  const u = x / 50;
  return -6.5 - 10.5 * Math.pow(Math.max(0, -u), 2.2) - 2.2 * Math.pow(Math.max(0, u), 2.2);
};
export const keel = (x: number): number => 6.5 - 8.5 * Math.pow(Math.abs(x / 50), 2.3);
const farGun = (x: number): number => gun(x) - 5.5 * (1 - Math.pow(Math.min(1, Math.abs(x / 50)), 4)) - 1;

/** the deck line, where cargo stands: just under the near gunwale's inner edge */
export const deckY = (x: number): number => gun(x) + 3.2;

/* ------------------------------------------------------------------ sprites with mips */

export interface Part {
  lv: HTMLCanvasElement[];
  q: number;
  /** canvas origin, size (units) */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

export function toPart(cv: HTMLCanvasElement, q: number, ox: number, oy: number, w: number, h: number): Part {
  const lv = [cv];
  let cur = cv;
  while (lv.length < 3 && cur.width > 24) {
    const c = makeCanvas(Math.max(8, Math.round(cur.width / 2)), Math.max(8, Math.round(cur.height / 2)));
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    lv.push(c);
    cur = c;
  }
  return { lv, q, ox, oy, w, h };
}

export interface BoatArt {
  spec: BoatSpec;
  q: number;
  back: Part;
  mastPart: Part;
  front: Part;
  sail: Part | null;
  sailTorn: Part | null;
  patches: { part: Part; at: number }[];
  marks: { bow: Part; stern: Part; bowX: number; bowY: number; sternX: number; sternY: number };
  /** pivot of the rig's flutter (the mast foot) */
  mast: Pt;
  /** the lantern and pennant position (for the flag) */
  flag: Pt | null;
  /** the cargo's deck slots: x, tier, and the load level at which each appears */
  slots: { x: number; tier: number; at: number; kind: number; flip: boolean; s: number }[];
}

export const INK = '#33261C';

function hullPoly(): number[] {
  const pts: Pt[] = [];
  for (let x = -50; x <= 50; x += 6.25) pts.push([x, gun(x)]);
  pts.push([50.6, gun(50) + 2], [50, -1], [46, 4.5]);
  for (let x = 40; x >= -42; x -= 8) pts.push([x, keel(x)]);
  pts.push([-47, 0], [-49.6, -9]);
  return smoothPoly(pts, 3, true);
}

/** a lugsail: head along a yard, foot along a boom, a gentle belly, reef bands and stitching */
function lugPoly(mx: number, mh: number, w: number, side: number): number[] {
  const topY = -mh + 4;
  const boomY = gun(mx + w * 0.4) - 10;
  const cl = mx + side * 3;
  const pts: Pt[] = [
    [cl - side * 1, topY + 1],
    [cl + side * (w * 0.5), topY - 2],
    [cl + side * (w * 0.96), topY + 7],
    [cl + side * (w * 1.05), (topY + boomY) * 0.5 + 3],
    [cl + side * (w * 1.0), boomY - 1],
    [cl + side * (w * 0.5), boomY + 2],
    [cl - side * 1, boomY],
  ];
  return smoothPoly(pts, 5, true);
}

let patchCache: { q: number; list: Part[] } | null = null;
/** eight stitched patches of different cloth (shared by every boat) */
function patchPool(q: number): Part[] {
  if (patchCache && patchCache.q === q) return patchCache.list;
  const rnd = new Rand(9191);
  const list: Part[] = [];
  const cols = ['#B5683F', '#E8E2D0', '#8A9AA6', '#6F8A60', '#D9B785', '#9C5A3E', '#C99B4A', '#7E8FA0'];
  for (let k = 0; k < 8; k++) {
    const pw = 6.5;
    const ph = 6;
    const { cv, ctx } = spriteCtx(pw + 3, ph + 3, q, 1.5, 1.5);
    paintForm(ctx, [0, 0, pw, 0.6, pw - 0.4, ph, 0.5, ph - 0.3], cols[k]!, rnd, { alpha: 0.95, layers: 2, ink: INK, inkA: 0.5, inkW: 0.35, speck: 4, lite: true });
    ctx.strokeStyle = rgba('#2A2218', 0.65);
    ctx.lineWidth = 0.3;
    ctx.setLineDash([0.9, 0.9]);
    ctx.strokeRect(0.9, 0.9, pw - 1.8, ph - 1.8);
    ctx.setLineDash([]);
    granulate(cv, 900 + k, q, 0.5);
    list.push(toPart(cv, q, 0, 0, pw + 3, ph + 3));
  }
  patchCache = { q, list };
  return list;
}

export function paintBoat(spec: BoatSpec, q: number): BoatArt {
  const rnd = new Rand(spec.seed);
  const W = 126;
  const hullP = hullPoly();
  /* ------------------------------------------------ back: far rail, interior, mast */
  const B = { x0: -63, y0: -100, w: W, h: 116 };
  // tight sprite bounds: the mast and rig reach high, the hull and wheelhouse do not
  const top = -spec.mastH - 8;
  const BB = { x0: -56, y0: top, w: 112, h: -top + 12 };
  const frontTop = spec.rig === 'trawler' ? -50 : spec.rig === 'cabin' ? -36 : -24;
  const BF = { x0: -56, y0: frontTop, w: 112, h: -frontTop + 12 };
  const BS = { x0: -56, y0: top, w: 112, h: -top + 2 };
  const mk = (b: typeof B) => spriteCtx(b.w, b.h, q, -b.x0, -b.y0);
  /** the pixels of a sprite that hold paint (the hull's width, from y0 down to the keel): granulation only needs these */
  const rect = (b: { x0: number; y0: number; w: number; h: number }): [number, number, number, number] => [0, 0, Math.round(b.w * q), Math.round(b.h * q)];
  const back = (() => {
    const { cv, ctx } = mk(BB);
    // the far side of the boat: interior wood between the far and near gunwale
    const inner: number[] = [];
    for (let x = -49; x <= 49; x += 6) inner.push(x, farGun(x));
    for (let x = 49; x >= -49; x -= 6) inner.push(x, gun(x) + 1.5);
    paintForm(ctx, inner, '#8A6644', rnd, { alpha: 0.95, layers: 3, grain: 4, ink: INK, inkA: 0.5, inkW: 0.4, speck: 20, light: '#C4A074', shade: '#4A3220' });
    // thwart and ribs across the interior
    ctx.strokeStyle = rgba('#3A2A1C', 0.5);
    ctx.lineWidth = 0.5;
    for (let x = -36; x < 44; x += rnd.range(10, 14)) {
      ctx.beginPath();
      ctx.moveTo(x, farGun(x) + 1);
      ctx.lineTo(x + 0.6, gun(x) + 1);
      ctx.stroke();
    }
    granulate(cv, spec.seed + 1, q, 0.6, rect(BB));
    return toPart(cv, q, BB.x0, BB.y0, BB.w, BB.h);
  })();
  /* ------------------------------------------------ the mast, stepped through the deck: pooled colour, a lit left
     edge, an iron band or two, a truck at the masthead */
  const mastPart = (() => {
    const mh = spec.mastH;
    const mw = 1.5 + mh * 0.011;
    const MB = { x0: Math.floor(spec.mastX - 6), y0: Math.floor(-mh - 5), w: 12, h: Math.ceil(mh + deckY(spec.mastX) + 10) };
    const { cv, ctx } = mk(MB);
    paintForm(ctx, [spec.mastX - mw, deckY(spec.mastX) + 2, spec.mastX + mw, deckY(spec.mastX) + 2, spec.mastX + mw * 0.6, -mh, spec.mastX - mw * 0.6, -mh], '#8E6C48', rnd, {
      alpha: 0.95, layers: 3, grain: 3, ink: INK, inkA: 0.6, inkW: 0.4, speck: 6, light: '#D2B386',
    });
    ctx.fillStyle = rgba('#2C2A28', 0.7);
    for (const f of [0.35, 0.7]) ctx.fillRect(spec.mastX - mw - 0.3, -mh * f, mw * 2 + 0.6, 0.9);
    ctx.fillStyle = rgba('#5A3E26', 0.95);
    ctx.beginPath();
    ctx.arc(spec.mastX, -mh - 1, 1.4, 0, Math.PI * 2);
    ctx.fill();
    granulate(cv, spec.seed + 5, q, 0.6, rect(MB));
    return toPart(cv, q, MB.x0, MB.y0, MB.w, MB.h);
  })();
  /* ------------------------------------------------ front: hull, rail, wheelhouse */
  const front = (() => {
    const { cv, ctx } = mk(BF);
    // the hull: a hull-coloured body, glazed, with grain along the planking
    paintForm(ctx, hullP, spec.hull, rnd, { alpha: 0.96, layers: 4, grain: 7, ink: INK, inkA: 0.68, inkW: 0.65, speck: 70, pool: 1.2, light: mix(spec.hull, '#FFF6DC', 0.6), shade: mix(spec.hull, '#2A2038', 0.55) });
    ctx.save();
    tracePoly(ctx, hullP);
    ctx.clip();
    // the sheer strake: a band under the gunwale in the accent colour
    const sheer: number[] = [];
    for (let x = -52; x <= 52; x += 5) sheer.push(x, gun(x) + 0.2);
    for (let x = 52; x >= -52; x -= 5) sheer.push(x, gun(x) + 3.4 - 0.8 * Math.abs(x / 50));
    ctx.fillStyle = rgba(spec.accent, 0.82);
    tracePoly(ctx, deform(sheer, rnd, 1, 0.01));
    ctx.fill();
    // the boot-topping: a dark band at the waterline, weed-stained
    const boot: number[] = [];
    for (let x = -52; x <= 52; x += 5) boot.push(x, 0.2 - 3.2 + Math.abs(x / 50) * 1.2);
    for (let x = 52; x >= -52; x -= 5) boot.push(x, 8);
    ctx.fillStyle = rgba('#21303A', 0.78);
    tracePoly(ctx, deform(boot, rnd, 1, 0.012));
    ctx.fill();
    // clinker strakes: overlapping planks, each a long shadow line under its upper edge and a lifted edge above
    for (let k = 1; k <= 3; k++) {
      const pts: Pt[] = [];
      for (let x = -48; x <= 50; x += 6) {
        pts.push([x, gun(x) + 3.4 + k * 2.3]);
      }
      const hp = pts.map(([x, y], i) => [x, y + 0.6 * Math.sin(i * 1.3 + k)] as Pt);
      inkDashes(ctx, flat(hp), rnd, { color: '#241A14', alpha: 0.5, w: 0.5, closed: false, dash: [10, 30], gap: [0.6, 2.4] });
      brush(ctx, hp.map(([x, y]) => [x, y - 0.9] as Pt), 0.7, '#FFF2D2', 0.28, 0.9);
    }
    // damp and stains down from the scuppers, rust at the fastenings
    streaks(ctx, rnd, (x, r) => gun(x) + 3 + r * 7, -40, 42, 10, { color: '#2A2A30', alpha: 0.2, w: 0.5, len: [4, 12], r: [0.2, 1] });
    for (let i = 0; i < 9; i++) {
      const x = rnd.range(-40, 44);
      ctx.fillStyle = rgba('#8A4A2A', 0.4);
      ctx.beginPath();
      ctx.arc(x, gun(x) + rnd.range(4, 8), 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // the rail: a capped gunwale (a lit top edge) with a few stanchions near the bow
    const cap: Pt[] = [];
    for (let x = -50; x <= 51; x += 5) cap.push([x, gun(x) - 0.2]);
    brush(ctx, cap, 1.7, '#C7A676', 0.95, 0.9);
    brush(ctx, cap.map(([x, y]) => [x, y - 0.7] as Pt), 0.7, '#F6E6BC', 0.7, 0.9);
    // a bow fender, a samson post, a bow roller
    paintForm(ctx, [-49, gun(-49) - 1, -45, gun(-45) - 1, -45, gun(-45) - 6, -49, gun(-49) - 6.4], '#6A4A2E', rnd, { alpha: 0.95, layers: 2, ink: INK, inkA: 0.55, inkW: 0.35, speck: 0, lite: true });
    // the superstructure by rig
    if (spec.rig === 'cabin' || spec.rig === 'trawler') {
      const cx0 = spec.rig === 'cabin' ? 6 : -2;
      const cw = spec.rig === 'cabin' ? 28 : 22;
      const ch = 18;
      const yb = deckY(cx0 + cw / 2) + 0.5;
      const box = [cx0, yb, cx0 + cw, yb, cx0 + cw, yb - ch, cx0, yb - ch];
      paintForm(ctx, box, spec.cabin, rnd, { alpha: 0.96, layers: 3, grain: 5, ink: INK, inkA: 0.65, inkW: 0.55, speck: 22, light: '#FFF6DC' });
      // a window or two with glass lit pale, a door, a pitched roof overhang, a funnel
      const wy = yb - ch + 4;
      for (let k = 0; k < 2; k++) {
        const wx = cx0 + 3 + k * (cw * 0.5);
        paintForm(ctx, [wx, wy, wx + cw * 0.34, wy, wx + cw * 0.34, wy + 6.5, wx, wy + 6.5], '#34505E', rnd, { alpha: 0.96, layers: 2, light: '#9AB6C0', ink: INK, inkA: 0.6, inkW: 0.4, speck: 0, lite: true });
        ctx.strokeStyle = rgba('#F1E9D3', 0.9);
        ctx.lineWidth = 0.45;
        ctx.beginPath();
        ctx.moveTo(wx + cw * 0.17, wy);
        ctx.lineTo(wx + cw * 0.17, wy + 6.5);
        ctx.stroke();
      }
      paintForm(ctx, [cx0 - 2, yb - ch, cx0 + cw + 2, yb - ch, cx0 + cw + 0.5, yb - ch - 3.4, cx0 - 0.5, yb - ch - 3.4], mix(spec.cabin, '#3A3844', 0.45), rnd, { alpha: 0.97, layers: 2, ink: INK, inkA: 0.6, inkW: 0.45, speck: 6 });
      const fx = cx0 + cw * 0.78;
      paintForm(ctx, [fx - 2, yb - ch - 3, fx + 2, yb - ch - 3, fx + 1.6, yb - ch - 11, fx - 1.6, yb - ch - 11], '#38383C', rnd, { alpha: 0.97, layers: 2, ink: INK, inkA: 0.6, inkW: 0.4, speck: 0, lite: true });
      ctx.fillStyle = rgba('#B4583F', 0.9);
      ctx.fillRect(fx - 1.7, yb - ch - 9.4, 3.4, 1.4);
    }
    if (spec.rig === 'trawler') {
      // an A-frame gantry at the stern with a block and a wire
      const gx = 34;
      const gy = deckY(gx);
      ctx.strokeStyle = rgba('#3A3A3E', 0.95);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(gx - 6, gy);
      ctx.lineTo(gx + 1, gy - 34);
      ctx.lineTo(gx + 8, gy);
      ctx.moveTo(gx - 2, gy - 15);
      ctx.lineTo(gx + 4, gy - 15);
      ctx.stroke();
      ctx.strokeStyle = rgba('#F0E6CB', 0.35);
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(gx - 6.5, gy - 0.5);
      ctx.lineTo(gx + 0.6, gy - 34);
      ctx.stroke();
      ctx.fillStyle = '#4A4A4E';
      ctx.beginPath();
      ctx.arc(gx + 1, gy - 34, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#2A2620', 0.8);
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      ctx.moveTo(gx + 1, gy - 33);
      ctx.lineTo(gx + 2, gy - 12);
      ctx.stroke();
    }
    // the stern: a transom board and a rudder blade
    paintForm(ctx, [48.5, gun(50) + 1, 51.5, gun(50) + 2, 51.8, 3, 48.4, 5], mix(spec.hull, '#3A2A1C', 0.3), rnd, { alpha: 0.95, layers: 2, ink: INK, inkA: 0.5, inkW: 0.4, speck: 0, lite: true });
    granulate(cv, spec.seed + 2, q, 0.7, rect(BF));
    return toPart(cv, q, BF.x0, BF.y0, BF.w, BF.h);
  })();
  /* ------------------------------------------------ the rig */
  const slotsHead: BoatArt['slots'] = [];
  let sail: Part | null = null;
  let sailTorn: Part | null = null;
  const patches: BoatArt['patches'] = [];
  let flag: Pt | null = null;
  const rigs: { mx: number; mh: number; w: number; side: number }[] = [];
  if (spec.rig === 'lug') rigs.push({ mx: spec.mastX, mh: spec.mastH, w: 40, side: 1 });
  else if (spec.rig === 'ketch') {
    rigs.push({ mx: spec.mastX, mh: spec.mastH, w: 34, side: 1 });
    rigs.push({ mx: 28, mh: spec.mastH * 0.62, w: 20, side: -1 });
  } else if (spec.rig === 'cabin') rigs.push({ mx: spec.mastX, mh: spec.mastH * 0.8, w: 17, side: 1 });
  // the sail sprites are painted twice from the same polygons: whole, and with holes and a torn leech cut out
  const paintSails = (torn: boolean): Part | null => {
    if (!rigs.length) return null;
    const { cv, ctx } = mk(BS);
    const r2 = new Rand(spec.seed + 7);
    for (const rg of rigs) {
      const poly = lugPoly(rg.mx, rg.mh, rg.w, rg.side);
      // the boom and the yard
      const boomY = gun(rg.mx + rg.w * 0.4) - 10;
      ctx.strokeStyle = rgba('#5A4026', 0.95);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(rg.mx - rg.side * 3, boomY);
      ctx.lineTo(rg.mx + rg.side * (rg.w * 1.02), boomY - 1);
      ctx.moveTo(rg.mx - rg.side * 2, -rg.mh + 3);
      ctx.lineTo(rg.mx + rg.side * (rg.w * 0.96), -rg.mh + 7);
      ctx.stroke();
      paintForm(ctx, poly, spec.sail, new Rand(spec.seed + 11), { alpha: 0.9, layers: 4, grain: 0, ink: INK, inkA: 0.6, inkW: 0.5, speck: 30, pool: 1.1, light: '#FFF8E6', shade: mix(spec.sail, '#3A3248', 0.5), lightA: 0.3, shadeA: 0.3 });
      ctx.save();
      tracePoly(ctx, poly);
      ctx.clip();
      // cloth: panel seams across the sail, reef bands near the foot, a darker tabling along the edges
      ctx.strokeStyle = rgba('#3A2A1C', 0.28);
      ctx.lineWidth = 0.35;
      const x0 = rg.mx + rg.side * 3;
      for (let k = 1; k < 9; k++) {
        const t = k / 9;
        ctx.beginPath();
        ctx.moveTo(x0 + rg.side * rg.w * 1.0 * t, -rg.mh);
        ctx.quadraticCurveTo(x0 + rg.side * (rg.w * 1.0 * t + 1.5), boomY * 0.5 - rg.mh * 0.5, x0 + rg.side * rg.w * 1.0 * t, boomY);
        ctx.stroke();
      }
      for (let k = 0; k < 2; k++) {
        const yy = boomY - 6 - k * 6;
        ctx.strokeStyle = rgba('#3A2A1C', 0.4);
        ctx.setLineDash([1.2, 1.4]);
        ctx.beginPath();
        ctx.moveTo(x0, yy);
        ctx.lineTo(x0 + rg.side * rg.w * 1.05, yy + 0.6);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // a belly shadow, a lit edge to the left, the foot stained dark with tar and spray
      const gS = ctx.createLinearGradient(x0, 0, x0 + rg.side * rg.w, 0);
      gS.addColorStop(0, rgba('#FFF3D4', 0.28));
      gS.addColorStop(0.45, rgba('#FFF3D4', 0));
      gS.addColorStop(1, rgba('#3A3040', 0.22));
      ctx.fillStyle = gS;
      ctx.fillRect(Math.min(x0, x0 + rg.side * rg.w) - 2, -rg.mh - 2, rg.w + 6, rg.mh + 6);
      const foot = ctx.createLinearGradient(0, boomY - 12, 0, boomY + 2);
      foot.addColorStop(0, rgba('#4A3A2C', 0));
      foot.addColorStop(1, rgba('#4A3A2C', 0.34));
      ctx.fillStyle = foot;
      ctx.fillRect(Math.min(x0, x0 + rg.side * rg.w) - 2, boomY - 12, rg.w + 6, 16);
      if (torn) {
        // holes through the cloth, a ragged leech: cut out so the sky and sea show through
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000';
        const holes = r2.int(3, 5);
        for (let k = 0; k < holes; k++) {
          const hx = x0 + rg.side * rg.w * r2.range(0.2, 0.85);
          const hy = -rg.mh + (boomY + rg.mh) * r2.range(0.2, 0.75);
          tracePoly(ctx, deform([hx - 2, hy - 1, hx + 1, hy - 3, hx + 3.5, hy, hx + 1.4, hy + 3.2, hx - 1.8, hy + 2], r2, 2, 0.14));
          ctx.fill();
        }
        // the leech torn into long strips
        for (let k = 0; k < 4; k++) {
          const ly = -rg.mh + (boomY + rg.mh) * r2.range(0.1, 0.8);
          const lx = x0 + rg.side * rg.w * 1.02;
          ctx.beginPath();
          ctx.moveTo(lx + rg.side * 3, ly - 1);
          ctx.lineTo(lx - rg.side * r2.range(5, 11), ly + r2.range(-1, 1.5));
          ctx.lineTo(lx + rg.side * 3, ly + r2.range(1.5, 3.4));
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
      // the rigging: forestay and shrouds in fine ink, a halyard
      ctx.strokeStyle = rgba('#2A2218', 0.6);
      ctx.lineWidth = 0.28;
      ctx.beginPath();
      ctx.moveTo(rg.mx, -rg.mh);
      ctx.lineTo(-47, gun(-47) - 3);
      ctx.moveTo(rg.mx, -rg.mh * 0.8);
      ctx.lineTo(rg.mx - 4, gun(rg.mx) + 1);
      ctx.moveTo(rg.mx, -rg.mh * 0.8);
      ctx.lineTo(rg.mx + 5, gun(rg.mx) + 1);
      ctx.stroke();
    }
    if (!torn) granulate(cv, spec.seed + 3, q, 0.6, rect(BS));
    return toPart(cv, q, BS.x0, BS.y0, BS.w, BS.h);
  };
  sail = paintSails(false);
  sailTorn = paintSails(true);
  // patches: stitched squares of other cloth on the sail, appearing as the boat takes more damage (the cloth is shared:
  // each boat picks four and sews them where it likes)
  if (rigs.length) {
    const rg = rigs[0]!;
    const boomY = gun(rg.mx + rg.w * 0.4) - 10;
    const pool = patchPool(q);
    for (let k = 0; k < 4; k++) {
      const src = pool[rnd.int(0, pool.length - 1)]!;
      const px = rg.mx + rg.side * rg.w * rnd.range(0.25, 0.8);
      const py = -rg.mh + (boomY + rg.mh) * rnd.range(0.25, 0.7);
      patches.push({ part: { ...src, ox: px - 1.5, oy: py - 1.5 }, at: 0.1 + k * 0.17 });
    }
  }
  // the pennant's mount: a staff at the masthead (the flag itself flutters per frame)
  if (spec.rig !== 'cabin' || true) flag = [spec.mastX, -spec.mastH - 3];
  /* ------------------------------------------------ the marks: number on the bow, name on the stern */
  const mark = (txt: string, w: number, h: number, font: string, fill: string, stroke: string): Part => {
    const { cv, ctx } = spriteCtx(w, h, q * 1.6, w / 2, h / 2);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = fill;
    ctx.globalAlpha = 0.9;
    // (a long name is squeezed to the transom)
    ctx.strokeText(txt, 0, 0, w - 1);
    ctx.fillText(txt, 0, 0, w - 1);
    return toPart(cv, q * 1.6, -w / 2, -h / 2, w, h);
  };
  const light = (c: string): boolean => {
    const v = parseInt(c.slice(1), 16);
    return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11 > 150;
  };
  const bowInk = light(spec.hull) ? '#2A2018' : '#F6EEDA';
  const bow = mark(String(spec.num), 16, 8.5, '700 6.4px "Figtree Variable", "Figtree", system-ui, sans-serif', bowInk, 'rgba(0,0,0,0)');
  const stern = mark(spec.name, 34, 6.6, 'italic 400 4.6px "Libre Caslon Text", Georgia, serif', bowInk, 'rgba(0,0,0,0)');
  /* ------------------------------------------------ the cargo's slots on the open deck */
  const [cx0, cx1] = spec.cargo;
  const crateW = 9.4;
  const nSlots = Math.max(3, Math.floor((cx1 - cx0) / (crateW + 0.6)));
  let at = 0.1;
  for (let tier = 0; tier < 3; tier++) {
    const cols = nSlots - tier;
    for (let c = 0; c < cols; c++) {
      const x = cx0 + c * (crateW + 0.6) + tier * 4.6 + rnd.range(-0.6, 0.6);
      slotsHead.push({ x, tier, at, kind: rnd.int(0, 4), flip: rnd.chance(0.5), s: rnd.range(0.94, 1.08) });
      at += 0.8 / (nSlots * 3 - 3);
    }
  }
  return { spec, q, back, mastPart, front, sail, sailTorn, patches, marks: { bow, stern, bowX: -35, bowY: gun(-35) + 5.2, sternX: 33, sternY: gun(33) + 5.6 }, mast: [spec.mastX, deckY(spec.mastX)], flag, slots: slotsHead };
}

/* ------------------------------------------------------------------ shared cargo sprites */

export interface Cargo {
  crates: Part[];
  nets: Part[];
  barrels: Part[];
  heap: Part[];
}

export function paintCargo(q: number): Cargo {
  const rnd = new Rand(6161);
  const out: Cargo = { crates: [], nets: [], barrels: [], heap: [] };
  for (let i = 0; i < 5; i++) {
    const w = 10;
    const h = 7.2;
    const { cv, ctx } = spriteCtx(w + 3, h + 5, q, 1.5, 4);
    const wood = ['#C9A877', '#BE9A68', '#D2B686', '#B8956A', '#C2A26F'][i]!;
    paintForm(ctx, [0, 0, w, 0, w, -h, 0, -h], wood, rnd, { alpha: 0.96, layers: 3, grain: 3, ink: INK, inkA: 0.62, inkW: 0.38, speck: 8 });
    ctx.strokeStyle = rgba('#3A2A1C', 0.5);
    ctx.lineWidth = 0.32;
    for (let k = 1; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(0.3, -(h * k) / 3);
      ctx.lineTo(w - 0.3, -(h * k) / 3 + rnd.range(-0.15, 0.15));
      ctx.stroke();
    }
    if (i % 2 === 0) {
      ctx.fillStyle = rgba(['#B4583F', '#2F5A6E', '#C9923A'][i % 3]!, 0.8);
      ctx.fillRect(w * 0.2, -h * 0.65, w * 0.26, h * 0.2);
    }
    // silver fish heaped above the rim: a few overlapping dabs of pale scale and an eye
    for (let k = 0; k < 6; k++) {
      const fx = 1.3 + k * 1.4 + rnd.range(-0.3, 0.3);
      ctx.fillStyle = rgba(rnd.pick(['#C8D2D4', '#9FB0B6', '#E0E4DC', '#B8C4C8']), 0.95);
      ctx.beginPath();
      ctx.ellipse(fx, -h - 0.4 + rnd.range(-0.4, 0.4), 1.5, 0.75, rnd.range(-0.5, 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    granulate(cv, 600 + i, q, 0.5);
    out.crates.push(toPart(cv, q, -1.5, -(h + 1), w + 3, h + 5));
  }
  for (let i = 0; i < 4; i++) {
    const w = 15 + i * 2;
    const h = 8 + i;
    const { cv, ctx } = spriteCtx(w + 4, h + 4, q, 2, h + 1);
    const mound = [0, 1, 1, -h * 0.5, w * 0.3, -h * 0.95, w * 0.62, -h, w * 0.9, -h * 0.55, w, 1];
    paintForm(ctx, mound, ['#6B6A48', '#5E6446', '#76704A', '#625C40'][i]!, rnd, { alpha: 0.92, layers: 4, ink: '#2A2A1E', inkA: 0.55, inkW: 0.35, speck: 24, light: '#B3AF80', shade: '#2E3626' });
    ctx.save();
    tracePoly(ctx, mound);
    ctx.clip();
    ctx.strokeStyle = rgba('#26261A', 0.4);
    ctx.lineWidth = 0.26;
    for (let k = -3; k < 12; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 2.4, 2);
      ctx.lineTo(k * 2.4 + 5, -h);
      ctx.moveTo(-1, -k * 1.4 + 2);
      ctx.lineTo(w + 1, -k * 1.4 - 4);
      ctx.stroke();
    }
    ctx.restore();
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = rgba('#D9B65C', 0.95);
      ctx.beginPath();
      ctx.arc(2 + k * (w / 4) + rnd.range(-1, 1), -h * 0.5 + rnd.range(-2, 1.5), 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    granulate(cv, 620 + i, q, 0.5);
    out.nets.push(toPart(cv, q, -2, -(h + 1), w + 4, h + 4));
  }
  for (let i = 0; i < 2; i++) {
    const w = 6.4;
    const h = 8;
    const { cv, ctx } = spriteCtx(w + 3, h + 3, q, 1.5, h + 1);
    paintForm(ctx, [0.4, 0, w - 0.4, 0, w, -h * 0.5, w - 0.4, -h, 0.4, -h, 0, -h * 0.5], i ? '#8D6A44' : '#7A5A3C', rnd, { alpha: 0.96, layers: 3, grain: 4, ink: INK, inkA: 0.6, inkW: 0.35, speck: 6 });
    ctx.strokeStyle = rgba('#26262A', 0.85);
    ctx.lineWidth = 0.55;
    for (const f of [0.22, 0.78]) {
      ctx.beginPath();
      ctx.moveTo(0.2, -h * f);
      ctx.lineTo(w - 0.2, -h * f);
      ctx.stroke();
    }
    granulate(cv, 640 + i, q, 0.5);
    out.barrels.push(toPart(cv, q, -1.5, -(h + 1), w + 3, h + 3));
  }
  for (let i = 0; i < 3; i++) {
    // a heap of loose silver catch, glistening
    const w = 20;
    const h = 7;
    const { cv, ctx } = spriteCtx(w + 3, h + 4, q, 1.5, h + 1);
    const heap = [0, 1, 2, -h * 0.6, w * 0.3, -h, w * 0.65, -h * 0.95, w * 0.92, -h * 0.5, w, 1];
    ctx.fillStyle = rgba('#8FA3AC', 0.9);
    tracePoly(ctx, deform(heap, rnd, 2, 0.06));
    ctx.fill();
    for (let k = 0; k < 26; k++) {
      const fx = rnd.range(1, w - 1);
      const fy = -rnd.range(0, h * (1 - Math.abs(fx / w - 0.5) * 1.2)) + 0.5;
      ctx.fillStyle = rgba(rnd.pick(['#D6DEDC', '#A9BAC0', '#E9EBE2', '#8FA3AC', '#C0CCCC']), 0.95);
      ctx.beginPath();
      ctx.ellipse(fx, fy, rnd.range(1.4, 2.2), rnd.range(0.6, 0.95), rnd.range(-0.6, 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(30,36,44,0.7)';
      ctx.beginPath();
      ctx.arc(fx - 0.9, fy - 0.1, 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, rnd, 0, -h, w, h, 12, '#1E2830', 0.25, '#FFFFFF', 0.6, 0.3);
    granulate(cv, 660 + i, q, 0.4);
    out.heap.push(toPart(cv, q, -1.5, -(h + 1), w + 3, h + 4));
  }
  return out;
}

/** the water's lip lapping a hull and the soft shadow it casts (shared by every boat) */
export interface WaterSprites {
  lip: Part[];
  shadow: Part;
  wake: Part;
  bow: Part;
}

export function paintWater(q: number): WaterSprites {
  const rnd = new Rand(7171);
  const lip: Part[] = [];
  for (let i = 0; i < 3; i++) {
    // a low band of water that overlaps the foot of the hull: dark teal body fading upward, a ragged foam line on top
    const w = 130;
    const h = 22;
    const { cv, ctx } = spriteCtx(w, h, q, w / 2, 6);
    const top = -2.5;
    const pts: number[] = [];
    for (let x = -w / 2; x <= w / 2; x += 4) pts.push(x, top + 1.1 * Math.sin(x * 0.19 + i * 2) + rnd.range(-0.4, 0.4));
    pts.push(w / 2, h - 6, -w / 2, h - 6);
    const g = ctx.createLinearGradient(0, top, 0, h - 6);
    g.addColorStop(0, rgba('#6F8F9A', 0.9));
    g.addColorStop(0.4, rgba('#4A6B78', 0.6));
    g.addColorStop(1, rgba('#3A5A68', 0));
    ctx.fillStyle = g;
    tracePoly(ctx, pts);
    ctx.fill();
    for (let k = 0; k < 40; k++) {
      const x = rnd.range(-w / 2 + 6, w / 2 - 6);
      ctx.fillStyle = rgba(rnd.pick(['#FBFAF3', '#E8EEEA', '#D2DEDC']), rnd.range(0.35, 0.8));
      ctx.beginPath();
      ctx.ellipse(x, top + 1.1 * Math.sin(x * 0.19 + i * 2) + rnd.range(-0.3, 0.8), rnd.range(2, 7), rnd.range(0.4, 1.1), rnd.range(-0.1, 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'destination-in';
    const ends = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    ends.addColorStop(0, 'rgba(0,0,0,0)');
    ends.addColorStop(0.12, 'rgba(0,0,0,1)');
    ends.addColorStop(0.88, 'rgba(0,0,0,1)');
    ends.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ends;
    ctx.fillRect(-w / 2, -6, w, h + 6);
    granulate(cv, 700 + i, q, 0.5);
    lip.push(toPart(cv, q, -w / 2, -6, w, h));
  }
  const sh = spriteCtx(140, 24, q, 70, 8);
  {
    const g = sh.ctx.createRadialGradient(0, 3, 2, 0, 3, 60);
    g.addColorStop(0, 'rgba(24,40,50,0.34)');
    g.addColorStop(0.55, 'rgba(24,40,50,0.12)');
    g.addColorStop(1, 'rgba(24,40,50,0)');
    sh.ctx.fillStyle = g;
    sh.ctx.save();
    sh.ctx.scale(1, 0.2);
    sh.ctx.beginPath();
    sh.ctx.arc(0, 15, 60, 0, Math.PI * 2);
    sh.ctx.fill();
    sh.ctx.restore();
  }
  const wk = spriteCtx(160, 40, q, 160, 20);
  {
    // a wake: foam streaks fanning out behind (to the left of the origin; flipped for a boat sailing the other way)
    for (let k = 0; k < 26; k++) {
      const t = rnd.next();
      const x = -t * 150;
      const spread = 3 + t * 15;
      const y = rnd.range(-spread, spread) * 0.5;
      wk.ctx.strokeStyle = rgba('#F6F8F2', (1 - t) * rnd.range(0.2, 0.6));
      wk.ctx.lineWidth = rnd.range(0.5, 1.4);
      wk.ctx.beginPath();
      wk.ctx.moveTo(x, y);
      wk.ctx.lineTo(x - rnd.range(6, 18), y + rnd.range(-1, 1) * (1 + t * 3));
      wk.ctx.stroke();
    }
  }
  const bw = spriteCtx(60, 24, q, 30, 12);
  {
    // the bow wave: a curl of white at the stem
    for (let k = 0; k < 16; k++) {
      const a = rnd.range(Math.PI * 0.6, Math.PI * 1.4);
      const r = rnd.range(2, 12);
      bw.ctx.fillStyle = rgba('#FBFAF3', rnd.range(0.25, 0.7));
      bw.ctx.beginPath();
      bw.ctx.ellipse(-Math.cos(a) * r - 6, Math.sin(a) * r * 0.35 + 3, rnd.range(1, 3.4), rnd.range(0.5, 1.2), rnd.range(-0.3, 0.3), 0, Math.PI * 2);
      bw.ctx.fill();
    }
  }
  return { lip, shadow: toPart(sh.cv, q, -70, -8, 140, 24), wake: toPart(wk.cv, q, -160, -20, 160, 40), bow: toPart(bw.cv, q, -30, -12, 60, 24) };
}

export { clamp, feather, PAPER, SEPIA };
