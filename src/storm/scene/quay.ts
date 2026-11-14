/**
 * The quay, the foreground: the sea wall with its dressed blocks, weed and iron ladder, the curb along its edge, the
 * paving (worn slabs in rows that grow toward the viewer, wet in places, with puddles holding the sky), and the things
 * of a working quay at its back and edge: fish crates, barrels, a heap of nets, coiled rope, bollards, a lantern post,
 * an upturned boat. The middle of the quay (QUAY_FIGURE_ZONE) is left clear for the fishermen a later builder adds.
 * Painted once, over the boats' water.
 */
import { Rand } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { PAINT, QUAY, quayEdgeX, quayFace } from './geom';
import { block, dab, lift, pen, quad, wash, type Pt } from './art';
import { brush, mix, paintForm, speckle } from './boatInk';
import { brushBand, brushProfile, paintStone } from './paintkit';

const SLABS = ['#A9A496', '#9C9A92', '#B2AB9A', '#938F88', '#A59E8E', '#8E9094', '#B7B1A2'];

export async function paintQuay(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>): Promise<void> {
  const yb = QUAY.backEdgeY;
  const y1 = PAINT.y1;
  const x1 = PAINT.x1;
  ctx.save();
  // 1. the paving: a wash over the whole surface, then rows of slabs
  const surface: number[] = [];
  for (let y = QUAY.backY; y <= y1; y += 20) surface.push(quayEdgeX(y), y);
  surface.push(x1, y1, x1, yb, quayEdgeX(QUAY.backY) + 4, yb);
  wash(ctx, surface, '#A5A092', 0.95, rnd, 2, 0.004);
  ctx.save();
  tracePoly(ctx, surface);
  ctx.clip();
  let y = yb;
  let row = 0;
  while (y < y1) {
    const rh = (3.6 + (y - yb) * 0.052) * rnd.range(0.8, 1.35);
    const off = rnd.range(0, 60);
    for (let x = quayEdgeX(y) - 50 + off; x < x1 + 20; ) {
      const w = (rnd.chance(0.12) ? rnd.range(5, 9) : rnd.range(1.8, 4.6)) * rh * (1 + (y - yb) * 0.0007);
      const col = rnd.pick(SLABS);
      const wetness = rnd.next();
      ctx.fillStyle = rgba(mix(col, '#3A4854', wetness * 0.3), 0.92);
      tracePoly(ctx, block(x + 0.3, y + 0.3, w - 0.6, rh - 0.6, rnd, 0.22, 0.09));
      ctx.fill();
      if (rnd.chance(0.5)) {
        ctx.fillStyle = rgba(rnd.pick(['#F2ECDA', '#6C6A66']), 0.14);
        ctx.fillRect(x + 0.6, y + 0.6, w * rnd.range(0.3, 0.8), rh * 0.35);
      }
      x += w;
    }
    y += rh;
    if (++row % 10 === 0) await tick();
  }
  // tonal drifts over the paving: broad soft blooms of damp and of dry, so the slabs read as one wet floor
  for (let i = 0; i < 46; i++) {
    const py = yb + Math.pow(rnd.next(), 1.1) * (y1 - yb);
    const px = rnd.range(quayEdgeX(py), x1);
    const sc = 0.7 + (py - yb) * 0.004;
    dab(ctx, px, py, rnd.range(40, 150) * sc, rnd.range(8, 26) * sc, rnd.pick(['#4C5E6A', '#6C6A60', '#D8D2BE', '#56626A']), rnd.range(0.12, 0.24), rnd, 4);
  }
  // joints as broken pen lines between rows (hand-drawn, not ruled), grain, moss in the seams, wear
  y = yb;
  while (y < y1) {
    const rh = 3.6 + (y - yb) * 0.052;
    for (let x = quayEdgeX(y) - 30; x < x1; ) {
      const w = rnd.range(60, 160);
      pen(ctx, [[x, y], [x + w, y + rnd.range(-0.5, 0.5)]], rnd, { alpha: 0.32, w: 0.35 + (y - yb) * 0.0012, dash: [6, 16], gap: [0.6, 3], wob: 0.25 });
      x += w + rnd.range(0, 40);
    }
    y += rh * rnd.range(1, 2);
  }
  for (let i = 0; i < 420; i++) {
    const py = yb + Math.pow(rnd.next(), 1.15) * (y1 - yb);
    const px = rnd.range(quayEdgeX(py), x1);
    const sc = 0.6 + (py - yb) * 0.004;
    dab(ctx, px, py, rnd.range(4, 16) * sc, rnd.range(1.2, 3.4) * sc, rnd.pick(['#5E6A4A', '#6D7A52', '#4A5A44', '#8D8A7A', '#4C5A66']), 0.2, rnd, 2);
  }
  // puddles holding the sky (pale, with a darker rim at the lit-away side)
  for (let i = 0; i < 16; i++) {
    const py = yb + 18 + rnd.next() * (y1 - yb - 40);
    const px = rnd.range(quayEdgeX(py) + 30, x1);
    const sc = 0.7 + (py - yb) * 0.0045;
    const rx = rnd.range(16, 52) * sc;
    const ry = rx * rnd.range(0.1, 0.2);
    dab(ctx, px + 1, py + 0.8, rx, ry, '#323E48', 0.4, rnd, 2);
    dab(ctx, px, py, rx * 0.94, ry * 0.8, '#C4D0D2', 0.62, rnd, 3);
    dab(ctx, px - rx * 0.2, py - ry * 0.2, rx * 0.5, ry * 0.4, '#F4F4EC', 0.5, rnd, 2);
  }
  ctx.restore();
  await tick();
  // 2. the shadow where the sheds meet the paving, and the curb along the sea wall's top edge
  const back: Pt[] = [];
  for (let x = quayEdgeX(yb) - 4; x <= x1; x += 20) back.push([x, yb + 0.5]);
  brushBand(ctx, back, brushProfile(5, 0.02), '#2A302C', 0.4, rnd, { layers: 2, bristles: 2 });
  // 3. the sea wall: courses of big dressed blocks whose face widens toward the viewer
  const face: number[] = [];
  for (let yy = QUAY.backY; yy <= y1; yy += 20) face.push(quayEdgeX(yy) - quayFace(yy), yy);
  for (let yy = y1; yy >= QUAY.backY; yy -= 20) face.push(quayEdgeX(yy), yy);
  wash(ctx, face, '#77797C', 0.95, rnd, 2, 0.004);
  ctx.save();
  tracePoly(ctx, face);
  ctx.clip();
  let fy = QUAY.backY;
  while (fy < y1) {
    const bh = 5.5 + (fy - QUAY.backY) * 0.05;
    const off = rnd.range(0, 0.5);
    const wEdge = (yy: number): number => quayEdgeX(yy);
    for (let t = off - 0.5; t < 1.3; ) {
      const bwid = rnd.range(0.2, 0.45);
      const a = Math.max(0, t);
      const b = Math.min(1, t + bwid);
      if (b - a > 0.04) {
        const xa0 = wEdge(fy) - quayFace(fy) * (1 - a);
        const xa1 = wEdge(fy) - quayFace(fy) * (1 - b);
        const xb0 = wEdge(fy + bh) - quayFace(fy + bh) * (1 - a);
        const xb1 = wEdge(fy + bh) - quayFace(fy + bh) * (1 - b);
        ctx.fillStyle = rgba(mix(rnd.pick(['#8B8E90', '#7A8084', '#938F86', '#6F777C']), '#26414E', rnd.range(0, 0.3)), 0.95);
        tracePoly(ctx, [xa0 + 0.3, fy + 0.3, xa1 - 0.3, fy + 0.3, xb1 - 0.3, fy + bh - 0.3, xb0 + 0.3, fy + bh - 0.3]);
        ctx.fill();
        ctx.fillStyle = rgba('#F4EDDC', 0.2);
        ctx.fillRect(Math.min(xa0, xb0) + 0.8, fy + 0.6, Math.abs(xa1 - xa0) * 0.7, 0.9);
      }
      t += bwid;
    }
    fy += bh;
  }
  // wet and weed at the foot, damp streaks down the face, an iron ladder
  for (let yy = QUAY.backY + 6; yy < y1; yy += rnd.range(7, 14)) {
    const sc = 0.6 + (yy - QUAY.backY) * 0.003;
    dab(ctx, quayEdgeX(yy) - quayFace(yy) + rnd.range(0, 6), yy, rnd.range(5, 14) * sc, rnd.range(2, 5) * sc, rnd.pick(['#445036', '#56623A', '#3A4A3A']), 0.5, rnd, 3, 0.4);
  }
  const grad = ctx.createLinearGradient(0, 0, 1, 0);
  void grad;
  ctx.restore();
  // the wall's top edge: coping (lit) with a shadow under it, and the edge's pen line
  const edge: Pt[] = [];
  for (let yy = QUAY.backY; yy <= y1; yy += 16) edge.push([quayEdgeX(yy), yy]);
  brushBand(ctx, edge.map(([a, b]) => [a - 1.4, b] as Pt), (t) => 3.6 + 3.4 * t, '#C9C3B2', 0.95, rnd, { layers: 2, bristles: 3 });
  pen(ctx, edge.map(([a, b]) => [a + 2, b] as Pt), rnd, { alpha: 0.5, w: 0.6, dash: [8, 20], gap: [0.5, 2] });
  pen(ctx, edge.map(([a, b]) => [a - 3.6, b] as Pt), rnd, { alpha: 0.4, w: 0.5, dash: [6, 18], gap: [0.5, 2.4] });
  // foam lip along the foot of the wall (static; the waves add the lapping)
  const foot: Pt[] = [];
  for (let yy = QUAY.backY + 4; yy <= y1; yy += 14) foot.push([quayEdgeX(yy) - quayFace(yy) - 2, yy]);
  brushBand(ctx, foot, (t) => 2 + 3 * t, '#F2F5EE', 0.22, rnd, { layers: 2, bristles: 3 });
  await tick();
  // 4. the working quay: things at the back (clear of the figures' zone) and at the edge
  props(ctx, rnd);
  ctx.restore();
}

