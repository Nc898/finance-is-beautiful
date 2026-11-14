/**
 * The mole (the harbor wall) and the lighthouse on its head. The mole is dressed stone: a wet, weeded lower face
 * in courses of big blocks, a paved walkway along the top with iron bollards (room for a skipper to stand), and a
 * parapet on the sea side capped with coping; the head is a round stone platform. The lighthouse is a tapering white
 * tower with two weathered red-oxide bands, a gallery with a rail and a glazed lantern under a copper cap. Painted once.
 */
import { Rand } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { LIGHTHOUSE, MOLE, moleFace, moleY } from './geom';
import { dab, lift, pen, quad, shadePlane, wash, type Pt } from './art';
import { brush, mix, paintForm, speckle } from './boatInk';
import { brushBand, brushProfile, paintStone } from './paintkit';

const STONES = ['#8B9094', '#7D8388', '#948F86', '#A19B8E', '#858A8A', '#9A968C', '#767C82'];

/** one dressed block: a wash, a lit top edge, a shaded foot, a few grains, and (sometimes) a broken contour */
function stoneBlock(ctx: CanvasRenderingContext2D, poly: number[], color: string, rnd: Rand, wet: number): void {
  ctx.fillStyle = rgba(color, 0.9);
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.fillStyle = rgba(mix(color, '#2A3238', 0.5), 0.16 + 0.2 * wet);
  tracePoly(ctx, poly);
  ctx.fill();
  const x0 = Math.min(poly[0]!, poly[6]!);
  const x1 = Math.max(poly[2]!, poly[4]!);
  const yt = (poly[1]! + poly[3]!) / 2;
  const yb = (poly[5]! + poly[7]!) / 2;
  ctx.strokeStyle = rgba('#F4EDDC', 0.38 * (1 - wet * 0.6));
  ctx.lineWidth = Math.max(0.5, (yb - yt) * 0.1);
  ctx.beginPath();
  ctx.moveTo(x0 + 0.6, yt + 0.6);
  ctx.lineTo(x1 - 1, yt + 0.6);
  ctx.stroke();
  ctx.strokeStyle = rgba('#1E2630', 0.34);
  ctx.lineWidth = Math.max(0.5, (yb - yt) * 0.12);
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, yb - 0.4);
  ctx.lineTo(x1 - 0.5, yb - 0.4);
  ctx.stroke();
  speckle(ctx, rnd, x0, yt, x1 - x0, yb - yt, Math.round((x1 - x0) * (yb - yt) * 0.12), '#2A2A30', 0.3, '#F2EBDA', 0.35, 0.28);
  if (rnd.chance(0.7)) {
    ctx.strokeStyle = rgba('#2F2A22', 0.42);
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(poly[0]!, poly[1]!);
    ctx.lineTo(poly[6]!, poly[7]!);
    ctx.lineTo(poly[4]!, poly[5]!);
    ctx.stroke();
  }
}

