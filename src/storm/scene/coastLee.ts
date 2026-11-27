/**
 * The dangerous shore and the rocks off the coast (world units). Behind home, the lee shore: reefs of low black rock
 * running out from the shore in ribs, the sea breaking white along their seaward edges; dark wet slabs tilted into the
 * water with a sheen on them; thorn and scrub bent flat by the wind on the low ground. Along the coast ahead, a stack
 * or two standing off the cliffs and the far headland's point, bedded like the cliffs, a cap of turf, surf at the foot.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { dab, pen, type Pt } from './art';
import { brush, mix, paintForm } from './boatInk';
import { brushBand } from './paintkit';
import { facet } from './coastBack';
import { gorse, heathDrift, outcrop, paintTree } from './terrain';
import { paintFarm } from './buildings';
import { HOME_SPAN, LAND_X0, LAND_X1, LEE_GULLIES, LEE_KNOLLS, SHORE_MAX, cliffY, landAt, rockAt, shoreY, topY } from './coastProfile';
import { leeFarmMarks } from './coastFields';
import type { Mark } from './coastPlan';

const lee = (x: number): number => clamp((rockAt(x) - 0.72) / 0.25, 0, 1);
/** the lowest a rock may reach (the lanes' water begins below it) */
const FOOT = SHORE_MAX + 2;

/** a low wet rock: flat-topped, dark, a sheen on its lit shoulder, weed at the waterline */
function wetRock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: Rand, dark: number): void {
  const pts = [x - w, y + 0.6, x - w * 0.8, y - h * 0.7, x - w * 0.2, y - h, x + w * 0.6, y - h * 0.8, x + w, y + 0.6];
  paintForm(ctx, pts, mix(r.pick(['#4A4E50', '#3E4446', '#55524C']), '#1E2426', dark), r, { alpha: 0.96, layers: 2, lite: true, speck: 3, ink: '#161A1C', inkA: 0.45, inkW: 0.3, light: '#9AA4A8', shade: '#161A1C', lightA: 0.25, shadeA: 0.4 });
  brush(ctx, [[x - w * 0.7, y - h * 0.72], [x - w * 0.05, y - h * 0.95]], Math.max(0.4, h * 0.16), '#D8E0E2', 0.4, 0.8);
  dab(ctx, x, y - 0.2, w * 0.9, Math.max(0.6, h * 0.16), r.pick(['#3E4A30', '#4F5A3A', '#5A4E2E']), 0.6, r, 2);
}

/** surf breaking along a line: white, broken, a spray of touches thrown up */
function surf(ctx: CanvasRenderingContext2D, line: Pt[], r: Rand, k: number): void {
  if (line.length < 2) return;
  brushBand(ctx, line, (t) => (0.6 + 2.2 * Math.sin(Math.PI * t)) * k, '#F4F7F2', 0.7, r, { layers: 2, bristles: 3, bristleAlpha: 0.45, amp: 0.1 });
  for (let i = 0; i < 6 * k; i++) {
    const [px, py] = line[r.int(0, line.length - 1)]!;
    dab(ctx, px + r.range(-3, 3), py - r.range(0.5, 3.5) * k, r.range(0.8, 2.2) * k, r.range(0.5, 1.2) * k, '#FBFCF8', 0.55, r, 2);
  }
}

