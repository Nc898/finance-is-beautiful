/**
 * The things the fishermen handle, painted once per size as sprites in the quay's own brushwork (quay.ts): the fish
 * boxes (slatted, stencilled, the catch silver under ice), the handcart that was standing by the lamp (its bed and
 * shafts as one painting that tips on the axle, the wheel apart so it can roll), the punt moored at the foot of the
 * steps (two halves, the inside and the near side, so a box can come up out of it between them), and the mender's net
 * (the heap of it on the flags, and rolled into a bundle to carry). Everything is painted in metres and laid down at the
 * quay's scale for its depth (fishermen.ts).
 */
import { Rand } from '../../scene/prng';
import { tracePoly } from '../../scene/watercolor';
import { makeCanvas } from './cpu';
import { brush as brushU, granulate, mix, paintForm as paintFormU, smoothPoly, type FormOpts, type Pt } from '../../river/scene/boatInk';

/**
 * The house brushwork sizes its edge pooling, contour dashes and speckle in its own units (made for shapes some tens of
 * units across), so the props are painted in units of 5 cm: these two take metres and paint in those units.
 */
const U = 20;
function paintForm(ctx: CanvasRenderingContext2D, poly: number[], base: string, rnd: Rand, o: FormOpts = {}): void {
  ctx.save();
  ctx.scale(1 / U, 1 / U);
  paintFormU(ctx, poly.map((v) => v * U), base, rnd, { ...o, inkW: (o.inkW ?? 0.025) * U });
  ctx.restore();
}
function brush(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, color: string, alpha: number, taper = 0.85): void {
  ctx.save();
  ctx.scale(1 / U, 1 / U);
  brushU(ctx, pts.map(([x, y]) => [x * U, y * U] as Pt), w * U, color, alpha, taper);
  ctx.restore();
}

export interface Spr {
  cv: HTMLCanvasElement;
  /** the anchor inside the sprite and its size, in metres */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

const TAU = Math.PI * 2;
/** how much a step toward the viewer shifts a point down a prop's painting (the quay's floor seen from above) */
const KB = 0.36;

const spr = (w: number, h: number, ox: number, oy: number, q: number, seed: number, paint: (ctx: CanvasRenderingContext2D, rnd: Rand) => void, grain = 0.5): Spr => {
  const cv = makeCanvas(Math.max(2, Math.ceil(w * q)), Math.max(2, Math.ceil(h * q)));
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(q, 0, 0, q, ox * q, oy * q);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx, new Rand(seed));
  if (grain > 0) granulate(cv, seed, q / 20, grain);
  return { cv, ox, oy, w, h };
};

/** draw a sprite with its anchor at (x, y) world, `m` world px per metre, turned `ang` */
export function put(ctx: CanvasRenderingContext2D, s: Spr, x: number, y: number, m: number, ang = 0, alpha = 1): void {
  ctx.save();
  ctx.translate(x, y);
  if (ang) ctx.rotate(ang);
  ctx.scale(m, m);
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.drawImage(s.cv, -s.ox, -s.oy, s.w, s.h);
  ctx.restore();
}

/* ------------------------------------------------------------------ the fish box */

/** a fish box, in metres: length, width, height */
export const BOX = { L: 0.78, W: 0.46, H: 0.3 } as const;
/** the views of a box round the vertical (a box looks the same turned half round) */
export const BOX_VIEWS = 8;
const WOODS = ['#C9A877', '#BE9A68', '#D2B686', '#B8956A'];

