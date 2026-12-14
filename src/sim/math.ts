// Pure math helpers shared by simulation, renderer and tests. No Three.js here.
export type V3 = [number, number, number];

/** Six cardinal gravity directions. Index order matches number keys 1–6. */
export const DIRS: readonly V3[] = [
  [0, -1, 0], // 0 Down
  [0, 1, 0],  // 1 Up
  [-1, 0, 0], // 2 Left  (-X)
  [1, 0, 0],  // 3 Right (+X)
  [0, 0, -1], // 4 Forward (-Z)
  [0, 0, 1],  // 5 Back (+Z)
];
export const DIR_NAMES = ['Down', 'Up', 'Left', 'Right', 'Forward', 'Back'] as const;

export const axisOf = (d: number): number => (d < 2 ? 1 : d < 4 ? 0 : 2);
export const signOf = (d: number): number => (d % 2 === 0 ? -1 : 1);
export const dirOf = (axis: number, sign: number): number =>
  (axis === 1 ? 0 : axis === 0 ? 2 : 4) + (sign > 0 ? 1 : 0);
export const opposite = (d: number): number => d ^ 1;

export function dominantDir(v: V3): number {
  let a = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(v[i]) > Math.abs(v[a])) a = i;
  return dirOf(a, v[a] >= 0 ? 1 : -1);
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const copy = (a: V3): V3 => [a[0], a[1], a[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: V3, b: V3) => len(sub(a, b));
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export const normalize = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Remove the component of v along the gravity axis (gravity-relative planar projection). */
export function planar(v: V3, gravDir: number): V3 {
  const r = copy(v);
  r[axisOf(gravDir)] = 0;
  return r;
}

/**
 * Pure quaternion helpers [x,y,z,w], used by orientation logic and unit tests.
 * The renderer uses the same algorithm through THREE.Quaternion.
 */
export type Q = [number, number, number, number];

/** Shortest-arc rotation a→b. For a 180° flip it rotates about `hint` (made perpendicular to a),
 *  so flips roll around the camera's right axis instead of an arbitrary one. */
export function quatFromUnitVectors(a: V3, b: V3, hint: V3 = [1, 0, 0]): Q {
  const d = dot(a, b);
  if (d < -0.999999) {
    let ax = sub(hint, scale(a, dot(hint, a)));
    if (len(ax) < 1e-3) ax = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    ax = normalize(sub(ax, scale(a, dot(ax, a))));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  const q: Q = [c[0], c[1], c[2], 1 + d];
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function quatMul(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function quatRotate(q: Q, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}
export function quatSlerp(a: Q, b: Q, t: number): Q {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) {
    const r = a.map((x, i) => x + (bb[i] - x) * t) as Q;
    const n = Math.hypot(...r);
    return r.map((x) => x / n) as Q;
  }
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((x, i) => x * wa + bb[i] * wb) as Q;
}