function crate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: Rand, mark: string | null): void {
  const wood = rnd.pick(['#C9A877', '#BE9A68', '#D2B686', '#B8956A']);
  paintForm(ctx, quad([x, y], [x + w, y], [x + w, y - h], [x, y - h]), wood, rnd, { alpha: 0.96, layers: 3, grain: 4, ink: '#2F2A22', inkA: 0.6, inkW: 0.42, speck: 10 });
  // slats and a stencilled mark
  ctx.strokeStyle = rgba('#3A2A1C', 0.5);
  ctx.lineWidth = 0.4;
  for (let k = 1; k < 3; k++) {
    ctx.beginPath();
    ctx.moveTo(x + 0.4, y - (h * k) / 3);
    ctx.lineTo(x + w - 0.4, y - (h * k) / 3 + rnd.range(-0.2, 0.2));
    ctx.stroke();
  }
  if (mark) {
    ctx.fillStyle = rgba(mark, 0.8);
    ctx.fillRect(x + w * 0.2, y - h * 0.62, w * 0.28, h * 0.22);
  }
  // the dark opening of a crate holding silver fish, on the top row
  if (rnd.chance(0.5)) {
    ctx.fillStyle = rgba('#2A2F34', 0.55);
    ctx.fillRect(x + w * 0.1, y - h - 1.2, w * 0.8, 1.6);
    for (let k = 0; k < 5; k++) dab(ctx, x + w * (0.15 + k * 0.17), y - h - 1.4, 1.8, 0.8, rnd.pick(['#C8D2D4', '#9FB0B6', '#E0E4DC']), 0.9, rnd, 1);
  }
}

