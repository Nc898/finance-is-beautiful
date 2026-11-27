/**
 * The land, built from planes and painted once, back to front:
 *  - the far headland: paler and cooler, its seaward end a cliff dropping to the horizon, fields only hinted;
 *  - the main hill behind the town: moor and granite tors on the ridge, then a patchwork of walled fields (Cornish
 *    stone hedges, with gorse and thorn along them) that grow toward the viewer, a cloud's shadow passing over, the
 *    haze thickening toward the top;
 *  - (the town is painted here by buildings.ts, in the combe between the hill and the headland);
 *  - the headland spur in front of the town: coastal heath (gorse, heather, rust bracken, granite outcrops) lit on its
 *    seaward slope and turning into shade along its back edge, where it hides the first houses; its seaward face a
 *    cliff of jointed granite facets down to a shore of boulders, weed and foam; a coastguard lookout on its crest.
 * Everything is world units under the camera's transform. Positions come from one seeded generator and the brushwork
 * from another, so culling what is off screen never moves anything that is on it.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { BASIN, HOME_PLAN, HORIZON, QUAY_FRONT, SHORE } from './geom';
import { backrun, dab, gradeFill, pen, smoothPts, wash, xOn, yOn, type Pt } from './art';
import { brushBand, paintStone } from './paintkit';
import { paintFarmTrack } from './roads';
import { brush, flat, mix, paintForm, speckle, spriteCtx } from './boatInk';

export interface ViewRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** the far headland's skyline: a cliff at the seaward end, then a long back rising behind the main hill */
const FAR_HEAD: readonly Pt[] = [
  [584, 262], [588, 254], [593, 246], [598, 239], [604, 233], [614, 229], [634, 226], [664, 222], [700, 216], [748, 208],
  [800, 199], [860, 190], [930, 181], [1010, 172], [1110, 162], [1240, 150], [1380, 138], [1560, 126], [1760, 116], [1900, 110],
];
/** the main hill's ridge (world points, left to right): granite tors at 1166 and 1490 */
export const RIDGE: readonly Pt[] = [
  [694, 266], [712, 253], [742, 241], [784, 228], [832, 212], [884, 196], [936, 180], [990, 164], [1044, 150], [1098, 139],
  [1134, 132], [1152, 123], [1166, 118], [1182, 122], [1200, 129], [1252, 121], [1312, 111], [1380, 102], [1440, 95],
  [1468, 89], [1488, 85], [1510, 89], [1570, 84], [1660, 83],
  // (home port on the coast: the hill's east shoulder comes down to the sea past the basin)
  [1760, 91], [1830, 98], [1884, 111], [1936, 116], [1990, 138], [2046, 166], [2094, 175], [2150, 208], [2212, 232],
  [2268, 276], [2326, 296], [2384, 344], [2436, 398], [2492, 446], [2544, 524], [2592, 626], [2622, 744],
];
/** the headland spur's crest and back edge, from its tip down to the mole's root: the town lies behind it */
const SPUR: readonly Pt[] = [
  [694, 266], [704, 259], [722, 252], [744, 246], [756, 242], [766, 240], [776, 243], [792, 248], [806, 249], [820, 244],
  [834, 239], [846, 238], [860, 242], [874, 249], [888, 258], [900, 268], [908, 276], [920, 286], [929, 300], [938, 316],
  [948, 330], [955, 350], [960, 366], [967, 384], [972, 400], [975, 414], [981, 432], [986, 452], [988, 470], [993, 492],
  [996, 512], [997, 530], [996, 548], [990, 566],
];
/** the spur's spine: where its seaward slope (lit) turns over into its back slope (in shade) */
const SPINE: readonly Pt[] = [
  [700, 262], [766, 250], [840, 250], [870, 268], [882, 300], [914, 332], [912, 372], [946, 410], [940, 450], [974, 500],
  [976, 540], [986, 562],
];

const RIDGE_S = smoothPts(RIDGE, 5);
/**
 * the shore as painted: SHORE (from the mole's root up to the tip) with small points and coves worked into it, never
 * more than a few px toward the sea (the boats keep well clear of it)
 */
const SHORE_J: Pt[] = smoothPts(SHORE, 4).map(([x, y], i, a) => {
  if (i === 0 || i === a.length - 1) return [x, y] as Pt;
  const o = 3.2 * Math.sin(i * 0.83 + 1) + 2.2 * Math.sin(i * 2.31) + 1.2 * Math.sin(i * 4.7);
  return [x - 0.71 * o, y + 0.7 * o] as Pt;
});
const SPUR_S = smoothPts(SPUR, 3);
const SPINE_S = smoothPts(SPINE, 5);
const FAR_S = smoothPts(FAR_HEAD, 4);
/** the spur's back edge (its descending part), for x at y */
const SPUR_BACK = SPUR_S.filter(([x]) => x >= 898);

/** y of the hill's ridge at x */
export function ridgeY(x: number): number {
  return yOn(RIDGE_S, x);
}
/** x of the shore at world y (the land is to its right), between the headland's tip and the mole's root */
export function shoreX(y: number): number {
  return xOn(SHORE, y);
}
/** x of the spur's back edge at y (300 ... 566): the town is to its right; a house left of it is hidden */
export function spurBackX(y: number): number {
  return xOn(SPUR_BACK, y);
}

/**
 * where the walled fields begin on the hill behind the headland: a field wall that follows the landform down the
 * slope, with rough grazing and heath between it and the headland's back (the two grade into each other)
 */
const FIELD_EDGE: readonly Pt[] = [
  [862, 196], [880, 206], [894, 224], [904, 246], [926, 262], [944, 276], [950, 300], [970, 322], [988, 344], [992, 370],
  [1010, 392], [1024, 416], [1020, 440], [1036, 470],
];
const FIELD_EDGE_S = smoothPts(FIELD_EDGE, 4);
const edgeX = (y: number): number => xOn(FIELD_EDGE_S, y);

/** how far up the hill a point is: 0 at the ridge's height (far) ... 1 at the harbor (near), for scale and haze */
export function depthAt(y: number): number {
  return clamp((y - 90) / (610 - 90), 0, 1);
}

const HAZE = '#C9CDC6';
/**
 * how far right things are planned: fixed, so the plan (every position, colour and shape) is the same whatever the
 * screen shows; only the painting is culled to the view (a very wide screen extends it)
 */
const genX1 = (): number => HOME_PLAN.x1;

/** the far headland's skyline as painted: the plan's line with a little life in it (none at the cliff's top) */
const FAR_SKY: Pt[] = (() => {
  const nz = makeNoise2D(7313);
  return FAR_S.map(([x, y]) => {
    const k = clamp((x - 612) / 50, 0, 1);
    return [x, y + k * ((nz(x * 0.011, 0.3) - 0.5) * 5.5 + (nz(x * 0.045, 1.7) - 0.5) * 1.6)] as Pt;
  });
})();

/** the far headland's outline (world): its skyline, down to the horizon behind the main hill */
export function farHeadPoly(): number[] {
  const poly = flat(FAR_SKY);
  poly.push(HOME_PLAN.x1, FAR_SKY[FAR_SKY.length - 1]![1], HOME_PLAN.x1, 330, 790, 330, 694, HORIZON);
  return poly;
}

/** the main hill's outline (harbor frame): its ridge down the east shoulder to the sea, the shore along the quay's
 *  front (the basin cut out of it), the quay's west corner and the spur's shore */
export function hillPoly(): number[] {
  const land = flat(RIDGE_S);
  // (the basin's east side: the shoulder's foot running down into it on a slant, not a cut)
  land.push(BASIN.x1 + 6, QUAY_FRONT.waterY + 2, BASIN.x1 - 14, 724, BASIN.x1 - 40, 700, BASIN.x1 - 62, 676, BASIN.x1 - 84, 656, BASIN.x1 - 100, BASIN.backY);
  land.push(BASIN.x0, BASIN.backY, BASIN.x0, QUAY_FRONT.waterY + 2);
  land.push(QUAY_FRONT.x0, QUAY_FRONT.waterY + 2, 998, 640);
  for (const [x, y] of SHORE_J) land.push(x, y);
  return land;
}

/** the east shoulder's back edge (harbor frame): the town stops short of it, the shoulder's heath in front */
const SHOULDER: readonly Pt[] = [
  [BASIN.x1 + 2, 744], [BASIN.x1 - 40, 700], [BASIN.x1 - 84, 660], [1788, 620], [1800, 560], [1838, 520], [1880, 482], [1930, 446],
  [1990, 410], [2060, 376], [2140, 350],
];
const SHOULDER_S = smoothPts(SHOULDER, 4);
/** x of the shoulder's back edge at y (harbor frame): a building whose right side passes it is not built */
export function shoulderX(y: number): number {
  return xOn(SHOULDER_S, Math.max(352, Math.min(742, y)));
}

/**
 * the far headland, miles off: cool and pale, but still land. Its skyline rises and dips a little; its upper slope
 * catches the light; shallow combes run down its face; a patchwork of fields and hedges is only hinted, with a farm
 * or two; its seaward end a cliff with a lit face and a shaded flank, foam at its foot. Mist lies at its foot, and in
 * the valley where it runs back behind the main hill (so the two never meet at a seam).
 */
