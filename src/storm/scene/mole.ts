/**
 * The mole (the harbor wall) and the lighthouse on its head. The mole is dressed stone: a wet, weeded lower face
 * in courses of big blocks, a paved walkway along the top with iron bollards (room for a skipper to stand), and a
 * parapet on the sea side capped with coping; the head is a round stone platform. The lighthouse is a tapering white
 * tower with two weathered red-oxide bands, a gallery with a rail and a glazed lantern under a copper cap. Painted once.
 */
import { Rand } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { LIGHTHOUSE, MOLE_WALK, QUAY_FRONT, QUAY_STEPS } from './geom';
import { dab, lift, pen, quad, shadePlane, wash, type Pt } from './art';
import { brush, mix, paintForm, speckle } from './boatInk';
import { brushBand, brushProfile, paintStone } from './paintkit';

const STONES = ['#8B9094', '#7D8388', '#948F86', '#A19B8E', '#858A8A', '#9A968C', '#767C82'];

/** one dressed block: a wash, a lit top edge, a shaded foot, a few grains, and (sometimes) a broken contour */
function stoneBlock(ctx: CanvasRenderingContext2D, poly: number[], color: string, rnd: Rand, wet: number): void {
  ctx.fillStyle = rgba(color, 0.9);
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.fillStyle = rgba(mix(color, '#2A3238', 0.5), 0.16 + 0.2 * wet);
  tracePoly(ctx, poly);
  ctx.fill();
  const x0 = Math.min(poly[0]!, poly[6]!);
  const x1 = Math.max(poly[2]!, poly[4]!);
  const yt = (poly[1]! + poly[3]!) / 2;
  const yb = (poly[5]! + poly[7]!) / 2;
  ctx.strokeStyle = rgba('#F4EDDC', 0.38 * (1 - wet * 0.6));
  ctx.lineWidth = Math.max(0.5, (yb - yt) * 0.1);
  ctx.beginPath();
  ctx.moveTo(x0 + 0.6, yt + 0.6);
  ctx.lineTo(x1 - 1, yt + 0.6);
  ctx.stroke();
  ctx.strokeStyle = rgba('#1E2630', 0.34);
  ctx.lineWidth = Math.max(0.5, (yb - yt) * 0.12);
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, yb - 0.4);
  ctx.lineTo(x1 - 0.5, yb - 0.4);
  ctx.stroke();
  speckle(ctx, rnd, x0, yt, x1 - x0, yb - yt, Math.round((x1 - x0) * (yb - yt) * 0.12), '#2A2A30', 0.3, '#F2EBDA', 0.35, 0.28);
  if (rnd.chance(0.7)) {
    ctx.strokeStyle = rgba('#2F2A22', 0.42);
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(poly[0]!, poly[1]!);
    ctx.lineTo(poly[6]!, poly[7]!);
    ctx.lineTo(poly[4]!, poly[5]!);
    ctx.stroke();
  }
}

/** the quay wall's stones: greys, with ochre and green-grey blocks among them */
const WALL_STONES = [...STONES, '#A8A084', '#8A9086', '#99907A', '#9C9A94'];

/**
 * The quay's sea wall seen from the sea (harbor frame), tall solid harbor masonry rising from the water to the quay's
 * top edge: dressed granite in irregular courses (bigger blocks toward the foot, each its own wash, a few through-stones
 * and pinnings), broad washes of ochre lichen, grey and green weed, damp streaks under the coping, a dark tide line and
 * a wet sheen at its foot with wrack and barnacles; then its coping, a flight of steps let into the face, iron ladders,
 * mooring rings, old tyre fenders and a culvert. The light is from the upper left. Painted once.
 */
