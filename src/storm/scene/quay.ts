/**
 * The quay (harbor frame): a working granite quay along the harbor front, inside its sea wall (mole.ts), painted once.
 *  - the harbor front along the back: a footway of pale flags at the house fronts, then the road of granite setts in
 *    rows (seen from a little above: far wider than deep), puddles lying in it, a wet gutter, flush kerbstones;
 *  - the quay floor: big worn flags in courses that grow toward the viewer, each its own wash, wet and darker toward
 *    the edge, joints and moss, puddles holding the pale sky;
 *  - the edge: a coping of dressed blocks (each its own, chipped, lit on top), the wall's face in courses, wet and
 *    weeded at the foot, a flight of steps cut down into the water and an iron ladder, rings and bollards;
 *  - the things of a working quay: lobster pots stacked and single, fish boxes and crates, coiled rope, barrels, a
 *    net spread out to dry with its corks along the head rope, a lamp post, an upturned punt.
 * The places in FIGURE_SPOTS are left bare for the fishermen a later builder adds.
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { BASIN, FIGURE_SPOTS, HARBOR_FRONT_Y, QUAY, QUAY_FRONT, quayEdgeX } from './geom';
import { backrun, dab, pen, quad, wash, type Pt } from './art';
import { brush, mix, paintForm, speckle } from './boatInk';
import { brushBand } from './paintkit';
import type { ViewRect } from './terrain';
import type { FrontFacade } from './buildings';
import { pavement } from './trades';

/** the lamp post's lantern glass on the quay (world), lit with the town's first windows */
export const QUAY_LANTERN = { x: 1114.2, y: HARBOR_FRONT_Y + 30 - 63, w: 7.6, h: 10.5, thr: 0 };

const GRANITE = ['#A9A598', '#9E9C94', '#B3AC9C', '#94928C', '#A8A090', '#8F9196', '#B9B3A4', '#A2A49E'];

/** the quay floor's perspective: world px per "foot" of paving at y (rows and stones grow toward the viewer) */
const k = (y: number): number => 0.85 + (y - HARBOR_FRONT_Y) * 0.0062;
/** the quay's perspective, for what stands on it (the fishermen) */
export const quayK = (y: number): number => k(Math.min(y, QUAY_FRONT.topY - 3));
/** where the handcart stands (its axle, harbor frame), on the road by the kerb: it is wheeled east along the road,
 *  behind the east shoulder, to the market; the cart itself is the fishermen's
 *  (fishermen.ts moves it, so it is not painted into the quay) */
export const CART_HOME = { x: 1170, y: 634 } as const;

/** is a point clear of every figure spot (with a margin)? */
const clear = (x: number, y: number, m = 0): boolean => Object.values(FIGURE_SPOTS).every((s) => Math.hypot(x - s.x, (y - s.y) * 1.6) > s.r + m);