function paintFarHead(ctx: CanvasRenderingContext2D, rnd: Rand): void {
  const sky = FAR_SKY;
  const skyY = (x: number): number => yOn(sky, x);
  const poly = farHeadPoly();
  gradeFill(ctx, poly, 0, 110, 0, HORIZON, [
    [0, '#9EACA8', 0.96],
    [0.45, '#A9B5AE', 0.96],
    [1, '#C5CCC5', 0.96],
  ]);
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // the lit upper slope: a warm grey-green glaze just under the skyline, and a cooler wet edge right along it
  const under = (dy: number): Pt[] => {
    const l: Pt[] = [];
    for (let x = 600; x <= 1400; x += 12) l.push([x, skyY(x) + dy]);
    return l;
  };
  brushBand(ctx, under(9), () => 9, '#B2B79E', 0.3, rnd, { layers: 3, amp: 0.04 });
  brushBand(ctx, under(0.8), () => 1.4, '#7E8E92', 0.3, rnd, { layers: 2, amp: 0.03 });
  // combes: shallow valleys down its face, a cool shade on their far side, the near side lit
  for (let k = 0; k < 5; k++) {
    const x0 = 650 + k * 62 + rnd.range(-12, 12);
    const y0 = skyY(x0) + rnd.range(2, 5);
    const line: Pt[] = [];
    for (let t = 0; t <= 1.001; t += 0.2) line.push([x0 - t * rnd.range(16, 26), y0 + t * (HORIZON - y0) * 0.9]);
    brushBand(ctx, line, (t) => 3 + 9 * t, '#8796A0', 0.14, rnd, { layers: 2, amp: 0.06 });
    brushBand(ctx, line.map(([a, b]) => [a - 6, b] as Pt), (t) => 2 + 5 * t, '#C9CDB4', 0.12, rnd, { layers: 2, amp: 0.06 });
  }
  // the field patchwork, barely there: rows of soft blocks in muted greens and buffs, narrowing toward the top
  const FIELD = ['#A6B29C', '#B2B49C', '#9DAA9A', '#B5AE98', '#A2AE9F', '#AAA894'];
  let off = 7;
  for (let row = 0; row < 9; row++) {
    const h = 4 + row * 1.15;
    let x = 628 + rnd.range(0, 16);
    while (x < 1000) {
      const w = rnd.range(16, 34) * (1 + row * 0.06);
      const ya = (xx: number) => skyY(xx) + off;
      const yb = (xx: number) => skyY(xx) + off + h;
      const blk = [x, ya(x), x + w, ya(x + w), x + w - 1.5, yb(x + w), x - 1.5, yb(x)];
      if (rnd.chance(0.75)) wash(ctx, blk, rnd.pick(FIELD), rnd.range(0.16, 0.3), rnd, 2, 0.02);
      // a hedge down its side now and then
      if (rnd.chance(0.5)) pen(ctx, [[x + w, ya(x + w)], [x + w - 1.5, yb(x + w)]], rnd, { color: '#66787C', alpha: 0.14, w: 0.3, dash: [3, 6], gap: [0.5, 2] });
      x += w;
    }
    // the hedge along the row's foot, broken
    const line: Pt[] = [];
    for (let xx = 624; xx < 1000; xx += 12) line.push([xx, skyY(xx) + off + h]);
    pen(ctx, line, rnd, { color: '#66787C', alpha: 0.15, w: 0.32, dash: [7, 16], gap: [2, 8], wob: 0.2 });
    off += h + rnd.range(0.5, 1.5);
  }
  // trees by the hedges, a farm or two: small dark dabs, pale specks of whitewash
  for (let i = 0; i < 30; i++) {
    const x = rnd.range(632, 990);
    const y = skyY(x) + rnd.range(5, 52);
    dab(ctx, x, y, rnd.range(1.4, 3.2), rnd.range(0.9, 1.6), rnd.pick(['#7C8C86', '#84928A', '#748480']), 0.32, rnd, 2);
  }
  for (const [fx, fd] of [[688, 22], [774, 34], [846, 16]] as [number, number][]) {
    const fy = skyY(fx) + fd;
    dab(ctx, fx, fy, 2.2, 0.9, '#E6E6DC', 0.75, rnd, 2);
    dab(ctx, fx + 0.5, fy - 0.9, 2.2, 0.5, '#8C969A', 0.4, rnd, 1);
    dab(ctx, fx - 3.2, fy - 0.2, 1.8, 1.4, '#6E807C', 0.38, rnd, 2);
  }
  // the cliff at its seaward end: a pale lit face, a cool shaded flank, joints, foam at its foot
  const cliff = [584, HORIZON, 588, 254, 593, 246, 598, 239, 604, 233, 611, 236, 616, 246, 620, 256, 622, HORIZON];
  wash(ctx, cliff, '#BEC3C0', 0.72, rnd, 2, 0.02);
  wash(ctx, [604, 233, 611, 236, 616, 246, 620, 256, 622, HORIZON, 609, HORIZON, 607, 246], '#8E9AA0', 0.32, rnd, 2, 0.03);
  dab(ctx, 593, 247, 4, 6, '#E2E2DA', 0.35, rnd, 2);
  for (let i = 0; i < 5; i++) {
    const x = rnd.range(589, 618);
    pen(ctx, [[x, skyY(x) + 3], [x + rnd.range(-1.5, 1), HORIZON - 1]], rnd, { color: '#748288', alpha: 0.2, w: 0.3, dash: [3, 6], gap: [1, 3] });
  }
  brushBand(ctx, [[580, HORIZON - 0.6], [600, HORIZON - 1.2], [624, HORIZON - 0.8], [660, HORIZON - 0.5]], () => 1.1, '#F4F4EE', 0.55, rnd, { layers: 2, amp: 0.05 });
  // the mist lying at its foot
  const m = ctx.createLinearGradient(0, HORIZON - 30, 0, HORIZON);
  m.addColorStop(0, 'rgba(226,229,222,0)');
  m.addColorStop(1, 'rgba(226,229,222,0.78)');
  ctx.fillStyle = m;
  ctx.fillRect(560, HORIZON - 30, 520, 30);
  // and in the valley where it runs back behind the main hill: soft layers lying along the main hill's skyline
  const valley = RIDGE_S.filter(([x]) => x < 1020).map(([x, y]) => [x, y - 5] as Pt);
  brushBand(ctx, valley, () => 22, '#DDE0D8', 0.1, rnd, { layers: 3, amp: 0.05 });
  brushBand(ctx, valley.map(([a, b]) => [a, b + 3] as Pt), () => 11, '#E2E4DC', 0.15, rnd, { layers: 3, amp: 0.05 });
  ctx.restore();
}

