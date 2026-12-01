/**
 * Hand-painted watercolor sprites for the harbor's four fishermen, and for what they handle (the fish boxes, the
 * handcart, the mender's net, the punt at the foot of the steps). The figures are the orchard pickers' build (the brick
 * crew's and the vine gardener's rig, the same brushwork; see src/orchard/scene/pickerArt.ts, whose painting this
 * follows), dressed for a late-autumn harbor:
 * - the net mender, an old man: a navy gansey with its knitted yoke, dark trousers, short sea boots, a tweed flat cap,
 *   grey hair and a short white beard;
 * - the hauler: a yellow oilskin smock over a gansey, a navy knitted cap (the smock's hood up in a blow), dark
 *   trousers into black sea boots;
 * - the stacker: a faded red smock, a grey gansey, thigh waders, bare-headed (the hood up in a blow);
 * - the skipper: a long ochre oilskin coat to the knee (its skirt painted apart so the wind can take it), a
 *   sou'wester, sea boots.
 * Storybook faces, as the grocer's after the owner's note ("too realistic for the art style"): small dark dabs for
 * eyes, a small soft nose, warm cheeks, a short line of a mouth, no wrinkles.
 * The limbs are cylinders, so one painted arm and one painted leg serve every view; the torso, the head (with its hat
 * or hood), the collar, the boots and the coat's skirt are painted once per view round the vertical axis (view 0 faces
 * the right of the screen, a quarter of the way round faces the viewer). Everything is lit from the upper left.
 */
import { Rand } from '../../scene/prng';
import { tracePoly } from '../../scene/watercolor';
import { makeCanvas } from './cpu';
import { artKey, keepValue, restoreValue } from './artCache';
import { brush, flat, granulate, mix, paintForm, smoothPoly, type FormOpts, type Pt } from '../../river/scene/boatInk';
import { VIEWS } from '../../vine/scene/gardenerDims';

export type FisherId = 'mender' | 'hauler' | 'stacker' | 'skipper';

export interface Part {
  cv: HTMLCanvasElement;
  /** pivot position inside the canvas, in units; size in units */
  px: number;
  py: number;
  w: number;
  h: number;
}

export interface Sprites {
  torso: Part[];
  head: Part[];
  /** the head with the hood up (the two hands; painted after the page shows, null until then) */
  hood: Part[] | null;
  /** the collar (a gansey's rolled neck, the smock's hood lying on the shoulders, the coat's collar), per view */
  collar: Part[];
  boot: Part[];
  /** the coat's skirt from the waist to the knee (the skipper), per view */
  skirt: Part[] | null;
  upper: Part;
  fore: Part;
  upperFar: Part;
  foreFar: Part;
  thigh: Part;
  shin: Part;
  thighFar: Part;
  shinFar: Part;
  knee: Part;
  elbow: Part;
}

interface Pig {
  base: string;
  light: string;
  shade: string;
}

type Garment = 'gansey' | 'smock' | 'coat';
type Hat = 'cap' | 'watch' | 'bare' | 'souwester';

interface Look {
  id: FisherId;
  garment: Garment;
  /** the outer garment (the gansey itself, the smock, the coat) */
  outer: Pig;
  /** the gansey under a smock or coat (its neck shows) */
  knit: Pig;
  trouser: Pig;
  /** the thigh's cloth: trousers, or waders */
  thighCol: Pig;
  /** the shin: trousers, or the rubber of a sea boot */
  shinCol: Pig;
  rubberShin: boolean;
  boot: Pig;
  hair: Pig;
  hat: Hat;
  hatCol: Pig;
  beard: Pig | null;
  skin: Pig;
  /** a stouter body (the old mender) */
  stout: number;
}

const OILSKIN_SHEEN = '#FFF8E0';

function lookFor(id: FisherId): Look {
  const trouser = { base: '#43464C', light: '#8A8E94', shade: '#16181C' };
  const rubber = { base: '#2C2E30', light: '#7C8286', shade: '#0C0E10' };
  if (id === 'mender') {
    const navy = { base: '#2F3B55', light: '#6E7E9C', shade: '#121828' };
    return {
      id,
      garment: 'gansey',
      outer: navy,
      knit: navy,
      trouser: { base: '#4C4842', light: '#8E887E', shade: '#1E1C18' },
      thighCol: { base: '#4C4842', light: '#8E887E', shade: '#1E1C18' },
      shinCol: { base: '#4C4842', light: '#8E887E', shade: '#1E1C18' },
      rubberShin: false,
      boot: rubber,
      hair: { base: '#B4B0A8', light: '#E8E4DC', shade: '#6A665E' },
      hat: 'cap',
      hatCol: { base: '#6E5C46', light: '#A8947A', shade: '#2E2418' },
      beard: { base: '#D8D4CC', light: '#F6F4EE', shade: '#8C887E' },
      skin: { base: '#DEA486', light: '#FCDCC4', shade: '#8A4C34' },
      stout: 1,
    };
  }
  if (id === 'hauler') {
    return {
      id,
      garment: 'smock',
      outer: { base: '#D8A632', light: '#F8DE86', shade: '#7A561A' },
      knit: { base: '#2C3650', light: '#66769A', shade: '#10141E' },
      trouser,
      thighCol: trouser,
      shinCol: rubber,
      rubberShin: true,
      boot: rubber,
      hair: { base: '#4A3828', light: '#8A6E52', shade: '#1E140C' },
      hat: 'watch',
      hatCol: { base: '#2E3A56', light: '#6C7CA0', shade: '#121828' },
      beard: null,
      skin: { base: '#E0AA86', light: '#FFE0C6', shade: '#8C5036' },
      stout: 0,
    };
  }
  if (id === 'stacker') {
    const wader = { base: '#3A3E36', light: '#7E8476', shade: '#141610' };
    return {
      id,
      garment: 'smock',
      outer: { base: '#B4614C', light: '#EAA894', shade: '#5A2A20' },
      knit: { base: '#8A8C8A', light: '#C8CAC6', shade: '#3E403E' },
      trouser: wader,
      thighCol: wader,
      shinCol: wader,
      rubberShin: true,
      boot: { base: '#34382F', light: '#7A8070', shade: '#10120C' },
      hair: { base: '#A0623A', light: '#DA9E6E', shade: '#4A2814' },
      hat: 'bare',
      hatCol: { base: '#B4614C', light: '#EAA894', shade: '#5A2A20' },
      beard: null,
      skin: { base: '#E4B08E', light: '#FFE4CC', shade: '#905638' },
      stout: 0.3,
    };
  }
  return {
    id,
    garment: 'coat',
    outer: { base: '#BE8E3A', light: '#EEC87E', shade: '#5E4216' },
    knit: { base: '#2C3650', light: '#66769A', shade: '#10141E' },
    trouser,
    thighCol: trouser,
    shinCol: rubber,
    rubberShin: true,
    boot: rubber,
    hair: { base: '#8C8880', light: '#C8C4BA', shade: '#46423C' },
    hat: 'souwester',
    hatCol: { base: '#C99A36', light: '#F4D684', shade: '#6A4A14' },
    beard: { base: '#9C968C', light: '#D4D0C6', shade: '#55514A' },
    skin: { base: '#D89C7C', light: '#F8D6BE', shade: '#844A30' },
    stout: 0.5,
  };
}

const TAU = Math.PI * 2;
/** the painting camera: how much a step toward the viewer shifts a point down the sprite */
const KA = 0.15;