export async function paintQuay(ctx: CanvasRenderingContext2D, seed: number, tick: () => Promise<void>, view: ViewRect, front: readonly FrontFacade[] = []): Promise<void> {
  // each part has its own generator, so a taller or wider screen (more rows, more stones) never moves the others
  let pos = new Rand(seed);
  const section = (n: number): Rand => (pos = new Rand(seed + 101 * n));
  const rnd = new Rand(seed + 1);
  const yb = HARBOR_FRONT_Y;
  // the floor runs out to the sea wall's coping; the road runs on along the back of the basin
  const y1 = QUAY_FRONT.topY + 1;
  const x1 = Math.min(QUAY_FRONT.headX + 4, view.x1 + 40);
  const xRoad = Math.min(BASIN.x1 - 90, view.x1 + 40);
  // the plan runs to a fixed x whatever the screen (so it never reshuffles); only the painting stops at the view
  const XG = Math.max(2000, x1);
  const xEdge = (y: number): number => (y < QUAY.backY ? quayEdgeX(QUAY.backY) : quayEdgeX(y));
  ctx.save();
  // 1. one wash under the whole floor, so no paper shows between the stones
  const surface: number[] = [];
  for (let y = yb; y <= y1; y += 20) surface.push(xEdge(y), y);
  surface.push(xEdge(y1), y1, x1, y1, x1, yb + 38, xRoad, yb + 38, xRoad, yb);
  const g = ctx.createLinearGradient(0, yb, 0, y1);
  g.addColorStop(0, rgba('#9C9A90', 1));
  g.addColorStop(0.4, rgba('#8E8E88', 1));
  g.addColorStop(1, rgba('#7C8084', 1));
  ctx.fillStyle = g;
  tracePoly(ctx, surface);
  ctx.fill();
  ctx.save();
  tracePoly(ctx, surface);
  ctx.clip();
  // 2. the road: granite setts laid in rows across it, seen from a little above, so each looks far wider than it is
  // deep (a road, not a wall). The rows grow toward the viewer, and the far ones, by the houses, lose a little
  // contrast into the air. Under them, the dark of the joints.
  const kerbY = yb + 30;
  /** the footway's edge: pale flags along the house fronts, a kerb, then the road */
  const footY = yb + 7.5;
  /** across the road: 0 at the footway's kerb, 1 at the gutter */
  const across = (yy: number): number => clamp((yy - footY) / (kerbY - footY), 0, 1);
  ctx.fillStyle = rgba('#6C6E6C', 0.9);
  ctx.fillRect(xEdge(yb) - 10, yb, xRoad - xEdge(yb) + 10, kerbY - yb);
  {
    // the footway: one course of big pale flags, each its own wash, lit along the far edge
    const fr = new Rand(seed + 4401);
    for (let x = xEdge(yb) - fr.range(0, 8); x < xRoad; ) {
      const w = fr.range(7, 15) * k(yb);
      const c = mix(fr.pick(GRANITE), '#D2CCBA', 0.32);
      ctx.fillStyle = rgba(c, 0.94);
      tracePoly(ctx, [x + 0.4, yb + 0.3, x + w - 0.4, yb + 0.3, x + w - 0.4, footY - 0.6, x + 0.4, footY - 0.6]);
      ctx.fill();
      ctx.fillStyle = rgba('#F4EEDC', 0.18);
      ctx.fillRect(x + 0.8, yb + 0.6, w * fr.range(0.3, 0.7), 0.6);
      x += w;
    }
    // its kerb: a lit top, then the kerb's face, in shadow, down to the road
    const kl: Pt[] = [];
    for (let x = xEdge(footY) - 4; x <= xRoad; x += 14) kl.push([x, footY - 0.5]);
    brushBand(ctx, kl, () => 0.9, '#E6E0CE', 0.7, fr, { layers: 1, amp: 0.01 });
    brushBand(ctx, kl.map(([x, yy]) => [x, yy + 1.1] as Pt), () => 1.1, '#2A3036', 0.45, fr, { layers: 1, amp: 0.01 });
  }
  let y = footY + 0.9;
  let row = 0;
  while (y < kerbY - 1.2) {
    const t = across(y);
    const rh = (0.95 + 0.85 * t) * k(y);
    let x = xEdge(y) - pos.range(0, 6);
    while (x < XG) {
      const w = pos.range(3.4, 5.2) * (1 + 0.45 * t) * k(y);
      const c = pos.pick(GRANITE);
      const dk = pos.range(0, 0.25);
      if (x > xRoad) {
        x += w;
        continue;
      }
      ctx.fillStyle = rgba(mix(mix(c, '#4A5058', dk), '#B6B6AE', 0.32 * (1 - t)), 0.96);
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + rh / 2, w * 0.47, rh * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // the lit far edge of the sett's top (the light is up and to the left, beyond the houses)
      ctx.fillStyle = rgba('#F2ECDC', 0.14 + 0.1 * t);
      ctx.beginPath();
      ctx.ellipse(x + w * 0.42, y + rh * 0.3, w * 0.3, rh * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      x += w;
    }
    y += rh;
    if (++row % 6 === 0) await tick();
  }
  // the street's light: the houses' feet in shadow on the footway, the footway's kerb throwing a little shade on the
  // road, the camber's crown catching the sky, the gutter side wet and dark
  {
    const rx0 = xEdge(yb) - 10;
    const rw = xRoad - rx0;
    const fg = ctx.createLinearGradient(0, yb, 0, footY);
    fg.addColorStop(0, 'rgba(26,30,36,0.4)');
    fg.addColorStop(0.45, 'rgba(26,30,36,0.08)');
    fg.addColorStop(1, 'rgba(26,30,36,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(rx0, yb, rw, footY - yb);
    const lg = ctx.createLinearGradient(0, footY, 0, kerbY);
    lg.addColorStop(0, 'rgba(26,30,36,0.26)');
    lg.addColorStop(0.14, 'rgba(26,30,36,0)');
    lg.addColorStop(0.42, 'rgba(244,238,220,0.12)');
    lg.addColorStop(0.66, 'rgba(244,238,220,0)');
    lg.addColorStop(0.86, 'rgba(36,48,58,0.16)');
    lg.addColorStop(1, 'rgba(36,48,58,0.34)');
    ctx.fillStyle = lg;
    ctx.fillRect(rx0, footY, rw, kerbY - footY);
    // puddles lying in the road's hollows: wide and shallow (seen from above), holding the pale sky, a dark lip on
    // their far side where the setts stand proud
    const pr = new Rand(seed + 4402);
    for (let i = 0; i < 9; i++) {
      const px = pr.range(xEdge(kerbY) + 30, Math.max(xEdge(kerbY) + 40, x1 - 20));
      const py = footY + 4 + pr.next() * (kerbY - footY - 8);
      const sc = k(py);
      const rx = pr.range(6, 15) * sc;
      const ry = rx * pr.range(0.12, 0.17);
      dab(ctx, px, py + ry * 0.2, rx * 1.3, ry * 1.6, '#3A4652', 0.2, pr, 3);
      const pg = ctx.createLinearGradient(0, py - ry, 0, py + ry);
      pg.addColorStop(0, '#C9D0CE');
      pg.addColorStop(1, '#8C989E');
      ctx.fillStyle = pg;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      brush(ctx, [[px - rx * 0.8, py - ry * 0.45], [px, py - ry * 0.95], [px + rx * 0.8, py - ry * 0.45]], Math.max(0.35, ry * 0.3), '#2A323A', 0.42, 0.8);
      brush(ctx, [[px - rx * 0.4, py], [px - rx * 0.05, py - ry * 0.08]], Math.max(0.3, ry * 0.12), '#F4F6F0', 0.32, 0.9);
    }
  }
  section(2);
  // the gutter: a wet channel along the road's edge, then a run of long kerbstones lying flush with the quay's flags
  // (seen from above: only their tops, a thin band; no face, so no step)
  {
    const gl: Pt[] = [];
    for (let x = xEdge(kerbY - 1); x <= xRoad; x += 12) gl.push([x, kerbY - 0.9]);
    brushBand(ctx, gl, () => 1.5, '#2A3036', 0.42, rnd, { layers: 1, amp: 0.01 });
  }
  for (let x = xEdge(kerbY) - 6; x < XG; ) {
    const w = pos.range(14, 26) * k(kerbY);
    const kc = pos.pick(GRANITE);
    if (x > x1) {
      x += w;
      continue;
    }
    paintForm(ctx, quad([x + 0.3, kerbY], [x + w - 0.3, kerbY], [x + w - 0.3, kerbY + 2.4], [x + 0.3, kerbY + 2.4]), mix(kc, '#C8C2B0', 0.3), rnd, { alpha: 0.95, layers: 1, lite: true, speck: 4, ink: '#2F2A22', inkA: 0.28, inkW: 0.25 });
    x += w;
  }
  // the harbor front mirrored faintly in the wet road: short, soft streaks of each building's colour just under it,
  // fading out across the setts (faint enough that the road still reads as ground)
  for (const f of front) {
    if (f.x + f.w < view.x0 || f.x - f.w > view.x1) continue;
    const n = Math.max(3, Math.round(f.w / 7));
    for (let i = 0; i < n; i++) {
      const x = f.x - f.w * 0.45 + (f.w * 0.9 * (i + rnd.range(0.2, 0.8))) / n;
      const L = rnd.range(14, 34) * 0.55;
      brush(ctx, [[x, yb + 1.5], [x + rnd.range(-0.6, 0.6), yb + L]], rnd.range(2, 4.5), mix(f.wall, '#B8B4A8', 0.15), rnd.range(0.28, 0.42) * 0.45, 0.7);
    }
    brush(ctx, [[f.x + rnd.range(-f.w * 0.2, f.w * 0.2), yb + 2], [f.x, yb + rnd.range(10, 20) * 0.6]], 2.2, f.door, 0.14, 0.7);
  }
  section(3);
  // 3. the flags: courses of big worn slabs, each its own wash, darker and wetter toward the edge
  y = kerbY + 4;
  row = 0;
  while (y < y1) {
    const rh = (2.1 + (y - kerbY) * 0.045) * pos.range(0.85, 1.25);
    let x = xEdge(y) - pos.range(0, 30);
    while (x < XG + 10) {
      const w = rh * (pos.chance(0.15) ? pos.range(7, 11) : pos.range(3.4, 6.5));
      const edge = clamp((y - kerbY) / (y1 - kerbY), 0, 1);
      const wet = clamp(pos.next() * 0.5 + edge * 0.5, 0, 1);
      const c = mix(pos.pick(GRANITE), '#3E4C58', wet * 0.3);
      const j = () => pos.range(-0.5, 0.5) * k(y);
      const p = [x + 0.5 + j(), y + 0.4 + j(), x + w - 0.5 + j(), y + 0.4 + j(), x + w - 0.5 + j(), y + rh - 0.4 + j(), x + 0.5 + j(), y + rh - 0.4 + j()];
      const litW = pos.range(0.3, 0.7);
      if (x > x1 + 10) {
        x += w;
        continue;
      }
      ctx.fillStyle = rgba(c, 0.55);
      tracePoly(ctx, p);
      ctx.fill();
      // the lit upper-left of the slab, a darker drift to its lower right, a worn hollow
      ctx.fillStyle = rgba('#F4EEDC', 0.08 + 0.06 * (1 - wet));
      ctx.fillRect(x + 0.8, y + 0.8, w * litW, Math.max(0.5, rh * 0.12));
      // the worn, darker lower edge of the slab where water lies against the next joint
      ctx.fillStyle = rgba('#2E3A44', 0.06 + 0.08 * wet);
      ctx.fillRect(x + 0.6, y + rh * 0.7, w - 1.2, rh * 0.25);
      x += w;
    }
    // the joints between the courses: broken dark lines (hand-drawn, not ruled)
    pen(ctx, [[xEdge(y) - 10, y], [x1, y + pos.range(-0.5, 0.5)]], rnd, { color: '#22262A', alpha: 0.32, w: 0.3 + (y - yb) * 0.0014, dash: [8, 22], gap: [0.6, 4], wob: 0.35 });
    y += rh;
    if (++row % 8 === 0) await tick();
  }
  // vertical joints between the slabs (only where the eye goes: nearer, and darker toward the edge)
  speckle(ctx, rnd, xEdge(yb), kerbY, x1 - xEdge(yb), y1 - kerbY, 900, '#2A2E30', 0.25, '#F4EEDC', 0.2, 0.5);
  // moss in the seams, damp drifts, the wet sheen near the edge
  section(4);
  // moss and grit in the joints: short streaks lying along them, not spots
  for (let i = 0; i < 220; i++) {
    const py = kerbY + Math.pow(pos.next(), 1.1) * (y1 - kerbY);
    const px = pos.range(xEdge(py), XG);
    if (px > Math.min(x1, view.x1 + 40) || py > y1 - 2) continue;
    const sc = k(py);
    const L = rnd.range(4, 12) * sc;
    brush(ctx, [[px, py], [px + L, py + rnd.range(-0.3, 0.3)]], rnd.range(0.4, 0.9) * sc, rnd.pick(['#5E6A4A', '#6D7A52', '#4A5A44', '#3E4A52']), 0.3, 0.8);
  }
  section(5);
  // broad drifts of wet and dry across the courses, so the floor reads as one worn surface, not a grid
  for (let i = 0; i < 12; i++) {
    const py = kerbY + pos.next() * (y1 - kerbY);
    const px = pos.range(xEdge(py) + 10, XG);
    const bc = pos.pick(['#4C5E6A', '#6C6A60', '#56626A', '#B8B2A0']);
    if (px > view.x1 + 200 || py > y1 + 20) continue;
    backrun(ctx, px, py, rnd.range(50, 150) * k(py) * 0.5, rnd.range(2.5, 6) * k(py) * 0.5, bc, 0.32, rnd);
  }
  // the strip is lit at its back, in the wall's shade toward its front edge, and wet where it meets the coping
  const sheen = ctx.createLinearGradient(0, kerbY, 0, y1);
  sheen.addColorStop(0, 'rgba(46,62,74,0)');
  sheen.addColorStop(0.7, 'rgba(46,62,74,0.1)');
  sheen.addColorStop(1, 'rgba(36,52,64,0.3)');
  ctx.fillStyle = sheen;
  ctx.fillRect(xEdge(700) - 40, kerbY, x1 - xEdge(700) + 60, y1 - kerbY);
  section(6);
  // 4. puddles holding the sky: lying in the hollows of the flags, ragged, the sky's pale grey in them, a dark lip on
  // their far edge where the stone stands proud, a glint, and sometimes a post's reflection broken by the wind
  for (let i = 0; i < 14; i++) {
    const py = kerbY + 8 + Math.pow(pos.next(), 0.9) * (y1 - kerbY - 14);
    const px = pos.range(xEdge(py) + 24, 1900);
    const sc = k(py);
    const rx = pos.range(7, 20) * sc;
    const ry = rx * pos.range(0.05, 0.08);
    if (!clear(px, py, rx * 0.6) || px > Math.min(x1, view.x1 + 60) - rx || py > y1 - ry * 2 - 3) continue;
    const pts: number[] = [];
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      const r = 1 + 0.14 * Math.sin(t * 2 + i) + 0.16 * Math.sin(t * 5 + i * 2) + 0.1 * Math.sin(t * 7 + i) + rnd.range(-0.06, 0.06);
      // flat-ended, ragged: water lying in the hollow of a slab, stopped by its joints
      const c = Math.cos(t);
      pts.push(px + Math.sign(c) * Math.pow(Math.abs(c), 0.6) * rx * r, py + Math.sin(t) * ry * r);
    }
    // the wet halo of darker stone round it
    dab(ctx, px, py + ry * 0.2, rx * 1.35, ry * 1.6, '#3A4652', 0.22, rnd, 3);
    const pg = ctx.createLinearGradient(0, py - ry, 0, py + ry);
    pg.addColorStop(0, '#C9D0CE');
    pg.addColorStop(0.5, '#AEB9BC');
    pg.addColorStop(1, '#8C989E');
    ctx.fillStyle = pg;
    ctx.globalAlpha = 0.82;
    tracePoly(ctx, pts);
    ctx.fill();
    ctx.globalAlpha = 1;
    brush(ctx, [[px - rx * 0.85, py - ry * 0.5], [px, py - ry * 0.95], [px + rx * 0.85, py - ry * 0.5]], Math.max(0.4, ry * 0.32), '#2A323A', 0.45, 0.8);
    brush(ctx, [[px - rx * 0.45, py + ry * 0.05], [px - rx * 0.05, py - ry * 0.05]], Math.max(0.3, ry * 0.12), '#F4F6F0', 0.35, 0.9);
    if (rnd.chance(0.35)) brush(ctx, [[px + rx * 0.25, py - ry * 0.5], [px + rx * 0.27, py + ry * 0.5]], Math.max(0.5, rx * 0.05), '#3A4048', 0.3, 0.5);
  }
  ctx.restore();
  await tick();
  section(7);
  // 5. the edge: the quay's wall, its coping, steps, ladders and rings are painted with the sea wall (mole.ts)
  await tick();
  basinWall(ctx, kerbY, section(11), rnd);
  // 6. the working quay
  props(ctx, section(10), rnd, view);
  // what the harbor front's shops set out on the pavement
  pavement(ctx, front, HARBOR_FRONT_Y, 1.25, view, new Rand(seed + 9917));
  ctx.restore();
}

/* ------------------------------------------------------------------ the props */

/** a lobster pot: a domed withy-and-net creel on a flat base (or a square wire one), with a dark mouth */
function pot(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand, square = false): void {
  const w = 11 * s;
  const h = 8 * s;
  dab(ctx, x + 2 * s, y + 0.8 * s, w * 0.6, 1.6 * s, '#20262A', 0.4, rnd, 2);
  if (square) {
    paintForm(ctx, quad([x - w / 2, y], [x + w / 2, y], [x + w / 2, y - h], [x - w / 2, y - h]), '#5C6458', rnd, { alpha: 0.7, layers: 2, lite: true, speck: 0, ink: '#20262A', inkA: 0.6, inkW: 0.35 * s });
  } else {
    const body = [x - w / 2, y, x + w / 2, y, x + w * 0.48, y - h * 0.55, x + w * 0.3, y - h * 0.92, x, y - h, x - w * 0.3, y - h * 0.92, x - w * 0.48, y - h * 0.55];
    paintForm(ctx, body, rnd.pick(['#8A6A44', '#7A6448', '#9A7A50']), rnd, { alpha: 0.62, layers: 2, lite: true, speck: 0, ink: '#2A2018', inkA: 0.6, inkW: 0.35 * s, light: '#D8C49A' });
  }
  // the mesh, and the bows
  ctx.strokeStyle = rgba('#2A2018', 0.4);
  ctx.lineWidth = 0.22 * s;
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + (w * i) / 5, y);
    ctx.quadraticCurveTo(x - w / 2 + (w * i) / 5, y - h * 1.05, x + (i - 2.5) * w * 0.08, y - h * (square ? 1 : 0.98));
    ctx.stroke();
  }
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y - (h * i) / 3);
    ctx.lineTo(x + w / 2, y - (h * i) / 3);
    ctx.stroke();
  }
  ctx.fillStyle = rgba('#1E1A16', 0.75);
  ctx.beginPath();
  ctx.ellipse(x - w * 0.12, y - h * 0.5, 1.6 * s, 1.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  brush(ctx, [[x - w / 2, y], [x + w / 2, y]], 1.2 * s, '#5A4632', 0.85, 0.3);
}