/** the walled fields on the main hill: bands between contours, cut by walls down the slope, each its own wash */
function paintFields(ctx: CanvasRenderingContext2D, pos: Rand, rnd: Rand, view: ViewRect): void {
  const nz = makeNoise2D(4471);
  // contours: the ridge's shape, smoothed, then steps that widen toward the viewer
  const smoothRidge = (x: number): number => {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += ridgeY(x + k * 40);
    return s / 5;
  };
  const offs: number[] = [];
  let off = 18;
  let gap = 8.5;
  while (off < 470) {
    offs.push(off);
    off += gap * pos.range(0.8, 1.25);
    gap *= 1.2;
  }
  const contour = (k: number, x: number): number => {
    const o = offs[k]!;
    return smoothRidge(x) + o * (1 + 0.16 * Math.sin(x * 0.0042 + k * 1.3)) + o * 0.035 * Math.sin(x * 0.014 + k * 2.1) + (3 + o * 0.08) * (nz(x * 0.008, k * 0.7) - 0.5);
  };
  const xL = 740;
  const xR = genX1();
  // the fields stop where the hill turns down its east shoulder (rough ground and heath there, painted with the moor);
  // they are still planned beyond it, so nothing planned after them moves
  const FIELDS_END = 1950;
  const PAL: [string, number][] = [
    ['#8A9256', 4], // pasture, dulled by the autumn
    ['#7A8850', 4],
    ['#9C9C5E', 3],
    ['#AA9C60', 2.4], // rough grazing
    ['#B8A26A', 2.2], // stubble
    ['#957254', 1.6], // ploughed
    ['#A2683E', 1.4], // bracken
    ['#6E7C4A', 2],
  ];
  const tot = PAL.reduce((s, p) => s + p[1], 0);
  const pickCol = (): string => {
    let r = pos.next() * tot;
    for (const [c, w] of PAL) if ((r -= w) <= 0) return c;
    return PAL[0]![0];
  };
  interface Wall {
    pts: Pt[];
    d: number;
  }
  const walls: Wall[] = [];
  const bushes: [number, number, number][] = [];
  for (let k = 0; k < offs.length - 1; k++) {
    const ya = (x: number) => contour(k, x);
    const yb = (x: number) => contour(k + 1, x);
    const mid = (ya(1200) + yb(1200)) / 2;
    const d = depthAt(mid);
    if (mid > 446) break;
    const slant = pos.range(0.15, 0.55);
    // the band's first field starts at the field wall (where the rough ground ends)
    let x = edgeX(ya(1000)) + pos.range(-4, 4);
    const bandStart = x;
    let prevTop = x;
    let prevBot = edgeX(yb(1000));
    void xL;
    while (x < xR) {
      const w = (34 + 120 * d) * pos.range(0.55, 1.5);
      const xt = x + w;
      const h = Math.max(1.5, yb(xt) - ya(xt));
      const sw = slant + pos.range(-0.18, 0.18);
      const xbA = prevBot;
      const xbB = xt - sw * h;
      const top: Pt[] = [];
      for (let xx = prevTop; xx <= xt; xx += 10) top.push([xx, ya(xx)]);
      top.push([xt, ya(xt)]);
      const bot: Pt[] = [];
      for (let xx = xbB; xx >= xbA; xx -= 10) bot.push([xx, yb(xx)]);
      bot.push([xbA, yb(xbA)]);
      const poly = flat([...top, ...bot]);
      // the fields next to the rough ground are rough grazing themselves, more often than not
      const rough = x === bandStart && pos.chance(0.6);
      const col = rough ? pos.pick(['#A39A62', '#98925C', '#AE9E66']) : pickCol();
      // aerial perspective: the far fields paler and cooler, less saturated
      const c = mix(col, HAZE, 0.5 * (1 - d) * (1 - d));
      const mx = (prevTop + xt) / 2;
      const fa = pos.range(0.45, 0.7);
      if (mx > view.x0 - 200 && mx - w < view.x1 + 100 && xt < FIELDS_END) {
        wash(ctx, poly, c, fa, rnd, 2, 0.012);
        // light on the upper left of each field, a darker drift to the lower right
        ctx.save();
        tracePoly(ctx, poly);
        ctx.clip();
        dab(ctx, prevTop + w * 0.3, ya(prevTop) + h * 0.3, w * 0.45, h * 0.4, mix(c, '#FFF6DC', 0.45), 0.22, rnd, 3);
        dab(ctx, xt - w * 0.2, yb(xt) - h * 0.2, w * 0.4, h * 0.35, mix(c, '#2E3A30', 0.4), 0.16, rnd, 3);
        if (col === '#9A7656') {
          // furrows along the contour
          for (let f = 0.1; f < 1; f += 0.08 + 0.08 * (1 - d)) {
            const line: Pt[] = [];
            for (let xx = xbA - 4; xx <= xt + 4; xx += 8) line.push([xx, ya(xx) + (yb(xx) - ya(xx)) * f]);
            pen(ctx, line, rnd, { color: '#4A3428', alpha: 0.34, w: 0.3 + 0.35 * d, dash: [6, 14], gap: [0.6, 3], wob: 0.15 });
            pen(ctx, line.map(([a, b]) => [a, b - 0.6 - 0.6 * d] as Pt), rnd, { color: '#D8BC94', alpha: 0.22, w: 0.25 + 0.2 * d, dash: [4, 12], gap: [1, 4], wob: 0.15 });
          }
        } else if (d > 0.3) {
          for (let i = 0; i < 6 + 10 * d; i++) {
            const px = rnd.range(xbA, xt);
            const py = ya(px) + rnd.range(0.15, 0.9) * h;
            brush(ctx, [[px, py], [px + 2 * d, py - 2.2 * d - 0.6]], 0.5 + 0.7 * d, mix(c, '#3E4A30', 0.35), 0.3, 0.85);
          }
        }
        ctx.restore();
      }
      // the wall down the slope on this field's right (sometimes missing: two fields thrown into one)
      if (pos.chance(0.82) && xt < FIELDS_END) {
        const wl: Pt[] = [];
        for (let t = 0; t <= 1.001; t += 0.25) {
          const yy = ya(xt) + h * t;
          wl.push([xt - sw * h * t + Math.sin(t * Math.PI) * pos.range(-2, 2) + pos.range(-0.5, 0.5), yy]);
        }
        walls.push({ pts: wl, d });
      }
      prevTop = xt;
      prevBot = xbB;
      x = xt;
    }
    // the contour wall along the band's foot, broken in places
    for (let xx = edgeX(yb(1000)); xx < xR; ) {
      const len = pos.range(80, 260) * (0.5 + d);
      if (pos.chance(0.8) && yb(xx) < 372 && xx + len < FIELDS_END) {
        const wl: Pt[] = [];
        for (let u = xx; u <= xx + len; u += 9) wl.push([u, yb(u)]);
        walls.push({ pts: wl, d: depthAt(yb(xx)) });
        // gorse and thorn along it
        for (let u = xx; u < xx + len; u += pos.range(16, 70)) if (pos.chance(0.45)) bushes.push([u, yb(u), d]);
      }
      xx += len + pos.range(4, 26) * (0.5 + d);
    }
  }
  // the walls: a pale stone top lit from the left, its shadow on the downhill side, stones stated near the viewer
  for (const w of walls) {
    const mx = w.pts[0]![0];
    if (mx > view.x1 + 60 || w.pts[w.pts.length - 1]![0] < view.x0 - 60) continue;
    const d = w.d;
    const wd = 0.8 + 1.8 * d;
    const stone = mix('#C3BAA4', HAZE, 0.4 * (1 - d));
    brushBand(ctx, w.pts.map(([a, b]) => [a + 0.5, b + wd * 0.7] as Pt), () => wd * 1.1, '#2F3A2C', 0.22 + 0.2 * d, rnd, { layers: 1 });
    brushBand(ctx, w.pts, () => wd, stone, 0.62 + 0.25 * d, rnd, { layers: 2, bristles: d > 0.4 ? 2 : 0, amp: 0.02 });
    if (d > 0.35) pen(ctx, w.pts.map(([a, b]) => [a, b + wd * 0.45] as Pt), rnd, { alpha: 0.28 + 0.2 * d, w: 0.3 + 0.25 * d, dash: [2 + 3 * d, 5 + 6 * d], gap: [0.6, 2.4] });
  }
  for (const [x, y, d] of bushes) {
    if (x < view.x0 - 40 || x > view.x1 + 40) continue;
    const r = (2 + 6 * d) * rnd.range(0.6, 1.3);
    const gorse = rnd.chance(0.55);
    const c = gorse ? '#3E5234' : rnd.pick(['#5A4A3A', '#6B5236', '#4C5838']);
    dab(ctx, x, y - r * 0.4, r * 1.3, r * 0.75, mix(c, HAZE, 0.35 * (1 - d)), 0.75, rnd, 3);
    dab(ctx, x - r * 0.4, y - r * 0.8, r * 0.6, r * 0.35, mix(c, '#E6E0B8', 0.4), 0.4, rnd, 2);
    if (gorse && d > 0.3) for (let k = 0; k < 4; k++) dab(ctx, x + rnd.gauss() * r * 0.5, y - r * 0.5 + rnd.gauss() * r * 0.25, 0.6 + 0.4 * d, 0.5 + 0.3 * d, '#E2BE3C', 0.8, rnd, 1);
  }
  // copses: small woods in the hollows and along the walls, a few trees in a hedge, in late-autumn colour
  for (let i = 0; i < 16; i++) {
    const w = walls[Math.floor(pos.next() * walls.length)];
    if (!w) continue;
    const at = w.pts[Math.floor(pos.next() * w.pts.length)]!;
    const d = w.d;
    const n = pos.int(5, 16);
    if (at[1] > 420 || at[0] < view.x0 - 60 || at[0] > view.x1 + 60) continue;
    const r = 2 + 4.5 * d;
    dab(ctx, at[0] + r, at[1] + r * 0.3, r * (2 + n * 0.25), r * 0.6, '#26302A', 0.3, rnd, 2);
    for (let k = 0; k < n; k++) {
      const tx = at[0] + rnd.gauss() * r * (1 + n * 0.12);
      const ty = at[1] - rnd.range(0, r * 0.8) + rnd.gauss() * r * 0.3;
      const c = mix(rnd.pick(['#3C5234', '#4C5E3A', '#7A5A34', '#8E6A3A', '#5A4A36', '#A8783E']), HAZE, 0.4 * (1 - d) * (1 - d));
      dab(ctx, tx, ty, r * rnd.range(0.7, 1.1), r * rnd.range(0.55, 0.85), c, 0.8, rnd, 3);
      dab(ctx, tx - r * 0.3, ty - r * 0.35, r * 0.45, r * 0.3, mix(c, '#F4E6B8', 0.35), 0.45, rnd, 2);
    }
  }
  // the hill's own modelling: broad soft swells lit on their upper left, hollows in a cool shade between them
  for (let i = 0; i < 7; i++) {
    const x0 = pos.range(860, 1700);
    const y0 = pos.range(160, 400);
    const line: Pt[] = [];
    for (let k = 0; k <= 8; k++) line.push([x0 + k * 38, y0 - k * 7 + Math.sin(k * 0.9 + i) * 6]);
    const lit = i % 2 === 0;
    brushBand(ctx, line, (t) => (18 + 30 * depthAt(y0)) * Math.sin(Math.PI * t), lit ? '#F2E4B8' : '#34443C', lit ? 0.1 : 0.12, rnd, { layers: 3, amp: 0.06 });
  }
}

/** the moor along the ridge: heather, bracken and gorse, and granite tors standing up on the skyline */
function paintMoor(ctx: CanvasRenderingContext2D, pos: Rand, rnd: Rand, view: ViewRect): void {
  const x1 = Math.min(HOME_PLAN.x1, view.x1 + 40);
  for (let i = 0; i < 900; i++) {
    const x = pos.range(700, genX1());
    const y = ridgeY(x) + 2 + Math.pow(pos.next(), 1.6) * 34;
    const c = pos.pick(['#8A6A5C', '#9C7A5E', '#A9774A', '#6E6A4E', '#8C8458', '#B39A68', '#5E6844']);
    if (x > x1 || x < view.x0 - 20) continue;
    const L = rnd.range(2, 5);
    brush(ctx, [[x, y], [x + L * 0.5, y - L]], rnd.range(0.6, 1.3), mix(c, HAZE, 0.35), rnd.range(0.25, 0.5), 0.85);
  }
  // (the tors stand on the skyline: see paintTors)
}

/**
 * the moor's own colour between the top fields and the skyline (on its own generators, so nothing planned before it
 * moves): broad drifts of heather, dead bracken and bleached grass along the contour, hazed with distance and fading
 * down over the top fields; old walls tumbled into the heath; a few small flocks on the top fields; and the very
 * top edge paled, so the hill melts into the sky rather than being cut out of it
 */
function paintMoorland(ctx: CanvasRenderingContext2D, seed: number, view: ViewRect): void {
  const pos = new Rand(seed + 11);
  const rnd = new Rand(seed + 12);
  const X0 = 700;
  const X1 = genX1();
  const DRIFT = ['#8E7470', '#9A7E6A', '#A87848', '#B9B286', '#7E7A5A', '#6F6458', '#A9A070'];
  for (let i = 0; i < 190; i++) {
    const x = pos.range(X0, X1);
    const t = Math.pow(pos.next(), 1.4);
    const y = ridgeY(x) + 3 + t * 46;
    const col = pos.pick(DRIFT);
    const rx = pos.range(14, 46) * (0.7 + 0.6 * t);
    const ry = pos.range(2.4, 5.5) * (0.7 + 0.6 * t);
    if (x + rx < view.x0 || x - rx > view.x1) continue;
    dab(ctx, x, y, rx, ry, mix(col, HAZE, 0.36 - 0.16 * t), 0.34 * (1 - 0.55 * t), rnd, 3, -0.14);
  }
  // old walls, tumbled: lines of loose stones along the contour that come and go
  for (let i = 0; i < 11; i++) {
    const x = pos.range(880, X1 - 80);
    const len = pos.range(30, 100);
    const dy = pos.range(7, 22);
    if (x > view.x1 + 20 || x + len < view.x0 - 20) continue;
    const wl: Pt[] = [];
    for (let u = x; u <= x + len; u += 8) wl.push([u, ridgeY(u) * 0.6 + ridgeY(u - 40) * 0.2 + ridgeY(u + 40) * 0.2 + dy]);
    pen(ctx, wl.map(([a, b]) => [a + 0.4, b + 0.8] as Pt), rnd, { color: '#3E4636', alpha: 0.2, w: 0.45, dash: [3, 8], gap: [1.5, 7], wob: 0.25 });
    pen(ctx, wl, rnd, { color: '#B8B4A4', alpha: 0.5, w: 0.6, dash: [3, 8], gap: [1.5, 7], wob: 0.25 });
  }
  // small flocks grazing the top fields, each sheep a pale fleck with a dark head and a shadow
  for (let g = 0; g < 6; g++) {
    const gx = pos.range(1000, Math.min(X1, 1880));
    const gy = ridgeY(gx) + pos.range(16, 64);
    const n = pos.int(3, 8);
    const sc = 0.55 + 1.3 * depthAt(gy);
    for (let k = 0; k < n; k++) {
      const sx = gx + pos.gauss() * 9 * sc;
      const sy = gy + pos.gauss() * 2.2 * sc;
      const dir = pos.chance(0.5) ? 1 : -1;
      if (sx < view.x0 || sx > view.x1) continue;
      dab(ctx, sx + 0.5 * sc, sy + 0.55 * sc, 1.3 * sc, 0.32 * sc, '#36402E', 0.28, rnd, 1);
      dab(ctx, sx, sy, 1.05 * sc, 0.62 * sc, '#ECE8DA', 0.92, rnd, 2);
      dab(ctx, sx + dir * 1.05 * sc, sy - 0.05 * sc, 0.34 * sc, 0.3 * sc, '#4A4640', 0.8, rnd, 1);
    }
  }
  // the top edge paled: the last few units of the hill take on the sky's haze
  const edge: Pt[] = [];
  for (let x = 690; x <= X1; x += 12) edge.push([x, ridgeY(x) + 2.2]);
  brushBand(ctx, edge, () => 4.4, HAZE, 0.26, rnd, { layers: 3, amp: 0.04 });
}

