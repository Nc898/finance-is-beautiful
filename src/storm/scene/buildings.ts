/**
 * The town: a harbor town that steps down to the water in the combe behind the headland, laid out as real ones are
 * seen from the air (Mousehole, Staithes). A row of buildings stands on the harbor-front road along the back of the
 * quay (net lofts with their outside stairs, the pub on the corner, a chandler's shop, cottages). Behind it the old
 * town is one dense mass: rows packed close up the slope, so each row's roofs stand over the walls of the row behind
 * and the roofs read as one patchwork, the houses joined wall to wall, set a little out of line, many turning a gable
 * to the sea. Its lanes run hidden between them (only the one up from the harbor front shows, as a gap between the
 * lofts). Higher up the houses come in clumps with gardens and trees between, then give way to the fields, with the
 * church standing up among them and the farms along the track above.
 *
 * Every building is its own: width, storeys, roof (a gable to the side, a gable to the front, a hip), its pitch and
 * material (slate, red-oxide pantile, tarred felt), the wall (whitewash, colour-washed render, granite, slate-hung,
 * tarred boards), chimneys, doors, windows, outside stairs and lean-tos. Seen from the bay, a little above the roofs
 * of the lower town and to their left, each shows its front and its left end receding toward the vanishing point on
 * the horizon; the light is from the upper left, so the left ends are lit and the fronts take a quieter light.
 * Painted as watercolor over ink: a broad wash per plane so each reads as one mass, then stone, slate and joinery
 * stated where the eye goes (edges, openings, the shaded right) and lost in the light.
 *
 * Out: the chimneys (for the smoke) and the window panes (for the lamps lit as the storm darkens).
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { HARBOR_FRONT_Y, HORIZON } from './geom';
import { backrun, dab, pen, quad, type Pt } from './art';
import { brush, mix, paintForm } from './boatInk';
import { paintStone } from './paintkit';
import { depthAt, paintTree, shoulderX, spurBackX, type ViewRect } from './terrain';
import { bike, decorate, paintChurch, paintChurchyard, paintMarket, pillarBox, vegCrates, type Trade } from './trades';
import { townScale } from './roads';

export interface Chimney {
  x: number;
  y: number;
  s: number;
}

/** a window pane in world units; `thr` = how dark it must get before the lamp behind it is lit (>1: never) */
export interface Pane {
  x: number;
  y: number;
  w: number;
  h: number;
  thr: number;
  /** arched top (the chapel) */
  arch?: boolean;
}

/** a harbor-front building, for its reflection in the wet quay (world x of its centre, width, wall and door colours) */
export interface FrontFacade {
  x: number;
  w: number;
  wall: string;
  door: string;
  /** a net loft's cellar doorway on the road (world: its left and right edges, its foot, its height) */
  cellar?: { x0: number; x1: number; y: number; h: number };
  /** its trade, for what is set out on the pavement in front (the quay paints it) */
  trade?: string;
}

export interface TownOut {
  chimneys: Chimney[];
  panes: Pane[];
  front: FrontFacade[];
}

/** what one building leaves behind: its chimney tops, its panes and its silhouette (world polygons) */
export interface BOut {
  chimneys: Chimney[];
  panes: Pane[];
  sil: number[][];
}

/** the convex hull of a point set (monotone chain) */
function hull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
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
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** is a point inside a polygon (flat [x,y,...])? */
function inside(poly: number[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i]!;
    const yi = poly[i + 1]!;
    const xj = poly[j]!;
    const yj = poly[j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

type Kind = 'cottage' | 'house' | 'loft' | 'shop' | 'pub' | 'chapel' | 'market' | 'church';
type Roof = 'side' | 'front' | 'hip';
type WallKind = 'render' | 'stone' | 'slate' | 'boards';

export interface Bldg {
  kind: Kind;
  x: number;
  y: number;
  s: number;
  W: number;
  storeys: number;
  roof: Roof;
  rise: number;
  D: number;
  wall: string;
  wallKind: WallKind;
  upperKind: WallKind;
  roofCol: string;
  roofMat: 'slate' | 'pantile' | 'felt';
  door: string;
  trim: string;
  chim: number[];
  lean: number;
  dormer: boolean;
  seed: number;
  haze: number;
  /** what the building is for, when it is not just a house */
  trade?: Trade;
  /** its own vanishing point for the receding end (the towns along the coast), else the home town's */
  vp?: Pt;
}

export const SH = 11.5;
/** the vanishing point of the receding ends (on the horizon, out to sea at the left) */
const VP: Pt = [260, HORIZON];

const RENDERS = ['#F2EEE4', '#F4F0E8', '#EDE0BC', '#EBC6B0', '#E4C27E', '#C4D4D8', '#CCDABE', '#F0E6C8', '#E8CFAE', '#DDC394', '#BFCCD8', '#F2EAD6', '#E6B8A0'];
const STONES = ['#B3AA98', '#A8A08E', '#BDB4A0', '#A6A296'];
const SLATES = ['#5B6672', '#646C78', '#545E6A', '#6A6276', '#727A80', '#5E6A66', '#4E5866', '#7A7470'];
const PANTILES = ['#A8573E', '#9C5A44', '#B0664A'];
const DOORS = ['#B4583F', '#2F5A6E', '#C9923A', '#4C6B52', '#7A3F38', '#3F4F66', '#2F3236', '#5E7A86'];
export const INK = '#33261C';

export { townScale };

/* ------------------------------------------------------------------ the parts */

/** a sash window: the reveal's shadow, the frame, dark glass with the sky in it, the bars, the sill */
export function sash(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, trim: string, rnd: Rand, panes: Pane[] | null, b: Bldg, arch = false): void {
  ctx.fillStyle = rgba('#3A3440', 0.35);
  ctx.fillRect(x + 0.35, y + 0.35, w + 0.4, h + 0.3);
  ctx.fillStyle = rgba(trim, 0.95);
  if (arch) {
    ctx.beginPath();
    ctx.moveTo(x - 0.45, y + h + 0.4);
    ctx.lineTo(x - 0.45, y + w / 2);
    ctx.arc(x + w / 2, y + w / 2, w / 2 + 0.45, Math.PI, 0);
    ctx.lineTo(x + w + 0.45, y + h + 0.4);
    ctx.closePath();
    ctx.fill();
  } else ctx.fillRect(x - 0.45, y - 0.45, w + 0.9, h + 0.9);
  const m = Math.max(0.35, w * 0.1);
  const gx = x + m;
  const gy = y + m;
  const gw = w - 2 * m;
  const gh = h - 2 * m;
  const g = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
  g.addColorStop(0, '#6F8796');
  g.addColorStop(0.45, '#3A4A56');
  g.addColorStop(1, '#25303A');
  ctx.fillStyle = g;
  if (arch) {
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh);
    ctx.lineTo(gx, gy + gw / 2);
    ctx.arc(gx + gw / 2, gy + gw / 2, gw / 2, Math.PI, 0);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.closePath();
    ctx.fill();
  } else ctx.fillRect(gx, gy, gw, gh);
  // a lace curtain in some, and the sky's glint
  if (rnd.chance(0.35)) {
    ctx.fillStyle = rgba('#E9E3D2', 0.35);
    ctx.fillRect(gx, gy, gw * 0.28, gh);
    ctx.fillRect(gx + gw * 0.72, gy, gw * 0.28, gh);
  }
  brush(ctx, [[gx + gw * 0.15, gy + gh * 0.75], [gx + gw * 0.75, gy + gh * 0.12]], Math.max(0.25, gw * 0.14), '#C8D6DA', 0.32, 0.9);
  ctx.strokeStyle = rgba(trim, 0.92);
  ctx.lineWidth = Math.max(0.22, w * 0.06);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, gy);
  ctx.lineTo(x + w / 2, gy + gh);
  ctx.moveTo(gx, y + h * 0.52);
  ctx.lineTo(gx + gw, y + h * 0.52);
  ctx.stroke();
  // the sill and its shadow
  ctx.fillStyle = rgba(mix(b.wall, '#E8E2D2', 0.6), 0.95);
  ctx.fillRect(x - 0.8, y + h + 0.3, w + 1.6, 0.9);
  ctx.fillStyle = rgba('#3A3440', 0.25);
  ctx.fillRect(x - 0.6, y + h + 1.2, w + 1.2, 0.6);
  ctx.strokeStyle = rgba(INK, 0.5 * (1 - b.haze));
  ctx.lineWidth = 0.22;
  ctx.strokeRect(x - 0.45, y - 0.45, w + 0.9, h + 0.9);
  if (panes) {
    const t = ctx.getTransform();
    void t;
    panes.push({ x: b.x + gx * b.s, y: b.y + gy * b.s, w: gw * b.s, h: gh * b.s, thr: rnd.chance(0.22) ? 2 : rnd.range(0, 0.95), arch });
  }
}

