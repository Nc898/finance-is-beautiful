/**
 * The town's working buildings: what turns a row of houses into a fishing town. Each is a building of the town
 * (buildings.ts paints its walls, roof and upper floors) with its trade stated on top, in the same hand: shopfronts with
 * painted fascias (invented names, short, in a plain painted serif), awnings, window displays and the things set out on
 * the pavement; the harbormaster's office with its flag; the inn; the smithy with its forge glowing in the doorway;
 * the schoolhouse. And three that are their own buildings: the fish market's open shed on the harbor front, the parish
 * church with its tower over a walled churchyard, and the lifeboat station at the foot of the headland with its
 * slipway down into the water behind the mole.
 */
import { t } from '../../i18n';
import { Rand, clamp } from '../../scene/prng';
import { rgba, tracePoly } from '../../scene/watercolor';
import { dab, pen, quad, type Pt } from './art';
import { brush, mix, paintForm } from './boatInk';
import { INK, SH, stonework, type BOut, type Bldg } from './buildings';

export type Trade = 'pub' | 'inn' | 'fishmonger' | 'bakery' | 'grocer' | 'chandler' | 'post' | 'harbor' | 'smithy' | 'school' | 'market';

/** the names painted on the fascias (invented: no real firms) */
export const SIGNS: Record<Trade, string> = {
  pub: t`The Ship`,
  inn: t`The Anchor`,
  fishmonger: t`Penrose Fish`,
  bakery: t`Tonkin Bakery`,
  grocer: t`Trevail Stores`,
  chandler: t`Laity Chandler`,
  post: t`Post Office`,
  harbor: t`Harbour Office`,
  smithy: t`Rowe Smithy`,
  school: t`School 1878`,
  market: t`Fish Market`,
};

/** the colours a trade paints its front */
const FASCIA: Record<Trade, string> = {
  pub: '#2F3E36',
  inn: '#4A2E2A',
  fishmonger: '#2F4E66',
  bakery: '#6A3A2A',
  grocer: '#2E4A34',
  chandler: '#1E2A3A',
  post: '#8E2A24',
  harbor: '#2A3440',
  smithy: '#3A3430',
  school: '#B8B2A2',
  market: '#2A3A44',
};