/** the tors: piles of granite slabs weathered round, standing up off the skyline (over the sky, on their own generator) */
function paintTors(ctx: CanvasRenderingContext2D, seed: number): void {
  const rnd = new Rand(seed + 16);
  // tors: low piles of granite slabs weathered round, bedded into the top of the knoll, lit on the left, a loose
  // block or two fallen at their foot (hazed like everything at that distance)
  for (const [tx, s] of [[1166, 0.8], [1490, 0.9], [1018, 0.5]] as [number, number][]) {
    const by = ridgeY(tx) + 2.4;
    const piles = s > 0.7 ? 3 : 2;
    for (let p = 0; p < piles; p++) {
      const px = tx + (p - (piles - 1) / 2) * 8.5 * s + rnd.range(-1.5, 1.5) * s;
      const tall = p === 1 ? rnd.int(4, 5) : rnd.int(2, 4);
      let y = by + rnd.range(0, 1) * s;
      for (let k = 0; k < tall; k++) {
        const w = (10.5 - k * 1.6) * s * rnd.range(0.8, 1.15);
        const h = 2.9 * s * rnd.range(0.8, 1.2);
        const x = px + rnd.range(-1.6, 1.6) * s - w / 2;
        const slab = [x, y, x - w * 0.04, y - h * 0.55, x + w * 0.12, y - h, x + w * 0.85, y - h * 1.04, x + w * 1.02, y - h * 0.4, x + w * 0.95, y];
        paintForm(ctx, slab, mix(rnd.pick(['#9C9A90', '#949288', '#A49E90']), HAZE, 0.38), rnd, { alpha: 0.96, layers: 2, lite: true, speck: 4, ink: '#3A3A36', inkA: 0.34, inkW: 0.26, light: '#E2DED0', shade: '#62666A' });
        y -= h * 0.9;
      }
    }
    for (let k = 0; k < 2; k++) {
      const bx = tx + rnd.range(10, 18) * s * (k ? -1 : 1);
      const bw = rnd.range(3, 5) * s;
      const bb = ridgeY(bx) + rnd.range(2, 4) * s;
      paintForm(ctx, [bx - bw / 2, bb, bx - bw * 0.4, bb - bw * 0.45, bx + bw * 0.3, bb - bw * 0.5, bx + bw / 2, bb], mix('#A4A296', HAZE, 0.35), rnd, { alpha: 0.9, layers: 2, lite: true, speck: 3, ink: '#3A3A36', inkA: 0.35, inkW: 0.25, light: '#E8E4D6', shade: '#5C6066' });
    }
  }
}

/**
 * the skyline itself, over the sky: heather and grass standing a hair above it in clumps, and a few thorns bent by
 * the wind off the sea, so the edge is a living line rather than a cut (on its own generators)
 */
function paintSkyline(ctx: CanvasRenderingContext2D, seed: number, view: ViewRect): void {
  const pos = new Rand(seed + 13);
  const rnd = new Rand(seed + 14);
  const nz = makeNoise2D(seed + 15);
  paintTors(ctx, seed);
  const TUFT = ['#7E7A5A', '#8E7470', '#9A8A5E', '#6F6458'];
  for (let x = 700; x < genX1(); x += pos.range(1.4, 3.6)) {
    const dens = nz(x * 0.02, 0.5);
    const keep = pos.next() < dens * dens * 1.3;
    const L = pos.range(0.8, 2.3);
    const lean = pos.range(0.1, 0.55);
    const col = pos.pick(TUFT);
    if (!keep || x < view.x0 - 10 || x > view.x1 + 10) continue;
    const y = ridgeY(x) + 1.1;
    brush(ctx, [[x, y], [x + lean * L, y - L]], rnd.range(0.4, 0.75), mix(col, HAZE, 0.42), rnd.range(0.35, 0.6), 0.85);
  }
  // thorns on the skyline, the house thorn painted small and leaning with the wind, the sky's haze over it
  const S = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
  for (const [tx, ts] of [[972, 0.8], [1064, 1], [1238, 0.9], [1334, 1.1], [1626, 1], [1752, 1.2]] as [number, number][]) {
    if (tx < view.x0 - 20 || tx > view.x1 + 20) continue;
    const sc = 0.34 * ts;
    const W = 46 * sc;
    const H = 30 * sc;
    const ox = 14 * sc;
    const oy = 25 * sc;
    const { cv, ctx: g } = spriteCtx(W, H, S, ox, oy);
    paintTree(g, 0, 0, sc, new Rand(seed * 31 + tx), 'thorn');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = rgba(HAZE, 0.46);
    g.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(cv, tx - ox, ridgeY(tx) + 1.2 - oy, W, H);
  }
}

/** the fall line of the spur's seaward slope (down toward the sea), for its gullies */
const FALL_SEA: Pt = [-0.7, 0.71];

/** a drift of heath: a soft patch of its colour, then tufts (grass, heather, dead bracken) standing up and leaning downwind */
export function heathDrift(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string, rnd: Rand, n: number, sc: number): void {
  backrun(ctx, x, y, rx, ry, col, 0.32, rnd);
  for (let i = 0; i < n; i++) {
    const u = rnd.gauss() * 0.5;
    const v = rnd.gauss() * 0.5;
    const px = x + u * rx;
    const py = y + v * ry;
    const L = rnd.range(1.8, 4.2) * sc;
    const lean = rnd.range(0.2, 0.6);
    const c = rnd.chance(0.25) ? mix(col, '#F0E2B0', 0.4) : rnd.chance(0.3) ? mix(col, '#2E3424', 0.35) : col;
    brush(ctx, [[px, py], [px + lean * L * 0.4, py - L * 0.55], [px + lean * L, py - L]], rnd.range(0.45, 0.9) * sc, c, rnd.range(0.35, 0.65) * (1 - Math.min(0.6, Math.hypot(u, v) * 0.45)), 0.85);
  }
}

/** a granite outcrop: a few rounded blocks, lit on the left, dark in their joints, sitting down into the turf */
export function outcrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, x + 3 * s, y + 0.6 * s, 14 * s, 2.2 * s, '#2A3226', 0.35, rnd, 2);
  const n = rnd.int(2, 4);
  for (let k = 0; k < n; k++) {
    const w = rnd.range(6, 12) * s;
    const h = rnd.range(3, 6) * s;
    const bx = x + (k - n / 2) * w * 0.6 + rnd.range(-2, 2) * s;
    const by = y - (k % 2) * h * 0.4;
    const p = [bx - w / 2, by, bx - w * 0.45, by - h * 0.7, bx - w * 0.2, by - h, bx + w * 0.3, by - h * 0.95, bx + w / 2, by - h * 0.4, bx + w * 0.45, by];
    paintForm(ctx, p, rnd.pick(['#A8A498', '#9C988C', '#B2AC9C']), rnd, { alpha: 0.96, layers: 2, lite: true, speck: 6, ink: '#2E2A26', inkA: 0.5, inkW: 0.35, light: '#F0EAD8', shade: '#4E5258' });
    dab(ctx, bx - w * 0.15, by - h * 0.75, w * 0.18, h * 0.12, rnd.pick(['#D8A043', '#C8C8B0']), 0.5, rnd, 1);
  }
  gorse(ctx, x + rnd.range(-6, 6) * s, y + 1, rnd.range(2, 4) * s, rnd);
}

/** a gorse bush: a clump of dark, spiky strokes, a lit green top, yellow flowers (a few even in late autumn) */
export function gorse(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rnd: Rand): void {
  dab(ctx, x + r * 0.3, y + r * 0.15, r * 1.2, r * 0.3, '#26302A', 0.35, rnd, 2);
  const n = Math.round(10 + r * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd.range(Math.PI * 1.05, Math.PI * 1.95);
    const l = r * rnd.range(0.5, 1.1);
    const bx = x + rnd.gauss() * r * 0.35;
    const by = y - rnd.range(0, r * 0.25);
    brush(ctx, [[bx, by], [bx + Math.cos(a) * l, by + Math.sin(a) * l * 0.7]], rnd.range(0.5, 1) * Math.max(0.6, r * 0.18), rnd.pick(['#2F4030', '#3E5234', '#34462E']), 0.7, 0.9);
  }
  for (let i = 0; i < n * 0.4; i++) {
    const bx = x + rnd.gauss() * r * 0.4 - r * 0.15;
    const by = y - r * rnd.range(0.35, 0.7);
    brush(ctx, [[bx, by], [bx + r * 0.2, by - r * 0.2]], Math.max(0.5, r * 0.14), '#6E8048', 0.5, 0.9);
  }
  for (let i = 0; i < 3 + r * 0.6; i++) dab(ctx, x + rnd.gauss() * r * 0.45, y - r * rnd.range(0.2, 0.75), Math.max(0.4, r * 0.08), Math.max(0.35, r * 0.06), '#E8C43C', 0.85, rnd, 1);
}

