/**
 * The fleet at sea: each boat of the reader's fleet is an agent that holds a place in the bay (geom.ts: fleetSlots), sails
 * in from beyond the left edge when it joins the fleet, sails out when it leaves, and rides the swell the sea's marks
 * ride. Boats steer (arrive at their place, keep clear of one another and of the mole and the quay), so none ever
 * passes through another or through the harbor wall, and none pops in or out: they come and go past the edge of the
 * picture. A scrub or reduced motion places everything settled.
 *
 * Condition is read from the frame, smoothly: how laden (a log scale of the multiple: see loadLevel) sets how low the boat
 * rides and how many crates, nets and fish it carries; how battered (the drawdown from its own peak) sets a list, water
 * shipped, holes and patches in the sail, and a broken rail. No boat ever sinks: the worst is low, listing and tattered.
 */
import type { BoatState } from '../types';
import { Rand, clamp, hashSeed } from '../../scene/prng';
import { SEA_EXIT_X, depthScale, fleetSlotsFor, waterFree, MOLE, moleY } from './geom';
import { boltLight, boltTop, drawBolt, drawEmbers, drawScorch, scorch, strikeHeel, type Flash, type Strike } from './lightning';
import { paintBoat, paintCargo, paintWater, deckY, gun, specFor, type BoatArt, type Cargo, type Part, type WaterSprites } from './boatArt';
import { swellAt, swellSlope } from './sea';
import type { Env } from './env';

/**
 * How laden a boat is, 0 … 1: ONE shared, monotonic, compressed scale. The multiples run from under 1 to about 480, so the
 * picture uses their logarithm (a boat at 10 times its stake carries about half a full load, at 100 times about four fifths).
 * The page discloses this as illustrative; the labels carry the exact figures.
 */
export function loadLevel(multiple: number): number {
  const m = Math.max(multiple, 0.5);
  return clamp(0.06 + 0.94 * (Math.log(m / 0.5) / Math.log(480 / 0.5)), 0, 1);
}

const safeLv = (p: Part, l: number): HTMLCanvasElement => p.lv[Math.min(l, p.lv.length - 1)]!;

const sm = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

export interface View {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

interface Agent {
  industry: number;
  seed: number;
  art: BoatArt | null;
  slot: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0 bow to the left … 1 bow to the right (cos of pi*yaw is the hull's width) */
  yaw: number;
  mode: 'wait' | 'in' | 'at' | 'out';
  delay: number;
  /** smoothed condition */
  load: number;
  dd: number;
  phase: number;
  jit: number;
  list: number;
  /** a lightning strike on its own clock (wall seconds), or none */
  strike: Strike | null;
  /** where the boat is drawn this frame (for anchors) */
  dx: number;
  dy: number;
  ds: number;
  /** drawn this frame: a boat not yet painted, still waiting to sail in or off past the picture's edge has no anchor
   *  (its name is hidden until its boat is there) */
  vis: boolean;
}

export class Fleet {
  private agents = new Map<number, Agent>();
  private arts = new Map<number, BoatArt>();
  private cargo: Cargo | null = null;
  private water: WaterSprites | null = null;
  private q = 1;
  /** the flashes of this frame's bolts (for the light they throw, drawn over everything) */
  flashes: Flash[] = [];

  /** strike a boat that is on the water (not sailing in or out); false when it cannot be struck now */
  strike(industry: number, st: Strike): boolean {
    const a = this.agents.get(industry);
    if (!a || a.mode !== 'at' || !(a.art ?? this.arts.get(industry))) return false;
    a.strike = st;
    return true;
  }

  /** forget every strike (a scrub or reduced motion places the month without them) */
  clearStrikes(): void {
    for (const a of this.agents.values()) a.strike = null;
    this.flashes = [];
  }

