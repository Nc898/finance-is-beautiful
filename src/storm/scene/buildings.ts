/**
 * The town on the hill: fisher cottages (gable-end to the sea or long-fronted, whitewash, ochre wash, pale stone, slate
 * or red-oxide roofs, chimneys, windows with glass and sills, plank doors), net sheds along the back of the quay (tarred
 * boards, big painted doors, nets and pots hung outside), hedges and wind-bent trees. Each is painted on its own
 * (washes, grain, a broken sepia contour), stepping up the hill in terraces that avoid the path. Painted once.
 */
import { Rand } from '../../scene/prng';
import { PAINT } from './geom';
import { rgba } from '../../scene/watercolor';
import { block, dab, handLine, lift, pen, quad, shadePlane, wash, type Pt } from './art';
import { brush, flat, mix, paintForm, smoothPoly } from './boatInk';
import { paintStone, brushBand, brushProfile } from './paintkit';
import { ridgeY, shoreX } from './terrain';

export interface Chimney {
  x: number;
  y: number;
  s: number;
}

const WALLS = ['#EAE3D0', '#E3D5B0', '#D9C48A', '#C9C3B0', '#E2B995', '#B9CDBE', '#E9DFB4', '#CBBFAE', '#D69F86', '#F0E8D8', '#C8D3D6', '#DDB470'];
const ROOFS = ['#5A6A78', '#68727E', '#4E5A68', '#706C70', '#6C7A86', '#A5553E', '#9C5A44', '#46505A', '#7E7468', '#8A4A3A'];
const DOORS = ['#B4583F', '#2F5A6E', '#C9923A', '#4C6B52', '#7A3F38', '#3F4F66'];

interface House {
  x: number;
  y: number;
  s: number;
  W: number;
  H: number;
  kind: 'gable' | 'long';
  wall: string;
  roof: string;
  door: string;
}

/** a window: frame, dark glass with a lifted reflection, mullions and a sill */
function windowPane(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: Rand, frame = '#F1E9D3', skew = 0): void {
  const sx = skew * h;
  const frameP = quad([x, y], [x + w, y + sx], [x + w, y + h + sx], [x, y + h]);
  paintForm(ctx, frameP, frame, rnd, { alpha: 0.9, layers: 2, ink: '#33261C', inkA: 0.5, inkW: 0.35, speck: 0, pool: 0.5 });
  const m = Math.max(0.9, w * 0.14);
  const glass = quad([x + m, y + m + sx * 0.1], [x + w - m, y + m + sx * 0.9], [x + w - m, y + h - m + sx * 0.9], [x + m, y + h - m + sx * 0.1]);
  paintForm(ctx, glass, '#3C5260', rnd, { alpha: 0.95, layers: 2, light: '#8EA6B2', shade: '#1D2A36', ink0: true, speck: 0, lightA: 0.4 });
  // the sky on the glass, and the cross of the glazing bars
  brush(ctx, [[x + m + 0.6, y + h - m - 0.6 + sx * 0.1], [x + w - m - 0.6, y + m + 0.6 + sx * 0.9]], Math.max(0.5, w * 0.1), '#D8E4E6', 0.45, 0.8);
  ctx.strokeStyle = rgba(frame, 0.95);
  ctx.lineWidth = Math.max(0.35, w * 0.055);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + m);
  ctx.lineTo(x + w / 2, y + h - m + sx * 0.5);
  ctx.moveTo(x + m, y + h * 0.5 + sx * 0.05);
  ctx.lineTo(x + w - m, y + h * 0.5 + sx * 0.9 * 0.5);
  ctx.stroke();
  // the sill, and a shadow under it
  paintForm(ctx, quad([x - 1, y + h + sx], [x + w + 1, y + h + sx + sx * 0.02], [x + w + 1, y + h + 1.6 + sx], [x - 1, y + h + 1.6]), '#CFC6B0', rnd, { alpha: 0.9, layers: 1, ink: '#33261C', inkA: 0.4, inkW: 0.3, speck: 0, pool: 0.3 });
  dab(ctx, x + w / 2, y + h + 2.8 + sx * 0.5, w * 0.6, 0.9, '#3A3A44', 0.25, rnd, 2);
}

