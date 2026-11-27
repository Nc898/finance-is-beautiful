/**
 * The cliffs (world units), painted as the approved headland's cliff: a face of bedded rock, never a row of blocks.
 * Along each run of cliff: broad washes of ochre, grey, rust and lichen green laid across the face and running into
 * each other; the strata drawn in broken ink, each bed with a lit lip and a shadow under its overhang, their dip
 * changing from run to run (here level, there tilted, now and then bent); joints and gullies cut down through them
 * at uneven spacing, a lit edge on their left and a cool shadow in them, turf creeping down the gullies; the face
 * lighter toward its top and dark and wet at its foot. The points' flanks turned to the light are pale, those turned
 * away in shade. The lee shore's rock is slate: darker, its beds tilted steeply. Every mark has its own extent, so
 * tiles meet without a seam (see coastPlan.ts).
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { tracePoly } from '../../scene/watercolor';
import { dab, pen, type Pt } from './art';
import { brush, mix } from './boatInk';
import { brushBand } from './paintkit';
import { LAND_X0, LAND_X1, cliffY, landAt, rockAt, shoreY } from './coastProfile';
import type { Mark } from './coastPlan';

const lee = (x: number): number => clamp((rockAt(x) - 0.72) / 0.25, 0, 1);
const faceH = (x: number): number => shoreY(x) - cliffY(x);
/** the face's outline over [a, b] (cliff top along, shore back), a little past the shore so no paper shows */
function facePolyAB(a: number, b: number): number[] {
  const p: number[] = [];
  for (let x = a; x <= b + 0.1; x += 3) p.push(x, cliffY(x));
  for (let x = b; x >= a - 0.1; x -= 3) p.push(x, shoreY(x) + 1.5);
  return p;
}
const hasFace = (a: number, b: number): boolean => {
  for (let x = a; x <= b; x += 8) if (faceH(x) > 4 && landAt(x) > 0.4) return true;
  return false;
};

/** the rock's colours: granite and killas ahead (warm greys and ochres), slate on the lee shore */
const WARM = ['#B49E72', '#A8A08C', '#9A8E78', '#B8A27A', '#8E8C84', '#A88A62', '#94907E'];
const COOL = ['#6E7476', '#5E6668', '#727068', '#545C60', '#66665E'];
const STAIN = ['#8E9A62', '#9A6A48', '#C2A25E', '#6E8058', '#B07C4E'];