/** the headland spur: a seaward slope lit and warm, a back slope in shade, gullies, heath, gorse and granite */
function paintSpur(ctx: CanvasRenderingContext2D, pos: Rand, rnd: Rand): void {
  const poly = headlandPoly();
  const spine = SPINE_S;
  // 1. the seaward slope, warm where the light falls on it
  gradeFill(ctx, poly, 720, 250, 1000, 540, [
    [0, '#B09A62', 0.98],
    [0.4, '#9E905A', 0.98],
    [1, '#7A784C', 0.98],
  ]);
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  // 2. the back slope, turned from the light: from the spine to the back edge, cooler and deeper
  // laid on in soft blooms that gather toward the back edge, so the shade deepens unevenly as the slope turns away
  for (let k = 0; k < 140; k++) {
    const y = pos.range(256, 562);
    const xs = xOn(spine, Math.max(262, Math.min(556, y)));
    const xe = spurBackX(Math.max(300, y));
    if (xe <= xs) continue;
    const u = Math.pow(pos.next(), 0.6);
    const x = xs + (xe - xs) * u;
    const sc = 0.55 + depthAt(y) * 0.95;
    dab(ctx, x, y, rnd.range(6, 16) * sc, rnd.range(3, 7) * sc, pos.chance(0.6) ? '#5E6A44' : '#4E5C40', 0.1 + 0.16 * u, rnd, 3, 0.8);
  }
  // the turn of the slope is soft: blooms of both colours across the spine
  for (let k = 0; k < spine.length; k += 2) {
    const [x, y] = spine[k]!;
    dab(ctx, x + rnd.range(-4, 6), y + rnd.range(-2, 3), rnd.range(8, 16), rnd.range(4, 8), rnd.chance(0.5) ? '#5E6A46' : '#9A9258', 0.3, rnd, 3, 0.6);
  }
  // the spine itself: a soft lit fold just on the sea side of it
  brushBand(ctx, spine.map(([x, y]) => [x - 5, y + 3] as Pt), (t) => 4 + 8 * t, '#D2C084', 0.22, rnd, { layers: 2, amp: 0.05 });
  // 3. gullies running down the seaward slope to the cliff: a shaded hollow with a lit lip on its left
  for (let g = 0; g < 6; g++) {
    const t = 0.12 + g * 0.15 + pos.range(-0.04, 0.04);
    const a = spine[Math.floor(t * (spine.length - 1))]!;
    const len = 50 + 40 * t;
    const line: Pt[] = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      line.push([a[0] + FALL_SEA[0] * len * u + Math.sin(u * 3 + g) * 3, a[1] + FALL_SEA[1] * len * u]);
    }
    brushBand(ctx, line, (u) => (4 + 10 * t) * Math.sin(Math.PI * Math.min(1, u * 1.2 + 0.1)), '#4E5636', 0.28, rnd, { layers: 2, amp: 0.05 });
    brushBand(ctx, line.map(([x, y]) => [x - 5 - 4 * t, y - 3] as Pt), (u) => (2 + 4 * t) * Math.sin(Math.PI * Math.min(1, u * 1.2 + 0.1)), '#E2D298', 0.2, rnd, { layers: 1, amp: 0.05 });
  }
  // 4. heath in drifts: bracken rust, straw grass, heather, olive turf, following the slope
  const drift = ['#B8693C', '#A8582E', '#C9A65A', '#D6C27C', '#8A6260', '#7A6A70', '#7A8A4A', '#5E7040', '#9C8A50'];
  for (let i = 0; i < 110; i++) {
    const y = pos.range(250, 560);
    const xa = Math.max(shoreX(y) + 14, 700);
    const xb = Math.max(xa + 4, spurBackX(Math.max(300, y)) - 2);
    const x = pos.range(xa, xb);
    const sc = 0.55 + depthAt(y) * 0.95;
    const back = x > xOn(spine, Math.max(262, Math.min(556, y)));
    const col = pos.pick(drift);
    heathDrift(ctx, x, y, rnd.range(10, 26) * sc, rnd.range(4, 9) * sc, back ? mix(col, '#3A4636', 0.45) : col, rnd, Math.round(40 + 40 * sc), sc);
  }
  // 5. gorse, in clumps, and granite clitter on the knolls and along the spine
  for (let i = 0; i < 34; i++) {
    const y = pos.range(256, 548);
    const xa = shoreX(y) + 22;
    const xb = Math.max(xa + 4, spurBackX(Math.max(300, y)) - 4);
    const x = pos.range(xa, xb);
    const sc = 0.55 + depthAt(y) * 0.95;
    gorse(ctx, x, y, rnd.range(3, 7) * sc, rnd);
    if (pos.chance(0.4)) gorse(ctx, x + rnd.range(4, 9) * sc, y + rnd.range(-1, 2) * sc, rnd.range(2, 5) * sc, rnd);
  }
  for (const [cx, cy, n] of [[764, 247, 7], [838, 245, 6], [902, 300, 4], [940, 380, 4], [968, 470, 3]] as [number, number, number][]) {
    for (let k = 0; k < n; k++) {
      const sc = 0.55 + depthAt(cy) * 0.95;
      paintStone(ctx, cx + rnd.gauss() * 9 * sc, cy + 2 + rnd.gauss() * 3 * sc, rnd.range(1.8, 4.5) * sc, rnd, { alpha: 0.95 });
    }
  }
  // granite outcrops breaking through the turf
  for (const [ox, oy] of [[786, 262], [858, 266], [826, 330], [884, 360], [918, 420], [900, 470], [944, 506]] as Pt[]) {
    if (ox < shoreX(oy) + 30) continue;
    outcrop(ctx, ox, oy, 0.55 + depthAt(oy) * 0.95, rnd);
  }
  ctx.restore();
  // 6. the outline: a broken pen line on the crest, heavier on the shaded back edge, gorse breaking it in places
  pen(ctx, SPUR_S.filter(([x]) => x < 880), rnd, { alpha: 0.4, w: 0.5, dash: [8, 22], gap: [1, 4] });
  pen(ctx, SPUR_S.filter(([x]) => x >= 880), rnd, { alpha: 0.3, w: 0.5, dash: [8, 26], gap: [1, 5] });
  for (let i = 0; i < 9; i++) {
    const y = 290 + i * 30 + pos.range(-8, 8);
    const sc = 0.55 + depthAt(y) * 0.95;
    gorse(ctx, spurBackX(y) - 1, y + 2, rnd.range(3, 6) * sc, rnd);
  }
  // 7. the coast path along the cliff top, and the lookout on the far knoll
  const path: Pt[] = [];
  for (let y = 274; y < 540; y += 9) path.push([shoreX(y) + 18 + 10 * depthAt(y) + 4 * Math.sin(y * 0.05), y]);
  brushBand(ctx, path, (t) => 0.7 + 1.6 * t, '#DACDA2', 0.55, rnd, { layers: 2, amp: 0.02 });
  paintLookout(ctx, 840, yOn(SPUR_S, 840) + 1.6, 0.62, rnd);
}

/** the coastguard lookout: a small whitewashed hut with a slate roof and a flagstaff */
function paintLookout(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  dab(ctx, 4, 0.5, 18, 2.4, '#2C3A30', 0.4, rnd, 2);
  paintForm(ctx, [-10, 0, -10, -11, -16, -13, -16, -2], '#F0EAD8', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 4, ink: '#3A2E24', inkA: 0.5, inkW: 0.35 });
  paintForm(ctx, [-10, 0, 10, 0, 10, -11, -10, -11], '#E2DACA', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 6, ink: '#3A2E24', inkA: 0.55, inkW: 0.4 });
  paintForm(ctx, [-12, -10.5, 12, -10.5, 6, -17, -16, -17, -18, -12.6], '#5C6874', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 4, ink: '#2A2622', inkA: 0.55, inkW: 0.4 });
  ctx.fillStyle = '#2E3A44';
  ctx.fillRect(-6, -8, 4, 4);
  ctx.fillRect(2, -8, 4, 4);
  brush(ctx, [[14, 0], [14, -30]], 0.8, '#3A3430', 0.9, 0.95);
  brush(ctx, [[14, -29], [20, -27.6], [14, -26]], 1.6, '#B4533E', 0.85, 0.6);
  ctx.restore();
}

/** the cliff: jointed granite facets between the shore and the cliff top, then boulders, weed and foam at the foot */
/** the harbor frame's y below which the spur's cliff stands in the sea (on the coast) */
const SEA_FROM = 600;