export async function paintQuayWall(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>): Promise<void> {
  const x0 = QUAY_FRONT.x0 - 6;
  const x1 = QUAY_FRONT.headX;
  const top = (x: number): number => QUAY_FRONT.topY + 0.5 * Math.sin(x * 0.027) + 0.3 * Math.sin(x * 0.11 + 2);
  const foot = (x: number): number => QUAY_FRONT.waterY + 0.8 * Math.sin(x * 0.07) + 0.5 * Math.sin(x * 0.19 + 1);
  const poly = (f: (x: number) => number, g: (x: number) => number, a = x0, b = x1): number[] => {
    const p: number[] = [];
    for (let x = a; x <= b + 0.1; x += 4) p.push(x, f(x));
    for (let x = b; x >= a - 0.1; x -= 4) p.push(x, g(x));
    return p;
  };
  ctx.save();
  const face = poly(top, foot);
  wash(ctx, face, '#7E8486', 0.97, rnd, 2, 0.006);
  // 1. the courses: heights grow toward the foot; blocks of every length, the joints staggered, each block its own wash
  const courses = 7;
  const cum: number[] = [0];
  for (let c = 0; c < courses; c++) cum.push(cum[c]! + 1 + 0.1 * c + rnd.range(-0.12, 0.12));
  const frac = cum.map((v) => v / cum[courses]!);
  const yAt = (c: number, x: number): number => top(x) + (foot(x) - top(x)) * frac[c]! + 0.6 * Math.sin(x * 0.05 + c * 1.7);
  for (let c = 0; c < courses; c++) {
    const wet = Math.pow(c / (courses - 1), 1.3);
    const ch = (QUAY_FRONT.waterY - QUAY_FRONT.topY) * (frac[c + 1]! - frac[c]!);
    for (let x = x0 - rnd.range(0, 14); x < x1; ) {
      const bw = ch * rnd.range(1.7, 4.2);
      const a = Math.max(x, x0);
      const b = Math.min(x1, x + bw);
      if (b - a > 1.5) {
        const j = (): number => rnd.range(-0.5, 0.5);
        let col = rnd.pick(WALL_STONES);
        if (rnd.chance(0.22 * (1 - wet))) col = mix(col, '#B8A678', 0.3);
        if (rnd.chance(0.3 * wet)) col = mix(col, '#4F6A4A', 0.3);
        col = mix(col, '#3E5560', wet * 0.42);
        stoneBlock(ctx, [a + 0.35, yAt(c, a) + 0.35 + j(), b - 0.35, yAt(c, b) + 0.35 + j(), b - 0.35, yAt(c + 1, b) - 0.35 + j(), a + 0.35, yAt(c + 1, a) - 0.35 + j()], col, rnd, wet);
        // the drafted edge on the lit left, a shade on the right
        brush(ctx, [[a + 0.9, yAt(c, a) + 1.2], [a + 0.9, yAt(c + 1, a) - 1.2]], 0.5, '#F4EDDC', 0.2 * (1 - wet * 0.6), 0.6);
        brush(ctx, [[b - 0.9, yAt(c, b) + 1.2], [b - 0.9, yAt(c + 1, b) - 1.2]], 0.55, '#1E2630', 0.2, 0.6);
        // the course's joint casts a thin shade under the block above it
        brush(ctx, [[a + 0.5, yAt(c, a) + 0.4], [b - 0.5, yAt(c, b) + 0.4]], 0.7, '#1E2630', 0.28, 0.5);
        if (rnd.chance(0.12)) paintStone(ctx, a + (b - a) * rnd.range(0.3, 0.7), yAt(c + 1, a) - 0.6, rnd.range(0.9, 1.4), rnd, { alpha: 0.9 });
      }
      x += bw;
    }
    if (c % 3 === 2) await tick();
  }
  // 2. broad washes over the whole face: ochre lichen high up, grey drifts, green-grey low, damp streaks and lime under the coping
  ctx.save();
  tracePoly(ctx, face);
  ctx.clip();
  for (let i = 0; i < 26; i++) {
    const x = rnd.range(x0, x1);
    const u = Math.pow(rnd.next(), 1.3);
    dab(ctx, x, top(x) + 4 + u * 40, rnd.range(10, 30), rnd.range(3, 8), rnd.pick(['#B09A5C', '#A89458', '#9A8E64']), rnd.range(0.13, 0.21), rnd, 3, rnd.range(-0.06, 0.06));
  }
  for (let i = 0; i < 30; i++) {
    const x = rnd.range(x0, x1);
    dab(ctx, x, top(x) + rnd.range(8, 50), rnd.range(10, 34), rnd.range(2.5, 7), rnd.pick(['#6E7A7C', '#5E7260', '#56626A', '#8E908C']), rnd.range(0.1, 0.2), rnd, 3, rnd.range(-0.05, 0.05));
  }
  for (let x = x0 + rnd.range(0, 10); x < x1; x += rnd.range(14, 34)) {
    const L = rnd.range(8, 30);
    brush(ctx, [[x, top(x) + 3.6], [x + rnd.range(-1.2, 1.2), top(x) + 3.6 + L]], rnd.range(1.2, 3), '#2E3A3E', rnd.range(0.14, 0.26), 0.9);
    if (rnd.chance(0.3)) brush(ctx, [[x + 2, top(x) + 4], [x + 2.4, top(x) + 4 + rnd.range(5, 12)]], 1.1, '#ECE8DA', 0.32, 0.8);
  }
  // the sky's light falls on the upper face, the wall turns dark and cold toward the water
  const g = ctx.createLinearGradient(0, QUAY_FRONT.topY, 0, QUAY_FRONT.waterY);
  g.addColorStop(0, 'rgba(255,244,214,0.16)');
  g.addColorStop(0.35, 'rgba(255,244,214,0)');
  g.addColorStop(0.6, 'rgba(24,44,56,0.08)');
  g.addColorStop(1, 'rgba(18,38,50,0.4)');
  ctx.fillStyle = g;
  ctx.fillRect(x0, QUAY_FRONT.topY - 2, x1 - x0 + 2, QUAY_FRONT.waterY - QUAY_FRONT.topY + 8);
  ctx.restore();
  await tick();
  // 3. the tide: a dark band with a ragged top, wrack and green weed, trailing streamers, barnacles, a wet sheen above
  const tideTop = (x: number): number => foot(x) - 12 - 2.2 * Math.sin(x * 0.09) - 1.6 * Math.sin(x * 0.31 + 2);
  wash(ctx, poly(tideTop, (x) => foot(x) + 1.2), '#2C4450', 0.5, rnd, 2, 0.01);
  for (let x = x0; x < x1; x += rnd.range(3.5, 8)) {
    const y = foot(x) - rnd.range(0, 13);
    dab(ctx, x, y, rnd.range(4, 10), rnd.range(1.2, 2.6), rnd.pick(['#4F5A3A', '#5E6B3C', '#6B5A36', '#3F4F34', '#56703E']), 0.6, rnd, 3, rnd.range(-0.1, 0.1));
    if (rnd.chance(0.45)) brush(ctx, [[x, tideTop(x) + 1], [x + rnd.range(-1.5, 1.5), y], [x + rnd.range(-2, 2), foot(x) + rnd.range(0, 1.5)]], rnd.range(0.7, 1.4), rnd.pick(['#4A5636', '#3E5A3C', '#5A4A2E']), 0.4, 0.8);
  }
  for (let i = 0; i < 360; i++) {
    const x = rnd.range(x0, x1);
    ctx.fillStyle = rgba('#EDE8D8', rnd.range(0.3, 0.6));
    ctx.beginPath();
    ctx.arc(x, foot(x) - rnd.range(0.5, 15), rnd.range(0.25, 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let x = x0 + 6; x < x1; x += rnd.range(24, 60)) brush(ctx, [[x, tideTop(x) - 6], [x + rnd.range(14, 40), tideTop(x) - 5.4]], rnd.range(0.9, 1.6), '#CFD9D8', 0.2, 0.8);
  // its reflection in the water, dark, fading out with no edge
  const rg = ctx.createLinearGradient(0, QUAY_FRONT.waterY, 0, QUAY_FRONT.waterY + 9);
  rg.addColorStop(0, 'rgba(22,40,52,0.42)');
  rg.addColorStop(1, 'rgba(22,40,52,0)');
  ctx.fillStyle = rg;
  tracePoly(ctx, poly((x) => foot(x) - 1, () => QUAY_FRONT.waterY + 9));
  ctx.fill();
  ctx.restore();
  await wallFittings(ctx, rnd, tick, top, foot);
}

/** the quay wall's coping, parapet, ends, steps, ladders, rings, fenders and culvert */
async function wallFittings(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>, top: (x: number) => number, foot: (x: number) => number): Promise<void> {
  const x0 = QUAY_FRONT.x0 - 6;
  const x1 = QUAY_FRONT.headX;
  const S = QUAY_STEPS;
  ctx.save();
  // the two ends: the east one turns back along the basin in shadow, the west one catches the light
  paintForm(ctx, [x1, foot(x1) + 0.5, x1 + 5.5, foot(x1) - 5, x1 + 5.5, top(x1) - 3, x1, top(x1)], '#4C545A', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 12, ink: '#1E2228', inkA: 0.5, inkW: 0.4, shade: '#1A2026' });
  paintForm(ctx, [x0 + 6, foot(x0) + 0.5, x0 - 1, foot(x0) - 8, x0 - 1, top(x0) - 4, x0 + 6, top(x0)], '#9C988C', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 12, ink: '#2F2A22', inkA: 0.45, inkW: 0.4, light: '#E8E1D0' });
  // the parapet along the walk at the quay's near right: two courses under a lit cap, the piers at its ends a little higher
  const pa = MOLE_WALK.x0;
  const pb = MOLE_WALK.x1;
  for (let c = 0; c < 2; c++) {
    for (let x = pa - rnd.range(0, 6); x < pb; ) {
      const bw = rnd.range(8, 15);
      const a = Math.max(pa, x);
      const b = Math.min(pb, x + bw);
      if (b - a > 1.5) stoneBlock(ctx, [a + 0.3, top(a) - 6.5 + c * 3.25, b - 0.3, top(b) - 6.5 + c * 3.25, b - 0.3, top(b) - 3.25 + c * 3.25, a + 0.3, top(a) - 3.25 + c * 3.25], rnd.pick(STONES), rnd, 0);
      x += bw;
    }
  }
  const cap: Pt[] = [];
  for (let x = pa; x <= pb; x += 6) cap.push([x, top(x) - 7]);
  brushBand(ctx, cap, brushProfile(3.2, 0.05), '#D2CCBA', 0.95, rnd, { layers: 2, bristles: 2 });
  for (const px of [pa - 3, pb - 2]) paintForm(ctx, quad([px, top(px) - 9.5], [px + 5, top(px) - 9.5], [px + 5, top(px)], [px, top(px)]), '#A8A598', rnd, { alpha: 0.97, layers: 1, lite: true, speck: 4, ink: '#2F2A22', inkA: 0.5, inkW: 0.4, light: '#F4EEDC' });
  // the coping along the whole top: dressed blocks, each lit on top and chipped, a shadow under their lip
  for (let x = x0; x < x1; ) {
    const bw = rnd.range(12, 26);
    const b = Math.min(x1, x + bw);
    paintForm(ctx, [x + 0.3, top(x) - 1.6, b - 0.3, top(b) - 1.6, b - 0.3, top(b) + 3.4, x + 0.3, top(x) + 3.4], mix(rnd.pick(WALL_STONES), '#D2CCBA', 0.38), rnd, { alpha: 0.98, layers: 1, lite: true, speck: 3, ink: '#22262A', inkA: 0.45, inkW: 0.3, light: '#FBF6EA' });
    if (rnd.chance(0.25)) dab(ctx, x + rnd.range(1, bw - 1), top(x) + 1, 0.9, 0.7, '#5A5C5E', 0.55, rnd, 1);
    x = b;
  }
  const lip: Pt[] = [];
  for (let x = x0; x <= x1; x += 6) lip.push([x, top(x) + 3.6]);
  brushBand(ctx, lip, brushProfile(2.4, 0.05), '#1E242A', 0.42, rnd, { layers: 2 });
  const sh = ctx.createLinearGradient(0, QUAY_FRONT.topY + 3, 0, QUAY_FRONT.topY + 13);
  sh.addColorStop(0, 'rgba(20,26,34,0.3)');
  sh.addColorStop(1, 'rgba(20,26,34,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(x0, QUAY_FRONT.topY + 3, x1 - x0, 10);
  await tick();
  // the steps let into the face, cut down through the coping to the water: a dark notch, lit treads, shaded risers, an iron rail
  {
    const dy = (S.y1 - S.y0) / S.n;
    paintForm(ctx, [S.x - 2, S.y0 - 2.4, S.x + S.w + 2, S.y0 - 2.4, S.x + S.dx * S.n + S.w + 2, S.y1 + 0.6, S.x + S.dx * S.n - 2, S.y1 + 0.6], '#262E34', rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: '#12181C', inkA: 0.5, inkW: 0.5 });
    for (let i = 0; i < S.n; i++) {
      const sx = S.x + S.dx * i;
      const sy = S.y0 + dy * i;
      const wetU = i / (S.n - 1);
      paintForm(ctx, quad([sx, sy + 1.6], [sx + S.w, sy + 1.6], [sx + S.w, sy + dy], [sx, sy + dy]), mix('#7C8286', '#3E5460', wetU * 0.6), rnd, { alpha: 0.98, layers: 1, lite: true, speck: 3, ink: '#1E2228', inkA: 0.4, inkW: 0.3 });
      paintForm(ctx, quad([sx - 0.4, sy], [sx + S.w + 0.4, sy], [sx + S.w, sy + 1.9], [sx, sy + 1.9]), mix('#D8D2C0', '#7A9096', wetU * 0.5), rnd, { alpha: 0.98, layers: 1, lite: true, speck: 0, ink: '#2F2A22', inkA: 0.4, inkW: 0.25, light: '#FBF6EA' });
      if (i > 5) dab(ctx, sx + S.w * 0.5, sy + dy * 0.7, S.w * 0.4, 1.2, '#4F6A4A', 0.4, rnd, 2);
    }
    const rail = (dx: number): Pt => [S.x + S.w + 3 + dx * S.dx * S.n, S.y0 - 5 + dx * (S.y1 - S.y0 + 5)];
    brush(ctx, [rail(0), rail(1)], 1, '#22262A', 0.92, 0.9);
    brush(ctx, [[rail(0)[0] - 0.7, rail(0)[1]], [rail(1)[0] - 0.7, rail(1)[1]]], 0.35, '#8A949A', 0.5, 0.9);
    for (let i = 0; i <= 4; i++) brush(ctx, [rail(i / 4), [rail(i / 4)[0], rail(i / 4)[1] + 6.5]], 0.8, '#22262A', 0.85, 0.9);
  }
  // iron ladders, each a pair of stiles with rungs from above the coping to below the tide, rust at their brackets
  for (const lx of [1190, 1330]) {
    const yt = top(lx) - 6.5;
    const yb = foot(lx) + 1;
    for (const dx of [0, 6.4]) {
      brush(ctx, [[lx + dx + 1.1, yt + 1], [lx + dx + 1.1, yb]], 0.8, '#14181A', 0.3, 0.9);
      brush(ctx, [[lx + dx, yt], [lx + dx, yb]], 1.1, '#2A2C2E', 0.92, 0.95);
      brush(ctx, [[lx + dx - 0.4, yt + 2], [lx + dx - 0.4, yb - 2]], 0.3, '#9AA2A6', 0.45, 0.9);
    }
    for (let y = yt + 3.4; y < yb - 1; y += 3.6) brush(ctx, [[lx, y], [lx + 6.4, y]], 0.8, '#2A2C2E', 0.9, 0.5);
    for (const by of [top(lx) + 8, top(lx) + 30]) {
      dab(ctx, lx + 3.2, by + 5, 4, 7, '#8A4A2A', 0.2, rnd, 2);
      brush(ctx, [[lx - 1, by], [lx + 7.4, by]], 1.1, '#3A3230', 0.9, 0.9);
    }
  }
  await tick();
  // iron rings let into the face on their plates, rust running down from each
  for (const rx of [1128, 1250, 1378, 1456, 1540]) {
    const ry = top(rx) + 7;
    dab(ctx, rx + 0.4, ry + 9, 1.7, 7, '#8A4A2A', 0.2, rnd, 2);
    paintForm(ctx, quad([rx - 2.2, ry - 2.6], [rx + 2.2, ry - 2.6], [rx + 2.2, ry], [rx - 2.2, ry]), '#34383A', rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: '#14181A', inkA: 0.5, inkW: 0.3 });
    ctx.strokeStyle = rgba('#2A2C2E', 0.95);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(rx, ry + 3.4, 2.4, 3.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba('#B8C0C4', 0.5);
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.arc(rx, ry + 3.4, 2.4, Math.PI * 1.05, Math.PI * 1.55);
    ctx.stroke();
    dab(ctx, rx + 2.6, ry + 4.4, 2, 3.6, '#161C20', 0.3, rnd, 2);
  }
  // old tyres hung as fenders on their ropes, singly and in pairs, throwing a shade down the face to the right
  for (const [tx, n] of [[1166, 2], [1402, 1], [1498, 1]] as [number, number][]) {
    for (let k = 0; k < n; k++) {
      const cx = tx + k * 13;
      const cy = top(cx) + 10 + k * 1.6;
      dab(ctx, cx + 4.5, cy + 3, 7, 6, '#10181E', 0.32, rnd, 3);
      brush(ctx, [[cx - 1, top(cx) + 2], [cx - 0.6, cy - 4]], 0.9, '#5A4A32', 0.95, 0.9);
      ctx.fillStyle = rgba('#1C1E20', 0.97);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 7, 5.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba('#2C363C', 0.95);
      ctx.beginPath();
      ctx.ellipse(cx + 0.4, cy + 0.2, 3.4, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#7A8288', 0.6);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 6.2, Math.PI * 1.05, Math.PI * 1.6);
      ctx.stroke();
      brush(ctx, [[cx - 4, cy + 4.2], [cx + 3, cy + 4.6]], 0.7, '#8A9CA2', 0.3, 0.8);
    }
  }
  // the culvert: a stone-ringed arch, its mouth dark, a green-slimed trail running down to the tide
  {
    const cx = 1218;
    const cy = foot(cx) - 22;
    const arch: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI;
      arch.push(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9);
    }
    arch.push(cx + 9, cy + 7, cx - 9, cy + 7);
    paintForm(ctx, arch, '#9A968C', rnd, { alpha: 0.98, layers: 2, lite: true, speck: 6, ink: '#22262A', inkA: 0.55, inkW: 0.5, light: '#E8E1D0' });
    const mouth: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI;
      mouth.push(cx + Math.cos(a) * 6.2, cy + 1 + Math.sin(a) * 6.4);
    }
    mouth.push(cx + 6.2, cy + 7, cx - 6.2, cy + 7);
    ctx.fillStyle = rgba('#0E1418', 0.94);
    tracePoly(ctx, mouth);
    ctx.fill();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + ((i + 0.5) / 9) * Math.PI;
      brush(ctx, [[cx + Math.cos(a) * 6.4, cy + 1 + Math.sin(a) * 6.6], [cx + Math.cos(a) * 9, cy + Math.sin(a) * 9]], 0.45, '#2A2A2C', 0.7, 0.9);
    }
    dab(ctx, cx + 1, cy + 12, 5, 9, '#4F6A4A', 0.3, rnd, 3);
    brush(ctx, [[cx - 1, cy + 7], [cx - 1.4, foot(cx) - 12]], 0.8, '#B4C4C4', 0.38, 0.9);
    brush(ctx, [[cx + 2, cy + 7], [cx + 3, foot(cx) - 12]], 1.6, '#3E5A3C', 0.3, 0.9);
  }
  // boulders at the west corner where the wall meets the spur's rocks, hiding the join
  for (let i = 0; i < 12; i++) paintStone(ctx, x0 - 8 + rnd.range(-12, 10), foot(x0) + rnd.range(-12, 1), rnd.range(4, 8), rnd, { alpha: 0.96 });
  ctx.restore();
}

