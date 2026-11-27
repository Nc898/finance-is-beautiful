/**
 * The boats seen as they turn. The side painting (boatArt.ts) shows a boat broadside; a boat that comes about swings its
 * bow (or its stern) toward the viewer on the way, so each boat is painted again from twelve more angles, every 15
 * degrees either side of broadside, from the same hull in three dimensions and in the same manner (glazes, a bloom
 * toward the light, the sheer strake in the accent colour, the dark boot-topping, clinker lines, a lit rail cap, the
 * wheelhouse with its windows). Angles past 90 degrees are the mirror images of these.
 *
 * The rig (the mast, the sails and their rigging, the patches, the pennant) is flat, in the boat's centre plane, so
 * it is not painted again: it is drawn turned, per frame (see `rigTransform`). So are the cargo, the marks and the
 * water at the hull.
 *
 * Boat units as boatArt.ts: origin amidships on the waterline, +x toward the stern, +y down, the bow at x = -50. The
 * third axis, z, runs across the boat toward the viewer. A view at angle phi turns the boat about the vertical: phi > 0
 * brings the bow toward the viewer, phi < 0 the stern; the camera looks down a little (ELEV), so the far gunwale
 * stands higher than the near one, as in the side painting.
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { makeCanvas } from './cpu';
import { brush, granulate, inkDashes, mix, paintForm, type Pt } from './boatInk';
import { INK, deckY, gun, keel, toPart, type BoatSpec, type Part } from './boatArt';

/** how much higher a point one unit farther from the viewer stands (the side painting's own: its far gunwale) */
export const ELEV = 0.22;
/** the hull's half-beam amidships */
export const BEAM = 15;
/** the angle between two painted views, and how many there are on each side of broadside */
export const VIEW_STEP = Math.PI / 12;
export const VIEW_COUNT = 6;
/** where the painted hull stops below the waterline (the water's lip covers the cut) */
const CUT = 2.2;

/** the half-beam at x: a fine bow, full amidships, a transom stern */
export function halfBeam(x: number): number {
  const u = clamp(x / 50, -1, 1);
  if (u < 0) return BEAM * Math.pow(1 - Math.pow(-u, 1.7), 0.75);
  return BEAM * (1 - 0.4 * Math.pow(u, 2.4));
}

/** the sheer in three dimensions: the side painting's gunwale, less the lift its near side gets from the camera */
const sheer = (x: number): number => gun(x) - halfBeam(x) * ELEV;

/** a point on the hull's skin: station x, t from the gunwale (0) to the keel (1), on the near (+1) or far (-1) side */
function skin(x: number, t: number, side: number): [number, number, number] {
  const ys = sheer(x);
  return [x, ys + (keel(x) - ys) * t, side * halfBeam(x) * (1 - Math.pow(t, 2.2))];
}

/** how deep the visible skin goes at x (t where it meets CUT under the waterline) */
function tMax(x: number): number {
  const ys = sheer(x);
  const yk = keel(x);
  if (yk <= CUT) return 1;
  return clamp((CUT - ys) / (yk - ys), 0, 1);
}

export interface Turn {
  c: number;
  s: number;
}
export const turnOf = (phi: number): Turn => ({ c: Math.cos(phi), s: Math.sin(phi) });

/** a boat point (x, y, z) seen at a turn: [screen x, screen y] in boat units */
export function proj(t: Turn, x: number, y: number, z: number): Pt {
  return [x * t.c + z * t.s, y + (-x * t.s + z * t.c) * ELEV];
}

/** a point of the side painting (x, y as painted; z its depth: 0 in the centre plane, halfBeam on the near side), turned */
export function projSide(t: Turn, x: number, y: number, z: number): Pt {
  return proj(t, x, y - z * ELEV, z);
}

/** the centre plane turned, as a canvas transform (for the rig): x -> x cos, and lower as it comes toward the viewer */
export function rigTransform(t: Turn): [number, number, number, number, number, number] {
  return [t.c, -t.s * ELEV, 0, 1, 0, 0];
}