/** a plank door, painted, with a step and a latch */
function plankDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, rnd: Rand, arch = false): void {
  const poly = arch
    ? [x, y + h, x, y + h * 0.3, x + w * 0.2, y + h * 0.08, x + w * 0.5, y, x + w * 0.8, y + h * 0.08, x + w, y + h * 0.3, x + w, y + h]
    : [x, y + h, x, y, x + w, y, x + w, y + h];
  paintForm(ctx, poly, color, rnd, { alpha: 0.95, layers: 3, grain: 5, ink: '#33261C', inkA: 0.55, inkW: 0.4, speck: 10 });
  ctx.strokeStyle = 'rgba(30,22,16,0.42)';
  ctx.lineWidth = 0.28;
  for (let k = 1; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(x + (w * k) / 4, y + h * 0.1);
    ctx.lineTo(x + (w * k) / 4 + rnd.range(-0.2, 0.2), y + h);
    ctx.stroke();
  }
  ctx.fillStyle = '#2A2420';
  ctx.beginPath();
  ctx.arc(x + w * 0.8, y + h * 0.55, 0.7, 0, Math.PI * 2);
  ctx.fill();
  paintForm(ctx, quad([x - 1.5, y + h], [x + w + 1.5, y + h], [x + w + 2, y + h + 2.2], [x - 2, y + h + 2.2]), '#B9B09C', rnd, { alpha: 0.9, layers: 1, ink: '#33261C', inkA: 0.4, inkW: 0.3, speck: 0, pool: 0.3 });
}

/** slate or tile coursing: lines between two opposite edges of a roof quad, each a hand-drawn dash run */
function coursing(ctx: CanvasRenderingContext2D, a0: Pt, a1: Pt, b0: Pt, b1: Pt, n: number, rnd: Rand, color = '#26303C', alpha = 0.32): void {
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p: Pt = [a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t];
    const q: Pt = [a1[0] + (b1[0] - a1[0]) * t, a1[1] + (b1[1] - a1[1]) * t];
    pen(ctx, [p, q], rnd, { color, alpha: alpha * rnd.range(0.6, 1), w: 0.3, dash: [4, 11], gap: [0.8, 3], wob: 0.2 });
  }
}

function chimneyAt(ctx: CanvasRenderingContext2D, x: number, y: number, rnd: Rand, wall: string): void {
  // x,y: the base on the ridge; a stack with a lit front, a shaded side and a cap with a pot
  const w = 6.4;
  const h = 11;
  const front = quad([x - w / 2, y], [x + w / 2, y], [x + w / 2, y - h], [x - w / 2, y - h]);
  paintForm(ctx, front, mix(wall, '#9A8E7C', 0.4), rnd, { alpha: 0.95, layers: 2, grain: 2, ink: '#33261C', inkA: 0.55, inkW: 0.4, speck: 8 });
  const side = quad([x + w / 2, y], [x + w / 2 + 2.4, y - 0.9], [x + w / 2 + 2.4, y - h - 0.9], [x + w / 2, y - h]);
  paintForm(ctx, side, mix(wall, '#3A3848', 0.55), rnd, { alpha: 0.95, layers: 2, ink: '#33261C', inkA: 0.5, inkW: 0.35, speck: 0 });
  paintForm(ctx, quad([x - w / 2 - 0.9, y - h], [x + w / 2 + 3.1, y - h - 0.9], [x + w / 2 + 3.1, y - h - 2.6], [x - w / 2 - 0.9, y - h - 1.7]), '#B3A892', rnd, { alpha: 0.95, layers: 1, ink: '#33261C', inkA: 0.45, inkW: 0.3, speck: 0 });
  paintForm(ctx, quad([x - 1.4, y - h - 1.8], [x + 1.6, y - h - 2.1], [x + 1.4, y - h - 4.6], [x - 1.2, y - h - 4.4]), '#A9573C', rnd, { alpha: 0.95, layers: 1, ink: '#33261C', inkA: 0.45, inkW: 0.3, speck: 0 });
}

