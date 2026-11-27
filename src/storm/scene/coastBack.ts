/**
 * The ranges behind the coast, painted once along its whole length into one soft canvas (world units; coast.ts keeps
 * it): the far moors, palest and coolest, a long range whose passes dip; then the nearer ridges, still cool and
 * hazed but with their own light and shade, a patchwork of fields hinted in irregular patches along their contours,
 * hedges as broken dashes, woods in the hollows; over the lee shore they turn dark and peaty. Mist lies at the foot
 * of each. Past the far headland the sea runs out to the horizon, with a low island far off, as in the approved
 * harbor. Light from the upper left: a slope rising to the right faces it.
 */
import { Rand, clamp, makeNoise2D } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { HORIZON } from './geom';
import { backrun, dab, gradeFill, pen, type Pt } from './art';
import { brush, mix } from './boatInk';
import { LAND_X0, LAND_X1, farY, midY, rockAt } from './coastProfile';

/** the back canvas covers these heights (world y) */
export const BACK_Y0 = -90;
export const BACK_Y1 = 470;

const lee = (x: number): number => clamp((rockAt(x) - 0.72) / 0.25, 0, 1);

function skyPoly(f: (x: number) => number, x0: number, x1: number, foot: number): number[] {
  const poly: number[] = [];
  for (let x = x0; x <= x1; x += 6) poly.push(x, f(x));
  // (where the range has run down below the horizon it has no body: the sea shows past the far headland)
  for (let x = x1; x >= x0; x -= 6) poly.push(x, f(x) >= HORIZON + 1 ? f(x) : foot);
  return poly;
}

/** a range's light and shade along its skyline: slopes that rise to the right are lit, those falling are cool */
function slopes(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand, lit: string, shade: string, depth: number, k: number): void {
  for (let x = LAND_X0; x < LAND_X1; x += rnd.range(10, 24)) {
    const t = f(x);
    const sl = f(x + 14) - f(x - 14);
    const isLit = sl < 0;
    const a = clamp(Math.abs(sl) * 0.03 * k, 0.04, 0.3);
    dab(g, x + (isLit ? -4 : 6), t + rnd.range(isLit ? 9 : 5, depth), rnd.range(24, 54), rnd.range(2.5, 6), isLit ? lit : shade, isLit ? a * 0.6 : a * 0.8, rnd, 3, clamp(-sl * 0.02, -0.35, 0.35));
  }
}

/** a faint broken ink line along a skyline */
function skyInk(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand, alpha: number): void {
  for (let x = LAND_X0; x < LAND_X1; ) {
    const len = rnd.range(40, 160);
    const pts: Pt[] = [];
    for (let xx = x; xx <= x + len; xx += 6) pts.push([xx, f(xx) + 0.4]);
    if (pts.length > 1 && f(x) < HORIZON - 2) pen(g, pts, rnd, { color: '#3A4048', alpha, w: 0.45, wob: 0.25 });
    x += len + rnd.range(20, 120);
  }
}

/** the nearer ridges' skyline has life: tors of granite on the knolls, thorns leaning off the sea, a cairn */
function skyline(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand): void {
  for (let x = LAND_X0; x < LAND_X1; x += rnd.range(30, 140)) {
    const y = f(x);
    if (y > HORIZON - 4) continue;
    const knoll = f(x) < f(x - 30) && f(x) < f(x + 30);
    if (knoll && rnd.chance(0.6)) {
      // a tor: a few rounded slabs on the knoll, lit on the left
      const n = rnd.int(2, 4);
      for (let k = 0; k < n; k++) {
        const tx = x + rnd.range(-6, 6);
        const tw = rnd.range(2, 4.5);
        const th = rnd.range(1.5, 3.5);
        dab(g, tx, y - th * 0.4, tw, th, '#7E868A', 0.7, rnd, 2);
        dab(g, tx - tw * 0.3, y - th * 0.7, tw * 0.5, th * 0.4, '#C8C8BC', 0.45, rnd, 2);
      }
    } else if (rnd.chance(0.5)) {
      // a thorn, leaning inland off the sea
      const h = rnd.range(2.5, 5);
      brush(g, [[x, y + 0.5], [x + 0.6, y - h * 0.6], [x + 1.4, y - h]], 0.5, '#46504A', 0.7, 0.9);
      dab(g, x + 1.8, y - h, h * 0.7, h * 0.35, '#56605A', 0.55, rnd, 2, -0.2);
    }
  }
}

