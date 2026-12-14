import { CONFIG as C } from '../game/GameConfig';
import { Grid } from './Grid';
import { V3, DIRS, axisOf, signOf, copy, dist, clamp, dominantDir } from './math';
import type { LevelDef, Box } from './types';

const EPS = 1e-4;
export const TAG_STATIC = 0, TAG_PLAT = 1000, TAG_CRATE = 2000, TAG_PLAYER = 3000, TAG_DOOR = 4000;

export interface Body {
  kind: 'player' | 'crate';
  tag: number;
  p: V3; h: V3; v: V3;
  g: number;          // gravity direction acting on this body
  grounded: boolean;
  ground: number;     // tag of supporting solid, -1 if airborne
  spawn: V3;
}

export interface SimInput { move: V3; run: boolean; jump: boolean; interact: boolean; gravity: number | null }
export const emptyInput = (): SimInput => ({ move: [0, 0, 0], run: false, jump: false, interact: false, gravity: null });

export type SimEvent =
  | { t: 'gravity'; d: number; from: number; device?: boolean }
  | { t: 'deny'; reason: string }
  | { t: 'land'; speed: number; p: V3; crate?: boolean }
  | { t: 'jump' }
  | { t: 'core'; p: V3 }
  | { t: 'plate'; on: boolean; p: V3 }
  | { t: 'door'; on: boolean; p: V3 }
  | { t: 'switch'; on: boolean; p: V3 }
  | { t: 'die'; cause: string }
  | { t: 'respawn' }
  | { t: 'checkpoint'; p: V3 }
  | { t: 'complete' };

interface PlatState { min: V3; s: number; dir: number; wait: number; size: V3 }
interface DoorState { min: V3; max: V3; open: number; solid: boolean; target: number }
export interface Beam { from: V3; to: V3; on: boolean; dir: number }

export interface SimOptions { maxShifts?: number | null; noCheckpoints?: boolean }

export class Simulation {
  readonly level: LevelDef;
  readonly grid: Grid;
  gravity: number;
  player: Body;
  crates: Body[];
  platforms: PlatState[];
  doors: DoorState[];
  plateOn: boolean[];
  levers: boolean[];
  coresTaken: boolean[];
  beams: Beam[];
  signals = new Map<string, boolean>();
  events: SimEvent[] = [];
  time = 0;
  deaths = 0;
  shifts = 0;
  complete = false;
  dead = 0;
  canSwitch = true;
  cooldown = 0;
  checkpoint = -1;
  respawn: { p: V3; g: number };
  opts: SimOptions;
  private lo: V3; private hi: V3;

  constructor(level: LevelDef, opts: SimOptions = {}) {
    this.level = level;
    this.opts = opts;
    const doorCarve: Box[] = (level.doors ?? []).map((d) => [...d.min, ...d.max] as Box);
    this.grid = new Grid(level.boxes, [...(level.carve ?? []), ...doorCarve]);
    this.gravity = level.gravity ?? 0;
    this.player = this.makeBody('player', TAG_PLAYER, level.spawn, this.gravity);
    this.crates = (level.crates ?? []).map((c, i) => this.makeBody('crate', TAG_CRATE + i, c.p, this.gravity));
    this.platforms = (level.platforms ?? []).map((p) => ({ min: copy(p.from), s: 0, dir: 1, wait: p.pause ?? 0.8, size: p.size }));
    this.doors = (level.doors ?? []).map((d) => ({ min: copy(d.min), max: [d.max[0] + 1, d.max[1] + 1, d.max[2] + 1] as V3, open: 0, solid: true, target: 0 }));
    this.plateOn = (level.plates ?? []).map(() => false);
    this.levers = (level.switches ?? []).map(() => false);
    this.coresTaken = (level.cores ?? []).map(() => false);
    this.beams = (level.lasers ?? []).map((l) => ({ from: copy(l.p), to: copy(l.p), on: false, dir: l.dir }));
    this.respawn = { p: copy(level.spawn), g: this.gravity };
    this.lo = this.grid.min.map((x) => x - C.voidMargin) as V3;
    this.hi = this.grid.min.map((x, i) => x + this.grid.size[i] + C.voidMargin) as V3;
    this.updateSignals();
    for (const d of this.doors) d.open = d.target = 0;
    this.updateLasers();
  }

