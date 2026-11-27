/**
 * The course's marks on the water (BUOYS_D, STAKES_D): a buoy at every doubling ahead of home, a perch (a tarred
 * post standing in the water) at every halving behind it, each carrying its amount lettered in ink on a weathered
 * board ("$20,000" … "$5,120,000", "$5,000" … "$78"). The line of each mark reads across both lanes: the buoy or perch
 * stands at the far edge of the market's lane, a float of the same colour lies between the lanes and another at the
 * near edge of yours, a faint line of corks joining them, all at the same x (every place from LANES). Painted once
 * into sprites; the buoys, floats and corks ride the swell (the same swell the boats ride), the perches stand still.
 */
import { Rand } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { dab, pen, quad } from './art';
import { brush, granulate, mix, paintForm, spriteCtx } from './boatInk';
import { swellAt, swellSlope } from './sea';
import type { Env } from './env';
import { BUOYS_D, LANES, STAKES_D, courseX } from './geom';

interface Spr {
  cv: HTMLCanvasElement;
  w: number;
  h: number;
  /** the anchor (its waterline or foot) inside the sprite, world units */
  ox: number;
  oy: number;
}

const FONT = (size: number): string => `600 ${size}px "Libre Caslon Text", Georgia, "Times New Roman", serif`;

/** the money for a doubling: "$20,000", "$1,280,000", "$78" */
export function amount(d: number): string {
  const v = Math.floor(10_000 * Math.pow(2, d) + 1e-6);
  return '$' + v.toLocaleString('en-US');
}

function boardOn(ctx: CanvasRenderingContext2D, cx: number, top: number, text: string, size: number, rnd: Rand): void {
  ctx.font = FONT(size);
  const tw = ctx.measureText(text).width;
  const w = tw + size * 0.8;
  const h = size * 1.3;
  const board = [cx - w / 2, top, cx + w / 2, top + 0.2, cx + w / 2 + 0.2, top + h, cx - w / 2 - 0.2, top + h - 0.1];
  dab(ctx, cx + 1.2, top + h + 0.6, w * 0.45, 0.8, '#20262A', 0.2, rnd, 2);
  paintForm(ctx, board, '#E4D8BC', rnd, { alpha: 0.98, layers: 2, lite: true, speck: 6, ink: '#2F2A22', inkA: 0.72, inkW: 0.35, light: '#FBF6EA', shade: '#8A7E66', lightA: 0.25, shadeA: 0.25 });
  pen(ctx, [[cx - w / 2 + 1, top + h * 0.5], [cx + w / 2 - 1, top + h * 0.52]], rnd, { color: '#8A7656', alpha: 0.18, w: 0.22, dash: [3, 6], gap: [1, 3] });
  ctx.fillStyle = rgba('#2A241C', 0.94);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, top + h * 0.55);
}

/** a can buoy: rust red with a weathered white band, a short spar on it carrying the board */
function paintBuoy(q: number, text: string, seed: number): Spr {
  const size = 9;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = FONT(size);
  const bw = probe.measureText(text).width + size * 0.8;
  const W = Math.max(26, bw + 6);
  const H = 52;
  const ox = W / 2;
  const oy = 44;
  const { cv, ctx } = spriteCtx(W, H, q, ox, oy);
  const rnd = new Rand(seed);
  // its shadow and reflection on the water, a dark band at the waterline
  dab(ctx, 1.5, 1.6, 9, 1.6, '#24343C', 0.35, rnd, 2);
  for (let k = 0; k < 3; k++) brush(ctx, [[-4 + k * 1.5, 2.4 + k * 1.4], [3 + k, 2.6 + k * 1.4]], 0.6, k % 2 ? '#7A3A2C' : '#2A3A42', 0.3, 0.8);
  // the body: a squat can, tapering a little, its top rounded
  const body = [-5.5, 0.6, -5.9, -6, -5.2, -9.6, -3, -11.4, 3, -11.4, 5.2, -9.6, 5.9, -6, 5.5, 0.6];
  paintForm(ctx, body, '#A8452E', rnd, { alpha: 0.97, layers: 3, speck: 10, ink: '#2A1C16', inkA: 0.6, inkW: 0.4, light: '#E89070', shade: '#3A1A14', lightA: 0.3, shadeA: 0.4 });
  paintForm(ctx, quad([-5.8, -7.4], [5.8, -7.4], [5.8, -4.6], [-5.8, -4.6]), '#E6E0CE', rnd, { alpha: 0.95, layers: 2, lite: true, speck: 4, ink: '#2A1C16', inkA: 0.4, inkW: 0.3, light: '#FFFFF4', shade: '#8A8478' });
  // rust streaks, weed at the waterline, a lit edge on its left
  for (let k = 0; k < 4; k++) brush(ctx, [[rnd.range(-4, 4), -9], [rnd.range(-4, 4), -1]], 0.5, '#6A2A1C', 0.25, 0.9);
  dab(ctx, 0, 0, 6, 1, '#3E4A30', 0.55, rnd, 2);
  brush(ctx, [[-4.4, -1], [-4.6, -9]], 0.8, '#F4C0A0', 0.35, 0.9);
  // the spar and the board on it
  brush(ctx, [[0, -11], [0.3, -26]], 1.1, '#3A3028', 0.95, 0.9);
  brush(ctx, [[-0.3, -12], [-0.1, -25]], 0.3, '#A89880', 0.5, 0.9);
  boardOn(ctx, 0.3, -40, text, size, rnd);
  granulate(cv, seed, q, 0.4);
  return { cv, w: W, h: H, ox, oy };
}