/** a door: planked or panelled, in its reveal, with a step; a fanlight over a house's */
function door(ctx: CanvasRenderingContext2D, x: number, w: number, h: number, col: string, rnd: Rand, b: Bldg, fan: boolean): void {
  const y = -h;
  ctx.fillStyle = rgba('#2A2228', 0.45);
  ctx.fillRect(x + 0.3, y + 0.3, w + 0.3, h);
  paintForm(ctx, quad([x, y], [x + w, y], [x + w, 0], [x, 0]), col, rnd, { alpha: 0.95, layers: 2, lite: true, speck: 4, ink: INK, inkA: 0.55 * (1 - b.haze), inkW: 0.3, grain: 2 });
  ctx.strokeStyle = rgba(mix(col, '#1A1414', 0.5), 0.55);
  ctx.lineWidth = 0.22;
  if (rnd.chance(0.5)) {
    ctx.strokeRect(x + w * 0.18, y + h * 0.1, w * 0.64, h * 0.32);
    ctx.strokeRect(x + w * 0.18, y + h * 0.52, w * 0.64, h * 0.38);
  } else {
    for (let k = 1; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(x + (w * k) / 3, y + 0.3);
      ctx.lineTo(x + (w * k) / 3, -0.3);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#D8C27A';
  ctx.beginPath();
  ctx.arc(x + w * 0.8, y + h * 0.55, 0.32, 0, Math.PI * 2);
  ctx.fill();
  if (fan) {
    ctx.fillStyle = rgba('#F0EADA', 0.95);
    ctx.beginPath();
    ctx.arc(x + w / 2, y - 0.2, w / 2 + 0.3, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = rgba('#34424C', 0.9);
    ctx.beginPath();
    ctx.arc(x + w / 2, y - 0.2, w / 2 - 0.4, Math.PI, 0);
    ctx.fill();
  }
  ctx.fillStyle = rgba('#B8B2A2', 0.95);
  ctx.fillRect(x - 0.8, -0.2, w + 1.6, 1.1);
}

/** a chimney stack on the roof: a lit left face, the front, a cap and pots; returns its top */
function stack(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, b: Bldg, v: Pt, rnd: Rand): Pt {
  // stacks differ: granite, rendered to match the house, whitewashed, or rebuilt in red brick; broad or slim
  const w = rnd.range(3, 4.6);
  const kind = rnd.next();
  const col =
    b.wallKind === 'stone' || kind < 0.3 ? mix(rnd.pick(STONES), '#8A8478', 0.2) : kind < 0.5 ? '#A8603E' : kind < 0.68 ? '#EAE4D6' : mix(b.wall, '#B8B0A0', 0.3);
  const sx = v[0] * 0.14;
  const sy = v[1] * 0.14;
  paintForm(ctx, quad([x - w / 2 + sx, y - h + sy], [x - w / 2, y - h], [x - w / 2, y + 2], [x - w / 2 + sx, y + 2 + sy]), mix(col, '#FFF4DC', 0.3), rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.45 * (1 - b.haze), inkW: 0.25 });
  paintForm(ctx, quad([x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2, y + 2], [x - w / 2, y + 2]), mix(col, '#4A4658', 0.12), rnd, { alpha: 0.96, layers: 2, lite: true, speck: 3, ink: INK, inkA: 0.55 * (1 - b.haze), inkW: 0.28 });
  ctx.fillStyle = rgba('#2E2C30', 0.3);
  ctx.fillRect(x - w / 2, y - h + 1, w, 0.6);
  ctx.fillStyle = rgba(mix(col, '#E8E2D0', 0.4), 0.95);
  ctx.fillRect(x - w / 2 - 0.5 + sx, y - h - 0.9 + sy, w + 1 - sx, 1);
  const pots = rnd.chance(0.2) ? 0 : rnd.int(1, 3);
  for (let k = 0; k < pots; k++) {
    const px = x - w / 2 + (w * (k + 0.5)) / pots;
    ctx.fillStyle = rgba(rnd.chance(0.7) ? '#A8573E' : '#7A7672', 0.95);
    ctx.fillRect(px - 0.45, y - h - 2.4, 0.9, 1.6);
  }
  return [x, y - h - 2.6];
}

/** slate or tile courses across a roof plane (from eaves edge a0-a1 toward the ridge b0-b1), stated low and right */
function courses(ctx: CanvasRenderingContext2D, a0: Pt, a1: Pt, b0: Pt, b1: Pt, n: number, rnd: Rand, color: string, alpha: number): void {
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p: Pt = [a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t];
    const q: Pt = [a1[0] + (b1[0] - a1[0]) * t, a1[1] + (b1[1] - a1[1]) * t];
    // lost toward the ridge and the lit left: start part-way along
    const s0 = clamp(rnd.range(0, 0.5) * t * 1.4, 0, 0.7);
    const st: Pt = [p[0] + (q[0] - p[0]) * s0, p[1] + (q[1] - p[1]) * s0];
    pen(ctx, [st, q], rnd, { color, alpha: alpha * (1 - t * 0.5), w: 0.22, dash: [3, 7], gap: [0.4, 2.2], wob: 0.12 });
  }
}

/** granite blocks stated over a wall: rough courses, more of them low and to the right */
export function stonework(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, rnd: Rand, haze: number): void {
  let y = y1;
  while (y > y0 + 0.5) {
    const bh = rnd.range(1.6, 2.6);
    let x = x0 + rnd.range(-2, 0);
    while (x < x1) {
      const bw = rnd.range(2.6, 5.5);
      const u = (x - x0) / (x1 - x0 || 1);
      const v = (y - y0) / (y1 - y0 || 1);
      const stated = 0.25 + 0.5 * u + 0.4 * v + rnd.range(-0.3, 0.3);
      if (stated > 0.55) {
        const xa = Math.max(x0, x);
        const xb = Math.min(x1, x + bw);
        ctx.fillStyle = rgba(rnd.pick(['#8E8A80', '#B8B2A2', '#9A968A', '#7E7C76']), 0.22);
        ctx.fillRect(xa + 0.2, y - bh + 0.2, xb - xa - 0.4, bh - 0.4);
        ctx.strokeStyle = rgba('#3A3430', 0.3 * (1 - haze));
        ctx.lineWidth = 0.18;
        ctx.beginPath();
        ctx.moveTo(xa + 0.3, y - 0.2);
        ctx.lineTo(xb - 0.2, y - 0.25);
        ctx.lineTo(xb - 0.2, y - bh + 0.4);
        ctx.stroke();
      }
      x += bw;
    }
    y -= bh;
  }
}

/* ------------------------------------------------------------------ one building */

function paintBldg(ctx: CanvasRenderingContext2D, b: Bldg): BOut {
  const out: BOut = { chimneys: [], panes: [], sil: [] };
  const hp: Pt[] = [];
  const rnd = new Rand(b.seed);
  const { W, storeys } = b;
  const H = storeys * SH + (storeys === 1 ? 1.5 : 0) + (b.kind === 'chapel' ? 8 : 0);
  const xl = -W / 2;
  const xr = W / 2;
  // the receding direction toward the vanishing point, in local units per unit of depth (foreshortened)
  const wx = b.x;
  const wy = b.y - H * b.s * 0.5;
  const vp = b.vp ?? VP;
  const dl = Math.hypot(vp[0] - wx, vp[1] - wy);
  const ux = (vp[0] - wx) / dl;
  const uy = (vp[1] - wy) / dl;
  const V: Pt = [ux * b.D * 0.62, uy * b.D * 0.62 - b.D * 0.06];
  const hz = (c: string) => mix(c, '#C7CCC6', b.haze);
  const wall = hz(b.wall);
  const sideWall = mix(wall, '#FFF6E0', 0.32);
  const frontWall = mix(wall, '#5A5468', 0.07);
  const roofC = hz(b.roofCol);
  const inkA = 0.6 * (1 - b.haze * 0.8);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(b.s, b.s);
  // contact shadow on the ground, falling to the right
  dab(ctx, 4, 0.6, W * 0.62, 2.2, '#252C28', 0.4, rnd, 2);
  if (b.kind === 'market' || b.kind === 'church') {
    if (b.kind === 'market') paintMarket(ctx, b, rnd, out, hp);
    else paintChurch(ctx, b, rnd, out, hp, V);
    ctx.restore();
    const hm = hull(hp);
    const sm: number[] = [];
    for (const [x, y] of hm) sm.push(b.x + x * b.s, b.y + y * b.s);
    out.sil.push(sm);
    return out;
  }
  const e = 1.4;
  const ridgeMid: Pt = [V[0] / 2, V[1] / 2 - b.rise];
  hp.push([xl, 0], [xr, 0], [xr, -H], [xl, -H], [xl + V[0], V[1]], [xl + V[0], -H + V[1]]);
  // the far roof plane of a front gable (only its top shows past the gable)
  if (b.roof === 'front') {
    const apex: Pt = [0, -H - b.rise];
    hp.push(apex, [apex[0] + V[0], apex[1] + V[1]], [xr + e + V[0], -H + V[1]]);
    paintForm(ctx, [apex[0], apex[1], apex[0] + V[0], apex[1] + V[1], xr + e + V[0], -H + V[1] + 0.6, xr + e, -H + 0.6], mix(roofC, '#2A3040', 0.25), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 4, ink: INK, inkA, inkW: 0.35 });
  }
  // 1. the left end: the side wall (with the gable of a side-gabled roof), lit
  const side: number[] =
    b.roof === 'side'
      ? [xl, 0, xl, -H, xl + ridgeMid[0], -H + ridgeMid[1], xl + V[0], -H + V[1], xl + V[0], V[1]]
      : [xl, 0, xl, -H, xl + V[0], -H + V[1], xl + V[0], V[1]];
  paintForm(ctx, side, sideWall, rnd, { alpha: 0.97, layers: 2, lite: b.s < 1.3, speck: 8, ink: INK, inkA, inkW: 0.42, lightA: 0.3 });
  if (b.wallKind === 'stone') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(side[0]!, side[1]!);
    for (let i = 2; i < side.length; i += 2) ctx.lineTo(side[i]!, side[i + 1]!);
    ctx.closePath();
    ctx.clip();
    stonework(ctx, xl + V[0], -H - b.rise + V[1], xl, 0, rnd, b.haze);
    ctx.restore();
  }
  // a small window in the lit end, foreshortened, on taller houses
  if (storeys >= 2 && b.kind !== 'chapel' && rnd.chance(0.5)) {
    const t = 0.45;
    const wx0 = xl + V[0] * t;
    const wy0 = -SH * 1.75 + V[1] * t;
    ctx.fillStyle = rgba(b.trim, 0.9);
    ctx.beginPath();
    ctx.moveTo(wx0, wy0);
    ctx.lineTo(wx0 + V[0] * 0.18, wy0 + V[1] * 0.18);
    ctx.lineTo(wx0 + V[0] * 0.18, wy0 + V[1] * 0.18 + 4.4);
    ctx.lineTo(wx0, wy0 + 4.4);
    ctx.fill();
    ctx.fillStyle = rgba('#34424C', 0.9);
    ctx.beginPath();
    ctx.moveTo(wx0 + V[0] * 0.03, wy0 + 0.5);
    ctx.lineTo(wx0 + V[0] * 0.15, wy0 + V[1] * 0.15 + 0.5);
    ctx.lineTo(wx0 + V[0] * 0.15, wy0 + V[1] * 0.15 + 3.9);
    ctx.lineTo(wx0 + V[0] * 0.03, wy0 + 3.9);
    ctx.fill();
  }
  // 2. the front
  const front: number[] = b.roof === 'front' ? [xl, 0, xr, 0, xr, -H, 0, -H - b.rise, xl, -H] : [xl, 0, xr, 0, xr, -H, xl, -H];
  paintForm(ctx, front, frontWall, rnd, { alpha: 0.97, layers: 3, lite: b.s < 1.3, speck: Math.round(W * 0.6), ink: INK, inkA, inkW: 0.45, lightA: 0.22, shadeA: 0.2 });
  // upper storey hung with slate, or boarded and tarred (lofts)
  if (b.upperKind !== b.wallKind && storeys >= 2) {
    const up = [xl, -SH, xr, -SH, xr, -H, xl, -H];
    const c = b.upperKind === 'boards' ? hz('#3E3A36') : hz('#6A727C');
    paintForm(ctx, up, c, rnd, { alpha: 0.96, layers: 2, lite: true, speck: 8, ink: INK, inkA, inkW: 0.4 });
    ctx.strokeStyle = rgba('#1A1A1E', 0.35);
    ctx.lineWidth = 0.2;
    if (b.upperKind === 'boards') {
      for (let x = xl + 1.6; x < xr; x += rnd.range(1.6, 2.3)) {
        ctx.beginPath();
        ctx.moveTo(x, -SH - 0.2);
        ctx.lineTo(x + rnd.range(-0.1, 0.1), -H + 0.3);
        ctx.stroke();
      }
    } else {
      for (let y = -SH - 1.2; y > -H; y -= 1.2) pen(ctx, [[xl + 0.4, y], [xr - 0.4, y]], rnd, { color: '#20242A', alpha: 0.32, w: 0.18, dash: [1.2, 0.6], gap: [0.2, 0.4], wob: 0.05 });
    }
  }
  if (b.wallKind === 'stone') stonework(ctx, xl, -Math.min(H, b.upperKind !== b.wallKind ? SH : H), xr, 0, rnd, b.haze);
  else {
    // render: quoins at the corners on some, a damp line at the foot, a stain or a backrun
    if (b.kind !== 'loft' && rnd.chance(0.4)) {
      for (let y = -1.5; y > -H + 1; y -= 2.4) {
        const qw = (Math.round(-y / 2.4) % 2 ? 2.2 : 3.2) * 1;
        ctx.fillStyle = rgba(mix(wall, '#FFFFFF', 0.4), 0.5);
        ctx.fillRect(xl + 0.2, y - 2, qw, 2);
        ctx.fillStyle = rgba(mix(wall, '#6A6670', 0.4), 0.35);
        ctx.fillRect(xr - qw - 0.2, y - 2, qw, 2);
      }
    }
    if (rnd.chance(0.6)) backrun(ctx, rnd.range(xl + 3, xr - 3), rnd.range(-H * 0.7, -H * 0.3), W * 0.18, H * 0.14, mix(wall, '#8A826E', 0.4), 0.3, rnd);
  }
  dab(ctx, 0, -1, W * 0.5, 1.6, '#4C5244', 0.3, rnd, 2);
  // the shadow under the eaves
  if (b.roof !== 'front') {
    ctx.fillStyle = rgba('#2E2A38', 0.32);
    ctx.fillRect(xl, -H, W, 1.3);
  }
  // 3. the openings
  const fan = b.kind === 'house' && rnd.chance(0.5);
  if (b.kind === 'chapel') {
    // two tall round-headed windows, a door with an arched head between, a round light and a date stone in the gable
    for (const f of [-0.3, 0.3]) sash(ctx, f * W - 2.8, -H + 4, 5.6, H - 9, b.trim, rnd, out.panes, b, b.trade !== 'school');
    door(ctx, -2.6, 5.2, 9.2, b.door, rnd, b, true);
    ctx.fillStyle = rgba(b.trim, 0.95);
    ctx.beginPath();
    ctx.arc(0, -H - b.rise * 0.45, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#34424C';
    ctx.beginPath();
    ctx.arc(0, -H - b.rise * 0.45, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#B8B2A2', 0.9);
    ctx.fillRect(-2.4, -H + 0.2, 4.8, 2);
    pen(ctx, [[-1.6, -H + 1.2], [1.6, -H + 1.2]], rnd, { alpha: 0.4, w: 0.2, dash: [0.5, 0.4], gap: [0.2, 0.4] });
  } else {
    const nb = Math.max(2, Math.round(W / (b.kind === 'cottage' ? 12 : 10.5)));
    const doorBay = b.kind === 'loft' ? -1 : rnd.int(0, nb - 1);
    for (let f = 0; f < storeys; f++) {
      for (let i = 0; i < nb; i++) {
        const cx = xl + (W * (i + 0.5)) / nb;
        const y0 = -f * SH;
        if (f === 0 && b.kind === 'shop' && i < nb - 1) continue;
        if (f === 0 && i === doorBay) {
          door(ctx, cx - 2.1, 4.2, 8.4, b.door, rnd, b, fan);
          continue;
        }
        if (f === 0 && b.kind === 'loft') continue;
        if (f === 1 && b.kind === 'loft' && i === 0) {
          // the loft door at the head of the outside stair, with a hoist beam over it
          ctx.save();
          ctx.translate(0, -SH);
          door(ctx, cx - 2.2, 4.4, 8, mix(b.door, '#3A3430', 0.3), rnd, b, false);
          ctx.restore();
          brush(ctx, [[cx, -SH - 9], [cx - 3.4, -SH - 9.6]], 0.8, '#3A3028', 0.9, 0.9);
          continue;
        }
        const ww = b.kind === 'cottage' ? 4 : 3.8;
        const wh = f === 0 ? 4.9 : 4.4;
        sash(ctx, cx - ww / 2, y0 - SH * 0.78, ww, wh, b.trim, rnd, out.panes, b);
      }
    }
    if (b.kind === 'shop') {
      // the shop front: a wide window under a painted fascia
      const sx0 = xl + 2;
      const sx1 = xr - W / nb - 1;
      ctx.fillStyle = rgba(hz(b.door), 0.95);
      ctx.fillRect(sx0 - 0.6, -SH + 0.6, sx1 - sx0 + 1.2, 2.2);
      pen(ctx, [[sx0, -SH + 0.6], [sx1, -SH + 0.6]], rnd, { alpha: inkA, w: 0.25 });
      sash(ctx, sx0, -SH + 3.6, sx1 - sx0, 6.2, b.trim, rnd, out.panes, b);
      ctx.strokeStyle = rgba(b.trim, 0.9);
      ctx.lineWidth = 0.25;
      for (let x = sx0 + 2.5; x < sx1 - 1; x += 2.6) {
        ctx.beginPath();
        ctx.moveTo(x, -SH + 3.8);
        ctx.lineTo(x, -SH + 9.6);
        ctx.stroke();
      }
    }
    if (b.kind === 'loft') {
      // the cellar doors below, and the stone stair up across the front to the loft door
      const dw = Math.min(10, W * 0.32);
      door(ctx, xr - dw - 3, dw, 8.6, b.door, rnd, b, false);
      const x0 = xl + W / nb + 2.4;
      const x1 = xr - dw - 4.4;
      const stair = [x0, -SH, x0, -SH + 1.2, x1, -0.2, x1, 0];
      paintForm(ctx, [x0 - 1, -SH + 0.4, x1 + 0.2, 0, x0 - 1, 0], mix(hz('#A29E92'), '#5A5866', 0.15), rnd, { alpha: 0.96, layers: 2, lite: true, speck: 6, ink: INK, inkA, inkW: 0.3 });
      stonework(ctx, x0 - 1, -SH + 1, x1, 0, rnd, b.haze);
      void stair;
      const n = Math.max(4, Math.round((x1 - x0) / 2));
      ctx.strokeStyle = rgba(mix(hz('#D8D2C2'), '#FFFFFF', 0.2), 0.9);
      ctx.lineWidth = 0.5;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const sx = x0 + (x1 - x0) * t;
        const sy = -SH + 0.4 + (SH - 0.4) * t;
        ctx.beginPath();
        ctx.moveTo(sx - 1.6, sy);
        ctx.lineTo(sx + 0.4, sy);
        ctx.stroke();
      }
      pen(ctx, [[x0 - 1, -SH + 0.4], [x1 + 0.2, 0]], rnd, { alpha: inkA, w: 0.3 });
      // nets hung from the loft's eaves, drying
      if (rnd.chance(0.6)) {
        const nx = xr - 8;
        ctx.fillStyle = rgba(hz('#5E6446'), 0.6);
        ctx.beginPath();
        ctx.moveTo(nx - 4, -H + 1);
        ctx.quadraticCurveTo(nx - 5, -H + 7, nx - 2, -H + 10);
        ctx.lineTo(nx + 3, -H + 9);
        ctx.quadraticCurveTo(nx + 4.5, -H + 5, nx + 3, -H + 1);
        ctx.fill();
        for (let k = 0; k < 4; k++) dab(ctx, nx - 1.5 + k * 1.3, -H + 9.4 - (k % 2) * 0.4, 0.5, 0.4, '#D8B25A', 0.9, rnd, 1);
      }
    }
    if (b.kind === 'pub') {
      // a dark fascia over the ground floor, the sign hung on its bracket, a lamp over the door
      ctx.fillStyle = rgba(hz('#2F3E36'), 0.92);
      ctx.fillRect(xl + 0.6, -SH + 0.4, W - 1.2, 1.8);
      const bx = xl + 2.5;
      const by = -SH - 3;
      brush(ctx, [[xl + 0.4, by], [bx + 6, by]], 0.5, '#2A2622', 0.95, 0.95);
      ctx.strokeStyle = '#2A2622';
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.moveTo(bx + 1.6, by);
      ctx.lineTo(bx + 1.6, by + 1.2);
      ctx.moveTo(bx + 5.2, by);
      ctx.lineTo(bx + 5.2, by + 1.2);
      ctx.stroke();
      paintForm(ctx, quad([bx + 0.6, by + 1.2], [bx + 6.2, by + 1.2], [bx + 6.2, by + 6.4], [bx + 0.6, by + 6.4]), '#2E3A44', rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: '#C9A24A', inkA: 0.8, inkW: 0.3, ink0: false });
      // a ship on the sign: a hull and a sail
      ctx.fillStyle = '#B4583F';
      ctx.fillRect(bx + 1.8, by + 4.6, 3.2, 0.8);
      ctx.fillStyle = '#EDE6D4';
      ctx.beginPath();
      ctx.moveTo(bx + 3.4, by + 4.4);
      ctx.lineTo(bx + 3.4, by + 1.9);
      ctx.lineTo(bx + 4.9, by + 4.4);
      ctx.fill();
    }
  }
  // 4. the roof
  let ridgeL: Pt;
  let ridgeR: Pt;
  const slate = b.roofMat === 'slate';
  const courseCol = slate ? '#1E2630' : b.roofMat === 'pantile' ? '#4A2A20' : '#141414';
  if (b.roof === 'side' || b.roof === 'hip') {
    const inset = b.roof === 'hip' ? Math.min(W * 0.3, b.rise * 1.1) : 0;
    const A: Pt = [xl - e, -H + 0.5];
    const B: Pt = [xr + e, -H + 0.5];
    ridgeR = [xr - inset + ridgeMid[0], -H + ridgeMid[1]];
    ridgeL = [xl + inset + ridgeMid[0], -H + ridgeMid[1]];
    if (b.roof === 'hip') {
      const backL: Pt = [xl - e + V[0], -H + V[1] + 0.5];
      paintForm(ctx, [A[0], A[1], ridgeL[0], ridgeL[1], backL[0], backL[1]], mix(roofC, '#FFF4DC', 0.22), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 6, ink: INK, inkA, inkW: 0.4 });
    } else {
      // the verge along the gable's top edge
      pen(ctx, [[xl - 0.3 + V[0], -H + V[1]], [ridgeL[0] - 0.2, ridgeL[1]]], rnd, { alpha: inkA, w: 0.4 });
      brush(ctx, [[xl + V[0] * 0.98, -H + V[1] + 0.3], [ridgeL[0], ridgeL[1] + 0.4]], 0.9, roofC, 0.9, 0.5);
    }
    const plane = [A[0], A[1], B[0], B[1], ridgeR[0], ridgeR[1], ridgeL[0], ridgeL[1]];
    hp.push(A, B, ridgeR, ridgeL, [xl - e + V[0], -H + V[1]]);
    paintForm(ctx, plane, roofC, rnd, { alpha: 0.97, layers: 3, lite: b.s < 1.25, speck: Math.round(W * 0.8), ink: INK, inkA, inkW: 0.5, lightA: 0.3, shadeA: 0.26 });
    courses(ctx, A, B, ridgeL, ridgeR, Math.round(4 + b.rise * 0.5), rnd, courseCol, 0.42 * (1 - b.haze));
    // the ridge: a lit line of ridge tiles
    brush(ctx, [ridgeL, ridgeR], 0.9, mix(roofC, slate ? '#C9C2B2' : '#E8B090', 0.45), 0.85, 0.4);
    // the eaves' edge and gutter
    brush(ctx, [[A[0] + 0.3, A[1] + 0.2], [B[0] - 0.3, B[1] + 0.2]], 0.8, mix(roofC, '#14161A', 0.5), 0.7, 0.2);
  } else {
    const apex: Pt = [0, -H - b.rise];
    ridgeL = [apex[0] + V[0], apex[1] + V[1]];
    ridgeR = apex;
    const A: Pt = [xl - e, -H + 0.8];
    const plane = [A[0], A[1], apex[0] - 0.3, apex[1] - 0.6, ridgeL[0] - 0.3, ridgeL[1] - 0.6, A[0] + V[0], A[1] + V[1]];
    hp.push(A, [xr + e, -H + 0.8], [apex[0], apex[1] - 0.6], [ridgeL[0], ridgeL[1] - 0.6], [A[0] + V[0], A[1] + V[1]]);
    paintForm(ctx, plane, mix(roofC, '#FFF4DC', 0.12), rnd, { alpha: 0.97, layers: 3, lite: b.s < 1.25, speck: Math.round(W * 0.6), ink: INK, inkA, inkW: 0.5, lightA: 0.32 });
    courses(ctx, A, apex, [A[0] + V[0], A[1] + V[1]], ridgeL, Math.round(4 + b.rise * 0.3), rnd, courseCol, 0.38 * (1 - b.haze));
    // the bargeboards along the front gable
    brush(ctx, [[xl - e, -H + 0.8], [apex[0], apex[1] - 0.3], [xr + e, -H + 0.8]], 0.9, mix(b.trim, '#3A3430', 0.15), 0.85, 0.3);
    pen(ctx, [[xl - e, -H + 0.5], apex, [xr + e, -H + 0.5]], rnd, { alpha: inkA, w: 0.45, dash: [6, 14], gap: [0.4, 1.4] });
  }
  // lichen and moss on the older roofs
  if (slate && rnd.chance(0.6)) {
    for (let k = 0; k < 5; k++) {
      const t = rnd.next();
      const u = rnd.next();
      const px = xl + W * t + (ridgeL[0] - xl) * u * 0.6;
      const py = -H + (ridgeL[1] + H) * u * 0.8;
      dab(ctx, px, py, rnd.range(0.8, 2.2), rnd.range(0.4, 1), rnd.pick(['#C9A24A', '#D08A3A', '#B8B8A0', '#7E8A4A']), 0.4, rnd, 2);
    }
  }
  // a dormer in the roof of a low cottage
  if (b.dormer && b.roof === 'side') {
    const dx = rnd.range(-W * 0.2, W * 0.2);
    const dyb = -H - 0.5 + ridgeMid[1] * 0.35;
    const dw = 6;
    const dh = 5;
    paintForm(ctx, [dx - dw / 2, dyb, dx + dw / 2, dyb, dx + dw / 2, dyb - dh, dx, dyb - dh - 3, dx - dw / 2, dyb - dh], frontWall, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 3, ink: INK, inkA, inkW: 0.35 });
    hp.push([dx, dyb - dh - 3.4]);
    sash(ctx, dx - 1.8, dyb - dh + 0.4, 3.6, 3.8, b.trim, rnd, out.panes, b);
    paintForm(ctx, [dx - dw / 2 - 0.8, dyb - dh + 0.4, dx, dyb - dh - 3.4, dx + V[0] * 0.3, dyb - dh - 3.4 + V[1] * 0.3, dx - dw / 2 - 0.8 + V[0] * 0.3, dyb - dh + 0.4 + V[1] * 0.3], mix(roofC, '#FFF4DC', 0.15), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA, inkW: 0.3 });
  }
  // 5. chimneys on the ridge, or a bell-cote on the chapel's gable
  if (b.kind === 'chapel') {
    const apex: Pt = [0, -H - b.rise];
    hp.push([apex[0], apex[1] - 7.5]);
    paintForm(ctx, [apex[0] - 2.4, apex[1] + 1, apex[0] + 2.4, apex[1] + 1, apex[0] + 2.4, apex[1] - 5, apex[0], apex[1] - 7.5, apex[0] - 2.4, apex[1] - 5], wall, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 2, ink: INK, inkA, inkW: 0.35 });
    ctx.fillStyle = '#2E2A2E';
    ctx.beginPath();
    ctx.arc(apex[0], apex[1] - 3.2, 1.1, Math.PI, 0);
    ctx.fillRect(apex[0] - 1.1, apex[1] - 3.2, 2.2, 1.6);
    ctx.fill();
    dab(ctx, apex[0], apex[1] - 2.3, 0.7, 0.8, '#A88A4A', 0.9, rnd, 1);
  } else {
    for (const f of b.chim) {
      const p: Pt = [ridgeL[0] + (ridgeR[0] - ridgeL[0]) * f, ridgeL[1] + (ridgeR[1] - ridgeL[1]) * f];
      const top = stack(ctx, p[0], p[1] + 0.8, rnd.range(5.5, 8.5), b, V, rnd);
      out.chimneys.push({ x: b.x + top[0] * b.s, y: b.y + top[1] * b.s, s: b.s });
      const cl = b.x + (top[0] - 2.4) * b.s;
      const cr = b.x + (top[0] + 2.4) * b.s;
      const ct = b.y + (top[1] + 0.4) * b.s;
      const cb = b.y + p[1] * b.s;
      out.sil.push([cl, ct, cr, ct, cr, cb, cl, cb]);
    }
  }
  // 6. a lean-to against the lit end: low, with a mono-pitch roof running down to the left
  if (b.lean > 0) {
    const lw = b.lean;
    const lh = 7.5;
    const x0 = xl - lw;
    paintForm(ctx, [x0, 0, xl, 0, xl, -lh - 1.5, x0, -lh + 1], mix(rnd.chance(0.5) ? hz('#A29E92') : sideWall, '#FFF6E0', 0.1), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 5, ink: INK, inkA, inkW: 0.38 });
    if (rnd.chance(0.5)) {
      ctx.fillStyle = rgba('#3A4048', 0.85);
      ctx.fillRect(x0 + lw * 0.3, -5.2, 2.4, 2.8);
    }
    hp.push([x0 - 1, 0], [x0 - 1, -lh + 1.2], [x0 - 1 + V[0] * 0.5, -lh + 1.2 + V[1] * 0.5]);
    const lr = [x0 - 1, -lh + 1.2, xl + 0.2, -lh - 1.8, xl + 0.2 + V[0] * 0.5, -lh - 1.8 + V[1] * 0.5, x0 - 1 + V[0] * 0.5, -lh + 1.2 + V[1] * 0.5];
    paintForm(ctx, lr, rnd.chance(0.5) ? mix(roofC, '#FFF4DC', 0.1) : hz('#5A524C'), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 4, ink: INK, inkA, inkW: 0.38 });
  }
  decorate(ctx, b, rnd, out, H);
  ctx.restore();
  const h = hull(hp);
  const sil: number[] = [];
  for (const [x, y] of h) sil.push(b.x + x * b.s, b.y + y * b.s);
  out.sil.push(sil);
  return out;
}

