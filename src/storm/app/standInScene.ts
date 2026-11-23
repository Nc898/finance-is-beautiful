/**
 * A plain stand-in for the harbor (StormSceneAPI): a flat sea under a sky that darkens with the weather, and the fleet
 * as small hulls that ride lower as they grow. It lets the page run, be tested and be laid out before the real scene
 * (src/storm/scene) exists, and is what the page falls back to if that scene is missing. It paints nothing of the
 * watercolor.
 */
import type { BoatState, StormFrame, StormLabel, StormSceneAPI, StormScreenPoint, StormBoatPoint } from '../types';

export function createStandInScene(canvas: HTMLCanvasElement): StormSceneAPI {
  const ctx = canvas.getContext('2d')!;
  let w = 1;
  let h = 1;
  let dpr = 1;
  let insets = { top: 0, bottom: 0, side: 0 };
  let last: StormFrame | null = null;

  /** where the sea is, and the room the boats sail in (the band between the notes and the labels) */
  const area = () => {
    const lo = insets.side / 2;
    const hi = w - insets.side / 2;
    const top = insets.top + 40;
    const bottom = h - insets.bottom - 16;
    return { lo, hi, top, bottom };
  };

  const place = (index: number, count: number): StormScreenPoint => {
    const a = area();
    const cols = Math.max(1, Math.ceil(Math.sqrt(count * 2.2)));
    const rows = Math.max(1, Math.ceil(count / cols));
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = a.lo + 40 + ((a.hi - a.lo - 80) * (col + 0.5 + (row % 2) * 0.25)) / (cols + 0.25);
    const y = a.top + 30 + ((a.bottom - a.top - 60) * (row + 0.5)) / rows;
    return { x, y };
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#f1e6cc';
    ctx.fillRect(0, 0, w, h);
    if (!last) return;
    const dark = Math.min(1, last.weather.drawdown / 0.55);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgb(${Math.round(176 - 80 * dark)},${Math.round(190 - 80 * dark)},${Math.round(196 - 70 * dark)})`);
    g.addColorStop(1, `rgb(${Math.round(104 - 40 * dark)},${Math.round(128 - 44 * dark)},${Math.round(140 - 44 * dark)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const boats = last.boats;
    boats.forEach((b: BoatState, i) => {
      const p = place(i, boats.length);
      const size = Math.max(10, 34 - boats.length * 0.4) * (0.7 + Math.min(1.2, Math.log10(Math.max(0.2, b.multiple) + 1)));
      ctx.fillStyle = '#7b4a2c';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, size, size * 0.3, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#efe6d0';
      ctx.fillRect(p.x - 1, p.y - size * 0.9, 2, size * 0.9);
    });
  };

  return {
    ready: Promise.resolve(),
    resize(cssWidth, cssHeight, devicePixelRatio) {
      w = cssWidth;
      h = cssHeight;
      dpr = devicePixelRatio;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      draw();
    },
    setInsets(i) {
      insets = { top: i.top, bottom: i.bottom, side: i.side ?? 0 };
    },
    render(frame) {
      last = frame;
      draw();
    },
    labelAnchor(label: StormLabel): StormScreenPoint {
      // the composition sits in the width the panel leaves, centred; the bottom band starts at its top
      const lo = insets.side / 2;
      const hi = w - insets.side / 2;
      const at = label === 'fleet' ? 0.17 : label === 'whole' ? 0.83 : 0.5;
      return { x: lo + (hi - lo) * at, y: h - insets.bottom };
    },
    convoyAnchor(): StormBoatPoint | null {
      return null;
    },
    viewD() {
      return { d0: -1, d1: 3 };
    },
    boatAnchor(industry: number): StormBoatPoint | null {
      if (!last) return null;
      const i = last.boats.findIndex((b) => b.industry === industry);
      if (i < 0) return null;
      const p = place(i, last.boats.length);
      return { ...p, top: p.y - 40, height: 40 };
    },
    destroy() {
      ctx.clearRect(0, 0, w, h);
    },
  };
}