/**
 * The quay's sea wall as it is seen from the sea (harbor frame): a low parapet along its top, capped, then the face in
 * courses of big dressed blocks down into the water, darker, wetter and weeded toward the foot, with iron rings and a
 * ladder; at its east end the quay's head, a round platform under the lighthouse, standing a little proud of the line;
 * at its west end the corner where it turns along the quay's side. Painted once.
 */
export async function paintMole(ctx: CanvasRenderingContext2D, rnd: Rand, tick: () => Promise<void>): Promise<void> {
  const x0 = QUAY_FRONT.headX - 2;
  // (the wall runs on past the quay's head as the breakwater, out to the light's round head)
  const x1 = LIGHTHOUSE.x - 18;
  const yb = (x: number): number => QUAY_FRONT.waterY + 0.8 * Math.sin(x * 0.07) + 0.5 * Math.sin(x * 0.19 + 1);
  const yc = (x: number): number => QUAY_FRONT.copeY + 0.4 * Math.sin(x * 0.031);
  const yp = (x: number): number => yc(x) - 6.5;
  const poly = (f: (x: number) => number, g: (x: number) => number, a: number, b: number): number[] => {
    const p: number[] = [];
    for (let x = a; x <= b + 0.1; x += 4) p.push(x, f(x));
    for (let x = b; x >= a - 0.1; x -= 4) p.push(x, g(x));
    return p;
  };
  await paintQuayWall(ctx, rnd, tick);
  ctx.save();
  // 1. the parapet: two courses of blocks under a lit coping
  const parapet = poly(yp, yc, x0, x1);
  wash(ctx, parapet, '#A8A598', 0.9, rnd, 2, 0.01);
  for (let c = 0; c < 2; c++) {
    const off = rnd.range(0, 8);
    for (let x = x0 - off; x < x1; ) {
      const bw = rnd.range(7, 13);
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + bw);
      if (b - a > 1.5) {
        const ya = (xx: number) => yp(xx) + ((yc(xx) - yp(xx)) * c) / 2;
        const yb2 = (xx: number) => yp(xx) + ((yc(xx) - yp(xx)) * (c + 1)) / 2;
        stoneBlock(ctx, [a + 0.3, ya(a) + 0.3, b - 0.3, ya(b) + 0.3, b - 0.3, yb2(b) - 0.3, a + 0.3, yb2(a) - 0.3], rnd.pick(STONES), rnd, 0);
      }
      x += bw;
    }
  }
  await tick();
  // 2. the face in courses of large blocks, darker and wetter toward the water
  const face = poly(yc, yb, x0, x1);
  wash(ctx, face, '#7E8486', 0.95, rnd, 2, 0.008);
  const courses = 3;
  for (let c = 0; c < courses; c++) {
    const wet = c / (courses - 1);
    const off = rnd.range(0, 10);
    for (let x = x0 - off; x < x1; ) {
      const bw = rnd.range(10, 20);
      const a = Math.max(x, x0);
      const b = Math.min(x1, x + bw);
      if (b - a > 1.5) {
        const ya = (xx: number) => yc(xx) + ((yb(xx) - yc(xx)) * c) / courses;
        const yb2 = (xx: number) => yc(xx) + ((yb(xx) - yc(xx)) * (c + 1)) / courses;
        stoneBlock(ctx, [a + 0.35, ya(a) + 0.35, b - 0.35, ya(b) + 0.35, b - 0.35, yb2(b) - 0.35, a + 0.35, yb2(a) - 0.35], mix(rnd.pick(STONES), '#3E5560', wet * 0.4), rnd, wet);
      }
      x += bw;
    }
  }
  await tick();
  // wet and weed: a dark band at the waterline, barnacles, trailing weed, streaks of damp
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = rgba('#2C4450', 0.55);
  tracePoly(ctx, poly((x) => yb(x) - 5, (x) => yb(x) + 1.2, x0, x1));
  ctx.fill();
  ctx.globalAlpha = 1;
  for (let x = x0; x < x1; x += rnd.range(5, 12)) {
    dab(ctx, x, yb(x) - 1.1, rnd.range(4, 10), rnd.range(1.2, 2.4), rnd.pick(['#4F5A3A', '#5E6B3C', '#6B5A36', '#3F4F34']), 0.6, rnd, 3, rnd.range(-0.1, 0.1));
    if (rnd.chance(0.5)) brush(ctx, [[x, yc(x) + 2], [x + rnd.range(-1, 1), yb(x) - 5], [x + rnd.range(-1.5, 1.5), yb(x)]], 0.9, '#4A5636', 0.35, 0.8);
  }
  for (let i = 0; i < 220; i++) {
    const x = rnd.range(x0, x1);
    ctx.fillStyle = rgba('#EDE8D8', 0.5);
    ctx.beginPath();
    ctx.arc(x, yb(x) - rnd.range(0.5, 6), rnd.range(0.3, 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // the lit coping, and the shadow where the face turns under it
  for (const [f, w, col] of [
    [yp, 2.4, '#D2CCBA'],
    [yc, 1.6, '#BDB7A6'],
  ] as [(x: number) => number, number, string][]) {
    const line: Pt[] = [];
    for (let x = x0; x <= x1; x += 6) line.push([x, f(x)]);
    brushBand(ctx, line, brushProfile(w * 1.6, 0.05), col, 0.92, rnd, { layers: 2, bristles: 2 });
    pen(ctx, line.map(([a, b]) => [a, b - w * 0.7] as Pt), rnd, { alpha: 0.45, w: 0.5, dash: [6, 16], gap: [0.5, 2] });
  }
  const under: Pt[] = [];
  for (let x = x0; x <= x1; x += 6) under.push([x, yc(x) + 1.4]);
  brushBand(ctx, under, brushProfile(2, 0.05), '#2A3038', 0.32, rnd, { layers: 2 });
  // iron rings in the face, and a ladder down to the water
  for (let x = x0 + 50; x < x1 - 60; x += rnd.range(90, 140)) {
    ctx.strokeStyle = rgba('#2A2C2E', 0.8);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(x, yc(x) + 5, 2, 0, Math.PI * 2);
    ctx.stroke();
    dab(ctx, x + 0.5, yc(x) + 9, 1.4, 4, '#8A4A2A', 0.18, rnd, 2);
  }
  {
    const lx = 1690;
    for (const dx of [0, 6]) brush(ctx, [[lx + dx, yp(lx) - 1], [lx + dx, yb(lx) + 1]], 1, '#2A2C2E', 0.85, 0.95);
    for (let y = yp(lx) + 2; y < yb(lx); y += 3.2) brush(ctx, [[lx, y], [lx + 6, y]], 0.7, '#2A2C2E', 0.8, 0.5);
    dab(ctx, lx + 3, yc(lx) + 8, 3, 6, '#8A4A2A', 0.18, rnd, 2);
  }
  // 3. the quay's head: a round platform under the lighthouse, a little proud of the wall
  const hx = LIGHTHOUSE.x;
  const head: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI + (i / 24) * Math.PI;
    head.push(hx + Math.cos(a) * 26, LIGHTHOUSE.baseY + 1 + Math.sin(a) * 4);
  }
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    head.push(hx + Math.cos(a) * 27, yb(hx) + 2 + Math.sin(a) * 2.5);
  }
  paintForm(ctx, head, '#8E9094', rnd, { alpha: 0.97, layers: 3, grain: 0, speck: 40, ink: '#2F2A22', inkA: 0.5, inkW: 0.45, light: '#E8E1D0' });
  for (let c = 0; c < 3; c++) {
    const ya = LIGHTHOUSE.baseY + 3 + c * 5;
    for (let a = -1; a < 1; a += rnd.range(0.12, 0.2)) {
      const px = hx + a * 25;
      stoneBlock(ctx, [px - 3, ya, px + 3, ya, px + 3, ya + 4.6, px - 3, ya + 4.6], mix(rnd.pick(STONES), '#3E5560', c * 0.22), rnd, c * 0.3);
    }
  }
  brush(ctx, [[hx - 26, LIGHTHOUSE.baseY + 1.5], [hx + 26, LIGHTHOUSE.baseY + 1.5]], 1.8, '#D2CCBA', 0.85, 0.3);
  ctx.restore();
}