export async function paintMole(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>): Promise<void> {
  const x0 = MOLE.tipX - 6;
  const x1 = MOLE.rootX + 10;
  const yb = (x: number): number => moleY(Math.min(Math.max(x, MOLE.tipX), MOLE.rootX)) + (x > MOLE.rootX ? (x - MOLE.rootX) * 0.2 : 0);
  const face = (x: number): number => moleFace(Math.min(Math.max(x, MOLE.tipX), MOLE.rootX));
  const yt = (x: number): number => yb(x) - face(x);
  const walk = (x: number): number => 5 + 6 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX));
  const par = (x: number): number => 6 + 7 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX));
  const yw = (x: number): number => yt(x) - walk(x);
  const yp = (x: number): number => yw(x) - par(x);
  const poly = (f: (x: number) => number, g: (x: number) => number, a: number, b: number): number[] => {
    const p: number[] = [];
    for (let x = a; x <= b + 0.1; x += 4) p.push(x, f(x));
    for (let x = b; x >= a - 0.1; x -= 4) p.push(x, g(x));
    return p;
  };
  ctx.save();
  // 1. the parapet's inner face (sea side), then the walkway, then the bay-side face
  const parapet = poly(yp, yw, x0, x1);
  wash(ctx, parapet, '#A8A598', 0.85, rnd, 2, 0.01);
  for (let x = x0; x < x1; ) {
    const t = (x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX);
    const bw = rnd.range(6, 11) * (1 + t * 0.7);
    const a = x;
    const b = Math.min(x1, x + bw);
    const n = 2;
    for (let c = 0; c < n; c++) {
      const ya = (xx: number) => yp(xx) + ((yw(xx) - yp(xx)) * c) / n;
      const yb2 = (xx: number) => yp(xx) + ((yw(xx) - yp(xx)) * (c + 1)) / n;
      stoneBlock(ctx, [a + 0.3, ya(a) + 0.3, b - 0.3, ya(b) + 0.3, b - 0.3, yb2(b) - 0.3, a + 0.3, yb2(a) - 0.3], rnd.pick(STONES), rnd, 0);
    }
    x = b;
  }
  const walkway = poly(yw, yt, x0, x1);
  wash(ctx, walkway, '#B4AE9F', 0.92, rnd, 2, 0.01);
  ctx.save();
  tracePoly(ctx, walkway);
  ctx.clip();
  for (let i = 0; i < 90; i++) {
    const x = rnd.range(x0, x1);
    dab(ctx, x, (yw(x) + yt(x)) / 2, rnd.range(4, 14), 1.4, rnd.pick(['#7C8588', '#C9C3B2', '#6E7A7C']), 0.3, rnd, 2);
  }
  // paving joints across the walkway
  ctx.strokeStyle = rgba('#3C3A38', 0.3);
  ctx.lineWidth = 0.35;
  for (let x = x0 + 4; x < x1; x += rnd.range(8, 13)) {
    ctx.beginPath();
    ctx.moveTo(x, yw(x));
    ctx.lineTo(x - 1.2, yt(x));
    ctx.stroke();
  }
  ctx.restore();
  await tick();
  // the bay-side face in courses of large blocks, darker and wetter toward the water
  const courses = 4;
  for (let c = 0; c < courses; c++) {
    const wet = c / (courses - 1);
    const off = rnd.range(0, 8);
    for (let x = x0 - off; x < x1; ) {
      const t = (x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX);
      const bw = rnd.range(8, 16) * (1 + t * 0.8);
      const a = Math.max(x, x0);
      const b = Math.min(x1, x + bw);
      if (b - a > 1.5) {
        const ya = (xx: number) => yt(xx) + (face(xx) * c) / courses;
        const yb2 = (xx: number) => yt(xx) + (face(xx) * (c + 1)) / courses;
        stoneBlock(ctx, [a + 0.35, ya(a) + 0.35, b - 0.35, ya(b) + 0.35, b - 0.35, yb2(b) - 0.35, a + 0.35, yb2(a) - 0.35], mix(rnd.pick(STONES), '#3E5560', wet * 0.4), rnd, wet);
      }
      x += bw;
    }
    if (c % 2 === 1) await tick();
  }
  // wet and weed: a dark band at the waterline, barnacles, trailing green-brown weed, streaks of damp
  const waterBand = poly((x) => yb(x) - face(x) * 0.34, (x) => yb(x) + 1.5, x0, x1);
  const gw = ctx.createLinearGradient(0, MOLE.tipY - 30, 0, MOLE.rootY + 4);
  gw.addColorStop(0, rgba('#2C4450', 0.5));
  gw.addColorStop(1, rgba('#2C4450', 0.5));
  ctx.fillStyle = gw;
  ctx.globalAlpha = 0.5;
  tracePoly(ctx, waterBand);
  ctx.fill();
  ctx.globalAlpha = 1;
  for (let x = x0; x < x1; x += rnd.range(5, 12)) {
    const sc = 0.5 + 0.8 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX));
    dab(ctx, x, yb(x) - 1.2 * sc, rnd.range(4, 11) * sc, rnd.range(1.4, 3) * sc, rnd.pick(['#4F5A3A', '#5E6B3C', '#6B5A36', '#3F4F34']), 0.6, rnd, 3, rnd.range(-0.1, 0.1));
    if (rnd.chance(0.5)) brush(ctx, [[x, yb(x) - face(x) * 0.35], [x + rnd.range(-1, 1), yb(x) - face(x) * 0.15], [x + rnd.range(-1.5, 1.5), yb(x) + 0.5]], 0.9 * sc, '#4A5636', 0.5, 0.8);
  }
  for (let i = 0; i < 160; i++) {
    const x = rnd.range(x0, x1);
    const t = (x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX);
    ctx.fillStyle = rgba('#EDE8D8', 0.55);
    ctx.beginPath();
    ctx.arc(x, yb(x) - rnd.range(0.5, face(x) * 0.5), rnd.range(0.25, 0.55) * (0.6 + t), 0, Math.PI * 2);
    ctx.fill();
  }
  // the lit coping along the top edges, and a darker shadow where the face turns under it
  for (const [f, w, col] of [
    [yt, 1.8, '#CFC9B8'],
    [yp, 2.6, '#C2BCAA'],
  ] as [(x: number) => number, number, string][]) {
    const line: Pt[] = [];
    for (let x = x0; x <= x1; x += 6) line.push([x, f(x)]);
    brushBand(ctx, line, brushProfile(w * 1.6, 0.05), col, 0.92, rnd, { layers: 2, bristles: 2 });
    pen(ctx, line.map(([a, b]) => [a, b - w * 0.7] as Pt), rnd, { alpha: 0.5, w: 0.5, dash: [6, 16], gap: [0.5, 2] });
  }
  const topLine: Pt[] = [];
  for (let x = x0; x <= x1; x += 6) topLine.push([x, yt(x) + 1.6]);
  brushBand(ctx, topLine, brushProfile(2.2, 0.05), '#2A3038', 0.3, rnd, { layers: 2 });
  // iron bollards along the walkway, with a ring in the face below each
  for (let x = MOLE.tipX + 60; x < MOLE.rootX - 20; x += rnd.range(70, 100)) {
    const sc = 0.55 + 0.9 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX));
    const by = (yw(x) + yt(x)) / 2 + 1;
    paintForm(ctx, [x - 2.2 * sc, by, x + 2.2 * sc, by, x + 1.6 * sc, by - 5.5 * sc, x - 1.6 * sc, by - 5.5 * sc], '#34383C', rnd, { alpha: 0.95, layers: 2, ink: '#1C1A18', inkA: 0.55, inkW: 0.3, speck: 0 });
    dab(ctx, x, by - 6 * sc, 2.6 * sc, 1.1 * sc, '#4A4E52', 0.9, rnd, 1);
    ctx.strokeStyle = rgba('#2A2C2E', 0.8);
    ctx.lineWidth = 0.7 * sc;
    ctx.beginPath();
    ctx.arc(x + 6 * sc, yt(x) + face(x) * 0.4, 1.8 * sc, 0, Math.PI * 2);
    ctx.stroke();
  }
  // the root: big boulders and weed where the arm meets the hill, hiding the join
  for (let i = 0; i < 14; i++) {
    const bx = MOLE.rootX - 6 + rnd.range(-4, 22);
    const by = yp(MOLE.rootX) + rnd.range(-2, face(MOLE.rootX) + walk(MOLE.rootX) + par(MOLE.rootX) + 6);
    paintStone(ctx, bx, by, rnd.range(5, 10), rnd, { alpha: 0.96 });
  }
  // the head: a round stone platform under the lighthouse, wider than the arm
  const hx = LIGHTHOUSE.x;
  const hy = MOLE.tipY;
  const head: number[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    head.push(hx + Math.cos(a) * 30, hy - 17 + Math.sin(a) * 6.5 + (Math.sin(a) > 0 ? Math.sin(a) * 18 : 0));
  }
  paintForm(ctx, head, '#8E9094', rnd, { alpha: 0.96, layers: 3, grain: 0, speck: 40, ink: '#2F2A22', inkA: 0.55, inkW: 0.5, light: '#E8E1D0' });
  for (let c = 0; c < 3; c++) {
    for (let a = 0; a < Math.PI * 2; a += rnd.range(0.22, 0.4)) {
      if (Math.sin(a) < -0.2) continue;
      const px = hx + Math.cos(a) * 29.5;
      const py = hy - 17 + Math.sin(a) * 6.5 + Math.sin(a) * 18 * (Math.sin(a) > 0 ? 1 : 0) - 14 + c * 7 + 2;
      stoneBlock(ctx, [px - 4, py, px + 4, py, px + 4, py + 6.3, px - 4, py + 6.3], mix(rnd.pick(STONES), '#3E5560', c * 0.2), rnd, c * 0.3);
    }
  }
  ctx.restore();
}