  private makeBody(kind: 'player' | 'crate', tag: number, p: V3, g: number): Body {
    const h: V3 = kind === 'crate' ? [C.crateHalf, C.crateHalf, C.crateHalf] : [C.playerHalf, C.playerHalf, C.playerHalf];
    if (kind === 'player') h[axisOf(g)] = C.playerTall;
    return { kind, tag, p: copy(p), h, v: [0, 0, 0], g, grounded: false, ground: -1, spawn: copy(p) };
  }

  // ---------------------------------------------------------------- signals
  sig(name: string): boolean {
    if (name.startsWith('!')) return !this.sig(name.slice(1));
    if (name === 'cores') return this.coresTaken.every(Boolean);
    return this.signals.get(name) ?? false;
  }
  req(list?: string[]): boolean { return !list || list.every((n) => this.sig(n)); }
  coreCount(): number { return this.coresTaken.filter(Boolean).length; }

  plateBox(i: number): { min: V3; max: V3 } {
    const pd = this.level.plates![i];
    const a = axisOf(pd.n), s = signOf(pd.n);
    const to = pd.to ?? pd.cell;
    const min: V3 = [Math.min(pd.cell[0], to[0]), Math.min(pd.cell[1], to[1]), Math.min(pd.cell[2], to[2])];
    const max: V3 = [Math.max(pd.cell[0], to[0]) + 1, Math.max(pd.cell[1], to[1]) + 1, Math.max(pd.cell[2], to[2]) + 1];
    if (s > 0) { min[a] = max[a]; max[a] = min[a] + 0.3; } else { max[a] = min[a]; min[a] = max[a] - 0.3; }
    return { min, max };
  }

