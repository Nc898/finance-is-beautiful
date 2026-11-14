/**
 * The town: a harbor town that steps down to the water in the combe behind the headland. A row of buildings stands
 * on the harbor-front road along the back of the quay (net lofts with their outside stairs, the pub on the corner, a
 * chandler's shop, cottages), and terraces climb the slope behind it, each row smaller and paler than the one in
 * front (scale by depth), packed together low down and thinning into gardens and fields higher up, with a chapel
 * standing up among them and the lane winding through.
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
import { Rand, clamp } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { HARBOR_FRONT_Y, HORIZON } from './geom';
import { backrun, dab, pen, quad, type Pt } from './art';
import { brush, mix, paintForm } from './boatInk';
import { brushBand, paintStone } from './paintkit';
import { depthAt, pathX, paintTree, spurBackX, type ViewRect } from './terrain';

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
}

export interface TownOut {
  chimneys: Chimney[];
  panes: Pane[];
  front: FrontFacade[];
}

/** what one building leaves behind: its chimney tops, its panes and its silhouette (world polygons) */
interface BOut {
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

type Kind = 'cottage' | 'house' | 'loft' | 'shop' | 'pub' | 'chapel';
type Roof = 'side' | 'front' | 'hip';
type WallKind = 'render' | 'stone' | 'slate' | 'boards';

interface Bldg {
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
}

const SH = 11.5;
/** the vanishing point of the receding ends (on the horizon, out to sea at the left) */
const VP: Pt = [260, HORIZON];

const RENDERS = ['#F2EEE4', '#F4F0E8', '#EDE0BC', '#EBC6B0', '#E4C27E', '#C4D4D8', '#CCDABE', '#F0E6C8', '#E8CFAE', '#DDC394', '#BFCCD8', '#F2EAD6', '#E6B8A0'];
const STONES = ['#B3AA98', '#A8A08E', '#BDB4A0', '#A6A296'];
const SLATES = ['#5B6672', '#646C78', '#545E6A', '#6A6276', '#727A80', '#5E6A66', '#4E5866', '#7A7470'];
const PANTILES = ['#A8573E', '#9C5A44', '#B0664A'];
const DOORS = ['#B4583F', '#2F5A6E', '#C9923A', '#4C6B52', '#7A3F38', '#3F4F66', '#2F3236', '#5E7A86'];
const INK = '#33261C';

/** the building scale (world px per local unit) at a row's base y: about 1.8 on the harbor front, 0.8 up the hill */
export function townScale(y: number): number {
  return 0.78 + 1.0 * Math.pow(clamp((y - 372) / (HARBOR_FRONT_Y - 372), 0, 1), 1.25);
}

/* ------------------------------------------------------------------ the parts */

/** a sash window: the reveal's shadow, the frame, dark glass with the sky in it, the bars, the sill */
function sash(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, trim: string, rnd: Rand, panes: Pane[] | null, b: Bldg, arch = false): void {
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
function stonework(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, rnd: Rand, haze: number): void {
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
  const dl = Math.hypot(VP[0] - wx, VP[1] - wy);
  const ux = (VP[0] - wx) / dl;
  const uy = (VP[1] - wy) / dl;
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
    for (const f of [-0.3, 0.3]) sash(ctx, f * W - 2.8, -H + 4, 5.6, H - 9, b.trim, rnd, out.panes, b, true);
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
  for (const g of [glow.early, glow.late]) {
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

interface Item {
  y: number;
  /** paint order within a row: right to left (a building's lit end is hidden by the one to its left) */
  x: number;
  row: number;
  paint: () => void;
}

/** the town: the plan (deterministic, independent of the screen), then everything in view painted back to front */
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
  let y = HARBOR_FRONT_Y + 1.5;
  let row = 0;
  while (y > 392) {
    const s = townScale(y);
    const pos = new Rand(seed + row * 977);
    const dense = clamp(1 - row * 0.06, 0.38, 1);
    let x = Math.max(1012, spurBackX(Math.min(566, y - 10)) - 14 * s) + (row === 0 ? 0 : pos.range(-10, 20) * s);
    const laneX = pathX(y);
    const rowWave = pos.range(0, 6);
    const ry = y;
    const rowY = (xx: number): number => ry + Math.sin(xx * 0.011 + rowWave) * 2.2 * s + (xx - 1200) * 0.004;
    const rowItems: Bldg[] = [];
    while (x < GEN_X1) {
      // the lane passes between the houses
      const laneHalf = (5 + 4 * s) * s;
      if (x + 12 * s > laneX - laneHalf && x < laneX + laneHalf) {
        x = laneX + laneHalf + pos.range(1, 4) * s;
        continue;
      }
      // the special buildings: the pub on the harbor-front corner, the chapel up the hill
      let kind: Kind;
      if (row === 0 && rowItems.length === 0) kind = 'pub';
      else if (row === 4 && x > 1080 && !rowItems.some((r) => r.kind === 'chapel')) kind = 'chapel';
      else if (row === 0) kind = pos.pick<Kind>(['loft', 'loft', 'cottage', 'house', 'shop', 'cottage', 'house', 'loft']);
      else kind = pos.chance(0.55) ? 'cottage' : 'house';
      if (!pos.chance(kind === 'pub' || kind === 'chapel' ? 1 : dense)) {
        // a garden or a yard instead of a house
        x += pos.range(12, 34) * s;
        continue;
      }
      const sc = s * (kind === 'chapel' ? 1.08 : pos.range(0.95, 1.05));
      const b = makeBldg(kind, 0, y, sc, pos, seed + row * 977 + Math.round(x * 13));
      const half = (b.W / 2) * sc;
      b.x = x + half;
      // stop short of the lane
      if (b.x + half > laneX - laneHalf && b.x - half < laneX + laneHalf) {
        x = laneX + laneHalf + pos.range(1, 4) * s;
        continue;
      }
      b.y = rowY(b.x) + (row === 0 ? 0 : pos.range(-1.6, 1.6) * s);
      rowItems.push(b);
      // attached in a terrace, or an alley (an "ope") between
      const attached = pos.chance(row === 0 ? 0.62 : 0.5 * dense + 0.15);
      x = b.x + half + (attached ? -0.6 * s : pos.range(3, 10) * s + (row > 3 ? pos.range(0, 30) * s * (1 - dense) : 0));
    }
    if (row === 0) {
      for (const b of rowItems) {
        // (the cellar door as paintBldg places it)
        const dw = Math.min(10, b.W * 0.32);
        const x0 = b.x + (b.W / 2 - dw - 3) * b.s;
        const cellar = b.kind === 'loft' ? { x0, x1: x0 + dw * b.s, y: b.y, h: 8.6 * b.s } : undefined;
        out.front.push({ x: b.x, w: b.W * b.s, wall: b.wall, door: b.door, cellar });
      }
    }
    for (const b of rowItems) {
      const hw = (b.W / 2 + 14) * b.s;
      if (!inView(b.x - hw, b.x + hw)) continue;
      items.push({ y, x: b.x, row, paint: () => after(paintBldg(ctx, b)) });
    }
    // the terrace's retaining wall and the gardens' walls along its foot
    if (row > 0 && row < 6) {
      const pos2 = new Rand(seed + row * 31 + 5);
      const wy = y + 2.5 * s;
      items.push({
        y,
        x: -1,
        row,
        paint: () => {
          // the terrace's front wall runs along under each group of houses, not across the gardens
          const segs: [number, number][] = [];
          for (const bb of rowItems.slice().sort((p, q) => p.x - q.x)) {
            const x0 = bb.x - (bb.W / 2 + 4) * bb.s;
            const x1 = bb.x + (bb.W / 2 + 4) * bb.s;
            const last = segs[segs.length - 1];
            if (last && x0 < last[1] + 1.5 * s) last[1] = Math.max(last[1], x1);
            else segs.push([x0, x1]);
          }
          for (const [xa, xb] of segs) {
            if (xb < view.x0 - 20 || xa > view.x1 + 20) continue;
            const line: Pt[] = [];
            for (let u = xa; u <= xb; u += 6) line.push([u, rowY(u) + 2.5 * s]);
            line.push([xb, rowY(xb) + 2.5 * s]);
            brushBand(ctx, line.map(([p, c]) => [p, c + 2.2 * s] as Pt), () => 2.4 * s, '#2E3A2C', 0.3, pos2, { layers: 1 });
            brushBand(ctx, line, () => 2.6 * s, mix('#A8A292', '#C7CCC6', 0.4 * (1 - depthAt(wy))), 0.85, pos2, { layers: 2, amp: 0.02 });
            pen(ctx, line.map(([p, c]) => [p, c + 0.8 * s] as Pt), pos2, { alpha: 0.35, w: 0.3 * s, dash: [2 * s, 3 * s], gap: [0.4, 1.4] });
          }
        },
      });
    }
    // trees and shrubs among the upper houses, and in the combe under the headland
    const nt = row === 0 ? 0 : row < 3 ? 1 : 3;
    for (let k = 0; k < nt; k++) {
      const tx = pos.range(1010, 1700);
      const ty = y + pos.range(-4, 2) * s;
      const kindT = pos.pick<'sycamore' | 'pine' | 'thorn'>(['sycamore', 'sycamore', 'pine', 'thorn']);
      const ts = s * pos.range(0.75, 1.05);
      const tseed = seed + row * 53 + k;
      if (!inView(tx - 20 * ts, tx + 30 * ts) || Math.abs(tx - laneX) < 14 * s) continue;
      items.push({
        y: ty,
        x: tx + 0.5,
        row,
        paint: () => {
          paintTree(ctx, tx, ty, ts, new Rand(tseed), kindT);
          const crown: number[] = [];
          for (let a = 0; a < 12; a++) crown.push(tx + 7 * ts + Math.cos((a / 12) * Math.PI * 2) * 14 * ts, ty - 20 * ts + Math.sin((a / 12) * Math.PI * 2) * 12 * ts);
          eraseGlow(glow, crown);
        },
      });
    }
    y -= 15.6 * s * (row === 0 ? 1.05 : 1) * new Rand(seed + row).range(0.92, 1.08);
    row++;
  }
  // back to front by rows; in a row, right to left; walls after the row's houses
  items.sort((a, b) => b.row - a.row || (a.x === -1 ? 1 : 0) - (b.x === -1 ? 1 : 0) || b.x - a.x);
  let n = 0;
  for (const it of items) {
    it.paint();
    if (++n % 6 === 0) await tick();
  }
  // a few trees in the combe at the foot of the headland's back edge
  for (let k = 0; k < 4; k++) {
    const r = new Rand(seed + 7000 + k);
    const ty = r.range(430, 560);
    const tx = spurBackX(ty) + r.range(2, 18);
    if (tx > view.x1 + 30) continue;
    paintTree(ctx, tx, ty, townScale(ty) * r.range(0.8, 1), r, r.chance(0.5) ? 'sycamore' : 'pine');
  }
  void paintStone;
  // smoke only from the chimneys you can see: not behind the headland, not behind a nearer roof
  for (const { ord: o, c } of chims) {
    if (c.y > 300 && c.x < spurBackX(Math.min(566, c.y)) + 1) continue;
    if (sils.some((s) => s.ord > o && inside(s.poly, c.x, c.y + 0.5))) continue;
    out.chimneys.push(c);
  }
  return out;
}
