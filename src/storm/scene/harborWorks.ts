/**
 * A destination harbor's works, seen from the sea (world units; harbors.ts places them): the harbor front's quay
 * under the houses and its sea wall with steps down into the basin; the slipway running down the basin's west side
 * with a boat drawn up; boats moored in the basin, their masts and furled sails over the breakwater; the breakwater
 * of dressed stone bowing out from the west, its parapet, rings and ladder, curving to a round head where the light
 * stands; across the mouth a short east arm of rock and rough blocks; foam at every foot; and the harbor's name on a
 * painted board on the quay, readable at the closest framing.
 */
import { Rand } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { dab, pen, quad, type Pt } from './art';
import { brush, mix, paintForm } from './boatInk';
import { brushBand, paintStone } from './paintkit';
import { paintLighthouse } from './mole';
import { courses, nameBoard, type HarborGeom } from './harbors';

const HULLS = ['#7A3A2E', '#3E5A6A', '#D8C27A', '#E8E2D0', '#4A5A3A', '#2E3A44', '#A8452E'];

/** the quay along the harbor front and its sea wall down into the basin, with a flight of steps */
function harborFront(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): void {
  const qx0 = h.x0 + 4;
  const qx1 = h.x1 - 30;
  const faceB = h.quayY + 7;
  // the quay: granite flags, lit, a gutter of shade along the houses' feet
  paintForm(ctx, [qx0 - 6, h.frontY - 1, qx1 + 6, h.frontY - 1, qx1 + 2, h.quayY, qx0 - 2, h.quayY], '#A29E92', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 30, ink: '#2F2A22', inkA: 0.25, inkW: 0.3, light: '#EDE6D2', shade: '#5A6066' });
  for (let x = qx0; x < qx1; x += rnd.range(4, 10)) {
    pen(ctx, [[x, h.frontY + rnd.range(1, 3)], [x + rnd.range(3, 8), h.frontY + rnd.range(4, 12)]], rnd, { color: '#6E7274', alpha: 0.18, w: 0.3 });
  }
  brush(ctx, [[qx0, h.frontY + 0.8], [qx1, h.frontY + 0.8]], 2, '#2A3036', 0.3, 0.3);
  // the sea wall into the basin: courses, wetter toward the water, a lit coping
  courses(ctx, qx0, qx1, h.quayY + 0.5, faceB, 2, rnd, [5, 11]);
  brushBand(ctx, [[qx0, h.quayY], [qx1, h.quayY]], () => 1.4, '#DCD5C2', 0.9, rnd, { layers: 2 });
  ctx.fillStyle = rgba('#24343C', 0.3);
  ctx.fillRect(qx0, faceB - 2, qx1 - qx0, 2.5);
  // steps down the wall (a flight running diagonally), and an iron ladder
  for (const sx of [qx0 + (qx1 - qx0) * rnd.range(0.25, 0.4), qx0 + (qx1 - qx0) * rnd.range(0.62, 0.8)]) {
    for (let k = 0; k < 5; k++) {
      const y = h.quayY + 1 + k * 1.3;
      brush(ctx, [[sx + k * 2.2, y], [sx + k * 2.2 + 5, y]], 1.1, '#D8D0BC', 0.85, 0.3);
      brush(ctx, [[sx + k * 2.2, y + 0.9], [sx + k * 2.2 + 5, y + 0.9]], 0.5, '#2A2C2E', 0.5, 0.3);
    }
  }
  const lx = qx0 + (qx1 - qx0) * rnd.range(0.45, 0.55);
  for (const dx of [0, 2.6]) brush(ctx, [[lx + dx, h.quayY], [lx + dx, faceB + 2]], 0.45, '#2A2C2E', 0.85, 0.95);
  // things on the quay: pots, boxes, a coil of rope, nets drying, a few people in their colours
  for (let k = 0; k < (h.big ? 12 : 8); k++) {
    const px = rnd.range(qx0 + 8, qx1 - 8);
    const py = h.quayY - rnd.range(1.5, 9);
    const c = rnd.pick(['#8A6A46', '#6E5A44', '#B4583F', '#3E4A52', '#C9A24A', '#5A4A3A']);
    const w = rnd.range(1.6, 3);
    paintForm(ctx, quad([px - w, py], [px + w, py], [px + w * 0.9, py - w * 1.1], [px - w * 0.9, py - w * 1.1]), c, rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: '#24201C', inkA: 0.5, inkW: 0.25 });
  }
  for (let k = 0; k < (h.big ? 4 : 2); k++) {
    const px = rnd.range(qx0 + 10, qx1 - 10);
    const py = h.quayY - rnd.range(2, 8);
    brush(ctx, [[px, py], [px, py - 4.6]], 1.3, rnd.pick(['#2E3A4A', '#5A4A3A', '#3A4A3A']), 0.9, 0.9);
    dab(ctx, px, py - 5.4, 0.9, 0.9, rnd.pick(['#E8C070', '#C8A060', '#3A3028']), 0.9, rnd, 1);
    dab(ctx, px, py - 3, 1, 1.2, rnd.pick(['#D8A43A', '#B4583F', '#3E5A6A']), 0.85, rnd, 1);
  }
}