function paintBox(ctx: CanvasRenderingContext2D, rnd: Rand, psi: number, wood: string, fish: boolean): void {
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  const P = (a: number, b: number, h: number): Pt => [a * cp - b * sp, -h + KB * (a * sp + b * cp)];
  const { L, W, H } = BOX;
  const a2 = L / 2;
  const b2 = W / 2;
  const ink = { ink: '#2F2A22', inkA: 0.6, inkW: 0.018 };
  // the two side faces that face the viewer (their outward normal has a component toward +y)
  const faces: Array<{ n: number; poly: Pt[]; lit: number; long: boolean }> = [];
  const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number, long: boolean) => {
    const toward = nx * sp + ny * cp;
    if (toward <= 0.02) return;
    const lit = -(nx * cp - ny * sp) * 0.5 + 0.5;
    faces.push({ n: toward, poly: [P(ax, ay, 0), P(bx, by, 0), P(bx, by, H), P(ax, ay, H)], lit, long });
  };
  side(-a2, b2, a2, b2, 0, 1, true);
  side(a2, -b2, -a2, -b2, 0, -1, true);
  side(a2, b2, a2, -b2, 1, 0, false);
  side(-a2, -b2, -a2, b2, -1, 0, false);
  // a soft contact shadow, falling to the lower right
  ctx.fillStyle = 'rgba(32,38,42,0.28)';
  ctx.beginPath();
  ctx.ellipse(0.06, 0.02, Math.abs(a2 * cp) + Math.abs(b2 * sp) + 0.08, (Math.abs(a2 * sp) + Math.abs(b2 * cp)) * KB + 0.04, 0, 0, TAU);
  ctx.fill();
  for (const f of faces) {
    const c = mix(wood, f.lit > 0.5 ? '#FFF2D8' : '#5A4630', Math.abs(f.lit - 0.5) * 0.5);
    paintForm(ctx, f.poly.flat(), c, rnd, { alpha: 0.97, layers: 2, ...ink, speck: 3, light: mix(wood, '#FFF4DC', 0.4), shade: mix(wood, '#3A2A1C', 0.5) });
    // the slats: two gaps along the face
    const [p0, p1, p2, p3] = f.poly as [Pt, Pt, Pt, Pt];
    for (const t of [0.36, 0.68]) {
      brush(ctx, [[p0[0] + (p3[0] - p0[0]) * t, p0[1] + (p3[1] - p0[1]) * t], [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]], 0.02, '#3A2A1C', 0.5, 0.6);
    }
    // a stencilled mark on a long side
    if (f.long && rnd.chance(0.7)) {
      const m = (u: number, v: number): Pt => [p0[0] + (p1[0] - p0[0]) * u + (p3[0] - p0[0]) * v, p0[1] + (p1[1] - p0[1]) * u + (p3[1] - p0[1]) * v];
      ctx.fillStyle = rnd.pick(['rgba(180,88,63,0.75)', 'rgba(47,90,110,0.7)', 'rgba(47,50,54,0.7)']);
      tracePoly(ctx, [...m(0.34, 0.42), ...m(0.66, 0.42), ...m(0.66, 0.78), ...m(0.34, 0.78)]);
      ctx.fill();
    }
  }
  // the top: the rim, and inside it the catch under ice, or the dark empty box
  const top = [P(-a2, -b2, H), P(a2, -b2, H), P(a2, b2, H), P(-a2, b2, H)];
  paintForm(ctx, top.flat(), mix(wood, '#FFF4DC', 0.25), rnd, { alpha: 0.97, layers: 1, ...ink, speck: 0 });
  const ins = 0.045;
  const inner = [P(-a2 + ins, -b2 + ins, H), P(a2 - ins, -b2 + ins, H), P(a2 - ins, b2 - ins, H), P(-a2 + ins, b2 - ins, H)];
  ctx.fillStyle = fish ? 'rgba(170,186,190,0.95)' : 'rgba(70,52,34,0.85)';
  tracePoly(ctx, inner.flat());
  ctx.fill();
  if (fish) {
    ctx.save();
    tracePoly(ctx, inner.flat());
    ctx.clip();
    for (let i = 0; i < 9; i++) {
      const a = rnd.range(-a2 + 0.08, a2 - 0.08);
      const b = rnd.range(-b2 + 0.06, b2 - 0.06);
      const p = P(a, b, H);
      const q = P(a + 0.12, b + rnd.range(-0.03, 0.03), H);
      brush(ctx, [p, q], 0.05, rnd.pick(['#DCE4E2', '#9FB0B6', '#E8ECE4', '#7E9298']), 0.95, 0.5);
    }
    // ice flecks
    for (let i = 0; i < 10; i++) {
      const p = P(rnd.range(-a2, a2), rnd.range(-b2, b2), H);
      ctx.fillStyle = 'rgba(250,252,250,0.8)';
      ctx.fillRect(p[0], p[1], 0.025, 0.02);
    }
    ctx.restore();
  }
}

export interface BoxSet {
  /** [variant][view] */
  views: Spr[][];
}