/** how wide the hull looks at a turn, as a share of broadside (for the shadow and the water at the hull) */
export const hullWidth = (t: Turn): number => (50 * Math.abs(t.c) + BEAM * Math.abs(t.s)) / 50;

/** the front of the waterline at a turn, as screen y over screen x: [x0, x1, y at evenly spaced x], N samples */
export function frontWater(t: Turn, n: number): { x0: number; x1: number; y: Float32Array } {
  const pts: Pt[] = [];
  for (let x = -50; x <= 50; x += 5) {
    const bw = halfBeam(x) * 0.9;
    for (const side of [1, -1]) pts.push(proj(t, x, 0, side * bw));
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const [px] of pts) {
    x0 = Math.min(x0, px);
    x1 = Math.max(x1, px);
  }
  const y = new Float32Array(n).fill(-Infinity);
  const span = Math.max(1, x1 - x0);
  for (let i = 0; i < pts.length; i++) {
    const [px, py] = pts[i]!;
    const k = clamp(Math.floor(((px - x0) / span) * n), 0, n - 1);
    y[k] = Math.max(y[k]!, py);
  }
  // fill the gaps between samples, straight across
  let last = -1;
  for (let k = 0; k < n; k++) {
    if (y[k] === -Infinity) continue;
    if (last < 0) for (let j = 0; j < k; j++) y[j] = y[k]!;
    else for (let j = last + 1; j < k; j++) y[j] = y[last]! + ((y[k]! - y[last]!) * (j - last)) / (k - last);
    last = k;
  }
  for (let j = last + 1; j < n; j++) y[j] = y[last]!;
  return { x0, x1, y };
}

/**
 * A sprite to paint on, kept in memory rather than on the graphics card: the watercolor's granulation reads the pixels
 * back, and reading a card-backed canvas stalls the page (a view took a tenth of a second to paint that way)
 */
function cpuSprite(wUnits: number, hUnits: number, q: number, ox: number, oy: number): { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const cv = makeCanvas(wUnits * q, hUnits * q);
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(q, 0, 0, q, ox * q, oy * q);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { cv, ctx };
}

/** a finished painting moved onto an ordinary canvas (the graphics card's), so drawing it every frame costs nothing */
function settle(cv: HTMLCanvasElement): HTMLCanvasElement {
  const out = makeCanvas(cv.width, cv.height);
  out.getContext('2d')!.drawImage(cv, 0, 0);
  return out;
}

/* ------------------------------------------------------------------ the outline of a mask (marching squares) */

/** the outer outline of the painted pixels of a mask, as points in pixel corners (the first shape found from the top) */
function outline(alpha: Uint8ClampedArray, w: number, h: number): Pt[] {
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && alpha[(y * w + x) * 4 + 3]! > 110;
  let sx = -1;
  let sy = -1;
  find: for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (on(x, y)) {
        sx = x;
        sy = y;
        break find;
      }
    }
  }
  if (sx < 0) return [];
  const pts: Pt[] = [];
  let x = sx;
  let y = sy;
  let pdx = 0;
  let pdy = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < w * h * 2; i++) {
    const s = (on(x - 1, y - 1) ? 1 : 0) + (on(x, y - 1) ? 2 : 0) + (on(x - 1, y) ? 4 : 0) + (on(x, y) ? 8 : 0);
    if (s === 1 || s === 5 || s === 13) [dx, dy] = [0, -1];
    else if (s === 2 || s === 3 || s === 7) [dx, dy] = [1, 0];
    else if (s === 4 || s === 12 || s === 14) [dx, dy] = [-1, 0];
    else if (s === 8 || s === 10 || s === 11) [dx, dy] = [0, 1];
    else if (s === 6) [dx, dy] = pdx === 0 && pdy === -1 ? [-1, 0] : [1, 0];
    else if (s === 9) [dx, dy] = pdx === 1 && pdy === 0 ? [0, -1] : [0, 1];
    else break;
    if (dx !== pdx || dy !== pdy) pts.push([x, y]);
    x += dx;
    y += dy;
    pdx = dx;
    pdy = dy;
    if (x === sx && y === sy) break;
  }
  return pts;
}