  /**
   * Paint the shared sprites and the boats of the first frame (the ones the reader sees at once), then carry on painting the
   * other boats in the background, a few at a time: the promise resolves when the first fleet is ready. A boat whose sprite
   * is not painted yet simply waits offscreen (it is not in the picture), so nothing pops.
   */
  async prepare(q: number, tick: () => Promise<void>, alive: () => boolean, first: number[]): Promise<void> {
    this.q = Math.min(q, 2.2);
    this.arts.clear();
    this.cargo = paintCargo(this.q);
    await tick();
    this.water = paintWater(this.q);
    await tick();
    const order: number[] = [...new Set([...first, ...Array.from({ length: 49 }, (_, i) => i)])].filter((i) => i >= 0 && i < 49);
    const paintOne = (i: number): void => {
      this.arts.set(i, paintBoat(specFor(i), this.q));
      const a = this.agents.get(i);
      if (a) a.art = this.arts.get(i)!;
    };
    for (const i of first) {
      if (!alive()) return;
      if (!this.arts.has(i)) {
        paintOne(i);
        await tick();
      }
    }
    const rest = order.filter((i) => !this.arts.has(i));
    void (async () => {
      for (const i of rest) {
        if (!alive()) return;
        paintOne(i);
        await tick();
      }
    })();
  }

  /** forget everything placed (a new size: boats keep their places, but sprites are new) */
  attach(): void {
    for (const a of this.agents.values()) a.art = this.arts.get(a.industry) ?? null;
  }

  /** is this boat in the picture (sailing, at its place), for the name tag's anchor */
  position(industry: number): { x: number; y: number; s: number } | null {
    const a = this.agents.get(industry);
    if (!a || a.mode === 'out' || a.mode === 'wait' || !a.vis) return null;
    return { x: a.dx, y: a.dy, s: a.ds };
  }

  /** the lowest a boat may lie (world y) on this screen: see fleetSlotsFor */
  private floor = Infinity;
  setFloor(y: number): void {
    this.floor = y;
  }
  private slots() {
    return fleetSlotsFor(this.floor);
  }

  private spawn(b: BoatState, slot: number, view: View, rnd: Rand, settled: boolean): Agent {
    const sl = this.slots()[slot]!;
    const a: Agent = {
      industry: b.industry,
      seed: hashSeed(b.industry, 77),
      art: this.arts.get(b.industry) ?? null,
      slot,
      x: settled ? sl.x : view.x0 - 140 - rnd.range(0, 60),
      y: settled ? sl.y : sl.y + rnd.range(-6, 6) * sl.s,
      vx: 0,
      vy: 0,
      yaw: settled ? 0 : 1,
      mode: settled ? 'at' : 'wait',
      strike: null,
      delay: settled ? 0 : rnd.range(0, 2.4),
      load: loadLevel(b.multiple),
      dd: b.drawdown,
      phase: (hashSeed(b.industry, 5) % 628) / 100,
      jit: 0.94 + ((hashSeed(b.industry, 6) % 100) / 100) * 0.14,
      list: ((hashSeed(b.industry, 8) % 2) * 2 - 1) * (0.05 + (hashSeed(b.industry, 9) % 100) / 1600),
      dx: 0,
      vis: false,
      dy: 0,
      ds: 1,
    };
    return a;
  }