/** a fish box: slatted wood, a stencilled mark, sometimes silver fish in it */
function fishBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: Rand, fish: boolean): void {
  const wood = rnd.pick(['#C9A877', '#BE9A68', '#D2B686', '#B8956A', '#A9885E']);
  paintForm(ctx, quad([x, y], [x + w, y], [x + w, y - h], [x, y - h]), wood, rnd, { alpha: 0.96, layers: 2, lite: true, grain: 3, ink: '#2F2A22', inkA: 0.6, inkW: 0.36, speck: 6 });
  // the top's depth, lit
  paintForm(ctx, quad([x, y - h], [x + w, y - h], [x + w - w * 0.05, y - h - h * 0.14], [x - w * 0.05, y - h - h * 0.14]), mix(wood, '#FFF4DC', 0.3), rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: '#2F2A22', inkA: 0.5, inkW: 0.3 });
  ctx.strokeStyle = rgba('#3A2A1C', 0.45);
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(x + 0.3, y - h * 0.5);
  ctx.lineTo(x + w - 0.3, y - h * 0.5 + rnd.range(-0.2, 0.2));
  ctx.stroke();
  if (rnd.chance(0.5)) {
    ctx.fillStyle = rgba(rnd.pick(['#B4583F', '#2F5A6E', '#2F3236']), 0.7);
    ctx.fillRect(x + w * 0.3, y - h * 0.82, w * 0.3, h * 0.22);
  }
  if (fish) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - w * 0.05, y - h - h * 0.14, w * 1.05, h * 0.14);
    ctx.clip();
    for (let i = 0; i < 6; i++) dab(ctx, x + w * (0.05 + i * 0.15), y - h - h * 0.07, w * 0.1, h * 0.05, rnd.pick(['#C8D2D4', '#9FB0B6', '#E0E4DC', '#7E9298']), 0.95, rnd, 1, rnd.range(-0.4, 0.4));
    ctx.restore();
  }
}