/* ------------------------------------------------------------------ the town's plan */

function makeBldg(kind: Kind, x: number, y: number, s: number, pos: Rand, seed: number): Bldg {
  const roofPick = (): Roof => {
    const r = pos.next();
    if (kind === 'chapel') return 'front';
    if (kind === 'loft') return r < 0.55 ? 'side' : 'front';
    if (kind === 'house') return r < 0.5 ? 'side' : r < 0.82 ? 'hip' : 'front';
    if (kind === 'pub') return r < 0.6 ? 'side' : 'hip';
    return r < 0.62 ? 'side' : r < 0.9 ? 'front' : 'hip';
  };
  const W =
    kind === 'cottage' ? pos.range(22, 34) : kind === 'house' ? pos.range(28, 42) : kind === 'loft' ? pos.range(30, 42) : kind === 'shop' ? pos.range(26, 34) : kind === 'pub' ? pos.range(42, 48) : 34;
  const storeys = kind === 'cottage' ? (pos.chance(0.45) ? 1 : 2) : kind === 'house' ? (pos.chance(0.25) ? 3 : 2) : kind === 'pub' ? 3 : kind === 'chapel' ? 1 : 2;
  const roof = roofPick();
  const D = pos.range(18, 26);
  const rise = roof === 'front' ? W * pos.range(0.3, 0.42) : D * pos.range(0.36, 0.5);
  const stone = kind === 'loft' ? pos.chance(0.75) : pos.chance(0.24);
  const wallKind: WallKind = stone ? 'stone' : 'render';
  const upperKind: WallKind = kind === 'loft' ? (pos.chance(0.55) ? 'boards' : pos.chance(0.5) ? 'slate' : wallKind) : storeys >= 2 && pos.chance(0.1) ? 'slate' : wallKind;
  const roofMat = kind === 'loft' && pos.chance(0.3) ? 'felt' : pos.chance(0.24) ? 'pantile' : 'slate';
  const roofCol = roofMat === 'felt' ? pos.pick(['#3C4650', '#4B4A4C', '#46423E']) : roofMat === 'pantile' ? pos.pick(PANTILES) : pos.pick(SLATES);
  const wall = kind === 'chapel' ? '#D9D6CA' : stone ? pos.pick(STONES) : pos.pick(RENDERS);
  const nch = kind === 'loft' ? (pos.chance(0.3) ? 1 : 0) : roof === 'front' ? 1 : pos.chance(0.6) ? 2 : 1;
  const chim: number[] = [];
  if (nch === 2) chim.push(pos.range(0.04, 0.12), pos.range(0.88, 0.96));
  else if (nch === 1) chim.push(roof === 'front' ? pos.range(0.3, 0.6) : pos.chance(0.5) ? pos.range(0.06, 0.14) : pos.range(0.4, 0.94));
  return {
    kind,
    x,
    y,
    s,
    W,
    storeys,
    roof,
    rise,
    D,
    wall,
    wallKind,
    upperKind,
    roofCol,
    roofMat,
    door: pos.pick(DOORS),
    trim: pos.chance(0.82) ? '#F1EBDC' : pos.pick(['#3A4E5E', '#4C5E48', '#E8D9A8']),
    chim,
    lean: pos.chance(kind === 'cottage' ? 0.28 : 0.12) ? pos.range(8, 13) : 0,
    dormer: storeys === 1 && pos.chance(0.45),
    seed,
    haze: 0.34 * Math.pow(1 - depthAt(y), 1.6),
  };
}