  /** reconcile the agents with the frame's fleet and move them; `settled` places everything at its slot */
  update(dt: number, boats: BoatState[], view: View, settled: boolean, env: Env, tSec: number): void {
    const n = boats.length;
    const rnd = new Rand(hashSeed(n, 41, Math.floor(tSec * 3)));
    const want = new Map<number, BoatState>();
    for (const b of boats) want.set(b.industry, b);
    if (settled) {
      // everything at rest in its place: boats that left are gone, new ones are there
      for (const [k, a] of this.agents) if (!want.has(k) || a.mode === 'out') this.agents.delete(k);
    }
    // boats leaving the fleet go out leftmost first (a queue: nobody sails through the boat ahead of it)
    const leaving = [...this.agents.values()].filter((a) => !want.has(a.industry) && a.mode !== 'out').sort((p, q) => p.x - q.x);
    leaving.forEach((a, i) => {
      a.mode = 'out';
      a.slot = -1;
      a.delay = i * 0.11 + rnd.range(0, 0.4);
    });
    // which places are taken by boats that stay
    const used = new Set<number>();
    for (const b of boats) {
      const a = this.agents.get(b.industry);
      if (a && a.slot >= 0 && a.slot < n && !used.has(a.slot)) used.add(a.slot);
      else if (a) a.slot = -1;
    }
    const free: number[] = [];
    for (let i = 0; i < n; i++) if (!used.has(i)) free.push(i);
    // boats joining sail in the farthest place first, so none has to pass through one already in place
    let joinRank = 0;
    for (const b of boats) {
      let a = this.agents.get(b.industry);
      if (!a) {
        a = this.spawn(b, free.shift() ?? 0, view, rnd, settled);
        if (!settled) a.delay = joinRank++ * 0.09 + rnd.range(0, 0.4);
        this.agents.set(b.industry, a);
      } else if (a.slot < 0) {
        a.slot = free.shift() ?? 0;
        if (a.mode === 'out') a.mode = 'in';
        else if (settled) a.mode = 'at';
        else a.mode = 'in';
      }
      if (settled) {
        const sl = this.slots()[a.slot]!;
        a.x = sl.x;
        a.y = sl.y;
        a.vx = a.vy = 0;
        a.yaw = 0;
        a.mode = 'at';
        a.load = loadLevel(b.multiple);
        a.dd = b.drawdown;
      } else {
        const k = Math.min(1, dt * 3.2);
        a.load += (loadLevel(b.multiple) - a.load) * k;
        a.dd += (b.drawdown - a.dd) * k;
      }
    }
    if (settled) {
      return;
    }
    // motion
    const list = [...this.agents.values()];
    for (const a of list) {
      if (a.mode === 'wait') {
        a.delay -= dt;
        if (a.delay <= 0) a.mode = 'in';
        a.vx = 0;
        continue;
      }
      if (!this.arts.has(a.industry) && a.mode === 'in') {
        a.vx = a.vy = 0;
        continue;
      }
      const s = depthScale(a.y);
      let tx: number;
      let ty: number;
      if (a.mode === 'out') {
        a.delay -= dt;
        tx = view.x0 - 260;
        ty = a.y;
        if (a.delay > 0) {
          tx = a.x;
        }
      } else {
        const sl = this.slots()[a.slot]!;
        tx = sl.x + (a.mode === 'at' ? 2.5 * Math.sin(tSec * 0.31 + a.phase) * sl.s : 0);
        ty = sl.y + (a.mode === 'at' ? 1.2 * Math.sin(tSec * 0.23 + a.phase * 2) * sl.s : 0);
      }
      const dxT = tx - a.x;
      const dyT = ty - a.y;
      const dist = Math.hypot(dxT, dyT);
      const vmax = (92 + 26 * ((a.seed % 7) / 7)) * (0.5 + 0.62 * s);
      let want = Math.min(vmax, dist * 1.2 + (a.mode === 'out' ? vmax : 0));
      if (a.mode === 'out' && a.delay <= 0) want = vmax;
      let wvx = dist > 0.5 ? (dxT / dist) * want : 0;
      let wvy = dist > 0.5 ? (dyT / dist) * want : 0;
      // keep clear of the others: an ellipse (long in x) around each boat pushes the pair apart, felt at the boat's
      // position and a moment ahead of it (so it swings round a boat in its way before reaching it, not through it)
      const lx = a.x + a.vx * 0.9;
      const ly = a.y + a.vy * 0.9;
      for (const b of list) {
        if (b === a || b.mode === 'wait') continue;
        const sb = depthScale(b.y);
        const rx = 44 * (s + sb);
        const ry = 20 * (s + sb);
        // a boat under way gives way to one lying at its place (which only drifts a little aside)
        const give = a.mode === 'at' ? (b.mode === 'at' ? 0.5 : 0.2) : 1;
        for (const [px, py, w] of [[a.x, a.y, 1], [lx, ly, 0.8]] as [number, number, number][]) {
          const ex = (px - b.x) / rx;
          const ey = (py - b.y) / ry;
          const e2 = ex * ex + ey * ey;
          if (e2 < 1.7 && e2 > 1e-4) {
            const l = Math.sqrt(e2);
            const push = (1.3 - Math.min(1.3, l)) * vmax * 3.4 * give * w;
            // sideways (in y) first: a boat passes in front of or behind another, not through it
            wvx += (ex / l) * push * 0.45;
            wvy += (ey === 0 ? 1 : Math.sign(ey)) * Math.abs(ey / l) * push * 1.6 + (ey / l) * push * 0.4;
          }
        }
      }
      // never into the mole, the quay or the shore: lean back toward open water
      if (!waterFree(a.x, a.y, s)) {
        wvy += 70 * s;
        if (a.x > 700) wvx -= 50 * s;
      }
      const acc = vmax * 1.1;
      const ax = clamp(wvx - a.vx, -acc * dt, acc * dt);
      const ay = clamp(wvy - a.vy, -acc * dt, acc * dt);
      a.vx += ax;
      a.vy += ay;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      // a boat in the bay stays on its side of the mole
      if (a.x > MOLE.tipX - 40 && a.y < moleY(Math.min(a.x, MOLE.rootX)) + 18 * s && a.mode !== 'out') a.y = moleY(Math.min(a.x, MOLE.rootX)) + 18 * s;
      const sp = Math.hypot(a.vx, a.vy);
      if (a.mode === 'in' && dist < 2.5 && sp < 6) a.mode = 'at';
      // the turn: bow to the right while sailing in (or re-placing) to the right, bow to the wind (left) otherwise
      const yawTo = a.vx > 9 ? 1 : a.vx < -9 ? 0 : a.mode === 'at' || a.mode === 'out' ? 0 : a.yaw > 0.5 ? 1 : 0;
      const rate = a.mode === 'at' ? 0.7 : 1.5;
      a.yaw += clamp(yawTo - a.yaw, -rate * dt, rate * dt);
    }
    // boats that have left the picture are gone
    for (const [k, a] of this.agents) if (a.mode === 'out' && a.delay <= 0 && a.x < view.x0 - 240) this.agents.delete(k);
    void env;
  }