/** painted lettering, centred in a box, squeezed to fit its width; cream on dark, or dark on a light stone */
export function letters(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, h: number, color: string): void {
  ctx.save();
  ctx.font = `600 ${h}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width || 1;
  const k = Math.min(1, maxW / w);
  ctx.translate(cx, cy);
  ctx.scale(k, 1);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.92;
  ctx.fillText(text, 0, h * 0.04);
  ctx.restore();
}

/** a fascia board with a moulding and the trade's name on it */
function fascia(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number, col: string, text: string, rnd: Rand, haze: number): void {
  const c = mix(col, '#C7CCC6', haze);
  paintForm(ctx, quad([x0, y], [x1, y], [x1, y + h], [x0, y + h]), c, rnd, { alpha: 0.96, layers: 1, lite: true, speck: 2, ink: INK, inkA: 0.55, inkW: 0.22 });
  brush(ctx, [[x0 - 0.3, y], [x1 + 0.3, y]], 0.5, mix(c, '#F0E8D4', 0.5), 0.9, 0.1);
  const light = col === FASCIA.school ? '#3A3028' : '#F0E6C8';
  letters(ctx, text, (x0 + x1) / 2, y + h * 0.52, (x1 - x0) * 0.9, h * 0.68, light);
}

/** a canvas awning pulled out over a shop window: stripes, a scalloped valance, its shadow on the glass */
function awning(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, cols: [string, string], haze: number): void {
  const d = 3.2;
  const poly = [x0 - 0.4, y, x1 + 0.4, y, x1 + 1.4, y + d, x0 - 1.4, y + d];
  ctx.fillStyle = rgba('#20242A', 0.35);
  ctx.fillRect(x0, y + d, x1 - x0, 2.2);
  ctx.save();
  tracePoly(ctx, poly);
  ctx.clip();
  const sw = 1.1;
  for (let x = x0 - 2, i = 0; x < x1 + 2; x += sw, i++) {
    ctx.fillStyle = rgba(mix(cols[i % 2]!, '#C7CCC6', haze), 0.95);
    ctx.beginPath();
    ctx.moveTo(x + (x - (x0 + x1) / 2) * 0, y);
    ctx.lineTo(x + sw, y);
    ctx.lineTo(x + sw + ((x + sw - (x0 + x1) / 2) / ((x1 - x0) / 2)) * 1, y + d);
    ctx.lineTo(x + ((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) * 1, y + d);
    ctx.closePath();
    ctx.fill();
  }
  // the light on its upper slope, the shade toward the valance
  const g = ctx.createLinearGradient(0, y, 0, y + d);
  g.addColorStop(0, 'rgba(255,248,226,0.25)');
  g.addColorStop(1, 'rgba(40,40,50,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(x0 - 2, y, x1 - x0 + 4, d);
  ctx.restore();
  // the valance: a run of scallops
  ctx.fillStyle = rgba(mix(cols[0], '#C7CCC6', haze), 0.95);
  for (let x = x0 - 1.4; x < x1 + 1.2; x += 1.1) {
    ctx.beginPath();
    ctx.arc(x + 0.55, y + d, 0.55, 0, Math.PI);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(INK, 0.45);
  ctx.lineWidth = 0.2;
  tracePoly(ctx, poly);
  ctx.stroke();
}

/**
 * The trade stated on a building already painted by paintBldg (called inside its transform: local units, origin at
 * the bottom centre of the front, the front from -W/2 to W/2 and up to -H)
 */
export function decorate(ctx: CanvasRenderingContext2D, b: Bldg & { trade?: Trade }, rnd: Rand, out: BOut, H: number): void {
  const t = b.trade;
  if (!t) return;
  const W = b.W;
  const xl = -W / 2;
  const xr = W / 2;
  const hz = b.haze;
  const sx0 = xl + 2;
  const nb = Math.max(2, Math.round(W / (b.kind === 'cottage' ? 12 : 10.5)));
  const sx1 = xr - W / nb - 1;
  switch (t) {
    case 'fishmonger':
    case 'bakery':
    case 'grocer':
    case 'chandler':
    case 'post': {
      // the fascia over the shop window (taller than the plain one, with the name), then what is in the window
      fascia(ctx, sx0 - 0.8, xr - 0.8, -SH + 0.2, 3.1, FASCIA[t], SIGNS[t], rnd, hz);
      const wy = -SH + 3.6;
      const wh = 6.2;
      if (t === 'fishmonger') {
        // the marble slab inside the window: fish laid out on ice, a crab, a lemon or two
        ctx.fillStyle = rgba('#E8ECEA', 0.92);
        ctx.fillRect(sx0 + 0.4, wy + wh - 2.2, sx1 - sx0 - 0.8, 1.6);
        for (let x = sx0 + 1; x < sx1 - 1.5; x += 1.4) dab(ctx, x, wy + wh - 2.4, 0.8, 0.3, rnd.pick(['#9FB0B6', '#C8D2D4', '#7E9298']), 0.95, rnd, 1, rnd.range(-0.3, 0.3));
        dab(ctx, sx1 - 2.5, wy + wh - 2.6, 0.7, 0.45, '#C0503A', 0.95, rnd, 1);
        awning(ctx, sx0 - 0.4, sx1 + 0.4, wy - 0.3, ['#E8E4D8', '#3A6A86'], hz);
      } else if (t === 'bakery') {
        // loaves on two shelves, a cake stand
        for (const sy of [wy + 2.6, wy + 5]) {
          brush(ctx, [[sx0 + 0.6, sy + 0.5], [sx1 - 0.6, sy + 0.5]], 0.3, '#5A4030', 0.8, 0.1);
          for (let x = sx0 + 1.2; x < sx1 - 1; x += 1.5) dab(ctx, x, sy, 0.7, 0.45, rnd.pick(['#C8904A', '#B87A3A', '#D8A860']), 0.95, rnd, 1);
        }
      } else if (t === 'grocer') {
        for (let x = sx0 + 1; x < sx1 - 1; x += 1.2) dab(ctx, x, wy + wh - 1.4 - rnd.range(0, 2.4), 0.45, 0.6, rnd.pick(['#C0503A', '#E2B23E', '#4C7A48', '#E8E2D2', '#3A5A7A']), 0.9, rnd, 1);
        awning(ctx, sx0 - 0.4, sx1 + 0.4, wy - 0.3, ['#E8E2C8', '#3E6A48'], hz);
      } else if (t === 'chandler') {
        // coils of rope hung in the window, oilskins, a ship's lamp
        for (let k = 0; k < 2; k++) {
          const rx = 1.1 - k * 0.25;
          ctx.strokeStyle = rgba(k ? '#8A7450' : '#B8A070', 0.9);
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.ellipse(sx0 + 2.2 + k * 3.2, wy + 2.8 + k * 0.6, rx, rx * 0.7, 0.2, 0, Math.PI * 2);
          ctx.stroke();
          brush(ctx, [[sx0 + 2.2 + k * 3.2, wy + 1.2], [sx0 + 2.2 + k * 3.2, wy + 2]], 0.25, '#3A3028', 0.8, 0.2);
        }
        ctx.fillStyle = rgba('#E8C23A', 0.95);
        ctx.fillRect(sx1 - 3.4, wy + 1.2, 1.6, 3.4);
        dab(ctx, sx1 - 1.2, wy + 4.4, 0.5, 0.7, '#B4583F', 0.95, rnd, 1);
      } else {
        // the post office: posters in the window
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = rgba(rnd.pick(['#E8E0C8', '#D8B860', '#B8CCD8']), 0.9);
          ctx.fillRect(sx0 + 1 + k * ((sx1 - sx0 - 2) / 3), wy + 1.6 + rnd.range(0, 1), (sx1 - sx0 - 4) / 3, 2.4);
        }
      }
      break;
    }
    case 'pub':
    case 'inn': {
      fascia(ctx, xl + 0.6, xr - 0.6, -SH + 0.1, 2.8, FASCIA[t], SIGNS[t], rnd, hz);
      break;
    }
    case 'harbor': {
      // a board over the door, a notice board by it, a flagstaff from the gable with the harbor's pennant
      fascia(ctx, xl + W * 0.5, xr - 0.8, -SH + 0.4, 2.6, FASCIA[t], SIGNS[t], rnd, hz);
      paintForm(ctx, quad([xr - 6, -6.8], [xr - 2, -6.8], [xr - 2, -3.6], [xr - 6, -3.6]), '#3A3028', rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.2 });
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = rgba('#EAE4D2', 0.9);
        ctx.fillRect(xr - 5.6 + k * 1.2, -6.4 + (k % 2) * 0.4, 0.9, 1.2);
      }
      brush(ctx, [[xl + 2, -H - 2], [xl + 2.4, -H - 22]], 0.5, '#E8E2D2', 0.95, 0.9);
      brush(ctx, [[xl + 2.4, -H - 21.6], [xl + 7.5, -H - 20.4], [xl + 2.4, -H - 19.2]], 1.1, '#3A5A8A', 0.9, 0.5);
      break;
    }
    case 'smithy': {
      // the forge doorway: wide double doors standing open on a dark interior, the fire glowing at the back
      const dw = Math.min(14, W * 0.5);
      const dh = 9.4;
      const dx = -dw / 2;
      ctx.fillStyle = rgba('#1A1412', 0.97);
      ctx.beginPath();
      ctx.moveTo(dx, 0);
      ctx.lineTo(dx, -dh + dw * 0.18);
      ctx.quadraticCurveTo(0, -dh - dw * 0.12, dx + dw, -dh + dw * 0.18);
      ctx.lineTo(dx + dw, 0);
      ctx.closePath();
      ctx.fill();
      const g = ctx.createRadialGradient(dx + dw * 0.35, -3, 0, dx + dw * 0.35, -3, dw * 0.45);
      g.addColorStop(0, 'rgba(255,170,80,0.95)');
      g.addColorStop(0.4, 'rgba(200,90,40,0.5)');
      g.addColorStop(1, 'rgba(120,40,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(dx, -dh, dw, dh);
      // the anvil's dark shape against the glow, and the open door leaves
      ctx.fillStyle = '#141010';
      ctx.fillRect(dx + dw * 0.55, -2.6, 2.4, 0.9);
      ctx.fillRect(dx + dw * 0.62, -1.7, 1, 1.7);
      for (const side of [-1, 1]) {
        const ex = side < 0 ? dx : dx + dw;
        paintForm(ctx, quad([ex, 0], [ex + side * 2.6, 0.4], [ex + side * 2.6, -dh + 1.2], [ex, -dh + dw * 0.18]), mix(b.door, '#3A3028', 0.4), rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.2, grain: 2 });
      }
      out.panes.push({ x: b.x + (dx + dw * 0.2) * b.s, y: b.y - 5 * b.s, w: dw * 0.4 * b.s, h: 4 * b.s, thr: 0.05 });
      fascia(ctx, dx - 1, dx + dw + 1, -dh - 3.6, 2.4, FASCIA[t], SIGNS[t], rnd, hz);
      // a cart wheel leaning on the wall
      ctx.strokeStyle = rgba('#3A2A1E', 0.9);
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.ellipse(xr - 3.6, -3.4, 2.4, 3.2, 0.15, 0, Math.PI * 2);
      ctx.stroke();
      for (let a = 0; a < Math.PI; a += Math.PI / 4) {
        ctx.beginPath();
        ctx.moveTo(xr - 3.6 + Math.cos(a) * 2.3, -3.4 + Math.sin(a) * 3.1);
        ctx.lineTo(xr - 3.6 - Math.cos(a) * 2.3, -3.4 - Math.sin(a) * 3.1);
        ctx.stroke();
      }
      break;
    }
    case 'school': {
      letters(ctx, SIGNS.school, 0, -H + 1.2, 4.6, 1.3, '#3A3028');
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ the fish market */

/**
 * The fish market on the harbor front: an open-sided shed under a long low roof on timber posts, its board along the
 * eaves; inside in the shade the auction's stacked boxes, a slab of fish, the auctioneer's tally board and a lamp.
 */
export function paintMarket(ctx: CanvasRenderingContext2D, b: Bldg, rnd: Rand, out: BOut, hp: Pt[]): void {
  const W = b.W;
  const xl = -W / 2;
  const xr = W / 2;
  const H = 13;
  const hz = b.haze;
  const roof = mix('#5E6670', '#C7CCC6', hz);
  // the back of the shed and its floor, in shade
  paintForm(ctx, quad([xl + 1, 0], [xr - 1, 0], [xr - 1, -H], [xl + 1, -H]), mix('#3A3632', '#C7CCC6', hz * 0.5), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 10, ink: INK, inkA: 0.4, inkW: 0.3 });
  ctx.fillStyle = rgba('#5A5650', 0.9);
  ctx.fillRect(xl + 1, -2.4, W - 2, 2.4);
  // the lamp hung from the tie beam (lit as it darkens), and its light on the back wall
  out.panes.push({ x: b.x - 1 * b.s, y: b.y - (H - 3.2) * b.s, w: 2 * b.s, h: 1.6 * b.s, thr: 0.2 });
  dab(ctx, 0, -H + 4, 4, 2.6, '#8A7A5A', 0.35, rnd, 2);
  ctx.fillStyle = '#E8C77A';
  ctx.fillRect(-1, -H + 3.2, 2, 1.6);
  // the boxes stacked for the auction and a slab of fish
  for (let k = 0; k < 6; k++) {
    const bx = xl + 3 + k * ((W - 8) / 6);
    for (let r = 0; r < 1 + (k % 3); r++) {
      paintForm(ctx, quad([bx, -0.4 - r * 2.2], [bx + 4.2, -0.4 - r * 2.2], [bx + 4.2, -2.4 - r * 2.2], [bx, -2.4 - r * 2.2]), rnd.pick(['#C9A877', '#B8956A', '#A9885E']), rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.45, inkW: 0.18 });
      if (r === k % 3) for (let f = 0; f < 3; f++) dab(ctx, bx + 0.8 + f * 1.3, -2.6 - r * 2.2, 0.6, 0.25, rnd.pick(['#C8D2D4', '#9FB0B6']), 0.95, rnd, 1);
    }
  }
  ctx.fillStyle = rgba('#3A3028', 0.9);
  ctx.fillRect(xr - 9, -H + 3.6, 5, 3.4);
  for (let r = 0; r < 3; r++) brush(ctx, [[xr - 8.4, -H + 4.4 + r], [xr - 5 - rnd.range(0, 1.4), -H + 4.4 + r]], 0.2, '#E8E2D2', 0.8, 0.2);
  // the posts, with their knee braces
  const posts = Math.max(3, Math.round(W / 11));
  for (let k = 0; k <= posts; k++) {
    const px = xl + 0.6 + ((W - 1.2) * k) / posts;
    paintForm(ctx, quad([px - 0.6, 0], [px + 0.6, 0], [px + 0.6, -H], [px - 0.6, -H]), mix('#6A5440', '#C7CCC6', hz), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.55, inkW: 0.2 });
    if (k > 0) brush(ctx, [[px - 0.4, -H + 2.6], [px - 2.6, -H + 0.4]], 0.4, '#5A4634', 0.9, 0.2);
    if (k < posts) brush(ctx, [[px + 0.4, -H + 2.6], [px + 2.6, -H + 0.4]], 0.4, '#5A4634', 0.9, 0.2);
  }
  // the roof: a long low slope over all, its edge a board with the market's name
  const rise = 6;
  const e = 1.6;
  const plane = [xl - e, -H, xr + e, -H, xr + e - 2, -H - rise, xl - e + 2, -H - rise];
  paintForm(ctx, plane, roof, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 20, ink: INK, inkA: 0.55, inkW: 0.4 });
  for (let k = 1; k < 4; k++) pen(ctx, [[xl - e + (2 * k) / 4, -H - (rise * k) / 4], [xr + e - (2 * k) / 4, -H - (rise * k) / 4]], rnd, { color: '#1E2630', alpha: 0.35, w: 0.22, dash: [3, 7], gap: [0.4, 2] });
  fascia(ctx, xl - e, xr + e, -H - 0.2, 2.6, FASCIA.market, SIGNS.market, rnd, hz);
  // a louvred vent on the ridge
  paintForm(ctx, quad([-3, -H - rise], [3, -H - rise], [2.4, -H - rise - 2.6], [-2.4, -H - rise - 2.6]), mix('#6A6460', '#C7CCC6', hz), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.2 });
  hp.push([xl - e, 0], [xr + e, 0], [xr + e, -H], [xl - e, -H], [xl - e + 2, -H - rise], [xr + e - 2, -H - rise], [0, -H - rise - 2.6]);
}

/* ------------------------------------------------------------------ the church */

/** a lancet window (pointed head) in local units */
function lancet(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lit: string): void {
  ctx.fillStyle = rgba('#C8C0AE', 0.95);
  ctx.beginPath();
  ctx.moveTo(x - 0.35, y + h + 0.3);
  ctx.lineTo(x - 0.35, y + w * 0.6);
  ctx.quadraticCurveTo(x - 0.35, y - 0.6, x + w / 2, y - 0.9);
  ctx.quadraticCurveTo(x + w + 0.35, y - 0.6, x + w + 0.35, y + w * 0.6);
  ctx.lineTo(x + w + 0.35, y + h + 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lit;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + w * 0.6);
  ctx.quadraticCurveTo(x, y, x + w / 2, y - 0.3);
  ctx.quadraticCurveTo(x + w, y, x + w, y + w * 0.6);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgba('#C8C0AE', 0.8);
  ctx.lineWidth = 0.2;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h * 0.55);
  ctx.lineTo(x + w, y + h * 0.55);
  ctx.stroke();
}

/**
 * The parish church: a granite nave under a slate roof with lancet windows between buttresses, a lower chancel to the
 * east, a south porch, and a square west tower of three stages with a battlemented top, corner pinnacles, louvred
 * belfry lights and a clock. Local units, origin at the bottom centre of the nave's front.
 */
export function paintChurch(ctx: CanvasRenderingContext2D, b: Bldg, rnd: Rand, out: BOut, hp: Pt[], V: Pt): void {
  const hz = b.haze;
  const stone = mix('#A8A090', '#C7CCC6', hz);
  const stoneSide = mix(stone, '#FFF6E0', 0.25);
  const slate = mix('#56606C', '#C7CCC6', hz);
  const NW = b.W; // nave length
  const nx0 = -NW / 2 + 6;
  const nx1 = NW / 2 - 8;
  const NH = 15;
  const rise = 9;
  const cx0 = nx1;
  const cx1 = NW / 2 + 4;
  const CH = 11.5;
  const TW = 13;
  const tx1 = nx0 + 1;
  const tx0 = tx1 - TW;
  const TH = 50;
  const inkA = 0.55 * (1 - hz);
  const pane = (x: number, y: number, w: number, h: number, thr: number) => out.panes.push({ x: b.x + x * b.s, y: b.y + y * b.s, w: w * b.s, h: h * b.s, thr, arch: true });
  // the chancel (behind the nave's east end, lower)
  paintForm(ctx, quad([cx0, 0], [cx1, 0], [cx1, -CH], [cx0, -CH]), mix(stone, '#5A5468', 0.08), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 14, ink: INK, inkA, inkW: 0.4 });
  stonework(ctx, cx0, -CH, cx1, 0, rnd, hz);
  paintForm(ctx, [cx0 - 0.5, -CH + 0.5, cx1 + 1.2, -CH + 0.5, cx1 + 1.2 + V[0] * 0.5, -CH - 6 + V[1] * 0.5, cx0 + V[0] * 0.5, -CH - 6 + V[1] * 0.5], slate, rnd, { alpha: 0.97, layers: 2, lite: true, speck: 10, ink: INK, inkA, inkW: 0.4 });
  lancet(ctx, (cx0 + cx1) / 2 - 1.2, -CH + 3, 2.4, 6, '#34424C');
  pane(b.x * 0 + (cx0 + cx1) / 2 - 1.2, -CH + 3, 2.4, 6, 0.35);
  // the nave: front wall, buttresses and lancets, then its roof
  paintForm(ctx, quad([nx0, 0], [nx1, 0], [nx1, -NH], [nx0, -NH]), mix(stone, '#5A5468', 0.06), rnd, { alpha: 0.97, layers: 3, lite: false, speck: 30, ink: INK, inkA, inkW: 0.45 });
  stonework(ctx, nx0, -NH, nx1, 0, rnd, hz);
  const bays = 4;
  for (let k = 0; k <= bays; k++) {
    const bx = nx0 + ((nx1 - nx0) * k) / bays;
    if (k > 0 && k < bays) paintForm(ctx, [bx - 0.9, 0, bx + 0.9, 0, bx + 0.9, -NH * 0.55, bx, -NH * 0.7, bx - 0.9, -NH * 0.6], mix(stone, '#E8E0CC', 0.15), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA, inkW: 0.25 });
    if (k < bays) {
      const wx = bx + (nx1 - nx0) / bays / 2 - 1.3;
      if (k === 0) continue; // the porch stands here
      lancet(ctx, wx, -NH + 3.4, 2.6, 8, '#34424C');
      pane(wx, -NH + 3.4, 2.6, 8, 0.3);
    }
  }
  // the porch, a small gable with its pointed door
  const px = nx0 + (nx1 - nx0) / bays / 2;
  paintForm(ctx, [px - 4, 0, px + 4, 0, px + 4, -7, px, -11, px - 4, -7], mix(stone, '#F0E8D4', 0.1), rnd, { alpha: 0.97, layers: 2, lite: true, speck: 6, ink: INK, inkA, inkW: 0.35 });
  ctx.fillStyle = rgba('#241E1C', 0.95);
  ctx.beginPath();
  ctx.moveTo(px - 1.8, 0);
  ctx.lineTo(px - 1.8, -4.4);
  ctx.quadraticCurveTo(px, -7, px + 1.8, -4.4);
  ctx.lineTo(px + 1.8, 0);
  ctx.closePath();
  ctx.fill();
  brush(ctx, [[px - 4.6, -6.8], [px, -11.4], [px + 4.6, -6.8]], 0.8, slate, 0.95, 0.2);
  // the nave roof
  const A: Pt = [nx0 - 1, -NH + 0.4];
  const B: Pt = [nx1 + 1, -NH + 0.4];
  const RL: Pt = [nx0 - 1 + V[0] / 2, -NH + V[1] / 2 - rise];
  const RR: Pt = [nx1 + 1 + V[0] / 2, -NH + V[1] / 2 - rise];
  paintForm(ctx, [A[0], A[1], B[0], B[1], RR[0], RR[1], RL[0], RL[1]], slate, rnd, { alpha: 0.97, layers: 3, lite: false, speck: 40, ink: INK, inkA, inkW: 0.5 });
  for (let k = 1; k < 7; k++) {
    const t = k / 7;
    pen(ctx, [[A[0] + (RL[0] - A[0]) * t, A[1] + (RL[1] - A[1]) * t], [B[0] + (RR[0] - B[0]) * t, B[1] + (RR[1] - B[1]) * t]], rnd, { color: '#1E2630', alpha: 0.35 * (1 - t * 0.5), w: 0.22, dash: [3, 7], gap: [0.4, 2] });
  }
  brush(ctx, [RL, RR], 0.8, mix(slate, '#D0C8B8', 0.5), 0.85, 0.3);
  // the cross on the east gable
  brush(ctx, [[RR[0] - 0.4, RR[1]], [RR[0] - 0.4, RR[1] - 3.4]], 0.45, '#D8D0BC', 0.95, 0.2);
  brush(ctx, [[RR[0] - 1.4, RR[1] - 2.4], [RR[0] + 0.6, RR[1] - 2.4]], 0.45, '#D8D0BC', 0.95, 0.2);
  // the tower: its lit west face (receding), its front, three stages, belfry, clock, battlements and pinnacles
  const side = [tx0, 0, tx0, -TH, tx0 + V[0] * 0.7, -TH + V[1] * 0.7, tx0 + V[0] * 0.7, V[1] * 0.7];
  paintForm(ctx, side, stoneSide, rnd, { alpha: 0.97, layers: 2, lite: false, speck: 20, ink: INK, inkA, inkW: 0.45, lightA: 0.3 });
  paintForm(ctx, quad([tx0, 0], [tx1, 0], [tx1, -TH], [tx0, -TH]), mix(stone, '#5A5468', 0.05), rnd, { alpha: 0.97, layers: 3, lite: false, speck: 40, ink: INK, inkA, inkW: 0.5 });
  stonework(ctx, tx0, -TH, tx1, 0, rnd, hz);
  for (const sy of [-TH * 0.36, -TH * 0.7]) {
    brush(ctx, [[tx0 - 0.5, sy], [tx1 + 0.5, sy]], 0.8, mix(stone, '#E8E0CC', 0.3), 0.95, 0.1);
    brush(ctx, [[tx0 - 0.5, sy + 0.7], [tx1 + 0.5, sy + 0.7]], 0.4, '#3A3632', 0.4, 0.1);
  }
  // the west door and the window over it
  const tm = (tx0 + tx1) / 2;
  ctx.fillStyle = rgba('#241E1C', 0.95);
  ctx.beginPath();
  ctx.moveTo(tm - 2, 0);
  ctx.lineTo(tm - 2, -5);
  ctx.quadraticCurveTo(tm, -8, tm + 2, -5);
  ctx.lineTo(tm + 2, 0);
  ctx.closePath();
  ctx.fill();
  lancet(ctx, tm - 1.2, -TH * 0.36 + 3 - 9 + 1, 2.4, 5.4, '#34424C');
  pane(tm - 1.2, -TH * 0.36 - 5, 2.4, 5.4, 0.45);
  // the clock
  ctx.fillStyle = rgba('#F0EADA', 0.95);
  ctx.beginPath();
  ctx.arc(tm, -TH * 0.62, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba('#2A2420', 0.85);
  ctx.lineWidth = 0.25;
  ctx.stroke();
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(tm, -TH * 0.62);
  ctx.lineTo(tm + 1.1, -TH * 0.62 - 0.9);
  ctx.moveTo(tm, -TH * 0.62);
  ctx.lineTo(tm - 0.3, -TH * 0.62 - 1.7);
  ctx.stroke();
  // the belfry: two louvred lights
  for (const f of [-2.4, 0.8]) {
    lancet(ctx, tm + f, -TH + 4.6, 1.8, 6, '#2A2A30');
    ctx.strokeStyle = rgba('#8A8478', 0.8);
    ctx.lineWidth = 0.22;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(tm + f, -TH + 6.4 + k * 1.1);
      ctx.lineTo(tm + f + 1.8, -TH + 6 + k * 1.1);
      ctx.stroke();
    }
  }
  // battlements along the top, and a pinnacle at each corner
  const top = -TH;
  const merl = 6;
  for (let k = 0; k < merl; k++) {
    if (k % 2) continue;
    const mx0 = tx0 + (TW * k) / merl;
    const mx1 = tx0 + (TW * (k + 1)) / merl;
    paintForm(ctx, quad([mx0, top + 0.2], [mx1, top + 0.2], [mx1, top - 1.8], [mx0, top - 1.8]), mix(stone, '#E8E0CC', 0.12), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA, inkW: 0.25 });
  }
  brush(ctx, [[tx0 - 0.4, top], [tx1 + 0.4, top]], 0.7, mix(stone, '#E8E0CC', 0.3), 0.95, 0.05);
  for (const cx of [tx0 + 0.6, tx1 - 0.6]) {
    paintForm(ctx, [cx - 0.9, top, cx + 0.9, top, cx, top - 6.5], mix(stone, '#E8E0CC', 0.2), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA, inkW: 0.25 });
  }
  hp.push([tx0, 0], [tx0 + V[0] * 0.7, -TH + V[1] * 0.7], [tx0, -TH - 2], [tx0 + 0.6, top - 6.5], [tx1 - 0.6, top - 6.5], [tx1, -TH], RL, RR, [cx1 + 1.2, -CH], [cx1, 0]);
}

/**
 * The churchyard in front of the church, down to the lane: a low granite wall with a lychgate, the grass, headstones
 * in uneven rows (slate and granite, some leaning, a cross or two) and a pair of dark yews. World units.
 */
export function paintChurchyard(ctx: CanvasRenderingContext2D, x0: number, x1: number, yTop: number, yBot: number, s: number, rnd: Rand, haze: number): void {
  const hz = (c: string) => mix(c, '#C7CCC6', haze);
  // the grass
  ctx.fillStyle = rgba(hz('#6E7E48'), 0.95);
  ctx.beginPath();
  ctx.moveTo(x0, yBot);
  ctx.lineTo(x1, yBot);
  ctx.lineTo(x1 - 2 * s, yTop);
  ctx.lineTo(x0 + 2 * s, yTop);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 40; i++) dab(ctx, rnd.range(x0, x1), rnd.range(yTop, yBot), rnd.range(2, 6) * s, rnd.range(0.6, 1.4) * s, rnd.pick(['#7E8E50', '#5E6E40', '#8A9456']), 0.35, rnd, 2);
  // the headstones, rows stepping down the slope, each its own
  const rows = Math.max(2, Math.floor((yBot - yTop) / (3.6 * s)));
  for (let r = 0; r < rows; r++) {
    const y = yTop + 2.4 * s + ((yBot - yTop - 4 * s) * r) / Math.max(1, rows - 1);
    for (let x0r = x0 + 4 * s + rnd.range(0, 4) * s; x0r < x1 - 4 * s; x0r += rnd.range(2.6, 7) * s) {
      if (rnd.chance(0.25)) continue;
      // not quite in rows: each set a little forward or back, some old ones leaning, slate and granite, lichened
      const x = x0r;
      const yy = y + rnd.range(-1.2, 1.2) * s;
      const w = rnd.range(1, 1.8) * s;
      const h = rnd.range(1.3, 2.7) * s;
      const lean = rnd.range(-0.25, 0.25) * h * (rnd.chance(0.35) ? 1 : 0.25);
      const col = hz(mix(rnd.pick(['#8E8C84', '#5E646A', '#A29C8C', '#7A7E80', '#6A6E66']), '#6E7E48', rnd.range(0, 0.2)));
      dab(ctx, x + w * 0.6, yy + 0.3 * s, w * 0.9, 0.35 * s, '#26302A', 0.45, rnd, 1);
      if (rnd.chance(0.12)) {
        // a granite cross
        brush(ctx, [[x, yy], [x + lean, yy - h * 1.3]], 0.6 * s, col, 0.95, 0.1);
        brush(ctx, [[x - 0.8 * s + lean * 0.7, yy - h * 0.95], [x + 0.8 * s + lean * 0.7, yy - h * 0.95]], 0.5 * s, col, 0.95, 0.1);
      } else {
        ctx.fillStyle = rgba(col, 0.95);
        ctx.beginPath();
        ctx.moveTo(x - w / 2, yy);
        ctx.lineTo(x - w / 2 + lean, yy - h + w * 0.4);
        ctx.quadraticCurveTo(x + lean, yy - h - w * 0.2, x + w / 2 + lean, yy - h + w * 0.4);
        ctx.lineTo(x + w / 2, yy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rgba('#F2ECDA', 0.35);
        ctx.fillRect(x - w / 2 + lean * 0.5, yy - h + w * 0.4, w * 0.3, h * 0.6);
      }
    }
  }
  // the yews: dense, dark, rounded cones
  for (const [yx, ys] of [[x0 + 6 * s, 1], [x1 - 9 * s, 0.85]] as [number, number][]) {
    const yy = yBot - 1.5 * s;
    const h = 22 * s * ys;
    const w = 8 * s * ys;
    dab(ctx, yx + w * 0.4, yy + 0.4 * s, w, 1 * s, '#20282A', 0.5, rnd, 2);
    for (let k = 0; k < 14; k++) {
      const t = k / 13;
      dab(ctx, yx + rnd.gauss() * w * 0.25 * (1 - t * 0.6), yy - h * t * 0.9 - 1 * s, w * (1 - t * 0.7) * rnd.range(0.4, 0.6), h * 0.12, rnd.pick(['#26362A', '#2E4232', '#1E2C24']), 0.85, rnd, 2);
    }
    dab(ctx, yx - w * 0.2, yy - h * 0.55, w * 0.25, h * 0.2, '#4E6A48', 0.35, rnd, 2);
  }
  // the wall round it, the lychgate in its front wall
  const wall = hz('#A8A090');
  const front: Pt[] = [];
  for (let x = x0; x <= x1; x += 4) front.push([x, yBot]);
  brush(ctx, front.map(([x, y]) => [x, y + 1.2 * s] as Pt), 1.4 * s, '#2E3A2C', 0.3, 0.05);
  brush(ctx, front, 1.6 * s, wall, 0.95, 0.05);
  pen(ctx, front.map(([x, y]) => [x, y - 0.6 * s] as Pt), rnd, { alpha: 0.4, w: 0.25 * s, dash: [2 * s, 3 * s], gap: [0.3, 1] });
  // its side walls run up the slope, seen end-on: low, grown over, darker than the grass (a pale line reads as a frame
  // standing up off the ground)
  for (const xx of [x0, x1]) {
    const a: Pt = [xx, yBot];
    const b: Pt = [xx + 2 * s * (xx === x0 ? 1 : -1), yTop];
    brush(ctx, [[a[0] + 0.5 * s, a[1] + 0.6 * s], [b[0] + 0.5 * s, b[1] + 0.6 * s]], 1.1 * s, '#2E3A2C', 0.16, 0.3);
    brush(ctx, [a, b], 1.1 * s, hz('#6C7060'), 0.55, 0.3);
    brush(ctx, [[a[0] - 0.4 * s, a[1]], [b[0] - 0.4 * s, b[1]]], 0.6 * s, hz('#7E8E52'), 0.5, 0.4);
  }
  const gx = (x0 + x1) / 2 + 6 * s;
  const gw = 5 * s;
  ctx.fillStyle = rgba('#3A2E24', 0.9);
  ctx.fillRect(gx - gw / 2, yBot - 4 * s, 0.6 * s, 4 * s);
  ctx.fillRect(gx + gw / 2 - 0.6 * s, yBot - 4 * s, 0.6 * s, 4 * s);
  paintForm(ctx, [gx - gw / 2 - 1 * s, yBot - 3.8 * s, gx + gw / 2 + 1 * s, yBot - 3.8 * s, gx, yBot - 6.6 * s], hz('#56606C'), rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.25 * s });
  void clamp;
}

/* ------------------------------------------------------------------ the lifeboat station */

/**
 * The lifeboat station at the foot of the headland, on a granite platform against the cliff: a tall stone boathouse
 * with its doors open on the lifeboat (blue hull, orange top), a board over the doors, a flagstaff, and the slipway on
 * its stone piers running down into the water behind the mole. World units; returns its panes (lit in storms).
 */
export function paintLifeboatStation(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): { panes: { x: number; y: number; w: number; h: number; thr: number }[] } {
  const panes: { x: number; y: number; w: number; h: number; thr: number }[] = [];
  ctx.save();
  // the slipway first (it runs from the doors down and out into the sea, away to the left)
  const slip: Pt[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    // from the doors, out and down to the left, steepening as it reaches the water
    slip.push([x + 4 * s - 46 * s * t, y + 1.2 * s + 13 * s * t + 7 * s * t * t]);
  }
  // the stone platform's face, built up from the rocks to carry the boathouse
  paintForm(ctx, [x - 8 * s, y + 2 * s, x + 22 * s, y + 2 * s, x + 20 * s, y + 16 * s, x + 2 * s, y + 18 * s, x - 6 * s, y + 12 * s], '#7E7C74', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 20, ink: INK, inkA: 0.5, inkW: 0.3 * s });
  stonework(ctx, x - 7 * s, y + 2 * s, x + 20 * s, y + 15 * s, rnd, 0);
  dab(ctx, x + 6 * s, y + 16 * s, 14 * s, 2 * s, '#4F5A3A', 0.5, rnd, 2);
  for (let k = 1; k < slip.length; k += 2) {
    const [px, py] = slip[k]!;
    paintForm(ctx, quad([px - 1.2 * s, py], [px + 1.2 * s, py], [px + 1.2 * s, py + 5 * s * (k / 10) + 1.5 * s], [px - 1.2 * s, py + 5 * s * (k / 10) + 1.5 * s]), '#8A8880', rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.45, inkW: 0.2 * s });
  }
  const deck = [...slip.map(([a, b]) => [a, b - 1.2 * s] as Pt), ...slip.slice().reverse().map(([a, b]) => [a + 1.6 * s, b + 1.4 * s] as Pt)];
  const dp: number[] = [];
  for (const [a, b] of deck) dp.push(a, b);
  paintForm(ctx, dp, '#6E5A44', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 10, ink: INK, inkA: 0.55, inkW: 0.3 * s, grain: 4 });
  for (let k = 0; k < slip.length - 1; k++) pen(ctx, [[slip[k]![0], slip[k]![1] - 1 * s], [slip[k]![0] + 1.5 * s, slip[k]![1] + 1.3 * s]], rnd, { alpha: 0.4, w: 0.18 * s, dash: [1, 0.5], gap: [0.1, 0.3] });
  // the sea washing over the slip's foot
  brush(ctx, [[slip[8]![0] - 2 * s, slip[8]![1] + 1 * s], [slip[10]![0], slip[10]![1] + 0.6 * s]], 2 * s, '#EEF2EC', 0.6, 0.5);
  // the platform it stands on
  paintForm(ctx, [x - 8 * s, y + 2 * s, x + 20 * s, y + 2 * s, x + 22 * s, y - 1 * s, x - 6 * s, y - 1 * s], '#8E8C84', rnd, { alpha: 0.96, layers: 2, lite: true, speck: 8, ink: INK, inkA: 0.5, inkW: 0.3 * s });
  // the boathouse: its gable front facing the slip, a lit side behind
  ctx.translate(x + 6 * s, y);
  ctx.scale(s, s);
  const W = 18;
  const H = 15;
  const rise = 7;
  paintForm(ctx, [9, 0, 9, -H, 14, -H - 2, 14, -2], '#C4BCA8', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 6, ink: INK, inkA: 0.5, inkW: 0.35 });
  paintForm(ctx, [-W / 2, 0, W / 2, 0, W / 2, -H, 0, -H - rise, -W / 2, -H], '#ACA494', rnd, { alpha: 0.97, layers: 3, lite: false, speck: 24, ink: INK, inkA: 0.6, inkW: 0.45 });
  stonework(ctx, -W / 2, -H, W / 2, 0, rnd, 0);
  paintForm(ctx, [0, -H - rise, 14, -H - rise - 2, 15, -H - 1.6, W / 2 + 1, -H + 0.4], '#56606C', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 10, ink: INK, inkA: 0.55, inkW: 0.4 });
  brush(ctx, [[-W / 2 - 1, -H + 0.6], [0, -H - rise - 0.4], [W / 2 + 1, -H + 0.6]], 0.9, '#D8D0C0', 0.9, 0.2);
  // the big doors open on the boat's bow
  const dw = 11;
  const dh = 11;
  ctx.fillStyle = '#1A1A1E';
  ctx.beginPath();
  ctx.moveTo(-dw / 2, 0);
  ctx.lineTo(-dw / 2, -dh + 2);
  ctx.quadraticCurveTo(0, -dh - 1.4, dw / 2, -dh + 2);
  ctx.lineTo(dw / 2, 0);
  ctx.closePath();
  ctx.fill();
  paintForm(ctx, [-3.2, -0.6, 3.2, -0.6, 2.4, -4.4, 0, -5.6, -2.4, -4.4], '#2E4E7A', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 0, ink: '#101418', inkA: 0.6, inkW: 0.3 });
  paintForm(ctx, [-2.6, -5, 2.6, -5, 2, -8.4, -2, -8.4], '#E06A2A', rnd, { alpha: 0.97, layers: 1, lite: true, speck: 0, ink: '#101418', inkA: 0.55, inkW: 0.25 });
  brush(ctx, [[-3, -1.6], [3, -1.6]], 0.6, '#E8E2D2', 0.9, 0.2);
  for (const side of [-1, 1]) paintForm(ctx, quad([side * dw / 2, 0], [side * (dw / 2 + 3.2), 0.4], [side * (dw / 2 + 3.2), -dh + 2.4], [side * dw / 2, -dh + 2]), '#B4483E', rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.25, grain: 2 });
  fascia(ctx, -6, 6, -H + 0.6, 2.4, '#1E2A3A', 'Lifeboat', rnd, 0);
  // a round window in the gable (lit at night), and the flagstaff
  ctx.fillStyle = '#E8E2D2';
  ctx.beginPath();
  ctx.arc(0, -H - rise * 0.45, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#34424C';
  ctx.beginPath();
  ctx.arc(0, -H - rise * 0.45, 1.1, 0, Math.PI * 2);
  ctx.fill();
  panes.push({ x: x + 6 * s - 1.1 * s, y: y + (-H - rise * 0.45 - 1.1) * s, w: 2.2 * s, h: 2.2 * s, thr: 0.25 });
  brush(ctx, [[13, -H - 2], [13.4, -H - 18]], 0.45, '#E8E2D2', 0.95, 0.9);
  brush(ctx, [[13.4, -H - 17.6], [18, -H - 16.6], [13.4, -H - 15.6]], 1, '#C0503A', 0.9, 0.5);
  ctx.restore();
  return { panes };
}

/* ------------------------------------------------------------------ what is set out in front */

/** a slatted bench (world units, its foot at y) */
export function bench(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, x + 1 * s, y + 0.5 * s, 7 * s, 1 * s, '#20262A', 0.35, rnd, 2);
  for (const lx of [x - 4.5 * s, x + 4.5 * s]) brush(ctx, [[lx, y], [lx, y - 3 * s]], 0.5 * s, '#2E2A26', 0.95, 0.2);
  paintForm(ctx, quad([x - 5.5 * s, y - 2.8 * s], [x + 5.5 * s, y - 2.8 * s], [x + 5.5 * s, y - 3.6 * s], [x - 5.5 * s, y - 3.6 * s]), '#6A5440', rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.2 * s, grain: 2 });
  paintForm(ctx, quad([x - 5.5 * s, y - 4.2 * s], [x + 5.5 * s, y - 4.2 * s], [x + 5.5 * s, y - 6 * s], [x - 5.5 * s, y - 6 * s]), '#6A5440', rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.2 * s, grain: 2 });
}

/** a fishmonger's slab on trestles under the awning: ice, fish laid in rows, a crab, a price card */
export function fishSlab(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, (x0 + x1) / 2 + 1 * s, y + 0.5 * s, (x1 - x0) * 0.55, 1 * s, '#20262A', 0.35, rnd, 2);
  for (const lx of [x0 + 1.5 * s, x1 - 1.5 * s]) brush(ctx, [[lx, y], [lx, y - 4 * s]], 0.5 * s, '#3A3028', 0.95, 0.2);
  paintForm(ctx, quad([x0, y - 4 * s], [x1, y - 4 * s], [x1 - 1 * s, y - 6 * s], [x0 + 1 * s, y - 6 * s]), '#E4E8E6', rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.45, inkW: 0.2 * s });
  for (let x = x0 + 1.6 * s; x < x1 - 1.6 * s; x += 1.5 * s) dab(ctx, x, y - 5 * s, 0.8 * s, 0.3 * s, rnd.pick(['#9FB0B6', '#C8D2D4', '#7E9298', '#B8C0C2']), 0.95, rnd, 1, rnd.range(-0.4, 0.4));
  dab(ctx, x1 - 2.4 * s, y - 5.4 * s, 0.8 * s, 0.5 * s, '#C0503A', 0.95, rnd, 1);
  ctx.fillStyle = rgba('#F4F0E4', 0.95);
  ctx.fillRect(x0 + 1 * s, y - 7.4 * s, 1.6 * s, 1.2 * s);
}

/** a pillar box: a red cylinder with its cap and slot (world, foot at y) */
export function pillarBox(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  dab(ctx, x + 1 * s, y + 0.3 * s, 2.4 * s, 0.6 * s, '#20262A', 0.4, rnd, 2);
  paintForm(ctx, [x - 1.3 * s, y, x + 1.3 * s, y, x + 1.3 * s, y - 4.6 * s, x + 1.5 * s, y - 5.2 * s, x, y - 6 * s, x - 1.5 * s, y - 5.2 * s, x - 1.3 * s, y - 4.6 * s], '#B4282A', rnd, { alpha: 0.97, layers: 2, lite: true, speck: 0, ink: '#1A1012', inkA: 0.6, inkW: 0.22 * s, light: '#E86A5A' });
  ctx.fillStyle = '#1A1012';
  ctx.fillRect(x - 0.7 * s, y - 4.2 * s, 1.4 * s, 0.25 * s);
}

/** a delivery bike leaning on a wall, a basket on its front */
export function bike(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.strokeStyle = rgba('#24282C', 0.9);
  ctx.lineWidth = 0.3 * s;
  for (const wx of [x - 2.4 * s, x + 2.4 * s]) {
    ctx.beginPath();
    ctx.ellipse(wx, y - 1.3 * s, 1.3 * s, 1.3 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - 2.4 * s, y - 1.3 * s);
  ctx.lineTo(x - 0.4 * s, y - 3 * s);
  ctx.lineTo(x + 1.6 * s, y - 3 * s);
  ctx.lineTo(x + 2.4 * s, y - 1.3 * s);
  ctx.moveTo(x - 0.4 * s, y - 3 * s);
  ctx.lineTo(x - 0.8 * s, y - 3.8 * s);
  ctx.moveTo(x + 1.6 * s, y - 3 * s);
  ctx.lineTo(x + 2 * s, y - 4 * s);
  ctx.stroke();
  ctx.fillStyle = rgba('#8A6A44', 0.95);
  ctx.fillRect(x + 1.8 * s, y - 4.6 * s, 1.8 * s, 1.2 * s);
}

/** crates of vegetables set out on the pavement */
export function vegCrates(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: Rand): void {
  for (let k = 0; k < 3; k++) {
    const cx = x + k * 3.4 * s;
    paintForm(ctx, quad([cx, y], [cx + 3 * s, y], [cx + 3 * s, y - 1.8 * s], [cx, y - 1.8 * s]), '#B8956A', rnd, { alpha: 0.96, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.5, inkW: 0.18 * s });
    const c = rnd.pick(['#C0503A', '#E2B23E', '#4C7A48', '#D88A3A', '#7A4A6A']);
    for (let f = 0; f < 4; f++) dab(ctx, cx + 0.5 * s + f * 0.7 * s, y - 2 * s, 0.4 * s, 0.35 * s, c, 0.95, rnd, 1);
  }
}

/** the quay's share of the shops: what each sets out on the pavement in front of it (world units) */
export function pavement(ctx: CanvasRenderingContext2D, front: readonly { x: number; w: number; trade?: string }[], y: number, s: number, view: { x0: number; x1: number }, rnd: Rand): void {
  for (const f of front) {
    if (!f.trade || f.x + f.w < view.x0 - 40 || f.x - f.w > view.x1 + 40) continue;
    if (f.trade === 'pub') {
      bench(ctx, f.x - f.w * 0.28, y + 5 * s, s, rnd);
    } else if (f.trade === 'fishmonger') {
      fishSlab(ctx, f.x - f.w * 0.44, f.x - f.w * 0.04, y + 5.5 * s, s, rnd);
    } else if (f.trade === 'chandler') {
      // oars and a boathook leaning on the wall by the door
      for (let k = 0; k < 3; k++) brush(ctx, [[f.x + f.w * 0.3 + k * 1.4 * s, y + 3 * s], [f.x + f.w * 0.3 + k * 1.4 * s + 3 * s, y - 22 * s]], 0.5 * s, k === 2 ? '#4A3A2A' : '#B89A68', 0.95, 0.3);
      for (let k = 0; k < 2; k++) dab(ctx, f.x + f.w * 0.3 + k * 1.4 * s + 2.8 * s, y - 19 * s, 0.7 * s, 2 * s, '#B89A68', 0.95, rnd, 1);
    } else if (f.trade === 'market') {
      for (const ex of [f.x - f.w * 0.46, f.x + f.w * 0.38]) {
        for (let r = 0; r < 2; r++) paintForm(ctx, quad([ex, y + 4 * s - r * 2 * s], [ex + 4.4 * s, y + 4 * s - r * 2 * s], [ex + 4.4 * s, y + 2 * s - r * 2 * s], [ex, y + 2 * s - r * 2 * s]), rnd.pick(['#C9A877', '#B8956A']), rnd, { alpha: 0.95, layers: 1, lite: true, speck: 0, ink: INK, inkA: 0.45, inkW: 0.18 * s });
      }
    }
  }
}