/** Ramer-Douglas-Peucker: drop the points within tol of the line through their neighbours (closed) */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  const rec = (a: number, b: number): void => {
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1;
    let dmax = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]!;
      const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > dmax) {
        dmax = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      rec(a, far);
      rec(far, b);
    }
  };
  const mid = Math.floor(pts.length / 2);
  keep[0] = keep[mid] = 1;
  rec(0, mid);
  rec(mid, pts.length - 1);
  keep[pts.length - 1] = 1;
  return pts.filter((_, i) => keep[i]);
}

/* ------------------------------------------------------------------ one view */

export interface BoatView {
  phi: number;
  /** the deck and the inside of the far side, with the far rail */
  inner: Part;
  /** the hull's outside, the near rail, the wheelhouse and the gantry */
  outer: Part;
}

const STATIONS = 40;
const TS = [0, 0.08, 0.16, 0.25, 0.34, 0.44, 0.55, 0.66, 0.78, 0.9, 1];
/** toward the light (upper left, a little toward the viewer), in screen terms: x right, y down, d toward the viewer */
const LIGHT: [number, number, number] = [-0.5, -0.72, 0.48];

interface Quad {
  /** station, row and side (the transom has i = -1) */
  i: number;
  j: number;
  side: number;
  p: Pt[];
  /** facing the viewer */
  front: boolean;
  /** how lit, 0 … 1 */
  lit: number;
  t0: number;
  t1: number;
  y: number;
}

function hullQuads(tn: Turn): Quad[] {
  const out: Quad[] = [];
  const viewDir: [number, number, number] = [-tn.s, -ELEV, tn.c];
  for (let i = 0; i < STATIONS; i++) {
    const xa = -50 + (100 * i) / STATIONS;
    const xb = -50 + (100 * (i + 1)) / STATIONS;
    const ma = tMax(xa);
    const mb = tMax(xb);
    for (let j = 0; j < TS.length - 1; j++) {
      for (const side of [1, -1]) {
        const ta = TS[j]!;
        const tb = TS[j + 1]!;
        if (ta >= Math.max(ma, mb)) continue;
        const c3 = [skin(xa, Math.min(ta, ma), side), skin(xb, Math.min(ta, mb), side), skin(xb, Math.min(tb, mb), side), skin(xa, Math.min(tb, ma), side)];
        // the outward normal from the quad's diagonals
        const [p0, p1, p2, p3] = c3 as [number, number, number][];
        const u = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        const v = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
        let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        if (n[2]! * side < 0) n = n.map((k) => -k);
        const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
        n = n.map((k) => k / l);
        const facing = n[0]! * viewDir[0] + n[1]! * viewDir[1] + n[2]! * viewDir[2];
        // the normal in screen terms, for the light
        const sx = n[0]! * tn.c + n[2]! * tn.s;
        const sd = -n[0]! * tn.s + n[2]! * tn.c;
        const lit = clamp(0.5 + 0.5 * (sx * LIGHT[0] + n[1]! * LIGHT[1] + sd * LIGHT[2]), 0, 1);
        out.push({ i, j, side, p: c3.map(([x, y, z]) => proj(tn, x, y, z)), front: facing > 0.02, lit, t0: ta, t1: tb, y: (p0[1] + p2[1]) / 2 });
      }
    }
  }
  // the transom: its face toward the viewer when the stern swings round
  const tr: Pt[] = [];
  for (const t of TS) tr.push(proj(tn, 50, skin(50, Math.min(t, tMax(50)), 1)[1], skin(50, Math.min(t, tMax(50)), 1)[2]));
  for (let k = TS.length - 1; k >= 0; k--) {
    const t = TS[k]!;
    const p = skin(50, Math.min(t, tMax(50)), -1);
    tr.push(proj(tn, 50, p[1], p[2]));
  }
  out.push({ i: -1, j: -1, side: 0, p: tr, front: -tn.s > 0.02, lit: 0.42, t0: -1, t1: -1, y: 0 });
  return out;
}