/** the lamps behind the panes: two layers (lit early as it clouds over, and later in the storm), world transform */
export interface Glow {
  early: CanvasRenderingContext2D;
  late: CanvasRenderingContext2D;
  /** the rain's sheen on the street and lanes, shown in a storm */
  wet: CanvasRenderingContext2D;
}

/** a lit pane: warm glass with its bars, and a soft spill of light round it */
export function paneGlow(g: CanvasRenderingContext2D, p: Pane): void {
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  const r = Math.max(p.w, p.h) * 2.1;
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  rg.addColorStop(0, 'rgba(255,196,110,0.34)');
  rg.addColorStop(0.5, 'rgba(255,180,96,0.1)');
  rg.addColorStop(1, 'rgba(255,180,96,0)');
  g.fillStyle = rg;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  const lg = g.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
  lg.addColorStop(0, '#FFE6A8');
  lg.addColorStop(0.6, '#F6BE68');
  lg.addColorStop(1, '#D98A3C');
  g.fillStyle = lg;
  g.beginPath();
  if (p.arch) {
    g.moveTo(p.x, p.y + p.h);
    g.lineTo(p.x, p.y + p.w / 2);
    g.arc(cx, p.y + p.w / 2, p.w / 2, Math.PI, 0);
    g.lineTo(p.x + p.w, p.y + p.h);
    g.closePath();
  } else g.rect(p.x, p.y, p.w, p.h);
  g.fill();
  g.strokeStyle = 'rgba(70,46,30,0.75)';
  g.lineWidth = Math.max(0.25, p.w * 0.09);
  g.beginPath();
  g.moveTo(cx, p.y);
  g.lineTo(cx, p.y + p.h);
  g.moveTo(p.x, p.y + p.h * 0.52);
  g.lineTo(p.x + p.w, p.y + p.h * 0.52);
  g.stroke();
}