/**
 * One facet of a slope: a soft wedge laid down a line (the spur), its two sides at x offsets that open as they go (so it
 * is a face, not a stroke), its colour strongest at the top and melting away down the slope, its edges unevenly wet.
 */
export function facet(g: CanvasRenderingContext2D, line: Pt[], offL: (t: number) => number, offR: (t: number) => number, col: string, a: number, rnd: Rand, soft = false): void {
  const n = line.length;
  const left: number[] = [];
  const right: number[] = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    const [x, y] = line[k]!;
    left.push(x + offL(t) + rnd.range(-1.6, 1.6), y);
    right.push(x + offR(t) + rnd.range(-1.6, 1.6), y);
  }
  const poly: number[] = [...left];
  for (let k = n - 1; k >= 0; k--) poly.push(right[k * 2]!, right[k * 2 + 1]!);
  const [x0, y0] = line[0]!;
  const [x1, y1] = line[n - 1]!;
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  // (a rise in the middle of a slope has no edge at its top either: it swells and fades)
  gr.addColorStop(0, rgba(col, soft ? 0 : a));
  if (soft) gr.addColorStop(0.3, rgba(col, a));
  gr.addColorStop(0.45, rgba(col, a * 0.65));
  gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr;
  tracePoly(g, poly);
  g.fill();
}

/**
 * The form of a range: spurs running down from its summits, each lit on its left flank (the light is from the upper
 * left) and shaded in the fold on its right, gullies cut between them, broken crags and scree high up where it is
 * steep. Each spur is its own length, lean and width; none is repeated, and they overlap into one mass.
 */
function relief(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand, o: { lit: string; shade: string; fold: string; depth: number; step: [number, number]; k: number; litA: number; shadeA: number; soft?: boolean }): void {
  const cl = makeNoise2D(rnd.int(1, 9999));
  for (let x = LAND_X0; x < LAND_X1; ) {
    // (spurs come in clusters and gaps: the step follows a slow noise, never a steady beat)
    const gather = cl(x * 0.004, 0.5);
    x += rnd.range(o.step[0] * 0.35, o.step[1] * (0.6 + 1.9 * gather * gather));
    const y0 = f(x);
    if (y0 > HORIZON - 3 || rnd.chance(0.22)) continue;
    // widths from slender ribs to broad shoulders, lengths from short to the whole face, every angle
    const wk = Math.pow(rnd.next(), 1.6);
    const L = (0.12 + 0.9 * rnd.next() * rnd.next() + 0.2 * rnd.next()) * o.depth;
    const fa = rnd.range(0.3, 1.4);
    const sl = f(x + 14) - f(x - 14);
    const drift = rnd.range(-0.9, 1.1) + clamp(-sl * 0.025, -0.6, 0.6);
    const ph = rnd.range(0, 6);
    const bend = rnd.range(-12, 12);
    const line: Pt[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      line.push([x + drift * L * t + bend * Math.sin(t * 3 + ph) * t, y0 + 1.5 + L * t * (0.8 + 0.2 * Math.sin(ph + t * 3))]);
    }
    const w = (6 + 62 * wk) * o.k;
    const steep = clamp(Math.abs(sl) * 0.06, 0.25, 1);
    // a spindle: it swells from nothing, is fullest part way down and melts away, so there is no long wedge
    const sp = (t: number): number => Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * t)), 0.8);
    const lobe = rnd.range(0.7, 1.3);
    facet(g, line, (t) => -w * (0.15 + 0.85 * sp(t)) * lobe, () => w * 0.04, o.lit, o.litA * fa * (0.7 + 0.6 * steep), rnd, true);
    facet(g, line, () => -w * 0.04, (t) => w * (0.1 + 0.8 * sp(t)) * (2 - lobe), o.shade, o.shadeA * fa * (0.7 + 0.6 * steep), rnd, true);
    // the crest of the spur: a crisp thin line of fold along it, broken (nearer edges are sharper than the haze)
    if (rnd.chance(0.55)) {
      pen(g, line.slice(0, 2 + rnd.int(2, 5)).map(([a, b]) => [a - 0.5, b] as Pt), rnd, { color: o.fold, alpha: 0.16 + 0.12 * steep, w: 0.4 * o.k, dash: [6, 10], gap: [0.5, 2], wob: 0.2 });
    }
    if (rnd.chance(0.3)) {
      const gl = line.slice(0, 3 + rnd.int(2, 4)).map(([a, b], k) => [a + w * 0.9 + 2.5 * Math.sin(k * 1.7 + ph), b] as Pt);
      facet(g, gl, () => -0.6 * o.k, () => 0.9 * o.k, o.fold, o.shadeA * 1.2, rnd, true);
    }
    // crags and scree on the steep upper face
    if (rnd.chance(0.35 * steep)) {
      const cy = y0 + rnd.range(4, 0.3 * L + 5);
      const cx = x + drift * (cy - y0) * 0.5 + rnd.range(-3, 3);
      dab(g, cx, cy, rnd.range(3, 8) * o.k, rnd.range(1.2, 2.6) * o.k, o.lit, 0.3 * o.litA * 4, rnd, 2, -0.2);
      dab(g, cx + 2, cy + 1.4, rnd.range(2, 6) * o.k, rnd.range(0.8, 1.8) * o.k, o.fold, 0.32, rnd, 2);
    }
  }
}