/** the gunwale all round: near side bow to stern, across the transom, far side back to the bow (turned) */
function ring(tn: Turn): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= STATIONS; i++) {
    const x = -50 + (100 * i) / STATIONS;
    pts.push(proj(tn, x, sheer(x), halfBeam(x)));
  }
  for (let i = STATIONS; i >= 0; i--) {
    const x = -50 + (100 * i) / STATIONS;
    pts.push(proj(tn, x, sheer(x), -halfBeam(x)));
  }
  return pts;
}

/** split a closed ring at its leftmost and rightmost points: [the front (lower) chain, the back chain] */
function chains(r: Pt[]): [Pt[], Pt[]] {
  let lo = 0;
  let hi = 0;
  r.forEach(([x], i) => {
    if (x < r[lo]![0]) lo = i;
    if (x > r[hi]![0]) hi = i;
  });
  const walk = (a: number, b: number): Pt[] => {
    const o: Pt[] = [];
    for (let i = a; ; i = (i + 1) % r.length) {
      o.push(r[i]!);
      if (i === b) break;
    }
    return o;
  };
  const one = walk(lo, hi);
  const two = walk(hi, lo).reverse();
  const avg = (c: Pt[]) => c.reduce((s, p) => s + p[1], 0) / c.length;
  return avg(one) >= avg(two) ? [one, two] : [two, one];
}

type Box3 = { x0: number; x1: number; z: number; y0: number; y1: number };

/** what stands on deck: nothing (lugger, ketch), a wheelhouse (cabin), or a wheelhouse and a gantry (trawler) */
export type Deck = 'open' | 'cabin' | 'trawler';
export const deckOf = (spec: BoatSpec): Deck => (spec.rig === 'cabin' ? 'cabin' : spec.rig === 'trawler' ? 'trawler' : 'open');

/** the wheelhouse as a box in three dimensions (cabin and trawler rigs), placed to match the side painting */
function cabinBox(deck: Deck): Box3 | null {
  if (deck === 'open') return null;
  const cx0 = deck === 'cabin' ? 6 : -2;
  const cw = deck === 'cabin' ? 28 : 22;
  const ch = 18;
  const yb = deckY(cx0 + cw / 2) + 0.5;
  const z = Math.min(halfBeam(cx0), halfBeam(cx0 + cw)) * 0.66;
  return { x0: cx0, x1: cx0 + cw, z, y0: yb - z * ELEV - ch, y1: yb - z * ELEV };
}

/**
 * One angle of one kind of boat, painted once for every boat of that kind. The parts a boat colours its own way (the
 * hull, the sheer strake, the wheelhouse) are painted in greys round a middle grey, and each boat's view is these
 * tinted with its colours (see `tintViews`): a middle grey takes the colour itself, lighter greys its lit faces, darker
 * its shade. The rest (the deck and the inside, the boot-topping, the plank lines, the rail, the glass, the funnel, the
 * gantry) is painted in its own colours, the same on every boat.
 */
export interface BaseView {
  phi: number;
  q: number;
  /** the deck and the inside of the far side, with the far rail (the same on every boat) */
  inner: Part;
  /** the outside's sprite bounds (units) and its layers, in the order they are laid */
  box: { x0: number; y0: number; w: number; h: number };
  hull: HTMLCanvasElement;
  accent: HTMLCanvasElement;
  fixA: HTMLCanvasElement;
  cabin: HTMLCanvasElement | null;
  fixB: HTMLCanvasElement | null;
}

/** the greys the tinted parts are painted in (a middle grey takes the boat's colour) */
const MID = '#808080';
const LIT = '#CCCCCC';
const SHADE = '#404040';