/** take a shape out of both lamp layers (something nearer stands in front of the panes behind it) */
export function eraseGlow(glow: Glow | null, poly: number[]): void {
  if (!glow) return;
  for (const g of [glow.early, glow.late, glow.wet]) {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(poly[0]!, poly[1]!);
    for (let i = 2; i < poly.length; i += 2) g.lineTo(poly[i]!, poly[i + 1]!);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}


/* ------------------------------------------------------------------ the town's plan */

/** one thing to paint, in a single order by depth: the y it stands on (far to near), then right to left */
interface Item {
  key: number;
  sub: number;
  paint: () => void;
}

/**
 * the ground a building stands on (world): its front along the row, its lit end and any lean-to, a little way back up
 * the slope. A road may pass behind a house (the house hides it) but never under it.
 */
/** the whole building (world): body, roof, chimneys, lit end, lean-to */
function bodyRect(b: Bldg): [number, number, number, number] {
  const H = b.storeys * SH + (b.storeys === 1 ? 1.5 : 0) + (b.kind === 'chapel' ? 8 : 0);
  const left = Math.max(14, b.lean + 2);
  return [b.x - (b.W / 2 + left) * b.s, b.y - (H + b.rise + (b.chim.length ? 11 : 3)) * b.s, b.x + (b.W / 2 + 1) * b.s, b.y];
}

/** the church's level, as it has always stood (the eighth terrace of the old plan: see churchLevel), and the columns its
 *  churchyard keeps clear below it */
const CHURCH_ROW = 8;
const CHURCHYARD = { x0: 990, x1: 1084 } as const;

/** the lane's foot at the harbor front: the gap the harbor-front row has always left there */
const HARBOR_GAP_X = 1177.3861386138612;

/** the church's level: the eighth terrace of the town's old plan (it stands where it always has) */
function churchLevel(seed: number): number {
  let y = HARBOR_FRONT_Y + 1.5;
  for (let r = 0; r < CHURCH_ROW; r++) y -= 15.6 * townScale(y) * (r === 0 ? 1.05 : 1) * new Rand(seed + r).range(0.92, 1.08);
  return y;
}

/**
 * A garden plot behind a house or in a gap: lawn, vegetables in rows, a yard; seen from above and a long way off, it
 * lies on the slope as a soft-edged patch of ground, not a box. Its bounds are low stone walls grown over (as Cornish
 * garden walls are): a broken band a little darker than the ground, grass and bramble along the top, its shade on the
 * downhill side, never a pale coping (which reads as a frame standing up off the grass).
 */
function gardenPlot(ctx: CanvasRenderingContext2D, x0: number, x1: number, yb: number, depth: number, s: number, rnd: Rand, haze: number): void {
  if (x1 - x0 < 2 || depth < 1) return;
  const kind = rnd.next();
  const col = kind < 0.32 ? '#7E6A4C' : kind < 0.7 ? rnd.pick(['#6E8048', '#7A8A4E', '#64763F']) : kind < 0.86 ? '#8E8C78' : '#56683E';
  const c = mix(col, '#C7CCC6', haze);
  const yt = yb - depth;
  const lean = depth * 0.15;
  // the ground: a soft wash (its edges feathered into the grass round it, so no hard rim), then a second, smaller one
  ctx.fillStyle = rgba(c, 0.55);
  ctx.beginPath();
  ctx.moveTo(x0, yb);
  ctx.lineTo(x1, yb);
  ctx.lineTo(x1 - lean, yt);
  ctx.lineTo(x0 - lean, yt);
  ctx.closePath();
  ctx.fill();
  dab(ctx, (x0 + x1) / 2 - lean / 2, yb - depth / 2, (x1 - x0) * 0.46, depth * 0.42, c, 0.45, rnd, 3);
  if (kind < 0.32) {
    // vegetable rows, and the bare earth between (they run across the slope, so they read as lying on it)
    for (let r = 1; r < 4; r++) {
      const y = yb - (depth * r) / 4;
      const sh = (lean * r) / 4;
      brush(ctx, [[x0 + 1.2 * s - sh, y], [x1 - 1.2 * s - sh, y]], 0.55 * s, mix('#4E6A38', '#C7CCC6', haze), 0.55, 0.5);
    }
  } else if (kind < 0.7 && rnd.chance(0.4)) {
    // washing on a line, its shadow on the grass below it
    const ly = yb - depth * 0.7;
    pen(ctx, [[x0 + 2, ly], [x1 - 2, ly + 0.4]], rnd, { alpha: 0.45, w: 0.2 * s, dash: [20, 1], gap: [0.1, 0.2] });
    for (let k = 0; k < 3; k++) {
      const wx = x0 + 3 + ((x1 - x0 - 6) * (k + 0.5)) / 3;
      ctx.fillStyle = rgba(rnd.pick(['#F0ECE0', '#B8CCD8', '#D89A84']), 0.8);
      ctx.fillRect(wx - 0.9 * s, ly, 1.8 * s, 1.6 * s);
      ctx.fillStyle = rgba('#2E3A2C', 0.15);
      ctx.fillRect(wx - 0.9 * s + 0.8 * s, ly + 2.6 * s, 1.8 * s, 0.6 * s);
    }
  }
  // the walls: grown-over stone, a little darker than the ground, broken by gaps and bushes
  const wall = mix('#6C7060', '#C7CCC6', haze);
  const top = mix('#7E8E52', '#C7CCC6', haze);
  const run = (a: Pt, b: Pt, w: number): void => {
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (3 * s)));
    for (let i = 0; i < n; i++) {
      if (rnd.chance(0.18)) continue;
      const u0 = i / n;
      const u1 = (i + 0.9) / n;
      const p0: Pt = [a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0];
      const p1: Pt = [a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1];
      // its shade on the ground just below it, the stone, the growth along its top
      brush(ctx, [[p0[0] + 0.4 * s, p0[1] + 0.7 * s], [p1[0] + 0.4 * s, p1[1] + 0.7 * s]], w * 0.9, '#2E3A2C', 0.16, 0.4);
      brush(ctx, [p0, p1], w, wall, 0.55, 0.4);
      brush(ctx, [[p0[0], p0[1] - 0.45 * w], [p1[0], p1[1] - 0.45 * w]], w * 0.55, top, 0.5, 0.5);
    }
  };
  run([x0 - lean, yt], [x1 - lean, yt], 1.1 * s);
  // the dividing walls run down the slope: seen end-on, they are only short and low (the near half lost in the grass)
  for (const wx of [x0, x1]) if (rnd.chance(0.7)) run([wx - lean, yt], [wx - lean * 0.45, yt + depth * 0.55], 0.9 * s);
  if (rnd.chance(0.55)) dab(ctx, x1 - 2.5 * s - lean * 0.5, yt + depth * 0.45, 2.6 * s, 1.8 * s, mix(rnd.pick(['#3E5234', '#4C5E3A', '#7A4A3A', '#5A6A3A']), '#C7CCC6', haze), 0.8, rnd, 3);
  if (kind >= 0.32 && kind < 0.7 && rnd.chance(0.5)) {
    // a flower bed along the foot, late roses and fuchsia
    for (let k = 0; k < 5; k++) dab(ctx, x0 + 2 * s + ((x1 - x0 - 4 * s) * k) / 4, yb - 1 * s, 1 * s, 0.6 * s, rnd.pick(['#B4483E', '#C86A7A', '#8A4A6A', '#4E6A38']), 0.75, rnd, 1);
  }
}

