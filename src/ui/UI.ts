import { LEVELS, WORLDS } from '../levels/levels';
import { DIR_NAMES } from '../sim/math';
import type { LevelDef } from '../sim/types';
import { Action, Mode, SaveManager, Settings } from '../systems/SaveManager';
import { InputManager, keyLabel } from '../systems/InputManager';
import { CSS } from './styles';

export interface UIHandlers {
  play(index: number, mode: Mode): void;
  resume(): void;
  restart(): void;
  menu(): void;
  next(): void;
  hint(): void;
  watch(): void;
  settingsChanged(s: Settings): void;
  resetProgress(): void;
  sound(name: 'ui' | 'uiBack'): void;
}

type ScreenName = 'menu' | 'levels' | 'settings' | 'credits' | 'pause' | 'complete' | 'ending' | 'confirm';

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
const fmt = (t: number | null) => (t === null ? '—' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`);
const starStr = (n: number) => '★'.repeat(n) + `<i>${'★'.repeat(3 - n)}</i>`;

export class UI {
  root: HTMLElement;
  private screens = new Map<ScreenName, HTMLElement>();
  private hudEl!: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  private returnTo: ScreenName = 'menu';
  private toastTimer = 0;
  private hintTimer = 0;
  private lsMode: Mode = 'campaign';
  current: ScreenName | null = null;

  constructor(private H: UIHandlers, private save: SaveManager, private input: InputManager) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.root = document.getElementById('ui')!;
    this.buildHud();
    this.buildMenu();
    this.buildLevels();
    this.buildSettings();
    this.buildCredits();
    this.buildPause();
    this.buildComplete();
    this.buildEnding();
    this.buildConfirm();
    this.buildTouch();
    document.body.append(h('div', { id: 'flash' }), h('div', { id: 'fade' }), h('div', { id: 'debug' }));
    this.root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) this.H.sound('ui'); });
  }

  private screen(name: ScreenName, cls: string, ...kids: Node[]): HTMLElement {
    const s = h('div', { class: `screen ${cls}`, id: name }, ...kids);
    this.root.append(s);
    this.screens.set(name, s);
    return s;
  }
  private button(label: string, onClick: () => void, cls = 'btn', sub?: string): HTMLButtonElement {
    const b = h('button', { class: cls }, label) as HTMLButtonElement;
    if (sub) b.append(h('small', {}, sub));
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) onClick(); });
    return b;
  }

  show(name: ScreenName | null) {
    for (const [k, s] of this.screens) s.classList.toggle('on', k === name);
    this.current = name;
    if (name === 'menu') this.refreshMenu();
    if (name === 'levels') this.renderLevels();
    if (name === 'settings') this.renderSettings();
    const first = name && this.screens.get(name)!.querySelector('button:not([disabled])') as HTMLButtonElement | null;
    first?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- main menu
  private buildMenu() {
    this.el.continue = this.button('Continue', () => this.H.play(this.save.data.last, 'campaign'), 'btn primary');
    this.el.tt = this.button('Time Trial', () => { this.lsMode = 'timetrial'; this.show('levels'); });
    this.el.ch = this.button('Challenge', () => { this.lsMode = 'challenge'; this.show('levels'); });
    const col = h('div', { class: 'menu-col' },
      this.el.continue,
      this.button('New Game', () => this.H.play(0, 'campaign'), 'btn', 'Begin at The Awakening'),
      this.button('Level Select', () => { this.lsMode = 'campaign'; this.show('levels'); }),
      this.el.tt, this.el.ch,
      this.button('Settings', () => { this.returnTo = 'menu'; this.show('settings'); }),
      this.button('Credits', () => this.show('credits')),
    );
    const logo = h('div', { class: 'logo' });
    logo.innerHTML = '<span class="g">GRAVITY</span><span class="s">SHIF<span>T</span></span>';
    this.screen('menu', '', h('div', {}, logo, h('div', { class: 'tagline' }, 'The floor is wherever you decide it is.'), col),
      h('div', { class: 'foot' }, 'Created by BhmN · Mouse + keyboard recommended · Click the world to look around'));
  }

  private refreshMenu() {
    const d = this.save.data;
    const started = Object.keys(d.levels).length > 0 || d.unlocked > 0;
    const c = this.el.continue as HTMLButtonElement;
    c.style.display = started ? '' : 'none';
    c.querySelector('small')?.remove();
    c.append(h('small', {}, `${LEVELS[d.last].id} · ${LEVELS[d.last].name}`));
    const ttOpen = this.timeTrialOpen(), chOpen = d.finished;
    (this.el.tt as HTMLButtonElement).disabled = !ttOpen;
    (this.el.ch as HTMLButtonElement).disabled = !chOpen;
    this.el.tt.querySelector('small')?.remove(); this.el.ch.querySelector('small')?.remove();
    this.el.tt.append(h('small', {}, ttOpen ? 'Race the clock on any cleared level' : 'Clear World 3 to unlock'));
    this.el.ch.append(h('small', {}, chOpen ? 'Limited shifts, no checkpoints' : 'Finish the campaign to unlock'));
  }
  timeTrialOpen() { return LEVELS.slice(0, 9).every((l) => this.save.record(l.id).done); }

  // ---------------------------------------------------------------- level select
  private buildLevels() {
    this.el.lsBody = h('div', {});
    this.screen('levels', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker' }, 'Select'), h('h2', {}, 'Levels'), this.el.lsBody,
      h('div', { class: 'row' }, this.button('Back', () => this.show('menu')))));
  }

  private renderLevels() {
    const body = this.el.lsBody; body.innerHTML = '';
    const tabs = h('div', { class: 'tabs' });
    const modes: [Mode, string, boolean][] = [['campaign', 'Campaign', true], ['timetrial', 'Time Trial', this.timeTrialOpen()], ['challenge', 'Challenge', this.save.data.finished]];
    for (const [m, label, open] of modes) {
      const t = this.button(label, () => { this.lsMode = m; this.renderLevels(); }, `tab${this.lsMode === m ? ' on' : ''}`);
      t.disabled = !open;
      tabs.append(t);
    }
    body.append(tabs);
    const desc = { campaign: 'Replay any unlocked level.', timetrial: 'No hints. Beat your best time. Gold medal at 40% of par.', challenge: 'Harder variants: a strict gravity-shift budget and no checkpoints.' }[this.lsMode];
    body.append(h('div', { style: 'color:var(--dim);font-size:13px;margin-bottom:8px' }, desc));
    const worlds = h('div', { class: 'worlds' });
    WORLDS.forEach((w, wi) => {
      const grid = h('div', { class: 'lv' });
      LEVELS.forEach((l, i) => {
        if (l.world !== wi + 1) return;
        const r = this.save.record(l.id);
        const unlocked = this.lsMode === 'campaign' ? i <= this.save.data.unlocked : r.done;
        const card = h('button', { class: `lvcard${unlocked ? '' : ' locked'}` });
        const meta = h('div', { class: 'm' });
        const stars = h('span', { class: 'stars' }); stars.innerHTML = starStr(r.stars);
        meta.append(stars, h('span', {}, `◆ ${r.cores}/${l.cores?.length ?? 0}`),
          h('span', {}, this.lsMode === 'timetrial' ? `TT ${fmt(r.ttBest)} · par ${l.par}s` : `Best ${fmt(r.best)}`),
          h('span', {}, this.lsMode === 'challenge' ? (r.challenge ? '✓ cleared' : '') : (r.done ? '✓' : '')));
        card.append(h('div', { class: 'n' }, `${l.id}${unlocked ? '' : ' · LOCKED'}`), h('div', { class: 't' }, l.name), meta);
        card.addEventListener('click', () => { if (unlocked) this.H.play(i, this.lsMode); });
        grid.append(card);
      });
      const title = h('h3', {}, `World ${wi + 1} · `); title.append(h('b', {}, w.name));
      worlds.append(h('div', { class: 'world' }, title, grid));
    });
    body.append(worlds);
  }

  // ---------------------------------------------------------------- settings
  private buildSettings() {
    this.el.setBody = h('div', { class: 'set' });
    this.screen('settings', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker' }, 'Options'), h('h2', {}, 'Settings'), this.el.setBody,
      h('div', { class: 'row' },
        this.button('Done', () => this.show(this.returnTo)),
        this.button('Reset progress…', () => this.show('confirm')))));
  }

  private renderSettings() {
    const s = this.save.settings, body = this.el.setBody; body.innerHTML = '';
    const changed = () => { this.save.saveSettings(); this.H.settingsChanged(s); };
    const slider = (label: string, key: 'master' | 'music' | 'sfx' | 'mouseSens' | 'camSens', min: number, max: number) => {
      const inp = h('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(s[key]), 'aria-label': label }) as HTMLInputElement;
      inp.addEventListener('input', () => { s[key] = parseFloat(inp.value); changed(); });
      body.append(h('label', {}, label), inp);
    };
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
      const b = this.button(get() ? 'On' : 'Off', () => { set(!get()); b.textContent = get() ? 'On' : 'Off'; changed(); }, 'keybtn');
      body.append(h('label', {}, label), b);
    };
    body.append(h('div', { class: 'sect' }, 'Audio'));
    slider('Master volume', 'master', 0, 1); slider('Music volume', 'music', 0, 1); slider('Effects volume', 'sfx', 0, 1);
    body.append(h('div', { class: 'sect' }, 'Camera'));
    slider('Mouse sensitivity', 'mouseSens', 0.2, 3); slider('Camera (touch) sensitivity', 'camSens', 0.2, 3);
    toggle('Invert camera Y', () => s.invertY, (v) => { s.invertY = v; });
    body.append(h('div', { class: 'sect' }, 'Display'));
    const q = h('select', { 'aria-label': 'Graphics quality' }) as HTMLSelectElement;
    for (const o of ['low', 'medium', 'high']) { const op = h('option', { value: o }, o[0].toUpperCase() + o.slice(1)) as HTMLOptionElement; op.selected = s.quality === o; q.append(op); }
    q.addEventListener('change', () => { s.quality = q.value as Settings['quality']; changed(); });
    body.append(h('label', {}, 'Graphics quality'), q);
    const fs = this.button(document.fullscreenElement ? 'Exit' : 'Enter', () => {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
      setTimeout(() => { fs.textContent = document.fullscreenElement ? 'Exit' : 'Enter'; }, 200);
    }, 'keybtn');
    body.append(h('label', {}, 'Fullscreen'), fs);
    toggle('Show controls panel', () => s.showControls, (v) => { s.showControls = v; });
    body.append(h('div', { class: 'sect' }, 'Key bindings'));
    const names: Record<Action, string> = { forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', jump: 'Jump', run: 'Run', interact: 'Interact', prevGrav: 'Previous gravity', nextGrav: 'Next gravity', flip: 'Flip gravity', recenter: 'Recenter camera', hint: 'Hint', restart: 'Restart level' };
    (Object.keys(names) as Action[]).forEach((a) => {
      const b = this.button(keyLabel(s.bindings[a]), () => {
        b.textContent = 'Press a key…'; b.classList.add('wait');
        this.input.onAnyKey = (code) => {
          this.input.onAnyKey = null;
          if (code !== 'Escape') { s.bindings[a] = code; changed(); }
          b.textContent = keyLabel(s.bindings[a]); b.classList.remove('wait');
        };
      }, 'keybtn');
      body.append(h('label', {}, names[a]), b);
    });
    body.append(h('label', {}, 'Fixed keys'), h('span', { style: 'font-size:12px;color:var(--dim)' }, '1–6 set gravity · Arrows shift toward the camera direction · Esc pauses'));
  }

  // ---------------------------------------------------------------- credits / confirm
  private buildCredits() {
    this.screen('credits', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker' }, 'Credits'), h('h2', {}, 'Gravity Shift'),
      h('p', { style: 'color:var(--dim);line-height:1.7;max-width:480px' },
        'Created by BhmN. ',
        'Design, code, geometry, music and sound: generated procedurally in the browser. ',
        'Built with Three.js and the Web Audio API — no external art or audio assets.'),
      h('p', { style: 'color:var(--dim);line-height:1.7' }, 'Thanks for playing.'),
      h('div', { class: 'row' }, this.button('Back', () => this.show('menu')))));
  }
  private buildConfirm() {
    this.screen('confirm', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker', style: 'color:var(--amber)' }, 'Careful'), h('h2', {}, 'Reset all progress?'),
      h('p', { style: 'color:var(--dim)' }, 'Unlocked levels, best times, stars and cores will be erased. Settings are kept.'),
      h('div', { class: 'row' },
        this.button('Cancel', () => this.show('settings')),
        this.button('Erase progress', () => { this.H.resetProgress(); this.show('menu'); }))));
  }

  // ---------------------------------------------------------------- pause / complete / ending
  private buildPause() {
    this.el.watch = this.button('Watch solution', () => this.H.watch(), 'btn', 'Unlocks after all three hints');
    this.el.pauseSub = h('div', { style: 'color:var(--dim);font-size:13px;margin-bottom:12px' });
    this.el.pauseControls = h('div', { style: 'font-size:13px;color:var(--dim);line-height:1.9;margin-top:16px;display:none' });
    this.screen('pause', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker' }, 'Paused'), h('h2', {}, 'Gravity holds still'), this.el.pauseSub,
      h('div', { class: 'menu-col' },
        this.button('Resume', () => this.H.resume(), 'btn primary'),
        this.button('Restart level', () => this.H.restart()),
        this.button('Hint', () => { this.H.hint(); this.H.resume(); }),
        this.el.watch,
        this.button('Controls', () => { const c = this.el.pauseControls; c.style.display = c.style.display === 'none' ? 'block' : 'none'; }),
        this.button('Settings', () => { this.returnTo = 'pause'; this.show('settings'); }),
        this.button('Main menu', () => this.H.menu())),
      this.el.pauseControls));
  }

  showPause(level: LevelDef, hintsSeen: number, mode: Mode) {
    this.el.pauseSub.textContent = `${level.id} · ${level.name} — ${level.objective}`;
    (this.el.watch as HTMLButtonElement).disabled = hintsSeen < 3 || mode === 'timetrial';
    this.el.pauseControls.innerHTML = this.controlsHtml(level).replace(/<br>/g, '<br>');
    this.show('pause');
  }

  private buildComplete() {
    this.el.cTitle = h('h2', {});
    this.el.cStars = h('div', { class: 'bigstars' });
    this.el.cBest = h('div', { class: 'newbest' });
    this.el.cStats = h('div', { class: 'stats' });
    this.el.cNext = this.button('Next level', () => this.H.next(), 'btn primary');
    this.screen('complete', 'overlay', h('div', { class: 'panel card' },
      h('div', { class: 'kicker', style: 'color:var(--green)' }, 'Level complete'), this.el.cTitle, this.el.cStars, this.el.cBest, this.el.cStats,
      h('div', { class: 'row' }, this.el.cNext, this.button('Replay', () => this.H.restart()), this.button('Main menu', () => this.H.menu()))));
  }

  showComplete(d: { level: LevelDef; time: number; cores: number; total: number; deaths: number; shifts: number; stars: number; newBest: boolean; mode: Mode; last: boolean }) {
    this.el.cTitle.textContent = d.level.name;
    this.el.cStars.innerHTML = starStr(d.stars);
    let medal = '';
    if (d.mode === 'timetrial') medal = d.time <= d.level.par * 0.4 ? 'GOLD MEDAL' : d.time <= d.level.par * 0.7 ? 'SILVER MEDAL' : d.time <= d.level.par ? 'BRONZE MEDAL' : '';
    this.el.cBest.textContent = [d.newBest ? 'NEW BEST TIME' : '', medal].filter(Boolean).join(' · ');
    this.el.cStats.innerHTML = '';
    const stat = (k: string, v: string) => this.el.cStats.append(h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)));
    stat('Time', fmt(d.time)); stat('Cores', `${d.cores}/${d.total}`); stat('Par', `${d.level.par}s`);
    stat('Shifts', String(d.shifts)); stat('Falls', String(d.deaths)); stat('Rating', `${d.stars}/3`);
    this.el.cNext.textContent = d.last ? 'Finish' : 'Next level';
    this.show('complete');
  }

  private buildEnding() {
    this.el.endStats = h('p', {});
    this.screen('ending', '', h('div', { class: 'card' },
      h('div', { class: 'kicker' }, 'The Core is open'), h('h2', { style: 'font-size:44px' }, 'Down was never fixed.'),
      h('p', {}, 'Every wall a floor. Every ceiling a road. The structure did not trap you — it only waited for you to decide which way was down.'),
      this.el.endStats,
      h('div', { class: 'row', style: 'justify-content:center' },
        this.button('Return to menu', () => this.H.menu(), 'btn primary'),
        this.button('Level select', () => { this.lsMode = 'campaign'; this.show('levels'); }))));
  }
  showEnding() {
    const recs = LEVELS.map((l) => this.save.record(l.id));
    const stars = recs.reduce((a, r) => a + r.stars, 0);
    const cores = recs.reduce((a, r) => a + r.cores, 0);
    const total = LEVELS.reduce((a, l) => a + (l.cores?.length ?? 0), 0);
    const time = recs.reduce((a, r) => a + (r.best ?? 0), 0);
    this.el.endStats.textContent = `★ ${stars}/45 · ◆ ${cores}/${total} cores · total best time ${fmt(time)}. Time Trial and Challenge modes are now open.`;
    this.show('ending');
  }

  // ---------------------------------------------------------------- HUD
  private buildHud() {
    this.el.lvl = h('div', { class: 'lvl' }); this.el.obj = h('div', { class: 'obj' });
    this.el.cores = h('span', {}); this.el.timer = h('span', {}); this.el.shiftsChip = h('div', { class: 'chip' });
    const pauseBtn = h('button', { class: 'iconbtn', 'aria-label': 'Pause' }, 'II');
    pauseBtn.addEventListener('click', (e) => { e.stopPropagation(); this.input.touchCode('Escape'); });
    const hintBtn = h('button', { class: 'iconbtn', 'aria-label': 'Hint' }, '?');
    hintBtn.addEventListener('click', (e) => { e.stopPropagation(); this.H.hint(); });
    this.el.coreChip = h('div', { class: 'chip' }, h('span', { class: 'core' }, '◆'), this.el.cores);
    this.el.gravlabel = h('div', { id: 'gravlabel' });
    this.el.controls = h('div', { class: 'controls' });
    this.hudEl = h('div', { id: 'hud' },
      h('div', { class: 'hud-tl' }, this.el.lvl, this.el.obj),
      h('div', { class: 'hud-tr' }, this.el.shiftsChip, this.el.coreChip, h('div', { class: 'chip timer' }, this.el.timer), hintBtn, pauseBtn),
      this.el.gravlabel, this.el.controls,
      h('div', { id: 'prompt' }), h('div', { id: 'toast' }), h('div', { id: 'hint', class: 'panel' }),
      h('div', { id: 'intro' }));
    this.root.append(this.hudEl);
  }

  hud(on: boolean) { this.hudEl.classList.toggle('on', on); }

  private controlsHtml(level: LevelDef) {
    const b = this.save.settings.bindings, k = (a: Action) => `<kbd>${keyLabel(b[a])}</kbd>`;
    const dirs = level.allow.map((d) => `<kbd>${d + 1}</kbd>`).join('');
    return `${k('forward')}${k('left')}${k('back')}${k('right')} move &nbsp;${k('run')} run &nbsp;${k('jump')} jump<br>` +
      `<kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> shift toward where you look &nbsp;${k('flip')} flip<br>` +
      `${dirs} set gravity &nbsp;${k('prevGrav')}${k('nextGrav')} cycle<br>` +
      `${k('interact')} interact &nbsp;${k('recenter')} camera &nbsp;${k('hint')} hint &nbsp;<kbd>Esc</kbd> pause`;
  }

  setLevel(level: LevelDef, mode: Mode, maxShifts: number | null) {
    this.el.lvl.textContent = `${level.id} · ${WORLDS[level.world - 1].name}${mode !== 'campaign' ? ' · ' + (mode === 'timetrial' ? 'Time Trial' : 'Challenge') : ''}`;
    this.el.obj.textContent = level.objective;
    this.el.coreChip.style.display = level.cores?.length ? '' : 'none';
    this.el.shiftsChip.style.display = maxShifts !== null ? '' : 'none';
    this.el.controls.innerHTML = this.controlsHtml(level);
    this.el.controls.style.display = this.save.settings.showControls ? '' : 'none';
    this.hint(null);
    this.updateTouchAllow(level.allow);
  }

  updateHud(s: { cores: number; total: number; time: number; gravity: number; shifts: number; maxShifts: number | null; prompt: string | null; objective?: string }) {
    this.el.cores.textContent = `${s.cores}/${s.total}`;
    this.el.timer.textContent = fmt(s.time);
    if (s.maxShifts !== null) this.el.shiftsChip.textContent = `⟲ ${Math.max(0, s.maxShifts - s.shifts)} shifts left`;
    this.el.gravlabel.innerHTML = `Gravity<b>${DIR_NAMES[s.gravity]}</b>`;
    if (s.objective) this.el.obj.textContent = s.objective;
    const p = document.getElementById('prompt')!;
    if (s.prompt) p.textContent = s.prompt;
    p.classList.toggle('on', !!s.prompt);
    this.gwheel?.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === s.gravity));
  }

  toast(msg: string, good = false) {
    const t = document.getElementById('toast')!;
    t.textContent = msg; t.classList.toggle('good', good); t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), 1600);
  }

  hint(text: string | null) {
    const el = document.getElementById('hint')!;
    clearTimeout(this.hintTimer);
    if (!text) { el.classList.remove('on'); return; }
    el.innerHTML = text;
    el.classList.add('on');
    this.hintTimer = window.setTimeout(() => el.classList.remove('on'), 9000);
  }

  intro(level: LevelDef, mode: Mode) {
    const el = document.getElementById('intro')!;
    el.innerHTML = '';
    el.append(h('div', { class: 'w' }, `World ${level.world} · ${WORLDS[level.world - 1].name}`),
      h('div', { class: 't' }, level.name), h('div', { class: 'o' }, mode === 'challenge' ? 'Challenge: limited shifts, no checkpoints' : level.objective));
    if (level.intro) el.append(h('div', { class: 'q' }, level.intro));
    el.classList.add('on');
    setTimeout(() => el.classList.remove('on'), 2600);
  }

  flash(color: string) {
    const f = document.getElementById('flash')!;
    f.style.setProperty('--fc', color);
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }
  fade(on: boolean) { document.getElementById('fade')!.classList.toggle('on', on); }
  debug(text: string | null) {
    const d = document.getElementById('debug')!;
    d.style.display = text ? 'block' : 'none';
    if (text) d.textContent = text;
  }

  // ---------------------------------------------------------------- touch controls
  private gwheel: HTMLElement | null = null;
  private buildTouch() {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const knob = h('div', { class: 'knob' });
    const joy = h('div', { class: 'joy' }, knob);
    let jid: number | null = null, cx = 0, cy = 0;
    joy.addEventListener('pointerdown', (e) => { jid = e.pointerId; const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; joy.setPointerCapture(e.pointerId); });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId !== jid) return;
      let dx = (e.clientX - cx) / 60, dy = (e.clientY - cy) / 60;
      const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      knob.style.transform = `translate(${dx * 44}px,${dy * 44}px)`;
      this.input.touchMove.x = dx; this.input.touchMove.y = -dy; this.input.touchRun = l > 0.95;
    });
    const end = () => { jid = null; knob.style.transform = ''; this.input.touchMove.x = this.input.touchMove.y = 0; this.input.touchRun = false; };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
    const btn = (label: string, right: number, bottom: number, act: string) => {
      const b = h('button', { class: 'tbtn', style: `right:${right}px;bottom:${bottom}px` }, label);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.touch(act); });
      return b;
    };
    this.gwheel = h('div', { class: 'gwheel' });
    ['▼1', '▲2', '◀3', '▶4', '◆5', '◇6'].forEach((t, d) => {
      const b = h('button', {}, t);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.touchCode(`Digit${d + 1}`); });
      this.gwheel!.append(b);
    });
    // drag anywhere else on the right half to look around
    const cam = h('div', { style: 'position:absolute;right:0;top:0;width:55%;height:100%;pointer-events:auto;touch-action:none' });
    let lid: number | null = null, lx = 0, ly = 0;
    cam.addEventListener('pointerdown', (e) => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; cam.setPointerCapture(e.pointerId); });
    cam.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lid) return;
      const k = 1.6 * this.save.settings.camSens / Math.max(0.2, this.save.settings.mouseSens);
      this.input.look.x += (e.clientX - lx) * k; this.input.look.y += (e.clientY - ly) * k;
      lx = e.clientX; ly = e.clientY;
    });
    cam.addEventListener('pointerup', () => { lid = null; });
    this.hudEl.append(h('div', { id: 'touch', class: 'on' }, cam, joy, this.gwheel, btn('JUMP', 24, 24, 'jump'), btn('F', 100, 24, 'interact')));
  }
  private updateTouchAllow(allow: number[]) {
    this.gwheel?.querySelectorAll('button').forEach((b, i) => b.classList.toggle('off', !allow.includes(i)));
  }
}
