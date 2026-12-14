import type { Action } from './SaveManager';

/** Keyboard + mouse + touch input, exposed as held keys, edge presses and accumulated look delta. */
export class InputManager {
  private down = new Set<string>();
  private pressed = new Set<string>();
  look = { x: 0, y: 0 };
  bindings: Record<Action, string>;
  locked = false;
  dragging = false;
  // touch state
  touchMove = { x: 0, y: 0 };
  private touchPressed = new Set<string>();
  touchRun = false;
  enabled = true;
  onAnyKey: ((code: string) => void) | null = null;
  onPointerLockChange: ((locked: boolean) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, bindings: Record<Action, string>) {
    this.bindings = bindings;
    addEventListener('keydown', (e) => {
      if (this.onAnyKey) { e.preventDefault(); this.onAnyKey(e.code); return; }
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && this.enabled) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.dragging = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && canvas.requestPointerLock && !matchMedia('(pointer: coarse)').matches) {
        try { const r = canvas.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => { this.dragging = true; }); } catch { this.dragging = true; }
      }
      if (e.button === 0) this.dragging = true;
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) { this.look.x += e.movementX; this.look.y += e.movementY; }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.onPointerLockChange?.(this.locked);
    });
  }

  isDown(a: Action): boolean { return this.down.has(this.bindings[a]) || (a === 'run' && (this.down.has('ShiftRight') || this.touchRun)); }
  wasPressed(a: Action): boolean { return this.pressed.has(this.bindings[a]) || this.touchPressed.has(a); }
  codePressed(code: string): boolean { return this.pressed.has(code); }
  touch(a: string) { this.touchPressed.add(a); }
  touchCode(code: string) { this.pressed.add(code); }

  /** Movement intent in camera space: x = right, y = forward. */
  moveAxes(): { x: number; y: number } {
    let x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0) + this.touchMove.x;
    let y = (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0) + this.touchMove.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  takeLook(): { x: number; y: number } { const l = { ...this.look }; this.look.x = this.look.y = 0; return l; }
  endFrame() { this.pressed.clear(); this.touchPressed.clear(); }
  releasePointer() { if (document.pointerLockElement) document.exitPointerLock(); this.dragging = false; }
  clear() { this.down.clear(); this.pressed.clear(); this.touchPressed.clear(); this.look.x = this.look.y = 0; }
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', Enter: 'Enter' };
  return map[code] ?? code;
}
