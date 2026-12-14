import type { Act } from '../sim/Bot';
import type { Simulation } from '../sim/Simulation';

// Reference solutions. The test suite replays every one in the real simulation (no deaths allowed),
// and players can watch one from the pause menu after reading all three hints.
// `_` marks an axis the bot should not steer on (it is the gravity axis at that moment).
const _ = NaN;
const plat = (i: number) => (s: Simulation) => s.platforms[i];
const atStart = (i: number, minWait: number) => (s: Simulation) => plat(i)(s).s < 0.01 && plat(i)(s).wait > minWait;
const atEnd = (i: number) => (s: Simulation) => plat(i)(s).s > 0.99;

export const SOLUTIONS: Record<string, Act[]> = {
  '1-1': [['go', 3.2, _, 3.5], ['jump', 4.5, _, 3.5], ['go', 8.8, _, 3.5], ['grav', 3],
    ['go', _, 4.5, 2], ['go', _, 7.5, 3.5]],
  '1-2': [['go', 5.5, _, 3.5], ['grav', 1], ['go', 10.5, _, 3.5], ['go', 12, _, 4.5], ['go', 15.5, _, 3.5],
    ['grav', 0], ['go', 20, _, 3.5]],
  '1-3': [['grav', 2], ['go', _, 6.5, 5.5], ['grav', 3], ['go', _, 6.5, 5.5], ['grav', 5],
    ['go', 5.5, 6.5, _], ['grav', 0], ['go', 5.5, _, 5.5]],
  '2-1': [['go', 4.6, _, 2.5], ['until', atStart(0, 0.9), 'platform home'], ['go', 7.5, _, 2.5],
    ['until', atEnd(0), 'platform far'], ['go', 19, _, 2.5], ['grav', 1], ['go', 18, _, 1], ['go', 20.5, _, 2.5]],
  '2-2': [['grav', 2], ['go', _, 7, 1.5], ['go', _, 9.5, 3.5], ['grav', 5], ['go', 5.5, 14, _],
    ['go', 3.5, 17.5, _], ['grav', 3], ['go', _, 25, 3.5]],
  '2-3': [['go', 3.4, _, 2], ['grav', 3], ['go', _, 7, 1], ['go', _, 6.5, 2], ['grav', 4],
    ['go', 6.5, 8, _], ['go', 8, 7, _], ['grav', 1], ['go', 9, _, -4.5]],
  '3-1': [['grav', 3], ['go', _, 4, 5], ['go', _, 1.75, 1.6], ['grav', 0], ['settle'],
    ['go', 6, _, 5], ['go', 6, _, 9]],
  '3-2': [['push', 0, 0, 8.5], ['grav', 1], ['go', 2, _, 7], ['go', 10, _, 7], ['go', 11, _, 4], ['go', 16.5, _, 4]],
  '3-3': [['push', 0, 0, 7.0], ['settle'], ['grav', 3], ['go', _, 6, 1.5], ['go', _, 3.5, 5], ['go', _, 3.5, 11]],
  '4-1': [['go', 7.5, _, 3.5], ['settle'], ['go', 8.3, _, 1.8], ['go', 11.5, _, 3.5], ['settle'],
    ['go', 13.5, _, 8], ['settle'], ['go', 14.5, 13, _], ['go', 13.5, 9.5, _], ['settle'], ['go', 13, _, 11]],
  '4-2': [['go', 4.5, _, 1.4], ['go', 8.5, _, 1.4], ['grav', 5], ['go', 12, 2.5, _], ['go', 13.5, 2, _], ['grav', 0], ['settle'],
    ['until', (s) => { const ph = s.time % 2.8; return ph > 1.4 && ph < 1.55; }, 'gate off'],
    ['go', 19, _, 2.5], ['go', 21.3, _, 2.2], ['use'], ['go', 22, _, 2.5], ['go', 26, _, 2.5]],
  '4-3': [['go', 8.5, _, 2.5], ['until', atStart(0, 0.95), 'piston up'], ['go', 13.5, _, 2.5],
    ['go', 18, _, 2.5], ['until', atStart(1, 1.0), 'lift down'], ['go', 20.5, _, 2.5],
    ['until', (s) => plat(1)(s).min[1] >= 6.5, 'lift high'], ['grav', 3], ['go', _, 9, 0], ['go', _, 13, 2.5]],
  '5-1': [['push', 0, 2, 9.0], ['go', 9.5, _, 2], ['use'], ['settle'], ['go', 2, _, 2], ['go', 5, _, 3],
    ['grav', 4], ['go', 10, 8, _], ['go', 5, 5, _], ['settle'], ['go', 8, 8, _]],
  '5-2': [['go', 6, _, 6], ['go', 8.9, _, 4, 0.4], ['until', (s) => s.player.p[1] < 7.3, 'beside +X'], ['grav', 2],
    ['go', _, 3, 4], ['go', _, -0.95, 4, 0.12], ['until', (s) => s.player.p[0] < 6.5, 'under cube'], ['grav', 1],
    ['go', 5, _, 2], ['go', 2, _, -0.95, 0.12], ['until', (s) => s.player.p[1] > 1.5, 'beside -Z'], ['grav', 5],
    ['go', 2, 4, _], ['go', -0.95, 4, _, 0.12], ['until', (s) => s.player.p[2] > 1.5, 'beside -X'], ['grav', 3],
    ['go', _, 4, 4]],
  '5-3': [['go', 4.4, _, -0.25], ['push', 0, 2, -5.5], ['go', 6.5, _, -4.8], ['go', 6.5, _, -9],
    ['go', 6.5, _, -2], ['go', 13, _, 2], ['settle'], ['use'], ['settle'], ['go', 15.4, _, 2],
    ['until', atStart(0, 0.9), 'bridge home'], ['go', 17.5, _, 2], ['until', atEnd(0), 'bridge far'],
    ['go', 25, _, 2], ['go', 26, _, 2.5], ['go', 26, _, 4.3], ['grav', 5], ['go', 29, 10, _],
    ['go', 26, 7, _], ['settle'], ['go', 26, 7, _]],
};