/** mist lying along the foot of a range */
function mist(g: CanvasRenderingContext2D, y0: number, y1: number, a: number): void {
  const m = g.createLinearGradient(0, y0, 0, y1);
  m.addColorStop(0, 'rgba(226,228,220,0)');
  m.addColorStop(1, `rgba(226,228,220,${a})`);
  g.fillStyle = m;
  g.fillRect(LAND_X0, y0, LAND_X1 - LAND_X0, y1 - y0);
}

/** fields hinted on a range: irregular patches in bands along its contours, finer toward its skyline, hedges as
 *  broken dashes, never a grid (each band its own widths and slants, many plots left as rough grazing) */
function patchwork(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand, pal: string[], haze: string, alpha: number, wet: number, reach = 170): void {
  const nz = makeNoise2D(rnd.int(1, 9999));
  const sm = (x: number): number => (f(x - 50) + f(x - 25) + f(x) + f(x + 25) + f(x + 50)) / 5;
  let off = 12;
  let gap = 7;
  for (let band = 0; off < reach; band++) {
    const o0 = off;
    const o1 = off + gap * rnd.range(0.8, 1.3);
    const yA = (x: number): number => sm(x) + o0 + 6 * (nz(x * 0.006, band * 0.9) - 0.5) * (1 + o0 * 0.04);
    const yB = (x: number): number => sm(x) + o1 + 6 * (nz(x * 0.006, band * 0.9 + 0.45) - 0.5) * (1 + o1 * 0.04);
    const t = clamp(o0 / (reach * 0.94), 0, 1);
    for (let x = LAND_X0 + rnd.range(0, 30); x < LAND_X1; ) {
      const w = (14 + 46 * t) * rnd.range(0.5, 1.7);
      const sa = rnd.range(-0.5, 0.5);
      const sb = rnd.range(-0.5, 0.5);
      const h = yB(x) - yA(x);
      if (rnd.chance(0.68 - 0.3 * lee(x)) && f(x) < HORIZON + 40) {
        // (an irregular close: its edges follow the contours with a little wander, its sides slanted, never a box)
        const wv = (xx: number, k: number): number => 0.22 * h * Math.sin(xx * 0.043 + k * 1.7 + x * 0.9);
        const m1 = x + w * rnd.range(0.3, 0.5);
        const m2 = x + w * rnd.range(0.55, 0.8);
        const poly = [x + sa * h, yA(x), m1, yA(m1) + wv(m1, 1), m2, yA(m2) + wv(m2, 2), x + w + sb * h, yA(x + w), x + w + sb * h * 0.2, yB(x + w), m2, yB(m2) + wv(m2, 3), m1, yB(m1) + wv(m1, 4), x - sa * h * 0.3, yB(x)];
        const c = mix(rnd.pick(pal), haze, 0.5 * (1 - t));
        g.fillStyle = rgba(c, alpha * rnd.range(0.6, 1.3));
        tracePoly(g, poly);
        g.fill();
        if (rnd.chance(0.5)) pen(g, [[poly[0]!, poly[1]!], [poly[2]!, poly[3]!], [poly[4]!, poly[5]!], [poly[6]!, poly[7]!]], rnd, { color: '#4A5444', alpha: 0.12 + 0.14 * t, w: 0.4 + 0.3 * t, wob: 0.05 });
        if (rnd.chance(0.55)) {
          // a hedge along its foot, broken
          const hx0 = x + rnd.range(0, w * 0.3);
          const hx1 = x + w - rnd.range(0, w * 0.3);
          brush(g, [[hx0, yB(hx0)], [(hx0 + hx1) / 2, yB((hx0 + hx1) / 2) + 0.3], [hx1, yB(hx1)]], 0.5 + 0.7 * t, mix('#4A5444', haze, 0.45 * (1 - t)), wet * (0.25 + 0.3 * t), 0.6);
        }
      }
      x += w;
    }
    off = o1;
    gap *= 1.17;
  }
}