const boxSets = new Map<string, BoxSet>();
/** box sprites at q px per metre: a few woods, each in BOX_VIEWS views */
export function boxSprites(q: number): BoxSet {
  const qq = Math.max(8, Math.round(q));
  const key = String(qq);
  let s = boxSets.get(key);
  if (s) return s;
  const views: Spr[][] = [];
  WOODS.forEach((wood, v) => {
    const row: Spr[] = [];
    for (let k = 0; k < BOX_VIEWS; k++) {
      const psi = (k / BOX_VIEWS) * TAU;
      row.push(spr(1.2, 0.9, 0.6, 0.62, qq, 7101 + v * 31 + k, (ctx, rnd) => paintBox(ctx, rnd, psi, wood, true)));
    }
    views.push(row);
  });
  s = { views };
  boxSets.set(key, s);
  return s;
}

/** the box's sprite for a turn (yaw of its long axis) */
export function boxView(set: BoxSet, variant: number, yaw: number): Spr {
  const row = set.views[variant % set.views.length]!;
  const t = ((((yaw / TAU) % 1) + 1) % 1) * BOX_VIEWS;
  return row[Math.round(t) % BOX_VIEWS]!;
}

/* ------------------------------------------------------------------ the handcart */

/** the handcart, in metres (its axle is the anchor): the bed's length and height, the wheel's radius, the shafts */
export const CART = { bedL: 1.7, bedX0: -0.95, bedBot: 0.0, bedTop: 0.42, axleH: 0.4, wheelR: 0.4, shaftEnd: 2.05, shaftEndH: -0.4 } as const;

export interface CartSprites {
  body: Spr;
  wheel: Spr;
}

const cartSets = new Map<string, CartSprites>();

export function cartSprites(q: number): CartSprites {
  const qq = Math.max(8, Math.round(q));
  const key = String(qq);
  let s = cartSets.get(key);
  if (s) return s;
  const C = CART;
  // the body, drawn with the axle at (0, 0) and the bed level (the shafts then run down to the ground at the front)
  const body = spr(3.6, 1.3, 1.25, 0.95, qq, 7301, (ctx, rnd) => {
    const x0 = C.bedX0;
    const x1 = C.bedX0 + C.bedL;
    // the shafts: the far one first, a little higher and darker; then the near one
    brush(ctx, [[x1 - 0.1, -0.12], [C.shaftEnd + 0.05, -C.shaftEndH - 0.08 + 0.06]], 0.07, '#5A4632', 0.95, 0.9);
    brush(ctx, [[x1 - 0.15, -0.02], [C.shaftEnd, -C.shaftEndH + 0.02]], 0.075, '#6A5440', 0.95, 0.9);
    brush(ctx, [[x1 + 0.1, -0.04], [C.shaftEnd - 0.1, -C.shaftEndH]], 0.025, '#C9B08A', 0.4, 0.9);
    // the bed: planked sides, lit on top, its far rim showing over the near side
    const side = [x0, -C.bedBot, x1, -C.bedBot, x1, -C.bedTop, x0, -C.bedTop];
    paintForm(ctx, [x0 + 0.06, -C.bedTop - 0.1, x1 - 0.06, -C.bedTop - 0.1, x1, -C.bedTop, x0, -C.bedTop], '#5E4A34', rnd, { alpha: 0.95, layers: 1, ink: '#2A2018', inkA: 0.5, inkW: 0.02, speck: 0 });
    paintForm(ctx, side, '#8A6A46', rnd, { alpha: 0.97, layers: 2, grain: 4, ink: '#2A2018', inkA: 0.6, inkW: 0.025, speck: 6, light: '#C8A47A', shade: '#4A3622' });
    for (const t of [0.34, 0.67]) brush(ctx, [[x0 + 0.02, -C.bedTop * t], [x1 - 0.02, -C.bedTop * t]], 0.018, '#3A2A1C', 0.55, 0.6);
    brush(ctx, [[x0, -C.bedTop + 0.02], [x1, -C.bedTop + 0.02]], 0.03, '#E0C8A0', 0.5, 0.6);
    // the iron stays at the corners, the axle tree
    for (const x of [x0 + 0.05, x1 - 0.05]) brush(ctx, [[x, -0.02], [x, -C.bedTop + 0.02]], 0.03, '#2A2420', 0.75, 0.6);
    brush(ctx, [[-0.32, 0.02], [0.32, 0.02]], 0.06, '#3A2E24', 0.9, 0.6);
    // a leg at the back to stand on
    brush(ctx, [[x0 + 0.12, 0], [x0 + 0.1, C.axleH - 0.02]], 0.05, '#4A3A2A', 0.9, 0.8);
  });
  const wheel = spr(0.95, 0.95, 0.475, 0.475, qq, 7303, (ctx, rnd) => {
    const R = C.wheelR;
    ctx.strokeStyle = 'rgba(36,32,28,0.95)';
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.arc(0, 0, R - 0.03, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,96,70,0.6)';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.arc(-0.01, -0.01, R - 0.06, Math.PI * 0.9, Math.PI * 1.6);
    ctx.stroke();
    for (let a = 0; a < 8; a++) {
      const an = (a / 8) * TAU + rnd.range(-0.02, 0.02);
      brush(ctx, [[Math.cos(an) * 0.05, Math.sin(an) * 0.05], [Math.cos(an) * (R - 0.05), Math.sin(an) * (R - 0.05)]], 0.025, '#3A3028', 0.9, 0.3);
    }
    ctx.fillStyle = 'rgba(40,34,28,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 0.06, 0, TAU);
    ctx.fill();
  }, 0.2);
  s = { body, wheel };
  cartSets.set(key, s);
  return s;
}