/** a fisher's cottage, painted in local units (origin at the bottom centre of its front wall) */
function paintHouse(ctx: CanvasRenderingContext2D, h: House, rnd: Rand, chimneys: Chimney[]): void {
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.scale(h.s, h.s);
  const { W, H } = h;
  const xl = -W / 2;
  const xr = W / 2;
  const yt = -H;
  const shadeWall = mix(h.wall, '#4E4C60', 0.38);
  const roofDark = mix(h.roof, '#1C2430', 0.25);
  // the ground it stands on: a dark contact shadow and the cast shadow to the right
  dab(ctx, 6, 1, W * 0.75, 3.4, '#27302A', 0.42, rnd, 3);
  dab(ctx, W * 0.55, -2, W * 0.4, 4, '#2B3028', 0.26, rnd, 2, -0.2);
  if (h.kind === 'gable') {
    const D = W * 0.95;
    const dx = D * 0.52;
    const dy = -D * 0.2;
    const R = W * rnd.range(0.4, 0.5);
    const A: Pt = [rnd.range(-1.5, 1.5), yt - R];
    const e = 2.6;
    // the side wall (in shade), then the front, then the roof over both
    paintForm(ctx, quad([xr, 0], [xr + dx, dy], [xr + dx, yt + dy], [xr, yt]), shadeWall, rnd, { alpha: 0.95, layers: 3, grain: 4, speck: 18, ink: '#33261C', inkA: 0.5, inkW: 0.45 });
    const front = [xl, 0, xr, 0, xr, yt, A[0], A[1], xl, yt];
    paintForm(ctx, front, h.wall, rnd, { alpha: 0.95, layers: 3, grain: 5, speck: 26, ink: '#33261C', inkA: 0.6, inkW: 0.5, lightA: 0.3 });
    shadePlane(ctx, front, '#FFF6DC', '#4A4258', 0.14, 0.18);
    // weathering: damp at the foot, lichen and a stained line below the eaves
    dab(ctx, 0, -2, W * 0.5, 2.4, '#5C6458', 0.28, rnd, 3);
    dab(ctx, xl + W * 0.2, yt + 3, W * 0.2, 2, '#8D8A6C', 0.22, rnd, 2);
    // roof: the right-hand plane and the barge boards along the gable
    const roofP = quad(A, [xr + e, yt + e * 0.4], [xr + e + dx, yt + e * 0.4 + dy], [A[0] + dx, A[1] + dy]);
    paintForm(ctx, roofP, h.roof, rnd, { alpha: 0.96, layers: 3, grain: 0, speck: 22, ink: '#33261C', inkA: 0.62, inkW: 0.5, lightA: 0.3, shadeA: 0.3 });
    coursing(ctx, A, [A[0] + dx, A[1] + dy], [xr + e, yt + e * 0.4], [xr + e + dx, yt + e * 0.4 + dy], 6, rnd);
    lift(ctx, [[A[0] + 1, A[1] + 1], [A[0] + dx - 1, A[1] + dy + 1]], 0.7, 0.35);
    pen(ctx, [[xl - e, yt + e * 0.4], A, [xr + e, yt + e * 0.4]], rnd, { alpha: 0.65, w: 0.6, dash: [8, 20], gap: [0.4, 1.4] });
    brush(ctx, [[xl - e + 1, yt + e * 0.4 + 0.8], [A[0], A[1] + 1], [xr + e - 1, yt + e * 0.4 + 0.8]], 1.3, roofDark, 0.5, 0.7);
    // the chimney on the ridge
    const cx = A[0] + dx * 0.62;
    const cy = A[1] + dy * 0.62;
    chimneyAt(ctx, cx, cy + 0.6, rnd, h.wall);
    chimneys.push({ x: h.x + (cx + 0.2) * h.s, y: h.y + (cy - 15) * h.s, s: h.s });
    // front: two windows, the door, a small attic light
    const wy = yt + H * 0.2;
    windowPane(ctx, xl + W * 0.12, wy, W * 0.19, H * 0.36, rnd);
    windowPane(ctx, xr - W * 0.12 - W * 0.19, wy, W * 0.19, H * 0.36, rnd);
    plankDoor(ctx, -W * 0.08, -H * 0.62, W * 0.17, H * 0.62, h.door, rnd, rnd.chance(0.4));
    if (rnd.chance(0.7)) windowPane(ctx, A[0] - 2.4, A[1] + R * 0.45, 4.8, 5.4, rnd);
    // a small window on the shaded side, foreshortened
    windowPane(ctx, xr + dx * 0.34, yt + H * 0.18 + dy * 0.34, dx * 0.3, H * 0.34, rnd, '#CFC6B0', dy / dx * 0.4);
  } else {
    // long-fronted: a low wall with a hipped roof along it, a gable end at the right in shade
    const dx = W * 0.2;
    const dy = -W * 0.07;
    const rise = H * rnd.range(0.62, 0.8);
    const e = 3;
    paintForm(ctx, quad([xr, 0], [xr + dx, dy], [xr + dx, yt + dy], [xr, yt]), shadeWall, rnd, { alpha: 0.95, layers: 3, grain: 4, speck: 12, ink: '#33261C', inkA: 0.5, inkW: 0.45 });
    const front = quad([xl, 0], [xr, 0], [xr, yt], [xl, yt]);
    paintForm(ctx, front, h.wall, rnd, { alpha: 0.95, layers: 3, grain: 6, speck: 30, ink: '#33261C', inkA: 0.6, inkW: 0.5, lightA: 0.3 });
    shadePlane(ctx, front, '#FFF6DC', '#4A4258', 0.14, 0.18);
    dab(ctx, 0, -2, W * 0.5, 2.2, '#5C6458', 0.26, rnd, 3);
    // the roof: front slope as a trapezoid, the right hip as a small plane
    const rf = quad([xl - e, yt + e * 0.35], [xr + e, yt + e * 0.35], [xr - W * 0.12, yt - rise], [xl + W * 0.14, yt - rise]);
    const hip = [xr + e, yt + e * 0.35, xr - W * 0.12, yt - rise, xr - W * 0.12 + dx * 0.6, yt - rise + dy * 0.6, xr + e + dx, yt + e * 0.35 + dy];
    paintForm(ctx, hip, mix(h.roof, '#1E2634', 0.2), rnd, { alpha: 0.96, layers: 3, speck: 14, ink: '#33261C', inkA: 0.6, inkW: 0.5 });
    paintForm(ctx, rf, h.roof, rnd, { alpha: 0.96, layers: 3, speck: 26, ink: '#33261C', inkA: 0.62, inkW: 0.5, lightA: 0.3, shadeA: 0.3 });
    coursing(ctx, [xl - e, yt + e * 0.35], [xr + e, yt + e * 0.35], [xl + W * 0.14, yt - rise], [xr - W * 0.12, yt - rise], 6, rnd);
    lift(ctx, [[xl + W * 0.16, yt - rise + 1], [xr - W * 0.14, yt - rise + 1]], 0.7, 0.35);
    brush(ctx, [[xl - e + 1, yt + e * 0.35 + 0.8], [xr + e - 1, yt + e * 0.35 + 0.8]], 1.3, roofDark, 0.5, 0.7);
    const cx = xl + W * rnd.range(0.62, 0.8);
    chimneyAt(ctx, cx, yt - rise * 0.78, rnd, h.wall);
    chimneys.push({ x: h.x + (cx + 0.2) * h.s, y: h.y + (yt - rise * 0.78 - 15) * h.s, s: h.s });
    const wn = Math.max(2, Math.round(W / 22));
    for (let i = 0; i < wn; i++) {
      const wx = xl + W * (0.1 + (0.8 * (i + 0.5)) / wn) - W * 0.07;
      if (i === 1 && wn > 2) plankDoor(ctx, wx + 1, -H * 0.66, W * 0.1, H * 0.66, h.door, rnd);
      else windowPane(ctx, wx, yt + H * 0.2, W * 0.14, H * 0.38, rnd);
    }
  }
  ctx.restore();
}