/** a coil of rope seen from the side: flaked turns piled on one another, each lit on its upper edge, a loose tail */
function coil(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, x + 2 * s, y + 0.6 * s, 11 * s, 1.5 * s, '#20262A', 0.38, rnd, 2);
  for (let i = 0; i < 4; i++) {
    const rx = (7.2 - i * 0.55) * s;
    const yy = y - (i + 0.5) * 2.1 * s;
    paintForm(ctx, [x - rx, yy + 1 * s, x - rx * 0.94, yy - 1.1 * s, x + rx * 0.94, yy - 1.1 * s, x + rx, yy + 1 * s], i % 2 ? '#7A6E58' : '#8A7C62', rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: '#2E2418', inkA: 0.5, inkW: 0.3 * s, light: '#E2D2A8' });
    ctx.strokeStyle = rgba('#2E2418', 0.4);
    ctx.lineWidth = 0.3 * s;
    for (let t = -rx + 1.6 * s; t < rx; t += 1.9 * s) {
      ctx.beginPath();
      ctx.moveTo(x + t, yy + 0.9 * s);
      ctx.lineTo(x + t + 0.9 * s, yy - 1 * s);
      ctx.stroke();
    }
  }
  brush(ctx, [[x + 6 * s, y - 0.8 * s], [x + 11 * s, y + 0.2 * s], [x + 17 * s, y - 0.2 * s]], 1.1 * s, '#7A6E58', 0.95, 0.5);
}