/** woods in the hollows: clusters of soft dark touches */
function woods(g: CanvasRenderingContext2D, f: (x: number) => number, rnd: Rand, col: string, haze: string, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = rnd.range(LAND_X0, LAND_X1);
    const y = f(x) + rnd.range(16, 220);
    const k = clamp((y - f(x)) / 220, 0, 1);
    const c = mix(col, haze, 0.55 * (1 - k));
    const m = rnd.int(4, 12);
    for (let j = 0; j < m; j++) dab(g, x + rnd.gauss() * (6 + 10 * k), y + rnd.gauss() * (1.5 + 2 * k), 2 + 3 * k, 1.2 + 1.6 * k, c, 0.35, rnd, 2);
  }
}

/** paint the ranges into g (its transform world units), yielding between them */
export async function paintBack(g: CanvasRenderingContext2D, tick: () => Promise<void>): Promise<void> {
  const rnd = new Rand(6301);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  // 1. the far moors
  const fp = skyPoly(farY, LAND_X0, LAND_X1, BACK_Y1);
  gradeFill(g, fp, 0, 20, 0, 330, [
    [0, '#97A6B4', 0.95],
    [0.5, '#A6B2BA', 0.95],
    [1, '#BEC6C6', 0.95],
  ]);
  g.save();
  tracePoly(g, fp);
  g.clip();
  slopes(g, farY, rnd, '#D6D6CA', '#6E8094', 30, 1.5);
  relief(g, farY, rnd, { lit: '#E6E2CE', shade: '#5A708A', fold: '#46607A', depth: 100, step: [26, 60], k: 1, litA: 0.2, shadeA: 0.26 });
  patchwork(g, farY, rnd, ['#A9B2A0', '#B4B49C', '#9EA89C', '#B2AA98'], '#B8C0BE', 0.2, 0.35, 230);
  for (let x = LAND_X0; x < LAND_X1; x += rnd.range(260, 640)) backrun(g, x, farY(x) + rnd.range(20, 60), rnd.range(80, 200), rnd.range(10, 24), '#7A8A98', rnd.range(0.1, 0.18), rnd);
  mist(g, 250, 330, 0.75);
  g.restore();
  skyInk(g, farY, rnd, 0.12);
  await tick();
  // 2. the nearer ridges
  const mp = skyPoly(midY, LAND_X0, LAND_X1, BACK_Y1);
  gradeFill(g, mp, 0, 120, 0, 420, [
    [0, '#859488', 0.97],
    [0.45, '#8E9A88', 0.97],
    [1, '#A4AC9E', 0.97],
  ]);
  g.save();
  tracePoly(g, mp);
  g.clip();
  slopes(g, midY, rnd, '#DCD8B8', '#4E6270', 40, 1.6);
  await tick();
  patchwork(g, midY, rnd, ['#9AA27A', '#A8A67A', '#8E9A74', '#B4A27A', '#A08A6A', '#8A9670', '#B0AC84', '#98866A'], '#A8B0A4', 0.46, 0.75, 300);
  relief(g, midY, rnd, { lit: '#E8E0B8', shade: '#34484E', fold: '#2C4048', depth: 120, step: [30, 70], k: 1.2, litA: 0.2, shadeA: 0.27 });
  // the great folds of the range, lower down its face: broad lit swells and cool hollows between the walled slopes
  relief(g, midY, rnd, { lit: '#E2DCB0', shade: '#2E4248', fold: '#26383E', depth: 200, step: [50, 110], k: 1.3, litA: 0.1, shadeA: 0.14, soft: true });
  for (let x = LAND_X0; x < LAND_X1; x += rnd.range(60, 180)) {
    const y = midY(x) + rnd.range(30, 260);
    const lit = rnd.chance(0.5);
    dab(g, x, y, rnd.range(30, 90), rnd.range(6, 20), lit ? '#E6DEB4' : '#2E4248', lit ? rnd.range(0.07, 0.14) : rnd.range(0.09, 0.17), rnd, 4, rnd.range(-0.3, 0.3));
  }
  woods(g, midY, rnd, '#4E5E4A', '#A0AAA0', 170);
  // the lee shore's moor: dark and peaty, heather and wet ground (the whole range darkened and cooled over it)
  {
    const lg = g.createLinearGradient(LAND_X0, 0, LAND_X1, 0);
    for (let x = LAND_X0; x <= LAND_X1; x += 120) lg.addColorStop((x - LAND_X0) / (LAND_X1 - LAND_X0), rgba('#3A4442', 0.28 * lee(x)));
    g.fillStyle = lg;
    g.fillRect(LAND_X0, BACK_Y0, LAND_X1 - LAND_X0, BACK_Y1 - BACK_Y0);
  }
  for (let x = LAND_X0; x < -900; x += rnd.range(6, 16)) {
    const k = lee(x);
    if (k <= 0.05) continue;
    const y = midY(x) + Math.pow(rnd.next(), 0.8) * 150;
    dab(g, x, y, rnd.range(16, 50), rnd.range(1.5, 4), rnd.pick(['#4E3E44', '#6E5038', '#7A7A60', '#46504C', '#8A7A58', '#3A4038']), rnd.range(0.12, 0.26) * k, rnd, 3, rnd.range(-0.08, 0.08));
    if (rnd.chance(0.2)) dab(g, x + rnd.range(-8, 8), y - 1, rnd.range(1, 2.5), rnd.range(0.6, 1.2), '#B8BCB4', 0.5 * k, rnd, 2);
  }
  for (let x = LAND_X0; x < LAND_X1; x += rnd.range(220, 520)) backrun(g, x, midY(x) + rnd.range(30, 90), rnd.range(90, 220), rnd.range(12, 28), '#3E4C56', rnd.range(0.1, 0.17), rnd);
  mist(g, 340, 430, 0.4);
  g.restore();
  skyInk(g, midY, rnd, 0.2);
  skyline(g, midY, rnd);
  await tick();
  // 2b. the foothills in front of the ridges: a lower, nearer swell of country with its own skyline, warmer and darker,
  // so the ridges behind are not one great wall: its walled slopes, woods in its folds, a tor or two
  {
    const nf = makeNoise2D(9761);
    const foot = (x: number): number => {
      const m = midY(x);
      if (m > HORIZON - 8) return m + 8;
      return m + 74 + 42 * (nf(x / 340, 0.3) - 0.5) * 2 + 16 * (nf(x / 90 + 5, 1.7) - 0.5) * 2 + 4 * (nf(x / 28, 2.9) - 0.5) * 2;
    };
    const fp2 = skyPoly(foot, LAND_X0, LAND_X1, BACK_Y1);
    gradeFill(g, fp2, 0, 120, 0, 420, [
      [0, '#7C8A6E', 0.97],
      [0.5, '#7E8A68', 0.97],
      [1, '#8E9878', 0.97],
    ]);
    g.save();
    tracePoly(g, fp2);
    g.clip();
    slopes(g, foot, rnd, '#E0D8B0', '#34483A', 40, 1.6);
    patchwork(g, foot, rnd, ['#98A074', '#A6A472', '#8A9A6A', '#B09E70', '#9C8664', '#86946A', '#B4AE80'], '#A0A89A', 0.62, 0.9, 230);
    relief(g, foot, rnd, { lit: '#E8E0B4', shade: '#2E4238', fold: '#26382E', depth: 150, step: [34, 80], k: 1.2, litA: 0.12, shadeA: 0.17, soft: true });
    woods(g, foot, rnd, '#46583E', '#98A094', 110);
    const lg2 = g.createLinearGradient(LAND_X0, 0, LAND_X1, 0);
    for (let x = LAND_X0; x <= LAND_X1; x += 120) lg2.addColorStop((x - LAND_X0) / (LAND_X1 - LAND_X0), rgba('#34403C', 0.16 * lee(x)));
    g.fillStyle = lg2;
    g.fillRect(LAND_X0, BACK_Y0, LAND_X1 - LAND_X0, BACK_Y1 - BACK_Y0);
    mist(g, 330, 440, 0.3);
    g.restore();
    skyInk(g, foot, rnd, 0.22);
    skyline(g, foot, rnd);
    await tick();
  }
  // 3. past the far headland: a low island far out on the horizon
  const isl: number[] = [];
  for (let x = 3590; x <= 3780; x += 5) {
    const u = (x - 3590) / 190;
    isl.push(x, HORIZON - 7 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.6) - 2 * Math.sin(u * 17));
  }
  isl.push(3780, HORIZON + 0.5, 3590, HORIZON + 0.5);
  g.fillStyle = rgba('#9EAAB0', 0.85);
  tracePoly(g, isl);
  g.fill();
  pen(g, [[3600, HORIZON - 1], [3700, HORIZON - 6], [3770, HORIZON - 1]], rnd, { color: '#5A6670', alpha: 0.12, w: 0.4 });
}
