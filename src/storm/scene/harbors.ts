/**
 * The two destinations (HARBORS): towns on the coast, each with a breakwater and a light, its mouth on the course.
 * The $100,000 harbor is a small fishing town; the $1 million harbor a larger one, with a church and a tall
 * lighthouse. Both from the house painter that built home (buildings.ts, paintVillage), each with its own seed, size
 * and plan, never a copy of home. Seen from the sea like home: the town climbing its combe, the harbor front and its
 * quay, the basin behind a breakwater whose head carries the light, the mouth just right of it, and a short arm of
 * rock on the far side. The harbor is named on a board on the breakwater's head, in ink on painted wood.
 */
import { Rand } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { artKey, keepArt, loadArt } from './artCache';
import { makeCanvas } from './cpu';
import { pen } from './art';
import { brush, mix, paintForm, speckle } from './boatInk';
import { paintVillage, type Chimney, type Pane } from './buildings';
import { HARBOR_TOWNS, shoreY } from './coastProfile';
import type { Mark } from './coastPlan';
import { worksParts } from './harborWorks';

const STONES = ['#8B9094', '#7D8388', '#948F86', '#A19B8E', '#858A8A', '#9A968C', '#767C82'];

export interface HarborGeom {
  id: string;
  mouth: number;
  x0: number;
  x1: number;
  /** the harbor front's foot, the quay's edge, the breakwater's top and foot (world y) */
  frontY: number;
  quayY: number;
  wallTop: number;
  wallFoot: number;
  /** the breakwater from its root to its head (world x); the east arm from the mouth's far side */
  bw0: number;
  head: number;
  arm0: number;
  arm1: number;
  big: boolean;
  /** the town's rows, how they draw in as they climb, and the house scale on its front (home's: 1.8 on the front) */
  rows: number;
  pinch: number;
  s: number;
  label: string;
  /** the light's lantern (world), for its glow at dusk */
  lamp: { lampX: number; lampY: number };
}

export const HARBOR_GEOM: HarborGeom[] = HARBOR_TOWNS.map((t) => {
  const foot = shoreY(t.mouth) + 0.5;
  const g: HarborGeom = {
    id: t.id,
    mouth: t.mouth,
    x0: t.x0,
    x1: t.x1,
    frontY: foot - 60,
    quayY: foot - 46,
    wallTop: foot - 15,
    wallFoot: foot,
    bw0: t.x0 - 14,
    head: t.mouth - 10,
    arm0: t.mouth + 16,
    arm1: t.x1 + 30,
    big: t.big,
    rows: t.rows,
    pinch: t.pinch,
    s: t.s,
    label: t.label,
    lamp: { lampX: 0, lampY: 0 },
  };
  const L = headLight(g);
  g.lamp = { lampX: L.lampX, lampY: L.lampY };
  return g;
});

/**
 * The light on a breakwater's round head (world): the drum's radius, the tower standing on it (harborWorks.ts head
 * paints them), and its lantern, 3 below the tower's top (mole.ts paintLighthouse). Worked out from the harbor's shape
 * alone, so the lantern's glow is there whether or not the tile with the head has been painted (or was kept from an
 * earlier visit, artCache.ts); it was set by painting the head, and stood at the world's corner until then.
 */
export function headLight(h: Pick<HarborGeom, 'head' | 'wallTop' | 'big'>): {
  r: number;
  x: number;
  baseY: number;
  height: number;
  baseW: number;
  lampX: number;
  lampY: number;
} {
  const r = h.big ? 15 : 12;
  const x = h.head - r * 0.4;
  const baseY = h.wallTop - 3;
  const height = h.big ? 120 : 74;
  return { r, x, baseY, height, baseW: h.big ? 30 : 22, lampX: x, lampY: baseY - height + 3 };
}

/** what the towns leave for the scene: their chimneys (for smoke) and panes (lit at dusk), filled as they are painted */
export const HARBOR_LIFE: { chimneys: Chimney[]; panes: Pane[] } = { chimneys: [], panes: [] };