/** a net shed: tarred boards under a low pitched roof, double doors painted, nets and pots hung outside */
function paintShed(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand, chimneys: Chimney[]): void {
  void chimneys;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const W = rnd.range(50, 66);
  const H = rnd.range(32, 38);
  const xl = -W / 2;
  const xr = W / 2;
  const yt = -H;
  const boards = rnd.pick(['#3F352C', '#4A3D31', '#36302B', '#52433A']);
  const door = rnd.pick(DOORS);
  const D = W * 0.7;
  const dx = D * 0.5;
  const dy = -D * 0.18;
  const R = W * 0.3;
  const A: Pt = [0, yt - R];
  dab(ctx, 6, 1, W * 0.8, 3.6, '#242B26', 0.46, rnd, 3);
  paintForm(ctx, quad([xr, 0], [xr + dx, dy], [xr + dx, yt + dy], [xr, yt]), mix(boards, '#1E2430', 0.3), rnd, { alpha: 0.97, layers: 3, grain: 6, speck: 14, ink: '#201A14', inkA: 0.5, inkW: 0.45 });
  const front = [xl, 0, xr, 0, xr, yt, A[0], A[1], xl, yt];
  paintForm(ctx, front, boards, rnd, { alpha: 0.97, layers: 3, grain: 6, speck: 30, ink: '#201A14', inkA: 0.6, inkW: 0.5, light: '#9A7C5E', lightA: 0.28 });
  // vertical boards
  ctx.strokeStyle = 'rgba(20,14,10,0.5)';
  ctx.lineWidth = 0.35;
  for (let bx = xl + 3; bx < xr; bx += rnd.range(3, 4.4)) {
    const top = bx / (W / 2) < 0 ? yt - (R * (bx - xl)) / (W / 2) * 0.98 : yt - R * (1 - bx / (W / 2)) * 0.98 - 0;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx + rnd.range(-0.15, 0.15), Math.max(top, yt - R) + 1);
    ctx.stroke();
  }
  // the roof: a dark felt plane to the right with a lit ridge
  const e = 2.4;
  const roofP = quad(A, [xr + e, yt + 1], [xr + e + dx, yt + 1 + dy], [A[0] + dx, A[1] + dy]);
  paintForm(ctx, roofP, rnd.pick(['#3C4650', '#4B4A4C', '#5A4A42']), rnd, { alpha: 0.97, layers: 3, speck: 16, ink: '#201A14', inkA: 0.6, inkW: 0.5, lightA: 0.3 });
  coursing(ctx, A, [A[0] + dx, A[1] + dy], [xr + e, yt + 1], [xr + e + dx, yt + 1 + dy], 5, rnd, '#10161E', 0.35);
  pen(ctx, [[xl - e, yt + 1], A, [xr + e, yt + 1]], rnd, { alpha: 0.7, w: 0.6, dash: [8, 20], gap: [0.4, 1.4] });
  // double doors, painted, one ajar on a dark inside
  const dw = W * 0.34;
  const dh = H * 0.82;
  paintForm(ctx, quad([-dw / 2, 0], [dw / 2, 0], [dw / 2, -dh], [-dw / 2, -dh]), '#17110D', rnd, { alpha: 0.95, layers: 2, ink: '#201A14', inkA: 0.5, inkW: 0.4, speck: 0 });
  paintForm(ctx, quad([-dw / 2, 0], [-dw * 0.04, -0.6], [-dw * 0.04, -dh + 0.6], [-dw / 2, -dh]), door, rnd, { alpha: 0.96, layers: 3, grain: 4, ink: '#201A14', inkA: 0.55, inkW: 0.4, speck: 8 });
  paintForm(ctx, quad([dw * 0.04, -0.6], [dw / 2, 0], [dw / 2, -dh], [dw * 0.04, -dh + 0.6]), door, rnd, { alpha: 0.96, layers: 3, grain: 4, ink: '#201A14', inkA: 0.55, inkW: 0.4, speck: 8 });
  pen(ctx, [[-dw * 0.46, -dh * 0.2], [-dw * 0.06, -dh * 0.8]], rnd, { alpha: 0.4, w: 0.3 });
  pen(ctx, [[dw * 0.06, -dh * 0.2], [dw * 0.46, -dh * 0.8]], rnd, { alpha: 0.4, w: 0.3 });
  // a net hung on poles to the left: a draped wash of brown-green with knotted lines
  const nx = xl - 9;
  ctx.strokeStyle = 'rgba(60,44,30,0.8)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(nx, 1);
  ctx.lineTo(nx, -H * 1.05);
  ctx.moveTo(nx + 14, 1);
  ctx.lineTo(nx + 14, -H * 1.0);
  ctx.moveTo(nx - 1, -H * 1.02);
  ctx.lineTo(nx + 15, -H * 0.98);
  ctx.stroke();
  const netP: number[] = [];
  const sag = (t: number) => Math.sin(Math.PI * t) * 3;
  for (let k = 0; k <= 8; k++) netP.push(nx + 0.5 + (13 * k) / 8, -H * 1.0 + sag(k / 8) * 0.5);
  for (let k = 8; k >= 0; k--) netP.push(nx + 0.5 + (13 * k) / 8 + rnd.range(-0.6, 0.6), -H * (0.42 + rnd.range(0, 0.12)) + sag(k / 8) * 2);
  wash(ctx, netP, '#6E6A4A', 0.5, rnd, 3, 0.03);
  ctx.strokeStyle = 'rgba(40,36,24,0.4)';
  ctx.lineWidth = 0.25;
  for (let k = 0; k < 9; k++) {
    ctx.beginPath();
    ctx.moveTo(nx + 1 + k * 1.5, -H * 0.98);
    ctx.lineTo(nx + 1 + k * 1.5 + rnd.range(-1, 1), -H * 0.5);
    ctx.stroke();
  }
  for (let k = 0; k < 6; k++) {
    ctx.beginPath();
    ctx.moveTo(nx + 1, -H * (0.55 + k * 0.08));
    ctx.lineTo(nx + 13, -H * (0.55 + k * 0.08) + rnd.range(-1, 1));
    ctx.stroke();
  }
  // corks floating on the net's edge, lobster pots stacked at the right
  for (let k = 0; k < 5; k++) dab(ctx, nx + 2 + k * 2.6, -H * 0.5 + sag(k / 4) * 1.6, 0.9, 0.7, '#D8B25A', 0.9, rnd, 1);
  for (let k = 0; k < 2; k++) {
    const px = xr + 6 + k * 9;
    const py = -k * 6;
    paintForm(ctx, [px, py, px + 8, py, px + 8, py - 6, px, py - 6], '#8A6A44', rnd, { alpha: 0.8, layers: 2, ink: '#201A14', inkA: 0.5, inkW: 0.3, speck: 4 });
    pen(ctx, [[px + 1, py - 1], [px + 7, py - 5]], rnd, { alpha: 0.4, w: 0.25 });
    pen(ctx, [[px + 7, py - 1], [px + 1, py - 5]], rnd, { alpha: 0.4, w: 0.25 });
  }
  ctx.restore();
}