function paintCliff(ctx: CanvasRenderingContext2D, pos: Rand, rnd: Rand): void {
  const shore = SHORE_J.slice().reverse(); // from the tip down to the mole's root
  // the cliff stands tallest under the knolls and falls away to low rocks by the harbor
  const hAt = (y: number): number => {
    const t = clamp((y - 266) / (560 - 266), 0, 1);
    // tall under the knolls, stepping down where a gully comes to the sea, low rocks by the harbor
    const swell = 0.55 + 0.45 * Math.sin(y * 0.045 + 0.6) * Math.sin(y * 0.019 + 2);
    return 5 + 46 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.25)), 0.6) * (1 - 0.55 * t) * clamp(swell + 0.25, 0.25, 1.1);
  };
  const top = (p: Pt): Pt => [p[0] + 6, p[1] - hAt(p[1]) * (0.88 + 0.12 * Math.sin(p[1] * 0.37) * Math.sin(p[1] * 0.11))];
  // the face as a whole first (so no paper shows between the facets)
  const face = flat(shore.map(top));
  for (let i = shore.length - 1; i >= 0; i--) face.push(shore[i]![0], shore[i]![1] + 1);
  gradeFill(ctx, face, 700, 260, 990, 566, [
    [0, '#6C6E6A', 0.98],
    [1, '#565C5E', 0.98],
  ]);
  ctx.save();
  tracePoly(ctx, face);
  ctx.clip();
  // buttresses of granite standing out of the dark face: each its own irregular block, lit on its left, shaded on
  // its right, some reaching the top and some stopping at a ledge, overlapping, with dark recesses between them
  for (let k = 0; k < shore.length - 2; ) {
    const span = pos.int(1, 7);
    const j = Math.min(shore.length - 1, k + span);
    // now and then a recess: the dark face left showing between two buttresses
    if (pos.chance(0.12)) {
      k += Math.max(1, Math.round(span / 2));
      continue;
    }
    const a = shore[k]!;
    const b = shore[j]!;
    const ta = top(a);
    const tb = top(b);
    const reach = pos.chance(0.55) ? pos.range(0.9, 1) : pos.range(0.35, 0.8);
    const lift = (p: Pt, t: Pt, f: number): Pt => [p[0] + (t[0] - p[0]) * f, p[1] + (t[1] - p[1]) * f];
    const tl = lift(a, ta, reach * pos.range(0.92, 1.02));
    const tr = lift(b, tb, reach * pos.range(0.85, 1));
    const mid: Pt = [(tl[0] + tr[0]) / 2 + pos.range(-1, 1), Math.min(tl[1], tr[1]) - pos.range(0, 2.5)];
    const block = [a[0] + 1, a[1] + 1.5, tl[0] + pos.range(-1, 1), tl[1] + pos.range(0, 2), mid[0], mid[1], tr[0], tr[1] + pos.range(0, 2), b[0] - 1, b[1] + 1.5];
    const c = mix('#B4AC98', '#86827A', pos.range(0, 0.5));
    paintForm(ctx, block, c, rnd, { alpha: 0.9, layers: 2, speck: 12, ink: '#2A2826', inkA: 0.18, inkW: 0.3, light: '#E2DAC4', shade: '#3A3E42', lightA: 0.26, shadeA: 0.36, dash: [2, 10] });
    // a ledge across it
    if (pos.chance(0.6)) {
      const u = pos.range(0.3, 0.7);
      const l0 = lift(a, tl, u);
      const l1 = lift(b, tr, u + pos.range(-0.1, 0.1));
      brush(ctx, [l0, l1], 0.8, '#F0EAD8', 0.45, 0.7);
      brush(ctx, [[l0[0], l0[1] + 1.2], [l1[0], l1[1] + 1.2]], 0.7, '#2E3236', 0.35, 0.7);
    }
    if (pos.chance(0.6)) dab(ctx, tl[0] + 2, tl[1] + 3, rnd.range(1.5, 3.5), rnd.range(0.8, 1.5), rnd.pick(['#D8A043', '#E2DCC6', '#C98A3A', '#B8B494']), 0.6, rnd, 2);
    k += Math.max(1, span - pos.int(0, 1));
  }
  speckle(ctx, rnd, 690, 230, 310, 340, 1400, '#2A2A2A', 0.3, '#F2ECDA', 0.3, 0.45);
  // the wet, weeded foot: dark where the sea washes it
  // (on the coast the sea reaches only the spur's lowest reach: above it the spur stands over the lee shore's land)
  const foot = shore.filter(([, y]) => y > SEA_FROM).map(([x, y]) => [x + 3, y - 2] as Pt);
  if (foot.length > 1) brushBand(ctx, foot, (t) => 5 + 7 * t, '#26302E', 0.5, rnd, { layers: 2, bristles: 4, amp: 0.04 });
  ctx.restore();
  // the turf lip along the cliff top: a dark ragged overhang with a lit edge
  const lip = shore.map(top);
  brushBand(ctx, lip.map(([x, y]) => [x, y + 1.4] as Pt), () => 2.2, '#3E4A30', 0.6, rnd, { layers: 2, bristles: 3, amp: 0.05 });
  brushBand(ctx, lip.map(([x, y]) => [x - 0.6, y - 0.4] as Pt), () => 0.8, '#CDBF80', 0.25, rnd, { layers: 1, amp: 0.06 });
  // boulders, in clusters of different sizes, weed on them, shingle between
  for (let k = 0; k < shore.length; k += pos.int(2, 6)) {
    const [x, y] = shore[k]!;
    if (y < SEA_FROM - 30) continue;
    const sc = 0.45 + depthAt(y) * 0.8;
    const n = pos.chance(0.35) ? 0 : pos.int(1, 4);
    dab(ctx, x - 1, y, rnd.range(4, 9) * sc, 1.5 * sc, rnd.pick(['#4F5A3A', '#5E6B3C', '#6B5A36']), 0.55, rnd, 2, -0.6);
    for (let r = 0; r < n; r++) {
      const bx = x + rnd.range(-9, 3);
      const by = y + rnd.range(-2, 5);
      const br = rnd.range(1.5, 8) * sc * (r === 0 ? 1 : 0.6);
      // a wet boulder: dark, with a sheen on its lit shoulder and weed at its foot
      const rock = [bx - br * 1.2, by + br * 0.2, bx - br, by - br * 0.6, bx - br * 0.2, by - br * 0.9, bx + br * 0.8, by - br * 0.6, bx + br * 1.2, by + br * 0.2];
      paintForm(ctx, rock, rnd.pick(['#6E6A62', '#5E5E5A', '#7A746A']), rnd, { alpha: 0.95, layers: 2, lite: true, speck: 3, ink: '#24221E', inkA: 0.35, inkW: 0.3, light: '#C8C4B6', shade: '#2A2C2E' });
      brush(ctx, [[bx - br * 0.7, by - br * 0.55], [bx, by - br * 0.82]], Math.max(0.4, br * 0.18), '#E8ECE6', 0.5, 0.8);
      if (r === 0) dab(ctx, bx - br * 0.9, by + br * 0.4, br * 1.1, br * 0.25, '#F2F5F0', 0.45, rnd, 2);
    }
    for (let r = 0; r < 4; r++) dab(ctx, x + rnd.range(-6, 4), y + rnd.range(0, 4), 0.6 * sc, 0.4 * sc, rnd.pick(['#B8B0A0', '#7A7670']), 0.8, rnd, 1);
  }
  // foam lapping the rocks: broken, brighter where it breaks on a boulder; a fainter line out from it
  for (let k = 0; k < shore.length - 1; ) {
    const len = pos.int(2, 6);
    const seg = shore.slice(k, Math.min(shore.length, k + len + 1)).map(([x, y]) => [x - 5, y + 4] as Pt);
    if (seg.length > 1 && seg[0]![1] > SEA_FROM) brushBand(ctx, seg, (t) => (0.6 + 1.8 * Math.sin(Math.PI * t)) * (0.5 + depthAt(seg[0]![1])), '#F2F5F0', 0.6, rnd, { layers: 2, bristles: 3, bristleAlpha: 0.4, amp: 0.08 });
    k += len + pos.int(2, 5);
  }
}

/** a wind-bent tree in late autumn: a leaning trunk and limbs, the crown streaming downwind in broken touches */
export function paintTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand, kind: 'sycamore' | 'pine' | 'thorn'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const lean = rnd.range(0.25, 0.55);
  const hh = kind === 'pine' ? rnd.range(30, 40) : kind === 'thorn' ? rnd.range(12, 18) : rnd.range(24, 34);
  dab(ctx, 5, 0.5, 11, 2, '#26302A', 0.35, rnd, 2);
  const trunk: Pt[] = [[0, 0], [lean * 3, -hh * 0.4], [lean * 9, -hh * 0.72], [lean * 15, -hh * 0.95]];
  brushBand(ctx, smoothPts(trunk, 4), (u) => (kind === 'thorn' ? 2 : 2.6) * (1 - u * 0.7) + 0.4, '#4E4034', 0.92, rnd, { layers: 2, bristles: 2, bristleAlpha: 0.4 });
  brush(ctx, trunk.map(([a, b]) => [a - 0.6, b] as Pt), 0.6, '#B8A488', 0.4, 0.8);
  const cols =
    kind === 'pine' ? ['#2F4630', '#3C5638', '#28392C', '#4A6040'] : kind === 'thorn' ? ['#6B4A34', '#7E5A3A', '#5A4436'] : ['#C08A3A', '#A8683A', '#D3A24E', '#8F5A2E', '#9A8A4A'];
  // limbs reaching downwind, with twigs
  const limbs: Pt[] = [];
  for (let k = 0; k < 5; k++) {
    const u = 0.4 + k * 0.13;
    const bx = lean * 15 * u;
    const by = -hh * u;
    const ex = bx + rnd.range(5, 12) * (kind === 'pine' ? 1.2 : 1);
    const ey = by - rnd.range(1, 7);
    brush(ctx, [[bx, by], [(bx + ex) / 2, (by + ey) / 2 - 1], [ex, ey]], 0.8, '#4E4034', 0.85, 0.9);
    limbs.push([ex, ey], [(bx + ex) / 2, (by + ey) / 2 - 1]);
  }
  limbs.push([lean * 15, -hh * 0.95]);
  // the leaves: clusters of small touches round the limbs' ends, thinner on the windward side, lit on the left
  for (const [lx, ly] of limbs) {
    const n = kind === 'pine' ? 16 : 11;
    for (let i = 0; i < n; i++) {
      const px = lx + rnd.gauss() * (kind === 'pine' ? 5 : 4) + 2;
      const py = ly + rnd.gauss() * (kind === 'pine' ? 1.6 : 2.6);
      const c = rnd.pick(cols);
      const lit = px < lx ? 0.3 : 0;
      if (kind === 'pine') brush(ctx, [[px - 2.4, py], [px + 2.4, py - 0.4]], 1.4, mix(c, '#E8E4C0', lit), 0.6, 0.6);
      else dab(ctx, px, py, rnd.range(0.8, 1.8), rnd.range(0.6, 1.2), mix(c, '#FFF0C8', lit), 0.7, rnd, 1, rnd.range(-0.6, 0.6));
    }
  }
  ctx.restore();
}