/** the lighthouse: a tapering tower with bands, gallery and lantern; the lantern's glass is painted to glow */
export function paintLighthouse(ctx: CanvasRenderingContext2D, rnd: Rand): { lampX: number; lampY: number } {
  const { x, baseY, height, baseW } = LIGHTHOUSE;
  const topY = baseY - height;
  const bw = baseW / 2;
  const tw = bw * 0.62;
  ctx.save();
  // the stone plinth
  const plinth = quad([x - bw - 4, baseY], [x + bw + 4, baseY], [x + bw + 2, baseY - 12], [x - bw - 2, baseY - 12]);
  paintForm(ctx, plinth, '#8B8E90', rnd, { alpha: 0.96, layers: 3, speck: 30, ink: '#2F2A22', inkA: 0.55, inkW: 0.5 });
  pen(ctx, [[x - bw - 3, baseY - 6], [x + bw + 3, baseY - 6]], rnd, { alpha: 0.35, w: 0.4 });
  // the tower
  const yTower = baseY - 12;
  const tower = quad([x - bw, yTower], [x + bw, yTower], [x + tw, topY + 16], [x - tw, topY + 16]);
  paintForm(ctx, tower, '#EDE7D7', rnd, { alpha: 0.97, layers: 3, grain: 0, speck: 70, ink: '#2F2A22', inkA: 0.6, inkW: 0.55, light: '#FFFFF4', shade: '#6B7080', lightA: 0.3, shadeA: 0.32 });
  ctx.save();
  tracePoly(ctx, tower);
  ctx.clip();
  const xAt = (y: number, side: number): number => x + side * (tw + ((bw - tw) * (y - (topY + 16))) / (yTower - (topY + 16)));
  // two weathered red-oxide bands with a curved lower edge (the tower is a cylinder)
  const bands: [number, number][] = [
    [0.3, 0.52],
    [0.68, 0.86],
  ];
  for (const [a, b] of bands) {
    const y0 = topY + 16 + (yTower - topY - 16) * a;
    const y1 = topY + 16 + (yTower - topY - 16) * b;
    const p: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const xx = xAt(y0, -1) + (xAt(y0, 1) - xAt(y0, -1)) * t;
      p.push(xx, y0 + Math.sin(Math.PI * t) * 2.4);
    }
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      const xx = xAt(y1, -1) + (xAt(y1, 1) - xAt(y1, -1)) * t;
      p.push(xx, y1 + Math.sin(Math.PI * t) * 2.8);
    }
    wash(ctx, p, '#B04F38', 0.9, rnd, 4, 0.01);
    dab(ctx, x - 3, (y0 + y1) / 2, 4, (y1 - y0) * 0.4, '#D8836A', 0.3, rnd, 2);
  }
  // the cylinder's shade: light on the left, deep on the right, a bounce of cold light at the edge
  const g = ctx.createLinearGradient(x - bw, 0, x + bw, 0);
  g.addColorStop(0, rgba('#FFF8E4', 0.3));
  g.addColorStop(0.35, rgba('#FFF8E4', 0));
  g.addColorStop(0.7, rgba('#4A5060', 0.2));
  g.addColorStop(0.95, rgba('#2A3040', 0.4));
  g.addColorStop(1, rgba('#6F8590', 0.2));
  ctx.fillStyle = g;
  ctx.fillRect(x - bw - 1, topY, bw * 2 + 2, height);
  // streaks of weather running down from the gallery, damp at the foot
  for (let i = 0; i < 9; i++) {
    const sx = x + rnd.range(-tw, tw);
    brush(ctx, [[sx, topY + 18], [sx + rnd.range(-1, 1), topY + 18 + rnd.range(20, 70)]], rnd.range(0.7, 1.6), '#6E6A5A', 0.16, 0.9);
  }
  dab(ctx, x, yTower - 3, bw * 0.9, 4, '#4A5450', 0.3, rnd, 3);
  ctx.restore();
  // door and the slit windows
  paintForm(ctx, [x - 3, yTower, x - 3, yTower - 8, x, yTower - 11, x + 3, yTower - 8, x + 3, yTower], '#3B4C5A', rnd, { alpha: 0.95, layers: 2, ink: '#1C1A18', inkA: 0.55, inkW: 0.35, speck: 0 });
  for (const f of [0.22, 0.45, 0.72]) {
    const wy = topY + 16 + (yTower - topY - 16) * f;
    paintForm(ctx, [x - 1.2, wy, x + 1.2, wy, x + 1.2, wy + 6, x - 1.2, wy + 6], '#26323E', rnd, { alpha: 0.95, layers: 1, ink: '#1C1A18', inkA: 0.45, inkW: 0.3, speck: 0, ink0: false });
  }
  // the gallery: a deck, a rail of posts, and a handrail
  const gw = tw + 5;
  paintForm(ctx, quad([x - gw, topY + 16], [x + gw, topY + 16], [x + gw - 1, topY + 20], [x - gw + 1, topY + 20]), '#4C5058', rnd, { alpha: 0.97, layers: 2, ink: '#1C1A18', inkA: 0.6, inkW: 0.4, speck: 0 });
  ctx.strokeStyle = rgba('#272A30', 0.85);
  ctx.lineWidth = 0.55;
  for (let i = 0; i <= 10; i++) {
    const px = x - gw + 1 + ((gw * 2 - 2) * i) / 10;
    ctx.beginPath();
    ctx.moveTo(px, topY + 16);
    ctx.lineTo(px, topY + 10);
    ctx.stroke();
  }
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(x - gw + 1, topY + 10);
  ctx.lineTo(x + gw - 1, topY + 10);
  ctx.stroke();
  // the lantern: glass with a warm glow, dark astragals, a copper roof with a finial
  const lw = tw * 0.9;
  const lantern = quad([x - lw, topY + 10], [x + lw, topY + 10], [x + lw, topY - 4], [x - lw, topY - 4]);
  paintForm(ctx, lantern, '#E8C77A', rnd, { alpha: 0.95, layers: 2, light: '#FFF2C0', shade: '#8A6A3A', ink: '#1C1A18', inkA: 0.55, inkW: 0.4, speck: 0 });
  ctx.strokeStyle = rgba('#2A2620', 0.8);
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x - lw + (lw * 2 * i) / 4, topY + 10);
    ctx.lineTo(x - lw + (lw * 2 * i) / 4, topY - 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - lw, topY + 3);
  ctx.lineTo(x + lw, topY + 3);
  ctx.stroke();
  const cap = [x - lw - 2, topY - 4, x + lw + 2, topY - 4, x + 1, topY - 17, x - 1, topY - 17];
  paintForm(ctx, cap, '#6D8C80', rnd, { alpha: 0.96, layers: 3, light: '#B5D2C4', shade: '#2A4038', ink: '#1C1A18', inkA: 0.6, inkW: 0.45, speck: 12 });
  ctx.fillStyle = '#2A2C2E';
  ctx.beginPath();
  ctx.arc(x, topY - 19, 1.4, 0, Math.PI * 2);
  ctx.fill();
  brush(ctx, [[x, topY - 19], [x, topY - 25]], 0.7, '#2A2C2E', 0.9, 0.9);
  lift(ctx, [[x - tw * 0.55, yTower - 8], [x - tw * 0.4, topY + 22]], 1.4, 0.4);
  shadePlane(ctx, quad([x - gw, topY + 16], [x + gw, topY + 16], [x + gw, topY + 20], [x - gw, topY + 20]), '#FFF', '#000', 0.05, 0.1);
  ctx.restore();
  return { lampX: x, lampY: topY + 3 };
}
