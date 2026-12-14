/** Tunable gameplay constants. 1 unit = 1 metre; cells are 1×1×1. */
export const CONFIG = {
  dt: 1 / 120,            // fixed physics step (render-rate independent)
  gravity: 19.6,          // 2× Earth for platformer feel. Set 9.81 for "realistic".
  maxFall: 24,
  walk: 4.2,
  run: 6.8,
  jump: 7.2,              // ≈1.3 m jump at gravity 19.6
  groundAccel: 55,
  airAccel: 16,
  crateFriction: 10,
  pushSpeed: 2.6,
  playerHalf: 0.35,       // collider half-width
  playerTall: 0.75,       // collider half-height along gravity axis
  crateHalf: 0.4,
  switchCooldown: 0.25,
  deathDelay: 0.9,
  voidMargin: 14,
};
