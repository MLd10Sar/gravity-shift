import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRS, axisOf, signOf, dirOf, opposite, dominantDir, planar, quatFromUnitVectors, quatRotate, quatSlerp, V3 } from '../src/sim/math';
import { Simulation, emptyInput } from '../src/sim/Simulation';
import { SaveManager, SAVE_KEY, rating, KV } from '../src/systems/SaveManager';
import type { LevelDef } from '../src/sim/types';

const near = (a: V3, b: V3, eps = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < eps);

test('gravity direction table: axis, sign and round trips', () => {
  for (let d = 0; d < 6; d++) {
    const v = DIRS[d];
    assert.equal(Math.abs(v[axisOf(d)]), 1);
    assert.equal(v[axisOf(d)], signOf(d));
    assert.equal(dirOf(axisOf(d), signOf(d)), d);
    assert.deepEqual(DIRS[opposite(d)], v.map((x) => -x || 0));
    assert.equal(dominantDir([v[0] * 3 + 0.1, v[1] * 3 + 0.1, v[2] * 3 + 0.1]), d);
  }
});

test('gravity-relative movement removes the gravity-axis component', () => {
  for (let d = 0; d < 6; d++) {
    const p = planar([1, 2, 3], d);
    assert.equal(p[axisOf(d)], 0);
    assert.equal(p.filter((x) => x !== 0).length, 2);
  }
});

test('quaternion orientation transitions map old up onto new up, incl. 180° flips', () => {
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    const up = DIRS[a].map((x) => -x) as V3, nu = DIRS[b].map((x) => -x) as V3;
    const q = quatFromUnitVectors(up, nu);
    assert.ok(near(quatRotate(q, up), nu, 1e-9), `${a}->${b}`);
    const mid = quatSlerp([0, 0, 0, 1], q, 0.5);
    assert.ok(Math.abs(Math.hypot(...mid) - 1) < 1e-9);
    assert.ok(near(quatRotate(quatSlerp([0, 0, 0, 1], q, 1), up), nu, 1e-9));
  }
  // a 180° flip rolls around the supplied hint axis, which stays fixed
  const q = quatFromUnitVectors([0, 1, 0], [0, -1, 0], [1, 0, 0]);
  assert.ok(near(quatRotate(q, [1, 0, 0]), [1, 0, 0], 1e-9));
});

/** Closed 9×9×9 box: the player can land on any of its six inner faces. */
const box: LevelDef = {
  id: 't', name: 'test box', world: 1, par: 99, objective: '', hints: ['', '', ''],
  allow: [0, 1, 2, 3, 4, 5], spawn: [4.5, 1.75, 4.5],
  boxes: [[0, 0, 0, 8, 0, 8], [0, 8, 0, 8, 8, 8], [0, 0, 0, 0, 8, 8], [8, 0, 0, 8, 8, 8], [0, 0, 0, 8, 8, 0], [0, 0, 8, 8, 8, 8]],
  exit: { p: [100, 100, 100], n: 1 },
};
const run = (s: Simulation, secs: number, inp = emptyInput()) => {
  for (let i = 0; i < secs * 120; i++) s.step(i === 0 ? inp : { ...inp, gravity: null, jump: false });
};

test('player lands on all six faces, never tunnels, never gets stuck, and can walk there', () => {
  for (let d = 0; d < 6; d++) {
    const s = new Simulation(box);
    run(s, 0.5);
    run(s, 1.5, { ...emptyInput(), gravity: d });
    assert.equal(s.player.g, d);
    assert.ok(s.player.grounded, `grounded after shifting to ${d}`);
    const a = axisOf(d), face = signOf(d) > 0 ? 8 : 1;
    assert.ok(Math.abs(s.player.p[a] - (face - signOf(d) * 0.75)) < 1e-6, `rests on face for ${d}`);
    assert.equal(s.overlapsAny(s.player), false);
    const before = [...s.player.p];
    const m: V3 = [0, 0, 0]; m[(a + 1) % 3] = 1;
    run(s, 0.5, { ...emptyInput(), move: m });
    assert.ok(Math.abs(s.player.p[(a + 1) % 3] - before[(a + 1) % 3]) > 1, `walks on face ${d}`);
    assert.equal(s.deaths, 0);
  }
});