function bollard(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, x + 4 * s, y + 0.8 * s, 9 * s, 1.8 * s, '#20262A', 0.45, rnd, 2);
  paintForm(ctx, [x - 4.4 * s, y, x + 4.4 * s, y, x + 3.2 * s, y - 6 * s, x + 4.6 * s, y - 10 * s, x - 4.6 * s, y - 10 * s, x - 3.2 * s, y - 6 * s], '#2E3236', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 0, ink: '#141414', inkA: 0.6, inkW: 0.4, light: '#7A8086' });
  dab(ctx, x, y - 10 * s, 4.8 * s, 1.6 * s, '#4A5054', 0.95, rnd, 1);
  dab(ctx, x - 1.6 * s, y - 10.3 * s, 2 * s, 0.6 * s, '#C9CDCC', 0.6, rnd, 1);
  dab(ctx, x + 1.5 * s, y - 4 * s, 1.4 * s, 2.4 * s, '#8A4A2A', 0.35, rnd, 1);
}

function barrel(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  const w = 12 * s;
  const h = 15 * s;
  dab(ctx, x + 3 * s, y + 0.8 * s, w * 0.6, 1.8 * s, '#20262A', 0.4, rnd, 2);
  const body = [x - w * 0.42, y, x + w * 0.42, y, x + w * 0.52, y - h * 0.5, x + w * 0.42, y - h, x - w * 0.42, y - h, x - w * 0.52, y - h * 0.5];
  paintForm(ctx, body, rnd.pick(['#8D6A44', '#7A5A3C', '#9A7A50']), rnd, { alpha: 0.96, layers: 2, lite: true, grain: 5, ink: '#2F2A22', inkA: 0.6, inkW: 0.45, speck: 8 });
  ctx.strokeStyle = rgba('#26262A', 0.8);
  ctx.lineWidth = 0.9 * s;
  for (const f of [0.2, 0.78]) {
    ctx.beginPath();
    ctx.ellipse(x, y - h * f, w * 0.48, 1.4 * s, 0, 0, Math.PI);
    ctx.stroke();
  }
  dab(ctx, x, y - h, w * 0.4, 1.8 * s, '#D8C9A4', 0.8, rnd, 2);
}

