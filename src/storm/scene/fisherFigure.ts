/**
 * A fisherman's body: the orchard pickers' figure (src/orchard/scene/pickerFigure.ts, itself Brick by Brick's crew
 * figure: a real 3D skeleton drawn in the world's oblique projection, parts cached as sprites, see fisherArt.ts), with
 * the pickers' CMU-fitted walk (CMU 07_01 and 07_04: cadence, stride, knee bend, hip height) and the climber's footstep
 * gait (feet planted, never sliding; turns on the spot as pivot steps through the three-quarter views). Copied rather
 * than imported because the pickers' figure paints itself from the pickers' costumes. What is new here:
 * - each figure has its own size law (the quay's perspective, or the far harbor wall), and the gait runs in a space
 *   GS times the world's, so these small figures stride in the same proportion to their legs as the pickers (the
 *   shared gait floors its scale for small figures);
 * - a hunch (shoulders up, head down into the collar, the arms in to the body) for weather;
 * - a second head set (the smock's hood up), crossfaded in while a hand is at the head;
 * - the long coat's skirt, which the wind takes;
 * - things held (a fish box, the net) drawn in the figure's own depth order, between the torso and the forearms.
 *
 * The figure is a body that a director (fishermen.ts) steers every step: where to walk and which way to face (goTo),
 * where each hand should be (hold, in world coordinates) and how firmly, how much to crouch, lean and hunch, whether
 * to sit. Every one of these moves along its own eased path, so a director changing its mind never snaps anything.
 */
import { DIM, FOREARM, KAPPA, VIEWS } from '../../vine/scene/gardenerDims';
import { armsOf, type Arms } from '../../shared/cast/shape';
import { Gait, STANCE, type GaitGoal } from '../../snow/scene/climberGait';
import { LEG, WALK_BOB, WALK_PELVIS_ROLL, WALK_PELVIS_YAW, WALK_SWAY, WALK_THORAX_YAW, cyc, wristSwing } from '../../vine/scene/gardenerWalk';
import { Mover, Spring1, clamp, hash1, ik3, lerp, lerp3, norm3, softMin, sstep, sstep5, swing3, wrapPi, type IK3Out, type V3 } from '../../vine/scene/gardenerMath';
import type { FisherId, Part, Sprites } from './fisherArt';
import { Cached, r4 } from '../../orchard/scene/cache';

const PI = Math.PI;
/** the gait's space against the world's (see the header) */
const GS = 3;
const CROUCH_DROP = 24;
/** the walk's carriage, as the pickers' (fitted to CMU 07_01; see pickerFigure.ts) */
const WALK_DROP = 1.5;
const WALK_REACH = 1;
const WALK_LEAD = 0.09;
const ARM = 49;
const TORSO_W = 9.4;
const TORSO_D = 8;
const WALK_TURN = 2.0;

const mk = (): IK3Out => ({ joint: [0, 0, 0], end: [0, 0, 0], reach: true });

/** the step time for a speed when walking with a lead, from CMU subject 07 (see pickerFigure.ts) */
const GAIT_LEG = 54.2;
const CMU_WALK = { v: 1.7 * GAIT_LEG, T: 0.54, a: 0.76 } as const;
const STEP_MAX = 0.98;
const followLaw = (v: number): number => clamp(CMU_WALK.T * Math.pow(CMU_WALK.v / Math.max(v, 1), CMU_WALK.a), 0.42, 0.9);

/** a point in the world: x, depth y, and h above the ground */
export interface W3 {
  x: number;
  y: number;
  h: number;
}

