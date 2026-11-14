/**
 * The weather's own pieces, drawn per frame over the painted harbor: the foam lapping the mole and the quay's wall, the
 * smoke from the chimneys leaning with the wind, the spray that bursts over the harbor wall and the lighthouse's foot
 * when the sea runs high (a gust brings the big ones), the grade of the light (the whole picture cools and darkens and
 * loses colour as it clouds over), the lighthouse's lamp and its sweeping beam, and the rain. Everything scales
 * continuously with the weather (never a switch), and the drift and the rain's fall are integrals of time, so a change
 * of weather only ever changes a rate or an amount.
 */
import { Rand, clamp } from '../../scene/prng';
import { makeCanvas, rgba } from '../../scene/watercolor';
import { LIGHTHOUSE, MOLE, QUAY, moleY, quayEdgeX } from './geom';
import { granulate, spriteCtx } from './boatInk';
import { swellAt } from './sea';
import type { Chimney } from './buildings';
import type { Env } from './env';
import type { View } from './fleet';

interface Spr {
  cv: HTMLCanvasElement;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

interface Drop {
  x: number;
  y: number;
  len: number;
  v: number;
  thr: number;
  far: boolean;
}

export class Weather {
  private plume: Spr[] = [];
  private foam: Spr[] = [];
  private drops: Drop[] = [];
  private smoky: boolean[] = [];