/** a farmstead above the town, beside the track: the farmhouse, its long barn, a walled yard and a windbreak */
function farmstead(x: number, y: number, flip: boolean, seed: number, items: Item[], ctx: CanvasRenderingContext2D, after: (o: BOut) => void, glow: Glow | null, sAt?: number, tune?: (b: Bldg) => void): void {
  const s = sAt ?? townScale(y);
  const pos = new Rand(seed);
  const house = makeBldg('cottage', 0, y, s, pos, seed + 1);
  house.storeys = 2;
  house.wallKind = 'stone';
  house.upperKind = 'stone';
  house.wall = pos.pick(['#B3AA98', '#E8E2D2', '#BDB4A0']);
  house.lean = 0;
  house.x = x;
  house.y = y;
  const barn = makeBldg('house', 0, y, s, pos, seed + 2);
  barn.storeys = 1;
  barn.W = pos.range(46, 58);
  barn.roof = 'side';
  barn.rise = barn.D * 0.45;
  barn.wallKind = 'stone';
  barn.upperKind = 'stone';
  barn.wall = pos.pick(STONES);
  barn.chim = [];
  barn.lean = 0;
  barn.dormer = false;
  barn.x = x + (flip ? -1 : 1) * ((house.W + barn.W) / 2 + 3) * s;
  barn.y = y + 1.5 * s;
  if (tune) {
    tune(house);
    tune(barn);
  }
  // the yard in front, walled, then the buildings (the nearer barn after the house)
  items.push({
    key: y - 0.05,
    sub: 0,
    paint: () => {
      const x0 = Math.min(house.x, barn.x) - (house.W / 2 + 14) * s;
      const x1 = Math.max(house.x, barn.x) + (barn.W / 2 + 10) * s;
      ctx.fillStyle = rgba(mix('#9C8E6E', '#C7CCC6', house.haze), 0.85);
      ctx.beginPath();
      ctx.moveTo(x0, y + 6 * s);
      ctx.lineTo(x1, y + 7 * s);
      ctx.lineTo(x1 - 3 * s, y - 2 * s);
      ctx.lineTo(x0 + 2 * s, y - 2 * s);
      ctx.closePath();
      ctx.fill();
      brush(ctx, [[x0, y + 6 * s], [x1, y + 7 * s]], 1.4 * s, mix('#B8AE98', '#C7CCC6', house.haze), 0.85, 0.15);
      brush(ctx, [[x0, y + 7.2 * s], [x1, y + 8.2 * s]], 0.8 * s, '#2E3A2C', 0.3, 0.2);
    },
  });
  items.push({ key: house.y, sub: -house.x, paint: () => after(paintBldg(ctx, house)) });
  items.push({ key: barn.y, sub: -barn.x, paint: () => after(paintBldg(ctx, barn)) });
  // the windbreak: a pair of wind-bent pines on the weather side, standing on the ground beside the house
  const tx = (flip ? barn.x - (barn.W / 2 + 6) * s : house.x - (house.W / 2 + 16) * s);
  const tseed = seed + 9;
  items.push({
    key: y - 0.01,
    sub: -tx,
    paint: () => {
      paintTree(ctx, tx, y - 1, s * 0.95, new Rand(tseed), 'pine');
      paintTree(ctx, tx - 7 * s, y + 1, s * 0.8, new Rand(tseed + 1), 'pine');
      eraseTreeGlow(glow, tx, y, s);
    },
  });
}

/** a tree's crown taken out of the lamps behind it */
function eraseTreeGlow(glow: Glow | null, tx: number, ty: number, ts: number): void {
  if (!glow) return;
  const crown: number[] = [];
  for (let a = 0; a < 12; a++) crown.push(tx + 7 * ts + Math.cos((a / 12) * Math.PI * 2) * 14 * ts, ty - 20 * ts + Math.sin((a / 12) * Math.PI * 2) * 12 * ts);
  eraseGlow(glow, crown);
}

/**
 * The harbor front, as it has always been (the fishermen's shelter doors are in its lofts): the pub on the corner,
 * then lofts, cottages, houses and a shop along the road, with the gap where the main street leaves it.
 */
export function harborFront(seed: number): { items: Bldg[]; rowY: (x: number) => number } {
  const y = HARBOR_FRONT_Y + 1.5;
  const s = townScale(y);
  const GEN_X1 = 2100;
  const pos = new Rand(seed);
  let x = Math.max(1012, spurBackX(Math.min(566, y - 10)) - 14 * s);
  const rowWave = pos.range(0, 6);
  const rowY = (xx: number): number => y + Math.sin(xx * 0.011 + rowWave) * 2.2 * s + (xx - 1200) * 0.004;
  const laneX = HARBOR_GAP_X;
  const items: Bldg[] = [];

    while (x < Math.min(GEN_X1, shoulderX(y) - 4 * s)) {
      const laneHalf = (5 + 4 * s) * s;
      if (x + 12 * s > laneX - laneHalf && x < laneX + laneHalf) {
        x = laneX + laneHalf + pos.range(1, 4) * s;
        continue;
      }
      const kind: Kind = items.length === 0 ? 'pub' : pos.pick<Kind>(['loft', 'loft', 'cottage', 'house', 'shop', 'cottage', 'house', 'loft']);
      if (!pos.chance(kind === 'pub' ? 1 : 1)) {
        x += pos.range(12, 34) * s;
        continue;
      }
      const sc = s * pos.range(0.95, 1.05);
      const b = makeBldg(kind, 0, y, sc, pos, seed + Math.round(x * 13));
      const half = (b.W / 2) * sc;
      b.x = x + half;
      if (b.x + half > laneX - laneHalf && b.x - half < laneX + laneHalf) {
        x = laneX + laneHalf + pos.range(1, 4) * s;
        continue;
      }
      b.y = rowY(b.x);
      // (the town stops short of the east shoulder)
      if (b.x + half > shoulderX(b.y) - 2 * s) break;
      items.push(b);
      const attached = pos.chance(0.62);
      x = b.x + half + (attached ? -0.6 * s : pos.range(3, 10) * s);
    }
  // its trades, given to the buildings that stand where they would (the lofts, whose cellars the fishermen shelter
  // in, stay lofts): the pub on the corner, the harbormaster's office by the street's foot, the fishmonger between
  // the lofts, the chandler, and at the quay's end the fish market's open shed in place of two cottages
  const near = (x0: number): Bldg | undefined => items.reduce<Bldg | undefined>((a, b) => (!a || Math.abs(b.x - x0) < Math.abs(a.x - x0) ? b : a), undefined);
  const set = (x0: number, trade: Trade, kind?: Kind): void => {
    const b = near(x0);
    if (!b || b.kind === 'loft' || Math.abs(b.x - x0) > 30) return;
    b.trade = trade;
    if (kind) b.kind = kind;
  };
  set(1049, 'pub');
  set(1122, 'harbor');
  set(1300, 'fishmonger', 'shop');
  set(1423, 'chandler', 'shop');
  {
    const a = near(1474);
    const c = near(1526);
    if (a && c && a !== c && a.kind !== 'loft' && c.kind !== 'loft') {
      const x0 = a.x - (a.W / 2) * a.s;
      const x1 = c.x + (c.W / 2) * c.s;
      a.kind = 'market';
      a.trade = 'market';
      a.W = (x1 - x0) / a.s - 1;
      a.x = (x0 + x1) / 2;
      a.chim = [];
      items.splice(items.indexOf(c), 1);
    }
  }
  return { items, rowY };
}

/**
 * The town: the plan (deterministic, independent of the screen), then everything in view painted in one order by
 * depth. Terraces step up the slope along the contours, each row of houses facing its lane, with its gardens behind;
 * the main street climbs through them (no building stands in it); trees grow in gardens and gaps where their trunks
 * stand on the ground; above the town, farmsteads along the track.
 */