/** a perch: a tarred post standing in the water, weathered pale at the top, its board nailed on */
function paintStake(q: number, text: string, seed: number): Spr {
  const size = 9;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = FONT(size);
  const bw = probe.measureText(text).width + size * 0.8;
  const W = Math.max(30, bw + 8);
  const H = 50;
  const ox = W / 2;
  const oy = 44;
  const { cv, ctx } = spriteCtx(W, H, q, ox, oy);
  const rnd = new Rand(seed);
  const lean = rnd.range(-0.6, 0.6);
  // the post, leaning a little, darker and weeded toward its foot, a pale weathered edge to catch the eye against stone
  brush(ctx, [[0, 1], [lean * 0.5, -12], [lean, -26]], 2.4, '#3A3028', 0.95, 0.92);
  brush(ctx, [[-0.8, -2], [lean - 0.8, -25]], 0.8, '#C4B49A', 0.6, 0.9);
  brush(ctx, [[0, 0], [lean * 0.1, -5]], 2.8, '#2E3A2A', 0.6, 0.9);
  // a perch standing in the water: weed and barnacles at the waterline, its reflection, the sea ringing round it
  dab(ctx, 0.4, 0.4, 3, 1.4, '#3E4A30', 0.8, rnd, 2);
  dab(ctx, 0.2, 1.2, 7, 1.5, '#F2F5F0', 0.35, rnd, 2);
  for (let k = 0; k < 4; k++) brush(ctx, [[-1 + k * 0.5, 1.6 + k * 1.3], [1.4 + k * 0.4, 1.8 + k * 1.3]], 0.7, '#2A3A42', 0.4 - k * 0.05, 0.8);
  brush(ctx, [[-6, 0.9], [-1.4, 0.5]], 0.8, '#F2F5F0', 0.7, 0.7);
  brush(ctx, [[1.6, 0.6], [6.5, 1.1]], 0.8, '#F2F5F0', 0.65, 0.7);
  boardOn(ctx, lean * 0.9, -34, text, size, rnd);
  // its nails
  ctx.fillStyle = rgba('#2A2420', 0.8);
  ctx.fillRect(lean * 0.9 - 0.4, -32.4, 0.8, 0.8);
  granulate(cv, seed, q, 0.4);
  return { cv, w: W, h: H, ox, oy };
}

/** a small float between the lanes: a painted cork float with a thin pole and a scrap of flag (its colour the mark's) */
function paintFloat(q: number, col: string, seed: number): Spr {
  // (a little larger than a buoy's own float would be, so the mark's line across the lanes reads at a glance)
  const S = 1.4;
  const W = 12 * S;
  const H = 18 * S;
  const ox = 5 * S;
  const oy = 14 * S;
  const { cv, ctx } = spriteCtx(W, H, q, ox, oy);
  ctx.scale(S, S);
  const rnd = new Rand(seed);
  dab(ctx, 1, 1.2, 4.6, 1, '#24343C', 0.32, rnd, 2);
  paintForm(ctx, [-3, 0.4, -3.2, -2.2, -1.6, -3.4, 1.6, -3.4, 3.2, -2.2, 3, 0.4], col, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 3, ink: '#2A1C16', inkA: 0.55, inkW: 0.3, light: mix(col, '#FFF4E0', 0.5), shade: '#2A1C16' });
  brush(ctx, [[0, -3.2], [0.2, -11]], 0.5, '#3A3028', 0.9, 0.9);
  brush(ctx, [[0.2, -10.8], [3.6, -9.8], [0.2, -8.6]], 1.1, mix(col, '#2A1C16', 0.15), 0.85, 0.5);
  granulate(cv, seed, q, 0.4);
  return { cv, w: W, h: H, ox, oy };
}

