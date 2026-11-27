/**
 * The coast's plan (world units): every mark the coast is painted with, from one deterministic pass along it, each
 * with its own seed and its own extent. A tile of the coast paints the marks that reach into it, in the plan's one
 * order, so two tiles paint the same strokes where they meet and no seam shows. The plan never depends on the screen.
 *
 * Back to front: the hill's own modelling (lit swells and cool hollows); the fields in bands along the contours,
 * walled, with copses along the walls and a farm here and there; the moor and heath (dark heather and rust bracken
 * on the lee shore, a band of moor under every skyline); gorse, granite and wind-bent trees; the cliff's buttresses;
 * its turf lip; the beaches; the boulders and skerries at the foot, and foam. The towns and their harbors are
 * harbors.ts's.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { backrun, dab, pen, wash, type Pt } from './art';
import { brush, flat, mix, paintForm } from './boatInk';
import { brushBand, paintStone } from './paintkit';
import { gorse, heathDrift, outcrop, paintTree } from './terrain';
import { paintFarm } from './buildings';
import { cliffMarks } from './coastCliff';
import { fieldMarks, groundMarks } from './coastFields';
import { leeMarks } from './coastLee';
import { HARBOR_TOWNS, LAND_X0, LAND_X1, beachAt, cliffY, farmAt, inTownFoot, landAt, rockAt, shoreY, topY } from './coastProfile';

export interface Mark {
  x0: number;
  x1: number;
  paint: (ctx: CanvasRenderingContext2D) => void;
}

const HAZE = '#C9CDC6';
const DRIFT = ['#B8693C', '#A8582E', '#C9A65A', '#D6C27C', '#8A6260', '#7A6A70', '#7A8A4A', '#5E7040', '#9C8A50'];
const LEE_DRIFT = ['#5E4A48', '#6A5446', '#7E5A3E', '#4E5040', '#5A5A44', '#6E5E52', '#8A5A36'];

/** how far up its own slope a point is: 0 on the skyline … 1 at the cliff top (for size, haze and colour) */
export const slopeT = (x: number, y: number): number => clamp((y - topY(x)) / Math.max(10, cliffY(x) - topY(x)), 0, 1);
/** a mark's size by depth on the coast: the land is mid-distance, a little larger toward the shore */
const depthK = (x: number, y: number): number => 0.5 + 0.35 * slopeT(x, y);



/** the plan in two parts: what stands on the land (sections 1 to 5), and the cliff and its foot (6 to 8) */
export interface CoastPlan {
  land: Mark[];
  foot: Mark[];
}
let planCache: CoastPlan | null = null;