/** the basin and the mouth: water cut out of the land before the harbor's works are painted over it */
export function basinPoly(h: HarborGeom): number[] {
  // (its ends run down on a slant: the slipway on the west, the shore's foot on the east)
  return [
    h.x0 + 10, h.quayY + 3, h.x1 - 34, h.quayY + 3, h.x1 - 4, h.wallTop + 1,
    h.arm0 + 2, h.wallTop + 1, h.arm0 + 2, h.wallFoot + 6, h.head + 2, h.wallFoot + 6, h.head + 2, h.wallTop + 1,
    h.x0 - 12, h.wallTop + 1,
  ];
}

/** one dressed block: a wash, a lit top edge, a shaded foot, a few grains */
export function block(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, rnd: Rand, wet: number): void {
  ctx.fillStyle = rgba(color, 0.92);
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = rgba(mix(color, '#2A3238', 0.5), 0.14 + 0.2 * wet);
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = rgba('#F4EDDC', 0.3 * (1 - wet * 0.6));
  ctx.fillRect(x0 + 0.3, y0 + 0.2, (x1 - x0) * 0.8, Math.max(0.4, (y1 - y0) * 0.12));
  ctx.fillStyle = rgba('#1E2630', 0.3);
  ctx.fillRect(x0 + 0.2, y1 - Math.max(0.4, (y1 - y0) * 0.12), x1 - x0 - 0.4, Math.max(0.4, (y1 - y0) * 0.12));
  speckle(ctx, rnd, x0, y0, x1 - x0, y1 - y0, Math.round((x1 - x0) * (y1 - y0) * 0.1), '#2A2A30', 0.3, '#F2EBDA', 0.3, 0.25);
}

/** a wall's face in courses of blocks between two lines (world), darker and wetter toward its foot */
export function courses(ctx: CanvasRenderingContext2D, x0: number, x1: number, top: number, foot: number, n: number, rnd: Rand, bw: [number, number]): void {
  for (let c = 0; c < n; c++) {
    const ya = top + ((foot - top) * c) / n;
    const yb = top + ((foot - top) * (c + 1)) / n;
    const wet = c / Math.max(1, n - 1);
    for (let x = x0 - rnd.range(0, bw[1]); x < x1; ) {
      const w = rnd.range(bw[0], bw[1]);
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + w);
      if (b - a > 0.8) block(ctx, a + 0.25, ya + 0.25, b - 0.25, yb - 0.25, mix(rnd.pick(STONES), '#3E5560', wet * 0.4), rnd, wet);
      x += w;
    }
  }
}

/** the name board: a weathered plank on two posts, the amount lettered on it in ink */
export function nameBoard(ctx: CanvasRenderingContext2D, cx: number, foot: number, text: string, rnd: Rand, size = 9): void {
  ctx.save();
  ctx.font = `600 ${size}px "Libre Caslon Text", Georgia, "Times New Roman", serif`;
  const tw = ctx.measureText(text).width;
  const w = tw + size * 0.9;
  const h = size * 1.32;
  const top = foot - h - size * 0.55;
  // the posts, then the board with a darker grain and a lit top edge, its shadow on the posts
  for (const px of [cx - w * 0.32, cx + w * 0.32]) brush(ctx, [[px, foot + 0.5], [px, top + 2]], size * 0.13, '#3A3028', 0.92, 0.95);
  const board = [cx - w / 2, top, cx + w / 2, top + 0.2, cx + w / 2 + 0.2, top + h, cx - w / 2 - 0.2, top + h - 0.1];
  paintForm(ctx, board, '#E6DCC2', rnd, { alpha: 0.98, layers: 2, lite: true, speck: 8, ink: '#2F2A22', inkA: 0.7, inkW: 0.4, light: '#FBF6EA', shade: '#8A7E66', lightA: 0.25, shadeA: 0.25 });
  for (let k = 1; k < 3; k++) pen(ctx, [[cx - w / 2 + 1, top + (h * k) / 3], [cx + w / 2 - 1, top + (h * k) / 3 + 0.2]], rnd, { color: '#8A7656', alpha: 0.25, w: 0.25, dash: [4, 6], gap: [1, 3] });
  ctx.fillStyle = rgba('#2F2A22', 0.92);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, top + h * 0.54);
  ctx.restore();
}