/** a wind-bent hawthorn or small pine: a leaning trunk and foliage streaming to the right */
function paintTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand, pine: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const lean = rnd.range(0.2, 0.5);
  const hh = rnd.range(26, 40);
  dab(ctx, 4, 1, 12, 2.4, '#27302A', 0.4, rnd, 3);
  const trunk: Pt[] = [[0, 0], [lean * 3, -hh * 0.4], [lean * 9, -hh * 0.75], [lean * 15, -hh]];
  const t = smoothPoly(trunk, 5, false);
  const tp: Pt[] = [];
  for (let i = 0; i < t.length; i += 2) tp.push([t[i]!, t[i + 1]!]);
  brushBand(ctx, tp, (u) => 3.4 * (1 - u * 0.7) + 0.5, '#5A4634', 0.92, rnd, { layers: 2, bristles: 4, bristleAlpha: 0.4 });
  brush(ctx, tp.map(([a, b]) => [a - 0.8, b] as Pt), 0.8, '#C9AE8A', 0.4, 0.8);
  const cols = pine ? ['#3C5638', '#4C6A44', '#2F4630'] : ['#B8682F', '#C98A3A', '#8F5A2E', '#A5502E'];
  const n = pine ? 7 : 9;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const bx = lean * (3 + 12 * u) + rnd.range(-3, 3) + 4 * u;
    const by = -hh * (0.35 + 0.65 * u);
    const rx = (pine ? 9 : 10) * (1 - u * 0.5) * rnd.range(0.8, 1.2);
    const ry = (pine ? 4.5 : 6) * rnd.range(0.7, 1.1);
    dab(ctx, bx + 3, by, rx * 1.4, ry, rnd.pick(cols), 0.62, rnd, 4, rnd.range(-0.2, 0.1));
    dab(ctx, bx - 1, by - ry * 0.4, rx * 0.8, ry * 0.5, mix(rnd.pick(cols), '#FFF0C8', 0.35), 0.5, rnd, 3);
  }
  ctx.restore();
}

