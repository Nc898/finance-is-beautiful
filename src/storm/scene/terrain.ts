/**
 * The land: the hill behind the harbor in its late-autumn colours (ochre moor and russet bracken above, olive pasture
 * and dark gorse below, a patchwork of walled fields), the far ridge in haze, a stony path zigzagging from the quay to
 * the moor, and the rocky shore with weed and wet stone where it meets the sea. Painted once.
 */
import { Rand } from '../../scene/prng';
import { deform, rgba, tracePoly } from '../../scene/watercolor';
import { PAINT, SHORE } from './geom';
import { dab, pen, wash, type Pt } from './art';
import { brushBand, brushProfile, paintStone, strokePoly } from './paintkit';
import { brush, smoothPoly } from './boatInk';

/** the hill's ridge (world points, left to right) */
export const RIDGE: readonly Pt[] = [
  [684, 270], [738, 256], [798, 228], [858, 194], [938, 160], [1030, 128], [1130, 102], [1250, 84], [1380, 72], [1520, 64], [1700, 56], [1900, 48],
];
const FAR_RIDGE: readonly Pt[] = [
  [724, 256], [800, 196], [910, 130], [1040, 76], [1180, 40], [1340, 18], [1520, 2], [1700, -10], [1900, -22],
];

/** y of the hill's ridge at x (linear between the control points) */
export function ridgeY(x: number): number {
  if (x <= RIDGE[0]![0]) return RIDGE[0]![1];
  for (let i = 0; i < RIDGE.length - 1; i++) {
    const a = RIDGE[i]!;
    const b = RIDGE[i + 1]!;
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return RIDGE[RIDGE.length - 1]![1];
}

/** x of the shore at world y (the land is to its right), for y between the headland and the mole's root */
export function shoreX(y: number): number {
  if (y >= SHORE[0]![1]) return SHORE[0]![0];
  for (let i = 0; i < SHORE.length - 1; i++) {
    const a = SHORE[i]!;
    const b = SHORE[i + 1]!;
    if (y >= b[1]) return a[0] + ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1]);
  }
  return SHORE[SHORE.length - 1]![0];
}

/** the path's control points, from the quay to the moor */
export const PATH: Pt[] = [[1052, 606], [1090, 566], [1040, 520], [1088, 476], [1140, 436], [1098, 392], [1150, 350], [1208, 312], [1176, 268], [1232, 228], [1300, 190], [1286, 150], [1340, 112]];

const landPoly = (): number[] => {
  const p: number[] = smoothPoly(RIDGE as Pt[], 6, false);
  p.push(PAINT.x1, 760, 1004, 760, 998, 640);
  for (const [x, y] of SHORE) p.push(x, y);
  return p;
};

/** the slope's colours by height: [y, hex] */
const GROUND: [number, string][] = [
  [48, '#BFA45E'],
  [200, '#B09E5C'],
  [380, '#9A9857'],
  [560, '#7F8A50'],
  [760, '#667446'],
];