/* ------------------------------------------------------------------ the punt */

/** the punt moored at the foot of the steps, side on, in metres: anchored at its waterline's middle */
export const PUNT = { L: 3.6, free: 0.42, beam: 1.3 } as const;

export interface PuntSprites {
  back: Spr;
  front: Spr;
}

const puntSets = new Map<string, PuntSprites>();

export function puntSprites(q: number): PuntSprites {
  const qq = Math.max(8, Math.round(q));
  const key = String(qq);
  let s = puntSets.get(key);
  if (s) return s;
  const L = PUNT.L / 2;
  const F = PUNT.free;
  // the sheer: low amidships, rising to the bow (on the right, at the steps) and the transom
  const sheer = (x: number, far: number): number => -F - 0.12 * (x / L) ** 2 - 0.08 * Math.max(0, x / L) + far * -0.32;
  const back = spr(4.4, 1.6, 2.2, 1.0, qq, 7401, (ctx, rnd) => {
    // the inside: the far topside's inner face and the bottom boards, a tarpaulin over boxes aft, the thwart
    const inner: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const x = -L + (2 * L * i) / 12;
      inner.push(x * 0.98, sheer(x, 1));
    }
    for (let i = 12; i >= 0; i--) {
      const x = -L + (2 * L * i) / 12;
      inner.push(x * 0.9, sheer(x, 0) + 0.08);
    }
    paintForm(ctx, inner, '#6E5E48', rnd, { alpha: 0.97, layers: 2, ink: '#2A2018', inkA: 0.5, inkW: 0.02, speck: 4, light: '#A08A6A', shade: '#3A2E20' });
    ctx.save();
    tracePoly(ctx, inner);
    ctx.clip();
    for (let i = 1; i < 4; i++) {
      const pts: Pt[] = [];
      for (let k = 0; k <= 8; k++) {
        const x = -L + (2 * L * k) / 8;
        pts.push([x, sheer(x, i / 4) + 0.04]);
      }
      brush(ctx, pts, 0.015, '#2E2418', 0.45, 0.9);
    }
    // the dark well amidships where the boxes are stowed
    ctx.fillStyle = 'rgba(30,24,18,0.55)';
    ctx.beginPath();
    ctx.ellipse(1.38, sheer(1.38, 0.5) + 0.05, 0.3, 0.1, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // a tarpaulin over the boxes aft, lashed
    const tarp = smoothPoly([[-1.45, sheer(-1.45, 0.5) + 0.02], [-1.2, sheer(-1.2, 0.6) - 0.24], [-0.55, sheer(-0.55, 0.6) - 0.3], [-0.2, sheer(-0.2, 0.5) - 0.12], [-0.15, sheer(-0.15, 0.2) + 0.04], [-1.4, sheer(-1.4, 0.1) + 0.06]], 3, true);
    paintForm(ctx, tarp, '#4E6062', rnd, { alpha: 0.96, layers: 2, ink: '#1E2426', inkA: 0.55, inkW: 0.02, speck: 4, light: '#8A9A98', shade: '#26302E' });
    brush(ctx, [[-1.05, sheer(-1.05, 0.6) - 0.2], [-1.0, sheer(-1, 0) + 0.04]], 0.015, '#C8B890', 0.8, 0.5);
    brush(ctx, [[-0.5, sheer(-0.5, 0.6) - 0.25], [-0.48, sheer(-0.48, 0) + 0.04]], 0.015, '#C8B890', 0.8, 0.5);
    // the far gunwale
    const fg: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      const x = -L + (2 * L * i) / 12;
      fg.push([x * 0.98, sheer(x, 1)]);
    }
    brush(ctx, fg, 0.05, '#4A3626', 0.95, 0.2);
  });
  const front = spr(4.4, 1.6, 2.2, 1.0, qq, 7403, (ctx, rnd) => {
    // the near topside, tarred below a painted strake, the gunwale on top; the stem at the bow, the transom aft
    const hull: number[] = [];
    for (let i = 0; i <= 14; i++) {
      const x = -L + (2 * L * i) / 14;
      hull.push(x, sheer(x, 0));
    }
    hull.push(L + 0.08, -0.05, L - 0.15, 0.1);
    for (let i = 14; i >= 0; i--) {
      const x = -L + (2 * L * i) / 14;
      hull.push(x * 0.97, 0.1 + 0.03 * Math.sin((i / 14) * Math.PI));
    }
    hull.push(-L - 0.04, -0.1);
    paintForm(ctx, hull, '#3C3832', rnd, { alpha: 0.97, layers: 3, grain: 5, ink: '#161412', inkA: 0.6, inkW: 0.025, speck: 10, light: '#7A7266', shade: '#1A1814' });
    const strake: Pt[] = [];
    for (let i = 0; i <= 14; i++) {
      const x = -L + (2 * L * i) / 14;
      strake.push([x, sheer(x, 0) + 0.07]);
    }
    brush(ctx, strake, 0.09, '#2F6A76', 0.9, 0.15);
    brush(ctx, strake.map(([x, y]) => [x, y - 0.06] as Pt), 0.045, '#D8CDB4', 0.85, 0.15);
    // the waterline's dark wet band
    const wl: Pt[] = [];
    for (let i = 0; i <= 14; i++) wl.push([-L + (2 * L * i) / 14, 0.04]);
    brush(ctx, wl, 0.08, '#141618', 0.5, 0.2);
    // a fender of old rope at the bow, and the painter running up to the steps
    ctx.fillStyle = 'rgba(150,128,92,0.95)';
    ctx.beginPath();
    ctx.ellipse(L - 0.35, sheer(L - 0.35, 0) + 0.16, 0.09, 0.13, 0, 0, TAU);
    ctx.fill();
    brush(ctx, [[L, sheer(L, 0) - 0.02], [L + 0.18, sheer(L, 0) - 0.08]], 0.025, '#8A7A58', 0.9, 0.3);
  });
  s = { back, front };
  puntSets.set(key, s);
  return s;
}