export async function paintTown(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>, pathPts: Pt[]): Promise<Chimney[]> {
  const chimneys: Chimney[] = [];
  const onPath = (x: number, y: number, r: number): boolean => pathPts.some(([px, py]) => Math.abs(py - y) < 24 && Math.abs(px - x) < r);
  const houses: House[] = [];
  const rows = [500, 452, 404, 358, 316, 276, 240, 206, 176];
  for (let r = 0; r < rows.length; r++) {
    const y = rows[r]!;
    const s = 0.66 + ((y - 170) / 340) * 0.62;
    let x = Math.max(shoreX(y) + 30 * s + rnd.range(0, 26), 760);
    while (x < PAINT.x1 - 20) {
      const kind: 'gable' | 'long' = rnd.chance(0.55) ? 'gable' : 'long';
      const W = kind === 'gable' ? rnd.range(30, 40) : rnd.range(46, 62);
      const H = rnd.range(24, 32);
      // keep below the ridge: a house stands on its terrace, never above the skyline
      const top = y - (H + W * 0.5) * s - 10;
      if (top > ridgeY(x) + 4 && !onPath(x, y, 38 * s) && rnd.chance(0.82)) {
        houses.push({ x, y: y + rnd.range(-6, 6), s: s * rnd.range(0.94, 1.08), W, H, kind, wall: rnd.pick(WALLS), roof: rnd.pick(ROOFS), door: rnd.pick(DOORS) });
      }
      // some cottages share a wall with the next, stepping down the lane
      if (kind === 'long' && rnd.chance(0.35) && x + W * s * 2 < PAINT.x1) {
        const W2 = rnd.range(30, 44);
        const H2 = H + rnd.range(-5, 3);
        const x2 = x + (W / 2 + W2 / 2 - 1) * s;
        if (!onPath(x2, y, 38 * s)) houses.push({ x: x2, y: y + rnd.range(-3, 3), s, W: W2, H: H2, kind: 'gable', wall: rnd.pick(WALLS), roof: rnd.pick(ROOFS), door: rnd.pick(DOORS) });
        x += (W2 - 2) * s;
      }
      x += (W + rnd.range(26, 90)) * s;
    }
  }
  // the net sheds along the back of the quay, larger (nearer)
  const sheds: { x: number; y: number; s: number }[] = [];
  for (let x = 1100; x < PAINT.x1 - 40; x += rnd.range(110, 150)) if (!onPath(x, 600, 50)) sheds.push({ x, y: 596 + rnd.range(-4, 4), s: rnd.range(1.15, 1.35) });
  // paint far to near
  const all: { y: number; paint: () => void }[] = [];
  for (const h of houses) all.push({ y: h.y, paint: () => paintHouse(ctx, h, rnd, chimneys) });
  for (const sh of sheds) all.push({ y: sh.y, paint: () => paintShed(ctx, sh.x, sh.y, sh.s, rnd, chimneys) });
  // wind-bent trees and low hedges among them
  for (let i = 0; i < 16; i++) {
    const y = rnd.range(230, 560);
    const x = rnd.range(shoreX(y) + 40, PAINT.x1 - 100);
    if (onPath(x, y, 26) || y < ridgeY(x) + 30) continue;
    const s = 0.55 + ((y - 170) / 340) * 0.6;
    const pine = rnd.chance(0.35);
    all.push({ y: y + 4, paint: () => paintTree(ctx, x, y, s, rnd, pine) });
  }
  all.sort((a, b) => a.y - b.y);
  let n = 0;
  for (const it of all) {
    it.paint();
    if (++n % 3 === 0) await tick();
  }
  // low drystone garden walls and the odd stone along the lanes, over the terraces
  for (const h of houses) {
    if (rnd.chance(0.55)) {
      const wy = h.y + 3;
      const wx0 = h.x - (h.W * 0.6 + rnd.range(0, 14)) * h.s;
      const wx1 = h.x + (h.W * 0.6 + rnd.range(0, 18)) * h.s;
      const line: Pt[] = [];
      for (let x = wx0; x <= wx1; x += 8) line.push([x, wy + rnd.range(-0.5, 0.5)]);
      brushBand(ctx, line, brushProfile(3.4 * h.s, 0.2), '#A9A08C', 0.78, rnd, { layers: 2, bristles: 3 });
      for (let x = wx0 + 2; x < wx1; x += rnd.range(3.4, 6)) paintStone(ctx, x, wy + rnd.range(-0.6, 0.8), rnd.range(1.1, 1.8) * h.s, rnd, { alpha: 0.7 });
      pen(ctx, line.map(([a, b]) => [a, b - 1.6 * h.s] as Pt), rnd, { alpha: 0.4, w: 0.4, dash: [3, 9] });
    }
  }
  return chimneys;
}

export { block, flat, handLine };