const part = (w: number, h: number, px: number, py: number, q: number, paint: (ctx: CanvasRenderingContext2D) => void, grain = 0.6, seed = 5): Part => {
  const cv = makeCanvas(Math.ceil(w * q), Math.ceil(h * q));
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(q, 0, 0, q, px * q, py * q);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx);
  if (grain > 0) granulate(cv, seed, q, grain);
  return { cv, px, py, w, h };
};

const tinted = (src: Part, rgb: string, a: number): Part => {
  const cv = makeCanvas(src.cv.width, src.cv.height);
  const c = cv.getContext('2d')!;
  c.drawImage(src.cv, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = `rgba(${rgb},${a})`;
  c.fillRect(0, 0, cv.width, cv.height);
  return { ...src, cv };
};

function limbPoly(len: number, w0: number, w1: number, bow = 0): number[] {
  const pts: Pt[] = [];
  const n = 5;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = (w0 + (w1 - w0) * t) * (0.94 + 0.1 * Math.sin(Math.PI * t));
    pts.push([len * t, -w / 2 + bow * Math.sin(Math.PI * t)]);
  }
  pts.push([len + w1 * 0.42, 0]);
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const w = (w0 + (w1 - w0) * t) * (0.94 + 0.1 * Math.sin(Math.PI * t));
    pts.push([len * t, w / 2 + bow * Math.sin(Math.PI * t)]);
  }
  pts.push([-w0 * 0.42, 0]);
  return smoothPoly(pts, 3, true);
}

const lin = (xs: number[], ys: number[], v: number): number => {
  if (v <= xs[0]!) return ys[0]!;
  for (let i = 1; i < xs.length; i++) {
    if (v <= xs[i]!) {
      const t = (v - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
      return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t;
    }
  }
  return ys[ys.length - 1]!;
};
const ss = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};
const rgbaPig = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

interface SP {
  x: number;
  y: number;
  vis: number;
}