export async function paintTown(ctx: CanvasRenderingContext2D, seed: number, tick: () => Promise<void>, view: ViewRect, glow: Glow | null): Promise<TownOut> {
  const out: TownOut = { chimneys: [], panes: [], front: [] };
  // every building's silhouette in paint order, to find the chimneys a nearer building hides
  const sils: { ord: number; poly: number[] }[] = [];
  const chims: { ord: number; c: Chimney }[] = [];
  let ord = 0;
  const after = (o: BOut): void => {
    ord++;
    for (const poly of o.sil) {
      eraseGlow(glow, poly);
      sils.push({ ord, poly });
    }
    for (const c of o.chimneys) chims.push({ ord, c });
    for (const p of o.panes) {
      out.panes.push(p);
      if (glow && p.thr <= 1) paneGlow(p.thr < 0.5 ? glow.early : glow.late, p);
    }
  };
  const items: Item[] = [];
  const GEN_X1 = 2100;
  const inView = (x0: number, x1: number): boolean => x1 > view.x0 - 20 && x0 < view.x1 + 20;
  const placed: { y: number; rect: [number, number, number, number] }[] = [];
  const trees: { row: number; tx: number; ty: number; ts: number; kindT: 'sycamore' | 'pine' | 'thorn'; tseed: number; key: number }[] = [];
  let churchAt: Bldg | null = null;
  // the rows: packed close in the old town by the harbor (each row's roofs over the walls of the one behind), wider
  // apart as the houses thin out up the hill
  /** how much of the old town a level is: 1 low down by the harbor … 0 up where the houses come in clumps */
  const coreAt = (y: number): number => clamp((y - 486) / 66, 0, 1);
  const rows: { y: number; s: number }[] = [];
  {
    let y = HARBOR_FRONT_Y + 1.5;
    let r = 0;
    while (y > 396) {
      const s = townScale(y);
      rows.push({ y, s });
      y -= (r === 0 ? 13.5 : 10.4 + 6 * (1 - coreAt(y))) * s * new Rand(seed + 50 + r).range(0.92, 1.08);
      r++;
    }
  }
  // the church where it has always stood, its churchyard below it, and the rows the churchyard keeps clear
  const churchY = churchLevel(seed);
  const churchRow = rows.reduce((bi, rr, i) => (i > 0 && Math.abs(rr.y - churchY) < Math.abs(rows[bi]!.y - churchY) ? i : bi), 1);
  const yardRow = (row: number): boolean => row > 0 && rows[row]!.y >= rows[churchRow]!.y && rows[row]!.y <= rows[churchRow]!.y + 40;
  const belowYard = (row: number): boolean => row > 0 && rows[row]!.y > rows[churchRow]!.y + 40 && rows[row]!.y <= rows[churchRow]!.y + 58;
  // where the houses clump up the hill (and where gardens and trees are between them)
  const clump = makeNoise2D(seed + 7);
  // the shops up in the town, given to the house nearest where each was (the street's old frontage)
  const SHOPS: { x: number; y: number; trade: Trade; kind: Kind }[] = [
    { x: 1236, y: 552, trade: 'post', kind: 'shop' },
    { x: 1318, y: 548, trade: 'bakery', kind: 'shop' },
    { x: 1262, y: 500, trade: 'grocer', kind: 'shop' },
    { x: 1390, y: 470, trade: 'smithy', kind: 'house' },
    { x: 1186, y: 428, trade: 'inn', kind: 'pub' },
  ];
  for (let row = 0; row < rows.length; row++) {
    const { y, s } = rows[row]!;
    const next = rows[row + 1];
    const pos = new Rand(seed + row * 977);
    const core = coreAt(y);
    let x = Math.max(1012, spurBackX(Math.min(566, y - 10)) - 14 * s) + (row === 0 ? 0 : pos.range(-10, 20) * s);
    const rowWave = pos.range(0, 6);
    const ry = y;
    // each row follows the hill's contour, which wanders more up the slope
    const rowY = (xx: number): number => ry + Math.sin(xx * 0.011 + rowWave) * (2.2 + 2 * (1 - core)) * s + (xx - 1200) * 0.004;
    const rowItems: Bldg[] = [];
    const rowStart = x;
    if (row === 0) {
      // the harbor front, as it always was (see harborFront)
      rowItems.push(...harborFront(seed).items);
      for (const b of rowItems) {
        // (the cellar door as paintBldg places it)
        const dw = Math.min(10, b.W * 0.32);
        const x0 = b.x + (b.W / 2 - dw - 3) * b.s;
        const cellar = b.kind === 'loft' ? { x0, x1: x0 + dw * b.s, y: b.y, h: 8.6 * b.s } : undefined;
        out.front.push({ x: b.x, w: b.W * b.s, wall: b.wall, door: b.door, cellar, trade: b.trade });
      }
    } else {
      if (row === churchRow) {
        const ch = makeBldg('house', 0, y, s, new Rand(seed + 6001), seed + 6001);
        ch.kind = 'church';
        ch.W = 46;
        ch.D = 18;
        ch.storeys = 1;
        ch.roof = 'side';
        ch.rise = 9;
        ch.chim = [];
        ch.lean = 0;
        // a little larger than the houses round it: a church's walls and tower are built bigger
        ch.s = s * 1.3;
        ch.x = 1042;
        ch.y = rowY(ch.x);
        rowItems.push(ch);
        churchAt = ch;
      }
      while (x < Math.min(GEN_X1, shoulderX(y))) {
        const kind: Kind = pos.chance(0.55) ? 'cottage' : ('house' as Kind);
        if ((yardRow(row) || row === churchRow) && x + 12 * s > CHURCHYARD.x0 && x < CHURCHYARD.x1) {
          x = CHURCHYARD.x1 + pos.range(1, 4) * s;
          continue;
        }
        // the old town is all houses; up the hill they come in clumps, fewer toward the top
        const top = clamp((y - 400) / 90, 0, 1);
        const lump = clamp((clump(x * 0.011, row * 0.37) - 0.38) / 0.22, 0, 1);
        const dense = core + (1 - core) * lump * (0.35 + 0.6 * top);
        const keep = pos.chance(dense);
        const sc = s * pos.range(0.95, 1.05);
        const b = makeBldg(kind, 0, y, sc, pos, seed + row * 977 + Math.round(x * 13));
        // many of the old town's cottages turn a gable to the sea
        if (pos.chance(0.12 + 0.3 * core) && b.roof !== 'front') {
          b.roof = 'front';
          b.rise = b.W * pos.range(0.3, 0.4);
          b.chim = b.chim.length ? [pos.range(0.3, 0.6)] : [];
        }
        const half = (b.W / 2) * sc;
        b.x = x + half;
        // set a little out of line, as old houses are
        b.y = rowY(b.x) + pos.range(-1.6, 1.6) * s * (0.4 + 0.6 * core);
        const attached = pos.chance(0.5 + 0.45 * core);
        const gapAfter = pos.range(2, 7) * s + (1 - core) * pos.range(0, 26) * s;
        if (!keep) {
          x += pos.range(12, 30) * s;
          continue;
        }
        // the town stops short of the east shoulder (its heath stands in front of where the rows would run on)
        if (b.x + half > shoulderX(b.y) - 3 * s) break;
        // the row under the churchyard stays low, so the churchyard shows over it
        if (belowYard(row) && b.x + half > CHURCHYARD.x0 && b.x - half < CHURCHYARD.x1) {
          b.kind = 'cottage';
          b.storeys = 1;
          b.roof = 'side';
          b.rise = b.D * 0.3;
          b.dormer = false;
        }
        rowItems.push(b);
        x = b.x + half + (attached ? -0.6 * s : gapAfter);
      }
      // the schoolhouse up the hill, near the top of the town
      if (row === rows.length - 1) {
        const sb = rowItems.find((b) => b.x > 1330 && b.x < 1440);
        if (sb) {
          sb.kind = 'chapel';
          sb.trade = 'school';
          sb.roof = 'front';
          sb.storeys = 1;
          sb.rise = sb.W * 0.38;
          sb.chim = [];
          sb.lean = 0;
        }
      }
      // the shops at their levels
      for (const sh of SHOPS) {
        const nearest = rows.reduce((bi, rr, i) => (i > 0 && Math.abs(rr.y - sh.y) < Math.abs(rows[bi]!.y - sh.y) ? i : bi), 1);
        if (nearest !== row) continue;
        const b = rowItems.filter((c) => c.kind !== 'church' && !c.trade).reduce<Bldg | undefined>((a, c) => (!a || Math.abs(c.x - sh.x) < Math.abs(a.x - sh.x) ? c : a), undefined);
        if (!b || Math.abs(b.x - sh.x) > 60) continue;
        b.trade = sh.trade;
        b.kind = sh.kind;
        if (sh.kind === 'pub' && b.storeys < 2) b.storeys = 2;
      }
    }
    // the gaps between the houses (gardens, yards, a tree), from the row's start to its last house
    rowItems.sort((p, q) => p.x - q.x);
    const gaps: [number, number][] = [];
    {
      let gx = rowStart;
      for (const b of rowItems) {
        const x0 = b.x - (b.W / 2) * b.s;
        if (x0 - gx > 4 * s) gaps.push([gx, x0]);
        gx = Math.max(gx, b.x + (b.W / 2) * b.s);
      }
      const gEnd = Math.min(GEN_X1, shoulderX(y) + 10 * s);
      if (gEnd - gx > 4 * s) gaps.push([gx, gEnd]);
    }
    for (const b of rowItems) placed.push({ y: b.y, rect: bodyRect(b) });
    for (const b of rowItems) {
      const hw = (b.W / 2 + 18) * b.s;
      if (!inView(b.x - hw, b.x + hw)) continue;
      items.push({ key: y, sub: -b.x, paint: () => after(paintBldg(ctx, b)) });
    }
    // the lane's foot at the harbor front: shaded setts in the gap between the lofts, climbing out of sight behind
    // the houses of the next row
    if (row === 0) {
      const lx = HARBOR_GAP_X;
      const lh = (5 + 4 * s) * s * 0.78;
      const ly0 = rowY(lx) + 0.5;
      const ly1 = ly0 - 24 * s;
      const lr = new Rand(seed + 5);
      items.push({
        key: y - 0.03,
        sub: 0,
        paint: () => {
          const g = ctx.createLinearGradient(0, ly0, 0, ly1);
          g.addColorStop(0, rgba('#86847C', 0.97));
          g.addColorStop(1, rgba('#4E544E', 0.97));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(lx - lh, ly0);
          ctx.lineTo(lx + lh, ly0);
          ctx.lineTo(lx + lh * 0.7, ly1);
          ctx.lineTo(lx - lh * 0.7, ly1);
          ctx.closePath();
          ctx.fill();
          for (let k = 1; k < 6; k++) {
            const yy = ly0 - ((ly0 - ly1) * k) / 6;
            const w = lh * (1 - 0.3 * (k / 6));
            brush(ctx, [[lx - w, yy], [lx + w, yy]], 0.5 * s, '#D6D0BE', 0.28, 0.2);
          }
          // the shade of the loft on its left falls across it
          brush(ctx, [[lx - lh + 1.2 * s, ly0], [lx - lh * 0.7 + 1.2 * s, ly1]], 2.2 * s, '#22262A', 0.3, 0.6);
          void lr;
        },
      });
    }
    // the gardens behind the row: one plot to each house and the gaps between, walled, up to the row above
    const depth = next ? Math.max(2, y - next.y - 3.6 * next.s - 3.2 * next.s) : 9 * s;
    const pos3 = new Rand(seed + row * 31 + 11);
    const haze = 0.34 * Math.pow(1 - depthAt(y), 1.6);
    const plots: [number, number][] = [];
    for (const b of rowItems) if (b.kind !== 'church') plots.push([b.x - (b.W / 2) * b.s, b.x + (b.W / 2) * b.s]);
    const inYard = (a: number, c: number): boolean => (yardRow(row) || row === churchRow) && c > CHURCHYARD.x0 && a < CHURCHYARD.x1;
    for (const [g0, g1] of gaps) {
      if (inYard(g0, g1)) continue;
      const end = core < 0.5 ? Math.min(g1, g0 + 60 * s) : g1;
      for (let gx = g0; gx < end - 4 * s; ) {
        const w = Math.min(end - gx, pos3.range(14, 30) * s);
        plots.push([gx, gx + w]);
        gx += w;
      }
    }
    items.push({
      key: y - 0.02,
      sub: 0,
      paint: () => {
        for (const [x0, x1] of plots) if (inView(x0, x1)) gardenPlot(ctx, x0, x1, rowY((x0 + x1) / 2) - 0.2 * s, depth, s, pos3, haze);
      },
    });
    // what the shops set out in front of their doors
    for (const b of rowItems) {
      if (!b.trade || row === 0 || !inView(b.x - 40, b.x + 40)) continue;
      const r = new Rand(b.seed + 77);
      const fy = b.y + 1.4 * b.s;
      const bs = b.s * 0.85;
      if (b.trade === 'post') items.push({ key: b.y + 0.01, sub: -b.x, paint: () => pillarBox(ctx, b.x + (b.W / 2 - 2) * b.s, fy, bs, r) });
      else if (b.trade === 'bakery') items.push({ key: b.y + 0.01, sub: -b.x, paint: () => bike(ctx, b.x - (b.W / 2 - 4) * b.s, fy, bs) });
      else if (b.trade === 'grocer') items.push({ key: b.y + 0.01, sub: -b.x, paint: () => vegCrates(ctx, b.x - (b.W / 2 - 1.5) * b.s, fy, bs, r) });
    }
    // trees in the gardens and gaps, standing where their trunks meet the ground (never behind a roof): few in the old
    // town, more up the hill
    if (row > 0) {
      for (const [g0, g1] of gaps) {
        if (g1 - g0 < 12 * s || !pos.chance(0.3 + 0.55 * (1 - core)) || inYard(g0, g1)) continue;
        const ts = s * pos.range(0.72, 0.95);
        const tx = Math.min(g1 - 8 * ts, g0 + pos.range(6, 14) * ts);
        const ty = rowY(tx) - 2 * s;
        const kindT = pos.pick<'sycamore' | 'pine' | 'thorn'>(['sycamore', 'sycamore', 'pine', 'thorn']);
        const tseed = seed + row * 53 + Math.round(tx);
        if (!inView(tx - 20 * ts, tx + 30 * ts)) continue;
        trees.push({ row, tx, ty, ts, kindT, tseed, key: y - 0.01 });
      }
    }
  }
  // the churchyard in front of the church, down to the terrace below
  if (churchAt) {
    const ch: Bldg = churchAt;
    const yTop = ch.y + 0.6;
    const yardYs = rows.filter((_, i) => yardRow(i)).map((r2) => r2.y);
    const yBot = yardYs.length ? Math.max(...yardYs) - 1 : ch.y + 30;
    const cs = ch.s;
    const r = new Rand(seed + 6002);
    items.push({ key: ch.y + 0.5, sub: 0, paint: () => paintChurchyard(ctx, CHURCHYARD.x0, CHURCHYARD.x1, yTop, yBot, cs, r, ch.haze) });
  }
  // a tree is kept only where its trunk can be seen on the ground: no nearer house stands over its foot (a crown above
  // a roof with no trunk under it reads as a tree growing on the roof)
  for (const t of trees) {
    const hidden = placed.some((p) => p.y > t.ty + 1 && t.tx > p.rect[0] && t.tx < p.rect[2] && t.ty - 3 * t.ts > p.rect[1] && t.ty - 3 * t.ts < p.rect[3]);
    if (hidden) continue;
    items.push({
      key: t.key,
      sub: -t.tx,
      paint: () => {
        paintTree(ctx, t.tx, t.ty, t.ts, new Rand(t.tseed), t.kindT);
        eraseTreeGlow(glow, t.tx, t.ty, t.ts);
      },
    });
  }
  // farmsteads up the track
  farmstead(1262, 357, true, seed + 501, items, ctx, after, glow);
  farmstead(1392, 306, false, seed + 502, items, ctx, after, glow);
  farmstead(1296, 247, true, seed + 503, items, ctx, after, glow);
  // one order for everything: far to near, and in a row right to left
  items.sort((a, b) => a.key - b.key || a.sub - b.sub);
  let n = 0;
  for (const it of items) {
    it.paint();
    if (++n % 6 === 0) await tick();
  }
  void paintStone;
  void backrun;
  // smoke only from the chimneys you can see: not behind the headland, not behind a nearer roof
  for (const { ord: o, c } of chims) {
    if (c.y > 300 && c.x < spurBackX(Math.min(566, c.y)) + 1) continue;
    if (sils.some((s) => s.ord > o && inside(s.poly, c.x, c.y + 0.5))) continue;
    out.chimneys.push(c);
  }
  return out;
}