function barrel(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  const w = 12 * s;
  const h = 15 * s;
  const body = [x - w * 0.42, y, x + w * 0.42, y, x + w * 0.52, y - h * 0.5, x + w * 0.42, y - h, x - w * 0.42, y - h, x - w * 0.52, y - h * 0.5];
  paintForm(ctx, body, rnd.pick(['#8D6A44', '#7A5A3C', '#9A7A50']), rnd, { alpha: 0.96, layers: 3, grain: 5, ink: '#2F2A22', inkA: 0.6, inkW: 0.45, speck: 12 });
  ctx.strokeStyle = rgba('#26262A', 0.8);
  ctx.lineWidth = 0.9 * s;
  for (const f of [0.2, 0.78]) {
    ctx.beginPath();
    ctx.ellipse(x, y - h * f, w * 0.48, 1.4 * s, 0, 0, Math.PI);
    ctx.stroke();
  }
  dab(ctx, x, y - h, w * 0.4, 1.8 * s, '#D8C9A4', 0.8, rnd, 2);
}

function props(ctx: CanvasRenderingContext2D, rnd: Rand): void {
  // crates stacked against a shed, a barrel pair, a heap of nets, coiled rope, a lantern post, an upturned boat
  const base = QUAY.backEdgeY + 22;
  const stack = (x: number, rows: number, cols: number, s: number) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - (r % 2); c++) {
        const w = 15 * s;
        const h = 9.5 * s;
        crate(ctx, x + c * (w + 0.5) + (r % 2) * w * 0.5, base - r * (h + 0.4), w, h, rnd, rnd.chance(0.45) ? rnd.pick(['#B4583F', '#2F5A6E', '#C9923A']) : null);
      }
    }
  };
  stack(1128, 3, 3, 1.05);
  stack(1560, 2, 4, 1.1);
  stack(1730, 4, 2, 1.0);
  barrel(ctx, 1230, base + 2, 1.15, rnd);
  barrel(ctx, 1250, base + 5, 1.1, rnd);
  barrel(ctx, 1640, base + 4, 1.15, rnd);
  barrel(ctx, 1830, base + 3, 1.1, rnd);
  // a heap of nets: a mound of brown-green with a knotted weave, floats and a rope
  for (const nx of [1355, 1485]) {
    const heap = [nx - 26, base + 8, nx - 18, base - 8, nx - 4, base - 15, nx + 12, base - 12, nx + 26, base - 2, nx + 30, base + 8];
    paintForm(ctx, heap, rnd.pick(['#6B6A48', '#5E6446']), rnd, { alpha: 0.9, layers: 4, ink: '#2A2A1E', inkA: 0.5, inkW: 0.4, speck: 40, light: '#A9A778', shade: '#2E3626' });
    ctx.save();
    tracePoly(ctx, heap);
    ctx.clip();
    ctx.strokeStyle = rgba('#26261A', 0.38);
    ctx.lineWidth = 0.3;
    for (let k = -3; k < 14; k++) {
      ctx.beginPath();
      ctx.moveTo(nx - 30 + k * 5, base + 10);
      ctx.lineTo(nx - 22 + k * 5, base - 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(nx - 30, base + 8 - k * 3);
      ctx.lineTo(nx + 32, base - k * 3 - 2);
      ctx.stroke();
    }
    ctx.restore();
    for (let k = 0; k < 6; k++) dab(ctx, nx - 20 + k * 8 + rnd.range(-2, 2), base - 4 - Math.sin(k) * 5, 1.4, 1.1, '#D9B65C', 0.95, rnd, 1);
  }
  // coiled rope at the edge, a bollard and a lantern post
  const coil = (x: number, y: number, s: number) => {
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = rgba(k % 2 ? '#B49A6A' : '#9C8456', 0.95);
      ctx.lineWidth = 2.1 * s;
      ctx.beginPath();
      ctx.ellipse(x, y - k * 1.3 * s, (11 - k * 2.2) * s, (4 - k * 0.7) * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba('#2F2A22', 0.5);
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.ellipse(x, y, 13 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  coil(1074, 758, 1.0);
  for (const by of [676, 780]) {
    const bx = quayEdgeX(by) + 10;
    const s = 0.9 + (by - 640) * 0.003;
    paintForm(ctx, [bx - 4.4 * s, by, bx + 4.4 * s, by, bx + 3.2 * s, by - 11 * s, bx - 3.2 * s, by - 11 * s], '#34383C', rnd, { alpha: 0.96, layers: 2, ink: '#1C1A18', inkA: 0.6, inkW: 0.4, speck: 0 });
    dab(ctx, bx, by - 12 * s, 5.4 * s, 2 * s, '#52565A', 0.95, rnd, 1);
    dab(ctx, bx - 1.5 * s, by - 12.4 * s, 2 * s, 0.7 * s, '#D4D8D8', 0.6, rnd, 1);
    dab(ctx, bx + 3, by + 1, 7 * s, 1.5, '#262C30', 0.4, rnd, 2);
  }
  // an upturned boat on trestles at the far right of the quay (tarred, with a keel line and a painted gunwale)
  const bx = 1680;
  const by = base + 14;
  const hull = [bx - 52, by - 6, bx - 40, by - 18, bx - 10, by - 25, bx + 30, by - 23, bx + 54, by - 12, bx + 56, by - 6, bx + 20, by - 3, bx - 20, by - 3];
  paintForm(ctx, hull, '#3E3830', rnd, { alpha: 0.97, layers: 4, grain: 7, ink: '#1C1814', inkA: 0.6, inkW: 0.5, speck: 40, light: '#8A7B66' });
  brush(ctx, [[bx - 50, by - 7], [bx, by - 4], [bx + 54, by - 7]], 2.2, '#B4583F', 0.85, 0.9);
  pen(ctx, [[bx - 48, by - 11], [bx - 10, by - 21], [bx + 30, by - 19], [bx + 52, by - 11]], rnd, { alpha: 0.4, w: 0.4 });
  ctx.strokeStyle = rgba('#26201A', 0.9);
  ctx.lineWidth = 1.8;
  for (const tx of [bx - 30, bx + 30]) {
    ctx.beginPath();
    ctx.moveTo(tx, by - 3);
    ctx.lineTo(tx - 1, by + 7);
    ctx.stroke();
  }
  // a lantern post at the corner of the quay
  const lx = 1086;
  const ly = 655;
  brush(ctx, [[lx, ly], [lx, ly - 46]], 2.1, '#2B2E32', 0.95, 0.9);
  paintForm(ctx, quad([lx - 5, ly - 46], [lx + 5, ly - 46], [lx + 4, ly - 58], [lx - 4, ly - 58]), '#E6C97E', rnd, { alpha: 0.95, layers: 2, light: '#FFF2C4', ink: '#1C1A18', inkA: 0.6, inkW: 0.4, speck: 0 });
  paintForm(ctx, [lx - 6, ly - 58, lx + 6, ly - 58, lx, ly - 64], '#2B2E32', rnd, { alpha: 0.95, layers: 1, ink: '#1C1A18', inkA: 0.6, inkW: 0.35, speck: 0 });
  dab(ctx, lx + 4, ly + 1, 8, 1.6, '#262C30', 0.4, rnd, 2);
  lift(ctx, [[lx - 1, ly - 8], [lx - 1, ly - 40]], 0.8, 0.35);
  speckle(ctx, rnd, 1000, 620, 2, 2, 0, '#000', 0);
  paintStone(ctx, 1040, 640, 0.1, rnd, { alpha: 0 });
}