/**
 * a net hung to dry over a rail between two posts, seen from the side: the head rope along the rail with its cork
 * floats, the mesh falling in loose folds that sag between the posts and trail ragged at the foot, the leads along it
 */
function hungNet(ctx: CanvasRenderingContext2D, x0: number, x1: number, base: number, rnd: Rand): void {
  const railY = base - 27;
  dab(ctx, (x0 + x1) / 2 + 6, base + 0.6, (x1 - x0) * 0.52, 1.8, '#20262A', 0.3, rnd, 2);
  // the net first, so the rail and posts stand in front of its ends
  const n = 28;
  const hem: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    hem.push([x0 + (x1 - x0) * t, railY + 12 + 4 * Math.sin(t * 7 + 1) + 2.4 * Math.sin(t * 19) + 6 * Math.exp(-(((t - 0.4) / 0.12) ** 2)) - 3 * Math.exp(-(((t - 0.8) / 0.08) ** 2))]);
  }
  const pts: number[] = [x0, railY + 0.5, x1, railY + 0.5];
  for (let i = n; i >= 0; i--) pts.push(hem[i]![0], hem[i]![1]);
  wash(ctx, pts, '#8A6A44', 0.34, rnd, 3, 0.03);
  ctx.save();
  tracePoly(ctx, pts);
  ctx.clip();
  // folds: darker where the mesh hangs doubled, a lit crest on the left of each
  for (let f = 0; f < 7; f++) {
    const fx = x0 + (x1 - x0) * ((f + 0.5 + rnd.range(-0.2, 0.2)) / 7);
    brush(ctx, [[fx, railY + 1], [fx + rnd.range(-2, 2), railY + 12], [fx + rnd.range(-2, 2), railY + 20]], 3.2, '#4A301C', 0.2, 0.6);
    brush(ctx, [[fx - 1.6, railY + 1], [fx - 1.4, railY + 14]], 1, '#D4AE7E', 0.28, 0.8);
  }
  ctx.strokeStyle = rgba('#3A2414', 0.5);
  ctx.lineWidth = 0.26;
  for (let x = x0 - 12; x < x1 + 12; x += 2.2) {
    ctx.beginPath();
    ctx.moveTo(x, railY);
    ctx.lineTo(x + 6, railY + 24);
    ctx.moveTo(x + 6, railY);
    ctx.lineTo(x, railY + 24);
    ctx.stroke();
  }
  ctx.restore();
  // a few lengths of loose twine and torn mesh hanging below the hem
  for (let i = 1; i < n; i += 3) brush(ctx, [hem[i]!, [hem[i]![0] + rnd.range(-1, 1), hem[i]![1] + rnd.range(2, 5)]], 0.4, '#5A3A22', 0.55, 0.6);
  brush(ctx, hem, 0.8, '#4A3A2C', 0.6, 0.2);
  for (let i = 1; i <= n; i += 3) dab(ctx, hem[i]![0], hem[i]![1] + 0.5, 1.1, 0.8, '#5A5E62', 0.9, rnd, 1);
  // the posts, the rail, the head rope and its corks
  for (const px of [x0 - 2, x1 + 2]) {
    paintForm(ctx, quad([px - 1.4, base], [px + 1.4, base], [px + 1.1, railY - 3], [px - 1.1, railY - 3]), '#6A5440', rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: '#2A2018', inkA: 0.6, inkW: 0.3, light: '#B8946A' });
    brush(ctx, [[px - 3, base - 8], [px, base - 13]], 0.8, '#5A4632', 0.85, 0.9);
    brush(ctx, [[px + 3, base - 8], [px, base - 13]], 0.8, '#5A4632', 0.85, 0.9);
  }
  brush(ctx, [[x0 - 4, railY - 0.5], [x1 + 4, railY - 0.5]], 1.8, '#7A5E40', 0.97, 0.2);
  brush(ctx, [[x0 - 4, railY - 1.2], [x1 + 4, railY - 1.2]], 0.6, '#D8BC8A', 0.6, 0.2);
  for (let x = x0 + 3; x < x1; x += 6) dab(ctx, x, railY + 1.4, 1.7, 1.1, '#D9B65C', 0.95, rnd, 1);
}