  private updateSignals() {
    const next = new Map<string, boolean>();
    (this.level.plates ?? []).forEach((pd, i) => {
      const box = this.plateBox(i);
      let on = (pd.latch && this.plateOn[i]) || false;
      if (!on) {
        for (const b of this.crates) if (this.bodyOverlapsBox(b, box.min, box.max)) on = true;
        if (!pd.heavy && !this.dead && this.bodyOverlapsBox(this.player, box.min, box.max)) on = true;
      }
      if (on !== this.plateOn[i]) {
        this.plateOn[i] = on;
        this.events.push({ t: 'plate', on, p: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2] });
      }
      if (on) next.set(pd.sig, true);
    });
    (this.level.switches ?? []).forEach((sd, i) => { if (sd.sig && this.levers[i]) next.set(sd.sig, true); });
    this.signals = next;
  }

  // ---------------------------------------------------------------- collision
  private bodyOverlapsBox(b: Body, min: V3, max: V3): boolean {
    for (let a = 0; a < 3; a++) if (b.p[a] + b.h[a] <= min[a] + EPS || b.p[a] - b.h[a] >= max[a] - EPS) return false;
    return true;
  }
  private bodiesOverlap(a: Body, b: Body): boolean {
    for (let i = 0; i < 3; i++) if (Math.abs(a.p[i] - b.p[i]) >= a.h[i] + b.h[i] - EPS) return false;
    return true;
  }
  platBox(i: number): { min: V3; max: V3 } {
    const p = this.platforms[i];
    return { min: p.min, max: [p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]] };
  }

  /** Does body b overlap anything solid (static grid, platforms, closed doors, other bodies)? */
  overlapsAny(b: Body, ignoreTag = -1): boolean {
    for (let x = Math.floor(b.p[0] - b.h[0] + EPS); x <= Math.floor(b.p[0] + b.h[0] - EPS); x++)
      for (let y = Math.floor(b.p[1] - b.h[1] + EPS); y <= Math.floor(b.p[1] + b.h[1] - EPS); y++)
        for (let z = Math.floor(b.p[2] - b.h[2] + EPS); z <= Math.floor(b.p[2] + b.h[2] - EPS); z++)
          if (this.grid.get(x, y, z)) return true;
    for (let i = 0; i < this.platforms.length; i++) {
      if (TAG_PLAT + i === ignoreTag) continue;
      const pb = this.platBox(i);
      if (this.bodyOverlapsBox(b, pb.min, pb.max)) return true;
    }
    for (const d of this.doors) if (d.solid && this.bodyOverlapsBox(b, d.min, d.max)) return true;
    for (const o of this.crates) if (o !== b && o.tag !== ignoreTag && this.bodiesOverlap(b, o)) return true;
    if (b !== this.player && !this.dead && this.player.tag !== ignoreTag && this.bodiesOverlap(b, this.player)) return true;
    return false;
  }

  private moved = 0;
  /** Move body along axis a by d, stopping at the first contact. Returns tag hit or -1. */
  private moveAxis(b: Body, a: number, d: number, ignoreTag = -1): number {
    this.moved = 0;
    if (d === 0) return -1;
    const start = b.p[a];
    b.p[a] += d;
    let limit = d > 0 ? Infinity : -Infinity, tag = -1;
    const consider = (lo: number, hi: number, t: number) => {
      if (d > 0) { if (lo < limit) { limit = lo; tag = t; } }
      else if (hi > limit) { limit = hi; tag = t; }
    };
    const p = b.p, h = b.h;
    for (let x = Math.floor(p[0] - h[0] + EPS); x <= Math.floor(p[0] + h[0] - EPS); x++)
      for (let y = Math.floor(p[1] - h[1] + EPS); y <= Math.floor(p[1] + h[1] - EPS); y++)
        for (let z = Math.floor(p[2] - h[2] + EPS); z <= Math.floor(p[2] + h[2] - EPS); z++)
          if (this.grid.get(x, y, z)) { const c = a === 0 ? x : a === 1 ? y : z; consider(c, c + 1, TAG_STATIC); }
    for (let i = 0; i < this.platforms.length; i++) {
      if (TAG_PLAT + i === ignoreTag) continue;
      const pb = this.platBox(i);
      if (this.bodyOverlapsBox(b, pb.min, pb.max)) consider(pb.min[a], pb.max[a], TAG_PLAT + i);
    }
    this.doors.forEach((dr, i) => { if (dr.solid && this.bodyOverlapsBox(b, dr.min, dr.max)) consider(dr.min[a], dr.max[a], TAG_DOOR + i); });
    const others = b === this.player ? this.crates : this.dead ? this.crates : [...this.crates, this.player];
    for (const o of others) {
      if (o === b || o.tag === ignoreTag || !this.bodiesOverlap(b, o)) continue;
      consider(o.p[a] - o.h[a], o.p[a] + o.h[a], o.tag);
    }
    if (tag >= 0) {
      p[a] = d > 0 ? limit - h[a] : limit + h[a];
      // Never pull a body backwards past where it started (pre-existing overlap).
      if ((d > 0 && p[a] < start) || (d < 0 && p[a] > start)) p[a] = start;
    }
    this.moved = p[a] - start;
    return tag;
  }

  /** Change a body's collider for a new gravity axis, nudging out of geometry if needed. */
  private reshape(b: Body, g: number): boolean {
    if (b.kind !== 'player') return true;
    const axis = axisOf(g);
    if (b.h[axis] === C.playerTall) return true;
    const oldH = copy(b.h), oldP = copy(b.p);
    b.h = [C.playerHalf, C.playerHalf, C.playerHalf];
    b.h[axis] = C.playerTall;
    if (!this.overlapsAny(b)) return true;
    const up = -signOf(g);
    const tries: [number, number][] = [[axis, up * 0.4], [axis, up * 0.8], [axis, -up * 0.4], [axis, -up * 0.8]];
    for (let a = 0; a < 3; a++) if (a !== axis) for (const s of [0.4, -0.4]) tries.push([a, s]);
    for (const [a, off] of tries) {
      b.p = copy(oldP); b.p[a] += off;
      if (!this.overlapsAny(b)) return true;
    }
    b.p = oldP; b.h = oldH;
    return false;
  }

  fieldAt(p: V3): number {
    for (const f of this.level.fields ?? []) {
      if (p[0] >= f.min[0] && p[0] < f.max[0] + 1 && p[1] >= f.min[1] && p[1] < f.max[1] + 1 && p[2] >= f.min[2] && p[2] < f.max[2] + 1) return f.dir;
    }
    return -1;
  }

  // ---------------------------------------------------------------- world parts
  private updateDoors(dt: number) {
    this.doors.forEach((d, i) => {
      let target = this.req(this.level.doors![i].req) ? 1 : 0;
      if (target === 0 && d.open > 0) {
        // Never close onto a body.
        const bodies = this.dead ? this.crates : [...this.crates, this.player];
        if (bodies.some((b) => this.bodyOverlapsBox(b, d.min, d.max))) target = 1;
      }
      if (target !== d.target) {
        d.target = target;
        this.events.push({ t: 'door', on: target === 1, p: [(d.min[0] + d.max[0]) / 2, (d.min[1] + d.max[1]) / 2, (d.min[2] + d.max[2]) / 2] });
      }
      d.open = clamp(d.open + Math.sign(target - d.open) * dt * 2.5, 0, 1);
      d.solid = d.open < 0.5;
    });
  }

  private updatePlatforms(dt: number) {
    this.platforms.forEach((st, i) => {
      const pd = this.level.platforms![i];
      const speed = pd.speed ?? 2;
      const span = dist(pd.from, pd.to) || 1;
      let target = st.s;
      if (pd.mode === 'loop') {
        if (st.wait > 0) { st.wait -= dt; return; }
        target = st.s + st.dir * speed * dt / span;
        if (target >= 1 || target <= 0) { target = clamp(target, 0, 1); st.dir = -st.dir; st.wait = pd.pause ?? 0.8; }
      } else {
        let goal = st.s;
        if (pd.mode === 'signal') goal = this.req(pd.req) ? 1 : 0;
        else {
          const tr = dominantDir([pd.to[0] - pd.from[0], pd.to[1] - pd.from[1], pd.to[2] - pd.from[2]]);
          if (axisOf(this.gravity) === axisOf(tr)) goal = this.gravity === tr ? 1 : 0;
        }
        const step = speed * dt / span;
        target = st.s + clamp(goal - st.s, -step, step);
      }
      const newMin: V3 = [0, 1, 2].map((a) => pd.from[a] + (pd.to[a] - pd.from[a]) * target) as V3;
      const delta: V3 = [newMin[0] - st.min[0], newMin[1] - st.min[1], newMin[2] - st.min[2]];
      if (!this.movePlatform(i, delta)) { if (pd.mode === 'loop') { st.dir = -st.dir; } return; }
      st.s = target;
    });
  }

  /** Move platform i by delta, carrying riders and pushing bodies. Returns false if blocked by a crate. */
  private movePlatform(i: number, delta: V3): boolean {
    const tag = TAG_PLAT + i, st = this.platforms[i];
    const bodies = this.dead ? this.crates : [...this.crates, this.player];
    const riders = bodies.filter((b) => b.ground === tag);
    const old = copy(st.min);
    st.min = [old[0] + delta[0], old[1] + delta[1], old[2] + delta[2]];
    const pb = this.platBox(i);
    for (const b of bodies) {
      if (riders.includes(b)) continue;
      if (!this.bodyOverlapsBox(b, pb.min, pb.max)) continue;
      for (let a = 0; a < 3; a++) {
        if (delta[a] === 0) continue;
        const need = delta[a] > 0 ? pb.max[a] - (b.p[a] - b.h[a]) : pb.min[a] - (b.p[a] + b.h[a]);
        this.moveAxis(b, a, need, tag);
      }
      if (this.bodyOverlapsBox(b, pb.min, pb.max)) {
        if (b === this.player) { this.kill('crushed'); }
        else { st.min = old; return false; }
      }
    }
    for (const b of riders) for (let a = 0; a < 3; a++) if (delta[a]) this.moveAxis(b, a, delta[a], tag);
    return true;
  }

  private updateLasers() {
    (this.level.lasers ?? []).forEach((ld, i) => {
      const beam = this.beams[i];
      let on = this.req(ld.req);
      if (on && ld.period) {
        const [a, b, ph] = ld.period;
        on = ((this.time + ph) % (a + b)) < a;
      }
      beam.on = on;
      const d = DIRS[ld.dir], ax = axisOf(ld.dir);
      let L = this.grid.raycast(ld.p, d as V3, 60);
      const blockers: { min: V3; max: V3 }[] = this.crates.map((c) => ({ min: c.p.map((x, k) => x - c.h[k]) as V3, max: c.p.map((x, k) => x + c.h[k]) as V3 }));
      this.platforms.forEach((_, k) => blockers.push(this.platBox(k)));
      this.doors.forEach((dr) => { if (dr.solid) blockers.push(dr); });
      for (const bx of blockers) {
        let inside = true;
        for (let k = 0; k < 3; k++) if (k !== ax && (ld.p[k] < bx.min[k] || ld.p[k] > bx.max[k])) inside = false;
        if (!inside) continue;
        const t = d[ax] > 0 ? bx.min[ax] - ld.p[ax] : ld.p[ax] - bx.max[ax];
        if (t > -0.5 && t < L) L = Math.max(0, t);
      }
      beam.from = copy(ld.p);
      beam.to = [ld.p[0] + d[0] * L, ld.p[1] + d[1] * L, ld.p[2] + d[2] * L];
    });
  }

  private beamHits(b: Body, beam: Beam): boolean {
    const ax = axisOf(beam.dir);
    for (let k = 0; k < 3; k++) {
      const h = b.h[k] * 0.85;
      if (k === ax) {
        const lo = Math.min(beam.from[k], beam.to[k]), hi = Math.max(beam.from[k], beam.to[k]);
        if (b.p[k] + h < lo || b.p[k] - h > hi) return false;
      } else if (Math.abs(b.p[k] - beam.from[k]) > h + 0.06) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- bodies
  private integrate(b: Body, input: SimInput | null, dt: number) {
    const g = b.g, ga = axisOf(g), gs = signOf(g);
    b.v[ga] = clamp(b.v[ga] + gs * C.gravity * dt, -C.maxFall, C.maxFall);
    const isPlayer = b === this.player;
    for (let a = 0; a < 3; a++) {
      if (a === ga) continue;
      if (isPlayer && input) {
        const target = input.move[a] * (input.run ? C.run : C.walk);
        const acc = (b.grounded ? C.groundAccel : C.airAccel) * dt;
        b.v[a] += clamp(target - b.v[a], -acc, acc);
      } else if (b.grounded) {
        b.v[a] *= Math.exp(-C.crateFriction * dt);
        if (Math.abs(b.v[a]) < 0.01) b.v[a] = 0;
      }
    }
    if (isPlayer && input?.jump && b.grounded) {
      b.v[ga] = -gs * C.jump;
      this.events.push({ t: 'jump' });
    }
    const wasGrounded = b.grounded;
    const fallSpeed = Math.abs(b.v[ga]);
    b.grounded = false;
    b.ground = -1;
    for (const a of [0, 1, 2].filter((x) => x !== ga).concat(ga)) {
      const d = b.v[a] * dt;
      if (d === 0) continue;
      let tag = this.moveAxis(b, a, d);
      if (tag >= TAG_CRATE && tag < TAG_PLAYER && isPlayer && a !== ga) {
        const crate = this.crates[tag - TAG_CRATE];
        const rem = d - this.moved;
        const pushed = clamp(rem, -C.pushSpeed * dt, C.pushSpeed * dt);
        this.moveAxis(crate, a, pushed, b.tag);
        tag = this.moveAxis(b, a, pushed);
        b.v[a] = clamp(b.v[a], -C.pushSpeed, C.pushSpeed);
        if (tag < 0) continue;
      }
      if (tag >= 0) {
        if (a === ga && Math.sign(d) === gs) { b.grounded = true; b.ground = tag; }
        b.v[a] = 0;
      }
    }
    if (b.grounded && !wasGrounded && fallSpeed > 3) {
      this.events.push({ t: 'land', speed: fallSpeed, p: copy(b.p), crate: !isPlayer });
    }
  }

  private outOfBounds(p: V3): boolean {
    for (let a = 0; a < 3; a++) if (p[a] < this.lo[a] || p[a] > this.hi[a]) return true;
    return false;
  }

  kill(cause: string) {
    if (this.dead > 0 || this.complete) return;
    this.dead = C.deathDelay;
    this.deaths++;
    this.player.v = [0, 0, 0];
    this.events.push({ t: 'die', cause });
  }

  private doRespawn() {
    this.dead = 0;
    const pl = this.player;
    this.gravity = this.respawn.g;
    pl.g = this.respawn.g;
    pl.h = [C.playerHalf, C.playerHalf, C.playerHalf];
    pl.h[axisOf(pl.g)] = C.playerTall;
    pl.p = copy(this.respawn.p);
    pl.v = [0, 0, 0];
    pl.grounded = false;
    this.canSwitch = true;
    this.events.push({ t: 'respawn' });
  }

  /** Global gravity change requested by the player (keys) — validated against level rules. */
  private requestGravity(d: number) {
    if (d === this.gravity) return;
    if (!this.level.allow.includes(d)) { this.events.push({ t: 'deny', reason: 'Direction locked here' }); return; }
    if (this.fieldAt(this.player.p) >= 0) { this.events.push({ t: 'deny', reason: 'A gravity field holds you' }); return; }
    if (!this.canSwitch) { this.events.push({ t: 'deny', reason: 'Touch a surface first' }); return; }
    if (this.cooldown > 0) return;
    if (this.opts.maxShifts != null && this.shifts >= this.opts.maxShifts) { this.events.push({ t: 'deny', reason: 'Shift limit reached' }); return; }
    if (!this.reshape(this.player, d)) { this.events.push({ t: 'deny', reason: 'No room to turn' }); return; }
    this.setGlobalGravity(d, false);
    this.shifts++;
    this.canSwitch = false;
    this.cooldown = C.switchCooldown;
  }

  setGlobalGravity(d: number, device: boolean) {
    const from = this.gravity;
    this.gravity = d;
    const pl = this.player;
    if (this.fieldAt(pl.p) < 0) {
      pl.g = d;
      pl.v = [0, 0, 0]; // no velocity spikes across a switch
    }
    this.events.push({ t: 'gravity', d, from, device });
  }

  private interact() {
    const sw = this.level.switches ?? [];
    let best = -1, bd = 1.9;
    sw.forEach((s, i) => { const dd = dist(s.p, this.player.p); if (dd < bd) { bd = dd; best = i; } });
    if (best < 0) return;
    const s = sw[best];
    if (s.grav !== undefined) {
      if (s.grav === this.gravity) return;
      if (!this.reshape(this.player, s.grav)) { this.events.push({ t: 'deny', reason: 'No room to turn' }); return; }
      this.setGlobalGravity(s.grav, true);
      this.events.push({ t: 'switch', on: true, p: copy(s.p) });
    } else {
      this.levers[best] = !this.levers[best];
      this.events.push({ t: 'switch', on: this.levers[best], p: copy(s.p) });
    }
  }

  nearestInteractable(): number {
    let best = -1, bd = 1.9;
    (this.level.switches ?? []).forEach((s, i) => { const dd = dist(s.p, this.player.p); if (dd < bd) { bd = dd; best = i; } });
    return best;
  }

  // ---------------------------------------------------------------- main step
  step(input: SimInput) {
    if (this.complete) return;
    const dt = C.dt;
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.updateSignals();
    this.updateDoors(dt);
    this.updatePlatforms(dt);

    for (const c of this.crates) {
      const f = this.fieldAt(c.p);
      c.g = f >= 0 ? f : this.gravity;
      this.integrate(c, null, dt);
      if (this.outOfBounds(c.p)) {
        c.p = copy(c.spawn); c.v = [0, 0, 0];
        if (this.overlapsAny(c)) c.p[1] += 1;
      }
    }

    if (this.dead > 0) {
      this.dead -= dt;
      if (this.dead <= 0) this.doRespawn();
      this.updateLasers();
      return;
    }

    const pl = this.player;
    if (input.gravity !== null) this.requestGravity(input.gravity);
    if (input.interact) this.interact();

    const f = this.fieldAt(pl.p);
    const want = f >= 0 ? f : this.gravity;
    if (want !== pl.g) {
      if (this.reshape(pl, want)) { pl.v[axisOf(pl.g)] = 0; pl.g = want; }
    }
    this.integrate(pl, input, dt);
    if (pl.grounded) this.canSwitch = true;

    this.updateLasers();
    for (const beam of this.beams) if (beam.on && this.beamHits(pl, beam)) { this.kill('laser'); return; }
    if (this.outOfBounds(pl.p)) { this.kill('void'); return; }

    (this.level.cores ?? []).forEach((c, i) => {
      if (!this.coresTaken[i] && dist(c.p, pl.p) < 0.95) { this.coresTaken[i] = true; this.events.push({ t: 'core', p: copy(c.p) }); }
    });
    if (!this.opts.noCheckpoints) (this.level.checkpoints ?? []).forEach((c, i) => {
      if (i !== this.checkpoint && dist(c.p, pl.p) < 1.1 && pl.grounded) {
        this.checkpoint = i;
        this.respawn = { p: copy(c.p), g: c.g };
        this.events.push({ t: 'checkpoint', p: copy(c.p) });
      }
    });
    const ex = this.level.exit;
    if (this.req(ex.req) && dist(ex.p, pl.p) < 1.0) {
      this.complete = true;
      this.events.push({ t: 'complete' });
    }
  }

  exitActive(): boolean { return this.req(this.level.exit.req); }
}
