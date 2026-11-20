/**
 * The town's scale by depth, and the farm track above the town: earth with a grass crown between stone walls, winding
 * up through the fields to the moor (painted with the hill, since it is behind everything in the town). The town's own
 * lanes run hidden among its houses, as a real harbour village's do seen from the water (see buildings.ts).
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { HARBOR_FRONT_Y } from './geom';
import { dab, smoothPts, type Pt } from './art';
import { brush } from './boatInk';
import { brushBand } from './paintkit';

/** the building scale (world px per local unit) at a row's base y: about 1.8 on the harbor front, 0.8 at the top of the
 *  town, and on down toward the ridge for the farms above it */
export function townScale(y: number): number {
  if (y < 372) return Math.max(0.42, 0.78 - (372 - y) * 0.0024);
  return 0.78 + 1.0 * Math.pow(clamp((y - 372) / (HARBOR_FRONT_Y - 372), 0, 1), 1.25);
}

/** the farm track from the top of the town, between walls, up through the fields to the moor */
export const FARM_TRACK: readonly Pt[] = [
  [1294, 384], [1318, 370], [1326, 352], [1312, 334], [1318, 314], [1342, 292], [1350, 268], [1338, 246], [1352, 222],
  [1376, 196], [1384, 170], [1376, 146], [1392, 120], [1408, 96],
];

const FT = smoothPts(FARM_TRACK, 4);

interface Band {
  /** centre line, its left and right edges */
  c: Pt[];
  l: Pt[];
  r: Pt[];
}

function band(pts: readonly Pt[], half: (y: number) => number): Band {
  const l: Pt[] = [];
  const r: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    // the edges wander a little, as a road's do
    const h = half(pts[i]![1]) * (1 + 0.07 * Math.sin(i * 0.83) + 0.05 * Math.sin(i * 2.1 + 1));
    l.push([pts[i]![0] - ty * h, pts[i]![1] + tx * h]);
    r.push([pts[i]![0] + ty * h, pts[i]![1] - tx * h]);
  }
  return { c: pts.slice(), l, r };
}

const EARTH = '#A08C68';
/** the farm track above the town: earth with a grass crown, a stone wall along each side, gorse at the walls */
export function paintFarmTrack(ctx: CanvasRenderingContext2D, rnd: Rand): void {
  const half = (y: number): number => 2.8 * townScale(y);
  const b = band(FT, half);
  const poly: number[] = [];
  for (const [x, y] of b.l) poly.push(x, y);
  for (let i = b.r.length - 1; i >= 0; i--) poly.push(b.r[i]![0], b.r[i]![1]);
  ctx.fillStyle = rgba(EARTH, 0.92);
  tracePoly(ctx, poly);
  ctx.fill();
  brush(ctx, FT, 1.2, '#8A9452', 0.4, 0.4);
  for (const side of [b.l, b.r]) {
    const s0 = (p: Pt) => townScale(p[1]);
    brushBand(ctx, side.map(([x, y]) => [x + 0.6, y + 1] as Pt), (t) => 1.4 * s0(side[Math.floor(t * (side.length - 1))]!), '#2E3A2C', 0.25, rnd, { layers: 1 });
    brushBand(ctx, side, (t) => 1.6 * s0(side[Math.floor(t * (side.length - 1))]!), '#C2B9A2', 0.85, rnd, { layers: 2, amp: 0.01 });
    for (let i = 0; i < side.length; i += 4) {
      if (!rnd.chance(0.35)) continue;
      const [x, y] = side[i]!;
      const sc = townScale(y);
      dab(ctx, x + rnd.range(-1, 1), y - 1.2 * sc, 2.6 * sc, 1.5 * sc, '#3E5234', 0.75, rnd, 3);
      dab(ctx, x, y - 1.8 * sc, 0.5 * sc, 0.4 * sc, '#E2BE3C', 0.85, rnd, 1);
    }
  }
}
