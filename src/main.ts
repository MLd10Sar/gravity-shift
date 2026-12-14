import { Game } from './game/Game';

function fail(msg: string) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#e9eef6;font:16px system-ui;background:#05070d;padding:30px;text-align:center';
  el.textContent = msg;
  document.body.append(el);
}

try {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2') && !probe.getContext('webgl')) fail('Gravity Shift needs WebGL. Please use a recent desktop browser.');
  else (window as unknown as { game: Game }).game = new Game(canvas);
} catch (e) {
  console.error(e);
  fail('Gravity Shift could not start: ' + (e instanceof Error ? e.message : String(e)));
}