export function leeMarks(seedOf: (k: number, i: number) => number): { land: Mark[]; foot: Mark[] } {
  const land: Mark[] = [];
  const foot: Mark[] = [];
  const pos = new Rand(5901);
  // 0. the lee shore's own farms: a rough patchwork of walled closes on its lower slopes, moor above and between
  leeCountry(land, seedOf, 'ground');
  for (const m of leeFarmMarks(seedOf)) land.push(m);
  // 1. scrub and thorn bent flat on the lee shore's low ground; gorse in dark clumps
  {
    let i = 0;
    const clumps = makeNoise2D(5933);
    // (in clumps: dense thickets in the hollows and along the gullies, bare turf and heather between)
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(4, 13)) {
      if (lee(x) < 0.5 || landAt(x) < 0.6) continue;
      const gullyNear = LEE_GULLIES.some((g) => Math.abs(x - g.x) < g.w * 1.8);
      if (clumps(x * 0.014, 0.4) < (gullyNear ? 0.25 : 0.56)) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * Math.pow(pos.next(), 0.6);
      const sc = 0.5 + 0.4 * clamp((y - topY(x)) / Math.max(10, cliffY(x) - topY(x)), 0, 1);
      const seed = seedOf(91, i++);
      const tree = pos.chance(0.22);
      land.push({
        x0: x - 16,
        x1: x + 24,
        paint: (ctx) => {
          const r = new Rand(seed);
          if (tree) paintTree(ctx, x, y, sc * 0.5, r, 'thorn');
          else {
            // a thicket: a dark mass of bent scrub with its lit tops and the odd rusted bramble, wind-laid to the right
            dab(ctx, x + 2, y + 1, r.range(7, 12) * sc, r.range(1.4, 2.2) * sc, '#1E2420', 0.35, r, 2);
            for (let k = 0; k < 8; k++) {
              const dx = x + r.gauss() * 6 * sc;
              const dy = y - r.range(0, 3) * sc;
              const c = r.pick(['#3A4234', '#46402E', '#3C3A30', '#525A3E', '#5E4A34']);
              dab(ctx, dx, dy, r.range(2.4, 5.5) * sc, r.range(1.3, 2.6) * sc, c, 0.7, r, 2, 0.15);
              if (k % 3 === 0) dab(ctx, dx - 1, dy - 1, r.range(1.2, 2.4) * sc, r.range(0.6, 1.2) * sc, mix(c, '#B8B070', 0.45), 0.5, r, 2);
            }
          }
        },
      });
    }
  }
  // knolls: each a rounded hill lit on its upper-left flank and in shadow on the right, heather and bracken drifting down
  // it, a crown of crags and a scatter of fallen stone; between them the gullies, cut dark, a thread of water and rushes
  {
    LEE_KNOLLS.forEach((k, ki) => {
      const seed = seedOf(98, ki);
      land.push({
        x0: k.x - k.w * 1.5,
        x1: k.x + k.w * 1.5,
        paint: (ctx) => {
          const r = new Rand(seed);
          for (let xs = k.x - k.w * 1.3; xs < k.x + k.w * 1.3; xs += r.range(8, 16)) {
            const t0 = topY(xs);
            const left = xs < k.x;
            const L = r.range(30, 120) * (1 - Math.min(1, Math.abs(xs - k.x) / (k.w * 1.6)) * 0.5);
            const dr = left ? r.range(-0.1, 0.25) : r.range(0.1, 0.5);
            const line: Pt[] = [];
            for (let q = 0; q <= 5; q++) line.push([xs + dr * L * (q / 5) + 2 * Math.sin(q * 1.9 + xs), t0 + 1 + L * (q / 5)]);
            const w = r.range(7, 15);
            if (left) facet(ctx, line, (t) => -w * (0.5 + 0.6 * t), () => w * 0.3, r.pick(['#B6A86E', '#A39A62', '#8E9A5E']), 0.17, r, true);
            else facet(ctx, line, () => -w * 0.3, (t) => w * (0.5 + 0.7 * t), r.pick(['#1E2822', '#26302A', '#2E2C2E']), 0.24, r, true);
          }
        },
      });
      // (its heather, crown and scree a mark of their own: no one mark is a long slice)
      land.push({
        x0: k.x - k.w * 1.5,
        x1: k.x + k.w * 1.5,
        paint: (ctx) => {
          const r = new Rand(seed + 1);
          // heather and bracken drifting down its lit flank
          for (let q = 0; q < 4; q++) {
            const xs = k.x - k.w * r.range(0.1, 1.1);
            heathDrift(ctx, xs, topY(xs) + r.range(10, 40), r.range(14, 30), r.range(3, 7), r.pick(['#8A5A36', '#7E5A3E', '#6A5446', '#9A8A50', '#B8693C']), r, 30, 0.9);
          }
          // the crown: a pile of crags standing on its summit, lit on the left, with the stone fallen below it
          const ty = topY(k.x) + 2;
          const nC = r.int(3, 6);
          for (let j = 0; j < nC; j++) {
            const cx = k.x + r.range(-k.w * 0.28, k.w * 0.28);
            const cy = topY(cx) + 2.5;
            const cw = r.range(4, 10);
            const hh = r.range(5, 14);
            const crag = [cx - cw, cy + 1, cx - cw * 0.8, cy - hh * 0.7, cx - cw * 0.2, cy - hh, cx + cw * 0.9, cy - hh * 0.55, cx + cw, cy + 1];
            paintForm(ctx, crag, r.pick(['#8A908C', '#7C8284', '#9A9A92', '#70767A']), r, { alpha: 0.96, layers: 2, speck: 4, ink: '#161A1C', inkA: 0.4, inkW: 0.3, light: '#E4E2D2', shade: '#14181A', lightA: 0.34, shadeA: 0.45 });
            pen(ctx, [[cx - cw * 0.6, cy - hh * 0.4], [cx + cw * 0.6, cy - hh * 0.2]], r, { color: '#161A1C', alpha: 0.4, w: 0.3 });
          }
          for (let j = 0; j < 8; j++) {
            const sx = k.x + r.gauss() * k.w * 0.4 + k.w * 0.1;
            paintForm(ctx, [sx - 1.6, ty + 18 + j * 2.4, sx - 0.4, ty + 15.4 + j * 2.4, sx + 1.4, ty + 17 + j * 2.4, sx + 1.2, ty + 19 + j * 2.4], r.pick(['#4E5456', '#5A5C58', '#464C50']), r, { alpha: 0.9, layers: 1, lite: true, speck: 1, ink: '#161A1C', inkA: 0.3, inkW: 0.2 });
          }
        },
      });
    });
    LEE_GULLIES.forEach((g, gi) => {
      const seed = seedOf(99, gi);
      land.push({
        x0: g.x - 90,
        x1: g.x + 90,
        paint: (ctx) => {
          const r = new Rand(seed);
          const y0 = topY(g.x) + 2;
          const y1 = shoreY(g.x) - 8;
          const line: Pt[] = gullyLine(g, gi, y0, y1);
          // the cut: dark, widening as it comes down, a lit lip on its left side, a pale thread of water in it
          brushBand(ctx, line.map(([a, b]) => [a + 1.4, b] as Pt), (t) => 2 + 8 * t, '#161C1A', 0.34, r, { layers: 3, bristles: 3, amp: 0.12 });
          brushBand(ctx, line.map(([a, b]) => [a - 5 - 8 * (b - y0) / (y1 - y0), b] as Pt), (t) => 2 + 5 * t, '#D2C48A', 0.24, r, { layers: 2, amp: 0.1 });
          brushBand(ctx, line.slice(3).map(([a, b]) => [a + 0.6, b] as Pt), (t) => 0.8 + 0.8 * t, '#C8D4D6', 0.5, r, { layers: 1, bristles: 2, amp: 0.1 });
        },
      });
      // (its thicket, rushes and boulders a mark of their own)
      land.push({
        x0: g.x - 90,
        x1: g.x + 90,
        paint: (ctx) => {
          const r = new Rand(seed + 1);
          const y0 = topY(g.x) + 2;
          const y1 = shoreY(g.x) - 8;
          const line: Pt[] = gullyLine(g, gi, y0, y1);
          // thicket and rushes along it, and boulders in its bed
          for (let q = 0; q < 17; q++) {
            const [a, b] = line[r.int(1, 14)]!;
            const side = r.sign();
            const sc = 0.5 + 0.5 * ((b - y0) / (y1 - y0));
            const dx = a + side * r.range(5, 16) * (0.5 + sc);
            if (r.chance(0.2)) paintTree(ctx, dx, b + r.range(-2, 3), sc * 0.55, r, 'thorn');
            else dab(ctx, dx, b + r.range(-2, 2), r.range(2, 5) * sc * 1.3, r.range(1, 2.2) * sc * 1.3, r.pick(['#2E3A2C', '#3A4234', '#46402E', '#525A3E', '#6A4A30']), 0.7, r, 2, 0.2);
          }
          for (let q = 0; q < 6; q++) {
            const [a, b] = line[r.int(4, 14)]!;
            wetRock(ctx, a + r.range(-4, 4), b + 2, r.range(2, 5), r.range(1.4, 3), r, 0.3);
          }
        },
      });
    });
  }
  // swells on the plain below the knolls: low rises lit on their left, a shade gathering on their right, so the ground
  // between the knolls is country and not a flat wash
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(26, 110)) {
      if (lee(x) < 0.55 || landAt(x) < 0.6 || pos.chance(0.25)) continue;
      const span = cliffY(x) - topY(x);
      const y = topY(x) + span * pos.range(0.2, 0.62);
      const L = pos.range(30, 100);
      const w = pos.range(22, 90);
      const seed = seedOf(100, i++);
      const lean = pos.range(0.1, 0.55);
      land.push({
        x0: x - w * 1.4,
        x1: x + w * 1.4 + L * 0.4,
        paint: (ctx) => {
          const r = new Rand(seed);
          const line: Pt[] = [];
          for (let q = 0; q <= 5; q++) line.push([x + L * lean * (q / 5) + 3 * Math.sin(q * 1.3 + x), y + L * (q / 5)]);
          facet(ctx, line, (t) => -w * (0.35 + 0.8 * Math.sin(Math.PI * t * 0.8)), () => w * 0.05, r.pick(['#B6A86E', '#A39A62', '#9AA264']), r.range(0.08, 0.15), r, true);
          facet(ctx, line, () => -w * 0.05, (t) => w * (0.3 + 0.9 * Math.sin(Math.PI * t * 0.8)), r.pick(['#1E2822', '#26302A', '#2E2C2E']), r.range(0.09, 0.17), r, true);
        },
      });
    }
  }
  // rock breaking through the lee shore's turf: ribs of slate tilted with the beds, lit on their upper edge; peat
  // pools holding the sky's light
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(12, 40)) {
      if (lee(x) < 0.5 || landAt(x) < 0.6) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * pos.range(0.08, 0.95);
      const k = clamp((y - topY(x)) / Math.max(10, cliffY(x) - topY(x)), 0, 1);
      const sc = 1 + 1.3 * k;
      const seed = seedOf(95, i++);
      const pool = pos.chance(0.12);
      land.push({
        x0: x - 24 * sc,
        x1: x + 24 * sc,
        paint: (ctx) => {
          const r = new Rand(seed);
          if (pool) {
            dab(ctx, x, y, r.range(5, 12) * sc, r.range(0.8, 1.6) * sc, '#AEB8BA', 0.75, r, 2);
            brush(ctx, [[x - 5 * sc, y - 0.6 * sc], [x + 4 * sc, y - 0.8 * sc]], 0.5 * sc, '#22282A', 0.45, 0.6);
            return;
          }
          // (each outcrop its own: one big slab and a few broken ones, tilted either way, half sunk in the turf)
          const n = r.int(1, 4);
          const tilt = r.range(0.2, 0.9) * (r.chance(0.6) ? 1 : -1);
          for (let j = 0; j < n; j++) {
            const rx = x + r.gauss() * 5 * sc;
            const ry = y + r.range(-1.5, 1.5) * sc;
            const L = r.range(3, 11) * sc * (j === 0 ? 1.3 : 0.7);
            const hh = r.range(1, 3.6) * sc * (j === 0 ? 1 : 0.7);
            const slab = [rx - L * 0.5, ry + 0.5, rx - L * r.range(0.2, 0.5) + tilt * hh, ry - hh * r.range(0.7, 1), rx + L * r.range(0.2, 0.5) + tilt * hh, ry - hh * r.range(0.5, 0.9), rx + L * 0.55, ry + 0.5];
            const c = mix(r.pick(['#4E5456', '#5A5C58', '#464C50', '#625E54', '#3E4446']), '#5E6440', r.range(0, 0.3));
            paintForm(ctx, slab, c, r, { alpha: r.range(0.75, 0.94), layers: 1, lite: true, speck: 2, ink: '#1A1E20', inkA: 0.3, inkW: 0.22 * sc, light: '#A8B0B0', shade: '#1A1E20' });
            if (r.chance(0.6)) brush(ctx, [[slab[2]!, slab[3]! + 0.3], [slab[4]!, slab[5]! + 0.3]], 0.35 * sc, '#C8CEC8', r.range(0.2, 0.45), 0.6);
            dab(ctx, rx, ry + 0.3 * sc, L * 0.6, 0.8 * sc, r.pick(['#4A5434', '#5A4E32']), 0.5, r, 2);
          }
          dab(ctx, x + 4 * sc, y + 0.8 * sc, 10 * sc, 1 * sc, '#22282A', 0.25, r, 2);
        },
      });
    }
  }
  // broad drifts of the lee shore's moor: dark heather, rust bracken, wet green, lying along the slope
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(20, 60)) {
      if (lee(x) < 0.5 || landAt(x) < 0.6) continue;
      const y = topY(x) + (cliffY(x) - topY(x)) * pos.range(0.05, 0.9);
      const seed = seedOf(96, i++);
      const col = pos.pick(['#4A3A40', '#5A4636', '#7A5234', '#3E4A3A', '#2E3830', '#5E5848']);
      const rx = pos.range(30, 90);
      land.push({
        x0: x - rx - 10,
        x1: x + rx + 10,
        paint: (ctx) => {
          const r = new Rand(seed);
          dab(ctx, x, y, rx, r.range(4, 10), col, r.range(0.18, 0.32), r, 4, r.range(-0.06, 0.06));
        },
      });
    }
  }
  // crags on the lee shore's knolls: dark piles of slate standing on the skyline
  {
    let i = 0;
    for (let x = LAND_X0 + 30; x < LAND_X1; x += pos.range(60, 200)) {
      if (lee(x) < 0.6 || landAt(x) < 0.6) continue;
      const knoll = topY(x) < topY(x - 25) && topY(x) < topY(x + 25);
      if (!knoll && pos.chance(0.6)) continue;
      const seed = seedOf(97, i++);
      land.push({
        x0: x - 30,
        x1: x + 30,
        paint: (ctx) => {
          const r = new Rand(seed);
          const y = topY(x) + 3;
          const n = r.int(3, 6);
          for (let j = 0; j < n; j++) {
            const cx = x + r.range(-14, 14);
            const w = r.range(4, 9);
            const hh = r.range(4, 11);
            const crag = [cx - w, y + 1, cx - w * 0.7, y - hh * 0.8, cx - w * 0.1, y - hh, cx + w * 0.8, y - hh * 0.6, cx + w, y + 1];
            paintForm(ctx, crag, r.pick(['#4A5054', '#545A5C', '#3E4448']), r, { alpha: 0.96, layers: 2, speck: 4, ink: '#161A1C', inkA: 0.5, inkW: 0.3, light: '#A8B0B2', shade: '#14181A', lightA: 0.3, shadeA: 0.45 });
            pen(ctx, [[cx - w * 0.6, y - hh * 0.4], [cx + w * 0.6, y - hh * 0.2]], r, { color: '#161A1C', alpha: 0.4, w: 0.3 });
          }
        },
      });
    }
  }
  // 2. reefs running out from the lee shore: ribs of low black rock pointing to sea, surf along their seaward side
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(30, 110)) {
      if (lee(x) < 0.6 || landAt(x) < 0.6) continue;
      const len = pos.range(20, 60);
      const dir = pos.range(0.5, 1.6) * (pos.chance(0.75) ? 1 : -1);
      const n = pos.int(3, 7);
      const seed = seedOf(92, i++);
      add2(foot, x - len * 2 - 10, x + len * 2 + 10, (ctx) => {
        const r = new Rand(seed);
        const y0 = shoreY(x) - 1;
        const line: Pt[] = [];
        // (rocks clustered unevenly along a bending rib, some barely awash)
        let u = 0;
        const bendR = r.range(-0.4, 0.4);
        for (let k = 0; k < n; k++) {
          u = Math.min(1, u + r.range(0.08, 0.4));
          if (k === 0) u = r.range(0, 0.15);
          const rx = x + dir * len * u + bendR * len * Math.sin(Math.PI * u) + r.range(-3, 3);
          const ry = Math.min(FOOT, y0 + (FOOT - y0) * u + r.range(-1.2, 1.2));
          const w = r.range(2.5, 12) * (1 - 0.35 * u);
          wetRock(ctx, rx, ry, w, r.range(2, 4.5) * (1 - 0.3 * u), r, 0.35);
          line.push([rx + w * 0.4, ry + 0.8]);
        }
        // the sea breaking on the reef's outer rocks only, a burst along the foot of each
        for (const [px, py] of line.slice(Math.floor(n / 2))) surf(ctx, [[px - r.range(5, 9), py], [px + r.range(3, 7), py + 0.3]], r, 0.75);
      });
    }
  }
  // 3. dark wet slabs tilted into the water along the lee shore, a sheen along their tilt
  {
    let i = 0;
    for (let x = LAND_X0; x < LAND_X1; x += pos.range(16, 50)) {
      if (lee(x) < 0.6 || landAt(x) < 0.6 || pos.chance(0.4)) continue;
      const w = pos.range(10, 26);
      const seed = seedOf(93, i++);
      add2(foot, x - 4, x + w + 4, (ctx) => {
        const r = new Rand(seed);
        const ya = shoreY(x) - r.range(5, 12);
        const yb = Math.min(FOOT, shoreY(x + w) + r.range(0, 2));
        const slab = [x, ya, x + w * 0.5, ya - r.range(0, 2), x + w, yb - 1.5, x + w * 0.9, yb, x - 1, ya + 3];
        paintForm(ctx, slab, r.pick(['#3A4144', '#44484A', '#363C3C']), r, { alpha: 0.95, layers: 2, lite: true, speck: 2, ink: '#121618', inkA: 0.4, inkW: 0.28, light: '#8A9498', shade: '#121618' });
        brush(ctx, [[x + 1, ya + 0.6], [x + w * 0.85, yb - 2]], 0.7, '#C8D2D6', 0.35, 0.7);
        surf(ctx, [[x + w * 0.6, yb], [x + w + 2, yb + 0.4]], r, 0.7);
      });
    }
  }
  // 4. stacks off the cliffs and the far headland's point: bedded rock, a cap of turf, surf at the foot
  {
    const STACKS: [number, number, number][] = [
      [-1560, 16, 9], [-2310, 22, 10], [492, 44, 13], [1532, 26, 9], [2452, 36, 12], [3418, 62, 17], [3452, 30, 10], [3566, 24, 8],
    ];
    STACKS.forEach(([x, h, w], i) => {
      const seed = seedOf(94, i);
      add2(foot, x - w * 2, x + w * 2, (ctx) => {
        const r = new Rand(seed);
        const y = FOOT - r.range(0, 1.5);
        const L = lee(x);
        const pts: number[] = [];
        const n = 7;
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          pts.push(x - w * (1 - 0.25 * u) + r.range(-1, 1), y - h * u);
        }
        pts.push(x + r.range(-2, 2), y - h - r.range(1, 4));
        for (let k = n; k >= 0; k--) {
          const u = k / n;
          pts.push(x + w * (1 - 0.3 * u) + r.range(-1, 1), y - h * u);
        }
        const c = L > 0.5 ? '#4A5054' : r.pick(['#9A9282', '#8E8A7E', '#A49A84']);
        paintForm(ctx, pts, c, r, { alpha: 0.97, layers: 3, speck: 10, ink: '#24221E', inkA: 0.5, inkW: 0.4, light: '#EAE0C6', shade: '#222A30', lightA: 0.3, shadeA: 0.45 });
        // its beds and joints, the shade on its right, the wet foot
        for (let yy = y - h + r.range(2, 5); yy < y - 2; yy += r.range(3, 7)) {
          const k = (y - yy) / h;
          const half = w * (1 - 0.25 * (1 - k));
          pen(ctx, [[x - half + 1, yy], [x + half - 1, yy + r.range(-1, 1)]], r, { color: '#2A2622', alpha: 0.35, w: 0.3, dash: [4, 3], gap: [0.5, 1.5] });
        }
        dab(ctx, x + w * 0.45, y - h * 0.5, w * 0.45, h * 0.5, '#1E262C', 0.3, r, 3);
      });
      // (its foot, cap and the surf round it, a mark of their own: no one mark is a long slice)
      add2(foot, x - w * 2, x + w * 2, (ctx) => {
        const r = new Rand(seed + 7);
        const y = FOOT - 1;
        dab(ctx, x, y - 2, w * 1.05, 3, '#1A2024', 0.5, r, 2);
        if (lee(x) < 0.5) dab(ctx, x, y - h - 1, w * 0.7, 2.2, r.pick(['#6E7A44', '#5E6E3A']), 0.85, r, 2);
        surf(ctx, [[x - w - 4, y + 0.5], [x, y + 1.2], [x + w + 4, y + 0.5]], r, 1.2);
      });
    });
  }
  leeCountry(land, seedOf, 'over');
  return { land, foot };
}

