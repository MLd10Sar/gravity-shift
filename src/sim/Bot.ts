import { CONFIG as C } from '../game/GameConfig';
import { axisOf, clamp, len, sub, V3 } from './math';
import { emptyInput, SimInput, Simulation } from './Simulation';

/** Scripted solution steps. World-space coordinates; the gravity-axis component and any NaN component are ignored. */
export type Act =
  | ['go', number, number, number, number?]   // walk to point (tolerance)
  | ['jump', number, number, number]          // jump toward point, wait for landing
  | ['grav', number]                          // request gravity, wait to settle
  | ['settle']                                // wait until grounded and still
  | ['wait', number]
  | ['use']
  | ['until', (s: Simulation) => boolean, string?]
  | ['push', number, number, number];         // push crate idx along axis until coordinate reached

export class Bot {
  i = 0;
  private t = 0;
  private phase = 0;
  private stable = 0;
  private pushSign = 0;
  done = false;
  fail: string | null = null;
  constructor(public acts: Act[]) { if (!acts.length) this.done = true; }

  private advance() {
    this.i++; this.t = 0; this.phase = 0; this.stable = 0;
    if (this.i >= this.acts.length) this.done = true;
  }

  private steer(sim: Simulation, tgt: V3, inp: SimInput, run = true): number {
    const P = sim.player;
    const d = sub(tgt, P.p);
    d[axisOf(P.g)] = 0;
    for (let k = 0; k < 3; k++) if (Number.isNaN(d[k])) d[k] = 0; // NaN = "any value on this axis"
    const L = len(d);
    if (L > 1e-6) {
      const k = Math.min(1, L * 1.6) / L;
      inp.move = [d[0] * k, d[1] * k, d[2] * k];
    }
    inp.run = run && L > 2.5;
    return L;
  }

  next(sim: Simulation): SimInput {
    const inp = emptyInput();
    if (this.done || this.fail) return inp;
    if (sim.dead > 0) return inp;
    const a = this.acts[this.i];
    this.t += C.dt;
    if (this.t > 30) { this.fail = `step ${this.i} (${a[0]}${a[0] === 'until' ? ' ' + (a[2] ?? '') : ''}) timed out`; return inp; }
    const P = sim.player;
    const still = () => P.grounded && len(P.v) < 0.3;
    switch (a[0]) {
      case 'go': {
        if (this.steer(sim, [a[1], a[2], a[3]], inp) < (a[4] ?? 0.18)) { inp.move = [0, 0, 0]; this.advance(); }
        break;
      }
      case 'jump': {
        this.steer(sim, [a[1], a[2], a[3]], inp, false);
        if (this.phase === 0) { inp.jump = true; this.phase = 1; }
        else if (P.grounded && this.t > 0.15) this.advance();
        break;
      }
      case 'grav': {
        if (this.phase === 0) { inp.gravity = a[1]; this.phase = 1; break; }
        if (this.phase === 1 && sim.player.g !== a[1] && sim.gravity !== a[1]) { this.fail = `step ${this.i} gravity ${a[1]} denied`; break; }
        this.phase = 2;
        this.stable = still() ? this.stable + C.dt : 0;
        if (this.stable > 0.12) this.advance();
        break;
      }
      case 'settle': {
        this.stable = still() ? this.stable + C.dt : 0;
        if (this.stable > 0.12) this.advance();
        break;
      }
      case 'wait': if (this.t >= a[1]) this.advance(); break;
      case 'use': inp.interact = true; this.advance(); break;
      case 'until': if (a[1](sim)) this.advance(); break;
      case 'push': {
        const [, ci, axis, target] = a;
        const c = sim.crates[ci];
        if (this.phase === 0) { this.pushSign = Math.sign(target - c.p[axis]); this.phase = 1; }
        const s = this.pushSign;
        if (s * (target - c.p[axis]) <= 0.02) { this.advance(); break; }
        const m: V3 = [0, 0, 0];
        m[axis] = s * Math.min(1, Math.abs(target - c.p[axis]) * 3 + 0.25);
        const ga = axisOf(P.g);
        for (let o = 0; o < 3; o++) if (o !== axis && o !== ga) m[o] = clamp((c.p[o] - P.p[o]) * 3, -0.6, 0.6);
        inp.move = m;
        break;
      }
    }
    return inp;
  }
}

/** Run a level solution headlessly. Used by unit tests and par-time calibration. */
export function runSolution(sim: Simulation, acts: Act[], maxSeconds = 300) {
  const bot = new Bot(acts);
  const steps = Math.round(maxSeconds / C.dt);
  for (let k = 0; k < steps && !sim.complete && !bot.fail; k++) {
    sim.step(bot.next(sim));
    sim.events.length = 0;
  }
  return { complete: sim.complete, time: sim.time, deaths: sim.deaths, fail: bot.fail, step: bot.i, cores: sim.coreCount() };
}
