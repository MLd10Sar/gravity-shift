import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels/levels';
import { SOLUTIONS } from '../src/levels/solutions';
import { Simulation } from '../src/sim/Simulation';
import { runSolution } from '../src/sim/Bot';

test('there are 15 levels across 5 worlds, 3 each', () => {
  assert.equal(LEVELS.length, 15);
  for (let w = 1; w <= 5; w++) assert.equal(LEVELS.filter((l) => l.world === w).length, 3);
});

for (const level of LEVELS) {
  test(`level ${level.id} "${level.name}" is solvable without dying and collects every core`, () => {
    const sim = new Simulation(level);
    const r = runSolution(sim, SOLUTIONS[level.id]);
    assert.equal(r.fail, null, `bot failed: ${r.fail}`);
    assert.equal(r.deaths, 0, `bot died (stuck at step ${r.step})`);
    assert.ok(r.complete, `not completed (stuck at step ${r.step}, t=${r.time.toFixed(1)})`);
    assert.equal(r.cores, level.cores?.length ?? 0, 'not all cores collected');
    assert.ok(r.time < level.par, `solution ${r.time.toFixed(1)}s slower than par ${level.par}s`);
  });

  test(`level ${level.id} spawn is clear of geometry and fully defined`, () => {
    const sim = new Simulation(level);
    assert.equal(sim.overlapsAny(sim.player), false);
    for (const c of sim.crates) assert.equal(sim.overlapsAny(c), false);
    assert.ok(level.exit && level.hints.length === 3 && level.allow.length > 0);
  });
}
