/**
 * Paints any of the cast (people.ts) on the head solid the walking figures share, at any angle: the neck, the head,
 * the ears, the face, the beard and the hair. The demo's own hat goes on top, painted by the demo.
 *
 * The solid and its coordinates are the crew's (src/brick/scene/crewArt.ts and its copies): the origin is the pivot
 * at the base of the neck, h runs up, an azimuth `a` is measured from the way the face looks, and `psi` turns the
 * head (0 looks to the right of the screen, a quarter turn looks at the viewer). Light comes from the upper left of
 * the screen at every angle.
 *
 * The face stays in the house's storybook register for everyone: dabs for eyes, a soft brow, a small nose, a flush on
 * the cheeks. What differs is the skin (with its own light, shade, flush and lips), the hair, the beard, and a little
 * of the nose and mouth.
 */
import { Rand } from '../../scene/prng';
import { deform, tracePoly } from '../../scene/watercolor';
import { brush, flat, mix, paintForm, smoothPoly, type FormOpts, type Pt } from '../../river/scene/boatInk';
import type { Person, Pig } from './people';

const TAU = Math.PI * 2;
/** how much a step toward the viewer shifts a point down the picture */
const KA = 0.15;
const HC = 12.6;
const HR = 8.5;
const HV = 9.3;

/** the canvas a head needs (rig units, with the pivot's place in it): a plait hangs well below the collar */
export const HEAD_BOX = { w: 54, h: 58, px: 27, py: 38 } as const;

export interface HeadOpts {
  /** a hat will go on top: the hair lies flat under it, and it shades the brow */
  hat: boolean;
  /** the headscarf's or turban's cloth */
  cloth: Pig;
}

interface SP {
  x: number;
  y: number;
  vis: number;
}

const ss = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};
const alpha = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const headRho = (h: number): number => {
  const t = (h - HC) / HV;
  const jaw = h < 8.6 ? 0.66 + 0.34 * ss((h - 3.2) / 5.4) : 1;
  return HR * Math.sqrt(Math.max(0.0004, 1 - t * t)) * jaw;
};
/** where hair stands: it follows the skull down to its widest and then falls straight */
const hairRho = (h: number): number => (h < HC ? HR : headRho(h));

function hull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const v of q) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, v) <= 0) out.pop();
      out.push(v);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

