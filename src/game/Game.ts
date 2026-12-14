import * as THREE from 'three';
import { CONFIG } from './GameConfig';
import { AudioEngine } from '../audio/AudioEngine';
import { LEVELS } from '../levels/levels';
import { SOLUTIONS } from '../levels/solutions';
import { CameraRig } from '../render/CameraRig';
import { Effects } from '../render/Effects';
import { LevelView } from '../render/LevelView';
import { FN, PALETTES } from '../render/palette';
import { PlayerView } from '../render/PlayerView';
import { Renderer } from '../render/Renderer';
import { Bot } from '../sim/Bot';
import { DIRS, DIR_NAMES, V3, copy, opposite } from '../sim/math';
import { emptyInput, SimEvent, SimInput, Simulation, SimOptions, TAG_STATIC } from '../sim/Simulation';
import { InputManager } from '../systems/InputManager';
import { Mode, SaveManager } from '../systems/SaveManager';
import { UI } from '../ui/UI';

type State = 'menu' | 'playing' | 'paused' | 'complete' | 'ending';
const SHOWCASE = 5; // "Floating Garden" doubles as the animated title backdrop

export class Game {
  private renderer: Renderer;
  private rig: CameraRig;
  private player = new PlayerView();
  private fx: Effects;
  private audio = new AudioEngine();
  private save: SaveManager;
  private input: InputManager;
  private ui: UI;
  private sim: Simulation | null = null;
  private view: LevelView | null = null;
  private index = 0;
  private mode: Mode = 'campaign';
  private state: State = 'menu';
  private acc = 0;
  private last = performance.now();
  private t = 0;
  private prevP: V3 = [0, 0, 0];
  private prevCrates: V3[] = [];
  private prevPlats: V3[] = [];
  private lastG = 0;
  private hints = 0;
  private bot: Bot | null = null;
  private menuAngle = 0;
  private completeTimer = -1;
  private debugOn = false;
  private debugAllowed = new URLSearchParams(location.search).has('debug');
  private debugObjs: { box: THREE.Box3Helper; arrow: THREE.ArrowHelper; probe: THREE.Line } | null = null;
  private fps = 60;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.rig = new CameraRig(this.renderer.camera);
    this.fx = new Effects(this.renderer.assets.glow);
    this.renderer.scene.add(this.player.root, this.fx.group);
    this.save = new SaveManager(localStorage, LEVELS.length);
    this.input = new InputManager(canvas, this.save.settings.bindings);
    this.player.onStep = () => this.audio.play('step');
    this.ui = new UI({
      play: (i, m) => this.startLevel(i, m),
      resume: () => this.resume(),
      restart: () => this.startLevel(this.index, this.mode),
      menu: () => this.toMenu(),
      next: () => this.next(),
      hint: () => this.showHint(),
      watch: () => this.watch(),
      settingsChanged: () => this.applySettings(),
      resetProgress: () => this.save.resetProgress(),
      sound: (n) => this.audio.play(n),
    }, this.save, this.input);
    this.applySettings();
    // first gesture unlocks audio (browser autoplay policy)
    const unlock = () => this.audio.unlock();
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
    this.input.onPointerLockChange = (locked) => {
      if (!locked && this.state === 'playing' && !matchMedia('(pointer: coarse)').matches) this.pause();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.state === 'playing') this.pause(); this.audio.suspend(true); }
      else this.audio.suspend(false);
    });
    this.toMenu();
    requestAnimationFrame((n) => this.frame(n));
  }

  // ---------------------------------------------------------------- flow
  private load(index: number, opts: SimOptions = {}) {
    this.view?.dispose();
    const level = LEVELS[index];
    this.sim = new Simulation(level, opts);
    const pal = PALETTES[level.world - 1];
    this.view = new LevelView(this.sim, pal, this.renderer.assets);
    this.renderer.scene.add(this.view.group);
    const g = this.sim.grid;
    this.renderer.setWorld(level.world - 1, new THREE.Vector3(g.min[0] + g.size[0] / 2, g.min[1] + g.size[1] / 2, g.min[2] + g.size[2] / 2));
    this.fx.clear();
    this.fx.setMoteColor(pal.mote);
    this.fx.setGravity(this.sim.gravity);
    const sp = new THREE.Vector3(...level.spawn);
    this.rig.reset(this.sim.player.g, sp, level.yaw ?? 0);
    this.player.facing.set(-Math.sin(level.yaw ?? 0), 0, -Math.cos(level.yaw ?? 0));
    this.player.root.position.copy(sp);
    this.lastG = this.sim.player.g;
    this.snapshot();
    this.acc = 0;
    this.audio.setWorld(level.world - 1);
  }

  private startLevel(index: number, mode: Mode, then?: () => void) {
    this.audio.unlock();
    this.ui.fade(true);
    this.input.enabled = false;
    setTimeout(() => {
      this.index = index; this.mode = mode;
      const maxShifts = mode === 'challenge' ? SOLUTIONS[LEVELS[index].id].filter((a) => a[0] === 'grav').length + 1 : null;
      this.load(index, { maxShifts, noCheckpoints: mode === 'challenge' });
      this.state = 'playing';
      this.hints = 0; this.bot = null; this.completeTimer = -1;
      this.save.data.last = index; this.save.data.mode = mode; this.save.save();
      this.ui.show(null); this.ui.hud(true);
      this.ui.setLevel(LEVELS[index], mode, maxShifts);
      this.ui.intro(LEVELS[index], mode);
      this.renderer.showGizmo = true;
      this.input.clear(); this.input.enabled = true;
      this.last = performance.now();
      this.ui.fade(false);
      then?.();
    }, 320);
  }

  private toMenu() {
    this.input.releasePointer();
    this.state = 'menu';
    this.bot = null;
    this.load(SHOWCASE);
    this.ui.hud(false);
    this.renderer.showGizmo = false;
    this.ui.show('menu');
    this.input.enabled = false;
    this.ui.fade(false);
  }

  private pause() {
    if (this.state !== 'playing' || !this.sim) return;
    this.state = 'paused';
    this.input.releasePointer();
    this.ui.showPause(this.sim.level, this.hints, this.mode);
    this.input.enabled = false;
  }
  private resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.show(null);
    this.input.clear(); this.input.enabled = true;
    this.last = performance.now();
  }

  private next() {
    if (this.index === LEVELS.length - 1 && this.mode === 'campaign') { this.state = 'ending'; this.ui.hud(false); this.ui.showEnding(); return; }
    const n = Math.min(LEVELS.length - 1, this.index + 1);
    if (this.mode !== 'campaign' && !this.save.record(LEVELS[n].id).done) { this.toMenu(); this.ui.show('levels'); return; }
    this.startLevel(n, this.mode);
  }

  private showHint() {
    if (!this.sim || this.state === 'menu') return;
    if (this.mode === 'timetrial') { this.ui.toast('No hints in Time Trial'); return; }
    this.hints = Math.min(3, this.hints + 1);
    this.ui.hint(`<span class="kicker" style="color:var(--violet)">Hint ${this.hints}/3</span><br>${this.sim.level.hints[this.hints - 1]}${this.hints === 3 ? '<br><small style="color:var(--dim)">Still stuck? Pause → Watch solution.</small>' : ''}`);
  }

  private watch() {
    const keepHints = this.hints;
    this.startLevel(this.index, this.mode === 'timetrial' ? 'campaign' : this.mode, () => {
      this.hints = keepHints;
      this.bot = new Bot(SOLUTIONS[LEVELS[this.index].id]);
      this.ui.toast('Watching the solution — press Esc to take over', true);
    });
  }

  private applySettings() {
    const s = this.save.settings;
    this.audio.vol = { master: s.master, music: s.music, sfx: s.sfx };
    this.audio.applyVolumes();
    this.rig.sensitivity = s.mouseSens;
    this.rig.invertY = s.invertY;
    this.input.bindings = s.bindings;
    if (this.renderer.quality !== s.quality) this.renderer.setQuality(s.quality);
    if (this.sim && this.state !== 'menu') this.ui.setLevel(this.sim.level, this.mode, this.sim.opts.maxShifts ?? null);
  }

  // ---------------------------------------------------------------- input → sim
  private gatherInput(): SimInput {
    const sim = this.sim!, inp = emptyInput(), I = this.input;
    if (this.bot) {
      if (I.codePressed('Escape')) { this.bot = null; this.ui.toast('Your turn', true); }
      return inp; // the bot fills input inside the fixed step
    }
    const ax = I.moveAxes();
    const { fwd, right } = this.rig.moveBasis(sim.player.g);
    const m = fwd.multiplyScalar(ax.y).add(right.multiplyScalar(ax.x));
    inp.move = [m.x, m.y, m.z];
    inp.run = I.isDown('run');
    inp.jump = I.wasPressed('jump');
    inp.interact = I.wasPressed('interact');
    for (let d = 0; d < 6; d++) if (I.codePressed(`Digit${d + 1}`) || I.codePressed(`Numpad${d + 1}`)) inp.gravity = d;
    const rel: [string, 'fwd' | 'back' | 'left' | 'right'][] = [['ArrowUp', 'fwd'], ['ArrowDown', 'back'], ['ArrowLeft', 'left'], ['ArrowRight', 'right']];
    for (const [code, w] of rel) if (I.codePressed(code)) inp.gravity = this.rig.relativeDir(w);
    if (I.wasPressed('flip')) inp.gravity = opposite(sim.gravity);
    const allow = sim.level.allow;
    if (I.wasPressed('nextGrav') || I.wasPressed('prevGrav')) {
      const cur = Math.max(0, allow.indexOf(sim.gravity));
      inp.gravity = allow[(cur + (I.wasPressed('nextGrav') ? 1 : allow.length - 1)) % allow.length];
    }
    if (I.wasPressed('recenter')) this.rig.recenter(this.player.facing);
    if (I.wasPressed('hint')) this.showHint();
    if (I.wasPressed('restart')) this.startLevel(this.index, this.mode);
    if (I.codePressed('Escape')) this.pause();
    if (this.debugAllowed && I.codePressed('F3')) this.debugOn = !this.debugOn;
    return inp;
  }

  private snapshot() {
    const sim = this.sim!;
    this.prevP = copy(sim.player.p);
    this.prevCrates = sim.crates.map((c) => copy(c.p));
    this.prevPlats = sim.platforms.map((p) => copy(p.min));
  }

  // ---------------------------------------------------------------- events → feedback
  private handle(e: SimEvent) {
    const sim = this.sim!;
    const pp = new THREE.Vector3(...sim.player.p);
    const up = new THREE.Vector3(...DIRS[sim.player.g]).negate();
    switch (e.t) {
      case 'gravity':
        this.audio.play('gravity');
        this.ui.flash('rgba(56,225,255,.38)');
        this.fx.ring(pp, new THREE.Vector3(...DIRS[e.d]), FN.interact, 3, 0.55);
        this.fx.burst(pp, 40, FN.interact, 5, 0.7, 0.22);
        this.fx.setGravity(e.d);
        this.renderer.gizmo.flash();
        this.player.shifted();
        if (e.device) this.ui.toast(`Gravity device: ${DIR_NAMES[e.d]}`, true);
        break;
      case 'deny': this.audio.play('deny'); this.ui.toast(e.reason); break;
      case 'land':
        if (e.crate) { this.audio.play('land', 0.6); this.fx.burst(e.p, 10, 0xcfd8e6, 2, 0.5, 0.18, 3); break; }
        this.audio.play('land', Math.min(1.5, e.speed / 10));
        this.player.landed(e.speed);
        this.fx.burst(pp.clone().addScaledVector(up, -0.7), Math.min(30, Math.floor(e.speed * 1.5)), 0xcfd8e6, 2.2, 0.55, 0.2, 3, up);
        break;
      case 'jump': this.audio.play('jump'); break;
      case 'core':
        this.audio.play('core');
        this.fx.burst(e.p, 60, FN.mystery, 5, 1, 0.3);
        this.fx.ring(new THREE.Vector3(...e.p), up, FN.mystery, 2, 0.5);
        this.ui.toast(`Energy core ${sim.coreCount()}/${sim.coresTaken.length}`, true);
        break;
      case 'plate': this.audio.play('plate', e.on ? 1 : -1); if (e.on) this.fx.burst(e.p, 16, FN.success, 2, 0.5, 0.18); break;
      case 'door': this.audio.play('door', e.on ? 1 : -1); this.fx.burst(e.p, 24, e.on ? FN.success : FN.interact, 2.5, 0.6, 0.2); break;
      case 'switch': this.audio.play('switch'); this.fx.burst(e.p, 18, FN.interact, 2, 0.5, 0.18); break;
      case 'die':
        this.audio.play('die');
        this.ui.flash('rgba(255,140,40,.45)');
        this.fx.burst(pp, 70, e.cause === 'laser' ? FN.hazard : 0xcfd8e6, 6, 0.9, 0.26);
        this.ui.toast(e.cause === 'void' ? 'Lost to the void' : e.cause === 'laser' ? 'Burned by a laser' : 'Crushed');
        break;
      case 'respawn': this.fx.burst(pp, 30, FN.interact, 2.5, 0.7, 0.22); this.fx.setGravity(sim.gravity); break;
      case 'checkpoint': this.audio.play('checkpoint'); this.ui.toast('Checkpoint', true); this.fx.burst(e.p, 20, FN.success, 2, 0.6, 0.2); break;
      case 'complete':
        this.audio.play('complete');
        this.fx.burst(pp, 140, FN.success, 7, 1.4, 0.32);
        this.fx.ring(pp, up, FN.success, 6, 1);
        this.completeTimer = 1.3;
        break;
    }
  }

  private finishLevel() {
    const sim = this.sim!, level = sim.level;
    this.input.releasePointer();
    if (this.bot) { // watched solutions are not recorded
      this.bot = null;
      this.state = 'complete';
      this.ui.toast('That is one way. Now you try.', true);
      setTimeout(() => this.startLevel(this.index, this.mode), 900);
      return;
    }
    this.state = 'complete';
    const total = level.cores?.length ?? 0;
    const r = this.save.complete(this.index, level.id, this.mode, sim.time, sim.coreCount(), total, level.par);
    this.ui.hud(false);
    this.ui.showComplete({ level, time: sim.time, cores: sim.coreCount(), total, deaths: sim.deaths, shifts: sim.shifts, stars: r.stars, newBest: r.newBest, mode: this.mode, last: this.index === LEVELS.length - 1 && this.mode === 'campaign' });
  }

  // ---------------------------------------------------------------- main loop
  private frame(now: number) {
    requestAnimationFrame((n) => this.frame(n));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.fps += (1 / Math.max(1e-3, dt) - this.fps) * 0.05;
    try { this.tick(dt); } catch (err) { console.error('[GravityShift] frame error', err); }
    this.input.endFrame();
  }

  private tick(dt: number) {
    const sim = this.sim;
    if (!sim) return;
    const look = this.input.takeLook();
    if (this.state === 'playing') {
      this.rig.rotate(look.x, look.y);
      let inp = this.gatherInput();
      if (this.state !== 'playing' || this.sim !== sim) { this.draw(dt, 1); return; }
      this.acc += dt;
      let steps = 0;
      while (this.acc >= CONFIG.dt && steps < 8) {
        this.snapshot();
        sim.step(this.bot ? this.bot.next(sim) : inp);
        inp = { ...inp, jump: false, interact: false, gravity: null }; // edge inputs apply once
        for (const e of sim.events) this.handle(e);
        sim.events.length = 0;
        this.acc -= CONFIG.dt; steps++;
      }
      if (steps === 8) this.acc = 0;
      if (this.completeTimer > 0) { this.completeTimer -= dt; if (this.completeTimer <= 0) this.finishLevel(); }
      const near = sim.nearestInteractable();
      const sw = near >= 0 ? sim.level.switches![near] : null;
      this.ui.updateHud({
        cores: sim.coreCount(), total: sim.coresTaken.length, time: sim.time, gravity: sim.gravity,
        shifts: sim.shifts, maxShifts: sim.opts.maxShifts ?? null,
        prompt: this.bot ? 'Watching solution · Esc to take over' : sw ? (sw.grav !== undefined ? `F — Gravity device: ${DIR_NAMES[sw.grav]}` : `F — ${sim.levers[near] ? 'Release' : 'Pull'} lever`) : null,
        objective: sim.level.exit.req?.includes('cores') && sim.exitActive() ? 'The exit is open — reach the ring' : undefined,
      });
    } else if (this.state === 'menu') {
      this.acc += dt;
      while (this.acc >= CONFIG.dt) { this.snapshot(); sim.step(emptyInput()); sim.events.length = 0; this.acc -= CONFIG.dt; }
    } else if (this.state === 'paused' && this.input.codePressed('Escape') && this.ui.current === 'pause') {
      this.resume();
    }
    this.draw(dt, this.state === 'playing' || this.state === 'menu' ? this.acc / CONFIG.dt : 1);
  }

  private draw(dt: number, alpha: number) {
    const sim = this.sim!;
    const lerp = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * alpha, a[1] + (b[1] - a[1]) * alpha, a[2] + (b[2] - a[2]) * alpha];
    const pos = new THREE.Vector3(...lerp(this.prevP, sim.player.p));
    if (sim.player.g !== this.lastG) {
      const q = this.rig.setGravity(sim.player.g);
      this.player.rotateFacing(q);
      this.lastG = sim.player.g;
    }
    const active = this.state === 'playing' || this.state === 'menu';
    this.player.update(active ? dt : 0, pos, sim.player.g, sim.player.v, sim.player.grounded, sim.dead <= 0);
    this.view!.update(this.t, active ? dt : 0, sim.crates.map((c, i) => lerp(this.prevCrates[i] ?? c.p, c.p)), sim.platforms.map((p, i) => lerp(this.prevPlats[i] ?? p.min, p.min)));
    const cam = this.renderer.camera;
    if (this.state === 'menu') {
      const g = sim.grid;
      const c = new THREE.Vector3(g.min[0] + g.size[0] / 2, g.min[1] + g.size[1] / 2, g.min[2] + g.size[2] / 2);
      this.menuAngle += dt * 0.07;
      cam.position.set(c.x + Math.cos(this.menuAngle) * 24, c.y + 7 + Math.sin(this.menuAngle * 0.7) * 3, c.z + Math.sin(this.menuAngle) * 24);
      cam.up.set(0, 1, 0);
      cam.lookAt(c.x - 4, c.y, c.z);
    } else {
      this.rig.update(dt, pos, sim.grid);
    }
    cam.fov = 62 + this.rig.transition * 7;
    cam.updateProjectionMatrix();
    this.fx.update(active ? dt : 0, cam.position);
    this.renderer.follow(pos);
    this.updateDebug(pos);
    this.renderer.render(dt, this.t, sim.gravity, sim.level.allow);
  }

  // ---------------------------------------------------------------- debug mode (?debug, toggle F3)
  private updateDebug(pos: THREE.Vector3) {
    const sim = this.sim!;
    if (!this.debugOn || this.state === 'menu') {
      if (this.debugObjs) { for (const o of Object.values(this.debugObjs)) o.removeFromParent(); this.debugObjs = null; }
      this.ui.debug(null);
      return;
    }
    if (!this.debugObjs) {
      const box = new THREE.Box3Helper(new THREE.Box3(), 0x00ff88);
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 2, 0xff3366);
      const probe = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffff00 }));
      this.debugObjs = { box, arrow, probe };
      this.renderer.scene.add(box, arrow, probe);
    }
    const P = sim.player;
    this.debugObjs.box.box.setFromCenterAndSize(pos, new THREE.Vector3(P.h[0] * 2, P.h[1] * 2, P.h[2] * 2));
    const g = new THREE.Vector3(...DIRS[P.g]);
    this.debugObjs.arrow.position.copy(pos); this.debugObjs.arrow.setDirection(g);
    const hit = sim.grid.raycast(P.p, DIRS[P.g] as V3, 30);
    this.debugObjs.probe.geometry.setFromPoints([pos, pos.clone().addScaledVector(g, hit)]);
    this.ui.debug([
      `FPS ${this.fps.toFixed(0)}  level ${sim.level.id} ${sim.level.name}`,
      `gravity global ${DIR_NAMES[sim.gravity]}  player ${DIR_NAMES[P.g]}  field ${sim.fieldAt(P.p) >= 0 ? DIR_NAMES[sim.fieldAt(P.p)] : '—'}`,
      `pos ${P.p.map((x) => x.toFixed(2)).join(', ')}`,
      `vel ${P.v.map((x) => x.toFixed(2)).join(', ')}`,
      `grounded ${P.grounded} on ${P.ground === TAG_STATIC ? 'static' : P.ground}  canShift ${sim.canSwitch}  probe ${hit.toFixed(2)}m`,
      `shifts ${sim.shifts}  deaths ${sim.deaths}  signals ${[...sim.signals.keys()].join(',') || '—'}`,
    ].join('\n'));
  }
}