/** the slipway down the basin's west side, its setts and wet foot, a punt drawn up on it */
function slipway(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): void {
  const a: Pt = [h.x0 + 10, h.quayY + 1];
  const b: Pt = [h.x0 - 12, h.wallTop + 1];
  const poly = [a[0] - 4, a[1], a[0] + 10, a[1], b[0] + 16, b[1], b[0] - 2, b[1]];
  paintForm(ctx, poly, '#8E8A80', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 20, ink: '#2F2A22', inkA: 0.4, inkW: 0.35, light: '#E2DACA', shade: '#3A4248' });
  for (let u = 0.1; u < 1; u += 0.12) {
    const y = a[1] + (b[1] - a[1]) * u;
    const x = a[0] + (b[0] - a[0]) * u;
    pen(ctx, [[x - 3, y], [x + 11, y]], rnd, { color: '#3A3A36', alpha: 0.3, w: 0.3, dash: [3, 2], gap: [0.5, 1] });
  }
  dab(ctx, b[0] + 7, b[1] - 2, 10, 2, '#2E3E44', 0.45, rnd, 2);
  // a punt drawn up, its bow up the slip
  const px = a[0] + (b[0] - a[0]) * 0.5 + 4;
  const py = a[1] + (b[1] - a[1]) * 0.5;
  paintForm(ctx, [px - 7, py - 2.4, px + 5, py - 4.6, px + 6, py - 2, px - 6, py + 0.8], rnd.pick(HULLS), rnd, { alpha: 0.96, layers: 2, lite: true, speck: 2, ink: '#1C1814', inkA: 0.55, inkW: 0.3 });
}