/** paint one angle (0 < |phi| <= 90 degrees) of one kind of boat */
export function paintBase(deck: Deck, q: number, phi: number): BaseView {
  const tn = turnOf(phi);
  const rnd = new Rand(9311 + (deck === 'open' ? 0 : deck === 'cabin' ? 1 : 2) * 101 + Math.round(phi * 1000));
  const quads = hullQuads(tn);
  const fronts = quads.filter((u) => u.front);
  const faces = new Set(fronts.map((u) => `${u.i}|${u.j}|${u.side}`));
  /** the skin at station i, the top of row j, on that side, faces the viewer */
  const facing = (i: number, j: number, side: number): boolean => faces.has(`${i}|${j}|${side}`) || faces.has(`${i - 1}|${j}|${side}`);
  const rg = ring(tn);
  const [frontRail, backRail] = chains(rg);
  const cab = cabinBox(deck);
  const cabPts: Pt[] = [];
  if (cab) {
    for (const x of [cab.x0, cab.x1]) for (const z of [-cab.z, cab.z]) for (const y of [cab.y0 - 3.5, cab.y1]) cabPts.push(proj(tn, x, y, z));
  }
  // the sprites' bounds, with a margin for the wobble of the edges
  const bb = (pts: Pt[], m: number) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return { x0: Math.floor(x0 - m), y0: Math.floor(y0 - m), w: Math.ceil(x1 - x0 + 2 * m), h: Math.ceil(y1 - y0 + 2 * m) };
  };
  const hullPts = fronts.flatMap((u) => u.p);
  const gantry: Pt[] = [];
  if (deck === 'trawler') {
    const gx = 34;
    const gy = deckY(gx);
    for (const [x, y] of [[gx - 6, gy], [gx + 1, gy - 34], [gx + 8, gy]] as Pt[]) gantry.push(proj(tn, x, y, 0));
  }
  const OB = bb([...hullPts, ...rg, ...cabPts, ...gantry, proj(tn, -50, sheer(-50) - 7, 0)], 3);
  const IB = bb(rg, 3);

  /* ------------------------------------------------ inner: the deck, the inside of the far side, the far rail */
  const inner = (() => {
    const { cv, ctx } = cpuSprite(IB.w, IB.h, q, -IB.x0, -IB.y0);
    const poly = rg.flatMap(([x, y]) => [x, y]);
    paintForm(ctx, poly, '#8A6644', rnd, { alpha: 0.95, layers: 3, grain: Math.round(4 * Math.abs(tn.c)), ink: INK, inkA: 0.5, inkW: 0.4, speck: 16, light: '#C4A074', shade: '#4A3220' });
    ctx.save();
    tracePoly(ctx, poly);
    ctx.clip();
    // ribs across the inside, from the far gunwale down to the floor and up to the near one
    ctx.strokeStyle = rgba('#3A2A1C', 0.5);
    ctx.lineWidth = 0.5;
    for (let x = -36; x < 44; x += rnd.range(10, 14)) {
      const b = halfBeam(x);
      const pts = [proj(tn, x, sheer(x) + 0.5, -b * 0.95), proj(tn, x, deckY(x), -b * 0.4), proj(tn, x, deckY(x), b * 0.4), proj(tn, x, sheer(x) + 0.5, b * 0.95)];
      ctx.beginPath();
      ctx.moveTo(pts[0]![0], pts[0]![1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }
    ctx.restore();
    // the far rail's cap, lit along its top
    brush(ctx, backRail, 1.4, '#B8966A', 0.9, 0.9);
    brush(ctx, backRail.map(([x, y]) => [x, y - 0.5] as Pt), 0.55, '#F0DDB0', 0.55, 0.9);
    granulate(cv, 4141, q, 0.6);
    return toPart(settle(cv), q, IB.x0, IB.y0, IB.w, IB.h);
  })();

  /* ------------------------------------------------ the outside, in its layers */
  // the outline of the hull's outside as seen: the faces toward the viewer, filled into a mask and traced
  const R = 2.5;
  const mask = makeCanvas(OB.w * R, OB.h * R);
  const mg = mask.getContext('2d', { willReadFrequently: true })!;
  mg.setTransform(R, 0, 0, R, -OB.x0 * R, -OB.y0 * R);
  mg.fillStyle = '#000';
  mg.strokeStyle = '#000';
  mg.lineWidth = 0.35;
  for (const u of fronts) {
    mg.beginPath();
    mg.moveTo(u.p[0]![0], u.p[0]![1]);
    for (const p of u.p.slice(1)) mg.lineTo(p[0], p[1]);
    mg.closePath();
    mg.fill();
    mg.stroke();
  }
  const px = mg.getImageData(0, 0, mask.width, mask.height).data;
  const sil = simplify(outline(px, mask.width, mask.height), 0.7).map(([x, y]) => [x / R + OB.x0, y / R + OB.y0] as Pt);
  const silPoly = sil.flatMap(([x, y]) => [x, y]);
  const sprite = () => cpuSprite(OB.w, OB.h, q, -OB.x0, -OB.y0);
  const clipSil = (ctx: CanvasRenderingContext2D) => {
    tracePoly(ctx, silPoly);
    ctx.clip();
  };
  // faces filled flat into a scratch layer, then laid on in one glaze (so the faces' seams do not show)
  const l = makeCanvas(Math.round(OB.w * q), Math.round(OB.h * q));
  const lg = l.getContext('2d', { willReadFrequently: true })!;
  const glaze = (ctx: CanvasRenderingContext2D, fill: (u: Quad) => string | null, a: number) => {
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.clearRect(0, 0, l.width, l.height);
    lg.setTransform(q, 0, 0, q, -OB.x0 * q, -OB.y0 * q);
    lg.lineWidth = 0.4;
    for (const u of fronts) {
      const col = fill(u);
      if (!col) continue;
      lg.fillStyle = col;
      lg.strokeStyle = col;
      lg.beginPath();
      lg.moveTo(u.p[0]![0], u.p[0]![1]);
      for (const p of u.p.slice(1)) lg.lineTo(p[0], p[1]);
      lg.closePath();
      lg.fill();
      lg.stroke();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a;
    ctx.drawImage(l, 0, 0);
    ctx.restore();
  };
  const ok = silPoly.length >= 6;

  // the hull (tinted): its body, each face lit by how it turns to the light, the transom board darker
  const hull = sprite();
  if (ok) {
    paintForm(hull.ctx, silPoly, MID, rnd, { alpha: 0.96, layers: 4, grain: Math.round(7 * Math.abs(tn.c)), ink: INK, inkA: 0.68, inkW: 0.65, speck: 60, pool: 1.2, light: LIT, shade: SHADE });
    hull.ctx.save();
    clipSil(hull.ctx);
    glaze(hull.ctx, (u) => mix('#3A3A3A', '#C8C8C8', u.lit), 0.34);
    glaze(hull.ctx, (u) => (u.t0 < 0 ? '#5E5E5E' : null), 0.85);
    hull.ctx.restore();
    granulate(hull.cv, 4242, q, 0.7);
  }
  // the sheer strake under the gunwale (tinted with the boat's accent)
  const accent = sprite();
  if (ok) {
    accent.ctx.save();
    clipSil(accent.ctx);
    glaze(accent.ctx, (u) => (u.t0 >= 0 && u.t1 <= 0.16 ? MID : null), 0.8);
    accent.ctx.restore();
  }
  // in their own colours: the boot-topping at the waterline, the clinker strakes, the rail, the stem
  const fixA = sprite();
  if (ok) {
    const ctx = fixA.ctx;
    ctx.save();
    clipSil(ctx);
    glaze(ctx, (u) => (u.t0 >= 0 && u.y > -2.6 ? '#21303A' : null), 0.76);
    // clinker strakes: a shadow line under each plank's edge, a lifted edge above it, where the side faces the viewer
    for (const row of [3, 4, 5]) {
      const tLine = TS[row]!;
      for (const side of [1, -1]) {
        let run: Pt[] = [];
        const flush = () => {
          if (run.length > 2) {
            inkDashes(ctx, run.flatMap(([x, y]) => [x, y]), rnd, { color: '#241A14', alpha: 0.48, w: 0.5, closed: false, dash: [8, 24], gap: [0.6, 2.4] });
            brush(ctx, run.map(([x, y]) => [x, y - 0.8] as Pt), 0.6, '#FFF2D2', 0.24, 0.9);
          }
          run = [];
        };
        for (let i = 0; i <= STATIONS; i++) {
          const x = -50 + (100 * i) / STATIONS;
          if (tLine > tMax(x) || !facing(i, row, side)) {
            flush();
            continue;
          }
          const p = skin(x, tLine, side);
          run.push(proj(tn, p[0], p[1], p[2]));
        }
        flush();
      }
    }
    ctx.restore();
  }
  // the rail: a capped gunwale with a lit top edge, round the front of the boat; the stem post when the bow swings round
  brush(fixA.ctx, frontRail, 1.7, '#C7A676', 0.95, 0.9);
  brush(fixA.ctx, frontRail.map(([x, y]) => [x, y - 0.7] as Pt), 0.7, '#F6E6BC', 0.7, 0.9);
  if (tn.s > 0.15) {
    const stem = [proj(tn, -50, sheer(-50) - 1, 0), proj(tn, -49, (sheer(-49) + keel(-49)) / 2, 0), proj(tn, -47, Math.min(CUT, keel(-47)), 0)];
    brush(fixA.ctx, stem, 1.1, '#3A2A1C', 0.7, 0.8);
  }

  // the wheelhouse (tinted with the boat's cabin colour): its faces toward the viewer, the roof seen from above; then, in
  // their own colours, its windows and the funnel, and the trawler's gantry
  let cabin: ReturnType<typeof sprite> | null = null;
  let fixB: ReturnType<typeof sprite> | null = null;
  if (cab || gantry.length) fixB = sprite();
  if (cab && fixB) {
    cabin = sprite();
    const P = (x: number, y: number, z: number) => proj(tn, x, y, z);
    const face = (pts: Pt[], col: string, light = LIT) =>
      paintForm(cabin!.ctx, pts.flatMap(([x, y]) => [x, y]), col, rnd, { alpha: 0.96, layers: 3, grain: 3, ink: INK, inkA: 0.62, inkW: 0.5, speck: 14, light, shade: SHADE });
    const { x0, x1, z, y0, y1 } = cab;
    // an end: the forward one when the bow swings toward the viewer, the after one when the stern does
    const endX = tn.s > 0 ? x0 : x1;
    // (a little above the middle grey: the side painting's wheelhouse is lifted by its bloom toward the light)
    if (Math.abs(tn.s) > 0.08) face([P(endX, y1, -z), P(endX, y1, z), P(endX, y0, z), P(endX, y0, -z)], '#929292');
    if (tn.c > 0.06) face([P(x0, y1, z), P(x1, y1, z), P(x1, y0, z), P(x0, y0, z)], '#A4A4A4');
    // the roof, overhanging a little all round, seen from above
    const o = 1.6;
    face([P(x0 - o, y0, -z - o), P(x1 + o, y0, -z - o), P(x1 + o, y0, z + o), P(x0 - o, y0, z + o)], '#727272', '#CACACA');
    granulate(cabin.cv, 4343, q, 0.6);
    const g = fixB.ctx;
    const glass = (pts: Pt[]) =>
      paintForm(g, pts.flatMap(([x, y]) => [x, y]), '#34505E', rnd, { alpha: 0.96, layers: 2, light: '#9AB6C0', ink: INK, inkA: 0.6, inkW: 0.4, speck: 0, lite: true });
    const cw = x1 - x0;
    if (tn.c > 0.3) {
      for (let k = 0; k < 2; k++) {
        const wx = x0 + 3 + k * (cw * 0.5);
        glass([P(wx, y0 + 4, z), P(wx + cw * 0.34, y0 + 4, z), P(wx + cw * 0.34, y0 + 10.5, z), P(wx, y0 + 10.5, z)]);
      }
    }
    if (Math.abs(tn.s) > 0.35) glass([P(endX, y0 + 4, -z * 0.55), P(endX, y0 + 4, z * 0.55), P(endX, y0 + 10.5, z * 0.55), P(endX, y0 + 10.5, -z * 0.55)]);
    // the funnel, standing on the roof
    const fx = x0 + cw * 0.78;
    const [bx, by] = P(fx, y0, 0);
    paintForm(g, [bx - 2, by, bx + 2, by, bx + 1.6, by - 8, bx - 1.6, by - 8], '#38383C', rnd, { alpha: 0.97, layers: 2, ink: INK, inkA: 0.6, inkW: 0.4, speck: 0, lite: true });
    g.fillStyle = rgba('#B4583F', 0.9);
    g.fillRect(bx - 1.7, by - 6.4, 3.4, 1.4);
  }
  if (gantry.length === 3 && fixB) {
    const g = fixB.ctx;
    g.strokeStyle = rgba('#3A3A3E', 0.95);
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(gantry[0]![0], gantry[0]![1]);
    g.lineTo(gantry[1]![0], gantry[1]![1]);
    g.lineTo(gantry[2]![0], gantry[2]![1]);
    g.stroke();
    g.fillStyle = '#4A4A4E';
    g.beginPath();
    g.arc(gantry[1]![0], gantry[1]![1], 1.7, 0, Math.PI * 2);
    g.fill();
  }
  return { phi, q, inner, box: OB, hull: settle(hull.cv), accent: settle(accent.cv), fixA: settle(fixA.cv), cabin: cabin ? settle(cabin.cv) : null, fixB: fixB ? settle(fixB.cv) : null };
}

/** the angles painted: index k - 1 holds +k steps (the bow toward the viewer), VIEW_COUNT + k - 1 holds -k */
export const VIEW_ANGLES: number[] = [];
for (const sign of [1, -1]) for (let k = 1; k <= VIEW_COUNT; k++) VIEW_ANGLES.push(sign * k * VIEW_STEP);

let scratch: HTMLCanvasElement | null = null;
/** lay a grey layer on in a colour: its middle grey becomes the colour, lighter greys lighter, darker darker */
function tinted(out: CanvasRenderingContext2D, layer: HTMLCanvasElement, color: string): void {
  if (!scratch || scratch.width < layer.width || scratch.height < layer.height) scratch = makeCanvas(Math.max(layer.width, scratch?.width ?? 0), Math.max(layer.height, scratch?.height ?? 0));
  const g = scratch.getContext('2d')!;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, layer.width, layer.height);
  g.drawImage(layer, 0, 0);
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = color;
  g.fillRect(0, 0, layer.width, layer.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(layer, 0, 0);
  g.globalCompositeOperation = 'source-over';
  out.drawImage(scratch, 0, 0, layer.width, layer.height, 0, 0, layer.width, layer.height);
}

/** one painted angle of a boat's kind, in its colours (a few quick compositing steps, about a millisecond) */
export function tintView(b: BaseView, spec: BoatSpec): BoatView {
  const cv = makeCanvas(b.hull.width, b.hull.height);
  const ctx = cv.getContext('2d')!;
  tinted(ctx, b.hull, spec.hull);
  tinted(ctx, b.accent, spec.accent);
  ctx.drawImage(b.fixA, 0, 0);
  if (b.cabin) tinted(ctx, b.cabin, spec.cabin);
  if (b.fixB) ctx.drawImage(b.fixB, 0, 0);
  return { phi: b.phi, inner: b.inner, outer: toPart(cv, b.q, b.box.x0, b.box.y0, b.box.w, b.box.h) };
}

/** where step k (-VIEW_COUNT … VIEW_COUNT, not 0) is kept in a list of views */
export const viewIndex = (k: number): number => (k > 0 ? k - 1 : VIEW_COUNT - k - 1);
