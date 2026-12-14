import type { V3 } from './math';
import type { Box } from './types';

/** Static voxel world built from inclusive cell boxes. Out-of-bounds is empty void. */
export class Grid {
  min: V3;
  size: V3;
  data: Uint8Array;

  constructor(boxes: Box[], carve: Box[] = []) {
    const mn: V3 = [Infinity, Infinity, Infinity], mx: V3 = [-Infinity, -Infinity, -Infinity];
    for (const b of boxes) for (let i = 0; i < 3; i++) {
      mn[i] = Math.min(mn[i], b[i]!, b[i + 3]!);
      mx[i] = Math.max(mx[i], b[i]!, b[i + 3]!);
    }
    this.min = mn;
    this.size = [mx[0] - mn[0] + 1, mx[1] - mn[1] + 1, mx[2] - mn[2] + 1];
    this.data = new Uint8Array(this.size[0] * this.size[1] * this.size[2]);
    for (const b of boxes) this.fill(b, b[6] ?? 1);
    for (const b of carve) this.fill(b, 0);
  }

  private fill(b: Box, v: number) {
    for (let x = Math.min(b[0], b[3]); x <= Math.max(b[0], b[3]); x++)
      for (let y = Math.min(b[1], b[4]); y <= Math.max(b[1], b[4]); y++)
        for (let z = Math.min(b[2], b[5]); z <= Math.max(b[2], b[5]); z++) {
          const i = this.idx(x, y, z);
          if (i >= 0) this.data[i] = v;
        }
  }

  idx(x: number, y: number, z: number): number {
    x -= this.min[0]; y -= this.min[1]; z -= this.min[2];
    if (x < 0 || y < 0 || z < 0 || x >= this.size[0] || y >= this.size[1] || z >= this.size[2]) return -1;
    return x + this.size[0] * (y + this.size[1] * z);
  }

  get(x: number, y: number, z: number): number {
    const i = this.idx(x, y, z);
    return i < 0 ? 0 : this.data[i];
  }

  /** Distance along unit axis-or-arbitrary ray d to the first solid cell (DDA), capped at maxT. */
  raycast(o: V3, d: V3, maxT: number): number {
    const c = [Math.floor(o[0]), Math.floor(o[1]), Math.floor(o[2])];
    if (this.get(c[0], c[1], c[2])) return 0;
    const step = [0, 0, 0], tMax = [0, 0, 0], tDelta = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (d[i] === 0) { tMax[i] = Infinity; tDelta[i] = Infinity; continue; }
      step[i] = d[i] > 0 ? 1 : -1;
      const next = d[i] > 0 ? c[i] + 1 : c[i];
      tMax[i] = (next - o[i]) / d[i];
      tDelta[i] = Math.abs(1 / d[i]);
    }
    for (let guard = 0; guard < 512; guard++) {
      const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
      const t = tMax[a];
      if (t > maxT) break;
      c[a] += step[a];
      tMax[a] += tDelta[a];
      if (this.get(c[0], c[1], c[2])) return Math.max(0, t);
    }
    return maxT;
  }
}