/** a dan buoy and floats: an orange float, a pole with a flag (leaning against the pots) */
function buoy(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, rnd: Rand): void {
  dab(ctx, x + 2 * s, y + 0.6 * s, 6 * s, 1.4 * s, '#20262A', 0.35, rnd, 2);
  paintForm(ctx, [x - 4.5 * s, y, x + 4.5 * s, y, x + 5 * s, y - 4 * s, x + 3 * s, y - 7.4 * s, x - 3 * s, y - 7.4 * s, x - 5 * s, y - 4 * s], col, rnd, { alpha: 0.96, layers: 2, lite: true, speck: 2, ink: '#2A2018', inkA: 0.55, inkW: 0.35 * s, light: '#FFE2B8' });
  brush(ctx, [[x - 3 * s, y - 5.6 * s], [x - 1 * s, y - 6.6 * s]], 0.9 * s, '#FFF4E0', 0.6, 0.9);
}

/** an upturned boat on two trestles, seen from the side: keel up, the clinker strakes running fore and aft, the gunwale painted */
function upturnedBoat(ctx: CanvasRenderingContext2D, bx: number, base: number, rnd: Rand): void {
  const L = 52;
  const gun = (t: number): number => base - 12 - 3.2 * t * t;
  const keel = (t: number): number => gun(t) - 11.5 * Math.pow(Math.max(0, 1 - t * t), 0.62) - 1.5;
  dab(ctx, bx + 8, base + 0.8, 62, 2.2, '#20262A', 0.38, rnd, 2);
  // the trestles under it
  for (const tx of [bx - 26, bx + 26]) {
    brush(ctx, [[tx - 5, base], [tx - 1, gun(tx / L - bx / L) + 0.5]], 1.7, '#4A3A2C', 0.95, 0.9);
    brush(ctx, [[tx + 5, base], [tx + 1, gun(tx / L - bx / L) + 0.5]], 1.7, '#3A2E24', 0.95, 0.9);
    brush(ctx, [[tx - 3, base - 4], [tx + 3, base - 4]], 1, '#4A3A2C', 0.9, 0.5);
  }
  const hull: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = -1 + i / 10;
    hull.push(bx + t * L, keel(t));
  }
  for (let i = 20; i >= 0; i--) {
    const t = -1 + i / 10;
    hull.push(bx + t * L, gun(t));
  }
  paintForm(ctx, hull, '#3E3830', rnd, { alpha: 0.97, layers: 3, grain: 7, ink: '#1C1814', inkA: 0.6, inkW: 0.5, speck: 30, light: '#8A7B66', shade: '#14110E' });
  // the clinker strakes, each lit on its upper edge by the light from the left, and the pale pitch along the keel
  for (let c = 1; c < 5; c++) {
    const u = c / 5;
    const line: Pt[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = -0.97 + (1.94 * i) / 14;
      line.push([bx + t * L, gun(t) + (keel(t) - gun(t)) * u]);
    }
    brush(ctx, line, 0.5, '#0E0C0A', 0.5, 0.7);
    brush(ctx, line.map(([x, y]) => [x, y - 0.6] as Pt), 0.35, '#8A7B66', 0.4, 0.8);
  }
  const kl: Pt[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = -0.95 + (1.9 * i) / 14;
    kl.push([bx + t * L, keel(t) + 0.6]);
  }
  brush(ctx, kl, 1.5, '#7A6A4C', 0.7, 0.6);
  const gl: Pt[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = -1 + (2 * i) / 14;
    gl.push([bx + t * L, gun(t) - 1.2]);
  }
  brush(ctx, gl, 2.2, '#B4583F', 0.88, 0.9);
  brush(ctx, gl.map(([x, y]) => [x, y + 1.6] as Pt), 0.8, '#161210', 0.45, 0.8);
}