  async prepare(q: number, tick: () => Promise<void>): Promise<void> {
    const wq = Math.min(q, 1.6);
    const rnd = new Rand(8181);
    // a plume of spray: soft white blobs and flecks, a darker underside where it is dense
    for (let i = 0; i < 4; i++) {
      const w = 150;
      const h = 80;
      const { cv, ctx } = spriteCtx(w, h, wq, w / 2, h);
      for (let k = 0; k < 34; k++) {
        const t = k / 34;
        const r = rnd.range(6, 20) * (1 - t * 0.3);
        const cx = rnd.gauss() * 22 * (0.3 + t * 0.9);
        const cy = -t * (h - 26) - 6;
        const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
        g.addColorStop(0, 'rgba(255,255,252,0.7)');
        g.addColorStop(0.6, 'rgba(236,242,242,0.34)');
        g.addColorStop(1, 'rgba(210,222,226,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < 60; k++) {
        const t = rnd.next();
        ctx.fillStyle = rgba('#FFFFFF', rnd.range(0.4, 0.95));
        ctx.beginPath();
        ctx.ellipse(rnd.gauss() * 34 * (0.3 + t), -t * (h - 12) - 3, rnd.range(0.4, 1.5), rnd.range(0.4, 1.1), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      granulate(cv, 810 + i, wq, 0.4);
      this.plume.push({ cv, w, h, ox: -w / 2, oy: -h });
      await tick();
    }
    for (let i = 0; i < 3; i++) {
      const w = 60;
      const h = 9;
      const { cv, ctx } = spriteCtx(w, h, wq, w / 2, h / 2);
      for (let k = 0; k < 20; k++) {
        const t = rnd.next();
        ctx.fillStyle = rgba('#FBFAF3', rnd.range(0.3, 0.8));
        ctx.beginPath();
        ctx.ellipse((t - 0.5) * (w - 10), rnd.range(-1.4, 1.4) * Math.sin(Math.PI * t), 2 + 9 * Math.sin(Math.PI * t) * rnd.range(0.4, 1), rnd.range(0.5, 1.3), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      this.foam.push({ cv, w, h, ox: -w / 2, oy: -h / 2 });
    }
    // the rain: two depths of drops, each with a level of weather at which it begins to fall
    for (let i = 0; i < 1100; i++) {
      const far = rnd.chance(0.65);
      this.drops.push({ x: rnd.next(), y: rnd.next(), len: far ? rnd.range(6, 10) : rnd.range(11, 19), v: far ? rnd.range(520, 700) : rnd.range(900, 1250), thr: rnd.next(), far });
    }
    for (let i = 0; i < 80; i++) this.smoky.push(rnd.chance(0.6));
    void makeCanvas;
  }

  /** lapping foam along the mole's foot and the quay's wall */
  drawFoam(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    ctx.imageSmoothingEnabled = true;
    const amt = 0.55 + 0.4 * Math.min(1, env.swell - 0.8);
    for (let x = MOLE.tipX + 4; x < MOLE.rootX; x += 17) {
      if (x < view.x0 || x > view.x1) continue;
      const f = this.foam[Math.floor(x / 17) % this.foam.length]!;
      const y = moleY(x) + 0.6 + swellAt(x, moleY(x), t, env) * 0.8;
      const a = clamp((0.34 + 0.46 * (0.5 + 0.5 * Math.sin(t * 1.5 + x * 0.07))) * amt, 0, 1);
      const sc = 0.5 + 0.7 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX)) + env.storm * 0.4;
      ctx.globalAlpha = a;
      ctx.drawImage(f.cv, x - f.w * sc * 0.5, y - f.h * sc * 0.5, f.w * sc, f.h * sc);
    }
    for (let y = QUAY.backY + 6; y < 800; y += 21) {
      if (y < view.y0 || y > view.y1) continue;
      const f = this.foam[Math.floor(y / 21) % this.foam.length]!;
      const x = quayEdgeX(y) - (16 + (y - QUAY.backY) * 0.1) - 4 + swellAt(quayEdgeX(y), y, t, env) * 0.4;
      const a = clamp((0.34 + 0.46 * (0.5 + 0.5 * Math.sin(t * 1.4 + y * 0.09))) * amt, 0, 1);
      const sc = 0.8 + (y - QUAY.backY) * 0.003 + env.storm * 0.4;
      ctx.globalAlpha = a;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(f.cv, -f.w * sc * 0.5, -f.h * sc * 0.5, f.w * sc, f.h * sc);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** chimney smoke: puffs rising and leaning with the wind; `phase` is the wind's integral */
  drawSmoke(ctx: CanvasRenderingContext2D, chimneys: Chimney[], env: Env, t: number, view: View, reduced: boolean): void {
    const lean = 10 + 38 * env.wind;
    let i = 0;
    for (const c of chimneys) {
      i++;
      if (!this.smoky[i % this.smoky.length] || c.x < view.x0 - 40 || c.x > view.x1 + 40) continue;
      for (let k = 0; k < 5; k++) {
        const age = reduced ? (k + 0.5) / 5 : (t * 0.17 + k / 5 + (i % 7) / 7) % 1;
        const x = c.x + age * age * lean * c.s;
        const y = c.y - age * 30 * c.s - (1 - age) * 0;
        const r = (1.3 + age * 6.2) * c.s;
        ctx.globalAlpha = (1 - age) * 0.34 * (0.8 + 0.2 * env.overcast);
        ctx.fillStyle = age < 0.4 ? '#C9C8C2' : '#D6D8D6';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** spray bursting over the harbor wall and round the lighthouse's foot, bigger in a squall */
  drawSpray(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    const lvl = clamp(env.squall * 1.25 + env.storm * 0.62 - 0.08, 0, 1);
    if (lvl < 0.02) return;
    ctx.imageSmoothingEnabled = true;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = i < 4 ? LIGHTHOUSE.x - 34 + i * 22 : MOLE.tipX + 80 + ((i - 4) * (MOLE.rootX - MOLE.tipX - 100)) / (n - 5);
      if (x < view.x0 - 40 || x > view.x1 + 40) continue;
      const per = 2.6 + (i % 5) * 0.37;
      const cyc = (t / per + i * 0.173) % 1;
      // each emitter bursts for the first part of its cycle, harder the higher the level
      const burst = cyc < 0.55 ? Math.sin((cyc / 0.55) * Math.PI) : 0;
      const gate = clamp((lvl - (i % 4) * 0.12) * 1.6, 0, 1);
      const a = burst * gate;
      if (a < 0.03) continue;
      const yWall = i < 4 ? MOLE.tipY - 26 : moleY(x) - 38 - 4 * (x - MOLE.tipX) * 0.012;
      const sc = (i < 4 ? 0.8 : 0.45 + 0.55 * ((x - MOLE.tipX) / (MOLE.rootX - MOLE.tipX))) * (0.6 + 0.6 * lvl);
      const sp = this.plume[i % this.plume.length]!;
      const rise = Math.sin((cyc / 0.55) * Math.PI * 0.5) * 18 * sc;
      ctx.globalAlpha = clamp(a * 0.7, 0, 0.7);
      ctx.drawImage(sp.cv, x - (sp.w * sc) / 2 + (cyc * 14 * env.wind) * sc, yWall - rise - sp.h * sc + 10 * sc, sp.w * sc, sp.h * sc);
      // droplets thrown up and blown over the wall, falling under gravity
      ctx.fillStyle = '#F8FAF6';
      for (let k = 0; k < 9; k++) {
        const ph = (cyc * 1.6 + k * 0.11) % 1;
        const vx = (3 + k * 2.2 + env.wind * 22) * sc;
        const vy = (30 + k * 6) * sc;
        const px = x + vx * ph * 1.4;
        const py = yWall - (vy * ph - 55 * sc * ph * ph) * 1.1;
        ctx.globalAlpha = a * (1 - ph) * 0.9;
        ctx.beginPath();
        ctx.ellipse(px, py, (0.7 + 0.5 * (k % 3)) * sc, (0.6 + 0.4 * (k % 2)) * sc, 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** the lamp's glow and a faint beam sweeping across the sky and sea, brighter as it darkens */
  drawLamp(ctx: CanvasRenderingContext2D, lamp: { lampX: number; lampY: number }, env: Env, t: number): void {
    const dark = clamp(env.storm * 1.1 + env.overcast * 0.25, 0, 1);
    if (dark < 0.03) return;
    const { lampX: x, lampY: y } = lamp;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const r = 16 + 24 * dark;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,236,170,${0.7 * dark})`);
    g.addColorStop(0.3, `rgba(255,214,120,${0.3 * dark})`);
    g.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // the beam: a long soft wedge, foreshortened as it turns (the lamp revolves; we see it from the side)
    const th = t * 0.7;
    const c = Math.cos(th);
    const len = 360 * Math.abs(c);
    const a = Math.pow(Math.abs(c), 3) * 0.2 * dark;
    if (a > 0.005) {
      const dir = c >= 0 ? 1 : -1;
      const bg = ctx.createLinearGradient(x, 0, x + dir * len, 0);
      bg.addColorStop(0, `rgba(255,240,190,${a})`);
      bg.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(x, y - 1.6);
      ctx.lineTo(x + dir * len, y - 12 - 24 * Math.abs(c));
      ctx.lineTo(x + dir * len, y + 12 + 18 * Math.abs(c));
      ctx.lineTo(x, y + 1.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * The light's grade over the whole picture: cooler, darker, with darker corners. One multiply fill (a radial gradient from
   * the centre's tone to the corners'), so a full-screen pass is paid once. The loss of colour in the storm is in the
   * sky's and the sea's own palettes and in this grey-blue tone.
   */
  drawGrade(ctx: CanvasRenderingContext2D, env: Env, w: number, h: number): void {
    const s = env.storm;
    const o = env.overcast;
    if (s < 0.01 && o < 0.01) return;
    const k = 0.1 * o + 0.5 * s;
    const c0 = [255 - 124 * k * 1.1, 255 - 108 * k * 1.1, 255 - 96 * k * 1.1];
    const c1 = [c0[0]! - 70 * s, c0[1]! - 66 * s, c0[2]! - 58 * s];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    const v = ctx.createRadialGradient(w / 2, h * 0.5, Math.min(w, h) * 0.3, w / 2, h * 0.5, Math.hypot(w, h) * 0.62);
    v.addColorStop(0, `rgb(${Math.round(c0[0]!)},${Math.round(c0[1]!)},${Math.round(c0[2]!)})`);
    v.addColorStop(1, `rgb(${Math.round(c1[0]!)},${Math.round(c1[1]!)},${Math.round(c1[2]!)})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  /** the rain, in screen space: slanted with the wind, two depths of drops, falling at a fixed speed (an integral of time) */
  drawRain(ctx: CanvasRenderingContext2D, env: Env, rainT: number, w: number, h: number, dpr: number): void {
    const lvl = clamp(env.storm * 1.15 + env.overcast * 0.12 - 0.02, 0, 1);
    if (lvl < 0.02) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    const slant = 0.22 + 0.3 * env.wind;
    for (const far of [true, false]) {
      ctx.strokeStyle = far ? 'rgba(210,222,228,0.34)' : 'rgba(228,238,244,0.46)';
      ctx.lineWidth = far ? 0.55 : 0.95;
      ctx.beginPath();
      for (const d of this.drops) {
        if (d.far !== far) continue;
        if (d.thr > lvl) continue;
        const fade = clamp((lvl - d.thr) / 0.12, 0, 1);
        if (fade < 0.5 && ((d.x * 977) | 0) % 2) continue;
        const y = (((d.y * h + rainT * d.v) % (h + 60)) + h + 60) % (h + 60) - 30;
        const x = ((d.x * (w + 120) + y * slant) % (w + 120)) - 60;
        ctx.moveTo(x, y);
        ctx.lineTo(x + slant * d.len, y + d.len);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