function add2(list: Mark[], x0: number, x1: number, paint: (ctx: CanvasRenderingContext2D) => void): void {
  list.push({ x0, x1, paint });
}

const HAZE = '#C9CDC6';
const MOOR = ['#5E4A48', '#6A5446', '#7E5A3E', '#4E5040', '#5A5A44', '#6E5E52', '#8A5A36', '#8A6A7A', '#9A8A56', '#B8693C'];
/** how far down its slope a point is: 0 on the skyline ... 1 at the cliff top */
const slopeAt = (x: number, y: number): number => clamp((y - topY(x)) / Math.max(10, cliffY(x) - topY(x)), 0, 1);

/**
 * The lee shore's country, between and over its knolls and farms: the long folds of the land (lit on the upper left,
 * cool in the hollows), moor in drifts of heather and bracken, gorse and granite in clusters, walls running up the
 * slope to the moor, wind-bent thorns, and a lone farm or two with its track. Finer and paler with distance.
 */
function leeCountry(land: Mark[], seedOf: (k: number, i: number) => number, phase: 'ground' | 'over'): void {
  const pos = new Rand(5951);
  const xEnd = HOME_SPAN.west - 60;
  // the folds of the land, laid on over the fields: soft swells lit on their upper left and a cool shade gathering on
  // their right, each its own size and lean, so the slope is modelled and never ruled
  if (phase === 'over') {
    for (let x = LAND_X0, i = 0; x < xEnd; x += pos.range(26, 80), i++) {
      const span = cliffY(x) - topY(x);
      if (span < 30) continue;
      const seed = seedOf(110, i);
      const y = topY(x) + span * pos.range(0.08, 0.9);
      const st = slopeAt(x, y);
      const rx = pos.range(18, 58) * (0.6 + 0.6 * st);
      const ry = pos.range(7, 26) * (0.5 + 0.8 * st);
      const lean = pos.range(-0.7, 0.8);
      land.push({
        x0: x - rx * 2.4,
        x1: x + rx * 2.4,
        paint: (ctx) => {
          const r = new Rand(seed);
          dab(ctx, x - rx * 0.55, y, rx * 0.7, ry, r.pick(['#D6C88C', '#C2BA7A', '#B8C07E']), r.range(0.1, 0.2) * (1 - 0.4 * st), r, 4, lean);
          dab(ctx, x + rx * 0.5, y + ry * 0.1, rx * 0.8, ry * 1.05, r.pick(['#141E1C', '#1E2A26', '#26302C']), r.range(0.08, 0.17), r, 4, lean);
        },
      });
    }
  }
  if (phase === 'ground') {
  // moor: drifts of heather, bracken and wet grass over the whole slope, paler where it is far
  for (let x = LAND_X0, i = 0; x < xEnd; x += pos.range(2.5, 6), i++) {
    const span = cliffY(x) - topY(x);
    const n = span > 220 ? 3 : 2;
    for (let q = 0; q < n; q++) {
      const y = topY(x) + 4 + (span - 8) * Math.pow(pos.next(), 0.85);
      const st = slopeAt(x, y);
      const col = mix(pos.pick(MOOR), HAZE, 0.3 * (1 - st));
      const sc = 0.5 + 0.55 * st;
      const rx = pos.range(12, 34) * sc * 1.5;
      const ry = pos.range(3, 7) * sc * 1.3;
      const seed = seedOf(111, i * 4 + q);
      land.push({ x0: x - rx - 8, x1: x + rx + 8, paint: (ctx) => heathDrift(ctx, x, y, rx, ry, col, new Rand(seed), Math.round(16 + 20 * sc), sc) });
    }
  }
  }
  if (phase !== 'over') return;
  // gorse and granite, in clusters
  for (let x = LAND_X0 + 20, i = 0; x < xEnd; x += pos.range(40, 120), i++) {
    const span = cliffY(x) - topY(x);
    const y = topY(x) + span * pos.range(0.12, 0.9);
    const st = slopeAt(x, y);
    const sc = 0.5 + 0.55 * st;
    const seed = seedOf(112, i);
    land.push({
      x0: x - 50,
      x1: x + 50,
      paint: (ctx) => {
        const r = new Rand(seed);
        const rocky = r.chance(0.5);
        for (let k = r.int(2, 6); k > 0; k--) {
          const px = x + r.gauss() * 18 * sc;
          const py = y + r.gauss() * 5 * sc;
          if (rocky) outcrop(ctx, px, py, sc * r.range(0.6, 1.1), r);
          else gorse(ctx, px, py, r.range(2.5, 6) * sc, r);
        }
      },
    });
  }
  // moor-gate walls running along the contours, broken, bending with the land
  for (let x = LAND_X0 + 60, i = 0; x < xEnd; x += pos.range(90, 240), i++) {
    const span = cliffY(x) - topY(x);
    if (span < 60) continue;
    const seed = seedOf(113, i);
    const y0 = topY(x) + span * pos.range(0.2, 0.7);
    const L = pos.range(90, 230);
    const sl = pos.range(-0.14, 0.22);
    land.push({
      x0: x - 10,
      x1: x + L + 10,
      paint: (ctx) => {
        const r = new Rand(seed);
        const line: Pt[] = [];
        for (let xx = 0; xx <= L; xx += 9) line.push([x + xx, y0 + sl * xx + 3.5 * Math.sin(xx * 0.05 + x) + 2 * Math.sin(xx * 0.13)]);
        for (let k = 0; k < line.length - 1; ) {
          const m = r.int(2, 6);
          const seg = line.slice(k, k + m + 1);
          const st = slopeAt(seg[0]![0], seg[0]![1]);
          k += m + (r.chance(0.35) ? 2 : 0);
          if (seg.length < 2) continue;
          brushBand(ctx, seg.map(([a, b]) => [a + 0.3, b + 0.9] as Pt), () => 1 + 0.5 * st, '#1E2820', 0.22, r, { layers: 1 });
          brushBand(ctx, seg, () => 0.7 + 0.6 * st, mix('#B4AE9C', HAZE, 0.4 * (1 - st)), 0.5 + 0.2 * st, r, { layers: 2, amp: 0.03 });
        }
      },
    });
  }
  // wind-bent thorns standing alone on the slope and along the walls
  for (let x = LAND_X0 + 30, i = 0; x < xEnd; x += pos.range(50, 150), i++) {
    const span = cliffY(x) - topY(x);
    const y = topY(x) + span * pos.range(0.2, 0.85);
    const sc = 0.3 + 0.3 * slopeAt(x, y);
    const seed = seedOf(114, i);
    land.push({ x0: x - 14, x1: x + 24, paint: (ctx) => paintTree(ctx, x, y, sc, new Rand(seed), 'thorn') });
  }
  // a lone farm or two, a track winding down from each to the shore road and up to the moor
  for (const fx of [-1430, -2310, -3020]) {
    if (fx < LAND_X0 + 60 || fx > xEnd) continue;
    const span = cliffY(fx) - topY(fx);
    const y = topY(fx) + span * 0.5;
    const st = slopeAt(fx, y);
    const seed = 6100 + Math.round(fx);
    land.push({
      x0: fx - 90,
      x1: fx + 90,
      paint: (ctx) => {
        const r = new Rand(seed);
        const track: Pt[] = [];
        for (let q = -4; q <= 6; q++) track.push([fx - 6 + q * 5 + 14 * Math.sin(q * 0.8 + fx), y + 3 + q * (span * 0.05)]);
        brushBand(ctx, track.map(([a, b]) => [a + 0.7, b + 0.8] as Pt), () => 2.2, '#1E2820', 0.18, r, { layers: 1 });
        brushBand(ctx, track, (t) => 1.4 + 1.4 * t, '#B09C78', 0.62, r, { layers: 2, amp: 0.05 });
        brushBand(ctx, track, () => 0.6, '#8A9452', 0.35, r, { layers: 1 });
      },
    });
    // (the farm its own mark: no one mark is a long slice)
    const flip = fx % 2 === 0;
    land.push({ x0: fx - 50, x1: fx + 50, paint: (ctx) => paintFarm(ctx, fx, y, 0.34 + 0.16 * st, seed, flip, 0.18 * (1 - st)) });
  }
}

/** a gully's winding course from the skyline to the shore */
function gullyLine(g: { x: number }, gi: number, y0: number, y1: number): Pt[] {
  const line: Pt[] = [];
  for (let q = 0; q <= 14; q++) {
    const t = q / 14;
    line.push([g.x + 26 * Math.sin(t * 4.6 + gi) * t + 9 * Math.sin(t * 12 + gi * 2) * t, y0 + (y1 - y0) * Math.pow(t, 0.9)]);
  }
  return line;
}