/* ------------------------------------------------------------------ the towns along the coast */

/** a town along the coast, from the same house painter as home with its own seed and size (world units) */
export interface VillagePlan {
  seed: number;
  /** the harbor front: its ends and its foot (y); the town climbs the combe behind it */
  x0: number;
  x1: number;
  frontY: number;
  /** building scale on the front row (local units to world px), and how many rows climb the slope */
  s: number;
  rows: number;
  /** how the combe narrows as it climbs: each row's ends drawn in by this share of the row's width */
  pinch: number;
  /** its haze (distance), 0 … 0.4 */
  haze: number;
  /** a church up among the houses (the larger town), at this share of the way along */
  church?: number;
}

/**
 * A town on the coast: the harbor front (lofts, a pub on the corner, cottages, a shop), then rows packed close up the
 * combe, each row's roofs over the walls of the one behind, thinning into clumps with gardens and trees toward the
 * top, a church in the larger one. Painted far to near and in a row right to left, as home is.
 */
export function paintVillage(ctx: CanvasRenderingContext2D, p: VillagePlan, view: ViewRect): { chimneys: Chimney[]; panes: Pane[] } {
  const out = { chimneys: [] as Chimney[], panes: [] as Pane[] };
  const items: Item[] = [];
  const vpFor = (x: number): Pt => [x - 760, HORIZON - 30];
  const clump = makeNoise2D(p.seed + 7);
  let y = p.frontY;
  let s = p.s;
  const w = p.x1 - p.x0;
  for (let row = 0; row < p.rows; row++) {
    const pos = new Rand(p.seed + row * 977);
    const t = row / Math.max(1, p.rows - 1);
    const inset = w * p.pinch * Math.pow(t, 1.1) * 0.5;
    // (each row's ends ragged, and thinning out into single cottages and gardens past them: no straight edge)
    const ext = 46 * s * (0.35 + t);
    const rx0 = p.x0 + inset * pos.range(0.6, 1.3) + pos.range(-0.4, 1) * ext * 0.5;
    const rx1 = p.x1 - inset * pos.range(0.7, 1.2) - pos.range(-0.4, 1) * ext * 0.5;
    const ex0 = rx0 - ext;
    const ex1 = rx1 + ext;
    const core = clamp(1.15 - t * 1.1, 0, 1);
    const rowWave = pos.range(0, 6);
    const ry = y;
    const rowY = (xx: number): number => ry + Math.sin(xx * 0.013 + rowWave) * (1.4 + 1.6 * (1 - core)) * s;
    const rowItems: Bldg[] = [];
    let x = (row === 0 ? rx0 : ex0) + pos.range(0, 8) * s;
    while (x < (row === 0 ? rx1 : ex1)) {
      const kind: Kind = row === 0 ? (rowItems.length === 0 ? 'pub' : pos.pick<Kind>(['loft', 'loft', 'cottage', 'house', 'shop', 'cottage'])) : pos.chance(0.55) ? 'cottage' : 'house';
      const lump = clamp((clump(x * 0.02, row * 0.45) - 0.36) / 0.22, 0, 1);
      const endK = row === 0 ? 1 : clamp(Math.min(x - ex0, ex1 - x) / (ext * 1.6), 0.06, 1);
      const keep = row === 0 || pos.chance((core + (1 - core) * lump * 0.8) * endK);
      const sc = s * pos.range(0.95, 1.05);
      const b = makeBldg(kind, 0, y, sc, pos, p.seed + row * 977 + Math.round(x * 13));
      if (row > 0 && pos.chance(0.12 + 0.3 * core) && b.roof !== 'front') {
        b.roof = 'front';
        b.rise = b.W * pos.range(0.3, 0.4);
        b.chim = b.chim.length ? [pos.range(0.3, 0.6)] : [];
      }
      const half = (b.W / 2) * sc;
      b.x = x + half;
      if (b.x + half > (row === 0 ? rx1 : ex1) + 4 * s) break;
      b.y = rowY(b.x) + pos.range(-1.2, 1.2) * s * (row === 0 ? 0 : 1);
      b.haze = p.haze * (0.8 + 0.5 * t);
      b.vp = vpFor(b.x);
      const attached = pos.chance(0.45 + 0.45 * core);
      x = b.x + half + (attached ? -0.6 * s : pos.range(2, 7) * s + (1 - core) * pos.range(0, 24) * s);
      if (!keep) continue;
      rowItems.push(b);
    }
    // the church, a little larger than the houses round it
    if (p.church !== undefined && row === Math.max(2, Math.round(p.rows * 0.55))) {
      const cx = p.x0 + w * p.church;
      for (let i = rowItems.length - 1; i >= 0; i--) if (Math.abs(rowItems[i]!.x - cx) < 40 * s) rowItems.splice(i, 1);
      const ch = makeBldg('house', 0, y, s, new Rand(p.seed + 6001), p.seed + 6001);
      ch.kind = 'church';
      ch.W = 46;
      ch.D = 18;
      ch.storeys = 1;
      ch.roof = 'side';
      ch.rise = 9;
      ch.chim = [];
      ch.lean = 0;
      ch.s = s * 1.3;
      ch.x = cx;
      ch.y = rowY(cx);
      ch.haze = p.haze;
      ch.vp = vpFor(cx);
      rowItems.push(ch);
    }
    rowItems.sort((a, b) => a.x - b.x);
    // gardens behind the row, and trees in its gaps
    const next = y - (row === 0 ? 13 : 10.6 + 5 * (1 - core)) * s * pos.range(0.94, 1.06);
    const depth = Math.max(2, (y - next) - 6 * s);
    const pos3 = new Rand(p.seed + row * 31 + 11);
    const plots: [number, number][] = [];
    let gx = row === 0 ? rx0 : ex0;
    for (const b of rowItems) {
      const bx0 = b.x - (b.W / 2) * b.s;
      if (bx0 - gx > 4 * s) for (let px = gx; px < bx0 - 4 * s; ) {
        const pw = Math.min(bx0 - px, pos3.range(14, 30) * s);
        plots.push([px, px + pw]);
        if (pos.chance(0.35 + 0.4 * (1 - core)) && pw > 12 * s) {
          const tx = px + pw * 0.4;
          const ts = s * pos.range(0.7, 0.9);
          const tseed = p.seed + row * 53 + Math.round(tx);
          const kindT = pos.pick<'sycamore' | 'pine' | 'thorn'>(['sycamore', 'sycamore', 'pine', 'thorn']);
          const ty = rowY(tx) - 2 * s;
          items.push({ key: y - 0.01, sub: -tx, paint: () => paintTree(ctx, tx, ty, ts, new Rand(tseed), kindT) });
        }
        px += pw;
      }
      plots.push([bx0, b.x + (b.W / 2) * b.s]);
      gx = Math.max(gx, b.x + (b.W / 2) * b.s);
    }
    if (row > 0) {
      const haze = p.haze;
      items.push({ key: y - 0.02, sub: 0, paint: () => { for (const [a, c] of plots) gardenPlot(ctx, a, c, rowY((a + c) / 2) - 0.2 * s, depth, s, pos3, haze); } });
    }
    for (const b of rowItems) {
      const hw = (b.W / 2 + 18) * b.s;
      if (b.x + hw < view.x0 - 20 || b.x - hw > view.x1 + 20) continue;
      items.push({
        key: y,
        sub: -b.x,
        paint: () => {
          const o = paintBldg(ctx, b);
          out.chimneys.push(...o.chimneys);
          out.panes.push(...o.panes);
        },
      });
    }
    y = next;
    s *= 0.93;
  }
  items.sort((a, b) => a.key - b.key || a.sub - b.sub);
  for (const it of items) it.paint();
  return out;
}

/** a farmstead on the coast (world units): the farmhouse, its long barn, a walled yard and a windbreak of pines */
export function paintFarm(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number, flip: boolean, haze: number): void {
  const items: Item[] = [];
  const vp: Pt = [x - 760, HORIZON - 30];
  farmstead(x, y, flip, seed, items, ctx, () => {}, null, s, (b) => {
    b.haze = haze;
    b.vp = vp;
  });
  items.sort((a, b) => a.key - b.key || a.sub - b.sub);
  for (const it of items) it.paint();
}