/** something held or carried, drawn in the figure's depth order: `at` is its centre (world) */
export interface Held {
  at: W3;
  /** added to its depth key (negative: under the hands that hold it) */
  bias: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export class Figure {
  readonly id: FisherId;
  private set: Sprites | null = null;
  readonly gait: Gait;
  private readonly seed: number;
  /** world units per rig unit at a world y (the figure's size law) */
  private readonly scaleAt: (y: number) => number;

  readonly yaw = new Mover(0);
  private readonly twist = new Spring1(0);
  private readonly headYaw = new Spring1(0);
  private readonly look = new Spring1(0);
  readonly seat = new Mover(0);
  private readonly wWalk = new Mover(0);
  readonly wHold: [Mover, Mover] = [new Mover(0), new Mover(0)];
  private readonly crouchS = new Spring1(0);
  private readonly leanS = new Spring1(0);
  private readonly hunchS = new Spring1(0);
  private readonly sway = new Spring1(0);
  private readonly speed = new Spring1(0);
  private readonly swingN = new Spring1(0);
  private readonly swingF = new Spring1(0);
  readonly elev = new Mover(0);
  /** the hood: 0 down … 1 up (a crossfade of the head's two paintings, while a hand is at it) */
  readonly hood = new Mover(0);

  private goal: GaitGoal | null = null;
  private yawWant: number | null = null;
  private yawTrack = false;
  private stopAhead: { x: number; d: number } | null = null;
  private walkOK = true;
  private handT: [W3 | null, W3 | null] = [null, null];
  crouchT = 0;
  leanT = 0;
  hunchT = 0;
  /** where to look: a pitch (negative up) and a yaw offset, or null for the idle glances */
  lookT: { pitch: number; yaw: number } | null = null;
  /** idle glances (off for a figure whose looks a director sets) */
  glances = true;
  seatHip = 20;
  sitBack = 24;
  /** the coat's skirt in the wind: 0 still … 1 a gale; the wind's sign (+1 blowing to the right) */
  flap = 0;
  /** things held this frame (set by the director before drawing) */
  held: Held[] = [];

  clock = 0;
  private glanceAt = 4.2;
  private glanceUntil = 0;
  private glanceN = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private frameDt = 1 / 60;

  private S = 0.2;
  private wy = 500;
  private hipC: V3 = [0, 0, 60];
  private hips: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private knee: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private ankle: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private sUp: V3 = [0, 0, 1];
  private fTp: V3 = [1, 0, 0];
  private lT: V3 = [0, 1, 0];
  private neck: V3 = [0, 0, 100];
  /** where the arms hang (src/shared/cast/shape.ts) */
  private readonly arms: Arms;
  private shoulder: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private elbow: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private glove: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  private breath = 1;
  private fx = 0;
  private yawT = 0;
  private yawH = 0;
  reachErr = 0;
  private ikA = mk();
  private ikB = mk();
  private wsw: [number, number, number] = [0, 0, 0];
  private elbowDir: [V3, V3] = [[0, 0, -1], [0, 0, -1]];
  private snapElbows = true;
  private readonly cache = new Cached();
  private gen = 0;

  constructor(id: FisherId, woman: boolean, x: number, y: number, yaw: number, seed: number, scaleAt: (y: number) => number) {
    this.id = id;
    this.arms = armsOf(woman);
    this.seed = seed;
    this.scaleAt = scaleAt;
    this.gait = new Gait(x * GS, (y / KAPPA) * GS, yaw);
    this.gait.followLaw = followLaw;
    this.gait.stepMax = STEP_MAX * GAIT_LEG;
    this.yaw.snap(yaw);
    this.solve();
  }

  sprites(set: Sprites): void {
    if (set === this.set) return;
    this.set = set;
    this.gen++;
  }

  /** the hood views arrived (or any part changed): repaint the cached picture */
  touch(): void {
    this.gen++;
  }

  get painted(): boolean {
    return this.set !== null;
  }

  get hasHood(): boolean {
    return !!this.set?.hood;
  }

  /* ---------------------------------------------------------------- what a director reads */

  /** the pelvis's ground point (world) */
  pos(): { x: number; y: number } {
    return { x: this.gait.px / GS, y: (KAPPA * this.gait.pd) / GS };
  }

  /** world units per rig unit here */
  get scale(): number {
    return this.S;
  }

  /** where a hand is now (world) */
  hand(i: 0 | 1): W3 {
    return this.w3(this.glove[i]!);
  }

  /** a rig point (relative to the pelvis's ground point, rig units) in the world */
  private w3(g: V3): W3 {
    const p = this.scr(g);
    return { x: p[0], y: this.wy + this.S * KAPPA * g[1], h: this.S * g[2] + this.elev.v };
  }

  /** a point in the torso's frame: `a` forward, `b` to the figure's left, `h` up from the hip centre (rig units) */
  torsoPoint(a: number, b: number, h: number): W3 {
    const f = this.fTp;
    const l = this.lT;
    const u = this.sUp;
    const c = this.hipC;
    return this.w3([c[0] + f[0] * a + l[0] * b + u[0] * h, c[1] + f[1] * a + l[1] * b + u[1] * h, c[2] + f[2] * a + u[2] * h]);
  }

  /** a point in the head's frame (it turns with the head): forward, left, up from the base of the neck (rig units) */
  headPoint(a: number, b: number, h: number): W3 {
    const y = this.yawH;
    const n = this.neck;
    return this.w3([n[0] + Math.cos(y) * a - Math.sin(y) * b, n[1] + Math.sin(y) * a + Math.cos(y) * b, n[2] + h]);
  }

  get walking(): boolean {
    return this.gait.walking;
  }

  get still(): boolean {
    if (this.gait.walking || this.gait.turning) return false;
    for (const f of this.gait.feet) if (f.state !== STANCE) return false;
    return !this.yaw.moving;
  }

  facing(yaw: number, tol = 0.15): boolean {
    return Math.abs(wrapPi(yaw - this.yaw.v)) < tol && !this.yaw.moving && !this.gait.turning;
  }

  /** the facing (yaw) of a direction given in world units */
  static yawOf(dx: number, dy: number): number {
    return Math.atan2(dy / KAPPA, dx);
  }

  /* ---------------------------------------------------------------- what a director sets, every step */

  begin(): void {
    this.goal = null;
    this.yawWant = null;
    this.yawTrack = false;
    this.walkOK = true;
  }

  /**
   * Head for a spot (world): true once there (within `tol` world units) and facing as asked (null: any way). The body
   * turns into the way of travel as the walk begins (or in one turn on the spot if that is more than about 115
   * degrees), and swings round to the final facing over the last strides.
   */
  goTo(spot: { x: number; y: number }, finalYaw: number | null, tolIn = 1): boolean {
    const gp = this.gait;
    const tol = Math.max(tolIn, 0.6) * GS;
    const sx = spot.x * GS;
    const sd = (spot.y / KAPPA) * GS;
    const d = Math.hypot(sx - gp.px, sd - gp.pd);
    if (d > tol || gp.walking) {
      const heading = Math.atan2(sd - gp.pd, sx - gp.px);
      const vl = Math.hypot(gp.vx, gp.vd);
      if (!gp.walking) this.stopAhead = null;
      if (gp.walking && (vl > 4 || this.stopAhead)) {
        const wy = Math.atan2(gp.vd, gp.vx);
        if (this.stopAhead || Math.abs(wrapPi(heading - wy)) > 1.9) {
          this.stopAhead ??= { x: gp.px + (gp.vx / vl) * 10, d: gp.pd + (gp.vd / vl) * 10 };
          this.goal = { ...this.stopAhead, spread: 3, minWalk: 2 };
          this.yawWant = wy;
          this.yawTrack = true;
          return false;
        }
      }
      this.goal = { x: sx, d: sd, spread: 3, minWalk: tol };
      if (gp.walking) {
        let want = heading;
        const near = d / GS;
        if (finalYaw !== null && (near < 4 || (near < 15 && Math.abs(wrapPi(finalYaw - heading)) <= 1.8))) want = finalYaw;
        this.yawWant = want;
        this.yawTrack = true;
        this.walkOK = true;
      } else {
        const dyaw = wrapPi(heading - this.yaw.v);
        this.walkOK = Math.abs(dyaw) <= WALK_TURN;
        this.yawWant = this.walkOK ? null : heading;
        this.yawTrack = true;
      }
      return false;
    }
    if (finalYaw === null) return true;
    this.yawWant = finalYaw;
    return this.facing(finalYaw, 0.12);
  }

  /** come to a stop within a step or two (a walk under way is not finished: paused, they just stand) */
  stopSoon(): void {
    const gp = this.gait;
    if (!gp.walking) return;
    this.goal = { x: gp.px + gp.vx * 0.3, d: gp.pd + gp.vd * 0.3, spread: 3, minWalk: 1 };
    this.yawWant = this.yaw.target;
  }

  /** turn on the spot to face `yaw` (no walk); true once facing */
  face(yaw: number): boolean {
    this.yawWant = yaw;
    return this.facing(yaw, 0.12);
  }

  /** put hand i on a world point (null keeps the last one), blending in over `dur` seconds; w 0 lets go */
  hold(i: 0 | 1, at: W3 | null, w: number, dur = 0.5): void {
    if (at) this.handT[i] = at;
    if (this.wHold[i].target !== w) this.wHold[i].go(w, dur);
  }

  sit(on: boolean, dur = 1.4): void {
    if (this.seat.target !== (on ? 1 : 0)) this.seat.go(on ? 1 : 0, dur);
  }

  setElev(h: number, dur: number): void {
    if (Math.abs(this.elev.target - h) > 1e-6) this.elev.go(h, dur);
  }

  /* ---------------------------------------------------------------- stepping */

  /** advance by h seconds (call after the director's requests for this step) */
  step(h: number): void {
    this.frameDt = h;
    this.clock += h;
    this.driveYaw();
    this.yaw.update(h);
    this.seat.update(h);
    this.elev.update(h);
    this.hood.update(h);
    this.wHold[0].update(h);
    this.wHold[1].update(h);
    const allow = this.seat.v < 0.004 && !this.seat.moving && !this.gait.turning && this.walkOK && !this.yaw.moving;
    this.gait.follow = null;
    this.gait.update(h, this.goal, this.yaw.v, allow, this.S * GS);
    this.wWalk.go(this.gait.walking ? 1 : 0, 0.3);
    this.wWalk.update(h);
    this.speed.update(h, this.gait.speed / GS, 12);
    const f0 = this.gait.feet[0].state === STANCE ? 1 : 0;
    const f1 = this.gait.feet[1].state === STANCE ? 1 : 0;
    this.sway.update(h, (this.gait.walking ? 1.7 : this.gait.turning ? 2.6 : 0) * (f0 - f1), 12);
    this.crouchS.update(h, this.crouchT, 7);
    this.leanS.update(h, this.leanT, 7);
    this.hunchS.update(h, this.hunchT, 3);
    this.idleLife(h);
    let tw = 0;
    if (this.yaw.moving || this.gait.turning) tw = clamp(0.12 * wrapPi(this.yaw.target - this.yaw.v), -0.12, 0.12);
    this.twist.update(h, tw, 9);
  }

  /** straight into a pose where it happens: standing (or sitting) at (x, y) facing yaw (scrubbing, reduced motion) */
  placeAt(x: number, y: number, yaw: number, o: { seat?: boolean; crouch?: number; lean?: number; hunch?: number; hood?: number; hands?: [W3 | null, W3 | null]; look?: { pitch: number; yaw: number } | null } = {}): void {
    this.goal = null;
    this.yawWant = null;
    // (the idle life restarts too, so the same placement is always the same picture)
    this.clock = 0;
    this.glanceAt = 4.2;
    this.glanceN = 0;
    this.seat.snap(o.seat ? 1 : 0);
    this.elev.snap(0);
    this.hood.snap(o.hood ?? 0);
    this.wWalk.snap(0);
    this.lookT = o.look ?? null;
    this.look.snap(o.look ? o.look.pitch : 0);
    this.headYaw.snap(o.look ? o.look.yaw : 0);
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.glanceUntil = 0;
    this.sway.snap(0);
    this.speed.snap(0);
    this.swingN.snap(0);
    this.swingF.snap(0);
    this.crouchT = o.crouch ?? 0;
    this.leanT = o.lean ?? 0;
    this.hunchT = o.hunch ?? 0;
    this.crouchS.snap(this.crouchT);
    this.leanS.snap(this.leanT);
    this.hunchS.snap(this.hunchT);
    const hands = o.hands ?? [null, null];
    for (const i of [0, 1] as const) {
      this.handT[i] = hands[i];
      this.wHold[i].snap(hands[i] ? 1 : 0);
    }
    this.yaw.snap(yaw);
    this.twist.snap(0);
    this.gait.stand(x * GS, (y / KAPPA) * GS, yaw);
    // (and the walk's cycle with it: a figure placed mid-stride would otherwise keep its last swing)
    this.gait.amp = 0;
    this.gait.phase = 0;
    for (const f of this.gait.feet) {
      f.push = 0;
      f.place(f.ax, f.ad, f.yaw);
    }
    for (const f of this.gait.feet) f.update(0);
    this.snapElbows = true;
    this.solve();
    // the hands' targets are world points: solve once more now the body is where they were measured from
    this.snapElbows = true;
    this.solve();
  }

  /** settle the pose after stepping (call once per frame) */
  finish(): void {
    this.solve();
  }

  /* ---------------------------------------------------------------- internals */

  private scr(u: V3): [number, number] {
    return [this.gait.px / GS + this.S * u[0], this.wy - this.elev.v + this.S * (KAPPA * u[1] - u[2])];
  }

  private driveYaw(): void {
    const gp = this.gait;
    if (this.yawWant === null) return;
    const d = wrapPi(this.yawWant - this.yaw.target);
    if (gp.walking) {
      if (this.yawTrack && Math.abs(d) > 0.03 && Math.abs(d) < 1.9) this.yaw.retarget(this.yaw.target + d, 0.5);
      return;
    }
    if (gp.turning) return;
    const dv = wrapPi(this.yawWant - this.yaw.v);
    if (this.yaw.moving) return;
    if (Math.abs(dv) <= 0.09) return;
    const calm = this.seat.v < 0.004 && !this.seat.moving && gp.feet[0].state === STANCE && gp.feet[1].state === STANCE && gp.feet[0].tLand > 0.12 && gp.feet[1].tLand > 0.12;
    if (!calm) return;
    const dur = Math.abs(dv) > 0.35 ? 0.5 + 0.42 * Math.abs(dv) : 0.6;
    this.yaw.retarget(this.yaw.v + dv, dur);
    if (Math.abs(dv) > 0.35) gp.startTurn(this.yaw.v, dv, dur, Math.abs(dv) < 1.22 ? 2 : Math.abs(dv) < 2.44 ? 3 : 4);
  }

  private idleLife(h: number): void {
    const calm = this.glances && !this.gait.walking && !this.yaw.moving && !this.gait.turning && this.wHold[0].v < 0.05 && this.wHold[1].v < 0.05;
    if (this.clock >= this.glanceAt && calm) {
      // one glance away and back, then a long while before the next (never a look to and fro)
      this.glanceN++;
      this.glanceUntil = this.clock + 1.8 + 0.8 * (hash1(this.glanceN, this.seed) * 0.5 + 0.5);
      this.glanceAt = this.glanceUntil + 7 + 6 * (hash1(this.glanceN + 50, this.seed) * 0.5 + 0.5);
      const side = hash1(this.glanceN + 3, this.seed) > 0 ? 1 : -1;
      this.lookYaw = side * (0.35 + 0.3 * (hash1(this.glanceN + 9, this.seed) * 0.5 + 0.5));
      this.lookPitch = -0.08 - 0.08 * hash1(this.glanceN + 19, this.seed);
    }
    if (this.clock >= this.glanceUntil || !calm) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
    let tgt = this.lookT ? this.lookT.pitch : this.lookPitch;
    let tYaw = this.lookT ? this.lookT.yaw : this.lookYaw;
    if (this.yaw.moving || this.gait.turning) tYaw = clamp(0.5 * wrapPi(this.yaw.target - this.yaw.v), -0.45, 0.45);
    if (this.crouchS.x > 0.3) tgt = Math.max(tgt, 0.25);
    tgt += 0.22 * this.hunchS.x;
    // a glance takes about a third of a second, eased (the grocer's head, after the owner's notes)
    this.look.update(h, tgt, 8);
    this.headYaw.update(h, tYaw, 9);
  }

  private solve(): void {
    const gp = this.gait;
    const wy = (KAPPA * gp.pd) / GS;
    const S = this.scaleAt(wy);
    const SG = S * GS;
    this.S = S;
    this.wy = wy;
    const yaw = this.yaw.v;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const fP: V3 = [cy, sy, 0];
    const lP: V3 = [-sy, cy, 0];
    const wa = gp.amp;
    const phi = gp.phase;
    const pelYaw = wa * cyc(WALK_PELVIS_YAW, phi);
    const pelRoll = wa * cyc(WALK_PELVIS_ROLL, phi);
    const yT = yaw + this.twist.x + pelYaw + wa * cyc(WALK_THORAX_YAW, phi);
    this.yawT = yT;
    this.yawH = yT + this.headYaw.x;
    const fT: V3 = [Math.cos(yT), Math.sin(yT), 0];
    const lT: V3 = [-Math.sin(yT), Math.cos(yT), 0];
    this.lT = lT;
    const sigma = this.seat.v;
    const calm = 1 - this.wWalk.v;
    const hunch = this.hunchS.x;
    const wH = Math.max(this.wHold[0].v, this.wHold[1].v);
    const idleShift = (0.7 * Math.sin(this.clock * 0.55 + this.seed) + 0.3 * Math.sin(this.clock * 1.31 + 2)) * calm * (1 - sigma) * (1 - wH * 0.6);
    const sitBack = this.sitBack * sstep(sigma / 0.8);
    const shiftA = 0.35 * idleShift - sitBack + wa * WALK_LEAD * LEG;
    const shiftB = this.sway.x + 1.0 * idleShift + wa * cyc(WALK_SWAY, phi) * LEG;
    const ho: V3 = [fP[0] * shiftA + lP[0] * shiftB, fP[1] * shiftA + lP[1] * shiftB, 0];
    const A: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 2; i++) {
      const f = gp.feet[i]!;
      A[i] = [(f.x - gp.px) / SG, (f.d - gp.pd) / SG, f.h];
    }
    let H0 = 1e9;
    const R = lerp(DIM.LMAX, WALK_REACH * LEG, wa);
    for (let i = 0; i < 2; i++) {
      const sg = i === 0 ? 1 : -1;
      const hx = ho[0] + lP[0] * sg * DIM.HIPW;
      const hz = ho[1] + lP[1] * sg * DIM.HIPW;
      const dh = Math.hypot(A[i]![0] - hx, A[i]![1] - hz);
      const need = A[i]![2] + Math.sqrt(Math.max(1, R * R - dh * dh));
      H0 = H0 > 1e8 ? need : softMin(H0, need, 1.2);
    }
    const crouch = this.crouchS.x * CROUCH_DROP + hunch * 1.5;
    const fy = sstep5(clamp((sigma - 0.1) / 0.9, 0, 1));
    const Hw = wa > 0.001 ? softMin(H0, DIM.FH + DIM.LMAX - WALK_DROP * wa + wa * cyc(WALK_BOB, phi) * LEG, 1.2) : H0;
    const H = lerp(Hw - crouch, this.seatHip, fy);
    const hipC: V3 = [ho[0], ho[1], H];
    this.hipC = hipC;
    for (let i = 0; i < 2; i++) {
      const sg = i === 0 ? 1 : -1;
      const f = gp.feet[i]!;
      const cP = Math.cos(pelYaw) * DIM.HIPW * sg;
      const sP = Math.sin(pelYaw) * DIM.HIPW * sg;
      const hip: V3 = [hipC[0] + lP[0] * cP + fP[0] * sP, hipC[1] + lP[1] * cP + fP[1] * sP, H + sg * DIM.HIPW * Math.sin(pelRoll)];
      this.hips[i] = hip;
      const dy = wrapPi(f.yaw - yaw);
      const py = yaw + dy * 0.5 * (1 - sstep((Math.abs(dy) - 1.0) / 0.9));
      const pole: V3 = [Math.cos(py) + lP[0] * sg * 0.15, Math.sin(py) + lP[1] * sg * 0.15, 0];
      ik3(hip, A[i]!, DIM.THIGH, DIM.SHIN, pole, this.ikA);
      this.knee[i] = this.ikA.joint;
      this.ankle[i] = this.ikA.end;
    }
    const walkLean = 0.05 + 0.08 * sstep(this.speed.x / (134 * S));
    const sitLean = 0.42 * Math.sin(PI * clamp(sigma / 0.75, 0, 1)) - 0.12 * sstep((sigma - 0.75) / 0.25);
    const lean = walkLean * this.wWalk.v + 0.03 * (1 - this.wWalk.v) + sitLean + 0.02 * Math.sin(this.clock * 0.9) * calm + this.leanS.x + 0.1 * hunch;
    const br = 1 + 0.011 * Math.sin(this.clock * 1.45 + this.seed) * (1 - 0.7 * this.wWalk.v);
    this.breath = br;
    const sUp: V3 = [Math.sin(lean) * fT[0], Math.sin(lean) * fT[1], Math.cos(lean)];
    this.sUp = sUp;
    const fTp: V3 = [Math.cos(lean) * fT[0], Math.cos(lean) * fT[1], -Math.sin(lean)];
    this.fTp = fTp;
    const along = (a: number, b: number, h: number): V3 => [hipC[0] + fTp[0] * a + lT[0] * b + sUp[0] * h, hipC[1] + fTp[1] * a + lT[1] * b + sUp[1] * h, hipC[2] + fTp[2] * a + sUp[2] * h];
    // a hunch sinks the head into the collar and brings the shoulders up and in
    this.neck = along(0.8 * hunch, 0, (DIM.TORSO - 3.2 * hunch) * br);
    const shC = along(0, 0, (DIM.SHOULDER + 1.2 * hunch) * br);
    const shw = this.arms.shw - 0.8 * hunch;
    this.shoulder[0] = [shC[0] + lT[0] * shw, shC[1] + lT[1] * shw, shC[2]];
    this.shoulder[1] = [shC[0] - lT[0] * shw, shC[1] - lT[1] * shw, shC[2]];
    const sh0 = this.shoulder[0];
    const sh1 = this.shoulder[1];
    const wKnee = sstep((sigma - 0.45) / 0.45);
    const swingK = this.wWalk.v;
    const rel = (i: number): number => (A[i]![0] - ho[0]) * fP[0] + (A[i]![1] - ho[1]) * fP[1];
    const tN = clamp(rel(1) / 17, -1, 1) * 0.62 * swingK * (1 - wa);
    const tF = clamp(rel(0) / 17, -1, 1) * 0.62 * swingK * (1 - wa);
    if (this.snapElbows) {
      this.swingN.snap(tN);
      this.swingF.snap(tF);
    } else {
      this.swingN.update(this.frameDt, tN, 11);
      this.swingF.update(this.frameDt, tF, 11);
    }
    const hang = (i: number, beta: number, bias: number): V3 => {
      const sg = i === 0 ? 1 : -1;
      const sh = this.shoulder[i]!;
      const b = beta + lean * 0.3;
      const out = 2.2 - 1.6 * hunch + this.arms.out;
      return [sh[0] + fT[0] * (Math.sin(b) * ARM + bias) + lT[0] * sg * out, sh[1] + fT[1] * (Math.sin(b) * ARM + bias) + lT[1] * sg * out, sh[2] - Math.cos(b) * ARM];
    };
    let gN = hang(0, this.swingN.x, 3.2 + 2 * hunch);
    let gF = hang(1, this.swingF.x, 2.2 + 2 * hunch);
    if (wa > 0.001) {
      for (let i = 0; i < 2; i++) {
        const sg = i === 0 ? 1 : -1;
        wristSwing(phi + 0.5 * i, this.wsw);
        const g = i === 0 ? gN : gF;
        const k = wa * (1 - this.wHold[i]!.v) * (1 - 0.5 * hunch);
        const o: V3 = [fT[0] * this.wsw[0] + lT[0] * sg * this.wsw[1], fT[1] * this.wsw[0] + lT[1] * sg * this.wsw[1], this.wsw[2]];
        const gg: V3 = [g[0] + o[0] * k, g[1] + o[1] * k, g[2] + o[2] * k];
        if (i === 0) gN = gg;
        else gF = gg;
      }
    }
    for (let i = 0; i < 2; i++) {
      const w = this.wHold[i]!.v;
      const t = this.handT[i];
      if (w <= 0.001 || !t) continue;
      const u: V3 = [(t.x - gp.px / GS) / S, (t.y / KAPPA - gp.pd / GS) / S, (t.h - this.elev.v) / S];
      if (i === 0) gN = swing3(sh0, gN, u, w);
      else gF = swing3(sh1, gF, u, w);
    }
    const thigh = (i: number, k: number): V3 => {
      const hip = this.hips[i]!;
      const kn = this.knee[i]!;
      return [hip[0] + (kn[0] - hip[0]) * k, hip[1] + (kn[1] - hip[1]) * k, hip[2] + (kn[2] - hip[2]) * k + 5.5];
    };
    gN = swing3(sh0, gN, thigh(0, 19 / DIM.THIGH), wKnee * (1 - this.wHold[0].v));
    gF = swing3(sh1, gF, thigh(1, 22 / DIM.THIGH), wKnee * (1 - this.wHold[1].v));
    const kEl = this.snapElbows ? 1 : 1 - Math.exp(-this.frameDt / 0.25);
    this.snapElbows = false;
    const hint: [V3, V3] = [this.armHint(0, fT, lT, kEl), this.armHint(1, fT, lT, kEl)];
    let err = 0;
    for (let i = 0; i < 2; i++) {
      const want = i === 0 ? gN : gF;
      ik3(this.shoulder[i]!, want, DIM.UA, FOREARM, hint[i]!, this.ikB);
      this.elbow[i] = this.ikB.joint;
      this.glove[i] = this.ikB.end;
      err = Math.max(err, Math.hypot(this.ikB.end[0] - want[0], this.ikB.end[1] - want[1], this.ikB.end[2] - want[2]));
      const r = this.shoulder[i]!;
      const e = this.ikB.end;
      let ux = e[0] - r[0];
      let uz = e[1] - r[1];
      let uh = e[2] - r[2];
      const ul = Math.hypot(ux, uz, uh) || 1;
      ux /= ul;
      uz /= ul;
      uh /= ul;
      const j = this.ikB.joint;
      const vx = j[0] - r[0];
      const vz = j[1] - r[1];
      const vh = j[2] - r[2];
      const vd = vx * ux + vz * uz + vh * uh;
      const px = vx - vd * ux;
      const pz = vz - vd * uz;
      const ph = vh - vd * uh;
      const pl = Math.hypot(px, pz, ph);
      if (pl > 1e-3) this.elbowDir[i] = [px / pl, pz / pl, ph / pl];
    }
    this.reachErr = err * S;
    this.fx = gp.px / GS + ho[0] * S;
  }