export function coastPlan(): CoastPlan {
  if (planCache) return planCache;
  let marks: Mark[] = [];
  const land = marks;
  const add = (x0: number, x1: number, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    marks.push({ x0, x1, paint });
  };
  const seedOf = (k: number, i: number): number => (k * 7919 + i * 104729) % 2147483647;

  // 1. the hill's own modelling: broad soft swells lit on their upper left, cool hollows between
  {
    const pos = new Rand(5101);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(60, 150)) {
      if (landAt(x) < 0.3) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * pos.range(0.15, 0.85);
      // (the lee shore has its own: coastLee.ts)
      if (rockAt(x) > 0.845) continue;
      const lit = pos.chance(0.5);
      const len = pos.range(120, 260);
      const seed = seedOf(1, i++);
      const line: Pt[] = [];
      for (let k = 0; k <= 8; k++) line.push([x + (k * len) / 8, y - k * pos.range(2, 6) + Math.sin(k * 0.9 + i) * 4]);
      const w = pos.range(14, 30);
      add(x - 10, x + len + 10, (ctx) => brushBand(ctx, line, (t) => w * Math.sin(Math.PI * t), lit ? '#F2E4B8' : '#34443C', lit ? 0.09 : 0.11, new Rand(seed), { layers: 3, amp: 0.06 }));
    }
  }

  // the shadows of clouds passing over the land: broad cool washes, soft-edged, here and there
  {
    const pos = new Rand(5151);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(260, 620)) {
      const y = topY(x) + (cliffY(x) - topY(x)) * pos.range(0.2, 0.7);
      const rx = pos.range(120, 260);
      const ry = pos.range(18, 40);
      const a = pos.range(0.12, 0.2);
      const seed = seedOf(11, i++);
      add(x - rx * 1.3, x + rx * 1.3, (ctx) => backrun(ctx, x, y, rx, ry, '#3E4C56', a, new Rand(seed)));
    }
  }

  // wooded combes: small valleys running down toward the sea, trees in autumn colour gathered along their streams
  {
    const pos = new Rand(5181);
    let i = 0;
    for (let x = LAND_X0 + 100; x < LAND_X1; x += pos.range(280, 720)) {
      if (landAt(x) < 0.8 || farmAt(x) < 0.5 || HARBOR_TOWNS.some((t) => x > t.x0 - 60 && x < t.x1 + 60)) continue;
      const seed = seedOf(12, i++);
      const t0 = topY(x) + 14;
      const line: Pt[] = [];
      const len = cliffY(x) - t0;
      if (len < 40 || len > 230) continue;
      // (a stream's combe winds as it comes down, never a ruled line)
      const bend = pos.range(-30, 30);
      const ph = pos.range(0, 6);
      const lean = pos.range(-0.25, 0.25);
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        line.push([x + bend * Math.sin(u * 2.2) + 9 * Math.sin(u * 7 + ph) + lean * len * u, t0 + len * u]);
      }
      add(x - 50, x + 60, (ctx) => {
        const r = new Rand(seed);
        brushBand(ctx, line, (u) => (8 + 26 * u) * Math.min(1, u * 3) * (1 - 0.5 * u * u), '#34443C', 0.07, r, { layers: 3, amp: 0.14 });
        for (let k = 0; k < 64; k++) {
          const u = Math.pow(r.next(), 0.8);
          const p = line[Math.min(10, Math.floor(u * 10))]!;
          const st = slopeT(p[0], p[1]);
          const rr = 1.6 + 2.6 * st;
          const tx = p[0] + r.gauss() * (3 + 9 * u);
          const ty = p[1] + r.gauss() * 2;
          const c = mix(r.pick(['#3C5234', '#4C5E3A', '#7A5A34', '#8E6A3A', '#A8783E', '#C08A3A', '#5A4A36']), HAZE, 0.38 * (1 - st));
          dab(ctx, tx, ty, rr * r.range(0.8, 1.2), rr * r.range(0.55, 0.85), c, 0.82, r, 3);
          dab(ctx, tx - rr * 0.3, ty - rr * 0.35, rr * 0.45, rr * 0.3, mix(c, '#F4E6B8', 0.35), 0.4, r, 2);
        }
      });
    }
  }

  // the grass itself between the fields: touches of olive, straw and rust laid along the slope, so no stretch of the
  // land is a flat wash
  {
    const pos = new Rand(5191);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(10, 22)) {
      if (landAt(x) < 0.5) continue;
      // (the lee shore has its own drifts: coastLee.ts)
      const n = rockAt(x) > 0.85 ? 0 : 3;
      const seed = seedOf(13, i++);
      const ys: number[] = [];
      for (let k = 0; k < n; k++) ys.push(topY(x) + (cliffY(x) - topY(x)) * pos.next());
      add(x - 26, x + 26, (ctx) => {
        const r = new Rand(seed);
        for (const y of ys) {
          const st = slopeT(x, y);
          const c = mix(r.pick(['#7E8A4E', '#96945A', '#A89A62', '#6E7C48', '#8A7A4E', '#5E6E42', '#A07A4A']), HAZE, 0.4 * (1 - st));
          dab(ctx, x + r.range(-6, 6), y, r.range(10, 22) * (0.6 + 0.6 * st), r.range(2, 5) * (0.6 + 0.6 * st), c, r.range(0.12, 0.26), r, 3, r.range(-0.15, 0.05));
          for (let k = 0; k < 4; k++) {
            const px = x + r.range(-14, 14);
            const py = y + r.range(-4, 4);
            brush(ctx, [[px, py], [px + r.range(0.6, 1.6), py - r.range(1, 2.6) * (0.6 + 0.6 * st)]], 0.5 + 0.4 * st, mix(c, '#3E4A30', 0.3), 0.3, 0.85);
          }
        }
      });
    }
  }

  // 2. the fields along the contours, in farms, walled and hedged in broken lines (coastFields.ts)
  for (const m of groundMarks(seedOf)) land.push(m);
  for (const m of fieldMarks(seedOf)) land.push(m);

  // 3. copses and small woods in the hollows, in late-autumn colour; a farm now and then among the fields
  {
    const pos = new Rand(5311);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(70, 210)) {
      if (landAt(x) < 0.7) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * pos.range(0.2, 0.8);
      if (inTownFoot(x, y, 4) || pos.next() > 0.25 + 0.6 * farmAt(x)) continue;
      const n = pos.int(5, 14);
      const st = slopeT(x, y);
      const r0 = 2.2 + 3 * st;
      const seed = seedOf(3, i++);
      add(x - 40, x + 40, (ctx) => {
        const r = new Rand(seed);
        dab(ctx, x + r0, y + r0 * 0.3, r0 * (2 + n * 0.25), r0 * 0.6, '#26302A', 0.28, r, 2);
        for (let k = 0; k < n; k++) {
          const tx = x + r.gauss() * r0 * (1 + n * 0.12);
          const ty = y - r.range(0, r0 * 0.8) + r.gauss() * r0 * 0.3;
          const c = mix(r.pick(['#3C5234', '#4C5E3A', '#7A5A34', '#8E6A3A', '#5A4A36', '#A8783E']), HAZE, 0.4 * (1 - st) * (1 - st));
          dab(ctx, tx, ty, r0 * r.range(0.7, 1.1), r0 * r.range(0.55, 0.85), c, 0.8, r, 3);
          dab(ctx, tx - r0 * 0.3, ty - r0 * 0.35, r0 * 0.45, r0 * 0.3, mix(c, '#F4E6B8', 0.35), 0.45, r, 2);
        }
      });
    }
    // farms: on the farmed slopes, never two near each other
    const pf = new Rand(5317);
    let lastX = -1e9;
    for (let x = LAND_X0 + 200; x < LAND_X1 - 100; x += pf.range(150, 420)) {
      if (landAt(x) < 0.9 || farmAt(x) < 0.5 || x - lastX < 360) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * pf.range(0.3, 0.6);
      if (inTownFoot(x, y, 4) || cliffY(x) - y < 22) continue;
      lastX = x;
      const s = 0.36 + 0.14 * slopeT(x, y);
      const seed = 6000 + Math.round(x);
      const flip = pf.chance(0.5);
      const haze = 0.18 * (1 - slopeT(x, y));
      add(x - 50, x + 50, (ctx) => paintFarm(ctx, x, y, s, seed, flip, haze));
    }
  }

  // 4. moor and heath: a band of it under every skyline, the whole slope of the lee shore and the headland's top
  {
    const pos = new Rand(5401);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(5, 12)) {
      const land = landAt(x);
      if (land < 0.4) continue;
      const rock = rockAt(x);
      const lee = clamp((rock - 0.72) / 0.25, 0, 1);
      const moor = clamp(1 - farmAt(x) * 0.9, 0.12, 1);
      if (pos.next() > 0.35 + 0.65 * Math.max(lee, moor)) continue;
      // under the skyline, or anywhere on the slope where it is not farmed
      const span = cliffY(x) - topY(x);
      const t = Math.pow(pos.next(), lee > 0.3 ? 0.9 : 2.2 - 1.4 * moor);
      const y = topY(x) + 3 + t * Math.max(4, span - 6);
      if (inTownFoot(x, y, 4)) continue;
      const sc = depthK(x, y);
      const col = lee > 0.5 ? pos.pick(LEE_DRIFT) : pos.pick(DRIFT);
      const c = mix(col, HAZE, 0.35 * (1 - slopeT(x, y)));
      const rx = pos.range(10, 24) * sc * 1.6;
      const ry = pos.range(3, 7) * sc * 1.4;
      const seed = seedOf(4, i++);
      add(x - rx - 8, x + rx + 8, (ctx) => heathDrift(ctx, x, y, rx, ry, c, new Rand(seed), Math.round(18 + 22 * sc), sc));
    }
    // the very top edge paled into the sky: the land melts into the haze rather than being cut out of it
    for (let x = LAND_X0; x < LAND_X1; x += 120) {
      const seed = seedOf(41, Math.round(x));
      const line: Pt[] = [];
      for (let xx = x - 10; xx <= x + 130; xx += 10) line.push([xx, topY(xx) + 2.2]);
      add(x - 14, x + 134, (ctx) => {
        const r = new Rand(seed);
        brushBand(ctx, line, () => 3, HAZE, 0.1, r, { layers: 2, amp: 0.04 });
        // the skyline's edge in broken ink, as the sister demos' hills
        pen(ctx, line.map(([a, b]) => [a, b - 1.6] as Pt), r, { color: '#2F3A30', alpha: 0.3, w: 0.4, dash: [r.range(14, 40), r.range(4, 14)], gap: [0.5, 2], wob: 0.3 });
      });
    }
    // heather and grass standing a hair above the skyline in clumps, so the edge lives
    const nz = makeNoise2D(5409);
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(1.6, 3.8)) {
      if (landAt(x) < 0.5) continue;
      const dens = nz(x * 0.02, 0.5);
      if (pos.next() > dens * dens * 1.3) continue;
      const L = pos.range(0.8, 2.3);
      const lean = pos.range(0.1, 0.55);
      const col = mix(pos.pick(['#7E7A5A', '#8E7470', '#9A8A5E', '#6F6458']), HAZE, 0.42);
      const y = topY(x) + 1.1;
      add(x - 2, x + 3, (ctx) => brush(ctx, [[x, y], [x + lean * L, y - L]], 0.55, col, 0.5, 0.85));
    }
  }

  // the cliff top: a strip of heath and thrift along the edge, wind-cut, where nothing is farmed
  {
    const pos = new Rand(5451);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(6, 14)) {
      if (landAt(x) < 0.5 || beachAt(x) > 0.5) continue;
      const depth = Math.min(36, (cliffY(x) - topY(x)) * 0.4);
      if (depth < 6) continue;
      const y = cliffY(x) - pos.range(2, depth);
      if (inTownFoot(x, y, 4)) continue;
      const sc = depthK(x, y);
      const col = pos.pick(rockAt(x) > 0.8 ? LEE_DRIFT : DRIFT);
      const rx = pos.range(8, 18) * sc * 1.5;
      const ry = pos.range(2.5, 5) * sc * 1.4;
      const seed = seedOf(45, i++);
      add(x - rx - 6, x + rx + 6, (ctx) => heathDrift(ctx, x, y, rx, ry, col, new Rand(seed), Math.round(16 + 16 * sc), sc));
    }
  }

  // 5. gorse, granite and trees bent by the wind off the sea
  {
    const pos = new Rand(5501);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(14, 46)) {
      if (landAt(x) < 0.6) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * Math.pow(pos.next(), 0.7);
      if (inTownFoot(x, y, 4)) continue;
      const sc = depthK(x, y);
      const rock = rockAt(x);
      const r = pos.next();
      const seed = seedOf(5, i++);
      if (r < 0.5) {
        const rr = pos.range(2.5, 6) * sc;
        add(x - 10, x + 10, (ctx) => gorse(ctx, x, y, rr, new Rand(seed)));
      } else if (r < 0.5 + 0.35 * rock) {
        add(x - 14, x + 14, (ctx) => outcrop(ctx, x, y, sc * 0.8, new Rand(seed)));
      } else if (pos.chance(0.5 * farmAt(x) + 0.15)) {
        const kind = pos.pick<'sycamore' | 'thorn' | 'pine'>(['thorn', 'thorn', 'sycamore', 'pine']);
        add(x - 12, x + 22, (ctx) => paintTree(ctx, x, y, sc * 0.55, new Rand(seed), kind));
      }
    }
  }

  const leeShore = leeMarks(seedOf);
  for (const m of leeShore.land) land.push(m);

  marks = [];
  const foot = marks;
  // 6. the cliff: bedded rock in washes, strata, joints and gullies (coastCliff.ts); its wet foot and turf lip
  {
    for (const m of cliffMarks(seedOf)) foot.push(m);
    // the black weeded foot where the sea washes the rock
    for (let x = LAND_X0; x < LAND_X1; x += 70) {
      const seed = seedOf(62, Math.round(x));
      const pts: Pt[] = [];
      for (let xx = x - 6; xx <= x + 76; xx += 6) pts.push([xx, shoreY(xx) - 1.6]);
      add(x - 10, x + 80, (ctx) => {
        if (landAt(x + 35) < 0.4 || beachAt(x + 35) > 0.4) return;
        brushBand(ctx, pts, () => 3.6 + 2 * rockAt(x), '#22282A', 0.42, new Rand(seed), { layers: 2, bristles: 3, amp: 0.05 });
      });
    }
    // the turf lip along the cliff top: a dark ragged overhang with a lit edge
    for (let x = LAND_X0; x < LAND_X1; x += 90) {
      const seed = seedOf(61, Math.round(x));
      const pts: Pt[] = [];
      for (let xx = x - 6; xx <= x + 96; xx += 6) pts.push([xx, cliffY(xx)]);
      add(x - 10, x + 100, (ctx) => {
        if (landAt(x + 45) < 0.4) return;
        const r = new Rand(seed);
        brushBand(ctx, pts.map(([a, b]) => [a, b + 1.2] as Pt), () => 2, '#3E4A30', 0.55, r, { layers: 2, bristles: 3, amp: 0.05 });
        brushBand(ctx, pts.map(([a, b]) => [a - 0.6, b - 0.3] as Pt), () => 0.8, '#CDBF80', 0.22, r, { layers: 1, amp: 0.06 });
      });
    }
  }

  // 7. beaches in the coves: shingle and sand above the wet edge, the wrack line, a punt drawn up
  {
    const pos = new Rand(5701);
    for (let x = LAND_X0; x < LAND_X1; x += 60) {
      const seed = seedOf(7, Math.round(x));
      const boat = pos.chance(0.22);
      add(x - 6, x + 66, (ctx) => {
        const b = beachAt(x + 30);
        if (b < 0.12 || landAt(x + 30) < 0.5) return;
        const r = new Rand(seed);
        const top: Pt[] = [];
        const bot: Pt[] = [];
        for (let xx = x - 4; xx <= x + 64; xx += 6) {
          const bb = beachAt(xx);
          top.push([xx, shoreY(xx) - 3 - 9 * bb + 1.5 * Math.sin(xx * 0.09)]);
          bot.push([xx, shoreY(xx) + 1]);
        }
        const poly = flat([...top, ...bot.reverse()]);
        wash(ctx, poly, '#C9B994', 0.85 * Math.min(1, b * 2), r, 2, 0.01);
        for (let k = 0; k < 40 * b; k++) {
          const px = r.range(x, x + 60);
          const py = shoreY(px) - r.range(1, 4 + 13 * beachAt(px));
          dab(ctx, px, py, r.range(0.4, 1), r.range(0.3, 0.7), r.pick(['#8E8676', '#A8A090', '#6E6A62', '#D8CCAE']), 0.8, r, 1);
        }
        // the wrack line and the dark wet edge where the waves run up
        brush(ctx, [[x, shoreY(x) - 3.5 - 6 * b], [x + 60, shoreY(x + 60) - 3.5 - 6 * b]], 0.9, '#5A4A36', 0.35, 0.5);
        brush(ctx, [[x - 2, shoreY(x) - 0.4], [x + 62, shoreY(x + 60) - 0.4]], 2.2, '#5E5A4E', 0.45, 0.4);
        if (boat && b > 0.6) {
          const bx = x + 30;
          const by = shoreY(bx) - 9 * b;
          const hull = [bx - 9, by - 1, bx - 6, by - 4, bx + 4, by - 4.6, bx + 9, by - 2.4, bx + 9, by - 0.6, bx - 7, by + 0.2];
          dab(ctx, bx + 2, by + 1, 11, 1.4, '#20262A', 0.3, r, 2);
          paintForm(ctx, hull, r.pick(['#3E3830', '#4A5A62', '#7A3A2E']), r, { alpha: 0.96, layers: 2, lite: true, speck: 4, ink: '#1C1814', inkA: 0.5, inkW: 0.35, light: '#9A8B76' });
          brush(ctx, [[bx - 8, by - 1.4], [bx + 8, by - 1.8]], 0.9, r.pick(['#B4583F', '#D8C27A', '#E8E2D0']), 0.8, 0.8);
        }
      });
    }
  }

  // 8. the foot: boulders in clusters, skerries off the lee shore, weed, and foam lapping the rocks
  {
    const pos = new Rand(5801);
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(6, 22)) {
      if (landAt(x) < 0.5 || pos.next() < beachAt(x) * 0.8) continue;
      const rock = rockAt(x);
      if (pos.next() > 0.35 + 0.6 * rock) continue;
      const n = pos.int(1, 3 + Math.round(2 * rock));
      const seed = seedOf(8, i++);
      add(x - 14, x + 14, (ctx) => {
        const r = new Rand(seed);
        const lee = clamp((rock - 0.72) / 0.25, 0, 1);
        const y = shoreY(x);
        dab(ctx, x - 1, y - 0.5, r.range(4, 9), 1.4, r.pick(['#4F5A3A', '#5E6B3C', '#6B5A36']), 0.5, r, 2, -0.6);
        for (let k = 0; k < n; k++) {
          const bx = x + r.range(-9, 6);
          const by = Math.min(y + 2.5, y + r.range(-2, 3));
          const br = r.range(1.5, 6) * (k === 0 ? 1 : 0.6) * (0.8 + 0.4 * rock);
          const pts = [bx - br * 1.2, by + br * 0.2, bx - br, by - br * 0.6, bx - br * 0.2, by - br * (0.9 + 0.5 * lee * r.next()), bx + br * 0.8, by - br * 0.6, bx + br * 1.2, by + br * 0.2];
          paintForm(ctx, pts, mix(r.pick(['#6E6A62', '#5E5E5A', '#7A746A']), '#2E3236', lee * 0.5), r, { alpha: 0.95, layers: 2, lite: true, speck: 3, ink: '#24221E', inkA: 0.35, inkW: 0.3, light: '#C8C4B6', shade: '#22262A' });
          brush(ctx, [[bx - br * 0.7, by - br * 0.55], [bx, by - br * 0.82]], Math.max(0.4, br * 0.18), '#E8ECE6', 0.45, 0.8);
          if (k === 0) dab(ctx, bx - br * 0.9, by + br * 0.4, br * 1.1, br * 0.25, '#F2F5F0', 0.4, r, 2);
        }
      });
    }
    // foam lapping the foot: broken, brighter where it breaks on a rock
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(10, 40)) {
      const len = pos.range(8, 30);
      const seed = seedOf(81, Math.round(x));
      add(x - 6, x + len + 6, (ctx) => {
        if (landAt(x) < 0.5) return;
        const seg: Pt[] = [];
        for (let xx = x; xx <= x + len; xx += 4) seg.push([xx, shoreY(xx) + 1.6]);
        if (seg.length > 1) brushBand(ctx, seg, (t) => (0.6 + 1.6 * Math.sin(Math.PI * t)) * (0.8 + 0.6 * rockAt(x)), '#F2F5F0', 0.55, new Rand(seed), { layers: 2, bristles: 2, bristleAlpha: 0.4, amp: 0.08 });
      });
    }
  }
  // the reefs, the wet slabs and the stacks, nearest of all (coastLee.ts)
  for (const m of leeShore.foot) foot.push(m);
  planCache = { land, foot };
  return planCache;
}

/** the land's body over [x0, x1]: from the skyline down to the shore (world polygon) */
export function bodyPoly(x0: number, x1: number, step = 4): number[] {
  const p: number[] = [];
  for (let x = x0; x <= x1 + 0.1; x += step) p.push(x, topY(x));
  for (let x = x1; x >= x0 - 0.1; x -= step) p.push(x, shoreY(x) + 1.5);
  return p;
}

/** the cliff's face over [x0, x1] (world polygon) */
export function facePoly(x0: number, x1: number, step = 4): number[] {
  const p: number[] = [];
  for (let x = x0; x <= x1 + 0.1; x += step) p.push(x, cliffY(x));
  for (let x = x1; x >= x0 - 0.1; x -= step) p.push(x, shoreY(x) + 1.5);
  return p;
}

/** the colours that vary along the coast, as a horizontal gradient across [x0, x1] (the same at any tile's edge) */
export function alongGradient(ctx: CanvasRenderingContext2D, x0: number, x1: number, f: (x: number) => [string, number]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  const n = Math.max(2, Math.ceil((x1 - x0) / 32));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const [c, a] = f(x);
    g.addColorStop(i / n, rgba(c, a));
  }
  return g;
}

void backrun;
void paintStone;