/** the main hill: base, washes, fields, moor, the lane, the cloud's shadow and the haze. The town goes on this. */
export async function paintHill(ctx: CanvasRenderingContext2D, seed: number, tick: () => Promise<void>, view: ViewRect, far = true): Promise<void> {
  const pos = new Rand(seed);
  const rnd = new Rand(seed + 1);
  ctx.save();
  // (on the coast the far headland is not this hill's: the coast's own far hills stand behind it)
  if (far) paintFarHead(ctx, new Rand(seed + 2));
  else void new Rand(seed + 2);
  await tick();
  const land = hillPoly();
  gradeFill(ctx, land, 0, 70, 0, 620, [
    [0, '#B4B085', 0.97],
    [0.2, '#A39E6C', 0.97],
    [0.5, '#8C925A', 0.97],
    [0.8, '#76824E', 0.97],
    [1, '#667246', 0.97],
  ]);
  // the skyline builds up unevenly
  wash(ctx, land, '#8F9454', 0.08, rnd, 3, 0.004);
  ctx.save();
  tracePoly(ctx, land);
  ctx.clip();
  for (let i = 0; i < 40; i++) {
    const x = pos.range(720, genX1());
    const y = pos.range(ridgeY(x) + 10, 600);
    const d = depthAt(y);
    backrun(ctx, x, y, rnd.range(40, 120) * (0.5 + d), rnd.range(8, 22) * (0.5 + d), pos.pick(['#9C9A58', '#7E8E4E', '#A88A52', '#6E7E48']), 0.22, rnd);
  }
  await tick();
  paintFields(ctx, pos, rnd, view);
  await tick();
  paintMoor(ctx, pos, rnd, view);
  paintMoorland(ctx, seed, view);
  // the east shoulder's flank: rough grazing, bracken and heather down to the sea, gorse and granite in it, the odd
  // tumbled wall (the fields stop short of it)
  const fp = new Rand(seed + 41);
  const fr = new Rand(seed + 42);
  for (let i = 0; i < 520; i++) {
    const x = fp.range(1880, 2620);
    const y = fp.range(ridgeY(x) + 6, 740);
    const u = clamp((x - 1900) / 300, 0, 1);
    const sc = 0.55 + depthAt(y) * 0.95;
    const col = fp.pick(['#A8693C', '#B8964E', '#8C8A50', '#7A8A4A', '#6E7E46', '#8A6A5C', '#9C9258', '#5E6A44']);
    heathDrift(ctx, x, y, fr.range(16, 40) * sc, fr.range(5, 11) * sc, mix(col, '#4A5440', 0.2 * u), fr, Math.round(30 + 30 * sc), sc);
  }
  // old walls across the flank, tumbled and grown over, following the slope's contour
  for (let i = 0; i < 9; i++) {
    const x0 = fp.range(1920, 2480);
    const len = fp.range(60, 160);
    const dy = fp.range(20, 200);
    const wl: Pt[] = [];
    for (let x = x0; x <= x0 + len; x += 10) wl.push([x, Math.min(736, ridgeY(x) + dy + (x - x0) * 0.08)]);
    pen(ctx, wl.map(([a, b]) => [a + 0.5, b + 1] as Pt), fr, { color: '#3E4636', alpha: 0.25, w: 0.8, dash: [4, 8], gap: [1.5, 6], wob: 0.3 });
    pen(ctx, wl, fr, { color: '#B8B4A4', alpha: 0.55, w: 1, dash: [4, 8], gap: [1.5, 6], wob: 0.3 });
  }
  for (let i = 0; i < 26; i++) {
    const x = fp.range(1920, 2600);
    const y = fp.range(ridgeY(x) + 10, 730);
    gorse(ctx, x, y, fr.range(3, 7) * (0.55 + depthAt(y) * 0.95), fr);
  }
  for (let i = 0; i < 6; i++) {
    const x = fp.range(1960, 2560);
    const y = fp.range(ridgeY(x) + 20, 700);
    outcrop(ctx, x, y, 0.55 + depthAt(y) * 0.95, fr);
  }
  // the rough ground behind the headland: heath and rough grazing (the headland's own colours, a little greener) up
  // to the field wall, so the headland and the fields grade into each other instead of meeting at a seam
  for (let i = 0; i < 70; i++) {
    const y = pos.range(200, 470);
    const xa = Math.max(700, y > 300 ? spurBackX(y) - 30 : 700);
    const xb = edgeX(y) + 6;
    const x = pos.range(xa, Math.max(xa + 4, xb));
    const col = pos.pick(['#A8693C', '#B8964E', '#8C8A50', '#7A8A4A', '#6E7E46', '#8A6A5C', '#9C9258']);
    if (y < ridgeY(x) + 4) continue;
    const sc = 0.55 + depthAt(y) * 0.95;
    heathDrift(ctx, x, y, rnd.range(10, 24) * sc, rnd.range(4, 8) * sc, col, rnd, Math.round(26 + 26 * sc), sc);
  }
  // close behind the headland's back the heath is in the same shade as the headland's turning slope, so its outline
  // is told by a change of light, not by a seam
  for (let i = 0; i < 50; i++) {
    const y = pos.range(262, 560);
    const xb = spurBackX(Math.max(300, y));
    const x = xb + pos.range(-4, 26);
    const sc = 0.55 + depthAt(y) * 0.95;
    dab(ctx, x, y, rnd.range(8, 18) * sc, rnd.range(3, 7) * sc, pos.pick(['#5E6A44', '#66704A', '#6E6A46']), 0.32, rnd, 3, 0.9);
  }
  for (let i = 0; i < 22; i++) {
    const y = pos.range(220, 470);
    const x = pos.range(Math.max(700, spurBackX(Math.max(300, y)) - 20), edgeX(y));
    const sc = 0.55 + depthAt(y) * 0.95;
    gorse(ctx, x, y, rnd.range(2.5, 6) * sc, rnd);
  }
  // the field wall along the landform, gorse and bramble spilling over it here and there
  {
    const wl = FIELD_EDGE_S.filter(([x, y]) => y > ridgeY(x) + 6);
    for (let i = 0; i < wl.length - 1; i++) {
      const [x, y] = wl[i]!;
      const [x2, y2] = wl[i + 1]!;
      const d = depthAt(y);
      const wd = 0.7 + 1.5 * d;
      // tumbled in places, the gap grown over
      if (pos.chance(0.14)) continue;
      brushBand(ctx, [[x + 0.8, y + wd * 0.6], [x2 + 0.8, y2 + wd * 0.6]], () => wd * 1.1, '#2F3A2C', 0.2, rnd, { layers: 1, amp: 0.05 });
      brushBand(ctx, [[x, y], [x2, y2]], () => wd * rnd.range(0.8, 1.15), mix('#C3BAA4', HAZE, 0.3 * (1 - d)), 0.75, rnd, { layers: 2, amp: 0.05 });
    }
    // gorse and bramble spilling over it in a few clumps, not along it like beads
    for (let i = 0; i < 8; i++) {
      const p = wl[Math.floor(pos.next() * wl.length)]!;
      const d = depthAt(p[1]);
      const n = pos.int(1, 3);
      for (let k = 0; k < n; k++) gorse(ctx, p[0] + rnd.range(-6, 6) * (0.5 + d), p[1] + rnd.range(-1, 3), (2 + 4.5 * d) * rnd.range(0.6, 1.3), rnd);
    }
  }
  // the town's ground under the gardens: a quieter, earthier green
  {
    const tg = [1000, 600, 1000, 430, 1300, 400, 2000, 380, 2000, 640, 1000, 640];
    wash(ctx, tg, '#6E7A50', 0.35, rnd, 2, 0.01);
  }
  // the farm track from the top of the town up through the fields
  paintFarmTrack(ctx, rnd);
  // the cloud's shadow passing over the hill: two broad cool washes, soft-edged
  backrun(ctx, 1240, 215, 230, 36, '#3E4C56', 0.2, rnd);
  backrun(ctx, 1640, 300, 260, 44, '#3E4C56', 0.16, rnd);
  // the haze: the top of the hill pales into the sky
  const hz = ctx.createLinearGradient(0, 60, 0, 300);
  hz.addColorStop(0, rgba(HAZE, 0.42));
  hz.addColorStop(1, rgba(HAZE, 0));
  ctx.fillStyle = hz;
  ctx.fillRect(HOME_PLAN.x0, 40, HOME_PLAN.x1 - HOME_PLAN.x0, 270);
  ctx.restore();
  // the skyline: a faint broken pen line, then the heath and thorns standing on it
  pen(ctx, RIDGE_S.filter(([x]) => x > 860), rnd, { alpha: 0.2, w: 0.4, dash: [10, 30], gap: [3, 12] });
  paintSkyline(ctx, seed, view);
  ctx.restore();
}

/** the headland spur's outline (world): what stands in front of the town's lowest left corner */
export function headlandPoly(): number[] {
  const poly = flat(SPUR_S);
  for (let i = 1; i < SHORE_J.length; i++) poly.push(SHORE_J[i]![0], SHORE_J[i]![1]);
  return poly;
}

/** the spur and its cliff, painted after the town (it hides the first houses behind its back edge) */
export async function paintHeadland(ctx: CanvasRenderingContext2D, seed: number, tick: () => Promise<void>): Promise<void> {
  const pos = new Rand(seed);
  const rnd = new Rand(seed + 1);
  ctx.save();
  paintSpur(ctx, pos, rnd);
  await tick();
  paintCliff(ctx, pos, rnd);
  // the corner where the mole's root meets the land and the quay: a short wall of dressed stone
  const corner = [988, 566, 1000, 560, 1004, 640, 998, 646, 986, 640];
  paintForm(ctx, corner, '#7E8284', rnd, { alpha: 0.95, layers: 2, lite: true, speck: 20, ink: '#2E2A26', inkA: 0.45, inkW: 0.4, shade: '#2E3A40' });
  for (let y = 570; y < 640; y += 7) pen(ctx, [[987, y], [1001, y - 1]], rnd, { alpha: 0.35, w: 0.35, dash: [3, 5], gap: [1, 3] });
  ctx.restore();
}

/**
 * The east shoulder (harbor frame): the hill's lower slope past the basin, where the town stops. Rough pasture and
 * heath turning down toward the sea, in the light on its upper left and in a cool shade where it turns away; gorse
 * and granite in it; its foot a low cliff of jointed rock with boulders, weed and foam at the water. Its back edge is
 * a fold of the slope, told by a change of light rather than a line, with gorse breaking it.
 */