export function cliffMarks(seedOf: (k: number, i: number) => number): Mark[] {
  const out: Mark[] = [];
  const add = (x0: number, x1: number, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    out.push({ x0, x1, paint });
  };
  const pos = new Rand(5601);
  const nz = makeNoise2D(5603);

  // 1. washes across the face: overlapping runs of colour, each soft-edged, wetter and darker toward the foot
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; ) {
      const w = pos.range(50, 150);
      const a = x - pos.range(10, 30);
      const b = x + w;
      x += w * pos.range(0.55, 0.85);
      if (!hasFace(a, b)) continue;
      const seed = seedOf(60, i++);
      add(a - 4, b + 4, (ctx) => {
        const r = new Rand(seed);
        const L = lee((a + b) / 2);
        const base = L > 0.5 ? r.pick(COOL) : mix(r.pick(WARM), r.pick(COOL), 0.25 * r.next());
        ctx.save();
        tracePoly(ctx, facePolyAB(a, b));
        ctx.clip();
        for (let k = 0; k < 7; k++) {
          const cx = r.range(a, b);
          const h = faceH(cx);
          const cy = cliffY(cx) + h * r.range(0.15, 0.85);
          dab(ctx, cx, cy, r.range(16, 40), h * r.range(0.2, 0.45), mix(base, '#3A3E40', r.range(0, 0.3)), r.range(0.16, 0.3), r, 3);
        }
        // a stain: lichen green, iron rust or a seep of ochre down the face
        if (r.chance(0.6)) {
          const sx = r.range(a, b);
          const h = faceH(sx);
          dab(ctx, sx, cliffY(sx) + h * r.range(0.3, 0.7), r.range(6, 16), h * r.range(0.2, 0.4), r.pick(STAIN), (0.22 + 0.1 * r.next()) * (1 - 0.6 * L), r, 3);
        }
        ctx.restore();
      });
    }
  }

  // 2. the strata: beds of rock in broken ink, each with a lit lip and a shadow under its overhang; their dip and
  // spacing change from run to run, and now and then they bend
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; ) {
      // (short marks, so none is a long slice to paint; the dip follows a slow noise along the cliff, so neighbours agree)
      const w = pos.range(46, 100) * clamp(80 / Math.max(40, faceH(x + 30)), 0.4, 1);
      const a = x;
      const b = x + w;
      x = b - pos.range(4, 14);
      if (!hasFace(a, b)) continue;
      const L = lee((a + b) / 2);
      const dn = nz(((a + b) / 2) * 0.0042, 4.4);
      const dip = L > 0.5 ? (dn < 0.5 ? -1 : 1) * (0.25 + 0.9 * Math.abs(dn - 0.5)) : (dn - 0.5) * 0.3;
      const bend = pos.chance(0.25) ? pos.range(4, 12) : 0;
      const gap = L > 0.5 ? pos.range(3, 5) : pos.range(4.5, 11);
      const seed = seedOf(63, i++);
      add(a - 4, b + 4, (ctx) => {
        const r = new Rand(seed);
        let top = Infinity;
        let bot = -Infinity;
        for (let xx = a; xx <= b; xx += 6) {
          top = Math.min(top, cliffY(xx));
          bot = Math.max(bot, shoreY(xx));
        }
        const span = (b - a) * Math.abs(dip);
        ctx.save();
        tracePoly(ctx, facePolyAB(a, b));
        ctx.clip();
        for (let y0 = top - span - r.range(0, gap); y0 < bot + span; y0 += gap * r.range(0.45, 1.9)) {
          const line: Pt[] = [];
          for (let xx = a - 2; xx <= b + 2; xx += 5) {
            const u = (xx - a) / (b - a);
            line.push([xx, y0 + dip * (xx - a) + bend * Math.sin(Math.PI * u) + 1.2 * (nz(xx * 0.05, y0 * 0.1) - 0.5)]);
          }
          // each bed shows in runs, never ruled across: a run here and there along it, of its own strength
          for (let j = 0; j < line.length - 1; ) {
            const n = r.int(2, 9);
            const run = line.slice(j, Math.min(line.length, j + n + 1));
            j += n + r.int(0, 4);
            if (run.length < 2 || r.chance(0.3)) continue;
            const [mx, my] = run[Math.floor(run.length / 2)]!;
            const k = clamp((my - cliffY(mx)) / Math.max(4, faceH(mx)), 0, 1);
            const s = r.range(0.4, 1);
            // the lip of the bed in the light, the shadow of its overhang, its edge in ink
            if (r.chance(0.6)) brush(ctx, run.map(([p, q]) => [p, q - 0.8] as Pt), r.range(0.5, 1), L > 0.5 ? '#7E868C' : '#E4D6B4', (0.1 + 0.12 * (1 - k)) * s * (1 - 0.5 * L), 0.5);
            brush(ctx, run.map(([p, q]) => [p, q + 1] as Pt), r.range(0.8, 2.2), '#262C30', (0.1 + 0.16 * k + 0.1 * L) * s, 0.5);
            pen(ctx, run, r, { color: '#2A2622', alpha: (0.22 + 0.16 * L) * s, w: 0.3, dash: [r.range(4, 12), r.range(2, 6)], gap: [0.5, 2], wob: 0.3 });
          }
        }
        ctx.restore();
      });
    }
  }

  // 3. joints and gullies cut down through the beds: a lit edge on the left, a cool shadow in the cut, turf creeping
  // down the wider gullies; spacing never even
  {
    let i = 0;
    for (let x = LAND_X0 + pos.range(0, 20); x < LAND_X1; x += pos.range(10, 64) * (pos.chance(0.2) ? 2.2 : 1)) {
      if (faceH(x) < 6 || landAt(x) < 0.4) continue;
      const seed = seedOf(64, i++);
      const gully = pos.chance(0.22);
      const reach = pos.chance(0.6) ? 1 : pos.range(0.35, 0.8);
      add(x - 14, x + 14, (ctx) => {
        const r = new Rand(seed);
        const h = faceH(x);
        const t0 = cliffY(x) - 1;
        const t1 = cliffY(x) + h * reach;
        const lean = r.range(-0.12, 0.12);
        const pts: Pt[] = [];
        for (let k = 0; k <= 6; k++) {
          const u = k / 6;
          pts.push([x + lean * h * u + r.range(-0.8, 0.8), t0 + (t1 - t0) * u]);
        }
        const wd = gully ? r.range(2.4, 4.5) : r.range(0.9, 1.8);
        ctx.save();
        tracePoly(ctx, facePolyAB(x - 14, x + 14));
        ctx.clip();
        brush(ctx, pts.map(([p, q]) => [p + wd * 0.6, q] as Pt), wd, '#1E2428', gully ? 0.42 : 0.3, 0.75);
        brush(ctx, pts.map(([p, q]) => [p - wd * 0.3, q] as Pt), 0.6, '#F0E6CC', 0.3 * (1 - 0.6 * lee(x)), 0.8);
        if (gully && r.chance(0.7)) {
          brushBand(ctx, pts.slice(0, 4), (u) => wd * (1.3 - u), r.pick(['#5E6E3A', '#6E7A44', '#7A6A3E']), 0.55, r, { layers: 2, amp: 0.08 });
        }
        ctx.restore();
      });
    }
  }

  // the face's relief: buttresses standing out (lit on their left, a cast shadow on their right), recesses between,
  // the overhang's shadow under the turf
  {
    let i = 0;
    for (let x = LAND_X0 + pos.range(0, 30); x < LAND_X1; x += pos.range(14, 70)) {
      if (faceH(x) < 10 || landAt(x) < 0.4) continue;
      const w = pos.range(8, 40);
      const seed = seedOf(66, i++);
      add(x - 6, x + w + 10, (ctx) => {
        const r = new Rand(seed);
        const h = faceH(x + w / 2);
        const t0 = cliffY(x + w / 2);
        const reach = r.chance(0.6) ? 1 : r.range(0.4, 0.85);
        ctx.save();
        tracePoly(ctx, facePolyAB(x - 6, x + w + 10));
        ctx.clip();
        const L = lee(x);
        dab(ctx, x + w * 0.3, t0 + h * reach * 0.5, w * 0.35, h * reach * 0.5, L > 0.5 ? '#7E8890' : r.pick(['#E2D2AA', '#D8CCB0', '#CEC4A8']), (0.16 + 0.1 * r.next()) * (1 - 0.5 * L), r, 3);
        dab(ctx, x + w + 2, t0 + h * reach * 0.55, Math.max(2, w * 0.18), h * reach * 0.5, '#1A2228', 0.22 + 0.1 * L, r, 3);
        brush(ctx, [[x, t0 + 1.5], [x + w, cliffY(x + w) + 1.5]], r.range(1.5, 3), '#1E2620', 0.3, 0.6);
        ctx.restore();
      });
    }
  }

  // 4. the light on the face: paler toward the top; the flanks of the points turned to the light pale, those turned
  // away cool (where the shore runs back into a cove or out to a point)
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += 24) {
      const sl = (shoreY(x + 12) - shoreY(x - 12)) / 24;
      const fall = (cliffY(x + 24) - cliffY(x)) / 24;
      const seed = seedOf(65, i++);
      if (!hasFace(x - 12, x + 36)) continue;
      add(x - 16, x + 40, (ctx) => {
        const r = new Rand(seed);
        ctx.save();
        tracePoly(ctx, facePolyAB(x - 12, x + 36));
        ctx.clip();
        const h = faceH(x + 12);
        dab(ctx, x + 12, cliffY(x + 12) + h * 0.16, 30, Math.max(2, h * 0.2), '#F4E8C8', 0.12 * (1 - 0.7 * lee(x)), r, 2);
        dab(ctx, x + 12, shoreY(x + 12) - h * 0.16, 32, Math.max(2, h * 0.24), '#1E262A', 0.2 + 0.12 * lee(x), r, 2);
        if (Math.abs(sl) > 0.25) dab(ctx, x + 12, cliffY(x + 12) + h * 0.5, 22, h * 0.55, sl > 0 ? '#F2E6C6' : '#24303A', clamp(Math.abs(sl) * 0.35, 0, 0.32), r, 3);
        // (a point's end falling away to the right is turned from the light)
        if (fall > 0.4) dab(ctx, x + 12, cliffY(x + 12) + h * 0.5, 24, h * 0.55, '#24303A', clamp(fall * 0.18, 0, 0.4), r, 3);
        ctx.restore();
      });
    }
  }
  return out;
}