test('shifts zero velocity, need ground contact between shifts, and respect locks', () => {
  const s = new Simulation({ ...box, allow: [0, 1, 3] });
  run(s, 0.5);
  run(s, 0.05, { ...emptyInput(), gravity: 1 });
  assert.ok(Math.hypot(...s.player.v) < 1, 'no velocity spike');
  s.events.length = 0;
  s.step({ ...emptyInput(), gravity: 3 }); // still airborne → denied
  assert.equal(s.gravity, 1);
  assert.ok(s.events.some((e) => e.t === 'deny'));
  s.events.length = 0;
  run(s, 1.5);
  s.step({ ...emptyInput(), gravity: 2 }); // locked direction
  assert.equal(s.gravity, 1);
  assert.ok(s.events.some((e) => e.t === 'deny' && e.reason.includes('locked')));
});

test('crates fall with gravity and press heavy plates; door and exit conditions follow', () => {
  const lvl: LevelDef = {
    ...box, crates: [{ p: [4.5, 4.5, 4.5] }],
    plates: [{ cell: [8, 4, 4], n: 2, heavy: true, sig: 'p' }],
    doors: [{ min: [4, 7, 4], max: [4, 7, 4], req: ['p'] }],
    exit: { p: [7.25, 4.5, 2.5], n: 2, req: ['p'] },
  };
  const s = new Simulation(lvl);
  assert.equal(s.exitActive(), false);
  assert.equal(s.doors[0].solid, true);
  run(s, 1.5, { ...emptyInput(), gravity: 3 });
  assert.ok(s.crates[0].p[0] > 7.5, 'crate fell toward +X');
  assert.ok(s.sig('p'), 'heavy plate pressed by crate');
  assert.equal(s.exitActive(), true);
  run(s, 1);
  assert.equal(s.doors[0].solid, false, 'door opened');
});

test('void falls kill and respawn at the checkpoint with its gravity', () => {
  const open: LevelDef = { ...box, boxes: [[0, 0, 0, 8, 0, 8]], checkpoints: [{ p: [2, 1.75, 2], g: 0 }] };
  const s = new Simulation(open);
  run(s, 0.6, { ...emptyInput(), move: [-0.7, 0, -0.7] });
  run(s, 0.5);
  assert.equal(s.checkpoint, 0);
  run(s, 0.05, { ...emptyInput(), gravity: 1 });
  run(s, 5);
  assert.equal(s.deaths, 1);
  assert.equal(s.gravity, 0);
  assert.ok(s.player.grounded);
});

class Mem implements KV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

test('save/load round trip, never regresses, and survives corrupt data', () => {
  const kv = new Mem();
  const a = new SaveManager(kv, 15);
  assert.equal(a.data.unlocked, 0);
  assert.equal(a.complete(0, '1-1', 'campaign', 20, 1, 1, 25).stars, 3);
  a.complete(0, '1-1', 'campaign', 40, 0, 1, 25); // a worse run changes nothing
  const b = new SaveManager(kv, 15);
  assert.equal(b.data.unlocked, 1);
  assert.equal(b.record('1-1').best, 20);
  assert.equal(b.record('1-1').stars, 3);
  assert.equal(b.record('1-1').cores, 1);
  kv.setItem(SAVE_KEY, '{not json');
  assert.equal(new SaveManager(kv, 15).data.unlocked, 0);
  kv.setItem(SAVE_KEY, JSON.stringify({ version: 1, unlocked: 999, levels: { x: { best: -5, stars: 9 } } }));
  const c = new SaveManager(kv, 15);
  assert.equal(c.data.unlocked, 14);
  assert.equal(c.record('x').best, null);
  assert.equal(c.record('x').stars, 3);
  assert.equal(rating(30, 25, 0, 2), 1);
});