/* ------------------------------------------------------------------ the mender's net */

export interface NetSprites {
  /** the net heaped on the flags beside him (anchored at its foot's middle) */
  heap: Spr;
  /** rolled and doubled into a bundle to carry under the arm (anchored at its middle) */
  bundle: Spr;
}

const netSets = new Map<string, NetSprites>();

const NET_TAN = '#7A5636';
const NET_TWINE = '#3A2414';

function meshOver(ctx: CanvasRenderingContext2D, poly: number[], step: number, alpha: number): void {
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  ctx.strokeStyle = `rgba(58,36,20,${alpha})`;
  ctx.lineWidth = step * 0.12;
  ctx.beginPath();
  for (let x = -2; x < 2; x += step) {
    ctx.moveTo(x, -1.2);
    ctx.lineTo(x + 1.2, 1.2);
    ctx.moveTo(x + 1.2, -1.2);
    ctx.lineTo(x, 1.2);
  }
  ctx.stroke();
  ctx.restore();
}

export function netSprites(q: number): NetSprites {
  const qq = Math.max(8, Math.round(q));
  const key = String(qq);
  let s = netSets.get(key);
  if (s) return s;
  const heap = spr(1.4, 0.7, 0.7, 0.5, qq, 7501, (ctx, rnd) => {
    ctx.fillStyle = 'rgba(32,38,42,0.25)';
    ctx.beginPath();
    ctx.ellipse(0.06, 0.02, 0.62, 0.12, 0, 0, TAU);
    ctx.fill();
    const pile = smoothPoly([[-0.6, 0.04], [-0.48, -0.12], [-0.25, -0.24], [0.02, -0.3], [0.3, -0.22], [0.52, -0.1], [0.6, 0.04], [0.2, 0.08], [-0.2, 0.08]], 3, true);
    paintForm(ctx, pile, NET_TAN, rnd, { alpha: 0.5, layers: 3, ink: NET_TWINE, inkA: 0.5, inkW: 0.012, speck: 0, light: '#C49A6A', shade: '#3E2A18' });
    meshOver(ctx, pile, 0.045, 0.45);
    for (let i = 0; i < 4; i++) {
      const y = -0.05 - i * 0.055;
      brush(ctx, [[-0.5 + i * 0.08, y], [0, y - 0.05], [0.48 - i * 0.08, y]], 0.03, '#4A2E18', 0.35, 0.6);
    }
    // the corks of the head rope showing in the heap
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(217,182,92,0.95)';
      ctx.beginPath();
      ctx.ellipse(rnd.range(-0.4, 0.4), rnd.range(-0.2, 0), 0.035, 0.025, 0, 0, TAU);
      ctx.fill();
    }
  });
  const bundle = spr(0.9, 0.5, 0.45, 0.25, qq, 7503, (ctx, rnd) => {
    const roll = smoothPoly([[-0.4, -0.02], [-0.32, -0.15], [-0.05, -0.19], [0.25, -0.16], [0.4, -0.04], [0.36, 0.11], [0.05, 0.16], [-0.3, 0.12]], 3, true);
    paintForm(ctx, roll, NET_TAN, rnd, { alpha: 0.78, layers: 3, ink: NET_TWINE, inkA: 0.55, inkW: 0.012, speck: 0, light: '#C49A6A', shade: '#3E2A18' });
    meshOver(ctx, roll, 0.04, 0.5);
    for (const x of [-0.18, 0.12]) brush(ctx, [[x, -0.17], [x + 0.03, 0.14]], 0.025, '#4A2E18', 0.6, 0.5);
    brush(ctx, [[0.36, 0.06], [0.42, 0.22], [0.36, 0.3]], 0.02, '#5A3A22', 0.6, 0.5);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(217,182,92,0.95)';
      ctx.beginPath();
      ctx.ellipse(rnd.range(-0.3, 0.3), rnd.range(-0.12, 0.1), 0.03, 0.022, 0, 0, TAU);
      ctx.fill();
    }
  });
  s = { heap, bundle };
  netSets.set(key, s);
  return s;
}