/** each town painted once at the tiles' scale (a long job: done at load, then every tile it reaches copies it) */
interface TownLife {
  chimneys: Chimney[];
  panes: Pane[];
}
interface Town {
  cv: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  R: number;
  /** the chimneys and panes painted with it */
  life: TownLife;
}
const townCache = new Map<number, Town>();
const townReady = (i: number, R: number): boolean => {
  const c = townCache.get(i);
  return !!c && Math.abs(c.R - R) < 1e-3;
};
/** a town's rect (world) */
const townRect = (h: HarborGeom): { x: number; y: number; w: number; h: number } => ({ x: h.x0 - 80, y: h.frontY - 420, w: h.x1 - h.x0 + 160, h: 450 });
/** a town's painting into the cache, and its chimneys and panes into the harbors' life (once) */
function placeTown(h: HarborGeom, i: number, R: number, cv: HTMLCanvasElement, life: TownLife): Town {
  if (!HARBOR_LIFE.chimneys.some((ch) => ch.x > h.x0 - 40 && ch.x < h.x1 + 40)) {
    HARBOR_LIFE.chimneys.push(...life.chimneys);
    HARBOR_LIFE.panes.push(...life.panes);
  }
  const made = { cv, ...townRect(h), R, life };
  townCache.set(i, made);
  return made;
}
function townCanvas(h: HarborGeom, i: number, R: number): Town {
  const c = townCache.get(i);
  if (c && Math.abs(c.R - R) < 1e-3) return c;
  const { x, y, w, h: hh } = townRect(h);
  const cv = makeCanvas(Math.ceil(w * R), Math.ceil(hh * R));
  const g = cv.getContext('2d')!;
  g.setTransform(R, 0, 0, R, -x * R, -y * R);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const out = paintVillage(
    g,
    { seed: 7100 + i * 911, x0: h.x0, x1: h.x1, frontY: h.frontY, s: h.s, rows: h.rows, pinch: h.pinch, haze: 0.06, church: h.big ? 0.34 : undefined },
    { x0: h.x0 - 80, x1: h.x1 + 80, y0: 0, y1: 1000 },
  );
  return placeTown(h, i, R, cv, { chimneys: out.chimneys, panes: out.panes });
}

/** paint the towns now (at load, behind the loading screen) */
export async function prepareTowns(R: number, tick: () => Promise<void>): Promise<void> {
  // each town as kept from an earlier visit at this size (artCache.ts), with the chimneys and panes painted with it;
  // the rest painted, and kept for the next
  const key = (i: number): string => artKey(`town-${i}`, R);
  const todo = HARBOR_GEOM.map((_, i) => i).filter((i) => !townReady(i, R));
  const kept = await loadArt<TownLife>(todo.map(key));
  for (let i = 0; i < HARBOR_GEOM.length; i++) {
    if (townReady(i, R)) continue;
    const k = kept.get(key(i));
    const cv = k?.canvases[0];
    if (k && cv) {
      placeTown(HARBOR_GEOM[i]!, i, R, cv, k.meta);
      continue;
    }
    const t = townCanvas(HARBOR_GEOM[i]!, i, R);
    keepArt(key(i), t.life, [t.cv]);
    await tick();
  }
}

/** the town: everything that stands on the land (painted with the land's marks, before the cliff's) */
export function townMarks(): Mark[] {
  return HARBOR_GEOM.map((h, i) => ({
    x0: h.x0 - 60,
    x1: h.x1 + 60,
    paint: (ctx: CanvasRenderingContext2D) => {
      const c = townCanvas(h, i, ctx.getTransform().a);
      ctx.drawImage(c.cv, c.x, c.y, c.w, c.h);
    },
  }));
}

/** the harbor's works, over the cut basin: the quay, the breakwater with its light and name board, the east arm (in parts) */
export function worksMarks(): Mark[] {
  return HARBOR_GEOM.flatMap((h, i) =>
    worksParts(h, i).map((paint) => ({
      x0: h.bw0 - 30,
      x1: h.arm1 + 30,
      paint,
    })),
  );
}