function visRuns(ps: SP[], th = 0.04): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const p of ps) {
    if (p.vis > th) cur.push([p.x, p.y]);
    else {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** corners cut twice: a soft edge with no overshoot (a spline through a sharp corner leaves a whisker) */
function soft(pts: Pt[], times = 2): number[] {
  let p = pts;
  for (let k = 0; k < times; k++) {
    const out: Pt[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = out;
  }
  return flat(p);
}

export function paintCastHead(ctx: CanvasRenderingContext2D, who: Person, psi: number, rnd: Rand, o: HeadOpts): void {
  const S = who.skin;
  const H = who.hair;
  const C = o.cloth;
  const style = who.style;
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  const at = (a: number, h: number, r: number): SP => ({ x: r * Math.cos(psi + a), y: -h + KA * r * Math.sin(psi + a), vis: Math.sin(psi + a) });
  const pt = (p: SP): Pt => [p.x, p.y];
  /**
   * As `at`, for the outline of something on the face: a point that has gone round the far side is brought back to the
   * edge of the head it went round (`grow` further out, for a hole that must run off the edge).
   */
  const turn = ((psi % TAU) + TAU) % TAU;
  const edgeAt = (a: number, h: number, r: number, grow = 0): Pt => {
    const b = turn + a;
    if (Math.sin(b) >= 0) return [r * Math.cos(b), -h + KA * r * Math.sin(b)];
    const right = turn <= Math.PI ? b < 0 : turn > Math.PI * 1.5;
    return [right ? r + grow : -r - grow, -h - (h > 13 ? grow * 1.1 : 0)];
  };
  const form = (poly: number[], c: Pig, f: FormOpts = {}) => paintForm(ctx, poly, c.base, rnd, { flip: false, light: c.light, shade: c.shade, alpha: 0.96, layers: 4, amp: 0.02, lightA: 0.3, shadeA: 0.24, inkW: 0.42, speck: 5, ...f });
  const within = (poly: number[], f: () => void): void => {
    ctx.save();
    tracePoly(ctx, poly);
    ctx.clip();
    f();
    ctx.restore();
  };
  const strand = (line: Pt[], lit: boolean, k = 1): void => brush(ctx, line, (lit ? 0.46 : 0.34) * k, lit ? H.light : H.shade, lit ? 0.38 : 0.45, 0.9);

  /* ---- the opening the face shows in: its half-width at a height, and the hairline over it ---- */
  const scarf = style === 'scarf';
  const TEMPLE = 13.2;
  const half = (h: number): number => (scarf ? 0.45 + 0.42 * Math.sqrt(Math.max(0, 1 - ((h - 10.5) / 7.6) ** 2)) : 0.9 + 0.46 * ss((h - 4) / 6));
  const fringed = style === 'bob' || (style === 'short' && who.from === 'eastAsian');
  const partAt = style === 'short' && !fringed ? 0.45 : style === 'waves' ? 0.25 : 0;
  /** over the forehead from temple to temple: an arch, squarer for cropped hair, nearly level for a fringe */
  const hairline = (a: number): number => {
    const w = half(TEMPLE);
    // (an off-centre parting moves the arch's top over to it)
    const u = Math.min(1, Math.abs(a < partAt ? (partAt - a) / (w + partAt) : (a - partAt) / (w - partAt)));
    if (scarf) return TEMPLE + 3.8 * Math.sqrt(1 - u * u);
    if (style === 'bob') return TEMPLE + (1.7 + 0.12 * Math.sin(a * 23)) * Math.sqrt(1 - u ** 8);
    if (fringed) return TEMPLE + (2.9 + 0.5 * a + 0.3 * Math.sin(a * 13 + 1)) * Math.sqrt(1 - u ** 6);
    if (style === 'cropped') return TEMPLE + 4.2 * Math.sqrt(1 - u ** 5);
    if (style === 'waves' || style === 'braids') return TEMPLE + 6.4 * (1 - u ** 1.5);
    if (style === 'curls') return TEMPLE + 3.4 * Math.sqrt(1 - u ** 3);
    return TEMPLE + (who.woman ? 5.4 : 4.9) * Math.sqrt(1 - u ** (who.woman ? 2 : 2.6));
  };
  /** the opening's outline; `grow` pushes it out past the head's edge where it runs off it */
  const opening = (grow: number): Pt[] => {
    const right: Pt[] = [];
    const left: Pt[] = [];
    const top = TEMPLE;
    for (let h = scarf ? 3.6 : 2; h <= top; h += 0.8) {
      const w = half(h);
      right.push(edgeAt(w, h, headRho(h), grow));
      left.push(edgeAt(-w, h, headRho(h), grow));
    }
    const over: Pt[] = [];
    const w = half(top);
    for (let i = 0; i <= 24; i++) {
      const a = w * Math.cos((Math.PI * i) / 24);
      over.push(edgeAt(a, hairline(a), headRho(hairline(a)), grow));
    }
    return [...right, ...over, ...left.reverse()];
  };
  const open = opening(0);
  const span = Math.max(...open.map((p) => p[0])) - Math.min(...open.map((p) => p[0]));
  const faced = sp > (scarf ? -0.5 : -0.75) && span > (scarf ? 2.6 : 1.6);

  /* ---- hair that hangs round the head from azimuth a0 to -a0 round the back, split where the face interrupts ---- */
  const tuck = (h: number): number => (o.hat && h > 13.5 ? 0.25 : 1);
  const curtain = (a0: number, top: number, bot: (a: number) => number, off: (h: number) => number, front: boolean, strands: number): void => {
    const N = 48;
    const runs: number[][] = [];
    let run: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = a0 + ((TAU - 2 * a0) * i) / N;
      const v = Math.sin(psi + a);
      if (front ? v > -0.04 : v < 0.12) run.push(a);
      else if (run.length) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    for (const r of runs) {
      if (r.length < 3) continue;
      const pts: Pt[] = [];
      for (const a of r) {
        // (what hangs behind stops at the collar: the body hides the rest)
        const lo = front ? bot(a) : Math.max(bot(a), 1.5);
        for (let i = 0; i <= 8; i++) {
          const h = top + ((lo - top) * i) / 8;
          pts.push(pt(at(a, h, hairRho(h) + off(h) - (i === 8 ? 0.7 : 0))));
        }
      }
      const poly = soft(hull(pts));
      form(poly, front ? H : { base: mix(H.base, H.shade, 0.5), light: mix(H.light, H.base, 0.6), shade: H.shade }, { inkW: front ? 0.4 : 0.28 });
      if (!front) continue;
      within(poly, () => {
        for (let a = r[0]!; a <= r[r.length - 1]!; a += (TAU - 2 * a0) / strands) {
          const line: Pt[] = [];
          for (let i = 0; i <= 6; i++) {
            const h = top + ((bot(a) - top) * i) / 6;
            line.push(pt(at(a + rnd.range(-0.025, 0.025), h, hairRho(h) + off(h))));
          }
          strand(line, rnd.chance(0.35));
        }
      });
    }
  };
  /** loose waves: wide locks, each swinging in its own S, turned under at the ends */
  const waves = (front: boolean): void => {
    const locks: Array<{ a: number; end: number; ph: number }> = [];
    for (let a = 0.98; a <= TAU - 0.979; a += (TAU - 1.96) / 19) locks.push({ a, end: rnd.range(-3, -0.8), ph: rnd.range(-0.3, 0.3) });
    locks.sort((u, v) => Math.sin(psi + u.a) - Math.sin(psi + v.a));
    for (const { a, end, ph } of locks) {
      const v = Math.sin(psi + a);
      if (front ? v < -0.04 : v > 0.1) continue;
      const line: Pt[] = [];
      const lo = front ? end : 1.5;
      for (let h = o.hat ? 14.4 : 21.4; h >= lo; h -= 0.4) {
        const k = ss((16 - h) / 8);
        const r = hairRho(h) + (0.8 + 1.1 * k + 0.35 * k * Math.sin(h * 0.72 + ph)) * tuck(h);
        const b = h > 17 ? a + (Math.PI - a) * 0.06 * (h - 17) : a;
        line.push(pt(at(b + 0.07 * k * Math.sin(h * 0.72 + ph), h, r)));
      }
      const w = 2.5;
      if (front) brush(ctx, line.slice(0, -4).map(([x, y]): Pt => [x + 0.45, y]), w, H.shade, 0.45, 0.8);
      brush(ctx, line, w + 0.4, front ? mix(H.base, rnd.chance(0.5) ? H.light : H.shade, rnd.range(0.04, 0.16)) : mix(H.base, H.shade, 0.5), 0.96, 0.8);
      if (!front) continue;
      strand(line.slice(0, -3).map(([x, y]): Pt => [x - 0.5, y]), true, rnd.range(0.9, 1.7));
      if (rnd.chance(0.6)) strand(line.slice(0, -3).map(([x, y]): Pt => [x + 0.45, y]), false, 0.9);
    }
  };

  /** box braids: each its own strand from the parting, past the collar; those on the far side first, in shade */
  const braids = (front: boolean): void => {
    const rows: Array<{ a: number; len: number }> = [];
    for (let i = 0; i <= 26; i++) rows.push({ a: 0.98 + ((TAU - 1.96) * i) / 26 + 0.03 * Math.sin(i * 12.9), len: -6.3 + 1.1 * Math.sin(i * 78.2) });
    rows.sort((u, v) => Math.sin(psi + u.a) - Math.sin(psi + v.a));
    for (const { a, len } of rows) {
      const v = Math.sin(psi + a);
      if (front ? v < -0.1 : v >= -0.1) continue;
      const line: Pt[] = [];
      for (let h = o.hat ? 15 : 21.2; h > len; h -= 1.25) {
        // (gathered back toward the crown at the top, so they start from the parting and not from a shelf)
        const b = h > 17 ? a + (Math.PI - a) * 0.06 * (h - 17) : a;
        const r = h > HC ? headRho(h) + 0.8 * tuck(h) : HR + 0.8 + 0.5 * ss((HC - h) / 10);
        line.push(pt(at(b, h, r)));
      }
      brush(ctx, line, 1.6, front ? mix(H.shade, H.base, 0.2) : H.shade, 0.97, 0.4);
      brush(ctx, line, 1.1, front ? H.base : mix(H.base, H.shade, 0.6), 0.97, 0.4);
      for (let i = 1; i < line.length - 1; i++) {
        const [x, y] = line[i]!;
        brush(ctx, [[x - 0.5, y - 0.5], [x + 0.35, y]], 0.32, H.light, front ? 0.5 : 0.22, 0.6);
        brush(ctx, [[x - 0.3, y + 0.35], [x + 0.5, y + 0.1]], 0.24, H.shade, 0.6, 0.6);
      }
    }
  };

  /* ---- 1. what hangs behind the head ---- */
  if (style === 'bob') curtain(0.98, 20, () => 4.2, (h) => (h < 9 ? 1.4 : 1) * tuck(h), false, 0);
  if (style === 'waves') waves(false);
  if (style === 'braids') braids(false);
  /** one long plait, from the nape round and forward over the shoulder; `back` paints what is behind the neck */
  const plait = (back: boolean): void => {
    const lobes: Array<{ x: number; y: number; w: number; s: number }> = [];
    let gone = 9;
    let n = 0;
    let last: [number, number, number] | null = null;
    for (let t = 0; t <= 1; t += 0.004) {
      const h = 8.8 - 20.5 * t;
      const a = Math.PI - 2.05 * ss(t * 1.9);
      const r = 7.6 - 0.9 * ss(t * 3);
      // (spaced along the plait itself, so every view has the same lobes and one view melts into the next; close in to
      // the neck for the same reason)
      const q: [number, number, number] = [r * Math.cos(a), r * Math.sin(a), h];
      if (last) gone += Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]);
      last = q;
      if (gone < 1.45) continue;
      gone = 0;
      n++;
      const p = at(a, h, r);
      if (back ? p.vis >= 0 || h < 0.8 : p.vis < 0) continue;
      lobes.push({ x: p.x + (n % 2 ? 0.7 : -0.7), y: p.y, w: 2.5 - 0.8 * t, s: n % 2 ? 1 : -1 });
    }
    for (const l of lobes.slice().reverse()) {
      form(soft([[l.x - l.w, l.y - 0.9 * l.s], [l.x, l.y - 1.4], [l.x + l.w, l.y + 0.9 * l.s], [l.x, l.y + 1.5]]), H, { layers: 2, inkW: 0.24, speck: 0 });
      strand([[l.x - l.w * 0.6, l.y - 0.5 * l.s], [l.x + l.w * 0.6, l.y + 0.5 * l.s]], true, 0.8);
    }
    const end = lobes[lobes.length - 1];
    if (!back && end && end.y > 9) brush(ctx, [[end.x - 1, end.y + 0.4], [end.x + 1, end.y + 0.4]], 1, C.base, 0.95, 0.3);
  };
  if (style === 'plait') plait(true);
  const bun = (): void => {
    // (low under a hat; pinned high without one, where it can be seen over the head)
    const p = o.hat ? at(Math.PI, 8.6, HR + 0.6) : at(Math.PI, 19.6, 6.4);
    const ring: Pt[] = [];
    for (let i = 0; i < 14; i++) ring.push([p.x + 3.8 * Math.cos((i / 14) * TAU), p.y + 3.5 * Math.sin((i / 14) * TAU)]);
    form(soft(ring), H, { inkW: 0.4 });
    for (const [r, lit] of [[2.7, false], [1.8, true], [0.9, false]] as const) strand([0, 0.9, 1.8, 2.7, 3.6, 4.6].map((b): Pt => [p.x + r * Math.cos(b + r), p.y + r * 0.9 * Math.sin(b + r)]), lit, 1.1);
  };
  if (style === 'bun' && sp > 0) bun();

  /* ---- 2. the neck, and the nose when it points away ---- */
  form(flat([[-2.7, 2], [2.9, 2], [2.7, -5.4], [-2.5, -5.2]]), S, { layers: 2, inkW: 0.32 });
  const N = who.nose;
  const tip = at(0, 8.7, headRho(8.7) + N.out * 0.3 - 0.1);
  const bridge = at(0, 11.2, headRho(11.2) - 0.25);
  /** a small soft round, the storybook kind, grown out of the face by a short bridge */
  const paintNose = (): void => {
    if (tip.vis < -0.35) return;
    const rx = (0.55 + N.w * 0.4) * (1 + 0.15 * Math.abs(cp));
    const ring: Pt[] = [[bridge.x - 0.3, bridge.y], [bridge.x + 0.3, bridge.y], [tip.x - 1.5 * cp, tip.y + 0.9]];
    for (let i = 0; i < 14; i++) ring.push([tip.x + rx * Math.cos((i / 14) * TAU), tip.y + 1.15 * Math.sin((i / 14) * TAU)]);
    ctx.fillStyle = alpha(mix(S.base, S.blush, 0.16), 0.95);
    tracePoly(ctx, soft(hull(ring), 2));
    ctx.fill();
    ctx.fillStyle = alpha(S.light, 0.5);
    ctx.beginPath();
    ctx.ellipse(tip.x - 0.3, tip.y - 0.4, rx * 0.45, 0.48, 0, 0, TAU);
    ctx.fill();
    // the ink under it, round the tip and no further
    brush(ctx, [[tip.x - rx * (cp > 0.3 ? 0.5 : 0.95), tip.y + 0.6], [tip.x - rx * 0.1 * cp, tip.y + 1.1], [tip.x + rx * (cp < -0.3 ? 0.5 : 0.95), tip.y + 0.55]], 0.32, S.line, 0.6, 0.9);
  };
  if (sp < 0 && sp > -0.62) paintNose();

  /* ---- 3. the head in skin, then the hair over it wherever the face and the nape are not ---- */
  const hs = [3.3, 3.9, 5, 6.5, 8.5, 10.5, 12.6, 14.6, 16.6, 18.4, 19.9, 21, 21.7, 21.95];
  const outline = (r: (h: number, side: number) => number, rise: (h: number) => number): number[] =>
    smoothPoly([...hs.map((h): Pt => [-r(h, -1), -h - rise(h)]), ...hs.slice().reverse().map((h): Pt => [r(h, 1), -h - rise(h)])], 3, true);
  /** the edge of the hair in outline: where the outline runs over the forehead it grows from nothing at the hairline */
  const rim = (h: number, side: number): number => {
    const a = ((((side > 0 ? 0 : Math.PI) - psi + Math.PI) % TAU) + TAU) % TAU - Math.PI;
    if (Math.abs(a) >= half(TEMPLE)) return R(h);
    return headRho(h) + lift * ss((h - hairline(a) + 0.4) / 5);
  };
  const skull = outline(headRho, () => 0);
  form(skull, S, { inkW: 0.44, shadeA: 0.24 });
  // a bare head of hair stands a little off the scalp
  const lift = style === 'cropped' || style === 'turban' || o.hat ? 0.1 : style === 'plait' || style === 'bun' ? 0.45 : 0.85;
  const R = (h: number): number => headRho(h) + lift * ss((h - 7) / 5);
  const rise = (h: number): number => lift * ss((h - 14) / 5);
  if (!scarf) {
    ctx.save();
    // above the nape: low at the back, up over each ear
    const nape: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const b = Math.PI - (Math.PI * i) / 24;
      const back = -Math.cos(b - psi);
      const h = 10.2 - 4.6 * Math.pow(Math.max(0, back), 0.8);
      nape.push([10.6 * Math.cos(b), -h + KA * 8 * Math.sin(b)]);
    }
    tracePoly(ctx, flat([[-14, -30], ...nape, [14, -30]]));
    ctx.clip();
    if (faced) {
      const hole = opening(3);
      ctx.beginPath();
      ctx.rect(-30, -40, 60, 60);
      hole.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip('evenodd');
    }
    const mass = outline(rim, rise);
    form(mass, style === 'curls' ? { base: mix(H.base, H.shade, 0.5), light: H.base, shade: H.shade } : H);
    within(mass, () => {
      if (style === 'cropped') {
        // close-cropped: a fine stipple, no strands
        for (let i = 0; i < 520; i++) {
          ctx.fillStyle = alpha(rnd.chance(0.3) ? H.light : H.shade, rnd.range(0.18, 0.42));
          ctx.beginPath();
          ctx.arc(rnd.range(-9.5, 9.5), rnd.range(-22.5, -4), rnd.range(0.14, 0.26), 0, TAU);
          ctx.fill();
        }
      } else if (style !== 'curls') {
        // combed from the parting, over the crown and down
        const tied = style === 'plait' || style === 'bun';
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * TAU + rnd.range(-0.05, 0.05);
          const line = [21.2, 19.6, 17.6, 15, 12, 9, 6.5].map((h, j) => {
            // tied hair runs back to the nape; loose hair falls straight
            const turn = ((a + Math.PI) % TAU) - Math.PI;
            const b = tied ? a + Math.sign(turn) * 0.16 * j * Math.max(0, 1 - Math.abs(turn) / Math.PI) : a;
            const p = at(b, h, R(h));
            return { ...p, y: p.y - rise(h) };
          });
          for (const r of visRuns(line, 0.02)) strand(r, rnd.chance(0.3));
        }
      }
    });
    ctx.restore();
    if (faced && style !== 'curls') {
      // the hairline: fine strokes lying over the forehead's edge, so it never reads as a cut-out
      const w = half(TEMPLE);
      const crop = style === 'cropped';
      for (let i = 1; i < 44; i++) {
        const a = w * Math.cos((Math.PI * i) / 44);
        const h = hairline(a);
        const back = fringed ? 1 : 0.9;
        const p = at(partAt + (a - partAt) * back, h + (crop ? 0.8 : 2.4), headRho(h + 2) + lift * 0.6);
        const q = at(a, h - rnd.range(0, crop ? 0.2 : fringed ? 0.7 : 0.35), headRho(h) + 0.1);
        if (p.vis > 0 && q.vis > 0) brush(ctx, [pt(p), pt(q)], crop ? 0.4 : 0.55, rnd.chance(0.75) ? H.base : H.shade, crop ? 0.35 : 0.6, 0.9);
      }
    }
  }

  /* ---- 4. the ears ---- */
  if (!scarf && style !== 'bob' && style !== 'waves' && style !== 'braids') {
    for (const s of [-1, 1]) {
      const e = at(s * 1.57, HC - 1.2, HR + 0.7);
      if (e.vis < -0.2) continue;
      ctx.fillStyle = alpha(mix(S.base, S.blush, 0.2), 0.97);
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, 0.6 + 1.15 * Math.max(0, e.vis), 2.2, 0, 0, TAU);
      ctx.fill();
      if (e.vis > 0.3) brush(ctx, [[e.x - 0.5, e.y - 1.2], [e.x + 0.4, e.y], [e.x - 0.2, e.y + 1.2]], 0.28, S.line, 0.45, 0.9);
    }
  }

  /* ---- 5. the headscarf: a smooth cloth over the hair, open round the face ---- */
  const face = soft(open, 1);
  if (scarf) {
    const pts: Pt[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      // (it lies close at the forehead and stands a little fuller over the hair behind)
      const off = 0.25 + 0.75 * ss((Math.abs(((a + Math.PI) % TAU) - Math.PI) - 0.5) / 1) - (o.hat ? 0.3 : 0);
      const behind = ss((Math.abs(((a + Math.PI) % TAU) - Math.PI) - 0.7) / 0.8);
      for (const h of [3.4, 5, 6.5, 8.5, 10.5, 12.6, 14.6, 16.6, 18.4, 19.9, 21, 21.6, 21.85]) {
        const rr = headRho(h) * (1 + off / HR);
        pts.push(pt(at(a, HC + (h - HC) * (h > HC ? 1 + off / HV : 1), h < 8 ? Math.max(rr, 6.6 * behind) : rr)));
      }
    }
    const poly = soft(hull(pts));
    ctx.save();
    if (faced) {
      ctx.beginPath();
      ctx.rect(-30, -40, 60, 60);
      opening(2.5).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip('evenodd');
    }
    form(poly, C, { inkW: 0.46 });
    within(poly, () => {
      // soft folds, all drawn from under the chin round over the crown and the back
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const line: SP[] = [];
        for (let j = 0; j <= 10; j++) {
          const t = j / 10;
          const h = 5 + (14.6 - i * 3.3) * Math.sin(t * Math.PI * 0.5);
          line.push(at(s * (0.8 + 0.16 * i + (1.5 + 0.2 * i) * t), h, headRho(h) + 0.9));
        }
        for (const r of visRuns(line, 0.02)) {
          brush(ctx, r, 1.1, C.shade, 0.13, 0.9);
          brush(ctx, r, 0.34, C.shade, 0.26, 0.9);
          brush(ctx, r.map(([x, y]): Pt => [x - 0.7 * s, y - 0.3]), 0.7, C.light, 0.22, 0.9);
        }
      }
    });
    ctx.restore();
  }

  /* ---- 6. the face's own light: the hat's shade, the flush ---- */
  if (faced) {
    within(skull, () => {
      within(face, () => {
        if (o.hat || scarf || style === 'turban') {
          ctx.fillStyle = alpha(S.shade, o.hat ? 0.18 : 0.12);
          for (let i = 0; i < 3; i++) {
            tracePoly(ctx, deform(flat([[-11, -19], [11, -19], [11, -13.6], [0, -13.1], [-11, -13.6]]), rnd, 2, 0.04));
            ctx.fill();
          }
        }
        const deep = parseInt(S.base.slice(1, 3), 16) < 150;
        ctx.fillStyle = alpha(S.blush, deep ? 0.1 : 0.15);
        for (const s of [-1, 1]) {
          const p = at(s * 0.7, 8, headRho(8));
          if (p.vis < 0.08) continue;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, (0.9 + 1.9 * p.vis) * (1 - i * 0.18), 1.6 * (1 - i * 0.14), 0, 0, TAU);
            ctx.fill();
          }
        }
      });
    });
  }

  /* ---- 7. the beard, under the mouth and round the jaw ---- */
  const full = who.beard === 'full';
  if ((who.beard === 'short' || full) && sp > -0.6) {
    const top: Pt[] = [];
    const low: Pt[] = [];
    // (only the part that can be seen, so it ends on the head's edge)
    const seen = (a: number): boolean => Math.sin(psi + a) > 0;
    const span2: number[] = [];
    for (let i = 0; i <= 90; i++) if (seen(-1.45 + (2.9 * i) / 90)) span2.push(-1.45 + (2.9 * i) / 90);
    for (let i = 0; i <= 22 && span2.length > 4; i++) {
      const a = span2[0]! + ((span2[span2.length - 1]! - span2[0]!) * i) / 22;
      const k = Math.abs(a) / 1.45;
      const ht = 4.9 + 1.5 * ss(k / 0.32) + 5 * Math.pow(Math.max(0, (k - 0.3) / 0.7), 1.25);
      // (turned away, it draws in under the jaw)
      const hl = (full ? 0.7 + 4.6 * Math.pow(k, 2.5) : 2.9 + 2.9 * k * k) + (full ? 2.6 : 1) * (1 - k) * ss((0.15 - sp) / 0.6);
      // (it stands forward of the chin, which the round head draws in)
      const fwd = (full ? 2 : 0.9) * (1 - k) * (1 - k);
      top.push(pt(at(a, ht, headRho(ht) + 0.25)));
      const mid = (ht + hl) / 2;
      low.push(pt(at(a, hl, headRho(Math.max(full ? 5 : 4.4, full ? mid : hl)) + 0.25 + fwd)));
    }
    const poly = soft([...top, ...low.reverse()], 2);
    if (top.length) form(poly, H, { alpha: full ? 0.95 : 0.78, layers: 3, inkW: full ? 0.34 : 0.16, speck: 0 });
    within(poly, () => {
      for (let i = 0; i < (full ? 60 : 110); i++) {
        const a = rnd.range(-1.45, 1.45);
        const h = rnd.range(1, 10);
        const p = at(a, h, headRho(Math.max(4.4, h)) + 0.2);
        if (p.vis > 0) brush(ctx, [pt(p), [p.x + rnd.range(-0.2, 0.2), p.y + (full ? 1.7 : 0.6)]], 0.24, rnd.chance(0.35) ? H.light : H.shade, 0.36, 0.8);
      }
    });
  }

  /* ---- 8. the eyes, the brows, the nose and the mouth ---- */
  for (const s of [-1, 1]) {
    const e = at(s * 0.36, 11.5, HR * 0.99);
    if (e.vis > 0.1) {
      ctx.fillStyle = 'rgba(26,17,15,0.95)';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, 0.24 + 0.42 * e.vis, 0.7, 0, 0, TAU);
      ctx.fill();
    }
    const line = [at(s * 0.15, 13.4, HR * 0.99), at(s * 0.4, 13.85, HR * 0.99), at(s * 0.66, 13.3, HR * 0.99)];
    for (const r of visRuns(line, 0.08)) brush(ctx, r, who.woman ? 0.36 : 0.48, mix(H.shade, H.base, 0.3), 0.75, 0.9);
  }
  if (sp >= 0) paintNose();
  // (on the face's own surface, which narrows to the chin: at the cheeks' radius they hang in the air from the side)
  if (who.beard) {
    const m = Array.from({ length: 21 }, (_, i) => -0.62 + 0.062 * i).map((a) => at(a, 6.8 - 2.4 * a * a, headRho(6.8 - 2.4 * a * a) + 0.2));
    for (const r of visRuns(m, 0.02).filter((l) => l.length > 4)) brush(ctx, r, who.beard === 'short' ? 0.8 : 1.2, H.base, 0.9, 0.5);
  }
  const lips = [-0.42, -0.2, 0, 0.2, 0.42].map((a) => at(a, 5.5 + 1.8 * a * a, headRho(5.7) + 0.12));
  for (const r of visRuns(lips, 0.03)) brush(ctx, r, who.mouth, S.lip, 0.8, 0.8);

  /* ---- 9. the hair in front ---- */
  if (style === 'bob') curtain(1.0, 21.4, () => 4.2, (h) => (h < 9 ? 1.4 : 0.95) * tuck(h), true, 46);
  if (style === 'waves') {
    curtain(1.0, 21.4, () => 1.6, (h) => (0.7 + 0.8 * ss((16 - h) / 8)) * tuck(h), true, 20);
    waves(true);
  }
  if (style === 'plait' || style === 'bun') {
    // a loose lock in front of each ear
    for (const s of [-1, 1]) for (const [d, end] of [[0, 5.4], [0.1, 6.6], [-0.07, 7.6]] as const) {
      const line: SP[] = [];
      for (let h = o.hat ? 14.6 : 15.4; h >= end; h -= 0.8) line.push(at(s * (1.27 + d + 0.06 * Math.sin(h * 0.7)), h, headRho(Math.max(h, 8)) + 0.5));
      for (const r of visRuns(line, 0.04)) {
        brush(ctx, r, 0.85, H.base, 0.92, 0.75);
        strand(r, d === 0, 0.8);
      }
    }
  }
  if (style === 'curls') {
    // dark curls: small rounds over the top, the sides and the back, each with its own light
    const n = 210;
    const all: Array<{ p: SP; r: number }> = [];
    for (let i = 0; i < n; i++) {
      const h = 22.4 - (i / n) * 14.6;
      const a = i * 2.39996;
      const turn = Math.abs(((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
      if (turn < 1.3 && h < 15.9) continue;
      if (turn < 2 && h < 12.6) continue;
      if (o.hat && h > 14.4) continue;
      all.push({ p: at(a, h + 0.7, headRho(h) + (o.hat ? 0.4 : 0.9)), r: rnd.range(1.2, 1.75) });
    }
    all.sort((u, v) => u.p.vis - v.p.vis);
    for (const { p, r } of all) {
      if (p.vis < -0.25) continue;
      ctx.fillStyle = alpha(mix(H.base, H.shade, rnd.range(0, 0.5)), 0.95);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.9, rnd.range(0, 3), 0, TAU);
      ctx.fill();
      brush(ctx, [[p.x - r * 0.6, p.y + 0.1], [p.x - r * 0.1, p.y - r * 0.6], [p.x + r * 0.5, p.y - r * 0.1]], 0.32, H.light, 0.42, 0.8);
      brush(ctx, [[p.x - r * 0.5, p.y + r * 0.5], [p.x + r * 0.3, p.y + r * 0.6], [p.x + r * 0.7, p.y]], 0.28, H.shade, 0.6, 0.8);
    }
  }
  if (style === 'braids') braids(true);
  if (style === 'plait') plait(false);
  if (style === 'bun' && sp <= 0) bun();

  /* ---- 10. cloth: the scarf's edge and its drape, or the turban ---- */
  if (scarf) {
    if (faced) {
      // the turned edge round the face, where it can be seen
      const w = half(TEMPLE);
      const ring: SP[] = [];
      for (let h = 3.6; h < TEMPLE; h += 0.8) ring.push(at(half(h), h, headRho(h) + 0.3));
      for (let i = 0; i <= 24; i++) {
        const a = w * Math.cos((Math.PI * i) / 24);
        ring.push(at(a, hairline(a), headRho(hairline(a)) + 0.3));
      }
      for (let h = TEMPLE - 0.4; h >= 3.6; h -= 0.8) ring.push(at(-half(h), h, headRho(h) + 0.3));
      for (const r of visRuns(ring, 0)) {
        brush(ctx, r, 1.3, mix(C.base, C.light, 0.18), 0.95, 0.25);
        brush(ctx, r, 0.28, C.shade, 0.4, 0.8);
      }
    }
    // under the chin and round the throat in one piece with the hood, then out over the shoulders
    const wrap: Pt[] = [];
    const chin = (b: number): number => 4.5 - 0.9 * Math.max(0, Math.cos(b - psi));
    for (let i = 0; i < 36; i++) {
      const b = (i / 36) * TAU;
      const front = Math.max(0, Math.cos(b - psi));
      const r0 = 6.7 - 1.5 * front;
      wrap.push([r0 * Math.cos(b), -chin(b) + KA * r0 * Math.sin(b)], [7 * Math.cos(b), -2.2 + KA * 7 * Math.sin(b)], [8.1 * Math.cos(b), 0.6 + KA * 8.1 * Math.sin(b)], [9 * Math.cos(b), 2.6 + KA * 9 * Math.sin(b)]);
    }
    const drape = soft(hull(wrap), 3);
    form(drape, C, { layers: 3, inkW: 0.3 });
    within(drape, () => {
      // crossed at the throat, one end thrown over the shoulder
      for (let i = 0; i < 5; i++) {
        const line: SP[] = [];
        for (let j = 0; j <= 14; j++) {
          const a = -3 + 6 * (j / 14);
          line.push(at(a, 3.6 - i * 1.15 - 1.5 * (j / 14) * (i % 2 ? 1 : 0.5) - 0.7 * Math.cos(a * 0.8), 6.4 + i * 0.6));
        }
        for (const r of visRuns(line, 0)) {
          brush(ctx, r, 1, C.shade, 0.14, 0.9);
          brush(ctx, r, 0.32, C.shade, 0.32, 0.9);
          brush(ctx, r.map(([x, y]): Pt => [x, y - 0.6]), 0.5, C.light, 0.26, 0.9);
        }
      }
    });
  }
  if (style === 'turban') {
    // a wound turban: the lower edge lifts to a peak over the forehead, the layers rise from each ear and cross there
    const round = (a: number): number => Math.abs(((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
    const low = (a: number): number => {
      const t = round(a);
      return t < 1.5 ? 12.4 + 4.2 * (1 - t / 1.5) : 12.4 - 5 * ss((t - 1.5) / 1.5);
    };
    const rAt = (h: number): number => (h < 11.5 ? headRho(h) + 1.2 : h < 18 ? HR + 0.7 + 1.1 * ss((h - 9) / 8) : (HR + 1.8) * Math.sqrt(Math.max(0, 1 - ((h - 18) / 8.2) ** 2)));
    const pts: Pt[] = [];
    for (let i = 0; i < 44; i++) for (const h of [7, 9, 11, 13, 15, 17, 18.5, 20.5, 22.5, 24.2, 25.4, 26.1]) pts.push(pt(at((i / 44) * TAU, h, rAt(h))));
    const poly = soft(hull(pts));
    const edge: Pt[] = [];
    for (let i = 0; i <= 30; i++) {
      const b = Math.PI - (Math.PI * i) / 30;
      const h = low(b - psi);
      edge.push([rAt(h) * Math.cos(b) * (i === 0 || i === 30 ? 1.3 : 1), -h + KA * rAt(h) * Math.sin(b)]);
    }
    ctx.save();
    tracePoly(ctx, flat([[-16, -32], ...edge, [16, -32]]));
    ctx.clip();
    form(poly, C, { alpha: 0.98, inkW: 0.5 });
    within(poly, () => {
      for (let i = 0; i < 7; i++) for (const s of i % 2 ? [1, -1] : [-1, 1]) {
        const line: SP[] = [];
        for (let j = 0; j <= 20; j++) {
          // (each fold rises from the nape, over the ear and up to the peak, a little past the middle and over the other side's)
          const a = s * (Math.PI - (Math.PI + (s > 0 ? 0.1 : 0)) * (j / 20));
          const t = round(a);
          const h = low(a) + 0.2 + (i + (s > 0 ? 0 : 0.45)) * (1.5 + 0.5 * Math.min(1, t / 1.4) + 0.15 * ss((t - 1.4) / 1.6)) - (a * s < 0 ? 0.35 : 0);
          if (h < 25.6) line.push(at(a, h, rAt(h) + 0.05));
        }
        for (const r of visRuns(line, 0)) {
          brush(ctx, r.map(([x, y]): Pt => [x, y + 0.5]), 1.5, C.shade, 0.2, 0.9);
          brush(ctx, r, 0.42, C.shade, 0.55, 0.9);
          brush(ctx, r.map(([x, y]): Pt => [x, y - 0.85]), 1, C.light, 0.3, 0.9);
        }
      }
    });
    ctx.restore();
    const rim: Pt[][] = visRuns(edge.map((p, i) => ({ x: p[0] / (i === 0 || i === 30 ? 1.3 : 1), y: p[1], vis: 1 })));
    for (const r of rim) brush(ctx, r, 0.4, C.shade, 0.6, 0.8);
  }
}