export async function paintHill(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>): Promise<void> {
  const poly = landPoly();
  ctx.save();
  // 1. the far ridge, in haze behind
  const far: number[] = [];
  for (const [x, y] of FAR_RIDGE) far.push(x, y);
  far.push(PAINT.x1, 330, 900, 330);
  wash(ctx, far, '#9DB0B6', 0.62, rnd, 4, 0.012);
  wash(ctx, far, '#C7D2D1', 0.3, rnd, 2, 0.02);
  // far fields on it: faint ochre and green patches and a few hedgerow lines
  ctx.save();
  tracePoly(ctx, far);
  ctx.clip();
  for (let i = 0; i < 40; i++) {
    const x = rnd.range(780, PAINT.x1);
    const y = 40 + rnd.range(0, 220);
    dab(ctx, x, y, rnd.range(20, 70), rnd.range(4, 12), rnd.pick(['#B9B58A', '#8FA38F', '#A8AE8C', '#C2B48E']), 0.22, rnd, 3, -0.2);
  }
  ctx.restore();
  await tick();
  // 2. the hill: a graded base, then everything laid on it inside the land's outline
  const g = ctx.createLinearGradient(0, 48, 0, 760);
  for (const [y, c] of GROUND) g.addColorStop((y - 48) / (760 - 48), rgba(c, 0.94));
  ctx.fillStyle = g;
  tracePoly(ctx, poly);
  ctx.fill();
  // the edge builds up unevenly where the ridge meets the sky
  ctx.fillStyle = rgba('#8E9654', 0.1);
  for (let i = 0; i < 3; i++) {
    tracePoly(ctx, deform(poly, rnd, 3, 0.006));
    ctx.fill();
  }
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // broad blooms of colour following the slope: russet bracken, ochre moor, olive pasture, dark gorse
  const blooms: [string, number, number][] = [
    ['#A8683A', 0.22, 0.4],
    ['#C09A4C', 0.2, 0.3],
    ['#8F9250', 0.2, 0.55],
    ['#5C6B3E', 0.14, 0.8],
    ['#B6573A', 0.12, 0.3],
    ['#D3B766', 0.18, 0.25],
  ];
  for (let i = 0; i < 90; i++) {
    const [c, a, hy] = rnd.pick(blooms);
    const y = 60 + (rnd.next() * 0.8 + hy * 0.2) * 640 * rnd.range(0.5, 1);
    const x = rnd.range(700, PAINT.x1);
    const sc = 0.5 + (y - 60) / 500;
    dab(ctx, x, y, rnd.range(40, 150) * sc, rnd.range(10, 34) * sc, c, a, rnd, 4, -0.22);
  }
  await tick();
  // 3. fields: strips between contours that follow the ridge, each a slightly different pasture, with a drystone wall on its edge
  const contour = (k: number, x: number): number => ridgeY(x) + 54 + k * 58 + 22 * Math.sin(x * 0.011 + k * 1.9) + 10 * Math.sin(x * 0.031 + k);
  const fieldCols = ['#B09A58', '#97984F', '#BDA765', '#8A8E4E', '#A8A260', '#9C8A52', '#C3AE6A'];
  for (let k = 0; k < 9; k++) {
    for (let x = 740 + rnd.range(0, 60); x < PAINT.x1; ) {
      const w = rnd.range(90, 230);
      const x1 = Math.min(PAINT.x1, x + w);
      const pts: number[] = [];
      for (let xx = x; xx <= x1; xx += 14) pts.push(xx, contour(k, xx) + rnd.range(-1.5, 1.5));
      for (let xx = x1; xx >= x; xx -= 14) pts.push(xx, contour(k + 1, xx) + rnd.range(-1.5, 1.5));
      if (rnd.chance(0.78)) wash(ctx, pts, rnd.pick(fieldCols), rnd.range(0.14, 0.3), rnd, 3, 0.03);
      x = x1 + rnd.range(0, 30);
    }
    // the wall along the contour: a pale dry-stone course with shadowed gaps
    if (k > 0 && k < 8) {
      for (let x = 740; x < PAINT.x1; ) {
        const w = rnd.range(70, 200);
        if (rnd.chance(0.85)) {
          const line: Pt[] = [];
          for (let xx = x; xx <= x + w; xx += 12) line.push([xx, contour(k, xx)]);
          brushBand(ctx, line, brushProfile(2.4 + k * 0.18, 0.4), '#B7AE9A', 0.5, rnd, { layers: 2, bristles: 2 });
          pen(ctx, line.map(([a, b]) => [a, b + 1.2] as Pt), rnd, { alpha: 0.4, w: 0.4, dash: [3, 8], gap: [0.5, 2] });
          pen(ctx, line.map(([a, b]) => [a, b - 1.2] as Pt), rnd, { alpha: 0.2, w: 0.3, dash: [2, 7], gap: [1, 4] });
        }
        x += w + rnd.range(10, 60);
      }
    }
    if (k % 3 === 2) await tick();
  }
  // 4. grass, bracken and heather strokes: short tapered dabs leaning with the wind
  const pal: [string, number][] = [
    ['#C4A957', 3],
    ['#9EA95C', 4],
    ['#6F8C47', 4],
    ['#B8693C', 2],
    ['#4D6840', 3],
    ['#D8C57E', 2],
    ['#8A5A3A', 1],
  ];
  const tot = pal.reduce((s, p) => s + p[1], 0);
  const pickCol = (): string => {
    let r = rnd.next() * tot;
    for (const [c, w] of pal) if ((r -= w) <= 0) return c;
    return pal[0]![0];
  };
  for (let i = 0; i < 4200; i++) {
    const x = rnd.range(700, PAINT.x1);
    const hy = ridgeY(x);
    const y = hy + 6 + Math.pow(rnd.next(), 0.9) * (700 - hy);
    if (x < 1000 && y > 560) continue;
    const sc = 0.55 + (y - 60) / 520;
    const L = rnd.range(5, 13) * sc;
    const lean = 0.5 + rnd.range(-0.2, 0.35);
    const col = pickCol();
    brush(ctx, [[x, y], [x + lean * L * 0.4, y - L * 0.55], [x + lean * L, y - L]], rnd.range(0.7, 1.7) * sc, col, rnd.range(0.2, 0.42), 0.85);
  }
  await tick();
  // 5. gorse and bracken clumps, rocks and outcrops
  // bracken drifts (russet, rust and straw strokes in an irregular patch) and gorse (dark, with yellow flecks)
  for (let i = 0; i < 120; i++) {
    const x = rnd.range(710, PAINT.x1);
    const y = ridgeY(x) + 14 + rnd.next() * (560 - ridgeY(x));
    const sc = 0.5 + (y - 60) / 520;
    const rx = rnd.range(14, 46) * sc;
    const ry = rx * rnd.range(0.22, 0.45);
    const gorse = rnd.chance(0.3);
    const cols = gorse ? ['#3E5636', '#51693C', '#2F4630'] : ['#A75F36', '#8F4E30', '#B87A3E', '#C99A4E', '#7A4A2E'];
    const n = Math.round(rx * (gorse ? 2.2 : 1.6));
    for (let k = 0; k < n; k++) {
      const u = rnd.gauss() * 0.5;
      const v = rnd.gauss() * 0.5;
      const px = x + u * rx;
      const py = y + v * ry;
      const L = rnd.range(4, 9) * sc;
      brush(ctx, [[px, py], [px + L * 0.25, py - L * 0.6], [px + L * 0.55, py - L]], rnd.range(0.9, 1.8) * sc, rnd.pick(cols), rnd.range(0.3, 0.6), 0.85);
    }
    if (gorse) for (let k = 0; k < 7; k++) dab(ctx, x + rnd.gauss() * rx * 0.4, y + rnd.gauss() * ry * 0.4 - 2, 0.9 * sc, 0.7 * sc, '#EBC83A', 0.75, rnd, 1);
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd.range(720, PAINT.x1);
    const y = ridgeY(x) + 6 + Math.pow(rnd.next(), 1.4) * 280;
    const sc = 0.5 + (y - 60) / 520;
    paintStone(ctx, x, y, rnd.range(2.4, 6.5) * sc, rnd, { alpha: 0.9 });
  }
  await tick();
  // 6. the path: a stony track zigzagging from the quay's back up to the moor, pale ochre with a lit edge
  const pc = smoothPoly(PATH, 8, false);
  const pcp: Pt[] = [];
  for (let i = 0; i < pc.length; i += 2) pcp.push([pc[i]!, pc[i + 1]!]);
  brushBand(ctx, pcp, (t) => 1.8 + 5.5 * (1 - t), '#C9B98E', 0.8, rnd, { layers: 3, bristles: 5, bristleAlpha: 0.3 });
  brushBand(ctx, pcp.map(([x, y]) => [x - 1, y - 1.4] as Pt), (t) => 0.8 + 2 * (1 - t), '#F0E6C4', 0.5, rnd, { layers: 2 });
  for (let i = 0; i < pcp.length; i += 3) {
    const [x, y] = pcp[i]!;
    const t = i / pcp.length;
    paintStone(ctx, x + rnd.range(-3, 3), y + rnd.range(-1, 2), (1 + 1.6 * (1 - t)) * rnd.range(0.6, 1.2), rnd, { alpha: 0.75 });
  }
  ctx.restore();
  await tick();
  // 7. the shore: dark wet rock where the hill meets the sea, boulders, weed and the pale lip of foam
  const shore: Pt[] = SHORE.map(([x, y]) => [x, y] as Pt);
  const sp = smoothPoly(shore, 6, false);
  const sl: Pt[] = [];
  for (let i = 0; i < sp.length; i += 2) sl.push([sp[i]!, sp[i + 1]!]);
  brushBand(ctx, sl, (t) => 8 + 12 * (1 - t) * (0.6 + 0.4 * Math.sin(t * 19)), '#4C4A44', 0.62, rnd, { layers: 3, bristles: 6, bristleAlpha: 0.3 });
  for (let i = 0; i < sl.length; i += 2) {
    const [x, y] = sl[i]!;
    const sc = 0.45 + (y - 260) / 260;
    paintStone(ctx, x + rnd.range(-6, 4), y + rnd.range(-4, 5), rnd.range(3, 9) * sc, rnd, { alpha: 0.95 });
    if (rnd.chance(0.5)) dab(ctx, x - 4, y + 3, rnd.range(6, 14) * sc, 1.6 * sc, '#5F5B3C', 0.45, rnd, 2);
  }
  brushBand(ctx, sl.map(([x, y]) => [x - 7, y + 4] as Pt), (t) => 1.6 + 2.4 * Math.sin(Math.PI * t) + 1, '#F4F6F0', 0.55, rnd, { layers: 2, bristles: 4 });
  ctx.restore();
}

export { strokePoly };