export function paintEastShoulder(ctx: CanvasRenderingContext2D, seed: number): void {
  const pos = new Rand(seed);
  const rnd = new Rand(seed + 1);
  const foot = (x: number): number => QUAY_FRONT.waterY + 1 + 2.4 * Math.sin(x * 0.05) + 1.6 * Math.sin(x * 0.13 + 1);
  // the shoulder: from its back edge down to the shore, and east under the hill's flank
  // (a band along the town's end: the hill's own fields go on beyond it)
  const poly: number[] = [];
  for (const [x, y] of SHOULDER_S) poly.push(x, y);
  for (let i = SHOULDER_S.length - 1; i >= 0; i--) {
    const [x, y] = SHOULDER_S[i]!;
    poly.push(x + 150 + (744 - y) * 0.3, Math.min(744, y + 40));
  }
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  for (let i = 0; i < 40; i++) {
    const y = pos.range(380, 735);
    const x = shoulderX(y) + pos.range(0, 120);
    const sc = 0.55 + depthAt(y) * 0.95;
    dab(ctx, x, y, rnd.range(14, 30) * sc, rnd.range(4, 9) * sc, pos.pick(['#8E8A56', '#9C9258', '#7A7E4C']), 0.35, rnd, 3, 0.6);
  }
  // the slope turning away from the light toward the sea: soft cool blooms gathering down and to the right
  for (let i = 0; i < 70; i++) {
    const y = pos.range(380, 735);
    const x = shoulderX(y) + pos.range(0, 170);
    const u = clamp((x - shoulderX(y)) / 200, 0, 1);
    const sc = 0.55 + depthAt(y) * 0.95;
    dab(ctx, x, y, rnd.range(8, 20) * sc, rnd.range(3, 7) * sc, pos.chance(0.5) ? '#5E6A44' : '#4E5C40', 0.08 + 0.16 * u, rnd, 3, 0.7);
  }
  // heath in drifts: bracken rust, straw grass, heather, olive turf
  const drift = ['#B8693C', '#A8582E', '#C9A65A', '#D6C27C', '#8A6260', '#7A6A70', '#7A8A4A', '#5E7040', '#9C8A50'];
  for (let i = 0; i < 90; i++) {
    const y = pos.range(380, 728);
    const xa = shoulderX(y) + 4;
    const x = pos.range(xa, xa + 160);
    const sc = 0.55 + depthAt(y) * 0.95;
    const shade = clamp((x - xa) / 600, 0, 0.5);
    heathDrift(ctx, x, y, rnd.range(10, 24) * sc, rnd.range(4, 8) * sc, mix(pos.pick(drift), '#3A4636', shade), rnd, Math.round(30 + 34 * sc), sc);
  }
  for (let i = 0; i < 20; i++) {
    const y = pos.range(400, 720);
    const x = pos.range(shoulderX(y) + 10, shoulderX(y) + 180);
    const sc = 0.55 + depthAt(y) * 0.95;
    gorse(ctx, x, y, rnd.range(3, 7) * sc, rnd);
  }
  for (const [ox, oy] of [[1900, 520], [2010, 470], [2140, 560], [2290, 610], [2400, 520], [1830, 650], [2480, 680]] as Pt[]) {
    outcrop(ctx, ox, oy, 0.55 + depthAt(oy) * 0.95, rnd);
  }
  ctx.restore();
  // the fold at its back edge: lit on the town's side, gorse along it here and there
  for (let i = 0; i < 12; i++) {
    const y = 380 + i * 30 + pos.range(-8, 8);
    const sc = 0.55 + depthAt(Math.min(610, y)) * 0.95;
    gorse(ctx, shoulderX(y) + 2, y + 2, rnd.range(3, 6) * sc, rnd);
  }
  // the low cliff at its foot: jointed blocks, darker and wetter at the bottom, then boulders and foam
  const cliffTop = (x: number): number => foot(x) - 10 - 9 * (0.5 + 0.5 * Math.sin(x * 0.021 + 0.7)) * clamp((x - BASIN.x1) / 60, 0, 1);
  const face: number[] = [];
  for (let x = BASIN.x1 - 4; x <= 2626; x += 8) face.push(x, cliffTop(x));
  for (let x = 2626; x >= BASIN.x1 - 4; x -= 8) face.push(x, foot(x) + 1.5);
  gradeFill(ctx, face, 0, 700, 0, 744, [
    [0, '#7A7A70', 0.97],
    [1, '#4E5658', 0.98],
  ]);
  ctx.save();
  tracePoly(ctx, face);
  ctx.clip();
  for (let x = BASIN.x1 - 4; x < 2626; ) {
    const w = pos.range(10, 34);
    const t0 = cliffTop(x);
    const t1 = cliffTop(x + w);
    const reach = pos.range(0.5, 1);
    const b0 = foot(x) + 1.5;
    const b1 = foot(x + w) + 1.5;
    const block = [x + 1, b0, x + 1 + pos.range(-1, 2), b0 + (t0 - b0) * reach, x + w * 0.5, Math.min(t0, t1) + (b0 - t0) * (1 - reach) - 1, x + w - 1, b1 + (t1 - b1) * reach * pos.range(0.85, 1), x + w - 1, b1];
    paintForm(ctx, block, mix('#B0A894', '#80807A', pos.range(0, 0.5)), rnd, { alpha: 0.85, layers: 2, speck: 6, ink: '#2A2826', inkA: 0.2, inkW: 0.3, light: '#E2DAC4', shade: '#3A3E42', lightA: 0.26, shadeA: 0.36, dash: [2, 10] });
    x += w;
  }
  brushBand(ctx, Array.from({ length: 60 }, (_, i) => BASIN.x1 + (i * (2626 - BASIN.x1)) / 59).map((x) => [x, foot(x) - 1.6] as Pt), () => 4.2, '#26302E', 0.5, rnd, { layers: 2, bristles: 3, amp: 0.04 });
  ctx.restore();
  // the turf lip over it
  const lip: Pt[] = [];
  for (let x = BASIN.x1; x <= 2622; x += 8) lip.push([x, cliffTop(x)]);
  brushBand(ctx, lip.map(([x, y]) => [x, y + 1.2] as Pt), () => 2, '#3E4A30', 0.55, rnd, { layers: 2, bristles: 3, amp: 0.05 });
  // boulders and foam along the foot
  for (let x = BASIN.x1 + 4; x < 2618; x += pos.range(14, 70)) {
    const y = foot(x);
    const n = pos.chance(0.3) ? 0 : pos.int(1, 3);
    for (let r = 0; r < n; r++) {
      const bx = x + rnd.range(-6, 6);
      const by = y + rnd.range(-1, 2);
      const br = rnd.range(2, 6) * (r === 0 ? 1 : 0.6);
      const rock = [bx - br * 1.2, by + br * 0.2, bx - br, by - br * 0.6, bx - br * 0.2, by - br * 0.9, bx + br * 0.8, by - br * 0.6, bx + br * 1.2, by + br * 0.2];
      paintForm(ctx, rock, rnd.pick(['#6E6A62', '#5E5E5A', '#7A746A']), rnd, { alpha: 0.95, layers: 2, lite: true, speck: 3, ink: '#24221E', inkA: 0.35, inkW: 0.3, light: '#C8C4B6', shade: '#2A2C2E' });
      brush(ctx, [[bx - br * 0.7, by - br * 0.55], [bx, by - br * 0.82]], Math.max(0.4, br * 0.18), '#E8ECE6', 0.5, 0.8);
    }
    brushBand(ctx, [[x - 8, y + 2.5], [x, y + 3], [x + 8, y + 2.2]], (t) => 0.8 + 1.6 * Math.sin(Math.PI * t), '#F2F5F0', 0.55, rnd, { layers: 2, bristles: 2, amp: 0.08 });
  }
}

/**
 * The east shoulder's life (harbor frame), over its fields (home.ts lays those with the coast's farm code): a track
 * winding down through the walls to a gate on the cliff top, gorse and bracken in the rough ground, granite, a thorn
 * leaning off the sea, sheep.
 */
export function paintShoulderLife(ctx: CanvasRenderingContext2D, seed: number): void {
  const pos = new Rand(seed);
  const rnd = new Rand(seed + 1);
  const X0 = 2000;
  const X1 = 2430;
  const foot = (x: number): number => QUAY_FRONT.waterY + 1 + 2.4 * Math.sin(x * 0.05) + 1.6 * Math.sin(x * 0.13 + 1);
  const bottom = (x: number): number => foot(x) - 30 - 9 * (0.5 + 0.5 * Math.sin(x * 0.021 + 0.7));
  const top = (x: number): number => ridgeY(x) + 7;
  const region: number[] = [];
  for (let x = X0; x <= X1; x += 10) region.push(x, top(x));
  for (let x = X1; x >= X0; x -= 10) region.push(x, bottom(x));
  ctx.save();
  tracePoly(ctx, region);
  ctx.clip();
  // the track: from near the skyline in the first strip, down in long turns to a gate on the cliff top
  {
    const t0: Pt = [X0 + 70, top(X0 + 70) + 30];
    const pts: Pt[] = [t0];
    let x = t0[0];
    let y = t0[1];
    let dir = 1;
    while (y < bottom(x) - 14) {
      y = Math.min(bottom(x) - 4, y + pos.range(34, 52));
      x += dir * pos.range(40, 80);
      dir = -dir;
      pts.push([x, y]);
    }
    const track = smoothPts(pts, 6);
    const half = (p: Pt): number => 1.1 + 2.6 * depthAt(p[1]);
    const band = (pad: number): number[] => {
      const a: number[] = [];
      const b: number[] = [];
      for (const p of track) {
        a.push(p[0] - half(p) - pad, p[1]);
        b.push(p[0] + half(p) + pad, p[1]);
      }
      for (let k = b.length - 2; k >= 0; k -= 2) a.push(b[k]!, b[k + 1]!);
      return a;
    };
    wash(ctx, band(0.5), '#8A7650', 0.5, rnd, 2, 0.01);
    wash(ctx, band(-0.2), '#C9B280', 0.62, rnd, 2, 0.01);
    brush(ctx, track.map(([a, b]) => [a, b] as Pt), 0.8, '#9A9A5C', 0.45, 0.4);
    const end = track[track.length - 1]!;
    // a gate where it meets the cliff top, a thorn and gorse beside it
    brush(ctx, [[end[0] - 5, end[1] + 2], [end[0] - 5, end[1] - 6]], 0.9, '#3A3028', 0.9, 0.9);
    brush(ctx, [[end[0] + 5, end[1] + 2], [end[0] + 5, end[1] - 6]], 0.9, '#3A3028', 0.9, 0.9);
    brush(ctx, [[end[0] - 5, end[1] - 5], [end[0] + 5, end[1] - 5.2]], 0.7, '#D8D0B8', 0.8, 0.9);
    brush(ctx, [[end[0] - 5, end[1] - 2.4], [end[0] + 5, end[1] - 2.6]], 0.7, '#D8D0B8', 0.8, 0.9);
    gorse(ctx, end[0] + 14, end[1] - 1, 4.5, rnd);
    paintTree(ctx, end[0] - 20, end[1] - 2, 0.9, rnd, 'thorn');
  }
  // gorse and bracken along the walls and down the rough ground, a granite boulder here and there, sheep
  for (let i = 0; i < 46; i++) {
    const x = pos.range(X0, X1);
    const y = pos.range(top(x) + 10, bottom(x));
    const sc = 0.55 + depthAt(y) * 0.95;
    if (pos.chance(0.55)) gorse(ctx, x, y, pos.range(3, 6.5) * sc, rnd);
    else heathDrift(ctx, x, y, pos.range(10, 24) * sc, pos.range(3, 6) * sc, pos.pick(['#B8693C', '#A8582E', '#C9A65A', '#8A6260', '#7A8A4A']), rnd, Math.round(24 + 20 * sc), sc);
  }
  for (let i = 0; i < 4; i++) {
    const x = pos.range(X0 + 30, X1 - 40);
    outcrop(ctx, x, pos.range(top(x) + 40, bottom(x) - 10), 0.6 + depthAt(top(x) + 120) * 0.8, rnd);
  }
  for (let i = 0; i < 12; i++) {
    const x = pos.range(X0 + 20, X1);
    const y = pos.range(top(x) + 20, bottom(x) - 6);
    const s = 0.6 + depthAt(y) * 0.9;
    dab(ctx, x, y, 2.3 * s, 1.3 * s, '#ECE6D4', 0.9, rnd, 2);
    dab(ctx, x - 1.9 * s, y - 0.2 * s, 0.8 * s, 0.7 * s, '#3A3430', 0.9, rnd, 1);
    brush(ctx, [[x - 0.6 * s, y + 1 * s], [x - 0.6 * s, y + 1.9 * s]], 0.3 * s, '#3A3430', 0.8, 0.9);
    brush(ctx, [[x + 0.9 * s, y + 1 * s], [x + 0.9 * s, y + 1.9 * s]], 0.3 * s, '#3A3430', 0.8, 0.9);
  }
  ctx.restore();
}