/** a length of net hanging between two points (the heap and the hands), as the spread net's twine is drawn */
export function drawDrape(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, c: Pt, d: Pt, sag: number, m: number): void {
  // a quad of mesh from the edge a-b (on the heap) to the edge d-c (in the hands), sagging
  const N = 6;
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const s = sag * 4 * t * (1 - t);
    L.push([a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t + s]);
    R.push([b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t + s * 0.9]);
  }
  const poly: number[] = [];
  for (const p of L) poly.push(p[0], p[1]);
  for (let i = R.length - 1; i >= 0; i--) poly.push(R[i]![0], R[i]![1]);
  ctx.fillStyle = 'rgba(122,86,54,0.2)';
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.strokeStyle = 'rgba(58,36,20,0.42)';
  ctx.lineWidth = Math.max(0.1, 0.01 * m);
  ctx.beginPath();
  const M = 7;
  for (let j = 0; j <= M; j++) {
    const u = j / M;
    for (let i = 0; i < N; i++) {
      const p = L[i]!;
      const q = R[i]!;
      const p2 = L[i + 1]!;
      const q2 = R[i + 1]!;
      const x0 = p[0] + (q[0] - p[0]) * u;
      const y0 = p[1] + (q[1] - p[1]) * u;
      const u1 = Math.min(1, u + 1 / M);
      const u2 = Math.max(0, u - 1 / M);
      ctx.moveTo(x0, y0);
      ctx.lineTo(p2[0] + (q2[0] - p2[0]) * u1, p2[1] + (q2[1] - p2[1]) * u1);
      ctx.moveTo(x0, y0);
      ctx.lineTo(p2[0] + (q2[0] - p2[0]) * u2, p2[1] + (q2[1] - p2[1]) * u2);
    }
  }
  ctx.stroke();
}