/** the lighthouse: a tapering tower with bands, gallery and lantern; the lantern's glass is painted to glow */
export function paintLighthouse(ctx: CanvasRenderingContext2D, rnd: Rand, at: { x: number; baseY: number; height: number; baseW: number } = LIGHTHOUSE): { lampX: number; lampY: number } {
  const { x, baseY, height, baseW } = at;
  const topY = baseY - height;
  const bw = baseW / 2;
  const tw = bw * 0.62;
  ctx.save();
  // the stone plinth
  const plinth = quad([x - bw - 4, baseY], [x + bw + 4, baseY], [x + bw + 2, baseY - 12], [x - bw - 2, baseY - 12]);
  paintForm(ctx, plinth, '#8B8E90', rnd, { alpha: 0.96, layers: 3, speck: 30, ink: '#2F2A22', inkA: 0.55, inkW: 0.5 });
  pen(ctx, [[x - bw - 3, baseY - 6], [x + bw + 3, baseY - 6]], rnd, { alpha: 0.35, w: 0.4 });
  // the tower
  const yTower = baseY - 12;
  const tower = quad([x - bw, yTower], [x + bw, yTower], [x + tw, topY + 16], [x - tw, topY + 16]);
  paintForm(ctx, tower, '#EDE7D7', rnd, { alpha: 0.97, layers: 3, grain: 0, speck: 70, ink: '#2F2A22', inkA: 0.6, inkW: 0.55, light: '#FFFFF4', shade: '#6B7080', lightA: 0.3, shadeA: 0.32 });
  ctx.save();
  tracePoly(ctx, tower);
  ctx.clip();
  const xAt = (y: number, side: number): number => x + side * (tw + ((bw - tw) * (y - (topY + 16))) / (yTower - (topY + 16)));
  // two weathered red-oxide bands with a curved lower edge (the tower is a cylinder)
  const bands: [number, number][] = [
    [0.3, 0.52],
    [0.68, 0.86],
  ];
  for (const [a, b] of bands) {
    const y0 = topY + 16 + (yTower - topY - 16) * a;
    const y1 = topY + 16 + (yTower - topY - 16) * b;
    const p: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const xx = xAt(y0, -1) + (xAt(y0, 1) - xAt(y0, -1)) * t;
      p.push(xx, y0 + Math.sin(Math.PI * t) * 2.4);
    }
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      const xx = xAt(y1, -1) + (xAt(y1, 1) - xAt(y1, -1)) * t;
      p.push(xx, y1 + Math.sin(Math.PI * t) * 2.8);
    }
    wash(ctx, p, '#B04F38', 0.9, rnd, 4, 0.01);
    dab(ctx, x - 3, (y0 + y1) / 2, 4, (y1 - y0) * 0.4, '#D8836A', 0.3, rnd, 2);
  }
  // the cylinder's shade: light on the left, deep on the right, a bounce of cold light at the edge
  const g = ctx.createLinearGradient(x - bw, 0, x + bw, 0);
  g.addColorStop(0, rgba('#FFF8E4', 0.3));
  g.addColorStop(0.35, rgba('#FFF8E4', 0));
  g.addColorStop(0.7, rgba('#4A5060', 0.2));
  g.addColorStop(0.95, rgba('#2A3040', 0.4));
  g.addColorStop(1, rgba('#6F8590', 0.2));
  ctx.fillStyle = g;
  ctx.fillRect(x - bw - 1, topY, bw * 2 + 2, height);
  // streaks of weather running down from the gallery, damp at the foot
  for (let i = 0; i < 9; i++) {
    const sx = x + rnd.range(-tw, tw);
    brush(ctx, [[sx, topY + 18], [sx + rnd.range(-1, 1), topY + 18 + rnd.range(20, 70)]], rnd.range(0.7, 1.6), '#6E6A5A', 0.16, 0.9);
  }
  dab(ctx, x, yTower - 3, bw * 0.9, 4, '#4A5450', 0.3, rnd, 3);
  ctx.restore();
  // door and the slit windows
  paintForm(ctx, [x - 3, yTower, x - 3, yTower - 8, x, yTower - 11, x + 3, yTower - 8, x + 3, yTower], '#3B4C5A', rnd, { alpha: 0.95, layers: 2, ink: '#1C1A18', inkA: 0.55, inkW: 0.35, speck: 0 });
  for (const f of [0.22, 0.45, 0.72]) {
    const wy = topY + 16 + (yTower - topY - 16) * f;
    paintForm(ctx, [x - 1.2, wy, x + 1.2, wy, x + 1.2, wy + 6, x - 1.2, wy + 6], '#26323E', rnd, { alpha: 0.95, layers: 1, ink: '#1C1A18', inkA: 0.45, inkW: 0.3, speck: 0, ink0: false });
  }
  // the gallery: a deck, a rail of posts, and a handrail
  const gw = tw + 5;
  paintForm(ctx, quad([x - gw, topY + 16], [x + gw, topY + 16], [x + gw - 1, topY + 20], [x - gw + 1, topY + 20]), '#4C5058', rnd, { alpha: 0.97, layers: 2, ink: '#1C1A18', inkA: 0.6, inkW: 0.4, speck: 0 });
  ctx.strokeStyle = rgba('#272A30', 0.85);
  ctx.lineWidth = 0.55;
  for (let i = 0; i <= 10; i++) {
    const px = x - gw + 1 + ((gw * 2 - 2) * i) / 10;
    ctx.beginPath();
    ctx.moveTo(px, topY + 16);
    ctx.lineTo(px, topY + 10);
    ctx.stroke();
  }
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(x - gw + 1, topY + 10);
  ctx.lineTo(x + gw - 1, topY + 10);
  ctx.stroke();
  // the lantern: glass with a warm glow, dark astragals, a copper roof with a finial
  const lw = tw * 0.9;
  const lantern = quad([x - lw, topY + 10], [x + lw, topY + 10], [x + lw, topY - 4], [x - lw, topY - 4]);
  paintForm(ctx, lantern, '#E8C77A', rnd, { alpha: 0.95, layers: 2, light: '#FFF2C0', shade: '#8A6A3A', ink: '#1C1A18', inkA: 0.55, inkW: 0.4, speck: 0 });
  ctx.strokeStyle = rgba('#2A2620', 0.8);
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x - lw + (lw * 2 * i) / 4, topY + 10);
    ctx.lineTo(x - lw + (lw * 2 * i) / 4, topY - 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - lw, topY + 3);
  ctx.lineTo(x + lw, topY + 3);
  ctx.stroke();
  const cap = [x - lw - 2, topY - 4, x + lw + 2, topY - 4, x + 1, topY - 17, x - 1, topY - 17];
  paintForm(ctx, cap, '#6D8C80', rnd, { alpha: 0.96, layers: 3, light: '#B5D2C4', shade: '#2A4038', ink: '#1C1A18', inkA: 0.6, inkW: 0.45, speck: 12 });
  ctx.fillStyle = '#2A2C2E';
  ctx.beginPath();
  ctx.arc(x, topY - 19, 1.4, 0, Math.PI * 2);
  ctx.fill();
  brush(ctx, [[x, topY - 19], [x, topY - 25]], 0.7, '#2A2C2E', 0.9, 0.9);
  lift(ctx, [[x - tw * 0.55, yTower - 8], [x - tw * 0.4, topY + 22]], 1.4, 0.4);
  shadePlane(ctx, quad([x - gw, topY + 16], [x + gw, topY + 16], [x + gw, topY + 20], [x - gw, topY + 20]), '#FFF', '#000', 0.05, 0.1);
  ctx.restore();
  return { lampX: x, lampY: topY + 3 };
}