  /** draw every boat, far to near */
  draw(ctx: CanvasRenderingContext2D, env: Env, t: number, view: View): void {
    const water = this.water;
    const cargo = this.cargo;
    if (!water || !cargo) return;
    for (const a of this.agents.values()) a.vis = false;
    const list = [...this.agents.values()].filter((a) => a.mode !== 'wait').sort((a, b) => a.y - b.y);
    this.flashes = [];
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    for (const a of list) {
      const art = a.art ?? this.arts.get(a.industry) ?? null;
      if (!art) continue;
      a.art = art;
      const s = depthScale(a.y) * a.jit * (a.slot === 0 ? 1.14 : 1);
      if (a.x < view.x0 - 140 || a.x > view.x1 + 140) continue;
      const sp = Math.hypot(a.vx, a.vy);
      // the sea under the boat: where the surface is, and how the boat sits in it
      const yw = a.y + swellAt(a.x, a.y, t, env);
      const slope = swellSlope(a.x, a.y, t, env);
      const storm = env.storm;
      const heave = Math.sin(t * 1.25 + a.phase) * (0.7 + 2.6 * storm + 1.4 * env.squall) * s;
      // a lightning strike: its age on the wall clock (it knocks the boat over, scorches its sail, then is done)
      const st = a.strike;
      const age = st ? t - st.t0 : -1;
      if (st && age > 5) a.strike = null;
      const knock = st ? st.side * strikeHeel(age) : 0;
      const pitch = clamp(slope * 0.3 + Math.sin(t * 1.1 + a.phase * 1.7) * (0.012 + 0.06 * storm + 0.04 * env.squall) + a.list * clamp(a.dd * 1.5, 0, 1), -0.2, 0.2) + knock;
      const sc = st ? scorch(age) : 0;
      // (the burn is painted on the sail as it is: the torn sail and its patches stay the drawdown's own story)
      const dm = sm((a.dd - 0.12) / 0.5);
      // lower in the water as it fills with catch, and as water is shipped
      const sink = (-1.6 + 4.4 * a.load + 3.2 * clamp(a.dd * 1.3, 0, 1)) * s;
      const sx = Math.cos(Math.PI * a.yaw);
      const sgn = sx < 0 ? -1 : 1;
      const wsx = sgn * Math.max(0.2, Math.abs(sx));
      a.dx = a.x;
      a.dy = yw - 12 * s;
      a.ds = s;
      a.vis = true;
      // the soft shadow and a wake (behind a boat that is under way)
      ctx.globalAlpha = 0.55;
      this.put(ctx, water.shadow, a.x, yw + 1.5 * s, s * 1.0, s * 1.0, s);
      if (sp > 8) {
        ctx.globalAlpha = clamp(sp / 80, 0, 1) * 0.8;
        const dir = a.vx >= 0 ? -1 : 1;
        ctx.save();
        ctx.translate(a.x, yw + 1.5 * s);
        ctx.scale(-dir * s * 0.9, s * 0.9);
        const lvl = this.level(water.wake, s * 0.9);
        ctx.drawImage(safeLv(water.wake, lvl), water.wake.ox, water.wake.oy, water.wake.w, water.wake.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(a.x, yw + sink + heave);
      ctx.rotate(pitch);
      ctx.scale(wsx * s, s);
      const lvl = this.level(art.back, s * Math.max(0.3, Math.abs(wsx)));
      this.put0(ctx, art.back, lvl);
      this.drawCargo(ctx, art, a, cargo, lvl);
      this.put0(ctx, art.front, lvl);
      // the net draped over the side aft, once the catch is large
      if (a.load > 0.5) {
        const k = sm((a.load - 0.5) / 0.14);
        const net = cargo.nets[(art.spec.seed >>> 3) % cargo.nets.length]!;
        const nx = art.spec.cargo[1] - 8;
        ctx.save();
        ctx.translate(nx, gun(nx) + 3);
        ctx.scale(k * (0.7 + 0.5 * clamp((a.load - 0.5) / 0.5, 0, 1)), k * (0.7 + 0.5 * clamp((a.load - 0.5) / 0.5, 0, 1)));
        ctx.drawImage(net.lv[this.level(net, s * 0.7)]!, net.ox, net.oy, net.w, net.h);
        ctx.restore();
      }
      // the rig: flutters with the wind, whole or torn (cross-faded so holes open continuously), and its patches
      if (art.sail) {
        const wind = env.wind;
        const fl = (0.012 + 0.05 * wind + 0.03 * env.squall) * Math.sin(t * (2.2 + wind * 5) + a.phase);
        ctx.save();
        ctx.translate(art.mast[0], art.mast[1]);
        ctx.transform(1, 0, fl, 1, 0, 0);
        ctx.translate(-art.mast[0], -art.mast[1]);
        if (dm < 0.999) {
          ctx.globalAlpha = 1 - dm;
          this.put0(ctx, art.sail, lvl);
        }
        if (dm > 0.001 && art.sailTorn) {
          ctx.globalAlpha = 1;
          this.put0(ctx, art.sailTorn, lvl);
        }
        ctx.globalAlpha = 1;
        // the scorch and the hole burnt near the sail's head, embers glowing in its rim at first
        if (sc > 0.01 && st) {
          const sp2 = art.sail;
          drawScorch(ctx, sp2.ox + sp2.w * 0.5, sp2.oy + sp2.h * 0.28, Math.min(sp2.w, sp2.h) * 0.16, sc, clamp(1 - age / 1.2, 0, 1), st.seed);
        }
        for (const p of art.patches) {
          const v = sm((a.dd - p.at) / 0.1);
          if (v <= 0.01) continue;
          ctx.save();
          ctx.translate(p.part.ox + p.part.w / 2, p.part.oy + p.part.h / 2);
          ctx.scale(v, v);
          ctx.globalAlpha = v;
          ctx.drawImage(safeLv(p.part, lvl), -p.part.w / 2, -p.part.h / 2, p.part.w, p.part.h);
          ctx.restore();
        }
        ctx.restore();
      }
      // a pennant at the masthead, streaming with the wind (and ragged when battered)
      if (art.flag) {
        const [fx, fy] = art.flag;
        const len = 9 + 4 * env.wind;
        const fo = Math.sin(t * (5 + env.wind * 6) + a.phase) * (0.8 + 1.8 * env.wind);
        ctx.fillStyle = art.spec.accent;
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + len * 0.5, fy + fo, fx + len, fy + 1.2 + fo * 1.4 + dm * 0.8);
        ctx.quadraticCurveTo(fx + len * 0.5, fy + 3.4 + fo * 0.6, fx, fy + 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // a broken rail when the boat is badly battered: snapped stubs and a trailing line
      if (a.dd > 0.45) {
        const v = sm((a.dd - 0.45) / 0.2);
        ctx.globalAlpha = v;
        const bx = 14;
        const by = gun(bx);
        ctx.fillStyle = '#3A2A1C';
        ctx.beginPath();
        ctx.moveTo(bx - 3, by - 1.6);
        ctx.lineTo(bx - 1, by + 1.8);
        ctx.lineTo(bx + 0.5, by - 0.4);
        ctx.lineTo(bx + 2.6, by + 2.2);
        ctx.lineTo(bx + 4, by - 1.4);
        ctx.lineTo(bx + 3, by - 2.4);
        ctx.lineTo(bx - 1, by - 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,30,22,0.7)';
        ctx.lineWidth = 0.4;
        ctx.beginPath();
        ctx.moveTo(bx + 2, by + 1.6);
        ctx.quadraticCurveTo(bx + 6, by + 6, bx + 3, by + 9 + Math.sin(t * 2 + a.phase));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // the marks, upright (undoing the mirror when the bow points right)
      const m = art.marks;
      const ml = this.level(m.bow, s);
      for (const [part, px, py] of [[m.bow, m.bowX, m.bowY], [m.stern, m.sternX, m.sternY]] as [Part, number, number][]) {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(sgn, 1);
        ctx.drawImage(part.lv[Math.min(ml, part.lv.length - 1)]!, part.ox, part.oy, part.w, part.h);
        ctx.restore();
      }
      ctx.restore();
      // the bolt to the masthead, the sparks and smoke there, and the flash it throws (for the light, drawn later)
      if (st && age >= 0 && age < 2.3) {
        const fx = art.spec.mastX;
        const fy = -art.spec.mastH - 3;
        const by = yw + sink + heave;
        const lx = fx * wsx * s;
        const ly = fy * s;
        const c = Math.cos(pitch);
        const sn = Math.sin(pitch);
        const mx = a.x + lx * c - ly * sn;
        const my = by + lx * sn + ly * c;
        drawBolt(ctx, st, age, mx, my, s);
        drawEmbers(ctx, st, age, mx, my, s, env.wind);
        if (!art.sail && sc > 0.01) drawScorch(ctx, mx, my + 3 * s, 2.2 * s, sc, clamp(1 - age / 1.2, 0, 1), st.seed);
        const k = boltLight(age / st.pace);
        if (k > 0.02) {
          const tp = boltTop(st, mx, s);
          this.flashes.push({ x: mx, y: my, topX: tp[0], topY: tp[1], s, k });
        }
      }
      // the water's lip over the hull's foot, and the bow wave when under way or when the sea is running
      const lip = water.lip[(a.seed >>> 2) % water.lip.length]!;
      ctx.save();
      ctx.translate(a.x, yw + 1.0 * s + Math.sin(t * 1.7 + a.phase * 2) * 0.5 * s * env.swell);
      ctx.scale(s * (1.0 + 0.18 * Math.sin(a.phase)), s);
      ctx.globalAlpha = 0.95;
      const ll = this.level(lip, s);
      ctx.drawImage(lip.lv[ll]!, lip.ox, lip.oy, lip.w, lip.h);
      ctx.restore();
      const spray = clamp(sp / 70, 0, 1) * 0.8 + storm * Math.max(0, Math.sin(t * 1.1 + a.phase * 1.7)) * 0.9 + env.squall * 0.4;
      if (spray > 0.04) {
        ctx.save();
        ctx.translate(a.x + wsx * -44 * s, yw + (-2 - 3 * Math.max(0, Math.sin(t * 1.1 + a.phase * 1.7))) * s);
        ctx.scale(-sgn * s * (1 + storm * 0.8), s * (1 + storm * 1.2));
        ctx.globalAlpha = clamp(spray, 0, 1);
        const bl = this.level(water.bow, s);
        ctx.drawImage(water.bow.lv[bl]!, water.bow.ox, water.bow.oy, water.bow.w, water.bow.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawCargo(ctx: CanvasRenderingContext2D, art: BoatArt, a: Agent, cargo: Cargo, lvl: number): void {
    const L = a.load;
    // barrels at the aft end once there is a little to carry, then the crates by tiers, then a heap on top
    const [cx0, cx1] = art.spec.cargo;
    if (L > 0.22) {
      const k = sm((L - 0.22) / 0.06);
      const b = cargo.barrels[art.spec.seed % 2]!;
      ctx.save();
      ctx.translate(cx1 + 3, deckY(cx1) + 1.5);
      ctx.scale(k, k);
      ctx.drawImage(safeLv(b, lvl), b.ox, b.oy, b.w, b.h);
      ctx.restore();
    }
    for (const sl of art.slots) {
      const u = sm((L - sl.at) / 0.07);
      if (u <= 0.01) continue;
      const c = cargo.crates[sl.kind]!;
      ctx.save();
      ctx.translate(sl.x, deckY(sl.x) + 1.4 - sl.tier * 7.4);
      ctx.scale(sl.s * u * (sl.flip ? -1 : 1), sl.s * u);
      ctx.drawImage(safeLv(c, lvl), c.ox, c.oy, c.w, c.h);
      ctx.restore();
    }
    if (L > 0.86) {
      const k = sm((L - 0.86) / 0.1);
      const h = cargo.heap[art.spec.seed % cargo.heap.length]!;
      const hx = (cx0 + cx1) / 2 - 8;
      ctx.save();
      ctx.translate(hx, deckY(hx) + 1.4 - 3 * 7.2);
      ctx.scale(k, k);
      ctx.drawImage(safeLv(h, lvl), h.ox, h.oy, h.w, h.h);
      ctx.restore();
    }
  }

  /** mip level for a part drawn at this scale: the smallest sprite that is still at least as sharp as the screen needs */
  private level(p: Part, drawScale: number): number {
    // screen pixels per unit is ~ drawScale * S; the part has q px per unit: pick by ratio q / (drawScale * need)
    const ratio = p.q / Math.max(0.05, drawScale * this.q);
    return clamp(Math.floor(Math.log2(Math.max(1, ratio * 1.0))), 0, p.lv.length - 1);
  }

  private put0(ctx: CanvasRenderingContext2D, p: Part, lvl: number): void {
    ctx.drawImage(p.lv[Math.min(lvl, p.lv.length - 1)]!, p.ox, p.oy, p.w, p.h);
  }

  private put(ctx: CanvasRenderingContext2D, p: Part, x: number, y: number, sx: number, sy: number, s: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.drawImage(p.lv[this.level(p, s)]!, p.ox, p.oy, p.w, p.h);
    ctx.restore();
  }

  /** dev: the closest pair of boats in the picture, in units of their keep-clear ellipse (below 1 they overlap) */
  minGap(): number {
    const l = [...this.agents.values()].filter((a) => a.mode !== 'wait' && a.x > -50);
    let m = Infinity;
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const a = l[i]!;
        const b = l[j]!;
        const s = depthScale(a.y) + depthScale(b.y);
        const ex = (a.x - b.x) / (44 * s);
        const ey = (a.y - b.y) / (20 * s);
        m = Math.min(m, Math.hypot(ex, ey));
      }
    }
    return m;
  }

  count(): number {
    return this.agents.size;
  }
}

export { SEA_EXIT_X };
