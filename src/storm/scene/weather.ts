/**
 * The weather's own pieces, drawn per frame over the painted harbor: the foam lapping the mole and the quay's wall, the
 * smoke from the chimneys leaning with the wind, the spray that bursts over the harbor wall and the lighthouse's foot
 * when the sea runs high (a gust brings the big ones), the grade of the light (the whole picture cools and darkens and
 * loses colour as it clouds over), the lighthouse's lamp and its sweeping beam, and the rain. Everything scales
 * continuously with the weather (never a switch), and the drift and the rain's fall are integrals of time, so a change
 * of weather only ever changes a rate or an amount.
 */
import { Rand, clamp } from '../../scene/prng';
import { rgba } from '../../scene/watercolor';
import { makeCanvas, makeDrawCanvas, toGpu } from './cpu';
import { LIGHTHOUSE, MOLE, QUAY, QUAY_FRONT, quayEdgeX, quayFace } from './geom';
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

/** puffs in a chimney's plume, and the moments of its cycle painted ahead (see Weather.drawSmoke) */
const PLUME_PUFFS = 5;
const PLUME_FRAMES = 24;

export class Weather {
  private plume: Spr[] = [];
  private foam: Spr[] = [];
  private smoky: boolean[] = [];
  private puff: HTMLCanvasElement | null = null;
  /** a chimney's plume painted ahead at PLUME_FRAMES moments of its cycle, for the weather now (see drawSmoke) */
  /** the plume strips, one for each size they are drawn at (the town's chimneys and the harbors' are drawn at different
   *  scales: one shared strip was repainted twice every frame) */
  private smokeStrips = new Map<number, { cv: HTMLCanvasElement; key: string; fw: number; fh: number; ux0: number; uy0: number; uw: number; uh: number; res: number; at: number }>();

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
    // (the rain is the sky's now, falling from the clouds; the draws its drops took here are skipped, so the smoke
    // below is painted as it was)
    for (let i = 0; i < 1100 * 6; i++) rnd.next();
    for (let i = 0; i < 400; i++) this.smoky.push(rnd.chance(0.42));
    // a puff of chimney smoke: a soft, uneven bloom (several offset soft discs), paler at its lit upper left
    {
      const n = 48;
      const pc = makeCanvas(n, n);
      const g = pc.getContext('2d')!;
      for (let k = 0; k < 7; k++) {
        const cx = n / 2 + rnd.gauss() * n * 0.09;
        const cy = n / 2 + rnd.gauss() * n * 0.07;
        const r = n * rnd.range(0.22, 0.36);
        const rg = g.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 0, cx, cy, r);
        rg.addColorStop(0, 'rgba(236,236,230,0.42)');
        rg.addColorStop(0.55, 'rgba(206,208,206,0.22)');
        rg.addColorStop(1, 'rgba(190,194,196,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, n, n);
      }
      this.puff = pc;
    }
  }



  /** lapping foam along the foot of the quay's sea wall and its west side (harbor frame: drawn under home's transform;
   *  `view` is the harbor frame's rect in view) */
  drawFoam(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    ctx.imageSmoothingEnabled = true;
    const amt = 0.55 + 0.4 * Math.min(1, env.swell - 0.8);
    const sw = (x: number, y: number): number => swellAt(x, y, t, env) * 0.8;
    for (let x = MOLE.rootX + 4; x < MOLE.tipX + 30; x += 17) {
      if (x < view.x0 || x > view.x1) continue;
      const f = this.foam[Math.floor(x / 17) % this.foam.length]!;
      const y = QUAY_FRONT.waterY + 1.2 + sw(x, QUAY_FRONT.waterY);
      const a = clamp((0.34 + 0.46 * (0.5 + 0.5 * Math.sin(t * 1.5 + x * 0.07))) * amt, 0, 1);
      const sc = 0.9 + env.storm * 0.5;
      ctx.globalAlpha = a;
      ctx.drawImage(f.cv, x - f.w * sc * 0.5, y - f.h * sc * 0.5, f.w * sc, f.h * sc);
    }
    for (let y = QUAY.backY + 6; y < QUAY_FRONT.waterY; y += 21) {
      if (y < view.y0 || y > view.y1) continue;
      const f = this.foam[Math.floor(y / 21) % this.foam.length]!;
      // foam caught at the foot of the quay's west side, gathering as the swell rises against it and thinning as it
      // drains (the same swell the boats ride), more of it in a blow
      const shore = quayEdgeX(y) - quayFace(y);
      const surge = clamp(0.5 - swellAt(shore - 2, y, t, env) * 0.25, 0, 1);
      const a = clamp((0.3 + 0.5 * surge) * amt, 0, 1);
      const sc = (0.32 + (y - QUAY.backY) * 0.0012) * (0.85 + 0.55 * env.storm) * (0.8 + 0.35 * surge);
      // its far end tucked under the wall, which is painted over it
      const x = shore - f.w * sc * 0.32;
      ctx.globalAlpha = a;
      ctx.drawImage(f.cv, x - f.w * sc * 0.5, y - f.h * sc * 0.5 + sw(shore - 2, y) * 0.6, f.w * sc, f.h * sc);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * chimney smoke: a stream of soft puffs from each smoking chimney, rising and bent downwind (flatter and faster as
   * the wind gets up); in reduced motion the plume is drawn settled, without movement
   */
  /**
   * Chimney smoke: each smoking chimney sends up PLUME_PUFFS puffs, a fifth of a cycle apart, so its plume repeats
   * every fifth of a cycle. The plume for the weather now is painted once at PLUME_FRAMES moments of that fifth (a
   * strip, rebuilt only when the wind or the light moves a step), and each chimney draws the moment it is at: one
   * image per chimney instead of one per puff (the town has close to a hundred chimneys smoking).
   */
  drawSmoke(ctx: CanvasRenderingContext2D, chimneys: Chimney[], env: Env, t: number, view: View, reduced: boolean): void {
    if (!this.puff || !chimneys.length) return;
    const n = PLUME_PUFFS;
    const F = PLUME_FRAMES;
    // quantized so the strip is repainted only when the weather really moves (a step of the wind leans it 3 units of a
    // chimney's size: at a hundredth it was repainted nearly every frame while playing)
    const wind = Math.round(env.wind * 20) / 20;
    const over = Math.round(env.overcast * 10) / 10;
    let sMax = 0;
    for (const c of chimneys) sMax = Math.max(sMax, c.s);
    const res = Math.max(0.25, ctx.getTransform().a * sMax);
    const p = this.smokeFor(wind, over, res);
    const rate = 0.16 + 0.12 * wind;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    let i = 0;
    for (const c of chimneys) {
      i++;
      if (!this.smoky[i % this.smoky.length] || c.x < view.x0 - 60 || c.x > view.x1 + 20 || c.y < view.y0 - 40 || c.y > view.y1) continue;
      const ph = (i % 11) / 11;
      // where this chimney is in its fifth of a cycle (reduced motion: the still plume, its puffs evenly spaced)
      const u = reduced ? 0.5 / n : (((t * rate + ph) % (1 / n)) + 1 / n) % (1 / n);
      const f = Math.min(F - 1, Math.floor(u * n * F));
      ctx.drawImage(p.cv, f * p.fw + 1, 1, p.fw - 2, p.fh - 2, c.x + p.ux0 * c.s, c.y + p.uy0 * c.s, p.uw * c.s, p.uh * c.s);
    }
  }

  /** the plume strip for this weather: frame f holds the puffs at ages f/(n F) + k/n, in units of a chimney's size */
  private smokeFor(wind: number, over: number, res0: number): { cv: HTMLCanvasElement; key: string; fw: number; fh: number; ux0: number; uy0: number; uw: number; uh: number; res: number; at: number } {
    // (the size in steps of a quarter octave, rounded up: a zoom does not repaint the strip every frame)
    const res = Math.pow(2, Math.ceil(Math.log2(res0) * 4) / 4);
    const slot = Math.round(Math.log2(res) * 4);
    const prev = this.smokeStrips.get(slot);
    const key = `${wind}|${over}|${slot}`;
    if (prev && prev.key === key) return prev;
    // (and no more than about three times a second: in a storm the weather moves a step nearly every frame, and a strip
    // repainted and then drawn by a hundred chimneys in the same frame stalls the GPU each time: 6 ms a frame on an
    // integrated GPU, 2026-11-30. The plume's lean changes far too slowly for the wait to show.)
    const now = performance.now();
    if (prev && now - prev.at < 330) return prev;
    if (!prev && this.smokeStrips.size > 5) this.smokeStrips.delete(this.smokeStrips.keys().next().value!);
    const n = PLUME_PUFFS;
    const F = PLUME_FRAMES;
    const lean = 14 + 60 * wind;
    const rise = 34 * (1 - 0.55 * wind);
    // the plume's reach: a puff starts 1.6 units across at the pot and grows to 9.1 as it drifts off
    // (the smoke leans to the left: the wind comes from the right, as the sea and the clouds do)
    const ux0 = -(lean + 12);
    const uy0 = -rise - 9;
    const uw = 2 - ux0;
    const uh = 2 - uy0;
    // a pixel of padding round each frame, so neighbours never bleed into one another when it is scaled
    const fw = Math.ceil(uw * res) + 2;
    const fh = Math.ceil(uh * res) + 2;
    const cv = prev && prev.cv.width === fw * F && prev.cv.height === fh ? prev.cv : makeDrawCanvas(fw * F, fh);
    const g = cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = true;
    const sx = (fw - 2) / uw;
    const sy = (fh - 2) / uh;
    for (let f = 0; f < F; f++) {
      g.setTransform(sx, 0, 0, sy, f * fw + 1 - ux0 * sx, 1 - uy0 * sy);
      for (let k = 0; k < n; k++) {
        const age = (f + 0.5) / (n * F) + k / n;
        const x = -(age * 0.35 + age * age * 0.65) * lean;
        const y = -(1 - Math.pow(1 - age, 1.6)) * rise;
        const r = 1.6 + age * 7.5;
        g.globalAlpha = Math.pow(1 - age, 1.3) * Math.min(1, age * 8) * (0.62 + 0.25 * over);
        g.drawImage(this.puff!, x - r, y - r * 0.85, r * 2, r * 1.7);
      }
    }
    g.globalAlpha = 1;
    const made = { cv, key, fw, fh, ux0, uy0, uw, uh, res, at: now };
    this.smokeStrips.set(slot, made);
    return made;
  }

  /** the two lamp layers mixed at the weather's current levels, kept until the levels move (one blit a frame); the
   *  layers cover the world rect (x, y, w, h) and are drawn under the current transform */
  private lampMix: { cv: HTMLCanvasElement; a: number; b: number; w: number; src: HTMLCanvasElement } | null = null;
  /** the lamp layers' GPU copies (made once for a town's layers) */
  private lampCopies: { src: HTMLCanvasElement; early: HTMLCanvasElement; late: HTMLCanvasElement; wet: HTMLCanvasElement | null } | null = null;
  private lampGpu(l: { early: HTMLCanvasElement; late: HTMLCanvasElement; wet?: HTMLCanvasElement }): { early: HTMLCanvasElement; late: HTMLCanvasElement; wet: HTMLCanvasElement | null } {
    if (!this.lampCopies || this.lampCopies.src !== l.early) {
      this.lampCopies = { src: l.early, early: toGpu(l.early), late: toGpu(l.late), wet: l.wet ? toGpu(l.wet) : null };
    }
    return this.lampCopies;
  }

  /** the lamps lit behind the town's windows, warming as the weather darkens: two layers, each fading in at its own level */
  drawLamps(ctx: CanvasRenderingContext2D, lamps: { early: HTMLCanvasElement; late: HTMLCanvasElement; wet?: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null, env: Env): void {
    if (!lamps) return;
    const dark = clamp(env.storm * 0.95 + env.overcast * 0.38, 0, 1);
    const sm = (v: number) => {
      const q = clamp(v, 0, 1);
      return q * q * (3 - 2 * q);
    };
    // quantized so the mix is rebuilt only when a level really moves
    const a = Math.round(sm((dark - 0.18) / 0.4) * 40) / 40;
    const b = Math.round(sm((dark - 0.5) / 0.35) * 40) / 40;
    // the rain lying on the street and lanes, shining as the storm comes on
    const w = lamps.wet ? Math.round(sm((env.storm * 0.9 + env.overcast * 0.25 - 0.15) / 0.5) * 40) / 40 : 0;
    if (a < 0.01 && w < 0.01) return;
    let m = this.lampMix;
    if (!m || m.src !== lamps.early || m.a !== a || m.b !== b || m.w !== w) {
      // (mixed on the GPU from GPU copies of the layers: a CPU canvas re-mixed as a storm comes on was uploaded whole
      // at each step, a millisecond and more on an integrated GPU)
      const cv = m && m.src === lamps.early ? m.cv : makeDrawCanvas(lamps.early.width, lamps.early.height);
      const gl = this.lampGpu(lamps);
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, cv.width, cv.height);
      if (w > 0.01 && gl.wet) {
        g.globalAlpha = w;
        g.drawImage(gl.wet, 0, 0);
      }
      g.globalAlpha = a;
      g.drawImage(gl.early, 0, 0);
      if (b > 0.01) {
        g.globalAlpha = b;
        g.drawImage(gl.late, 0, 0);
      }
      m = this.lampMix = { cv, a, b, w, src: lamps.early };
    }
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(m.cv, lamps.x, lamps.y, lamps.w, lamps.h);
  }

  /** spray bursting over the harbor wall and round the lighthouse's foot, bigger in a squall */
  drawSpray(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    const lvl = clamp(env.squall * 1.25 + env.storm * 0.62 - 0.08, 0, 1);
    if (lvl < 0.02) return;
    ctx.imageSmoothingEnabled = true;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = i < 4 ? LIGHTHOUSE.x - 30 + i * 20 : MOLE.rootX + 40 + ((i - 4) * (MOLE.tipX - MOLE.rootX - 90)) / (n - 5);
      if (x < view.x0 - 40 || x > view.x1 + 40) continue;
      const per = 2.6 + (i % 5) * 0.37;
      const cyc = (t / per + i * 0.173) % 1;
      // each emitter bursts for the first part of its cycle, harder the higher the level
      const burst = cyc < 0.55 ? Math.sin((cyc / 0.55) * Math.PI) : 0;
      const gate = clamp((lvl - (i % 4) * 0.12) * 1.6, 0, 1);
      const a = burst * gate;
      if (a < 0.03) continue;
      const yWall = QUAY_FRONT.copeY - (i < 4 ? 2 : 6);
      const sc = (i < 4 ? 0.85 : 0.75) * (0.6 + 0.6 * lvl);
      const sp = this.plume[i % this.plume.length]!;
      const rise = Math.sin((cyc / 0.55) * Math.PI * 0.5) * 18 * sc;
      ctx.globalAlpha = clamp(a * 0.7, 0, 0.7);
      ctx.drawImage(sp.cv, x - (sp.w * sc) / 2 - (cyc * 14 * env.wind) * sc, yWall - rise - sp.h * sc + 10 * sc, sp.w * sc, sp.h * sc);
      // droplets thrown up and blown over the wall, falling under gravity
      ctx.fillStyle = '#F8FAF6';
      for (let k = 0; k < 9; k++) {
        const ph = (cyc * 1.6 + k * 0.11) % 1;
        const vx = (3 + k * 2.2 + env.wind * 22) * sc;
        const vy = (30 + k * 6) * sc;
        const px = x - vx * ph * 1.4;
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
   * The surf on the rocks along the coast (world units): foam lapping each rock's foot as the swell rises and drains,
   * and now and then a wave bursting up over it, more and higher as the wind gets up (the lee shore is never quiet).
   * `pts` are the rocks' feet; `k(x)` how exposed the rock is (1 on the lee shore).
   */
  drawSurf(ctx: CanvasRenderingContext2D, pts: readonly [number, number][], k: (x: number) => number, env: Env, t: number, view: View): void {
    if (!this.foam.length || !this.plume.length) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const lvl = clamp(0.25 + env.storm * 0.75 + env.squall * 0.3, 0, 1.2);
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i]!;
      if (x < view.x0 - 40 || x > view.x1 + 40) continue;
      const e = k(x);
      const surge = clamp(0.5 - swellAt(x, y, t, env) * 0.3, 0, 1);
      const f = this.foam[i % this.foam.length]!;
      const fs = (0.32 + 0.22 * e) * (0.8 + 0.5 * surge);
      ctx.globalAlpha = clamp((0.25 + 0.45 * surge) * (0.5 + 0.5 * e), 0, 0.9);
      ctx.drawImage(f.cv, x - f.w * fs * 0.5, y - f.h * fs * 0.5 + 1, f.w * fs, f.h * fs);
      // a wave bursting on the rock: a short cycle of its own, rising fast and falling back
      const per = 3.1 + (i % 7) * 0.53;
      const cyc = (t / per + i * 0.137) % 1;
      if (cyc > 0.4) continue;
      const gate = clamp((lvl * (0.45 + 0.55 * e) - ((i * 0.61) % 1) * 0.55) * 1.8, 0, 1);
      const a = Math.sin((cyc / 0.4) * Math.PI) * gate;
      if (a < 0.03) continue;
      const sp = this.plume[i % this.plume.length]!;
      const sc = (0.1 + 0.12 * e) * (0.7 + 0.6 * lvl);
      const rise = Math.sin((cyc / 0.4) * Math.PI * 0.5);
      ctx.globalAlpha = clamp(a * 0.75, 0, 0.75);
      ctx.drawImage(sp.cv, x - (sp.w * sc) / 2 - cyc * 10 * env.wind * sc, y + 1 - sp.h * sc * (0.35 + 0.65 * rise), sp.w * sc, sp.h * sc * (0.35 + 0.65 * rise));
    }
    ctx.globalAlpha = 1;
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
}