function visRuns(ps: SP[], th = 0.04): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const p of ps) {
    if (p.vis > th) cur.push([p.x, p.y]);
    else {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function hull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}

/* ------------------------------------------------------------------ the torso */

/** the body's cross-section at a height above the hip; a smock or a coat stands off it a little, an old man is stouter */
const TH = [-16, -10, -5, 2, 12, 22, 30, 34, 37, 39.5, 41.5, 43];
const TDF0 = [7.8, 7.6, 8.2, 8.6, 8.8, 8.5, 7.7, 6.5, 4.7, 2.7, 1.2, 0.4];
const TDB0 = [7.2, 7.0, 7.8, 8.2, 8.6, 8.7, 7.9, 6.7, 4.9, 2.9, 1.4, 0.5];
const TW0 = [9.4, 9.2, 9.5, 9.6, 9.8, 9.9, 9.5, 8.3, 5.7, 2.8, 1.3, 0.5];

interface Prof {
  df: number[];
  db: number[];
  w: number[];
}

function profileFor(L: Look): Prof {
  const loose = L.garment === 'gansey' ? 0 : 0.7;
  const belly = (i: number): number => L.stout * Math.max(0, 1 - Math.abs(TH[i]! - 6) / 16) * 1.4;
  return {
    df: TDF0.map((v, i) => v + (i < 9 ? loose : loose * 0.4) + belly(i)),
    db: TDB0.map((v, i) => v + (i < 9 ? loose * 0.8 : loose * 0.3) + belly(i) * 0.3),
    w: TW0.map((v, i) => v + (i < 9 ? loose : loose * 0.4) + belly(i) * 0.6),
  };
}

function tsp(P: Prof, t: number, h: number, psi: number, pad = 0): SP {
  const df = lin(TH, P.df, h);
  const db = lin(TH, P.db, h);
  const w = lin(TH, P.w, h);
  const c = Math.cos(t);
  const sn = Math.sin(t);
  const A = c >= 0 ? df : db;
  const a = (A + pad) * c;
  const b = (w + pad) * sn;
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  return { x: a * cp - b * sp, y: -h + KA * (a * sp + b * cp), vis: (c / A) * sp + (sn / w) * cp };
}

function torsoOutline(P: Prof, psi: number, hs: number[], pad = 0): number[] {
  const Lp: Pt[] = [];
  const Rp: Pt[] = [];
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  for (const h of hs) {
    const df = lin(TH, P.df, h) + pad;
    const db = lin(TH, P.db, h) + pad;
    const w = lin(TH, P.w, h) + pad;
    let lo = Infinity;
    let hi = -Infinity;
    let ylo = -h;
    let yhi = -h;
    for (let k = 0; k < 64; k++) {
      const t = (k / 64) * TAU;
      const c = Math.cos(t);
      const a = (c >= 0 ? df : db) * c;
      const b = w * Math.sin(t);
      const x = a * cp - b * sp;
      const y = -h + KA * (a * sp + b * cp);
      if (x < lo) {
        lo = x;
        ylo = y;
      }
      if (x > hi) {
        hi = x;
        yhi = y;
      }
    }
    Lp.push([lo, ylo]);
    Rp.push([hi, yhi]);
  }
  // the hem: the near half of the lowest ring (its curve shows when the body is seen a little from above)
  const h0 = hs[0]!;
  const ring: Pt[] = [];
  for (let k = 0; k <= 24; k++) {
    const t = (k / 24) * TAU;
    const p = tsp(P, t, h0, psi, pad);
    if (p.vis > 0) ring.push([p.x, p.y]);
  }
  ring.sort((a, b) => a[0] - b[0]);
  return smoothPoly([...Lp.slice().reverse(), ...ring, ...Rp], 3, true);
}

function torsoBand(P: Prof, psi: number, hs: number[], tLo: (h: number) => number, tHi: (h: number) => number, pad: number): number[] | null {
  const Lp: Pt[] = [];
  const Rp: Pt[] = [];
  let wmax = 0;
  for (const h of hs) {
    let lo = Infinity;
    let hi = -Infinity;
    let yl = 0;
    let yh = 0;
    const a = tLo(h);
    const b = tHi(h);
    for (let k = 0; k <= 22; k++) {
      const p = tsp(P, a + ((b - a) * k) / 22, h, psi, pad);
      if (p.vis <= 0.02) continue;
      if (p.x < lo) {
        lo = p.x;
        yl = p.y;
      }
      if (p.x > hi) {
        hi = p.x;
        yh = p.y;
      }
    }
    if (hi >= lo) {
      Lp.push([lo, yl]);
      Rp.push([hi, yh]);
      wmax = Math.max(wmax, hi - lo);
    }
  }
  if (Lp.length < 2 || wmax < 0.9) return null;
  return smoothPoly([...Lp, ...Rp.reverse()], 3, true);
}

/** a stroke round the body at height h over the azimuths a0 … a1, only where it faces the viewer */
function ringRuns(P: Prof, psi: number, h: number, a0: number, a1: number, pad: number, n = 18): Pt[][] {
  const pts: SP[] = [];
  for (let k = 0; k <= n; k++) pts.push(tsp(P, a0 + ((a1 - a0) * k) / n, h, psi, pad));
  return visRuns(pts, 0.03);
}

function paintTorsoView(L: Look, psi: number, q: number, k: number): Part {
  const P = profileFor(L);
  return part(48, 76, 24, 56, q, (ctx) => {
    const rnd = new Rand(5701 + k + seedOf(L.id) * 50);
    const pf = (poly: number[], base: string, o: FormOpts) => paintForm(ctx, poly, base, rnd, { flip: false, ...o });
    const C = L.outer;
    const hem = L.garment === 'gansey' ? -10 : L.garment === 'smock' ? -15 : -10;
    const hs = [hem, hem + 1.6, -5, -1, 3, 8, 13, 18, 23, 28, 32, 35, 37.5, 39.5, 41.5, 42.8];
    const body = torsoOutline(P, psi, hs);
    const oil = L.garment !== 'gansey';
    pf(body, C.base, { light: C.light, shade: C.shade, alpha: 0.97, layers: 4, amp: 0.03, lightA: oil ? 0.36 : 0.26, shadeA: 0.32, inkW: 0.55, speck: oil ? 40 : 90, grain: oil ? 0 : 3, grainColor: mix(C.shade, '#000000', 0.2) });
    ctx.save();
    tracePoly(ctx, body);
    ctx.clip();
    if (L.garment === 'gansey') {
      // the knit: rows of stitches across the body, a band of raised pattern over the chest and shoulders, the welt
      for (let h = hem + 0.8; h < 41; h += 1.15) {
        for (const run of ringRuns(P, psi, h, -Math.PI, Math.PI, 0.1, 24)) brush(ctx, run, 0.2, C.shade, h > 24 && h < 36 ? 0.36 : 0.18, 0.95);
      }
      for (let h = 25; h < 36; h += 2.3) {
        for (const run of ringRuns(P, psi, h, -Math.PI, Math.PI, 0.15, 24)) brush(ctx, run, 0.45, C.light, 0.22, 0.95);
      }
      for (let a = -Math.PI; a < Math.PI; a += 0.32) {
        const pts: SP[] = [tsp(P, a, hem + 0.3, psi, 0.15), tsp(P, a, hem + 3.6, psi, 0.15)];
        for (const run of visRuns(pts, 0.05)) brush(ctx, run, 0.25, C.shade, 0.4, 0.8);
      }
      // the folds where the knit gathers as he leans over his work
      for (const t0 of [2.4, -2.4]) {
        const pts: SP[] = [];
        for (let h = 20; h >= -4; h -= 3) pts.push(tsp(P, t0, h, psi));
        for (const run of visRuns(pts)) brush(ctx, run, 0.8, C.shade, 0.18, 0.9);
      }
    } else {
      // oilskin: stiff folds that catch the light (the shine of the oiled cloth), a seam down each side
      for (const t0 of [0.9, 2.2, -0.9, -2.2, 3.0]) {
        const pts: SP[] = [];
        for (let h = 33; h >= hem + 1; h -= 3.6) pts.push(tsp(P, t0 + Math.sin(h * 0.2) * 0.08, h, psi, 0.05));
        for (const run of visRuns(pts)) {
          brush(ctx, run, 0.9, C.shade, 0.22, 0.9);
          brush(ctx, run.map(([x, y]) => [x - 0.6, y] as Pt), 0.45, OILSKIN_SHEEN, 0.32, 0.9);
        }
      }
      const seam: SP[] = [];
      for (let h = 37; h >= hem; h -= 3) seam.push(tsp(P, Math.PI / 2 + 0.1, h, psi, 0.05));
      for (const run of visRuns(seam)) brush(ctx, run, 0.3, C.shade, 0.35, 0.9);
      const seam2: SP[] = [];
      for (let h = 37; h >= hem; h -= 3) seam2.push(tsp(P, -Math.PI / 2 - 0.1, h, psi, 0.05));
      for (const run of visRuns(seam2)) brush(ctx, run, 0.3, C.shade, 0.35, 0.9);
      if (L.garment === 'smock') {
        // the big front pocket of a fisherman's smock, across the belly
        const pocket = torsoBand(P, psi, [8, 5, 2, -1, -4], () => -0.95, () => 0.95, 0.35);
        if (pocket) {
          ctx.fillStyle = rgbaPig(C.shade, 0.18);
          tracePoly(ctx, pocket);
          ctx.fill();
          for (const run of ringRuns(P, psi, 8, -0.95, 0.95, 0.4, 10)) {
            brush(ctx, run, 0.5, C.shade, 0.55, 0.6);
            brush(ctx, run.map(([x, y]) => [x, y - 0.7] as Pt), 0.35, OILSKIN_SHEEN, 0.4, 0.6);
          }
        }
        // the hem's turned edge
        for (const run of ringRuns(P, psi, hem + 1.2, -Math.PI, Math.PI, 0.2, 24)) brush(ctx, run, 0.4, C.shade, 0.4, 0.95);
      } else {
        // the coat: buttoned down the front, a belt
        const front: SP[] = [];
        for (let h = 38; h >= hem; h -= 2) front.push(tsp(P, 0.12, h, psi, 0.15));
        for (const run of visRuns(front, 0.05)) brush(ctx, run, 0.4, C.shade, 0.6, 0.6);
        for (let h = 34; h > 0; h -= 8) {
          const b = tsp(P, 0.3, h, psi, 0.3);
          if (b.vis > 0.1) {
            ctx.fillStyle = 'rgba(40,30,18,0.85)';
            ctx.beginPath();
            ctx.ellipse(b.x, b.y, 0.6, 0.6, 0, 0, TAU);
            ctx.fill();
          }
        }
        for (const run of ringRuns(P, psi, 4, -Math.PI, Math.PI, 0.35, 24)) brush(ctx, run, 1.4, mix(C.base, C.shade, 0.45), 0.85, 0.2);
      }
      // the sheen of the wet oilskin on the lit shoulder and chest
      const lit: SP[] = [];
      for (let h = 34; h >= 12; h -= 3) lit.push(tsp(P, Math.PI * 0.75 - psi * 0, h, psi, 0.1));
      void lit;
      ctx.fillStyle = rgbaPig(OILSKIN_SHEEN, 0.16);
      for (let i = 0; i < 3; i++) {
        const p = tsp(P, rnd.range(-2.6, 2.6), rnd.range(16, 34), psi, 0.1);
        if (p.vis > 0.25) {
          ctx.beginPath();
          ctx.ellipse(p.x - 1, p.y, 1.2, 3.2, -0.2, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }, 0.45, 261 + k + seedOf(L.id) * 17);
}

const seedOf = (id: FisherId): number => (id === 'mender' ? 0 : id === 'hauler' ? 1 : id === 'stacker' ? 2 : 3);

/* ------------------------------------------------------------------ the coat's skirt */

/** the coat from the belt (h = 4 above the hip) to just below the knee (h = -34), flaring a little; per view */
function paintSkirtView(L: Look, psi: number, q: number, k: number): Part {
  const C = L.outer;
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  return part(44, 50, 22, 8, q, (ctx) => {
    const rnd = new Rand(5901 + k);
    const R = (h: number, c: number): number => (c >= 0 ? 9.6 : 9.2) + (4 - h) * 0.1;
    const at = (t: number, h: number): SP => {
      const c = Math.cos(t);
      const a = R(h, c) * c;
      const b = (10.2 + (4 - h) * 0.12) * Math.sin(t);
      return { x: a * cp - b * sp, y: -h + KA * (a * sp + b * cp), vis: c * sp + Math.sin(t) * cp };
    };
    const hs = [4, -6, -16, -26, -34];
    const Lp: Pt[] = [];
    const Rp: Pt[] = [];
    for (const h of hs) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < 48; i++) {
        const p = at((i / 48) * TAU, h);
        lo = Math.min(lo, p.x);
        hi = Math.max(hi, p.x);
      }
      Lp.push([lo, -h]);
      Rp.push([hi, -h]);
    }
    const ring: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const p = at((i / 24) * TAU, -34);
      if (p.vis > 0) ring.push([p.x, p.y]);
    }
    ring.sort((a, b) => a[0] - b[0]);
    const poly = smoothPoly([...Lp, ...ring, ...Rp.slice().reverse()], 3, true);
    paintForm(ctx, poly, C.base, rnd, { flip: false, light: C.light, shade: C.shade, alpha: 0.97, layers: 4, amp: 0.03, lightA: 0.34, shadeA: 0.32, inkW: 0.5, speck: 30 });
    ctx.save();
    tracePoly(ctx, poly);
    ctx.clip();
    // the front opening, the folds hanging from the belt
    for (const t0 of [0.12, 1.2, 2.3, -1.2, -2.3, 3.1]) {
      const pts: SP[] = [at(t0, 3), at(t0 + 0.05, -14), at(t0 + 0.1, -33)];
      for (const run of visRuns(pts, 0.03)) {
        brush(ctx, run, t0 === 0.12 ? 0.45 : 0.9, C.shade, t0 === 0.12 ? 0.6 : 0.22, 0.85);
        if (t0 !== 0.12) brush(ctx, run.map(([x, y]) => [x - 0.7, y] as Pt), 0.4, OILSKIN_SHEEN, 0.3, 0.85);
      }
    }
    ctx.restore();
  }, 0.45, 281 + k);
}

/* ------------------------------------------------------------------ the head, faces and hats */

const HC = 12.6;
const HR = 8.5;
const HV = 9.3;
const headRho = (h: number): number => {
  const t = (h - HC) / HV;
  const jaw = h < 8.6 ? 0.66 + 0.34 * ss((h - 3.2) / 5.4) : 1;
  return HR * Math.sqrt(Math.max(0.0004, 1 - t * t)) * jaw;
};
function visWindow(psi: number, half: number): [number, number] | null {
  const p = ((psi % TAU) + TAU) % TAU;
  const lo = Math.max(0, p - half);
  const hi = Math.min(Math.PI, p + half);
  if (hi > lo) return [lo, hi];
  const w = p + half - TAU;
  if (w > 0) return [0, Math.min(Math.PI, w)];
  return null;
}

/** the face's outline (the part of the head that faces the viewer and is skin), or null from behind */
function faceRegion(psi: number, top: number): number[] | null {
  const half = (h: number): number => 0.68 + 0.84 * ss((h - 3.6) / 6.4);
  const rowsL: Pt[] = [];
  const rowsR: Pt[] = [];
  for (const h of [3.4, 4, 5, 6.2, 7.6, 9.2, 10.8, 12.4, 14, 15.6, 17.2]) {
    if (h > top) break;
    const w = visWindow(psi, half(h));
    if (!w) continue;
    const r = headRho(h);
    rowsL.push([r * Math.cos(w[1]), -h]);
    rowsR.push([r * Math.cos(w[0]), -h]);
  }
  if (rowsL.length < 3 || Math.max(...rowsR.map((p, i) => p[0] - rowsL[i]![0])) < 1.2) return null;
  return smoothPoly([...rowsL, ...rowsR.slice().reverse()], 3, true);
}

function paintHeadView(L: Look, psi: number, q: number, k: number, hood: boolean): Part {
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  const SK = L.skin;
  return part(50, 50, 25, 37, q, (ctx) => {
    const rnd = new Rand(5810 + seedOf(L.id) * 31 + k + (hood ? 400 : 0));
    const pf = (poly: number[], base: string, o: FormOpts) => paintForm(ctx, poly, base, rnd, { flip: false, ...o });
    const hp = (a: number, h: number, r = headRho(h)): SP => ({ x: r * Math.cos(psi + a), y: -h + KA * r * Math.sin(psi + a), vis: Math.sin(psi + a) });
    pf(flat([[-2.8, 2], [3, 2], [2.8, -5.4], [-2.6, -5.2]]), SK.base, { light: SK.light, shade: SK.shade, alpha: 0.96, layers: 2, inkW: 0.32, speck: 10 });
    // the nose: a small soft round, the storybook kind
    const nose = hp(0, 8.6, HR + 0.9);
    const paintNose = (): void => {
      if (nose.vis < -0.35) return;
      ctx.fillStyle = rgbaPig(mix(SK.base, '#D07A60', 0.4), 0.95);
      ctx.beginPath();
      ctx.ellipse(nose.x, nose.y, 1.1 + 0.3 * Math.abs(cp), 1.15, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgbaPig(SK.light, 0.6);
      ctx.beginPath();
      ctx.ellipse(nose.x - 0.4, nose.y - 0.4, 0.45, 0.4, 0, 0, TAU);
      ctx.fill();
    };
    if (sp < 0 && sp > -0.62) paintNose();
    // the head, hair all over
    const hsH = [3.3, 3.9, 5, 6.5, 8.5, 10.5, 12.6, 14.6, 16.6, 18.4, 19.9, 21, 21.7, 21.95];
    const Lh: Pt[] = hsH.map((h) => [-headRho(h), -h]);
    const Rh: Pt[] = hsH.map((h) => [headRho(h), -h]);
    const headPoly = smoothPoly([...Lh, ...Rh.reverse()], 3, true);
    pf(headPoly, L.hair.base, { light: L.hair.light, shade: L.hair.shade, alpha: 0.96, layers: 4, amp: 0.025, lightA: 0.3, shadeA: 0.24, inkW: 0.42, speck: 40 });
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i - 3) * 0.3;
      const pts: SP[] = [hp(a, 12), hp(a, 8.4), hp(a, 5.4)];
      for (const run of visRuns(pts, 0.1)) brush(ctx, run, 0.32, L.hair.shade, 0.35, 0.9);
    }
    for (const s of [-1, 1]) {
      const b = psi + s * 1.57;
      const vis = Math.sin(b);
      if (vis > -0.2) {
        const r = HR + 0.9;
        ctx.fillStyle = rgbaPig(mix(SK.base, '#C8705A', 0.3), 0.92);
        ctx.beginPath();
        ctx.ellipse(r * Math.cos(b), -HC + 0.6 + KA * r * vis, 0.55 + 1.15 * Math.max(0, vis), 2.3, 0, 0, TAU);
        ctx.fill();
      }
    }
    const skin = faceRegion(psi, 17.2);
    if (skin) {
      pf(skin, SK.base, { light: SK.light, shade: SK.shade, alpha: 0.96, layers: 4, amp: 0.025, lightA: 0.3, shadeA: 0.22, inkW: 0.42, speck: 30 });
      ctx.save();
      tracePoly(ctx, skin);
      ctx.clip();
      // weather-reddened cheeks
      ctx.fillStyle = 'rgba(214,100,82,0.24)';
      for (const s of [-1, 1]) {
        const p = hp(s * 0.72, 7.6);
        if (p.vis > 0.08) {
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 0.9 + 1.9 * p.vis, 1.6, 0, 0, TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
    // the beard: one soft shape round the jaw, a few strokes in it
    if (L.beard && sp > -0.5) {
      const B = L.beard;
      const pts: Pt[] = [];
      for (let a = -1.25; a <= 1.25; a += 0.25) {
        const top = hp(a, 7.2, headRho(7.2) + 0.5);
        const bot = hp(a, 3.2 - 0.9 * Math.cos(a), headRho(4) + 0.8);
        if (top.vis > -0.15) pts.push([top.x, top.y], [bot.x, bot.y + 0.8]);
      }
      if (pts.length >= 6) {
        const shape = smoothPoly(hull(pts), 2, true);
        pf(shape, B.base, { light: B.light, shade: B.shade, alpha: 0.95, layers: 3, inkW: 0.3, speck: 10 });
        for (let i = 0; i < 4; i++) {
          const a = rnd.range(-1, 1);
          const p0 = hp(a, 6.4, headRho(6.4) + 0.5);
          const p1 = hp(a, 3.6, headRho(4) + 0.6);
          if (p0.vis > 0.05) brush(ctx, [[p0.x, p0.y], [p1.x, p1.y]], 0.25, B.shade, 0.35, 0.9);
        }
      }
    }
    // the eyes: small dark dabs; the brows a soft stroke (grey for the old men)
    for (const s of [-1, 1]) {
      const e = hp(s * 0.36, 11.4, HR * 0.99);
      if (e.vis > 0.1) {
        ctx.fillStyle = 'rgba(40,28,22,0.92)';
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, 0.25 + 0.42 * e.vis, 0.7, 0, 0, TAU);
        ctx.fill();
      }
      const bp: SP[] = [hp(s * 0.14, 13.5, HR * 0.99), hp(s * 0.4, 13.9, HR * 0.99), hp(s * 0.66, 13.4, HR * 0.99)];
      for (const run of visRuns(bp, 0.08)) brush(ctx, run, 0.42, mix(L.beard ? L.beard.shade : L.hair.shade, '#000000', 0.1), 0.65, 0.9);
    }
    if (sp >= 0) paintNose();
    const mouth: SP[] = [hp(-0.28, 5.7, HR * 0.99), hp(0, 5.5, HR), hp(0.28, 5.7, HR * 0.99)];
    if (!L.beard) for (const run of visRuns(mouth, 0.06)) brush(ctx, run, 0.32, '#7A3A2C', 0.6, 0.9);
    else for (const run of visRuns(mouth, 0.06)) brush(ctx, run, 0.3, '#6A3A2C', 0.45, 0.9);
    if (hood) paintHood(ctx, L, psi, rnd);
    else paintHat(ctx, L, psi, rnd);
  }, 0.4, 251 + seedOf(L.id) * 9 + k + (hood ? 60 : 0));
}

function paintHat(ctx: CanvasRenderingContext2D, L: Look, psi: number, rnd: Rand): void {
  const H = L.hatCol;
  const opts: FormOpts = { flip: false, light: H.light, shade: H.shade, alpha: 0.98, layers: 4, amp: 0.022, lightA: 0.3, shadeA: 0.28, inkW: 0.5, speck: 50 };
  const at = (a: number, h: number, r: number): Pt => [r * Math.cos(psi + a), -h + KA * r * Math.sin(psi + a)];
  if (L.hat === 'bare') return;
  if (L.hat === 'cap') {
    // a tweed flat cap: a soft crown lying forward over a short stiff peak
    const crown: Pt[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      const fwd = Math.max(0, Math.cos(a));
      for (const [h, r] of [[15.4, HR + 1.1], [18.2, HR + 1.5 + fwd * 1.4], [20.6, HR * 0.95 + fwd * 1.6], [21.8, HR * 0.55 + fwd * 1.2]] as Array<[number, number]>) crown.push(at(a, h - fwd * 1.2, r));
    }
    const dome = smoothPoly(hull(crown), 2, true);
    paintForm(ctx, dome, H.base, rnd, { ...opts, speck: 70 });
    ctx.save();
    tracePoly(ctx, dome);
    ctx.clip();
    // the tweed: flecks and a faint check
    for (let i = 0; i < 26; i++) {
      const p = at(rnd.range(0, TAU), rnd.range(15, 21.5), HR + rnd.range(0, 2));
      ctx.fillStyle = rgbaPig(rnd.chance(0.5) ? H.light : H.shade, 0.45);
      ctx.fillRect(p[0], p[1], 0.45, 0.35);
    }
    const seam: Pt[] = [];
    for (let b = 0.1; b <= Math.PI - 0.1; b += 0.14) seam.push(at(b - psi, 16.2, HR + 1.2));
    brush(ctx, seam, 0.3, H.shade, 0.45, 0.9);
    ctx.restore();
    const peak: Pt[] = [];
    for (let a = -0.95; a <= 0.95; a += 0.12) peak.push(at(a, 15.3, HR + 1), at(a, 14.8, HR + 3.6 - Math.abs(a) * 1.6));
    const pk = smoothPoly(hull(peak), 2, true);
    if (Math.sin(psi) > -0.75) {
      paintForm(ctx, pk, mix(H.base, H.shade, 0.25), rnd, { ...opts, speck: 10, layers: 2 });
    }
    return;
  }
  if (L.hat === 'watch') {
    // a knitted watch cap: a snug dome and its turned-up rib
    const crown: Pt[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      for (const [h, r] of [[15.2, HR + 1.2], [18.5, HR + 1.0], [21.4, HR * 0.84], [23.2, HR * 0.5], [23.8, HR * 0.12]] as Array<[number, number]>) crown.push(at(a, h, r));
    }
    const dome = smoothPoly(hull(crown), 2, true);
    paintForm(ctx, dome, H.base, rnd, opts);
    ctx.save();
    tracePoly(ctx, dome);
    ctx.clip();
    for (let b = 0.05; b < Math.PI; b += 0.22) brush(ctx, [at(b - psi, 18.6, HR + 1), at(b - psi, 22.6, HR * 0.6)], 0.24, H.shade, 0.35, 0.9);
    ctx.restore();
    const rib: Pt[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      rib.push(at(a, 15, HR + 1.6), at(a, 18.4, HR + 1.5));
    }
    const band = smoothPoly(hull(rib), 2, true);
    paintForm(ctx, band, mix(H.base, H.light, 0.12), rnd, { ...opts, speck: 20, layers: 3 });
    ctx.save();
    tracePoly(ctx, band);
    ctx.clip();
    for (let b = 0.02; b < Math.PI; b += 0.17) brush(ctx, [at(b - psi, 15.2, HR + 1.6), at(b - psi, 18.2, HR + 1.6)], 0.3, H.shade, 0.45, 0.6);
    ctx.restore();
    return;
  }
  // the sou'wester: a rounded crown, and the brim that runs long at the back to shed the rain off the collar
  const brimO: Pt[] = [];
  const brimI: Pt[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU;
    const back = 0.5 - 0.5 * Math.cos(a);
    brimO.push(at(a, 14.6 - back * 3.4, HR + 3.4 + back * 3.4));
    brimI.push(at(a, 15.6, HR + 1.4));
  }
  const brim = smoothPoly(hull([...brimO, ...brimI]), 2, true);
  paintForm(ctx, brim, mix(H.base, H.shade, 0.12), rnd, { ...opts, speck: 20 });
  ctx.save();
  tracePoly(ctx, brim);
  ctx.clip();
  const edge: Pt[] = [];
  for (let b = 0; b <= Math.PI + 0.01; b += 0.12) {
    const a = b - psi;
    const back = 0.5 - 0.5 * Math.cos(a);
    edge.push(at(a, 14.8 - back * 3.4, HR + 2.9 + back * 3.4));
  }
  brush(ctx, edge, 0.3, H.shade, 0.5, 0.9);
  ctx.restore();
  const crown: Pt[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU;
    for (const [h, r] of [[15.2, HR + 1.6], [18.6, HR + 1.4], [21.6, HR * 0.9], [23.2, HR * 0.5], [23.6, HR * 0.1]] as Array<[number, number]>) crown.push(at(a, h, r));
  }
  const dome = smoothPoly(hull(crown), 2, true);
  paintForm(ctx, dome, H.base, rnd, opts);
  ctx.save();
  tracePoly(ctx, dome);
  ctx.clip();
  for (let b = 0.3; b < Math.PI; b += Math.PI / 3) brush(ctx, [at(b - psi, 15.4, HR + 1.6), at(b - psi, 19.4, HR + 1.3), at(b - psi, 23, HR * 0.4)], 0.24, H.shade, 0.4, 0.9);
  ctx.fillStyle = rgbaPig(OILSKIN_SHEEN, 0.3);
  const sh = at(Math.PI * 0.8 - psi, 20.5, HR * 0.6);
  ctx.beginPath();
  ctx.ellipse(sh[0] - 1, sh[1], 1.4, 0.9, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** the smock's hood, up: it covers the hair and the ears, drawn in round the face */
function paintHood(ctx: CanvasRenderingContext2D, L: Look, psi: number, rnd: Rand): void {
  const C = L.outer;
  const at = (a: number, h: number, r: number): Pt => [r * Math.cos(psi + a), -h + KA * r * Math.sin(psi + a)];
  const shell: Pt[] = [];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU;
    const back = 0.5 - 0.5 * Math.cos(a);
    for (const [h, r] of [[1.5 - back * 2, HR + 2.2], [6, HR + 2.4 + back * 0.6], [12.6, HR + 2.2 + back * 0.4], [18.5, HR + 1.6], [22.4, HR * 0.86], [24.4, HR * 0.4]] as Array<[number, number]>) shell.push(at(a, h, r));
  }
  const poly = smoothPoly(hull(shell), 2, true);
  const face = faceRegion(psi, 15.6);
  // painted on its own sheet so the face can be cut out of it
  const T = ctx.getTransform();
  const cv = makeCanvas(ctx.canvas.width, ctx.canvas.height);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(T);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  paintForm(g, poly, C.base, rnd, { flip: false, light: C.light, shade: C.shade, alpha: 0.98, layers: 4, amp: 0.025, lightA: 0.36, shadeA: 0.3, inkW: 0.5, speck: 30 });
  g.save();
  tracePoly(g, poly);
  g.clip();
  for (const b of [0.6, 1.6, 2.6]) {
    const pts: Pt[] = [];
    for (let h = 22; h > 2; h -= 3) pts.push(at(b - psi, h, HR + 2.2));
    brush(g, pts, 0.7, C.shade, 0.2, 0.9);
    brush(g, pts.map(([x, y]) => [x - 0.6, y] as Pt), 0.35, OILSKIN_SHEEN, 0.3, 0.9);
  }
  g.restore();
  if (face) {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    tracePoly(g, face);
    g.fill();
    g.restore();
    // the hood's edge round the face, and its drawstring
    g.save();
    tracePoly(g, face);
    g.lineWidth = 1.4;
    g.strokeStyle = rgbaPig(mix(C.base, C.shade, 0.3), 0.9);
    g.stroke();
    g.restore();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cv, 0, 0);
  ctx.restore();
}

/* ------------------------------------------------------------------ the collar */

function paintCollarView(L: Look, psi: number, q: number, k: number): Part {
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  return part(36, 24, 18, 13, q, (ctx) => {
    const rnd = new Rand(5830 + seedOf(L.id) * 5 + k);
    const ring = (rx: number, rz: number, y0: number, y1: number): number[] => {
      const xe = Math.hypot(rx * cp, rz * sp);
      const kk = KA * Math.hypot(rz * cp, rx * sp);
      const T: Pt[] = [];
      const B: Pt[] = [];
      for (let i = 0; i <= 14; i++) {
        const x = -xe + (2 * xe * i) / 14;
        const e = Math.sqrt(Math.max(0, 1 - (x / xe) * (x / xe)));
        T.push([x, y0 - kk * e]);
        B.push([x, y1 + kk * e]);
      }
      return smoothPoly([...T, ...B.reverse()], 2, true);
    };
    const K = L.knit;
    // the gansey's rolled neck, under everything
    const neck = ring(4.4, 4.0, -3.2, 0.6);
    paintForm(ctx, neck, K.base, rnd, { flip: false, light: K.light, shade: K.shade, alpha: 0.97, layers: 3, inkW: 0.4, speck: 14 });
    ctx.save();
    tracePoly(ctx, neck);
    ctx.clip();
    for (let x = -6; x <= 6; x += 0.9) brush(ctx, [[x, -4], [x, 1.5]], 0.22, K.shade, 0.4, 0.9);
    ctx.restore();
    if (L.garment === 'smock') {
      // the hood lying down on the back of the shoulders
      const C = L.outer;
      const back = Math.sin(psi + Math.PI);
      const hx = 7.5 * Math.cos(psi + Math.PI);
      const hy = 0.4 + KA * 7.5 * back;
      const w = 4 + 3.2 * Math.abs(Math.cos(psi));
      const shape = smoothPoly([[hx - w, hy - 2.4], [hx + w, hy - 2.4], [hx + w * 0.8, hy + 2.6], [hx, hy + 3.6], [hx - w * 0.8, hy + 2.6]], 3, true);
      const draw = (): void => {
        paintForm(ctx, shape, mix(C.base, C.shade, 0.1), rnd, { flip: false, light: C.light, shade: C.shade, alpha: 0.97, layers: 3, inkW: 0.4, speck: 8 });
        brush(ctx, [[hx - w * 0.7, hy - 1.6], [hx + w * 0.7, hy - 1.6]], 0.35, C.shade, 0.5, 0.8);
      };
      // (only the part that shows over the shoulders: from the front it is behind the neck)
      if (back > -0.6) draw();
    } else if (L.garment === 'coat') {
      const C = L.outer;
      const col = ring(5.6, 5.2, -4.6, 1.4);
      paintForm(ctx, col, C.base, rnd, { flip: false, light: C.light, shade: C.shade, alpha: 0.97, layers: 3, inkW: 0.45, speck: 10 });
      const front: Pt = [5.4 * cp, 1.2 + KA * 5.4 * sp];
      if (sp > -0.2) brush(ctx, [[front[0], front[1] - 4.4], [front[0], front[1] + 1.2]], 0.4, C.shade, 0.6, 0.6);
    }
  }, 0.4, 271 + seedOf(L.id) * 3 + k);
}

/* ------------------------------------------------------------------ the sea boot */

function paintBootView(L: Look, psi: number, q: number, k: number): Part {
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  const KB = 0.3;
  const P = (a: number, b: number, h: number): Pt => [a * cp - b * sp, -h + KB * (a * sp + b * cp)];
  const D = (a: number, b: number): number => a * sp + b * cp;
  const BO = L.boot;
  return part(36, 34, 13, 25, q, (ctx) => {
    const rnd = new Rand(5850 + k + seedOf(L.id) * 3);
    const sole: Array<[number, number]> = [[-5.8, 0], [-5.4, 3.2], [-2.6, 4.3], [2, 4.6], [6.6, 5], [10.6, 4.6], [12.8, 3], [13.4, 0]];
    const outline: Array<[number, number]> = [...sole, ...sole.slice(1, -1).reverse().map(([a, b]) => [a, -b] as [number, number])];
    const shaft: Pt[] = [];
    for (const h of [1.5, 5, 9]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        shaft.push(P(-0.4 + 5.1 * Math.cos(a), 4.8 * Math.sin(a), h));
      }
    }
    const lo: FormOpts = { light: BO.light, shade: BO.shade, alpha: 0.97, layers: 4, lightA: 0.34, shadeA: 0.3, inkW: 0.55, speck: 30 };
    paintForm(ctx, smoothPoly(hull(shaft), 2, true), BO.base, rnd, { flip: false, ...lo });
    const foot: Pt[] = [];
    for (const [a, b] of outline) foot.push(P(a, b, -4.6));
    for (const [a, b, h] of [[6.6, 0, -0.6], [6.6, 3.4, -1.8], [6.6, -3.4, -1.8], [10.6, 0, -2.2], [10.6, 3, -2.9], [10.6, -3, -2.9], [12.8, 0, -3.3], [12.8, 1.9, -3.8], [12.8, -1.9, -3.8]] as Array<[number, number, number]>) foot.push(P(a, b, h));
    for (const h of [-2.2, 0.6]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        foot.push(P(-0.4 + 5.1 * Math.cos(a), 4.8 * Math.sin(a), h));
      }
    }
    const poly = smoothPoly(hull(foot), 2, true);
    paintForm(ctx, poly, BO.base, rnd, { flip: false, ...lo });
    ctx.save();
    tracePoly(ctx, poly);
    ctx.clip();
    // the rubber's shine along the toe, a thick sole
    const edge: SP[] = outline.map(([a, b]) => ({ x: P(a, b, -3.8)[0], y: P(a, b, -3.8)[1], vis: D(a, b) + 0.02 }));
    const near = edge.slice().sort((p, q2) => p.x - q2.x).filter((p) => p.vis > 0);
    if (near.length > 1) brush(ctx, near.map((p) => [p.x, p.y] as Pt), 1.4, '#141414', 0.85, 0.8);
    brush(ctx, [P(3, -2, 0.4), P(9, -1.4, -1.6)], 0.6, BO.light, 0.4, 0.9);
    ctx.restore();
  }, 0.5, 293 + k + seedOf(L.id) * 3);
}

/* ------------------------------------------------------------------ the limbs */

function paintHand(ctx: CanvasRenderingContext2D, rnd: Rand, x0: number, S: Pig): void {
  const thumb = smoothPoly([[x0 + 2.2, -3.4], [x0 + 4, -6.4], [x0 + 7, -6.8], [x0 + 8.2, -5.2], [x0 + 7.2, -3]], 3, true);
  paintForm(ctx, thumb, S.base, rnd, { flip: false, light: S.light, shade: S.shade, alpha: 0.98, layers: 3, inkW: 0.4, speck: 8 });
  const hand = smoothPoly([[x0, -3.8], [x0 + 4, -4.6], [x0 + 8.2, -4.6], [x0 + 11.2, -3.1], [x0 + 12.2, 0], [x0 + 11.2, 3.1], [x0 + 7.4, 4.6], [x0 + 3, 4.4], [x0, 3.8]], 3, true);
  paintForm(ctx, hand, S.base, rnd, { flip: false, light: S.light, shade: S.shade, alpha: 0.98, layers: 4, lightA: 0.3, shadeA: 0.3, inkW: 0.45, speck: 16 });
  for (const y of [-2, 0, 2]) brush(ctx, [[x0 + 9, y - 0.4], [x0 + 11.4, y]], 0.3, S.shade, 0.45, 0.9);
}

function paintArm(L: Look, q: number): { upper: Part; fore: Part; elbow: Part } {
  const rnd = new Rand(5840 + seedOf(L.id) * 7);
  const C = L.outer;
  const oil = L.garment !== 'gansey';
  const so: FormOpts = { flip: false, light: C.light, shade: C.shade, alpha: 0.97, layers: 4, lightA: oil ? 0.34 : 0.28, shadeA: 0.28, inkW: 0.5, speck: oil ? 24 : 50 };
  const knit = (ctx: CanvasRenderingContext2D, len: number, w: number): void => {
    if (oil) {
      brush(ctx, [[2, -w * 0.28], [len * 0.5, -w * 0.32], [len - 2, -w * 0.26]], 0.5, OILSKIN_SHEEN, 0.35, 0.9);
      return;
    }
    for (let x = 1.2; x < len - 0.5; x += 1.2) brush(ctx, [[x, -w / 2 + 0.6], [x + 0.3, w / 2 - 0.6]], 0.2, C.shade, 0.25, 0.9);
  };
  const upper = part(36, 18, 6, 9, q, (ctx) => {
    const p = limbPoly(25, oil ? 10.2 : 9.4, oil ? 9.4 : 8.6, 0.2);
    paintForm(ctx, p, C.base, rnd, so);
    ctx.save();
    tracePoly(ctx, p);
    ctx.clip();
    knit(ctx, 25, 9.6);
    brush(ctx, [[2, 3], [10, 3.3], [20, 2.8]], 1.3, C.shade, 0.2, 0.9);
    ctx.restore();
  }, 0.5, 381 + seedOf(L.id));
  const fore = part(42, 18, 6, 9, q, (ctx) => {
    // the sleeve to the wrist, a cuff (the smock's elasticated, the gansey's ribbed), the bare hand
    const arm = limbPoly(19.5, oil ? 9.2 : 8, oil ? 7.8 : 6.6, 0.1);
    paintForm(ctx, arm, C.base, rnd, so);
    ctx.save();
    tracePoly(ctx, arm);
    ctx.clip();
    knit(ctx, 19.5, 8.4);
    brush(ctx, [[17.4, -4], [17.6, 0], [17.4, 4]], 0.9, C.shade, 0.45, 0.6);
    ctx.restore();
    paintHand(ctx, rnd, 19.2, L.skin);
  }, 0.5, 382 + seedOf(L.id));
  const elbow = part(14, 14, 7, 7, q, (ctx) => {
    const c: Pt[] = [];
    for (let i = 0; i < 12; i++) c.push([4.6 * Math.cos((i / 12) * TAU), 4.6 * Math.sin((i / 12) * TAU)]);
    paintForm(ctx, smoothPoly(c, 2, true), C.base, rnd, { ...so, layers: 3, speck: 10 });
  }, 0.5, 383 + seedOf(L.id));
  return { upper, fore, elbow };
}

function paintLeg(L: Look, q: number): { thigh: Part; shin: Part; knee: Part } {
  const rnd = new Rand(5860 + seedOf(L.id) * 7);
  const T = L.thighCol;
  const Sh = L.shinCol;
  const oT: FormOpts = { flip: false, light: T.light, shade: T.shade, alpha: 0.97, layers: 4, lightA: 0.3, shadeA: 0.28, inkW: 0.5, speck: 40 };
  const oS: FormOpts = { flip: false, light: Sh.light, shade: Sh.shade, alpha: 0.97, layers: 4, lightA: L.rubberShin ? 0.36 : 0.3, shadeA: 0.28, inkW: 0.5, speck: 30 };
  const thigh = part(38, 20, 8, 10, q, (ctx) => {
    const p = limbPoly(28.5, 11.8, 9.8, -0.3);
    paintForm(ctx, p, T.base, rnd, oT);
    ctx.save();
    tracePoly(ctx, p);
    ctx.clip();
    brush(ctx, [[3, 2.4], [11, 2.8], [20, 2.2], [27, 1.6]], 1.5, T.shade, 0.22, 0.9);
    brush(ctx, [[3, -3], [11, -3.4], [20, -2.9]], 0.8, T.light, 0.25, 0.9);
    ctx.restore();
  }, 0.6, 391 + seedOf(L.id));
  const shin = part(38, 18, 7, 9, q, (ctx) => {
    if (L.rubberShin && L.thighCol !== L.shinCol) {
      // a sea boot to the knee: the trouser above its folded-down top, then the rubber
      const tr = limbPoly(6, 9.8, 9.6, 0);
      paintForm(ctx, tr, L.trouser.base, rnd, { ...oT, layers: 2 });
      const p = limbPoly(23.5, 10.4, 9, 0.2);
      ctx.save();
      ctx.translate(5, 0);
      paintForm(ctx, p, Sh.base, rnd, oS);
      brush(ctx, [[0.6, -5], [0.8, 0], [0.6, 5]], 1.6, mix(Sh.base, Sh.light, 0.3), 0.85, 0.4);
      brush(ctx, [[3, -2.8], [12, -3.1], [21, -2.6]], 0.6, Sh.light, 0.35, 0.9);
      ctx.restore();
      return;
    }
    const p = limbPoly(28.5, 9.8, 9, 0.25);
    paintForm(ctx, p, Sh.base, rnd, oS);
    ctx.save();
    tracePoly(ctx, p);
    ctx.clip();
    brush(ctx, [[2, 2], [12, 2.3], [22, 1.8]], 1.2, Sh.shade, 0.22, 0.9);
    if (L.rubberShin) brush(ctx, [[3, -2.8], [12, -3.1], [21, -2.6]], 0.6, Sh.light, 0.35, 0.9);
    else brush(ctx, [[24.5, -4.6], [24.8, 0], [24.5, 4.6]], 0.7, Sh.shade, 0.45, 0.6);
    ctx.restore();
  }, 0.6, 392 + seedOf(L.id));
  const knee = part(16, 16, 8, 8, q, (ctx) => {
    const c: Pt[] = [];
    for (let i = 0; i < 14; i++) c.push([5.3 * Math.cos((i / 14) * TAU), 5.3 * Math.sin((i / 14) * TAU)]);
    paintForm(ctx, smoothPoly(c, 2, true), T.base, rnd, { ...oT, speck: 20 });
  }, 0.6, 395 + seedOf(L.id));
  return { thigh, shin, knee };
}

/* ------------------------------------------------------------------ the set */

const sets = new Map<string, Sprites>();
const pending = new Map<string, Promise<Sprites | null>>();
const hoodPending = new Map<string, Promise<void>>();

/**
 * The painted parts for one fisherman at one quality (px per rig unit), built once and shared. Painted between
 * frames, a few views at a time (`tick` yields to the browser, `check` false abandons stale work). The hood views are
 * not painted here: see fillHoods.
 */
export function buildFisherSet(id: FisherId, q: number, tick: () => Promise<void>, check: () => boolean): Promise<Sprites | null> {
  const key = `${id}@${q.toFixed(3)}`;
  const done = sets.get(key);
  if (done) return Promise.resolve(done);
  const p = pending.get(key);
  if (p) return p;
  const run = (async (): Promise<Sprites | null> => {
    // as kept from an earlier visit at this size (artCache.ts): the set as this leaves it (fillViews and fillHoods
    // paint the rest after the page shows, as they do on a first visit)
    const keepKey = artKey(`fisher-${id}`, q);
    const kept = await restoreValue<Sprites>(keepKey);
    if (kept) {
      sets.set(key, kept);
      return kept;
    }
    const L = lookFor(id);
    // every fourth view now (each in-between one stood in for by its nearest until fillViews paints it, after the page
    // shows: at these figures' size the stand-in is a slightly coarser turn for the first second or two)
    const views = async (f: (psi: number, k: number) => Part): Promise<Part[] | null> => {
      const out: Part[] = [];
      for (let k = 0; k < VIEWS; k += 4) {
        out[k] = f((k / VIEWS) * TAU, k);
        if (k % 8 === 4) {
          await tick();
          if (!check()) return null;
        }
      }
      for (let k = 0; k < VIEWS; k++) if (k % 4) out[k] = out[(k % 4 <= 2 ? k - (k % 4) : k - (k % 4) + 4) % VIEWS]!;
      return out;
    };
    const arm = paintArm(L, q);
    const leg = paintLeg(L, q);
    await tick();
    if (!check()) return null;
    const torso = await views((psi, k) => paintTorsoView(L, psi, q, k));
    if (!torso) return null;
    const head = await views((psi, k) => paintHeadView(L, psi, q, k, false));
    if (!head) return null;
    const collar = await views((psi, k) => paintCollarView(L, psi, q, k));
    if (!collar) return null;
    const boot = await views((psi, k) => paintBootView(L, psi, q, k));
    if (!boot) return null;
    let skirt: Part[] | null = null;
    if (L.garment === 'coat') {
      skirt = await views((psi, k) => paintSkirtView(L, psi, q, k));
      if (!skirt) return null;
    }
    const cool = '40,40,70';
    const s: Sprites = {
      torso,
      head,
      hood: null,
      collar,
      boot,
      skirt,
      upper: arm.upper,
      fore: arm.fore,
      upperFar: tinted(arm.upper, cool, 0.3),
      foreFar: tinted(arm.fore, cool, 0.3),
      thigh: leg.thigh,
      shin: leg.shin,
      thighFar: tinted(leg.thigh, cool, 0.3),
      shinFar: tinted(leg.shin, cool, 0.3),
      knee: leg.knee,
      elbow: arm.elbow,
    };
    sets.set(key, s);
    keepValue(keepKey, s);
    return s;
  })();
  pending.set(key, run);
  void run.finally(() => pending.delete(key));
  return run;
}

const fillPending = new Map<string, Promise<void>>();
const filled = new Set<string>();

/** paint the odd views a set was built without (after the page shows), each replacing its stand-in */
export function fillViews(id: FisherId, set: Sprites, q: number, tick: () => Promise<void>, check: () => boolean): Promise<void> {
  const key = `${id}@${q.toFixed(3)}`;
  if (filled.has(key)) return Promise.resolve();
  const p = fillPending.get(key);
  if (p) return p;
  const run = (async () => {
    const L = lookFor(id);
    // (nearest the views a figure turns through most: the three-quarter views first)
    for (const k of [2, 6, 10, 14, 1, 3, 5, 7, 9, 11, 13, 15]) {
      const psi = (k / VIEWS) * TAU;
      set.torso[k] = paintTorsoView(L, psi, q, k);
      set.head[k] = paintHeadView(L, psi, q, k, false);
      set.collar[k] = paintCollarView(L, psi, q, k);
      set.boot[k] = paintBootView(L, psi, q, k);
      if (set.skirt) set.skirt[k] = paintSkirtView(L, psi, q, k);
      if (k % 2) await tick();
      if (!check()) return;
    }
    filled.add(key);
  })();
  fillPending.set(key, run);
  void run.finally(() => fillPending.delete(key));
  return run;
}

/** paint the hood-up head views into a set (after the page shows; the hood stays down until they are there) */
export function fillHoods(id: FisherId, set: Sprites, q: number, tick: () => Promise<void>, check: () => boolean): Promise<void> {
  if (set.hood || (id !== 'hauler' && id !== 'stacker')) return Promise.resolve();
  const key = `${id}@${q.toFixed(3)}`;
  const p = hoodPending.get(key);
  if (p) return p;
  const run = (async () => {
    const L = lookFor(id);
    const out: Part[] = [];
    for (let k = 0; k < VIEWS; k++) {
      out.push(paintHeadView(L, (k / VIEWS) * TAU, q, k, true));
      if (k % 2 === 1) {
        await tick();
        if (!check()) return;
      }
    }
    set.hood = out;
  })();
  hoodPending.set(key, run);
  void run.finally(() => hoodPending.delete(key));
  return run;
}