function props(ctx: CanvasRenderingContext2D, pos: Rand, rnd: Rand, view: ViewRect): void {
  const back = HARBOR_FRONT_Y + 26;
  const row = QUAY_FRONT.topY - 21;
  const vis = (x: number): boolean => x > view.x0 - 80 && x < view.x1 + 80;
  // the lamp post on the corner by the pub, standing on the kerb
  {
    const lx = QUAY_LANTERN.x + QUAY_LANTERN.w / 2;
    const ly = back + 4;
    dab(ctx, lx + 6, ly + 1, 9, 1.6, '#20262A', 0.4, rnd, 2);
    brush(ctx, [[lx, ly], [lx, ly - 52]], 2.2, '#24282C', 0.95, 0.85);
    brush(ctx, [[lx - 0.8, ly - 4], [lx - 0.8, ly - 46]], 0.6, '#8A949A', 0.4, 0.9);
    paintForm(ctx, quad([lx - 5, ly - 52], [lx + 5, ly - 52], [lx + 4, ly - 64], [lx - 4, ly - 64]), '#E6C97E', rnd, { alpha: 0.95, layers: 2, lite: true, light: '#FFF2C4', ink: '#1C1A18', inkA: 0.6, inkW: 0.4, speck: 0 });
    paintForm(ctx, [lx - 6.5, ly - 64, lx + 6.5, ly - 64, lx, ly - 71], '#24282C', rnd, { alpha: 0.95, layers: 1, lite: true, ink: '#1C1A18', inkA: 0.6, inkW: 0.35, speck: 0 });
    brush(ctx, [[lx - 4, ly - 4], [lx + 4, ly - 4]], 1.6, '#24282C', 0.9, 0.3);
  }
  // the back of the strip, along the kerb: what is stacked against it, standing, seen from the side (each throws its
  // shade to the right, the light being up and to the left)
  const shade = new Rand(5151);
  // the upturned boat on its trestles, a coil of warp on a box beside it
  if (vis(1160)) {
    upturnedBoat(ctx, 1192, row + 3, rnd);
    fishBox(ctx, 1246, row + 3, 15, 9, rnd, false);
    coil(ctx, 1253, row + 3 - 9, 0.8, rnd);
  }
  // pots stacked three high, with a few single ones
  if (vis(1120)) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) pot(ctx, 1092 + c * 12 + r * 6, row + 2 - r * 8.6, 1.1, rnd, r === 1 && c === 0);
    dab(ctx, 1120, row + 3, 28, 2, '#1E2428', 0.28, shade, 2);
  }
  // the net hung to dry over its rail, behind the mender's place
  if (vis(1300)) hungNet(ctx, 1268, 1352, row + 3, rnd);
  // fish boxes stacked, one with the catch in it, and the pots and buoys beside them
  if (vis(1440)) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - (r === 2 ? 1 : 0); c++) fishBox(ctx, 1416 + c * 16.4 + (r % 2) * 5, row + 3 - r * 9.4, 16, 9, rnd, r === 2);
    pot(ctx, 1476, row + 3, 1.15, rnd);
    pot(ctx, 1490, row + 3, 1.15, rnd, true);
    pot(ctx, 1483, row + 3 - 9.4, 1.15, rnd);
    buoy(ctx, 1503, row + 5, 1.2, '#D86A2E', rnd);
    buoy(ctx, 1515, row + 6, 1.1, '#C9452E', rnd);
  }
  // the near right, along the parapet: barrels, boxes, a dan pole leaning on them, pots
  if (vis(1540)) {
    barrel(ctx, 1544, row + 6, 1.2, rnd);
    barrel(ctx, 1566, row + 8, 1.15, rnd);
    for (let r = 0; r < 2; r++) fishBox(ctx, 1522 + r * 3, row + 9 - r * 9.6, 18, 9.4, rnd, r === 1);
    brush(ctx, [[1580, row + 8], [1590, row - 36]], 1.3, '#6A5440', 0.95, 0.95);
    brush(ctx, [[1590, row - 36], [1600, row - 33], [1590, row - 29]], 2.6, '#2E2E30', 0.9, 0.5);
  }
  // bollards along the edge, a mooring line from one down the wall's face (the wall's own, mole.ts, takes its end)
  for (const bx of [1138, 1296, 1428]) bollard(ctx, bx, QUAY_FRONT.topY - 1.6, 1.15, rnd);
  void pos;
}

/** the basin's back wall: the road's edge along the back of the basin, a coping and a short wet face down to the water */
function basinWall(ctx: CanvasRenderingContext2D, kerbY: number, pos: Rand, rnd: Rand): void {
  const x0 = BASIN.x0 - 2;
  // (it ends where the shoulder's foot runs down into the basin on its slant)
  const x1 = BASIN.x1 - 94;
  const top = kerbY + 2.4;
  const foot = BASIN.backY + 12;
  const face = [x0, top, x1, top, x1, foot, x0, foot];
  ctx.fillStyle = rgba('#6E7478', 0.97);
  tracePoly(ctx, face);
  ctx.fill();
  for (let c = 0; c < 3; c++) {
    const ya = top + 2 + ((foot - top - 2) * c) / 3;
    const yb = top + 2 + ((foot - top - 2) * (c + 1)) / 3;
    for (let x = x0 - pos.range(0, 8); x < x1; ) {
      const w = pos.range(7, 14);
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + w);
      ctx.fillStyle = rgba(mix(pos.pick(['#8B8E90', '#7A8084', '#938F86', '#6F777C']), '#24404C', c * 0.2), 0.95);
      ctx.fillRect(a + 0.3, ya + 0.3, b - a - 0.6, yb - ya - 0.6);
      x += w;
    }
  }
  for (let x = x0; x < x1; ) {
    const w = pos.range(10, 18);
    paintForm(ctx, quad([x + 0.3, top - 0.6], [x + w - 0.3, top - 0.6], [x + w - 0.3, top + 2], [x + 0.3, top + 2]), mix(pos.pick(GRANITE), '#D2CCBA', 0.35), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 3, ink: '#22262A', inkA: 0.4, inkW: 0.3, light: '#FBF6EA' });
    x += w;
  }
  for (let x = x0; x < x1; x += pos.range(5, 10)) dab(ctx, x, foot - 1, rnd.range(3, 7), rnd.range(1, 2), pos.pick(['#445036', '#56623A', '#3A4A3A']), 0.6, rnd, 3);
}
