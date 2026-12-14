/** Progress + settings persistence (localStorage). Corrupt or missing data falls back to safe defaults. */
export interface LevelRecord {
  done: boolean;
  best: number | null;     // best time outside time trial (s)
  cores: number;           // most cores collected in a single completion
  stars: number;           // best rating 0..3
  ttBest: number | null;   // time-trial best
  challenge: boolean;      // challenge variant cleared
}
export type Mode = 'campaign' | 'timetrial' | 'challenge';
export interface SaveData {
  version: 1;
  unlocked: number;        // index of highest unlocked level
  levels: Record<string, LevelRecord>;
  last: number;            // last level index played
  mode: Mode;
  finished: boolean;       // campaign completed at least once
}

export type Action = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'run' | 'interact' | 'prevGrav' | 'nextGrav' | 'flip' | 'recenter' | 'hint' | 'restart';
export const DEFAULT_BINDINGS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', run: 'ShiftLeft',
  interact: 'KeyF', prevGrav: 'KeyQ', nextGrav: 'KeyE', flip: 'KeyX', recenter: 'KeyC', hint: 'KeyH', restart: 'KeyR',
};
export interface Settings {
  master: number; music: number; sfx: number;
  mouseSens: number; camSens: number; invertY: boolean;
  quality: 'low' | 'medium' | 'high';
  showControls: boolean;
  bindings: Record<Action, string>;
}

export const SAVE_KEY = 'gravity-shift/save/v1';
export const SETTINGS_KEY = 'gravity-shift/settings/v1';

export const defaultSave = (): SaveData => ({ version: 1, unlocked: 0, levels: {}, last: 0, mode: 'campaign', finished: false });
export const defaultSettings = (): Settings => ({
  master: 0.8, music: 0.55, sfx: 0.8, mouseSens: 1, camSens: 1, invertY: false,
  quality: 'high', showControls: true, bindings: { ...DEFAULT_BINDINGS },
});
const blankRecord = (): LevelRecord => ({ done: false, best: null, cores: 0, stars: 0, ttBest: null, challenge: false });

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }

const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const optTime = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);

/** 1 star for finishing, +1 for every core, +1 for beating par. */
export function rating(time: number, par: number, cores: number, totalCores: number): number {
  return 1 + (cores >= totalCores ? 1 : 0) + (time <= par ? 1 : 0);
}

export class SaveManager {
  data: SaveData;
  settings: Settings;
  constructor(private store: KV, private levelCount: number) {
    this.data = this.loadSave();
    this.settings = this.loadSettings();
  }

  private parse(key: string): unknown {
    try { const raw = this.store.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  loadSave(): SaveData {
    const raw = this.parse(SAVE_KEY) as Partial<SaveData> | null;
    const d = defaultSave();
    if (!raw || typeof raw !== 'object' || raw.version !== 1) return d;
    d.unlocked = Math.floor(num(raw.unlocked, 0, this.levelCount - 1, 0));
    d.last = Math.floor(num(raw.last, 0, this.levelCount - 1, 0));
    d.mode = raw.mode === 'timetrial' || raw.mode === 'challenge' ? raw.mode : 'campaign';
    d.finished = raw.finished === true;
    if (raw.levels && typeof raw.levels === 'object') {
      for (const [id, r] of Object.entries(raw.levels)) {
        if (!r || typeof r !== 'object') continue;
        const rr = r as Partial<LevelRecord>;
        d.levels[id] = {
          done: rr.done === true, best: optTime(rr.best), cores: Math.floor(num(rr.cores, 0, 99, 0)),
          stars: Math.floor(num(rr.stars, 0, 3, 0)), ttBest: optTime(rr.ttBest), challenge: rr.challenge === true,
        };
      }
    }
    return d;
  }

  loadSettings(): Settings {
    const raw = this.parse(SETTINGS_KEY) as Partial<Settings> | null;
    const s = defaultSettings();
    if (!raw || typeof raw !== 'object') return s;
    s.master = num(raw.master, 0, 1, s.master); s.music = num(raw.music, 0, 1, s.music); s.sfx = num(raw.sfx, 0, 1, s.sfx);
    s.mouseSens = num(raw.mouseSens, 0.2, 3, 1); s.camSens = num(raw.camSens, 0.2, 3, 1);
    s.invertY = raw.invertY === true;
    s.quality = raw.quality === 'low' || raw.quality === 'medium' ? raw.quality : 'high';
    s.showControls = raw.showControls !== false;
    if (raw.bindings && typeof raw.bindings === 'object') {
      for (const k of Object.keys(DEFAULT_BINDINGS) as Action[]) {
        const v = (raw.bindings as Record<string, unknown>)[k];
        if (typeof v === 'string' && v.length < 32) s.bindings[k] = v;
      }
    }
    return s;
  }

  record(id: string): LevelRecord { return this.data.levels[id] ?? blankRecord(); }

  save() { try { this.store.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { /* storage blocked: keep in memory */ } }
  saveSettings() { try { this.store.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ } }

  /** Merge a completion into the save. Progress never goes backwards. */
  complete(index: number, id: string, mode: Mode, time: number, cores: number, totalCores: number, par: number): { newBest: boolean; stars: number } {
    const r = { ...this.record(id) };
    const stars = rating(time, par, cores, totalCores);
    let newBest: boolean;
    if (mode === 'timetrial') {
      newBest = r.ttBest === null || time < r.ttBest;
      if (newBest) r.ttBest = time;
    } else {
      newBest = r.best === null || time < r.best;
      if (newBest) r.best = time;
      if (mode === 'challenge') r.challenge = true;
    }
    r.done = true;
    r.cores = Math.max(r.cores, cores);
    r.stars = Math.max(r.stars, stars);
    this.data.levels[id] = r;
    this.data.unlocked = Math.max(this.data.unlocked, Math.min(this.levelCount - 1, index + 1));
    if (index === this.levelCount - 1) this.data.finished = true;
    this.save();
    return { newBest, stars };
  }

  resetProgress() { this.data = defaultSave(); this.save(); }
}