/** a cork on the line between a mark's floats: a small tan float, lit on its left */
function paintCork(q: number, seed: number): Spr {
  const { cv, ctx } = spriteCtx(6, 4, q, 3, 2.6);
  const rnd = new Rand(seed);
  dab(ctx, 0.4, 0.5, 2.4, 0.5, '#24343C', 0.3, rnd, 2);
  paintForm(ctx, [-2, 0.3, -1.8, -1, -0.6, -1.5, 0.8, -1.5, 2, -0.9, 2, 0.3], '#B89668', rnd, { alpha: 0.92, layers: 1, lite: true, speck: 1, ink: '#3A2A1C', inkA: 0.45, inkW: 0.22, light: '#F0DEB4', shade: '#5A4630' });
  return { cv, w: 6, h: 4, ox: 3, oy: 2.6 };
}

interface Placed {
  x: number;
  y: number;
  spr: Spr;
  bob: boolean;
}

export class CourseMarks {
  private items: Placed[] = [];
  /** the corks on each mark's line across both lanes: x, and the y of each cork */
  private lines: { x: number; ys: number[]; dx: number[] }[] = [];
  private corks: Spr[] = [];
  private q = 0;

  /** paint the marks' sprites at q (device px per world unit at the closest framing) */
  prepare(q: number): void {
    if (Math.abs(q - this.q) < 1e-3 && this.items.length) return;
    this.q = q;
    this.items = [];
    const far = LANES.market.y0;
    const mid = (LANES.market.y1 + LANES.yours.y0) / 2 + 1;
    const near = LANES.yours.y1 + 6;
    BUOYS_D.forEach((d, i) => {
      const x = courseX(d);
      this.items.push({ x, y: far, spr: paintBuoy(q, amount(d), 8100 + i * 17), bob: true });
      const f = paintFloat(q, '#A8452E', 8200 + i * 13);
      this.items.push({ x, y: mid, spr: f, bob: true }, { x: x - 1, y: near, spr: paintFloat(q, '#A8452E', 8300 + i * 11), bob: true });
    });
    STAKES_D.forEach((d, i) => {
      const x = courseX(d);
      // a perch in the water at the market lane's far edge, in the same row as the buoys ahead
      this.items.push({ x, y: far, spr: paintStake(q, amount(d), 8400 + i * 19), bob: false });
      this.items.push({ x, y: mid, spr: paintFloat(q, '#4A5A52', 8500 + i * 7), bob: true }, { x: x - 1, y: near, spr: paintFloat(q, '#4A5A52', 8600 + i * 5), bob: true });
    });
    this.items.sort((a, b) => a.y - b.y);
    // the line of corks from each buoy (or stake) across both lanes to its near float, sagging a little with the tide
    this.corks = [0, 1, 2].map((k) => paintCork(q, 8700 + k));
    this.lines = [...BUOYS_D, ...STAKES_D].map((d, i) => {
      const r = new Rand(8800 + i * 3);
      const ys: number[] = [];
      const dx: number[] = [];
      for (let y = far + 6; y < near - 3; y += r.range(7, 10)) {
        if (Math.abs(y - mid) < 5) continue;
        ys.push(y);
        dx.push(1.6 * Math.sin(((y - far) / (near - far)) * Math.PI) + r.range(-0.5, 0.5));
      }
      return { x: courseX(d), ys, dx };
    });
  }

  /** the corks across both lanes (drawn under every boat: they lie on the water), riding the swell */
  drawCorks(ctx: CanvasRenderingContext2D, env: Env, t: number, view: { x0: number; x1: number }): void {
    for (const l of this.lines) {
      if (l.x < view.x0 - 10 || l.x > view.x1 + 10) continue;
      const pts: [number, number][] = l.ys.map((y, i) => [l.x + l.dx[i]!, y + swellAt(l.x, y, t, env) * 0.9]);
      // the line itself, faint, then its corks
      ctx.strokeStyle = 'rgba(58,48,40,0.22)';
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      pts.forEach(([x, y], i) => {
        const c = this.corks[i % 3]!;
        ctx.drawImage(c.cv, x - c.ox, y - c.oy, c.w, c.h);
      });
    }
  }

  /** the marks in view between y0 and y1 (world transform set), riding the swell */
  draw(ctx: CanvasRenderingContext2D, env: Env, t: number, view: { x0: number; x1: number }, y0: number, y1: number): void {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const m of this.items) {
      if (m.y < y0 || m.y >= y1) continue;
      const s = m.spr;
      if (m.x + s.w < view.x0 || m.x - s.w > view.x1) continue;
      if (!m.bob) {
        ctx.drawImage(s.cv, m.x - s.ox, m.y - s.oy, s.w, s.h);
        continue;
      }
      const lift = swellAt(m.x, m.y, t, env) * 0.9;
      const tilt = swellSlope(m.x, m.y, t, env) * 0.7 + Math.sin(t * 1.3 + m.x * 0.01) * 0.02 * env.swell;
      ctx.save();
      ctx.translate(m.x, m.y + lift);
      ctx.rotate(tilt);
      ctx.drawImage(s.cv, -s.ox, -s.oy, s.w, s.h);
      ctx.restore();
    }
  }
}