/** boats moored in the basin: hulls lying to the wall, masts and furled sails standing over the breakwater */
function moored(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): void {
  const n = h.big ? 6 : 3;
  const x0 = h.x0 + 26;
  const x1 = h.head - 22;
  for (let k = 0; k < n; k++) {
    const bx = x0 + ((x1 - x0) * (k + rnd.range(0.2, 0.8))) / n;
    const by = h.quayY + 13 + rnd.range(0, 6);
    const L = rnd.range(14, 24);
    const c = rnd.pick(HULLS);
    dab(ctx, bx + 1, by + 1.4, L * 0.6, 1.2, '#22343E', 0.35, rnd, 2);
    const hull = [bx - L / 2, by - 4.2, bx - L * 0.1, by - 3.6, bx + L / 2, by - 5, bx + L / 2 - 2.6, by, bx - L / 2 + 2, by];
    paintForm(ctx, hull, c, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 3, ink: '#1C1814', inkA: 0.6, inkW: 0.32, light: mix(c, '#FFF6E0', 0.5), shade: '#1C1814' });
    brush(ctx, [[bx - L / 2 + 1, by - 3.6], [bx + L / 2 - 1, by - 4.4]], 0.5, '#F2EAD6', 0.55, 0.4);
    // the mast, a furled sail along the boom, a stay
    const mh = L * rnd.range(1.4, 1.9);
    const mx = bx - L * 0.12;
    brush(ctx, [[mx, by - 4], [mx + 0.4, by - 4 - mh]], 0.6, '#3A3028', 0.9, 0.95);
    brush(ctx, [[mx, by - 9], [mx + L * 0.42, by - 7.5]], 1.6, rnd.pick(['#C9B48A', '#A86A48', '#D8CCB0']), 0.9, 0.6);
    pen(ctx, [[mx + 0.4, by - 4 - mh], [bx + L / 2 - 1, by - 5]], rnd, { color: '#3A3028', alpha: 0.35, w: 0.22 });
    pen(ctx, [[mx + 0.4, by - 4 - mh], [bx - L / 2 + 1, by - 4.2]], rnd, { color: '#3A3028', alpha: 0.3, w: 0.22 });
  }
}
/** the breakwater: bowing out from the west, parapet, face in courses, rings and a ladder, boulders at its root */
function breakwater(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): void {
  const a = h.bw0;
  const b = h.head;
  const bow = (x: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, (x - a) / (b - a)))) * 1.6;
  const top = (x: number): number => h.wallTop - bow(x);
  const par = (x: number): number => top(x) - 5;
  const foot = h.wallFoot;
  // the parapet and the face, slice by slice along the bow
  for (let x = a; x < b; x += 14) {
    const xb = Math.min(b, x + 14);
    const m = (x + xb) / 2;
    ctx.fillStyle = rgba('#A8A598', 0.96);
    tracePoly(ctx, [x, par(x), xb, par(xb), xb, foot + 1, x, foot + 1]);
    ctx.fill();
    courses(ctx, x, xb, par(m), top(m), 1, rnd, [5, 9]);
    courses(ctx, x, xb, top(m), foot + 1, 3, rnd, [7, 15]);
  }
  const line = (f: (x: number) => number, d = 0): Pt[] => {
    const out: Pt[] = [];
    for (let x = a; x <= b; x += 8) out.push([x, f(x) + d]);
    return out;
  };
  brushBand(ctx, line(par), () => 1.6, '#DCD5C2', 0.9, rnd, { layers: 2 });
  brushBand(ctx, line(top, 1), () => 1.2, '#2A3038', 0.32, rnd, { layers: 2 });
  pen(ctx, line(par, -0.3), rnd, { color: '#2F2A22', alpha: 0.45, w: 0.35, dash: [10, 4], gap: [0.5, 2] });
  ctx.fillStyle = rgba('#2C4450', 0.3);
  ctx.fillRect(a, foot - 4, b - a, 5);
  for (let x = a; x < b; x += rnd.range(4, 10)) dab(ctx, x, foot - 1, rnd.range(3, 7), rnd.range(0.8, 1.6), rnd.pick(['#4F5A3A', '#5E6B3C', '#6B5A36']), 0.55, rnd, 3);
  for (let x = a + rnd.range(20, 40); x < b - 20; x += rnd.range(30, 60)) {
    ctx.strokeStyle = rgba('#2A2C2E', 0.7);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.arc(x, top(x) + 4, 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  const lx = a + (b - a) * rnd.range(0.55, 0.7);
  for (const dx of [0, 2.8]) brush(ctx, [[lx + dx, par(lx)], [lx + dx, foot + 1]], 0.5, '#2A2C2E', 0.85, 0.95);
  for (let y = par(lx) + 2; y < foot; y += 2.6) brush(ctx, [[lx, y], [lx + 2.8, y]], 0.4, '#2A2C2E', 0.8, 0.5);
  for (let k = 0; k < 9; k++) paintStone(ctx, a - 4 + rnd.range(-10, 6), foot - rnd.range(0, 9), rnd.range(3, 6), rnd, { alpha: 0.96 });
}

/** the round head: a drum of stone whose courses wrap round it, the light on top */
function head(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): { lampX: number; lampY: number } {
  const R = h.big ? 15 : 12;
  const hx = h.head - R * 0.4;
  const top = h.wallTop - 2;
  const foot = h.wallFoot + 1;
  const drum: number[] = [];
  for (let k = 0; k <= 16; k++) {
    const t = Math.PI + (k / 16) * Math.PI;
    drum.push(hx + Math.cos(t) * R, top + Math.sin(t) * 2.4);
  }
  for (let k = 0; k <= 16; k++) {
    const t = (k / 16) * Math.PI;
    drum.push(hx + Math.cos(t) * R, foot + Math.sin(t) * 2.4);
  }
  paintForm(ctx, drum, '#8E9094', rnd, { alpha: 0.97, layers: 2, grain: 0, speck: 14, ink: '#2F2A22', inkA: 0.45, inkW: 0.4, light: '#E8E1D0', shade: '#2E3640', lightA: 0.3, shadeA: 0.45 });
  // the courses wrap round: arcs, the joints closer together toward its sides
  for (let c = 1; c < 4; c++) {
    const y = top + ((foot - top) * c) / 4;
    const arc: Pt[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * Math.PI;
      arc.push([hx - Math.cos(t) * R, y + Math.sin(t) * 2.4]);
    }
    pen(ctx, arc, rnd, { color: '#2A2C30', alpha: 0.4, w: 0.3 });
    for (let k = 1; k < 7; k++) {
      const t = (k / 7) * Math.PI + (c % 2) * 0.2;
      const jx = hx - Math.cos(t) * R;
      const jy = y + Math.sin(t) * 2.4;
      pen(ctx, [[jx, jy - (foot - top) / 4 + 0.6], [jx, jy]], rnd, { color: '#2A2C30', alpha: 0.3, w: 0.25 });
    }
  }
  dab(ctx, hx + R * 0.5, (top + foot) / 2, R * 0.5, (foot - top) * 0.5, '#1E262E', 0.3, rnd, 2);
  brushBand(ctx, [[hx - R, top], [hx, top - 2.4], [hx + R, top]], () => 1.4, '#DCD5C2', 0.85, rnd, { layers: 2 });
  const H = h.big ? 120 : 74;
  const W = h.big ? 30 : 22;
  return paintLighthouse(ctx, rnd, { x: hx, baseY: top - 1, height: H, baseW: W });
}

/** the east arm across the mouth: rock and rough blocks, a low wall along it */
function eastArm(ctx: CanvasRenderingContext2D, h: HarborGeom, rnd: Rand): void {
  const at = h.wallTop + 3;
  const foot = h.wallFoot;
  paintForm(ctx, [h.arm0, at - 1, h.arm0 + 10, at - 3, h.arm1 - 6, at - 4, h.arm1 + 8, foot + 1, h.arm0, foot + 1], '#7E807C', rnd, { alpha: 0.96, layers: 2, speck: 10, ink: '#24221E', inkA: 0.4, inkW: 0.35, light: '#D0CAB8', shade: '#22282C' });
  courses(ctx, h.arm0 + 2, h.arm1 - 8, at - 2, foot, 2, rnd, [6, 12]);
  for (let k = 0; k < 10; k++) paintStone(ctx, h.arm0 + rnd.range(0, h.arm1 - h.arm0 + 12), foot - rnd.range(0, 8), rnd.range(3, 6.5), rnd, { alpha: 0.96, wet: true });
}

/** foam at the walls' feet, broken */
function foam(ctx: CanvasRenderingContext2D, a: number, b: number, y: number, rnd: Rand): void {
  for (let x = a; x < b; ) {
    const len = rnd.range(8, 30);
    const seg: Pt[] = [];
    for (let xx = x; xx <= Math.min(b, x + len); xx += 4) seg.push([xx, y + 1.2 + Math.sin(xx * 0.2) * 0.4]);
    if (seg.length > 1) brushBand(ctx, seg, (t) => 0.5 + 1.4 * Math.sin(Math.PI * t), '#F2F5F0', 0.55, rnd, { layers: 2, bristles: 2, amp: 0.08 });
    x += len + rnd.range(3, 14);
  }
}

/**
 * A destination harbor's works, back to front, in parts (each its own mark, so a tile paints them a slice at a time).
 * Each part has its own seed, so painting any one again gives the same strokes; the head's sets `lamp` (its lantern).
 */
export function worksParts(h: HarborGeom, i: number): ((ctx: CanvasRenderingContext2D) => void)[] {
  const rn = (k: number): Rand => new Rand(7300 + i * 31 + k * 977);
  return [
    (ctx) => harborFront(ctx, h, rn(1)),
    (ctx) => {
      const r = rn(2);
      slipway(ctx, h, r);
      moored(ctx, h, r);
    },
    (ctx) => breakwater(ctx, h, rn(3)),
    (ctx) => {
      const r = rn(4);
      h.lamp = head(ctx, h, r);
      eastArm(ctx, h, r);
    },
    (ctx) => {
      const r = rn(5);
      foam(ctx, h.bw0 - 10, h.head + 6, h.wallFoot, r);
      foam(ctx, h.arm0, h.arm1 + 10, h.wallFoot, r);
      // the harbor's name on a painted board on the quay by the slipway (clear of the buoys' boards)
      nameBoard(ctx, h.x0 + (h.big ? 64 : 56), h.quayY - 1, h.label, new Rand(7400 + i), h.big ? 13 : 12);
    },
  ];
}

/**
 * Home's basin (harbor frame, painted with the quay): boats moored inside the breakwater, their masts and furled
 * sails standing against the harbor front; the slipway down the shoulder's slanted foot on the basin's east side, a
 * boat drawn up on it; rock and weed along that foot to the mouth.
 */
export function paintHomeBasin(ctx: CanvasRenderingContext2D, basin: { x0: number; x1: number; backY: number }, waterY: number, rnd: Rand): void {
  // the slipway down the slanted east side
  const a: Pt = [basin.x1 - 96, basin.backY + 2];
  const b: Pt = [basin.x1 - 18, waterY - 6];
  const poly = [a[0] - 2, a[1] - 2, a[0] + 16, a[1] - 3, b[0] + 18, b[1], b[0] - 6, b[1] + 2];
  paintForm(ctx, poly, '#8E8A80', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 30, ink: '#2F2A22', inkA: 0.45, inkW: 0.4, light: '#E2DACA', shade: '#3A4248' });
  for (let u = 0.08; u < 1; u += 0.07) {
    const x = a[0] + (b[0] - a[0]) * u;
    const y = a[1] + (b[1] - a[1]) * u;
    pen(ctx, [[x - 1, y], [x + 16, y - 0.4]], rnd, { color: '#3A3A36', alpha: 0.3, w: 0.35, dash: [4, 3], gap: [0.5, 1] });
  }
  dab(ctx, b[0] + 6, b[1] - 1, 18, 3, '#2E3E44', 0.45, rnd, 2);
  const px = a[0] + (b[0] - a[0]) * 0.42 + 6;
  const py = a[1] + (b[1] - a[1]) * 0.42;
  paintForm(ctx, [px - 13, py - 3, px + 9, py - 8, px + 11, py - 3.5, px - 10, py + 1.5], '#3E5A6A', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 3, ink: '#1C1814', inkA: 0.55, inkW: 0.4 });
  brush(ctx, [[px - 11, py - 2.6], [px + 9, py - 7]], 0.9, '#E8E2D0', 0.7, 0.6);
  // weed and rock along the slanted foot
  for (let u = 0; u < 1; u += 0.08) {
    const x = a[0] + 14 + (b[0] + 16 - a[0] - 14) * u;
    const y = a[1] + (b[1] - a[1]) * u + 2;
    paintStone(ctx, x + rnd.range(0, 6), y + rnd.range(-1, 2), rnd.range(2.5, 5), rnd, { alpha: 0.95, wet: true });
  }
  // the moored boats, larger than a far town's (home is painted at its approved size)
  const n = 5;
  for (let k = 0; k < n; k++) {
    const bx = basin.x0 + 24 + ((basin.x1 - 140 - basin.x0) * (k + rnd.range(0.15, 0.85))) / n;
    const by = basin.backY + 30 + rnd.range(0, 34);
    const L = rnd.range(26, 40);
    const c = rnd.pick(HULLS);
    dab(ctx, bx + 2, by + 2, L * 0.6, 2, '#22343E', 0.35, rnd, 2);
    const hull = [bx - L / 2, by - 7, bx - L * 0.1, by - 6, bx + L / 2, by - 8.5, bx + L / 2 - 4, by, bx - L / 2 + 3, by];
    paintForm(ctx, hull, c, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 6, ink: '#1C1814', inkA: 0.6, inkW: 0.45, light: mix(c, '#FFF6E0', 0.5), shade: '#1C1814' });
    brush(ctx, [[bx - L / 2 + 2, by - 6.2], [bx + L / 2 - 2, by - 7.6]], 0.8, '#F2EAD6', 0.55, 0.4);
    const mh = L * rnd.range(1.3, 1.7);
    const mx = bx - L * 0.12;
    brush(ctx, [[mx, by - 7], [mx + 0.6, by - 7 - mh]], 1, '#3A3028', 0.92, 0.95);
    brush(ctx, [[mx, by - 15], [mx + L * 0.42, by - 12.5]], 2.6, rnd.pick(['#C9B48A', '#A86A48', '#D8CCB0']), 0.9, 0.6);
    pen(ctx, [[mx + 0.6, by - 7 - mh], [bx + L / 2 - 1, by - 8.5]], rnd, { color: '#3A3028', alpha: 0.4, w: 0.3 });
    pen(ctx, [[mx + 0.6, by - 7 - mh], [bx - L / 2 + 1, by - 7]], rnd, { color: '#3A3028', alpha: 0.35, w: 0.3 });
    // its reflection broken on the basin's water
    for (let j = 0; j < 3; j++) brush(ctx, [[bx - L * 0.4 + j * 3, by + 2 + j * 1.4], [bx + L * 0.2 + j * 2, by + 2.4 + j * 1.4]], 0.8, mix(c, '#4A6A78', 0.5), 0.3, 0.6);
  }
}