  private armHint(i: number, fT: V3, lT: V3, k: number): V3 {
    const sg = i === 0 ? 1 : -1;
    const pref: V3 = norm3([-0.45 * fT[0] + 0.2 * sg * lT[0], -0.45 * fT[1] + 0.2 * sg * lT[1], -0.85]);
    if (k >= 1) return pref;
    return norm3(lerp3(this.elbowDir[i]!, pref, k));
  }

  /* ---------------------------------------------------------------- painting */

  draw(ctx: CanvasRenderingContext2D): void {
    const set = this.set;
    if (!set) return;
    const S = this.S;
    const base = ctx.getTransform();
    ctx.save();
    const items: Array<{ k: number; f: () => void }> = [];
    const hipC = this.hipC;
    const put = (p: Part, x: number, y: number, ang: number, sl = 1, sw = 1, alpha = 1) => {
      ctx.setTransform(base);
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.scale(S * sl, S * sw);
      if (alpha !== 1) ctx.globalAlpha = alpha;
      ctx.drawImage(p.cv, -p.px, -p.py, p.w, p.h);
      if (alpha !== 1) ctx.globalAlpha = 1;
    };
    const nearest = (parts: Part[], psi: number, x: number, y: number, ang: number) => {
      const t = ((((psi / (2 * PI)) % 1) + 1) % 1) * VIEWS;
      put(parts[Math.round(t) % VIEWS]!, x, y, ang);
    };
    const view = (parts: Part[], psi: number, x: number, y: number, ang: number, alpha = 1) => {
      const t = ((((psi / (2 * PI)) % 1) + 1) % 1) * VIEWS;
      const k0 = Math.floor(t) % VIEWS;
      const k1 = (k0 + 1) % VIEWS;
      const fr = t - Math.floor(t);
      if (fr < 0.5) {
        put(parts[k0]!, x, y, ang, 1, 1, alpha);
        if (fr > 0.001) put(parts[k1]!, x, y, ang, 1, 1, alpha * Math.min(1, fr * 2));
      } else {
        put(parts[k0]!, x, y, ang, 1, 1, alpha * Math.min(1, (1 - fr) * 2));
        put(parts[k1]!, x, y, ang, 1, 1, alpha);
      }
    };
    const bone = (p: Part, pt: Part, A: V3, B: V3, len: number, far: number, capP: Part | null, capR: number) => {
      const a = this.scr(A);
      const b = this.scr(B);
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const L = Math.hypot(dx, dy);
      if (L < 1e-4) return;
      const ang = Math.atan2(dy, dx);
      const r = clamp(L / (len * S), 0.42, 1.5);
      put(far > 0.4 ? pt : p, a[0], a[1], ang, r, 1);
      if (capP && r < capR && B[1] > A[1] + 1) put(capP, b[0], b[1], 0, 1, 1, clamp((capR - r) / 0.25, 0, 1) * clamp((B[1] - A[1] - 1) / 4, 0, 1));
    };
    const halfOf = (A: V3, B: V3, nearA: boolean, draw: () => void) => {
      const a = this.scr(A);
      const b = this.scr(B);
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      let dx = b[0] - a[0];
      let dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const sg = nearA ? -1 : 1;
      const R = 400 * S;
      ctx.save();
      ctx.setTransform(base);
      ctx.beginPath();
      ctx.moveTo(mx - dy * R, my + dx * R);
      ctx.lineTo(mx + dy * R, my - dx * R);
      ctx.lineTo(mx + dy * R + sg * dx * R, my - dx * R + sg * dy * R);
      ctx.lineTo(mx - dy * R + sg * dx * R, my + dx * R + sg * dy * R);
      ctx.closePath();
      ctx.clip();
      draw();
      ctx.restore();
    };
    const torsoKey = hipC[1] + 20 * this.sUp[1] + 4;
    const torsoZ = hipC[1] + 20 * this.sUp[1];
    const farOf = (z: number): number => clamp((torsoZ - 1.5 - z) / 6, 0, 0.85);
    const cT = Math.cos(this.yawT);
    const sT = Math.sin(this.yawT);
    const kMid = ((TORSO_D * TORSO_D - TORSO_W * TORSO_W) * cT * sT) / (TORSO_D * TORSO_D * cT * cT + TORSO_W * TORSO_W * sT * sT);
    const silW = Math.sqrt(TORSO_W * TORSO_W * sT * sT + TORSO_D * TORSO_D * cT * cT);
    const torsoX = hipC[0] + 20 * this.sUp[0];
    const keyAt = (P: V3): number => {
      const dx = P[0] - torsoX;
      const rel = P[1] - torsoZ - kMid * dx;
      const beside = sstep((Math.abs(dx) - silW + 1.5) / 3) * sstep((7 - Math.abs(rel)) / 4);
      return torsoKey + lerp(rel, Math.max(rel, 2), beside);
    };
    const keySeg = (A: V3, B: V3): number => {
      const ex = B[0] - A[0];
      const t = Math.abs(ex) < 1e-6 ? 0.5 : clamp((torsoX - A[0]) / ex, 0, 1);
      return keyAt([A[0] + ex * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
    };
    const hipS = this.scr(hipC);
    const sp = [this.sUp[0], KAPPA * this.sUp[1] - this.sUp[2]];
    const torsoRot = Math.atan2(sp[0], -sp[1]);
    items.push({
      k: torsoKey,
      f: () => {
        const br = this.breath;
        const t = ((((this.yawT / (2 * PI)) % 1) + 1) % 1) * VIEWS;
        const k0 = Math.floor(t) % VIEWS;
        const k1 = (k0 + 1) % VIEWS;
        const fr = t - Math.floor(t);
        const one = (p: Part, alpha: number) => put(p, hipS[0], hipS[1], torsoRot, 1, br, alpha);
        if (fr < 0.5) {
          one(set.torso[k0]!, 1);
          if (fr > 0.001) one(set.torso[k1]!, Math.min(1, fr * 2));
        } else {
          one(set.torso[k0]!, Math.min(1, (1 - fr) * 2));
          one(set.torso[k1]!, 1);
        }
      },
    });
    // the coat's skirt, over the thighs and under the body, swung by the wind
    const skirt = set.skirt;
    const hasSkirt = !!skirt;
    if (skirt) {
      items.push({
        k: torsoKey - 0.05,
        f: () => {
          const t = this.clock;
          const sw = this.flap * (0.32 + 0.1 * Math.sin(t * 7.1 + 1) + 0.07 * Math.sin(t * 12.7)) ;
          const t2 = ((((this.yawT / (2 * PI)) % 1) + 1) % 1) * VIEWS;
          const p = skirt[Math.round(t2) % VIEWS]!;
          ctx.setTransform(base);
          ctx.translate(hipS[0], hipS[1]);
          ctx.rotate(torsoRot * 0.5);
          // the hem is blown downwind: a shear about the belt
          ctx.transform(1, 0, sw, 1 - 0.04 * this.flap * Math.sin(t * 9.3), 0, 0);
          ctx.scale(S, S);
          ctx.drawImage(p.cv, -p.px, -p.py, p.w, p.h);
        },
      });
    }
    const neckS = this.scr(this.neck);
    const cH = Math.cos(this.yawH);
    const headRot = 0.4 * torsoRot + this.look.x * (0.65 * cH + 0.35 * Math.tanh(cH * 4));
    items.push({
      k: this.neck[1] + 8,
      f: () => {
        const w = set.hood ? this.hood.v : 0;
        if (w < 0.999) view(set.head, this.yawH, neckS[0], neckS[1], headRot);
        if (w > 0.001 && set.hood) view(set.hood, this.yawH, neckS[0], neckS[1], headRot, w);
      },
    });
    items.push({ k: this.neck[1] + (set.hangs && this.hood.v < 0.5 ? 7.8 : 8.2), f: () => nearest(set.collar, this.yawT, neckS[0], neckS[1], torsoRot) });
    for (let i = 0; i < 2; i++) {
      const hip = this.hips[i]!;
      const kn = this.knee[i]!;
      const an = this.ankle[i]!;
      const f = this.gait.feet[i]!;
      const zk = (hip[1] + an[1]) / 2;
      const far = farOf(zk);
      const kStand = keyAt(hip) - 1 + clamp(0.08 * (an[1] - hip[1]), -0.6, 0.6);
      let kLeg = lerp(kStand, zk, sstep(this.seat.v / 0.6));
      if (hasSkirt) kLeg = Math.min(kLeg, torsoKey - 0.2);
      items.push({
        k: kLeg,
        f: () => {
          const a = this.scr(an);
          const k = this.scr(kn);
          const rotShaft = Math.atan2(k[0] - a[0], a[1] - k[1]);
          const rotFoot = f.a * Math.cos(f.yaw);
          bone(set.thigh, set.thighFar, hip, kn, DIM.THIGH, far, set.knee, 0.72);
          bone(set.shin, set.shinFar, kn, an, DIM.SHIN, far, null, 0);
          nearest(set.boot, f.yaw, a[0], a[1], (rotFoot + rotShaft) / 2);
        },
      });
    }
    for (let i = 0; i < 2; i++) {
      const sh = this.shoulder[i]!;
      const el = this.elbow[i]!;
      const gl = this.glove[i]!;
      const zu = (sh[1] + el[1]) / 2;
      const zf = (el[1] + gl[1]) / 2;
      const ku = keySeg(sh, el);
      const kElb = keyAt(lerp3(el, gl, 0.22));
      const kHand = keyAt(lerp3(el, gl, 0.8));
      items.push({ k: ku, f: () => bone(set.upper, set.upperFar, sh, el, 24, farOf(zu), null, 0) });
      const drawFore = () => bone(set.fore, set.foreFar, el, gl, FOREARM, farOf(zf), set.elbow, 0.7);
      if (kElb > torsoKey !== kHand > torsoKey) {
        items.push({ k: kElb, f: () => halfOf(el, gl, true, drawFore) });
        items.push({ k: kHand, f: () => halfOf(el, gl, false, drawFore) });
      } else items.push({ k: kHand, f: drawFore });
    }
    // what the hands hold, in depth with the body (a box held in front sits under the forearms)
    for (const hd of this.held) {
      const u: V3 = [(hd.at.x - this.gait.px / GS) / S, (hd.at.y - this.wy) / (S * KAPPA), (hd.at.h - this.elev.v) / S];
      items.push({
        k: keyAt(u) + hd.bias,
        f: () => {
          ctx.setTransform(base);
          hd.draw(ctx);
        },
      });
    }
    for (let i = 1; i < items.length; i++) {
      const it = items[i]!;
      let j = i - 1;
      while (j >= 0 && items[j]!.k > it.k) {
        items[j + 1] = items[j]!;
        j--;
      }
      items[j + 1] = it;
    }
    for (const it of items) it.f();
    ctx.restore();
    ctx.setTransform(base);
  }

  /**
   * Draw through a small offscreen picture that is repainted only when the pose has visibly changed (a figure at rest
   * costs one drawImage a frame; a walking one, or a coat in the wind, draws in place every frame).
   */
  drawCached(ctx: CanvasRenderingContext2D, extraSig = ''): void {
    if (this.flap > 0.02 || this.held.length) {
      this.draw(ctx);
      return;
    }
    const q = 0.06;
    const v3 = (u: V3) => r4(u[0], 0.3) + ',' + r4(u[1], 0.3) + ',' + r4(u[2], 0.3);
    const f = this.gait.feet;
    const sig = [
      r4(this.gait.px / GS, q), r4(this.wy, q), r4(this.elev.v, q),
      v3(this.hipC), v3(this.neck), v3(this.glove[0]), v3(this.glove[1]), v3(this.elbow[0]), v3(this.elbow[1]),
      v3(this.knee[0]), v3(this.knee[1]), v3(this.ankle[0]), v3(this.ankle[1]),
      r4(this.yawT, 0.012), r4(this.yawH, 0.012), r4(this.look.x, 0.02), r4(this.breath, 0.004), r4(this.hood.v, 0.02),
      r4(f[0].a, 0.03), r4(f[1].a, 0.03), r4(f[0].yaw, 0.02), r4(f[1].yaw, 0.02), this.gen, extraSig,
    ].join('|');
    const S = this.S;
    const top = this.wy - this.elev.v - 160 * S;
    this.cache.draw(ctx, { x: this.fx - 90 * S, y: top, w: 180 * S, h: 180 * S }, sig, (c) => this.draw(c));
  }

  /** a soft shadow on the ground under the feet */
  drawShadow(ctx: CanvasRenderingContext2D, a = 0.16): void {
    const S = this.S;
    const y = this.wy - this.elev.v;
    ctx.fillStyle = `rgba(40,44,52,${a})`;
    ctx.beginPath();
    ctx.ellipse(this.fx + 3 * S, y + 0.6 * S * 2, 15 * S * (1 - 0.2 * this.seat.v), 3 * S, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /** the feet's world position (for depth sorting) */
  get footY(): number {
    return this.wy;
  }
}
