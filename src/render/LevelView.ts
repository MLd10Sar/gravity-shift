import * as THREE from 'three';
import { DIRS, axisOf, V3 } from '../sim/math';
import type { Simulation } from '../sim/Simulation';
import { FN, WorldPalette } from './palette';

export interface Assets {
  panel: THREE.Texture; crateMap: THREE.Texture; crateEmissive: THREE.Texture;
  glow: THREE.Texture; grid: THREE.Texture; arrow: THREE.Texture;
}

const Y = new THREE.Vector3(0, 1, 0);
const dirVec = (d: number) => new THREE.Vector3(...DIRS[d]);
const qUp = (d: number) => new THREE.Quaternion().setFromUnitVectors(Y, dirVec(d));

/** Builds a face-culled, ambient-occluded mesh of the static voxel grid. */
function buildVoxelGeometry(sim: Simulation, pal: WorldPalette, kinds: number[]): THREE.BufferGeometry {
  const g = sim.grid;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const cPanel = new THREE.Color(pal.panel), cDark = new THREE.Color(pal.dark), cTrim = new THREE.Color(pal.trim);
  const solid = (x: number, y: number, z: number) => g.get(x, y, z) !== 0;
  const tmp = new THREE.Color();
  for (let z = g.min[2]; z < g.min[2] + g.size[2]; z++)
    for (let y = g.min[1]; y < g.min[1] + g.size[1]; y++)
      for (let x = g.min[0]; x < g.min[0] + g.size[0]; x++) {
        const k = g.get(x, y, z);
        if (!k || !kinds.includes(k)) continue;
        const base = k === 2 ? cDark : k === 3 ? cTrim : cPanel;
        for (let d = 0; d < 6; d++) {
          const n = DIRS[d], a = axisOf(d), s = n[a];
          if (solid(x + n[0], y + n[1], z + n[2])) continue;
          const u = (a + 1) % 3, v = (a + 2) % 3;
          const corners = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
          const start = pos.length / 3;
          const aos: number[] = [];
          for (const [cu, cv] of corners) {
            const p = [x, y, z];
            p[a] += s > 0 ? 1 : 0; p[u] += cu; p[v] += cv;
            pos.push(p[0], p[1], p[2]);
            nor.push(n[0], n[1], n[2]);
            uv.push(cu, cv);
            // voxel AO from the three cells touching this vertex on the open side
            const o = [x + n[0], y + n[1], z + n[2]];
            const du = cu ? 1 : -1, dv = cv ? 1 : -1;
            const s1 = [...o]; s1[u] += du;
            const s2 = [...o]; s2[v] += dv;
            const cr = [...o]; cr[u] += du; cr[v] += dv;
            const a1 = solid(s1[0], s1[1], s1[2]) ? 1 : 0, a2 = solid(s2[0], s2[1], s2[2]) ? 1 : 0, a3 = solid(cr[0], cr[1], cr[2]) ? 1 : 0;
            const ao = a1 && a2 ? 0 : 3 - (a1 + a2 + a3);
            aos.push(ao);
            tmp.copy(base).multiplyScalar(k === 3 ? 1 : 0.5 + 0.1667 * ao);
            col.push(tmp.r, tmp.g, tmp.b);
          }
          // flip the quad diagonal to avoid AO artefacts
          if (aos[0] + aos[2] > aos[1] + aos[3]) idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
          else idx.push(start + 1, start + 2, start + 3, start + 1, start + 3, start);
        }
      }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

interface FieldFx { pts: THREE.Points; dir: number; min: V3; max: V3; speed: Float32Array }

export class LevelView {
  group = new THREE.Group();
  crates: THREE.Mesh[] = [];
  private plates: THREE.Mesh[] = [];
  private doors: { mesh: THREE.Mesh; frame: THREE.LineSegments }[] = [];
  private platforms: THREE.Group[] = [];
  private beams: { core: THREE.Mesh; glow: THREE.Mesh; emitter: THREE.Mesh }[] = [];
  private cores: { mesh: THREE.Mesh; halo: THREE.Sprite; base: V3 }[] = [];
  private fields: FieldFx[] = [];
  private switches: THREE.Group[] = [];
  private checkpoints: THREE.Mesh[] = [];
  private exit!: { group: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; beam: THREE.Mesh; light: THREE.PointLight };
  private owned: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor(private sim: Simulation, pal: WorldPalette, private A: Assets) {
    const L = sim.level;
    const own = <T extends THREE.BufferGeometry | THREE.Material>(x: T) => { this.owned.push(x); return x; };

    // static architecture
    const struct = new THREE.Mesh(own(buildVoxelGeometry(sim, pal, [1, 2])),
      own(new THREE.MeshStandardMaterial({ map: A.panel, vertexColors: true, roughness: 0.72, metalness: 0.08 })));
    struct.castShadow = struct.receiveShadow = true;
    this.group.add(struct);
    const trimGeo = buildVoxelGeometry(sim, pal, [3]);
    if (trimGeo.getAttribute('position').count) {
      this.group.add(new THREE.Mesh(own(trimGeo), own(new THREE.MeshStandardMaterial({ color: 0x111111, emissive: pal.trim, emissiveIntensity: 1.6, roughness: 0.4 }))));
    } else trimGeo.dispose();

    // crates
    const crateGeo = own(new THREE.BoxGeometry(0.8, 0.8, 0.8));
    for (let i = 0; i < sim.crates.length; i++) {
      const m = new THREE.Mesh(crateGeo, own(new THREE.MeshStandardMaterial({ map: A.crateMap, emissiveMap: A.crateEmissive, emissive: FN.interact, emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.3 })));
      m.castShadow = m.receiveShadow = true;
      this.crates.push(m); this.group.add(m);
    }

    // plates
    (L.plates ?? []).forEach((pd, i) => {
      const box = sim.plateBox(i);
      const a = axisOf(pd.n);
      const size = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
      size[a] = 0.07;
      const center = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
      center[a] = pd.n % 2 === 0 ? box.max[a] - 0.035 : box.min[a] + 0.035;
      const frame = new THREE.Mesh(own(new THREE.BoxGeometry(size[0], size[1], size[2])), own(new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.6 })));
      frame.position.set(center[0], center[1], center[2]);
      frame.receiveShadow = true;
      const inner = size.map((v, k) => (k === a ? v + 0.02 : v - 0.22)) as [number, number, number];
      const pad = new THREE.Mesh(own(new THREE.BoxGeometry(...inner)), own(new THREE.MeshStandardMaterial({ color: 0x0a0a0a, emissive: pd.heavy ? FN.interact : 0xbff4ff, emissiveIntensity: 1 })));
      pad.position.copy(frame.position);
      this.group.add(frame, pad);
      this.plates.push(pad);
    });

    // energy doors
    for (const d of sim.doors) {
      const size = new THREE.Vector3(d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]);
      const mesh = new THREE.Mesh(own(new THREE.BoxGeometry(size.x * 0.98, size.y * 0.98, size.z * 0.98)),
        own(new THREE.MeshBasicMaterial({ color: FN.interact, map: A.grid, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      mesh.position.set(d.min[0] + size.x / 2, d.min[1] + size.y / 2, d.min[2] + size.z / 2);
      const frame = new THREE.LineSegments(own(new THREE.EdgesGeometry(own(new THREE.BoxGeometry(size.x, size.y, size.z)))), own(new THREE.LineBasicMaterial({ color: FN.interact })));
      frame.position.copy(mesh.position);
      this.group.add(mesh, frame);
      this.doors.push({ mesh, frame });
    }

    // moving platforms
    for (const pd of L.platforms ?? []) {
      const grp = new THREE.Group();
      const [sx, sy, sz] = pd.size;
      const body = new THREE.Mesh(own(new THREE.BoxGeometry(sx, sy, sz)), own(new THREE.MeshStandardMaterial({ map: A.panel, color: pd.crusher ? 0x6d5a48 : 0x8fa3bd, roughness: 0.6, metalness: 0.25 })));
      body.castShadow = body.receiveShadow = true;
      const edges = new THREE.LineSegments(own(new THREE.EdgesGeometry(own(new THREE.BoxGeometry(sx + 0.02, sy + 0.02, sz + 0.02)))), own(new THREE.LineBasicMaterial({ color: pd.crusher ? FN.hazard : FN.interact })));
      grp.add(body, edges);
      if (pd.crusher) {
        const stripe = new THREE.Mesh(own(new THREE.BoxGeometry(sx + 0.04, 0.12, sz + 0.04)), own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.hazard, emissiveIntensity: 2 })));
        stripe.position.y = -sy / 2 + 0.1;
        grp.add(stripe);
      }
      this.group.add(grp);
      this.platforms.push(grp);
    }

    // lasers
    const beamGeo = own(new THREE.CylinderGeometry(0.035, 0.035, 1, 8, 1, true));
    const glowGeo = own(new THREE.CylinderGeometry(0.13, 0.13, 1, 12, 1, true));
    const emitGeo = own(new THREE.CylinderGeometry(0.12, 0.16, 0.18, 12));
    for (const ld of L.lasers ?? []) {
      const q = qUp(ld.dir);
      const core = new THREE.Mesh(beamGeo, own(new THREE.MeshBasicMaterial({ color: 0xfff1d6 })));
      const glow = new THREE.Mesh(glowGeo, own(new THREE.MeshBasicMaterial({ color: FN.hazard, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
      const emitter = new THREE.Mesh(emitGeo, own(new THREE.MeshStandardMaterial({ color: 0x222222, emissive: FN.hazard, emissiveIntensity: 1.5 })));
      emitter.quaternion.copy(q); emitter.position.set(...ld.p);
      core.quaternion.copy(q); glow.quaternion.copy(q);
      this.group.add(core, glow, emitter);
      this.beams.push({ core, glow, emitter });
    }

    // gravity fields: translucent volume + particles streaming in the field's direction
    for (const f of L.fields ?? []) {
      const min: V3 = [f.min[0], f.min[1], f.min[2]];
      const max: V3 = [f.max[0] + 1, f.max[1] + 1, f.max[2] + 1];
      const size = new THREE.Vector3(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
      const center = new THREE.Vector3(min[0] + size.x / 2, min[1] + size.y / 2, min[2] + size.z / 2);
      const vol = new THREE.Mesh(own(new THREE.BoxGeometry(size.x, size.y, size.z)), own(new THREE.MeshBasicMaterial({ color: FN.mystery, map: A.grid, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      vol.position.copy(center);
      const edges = new THREE.LineSegments(own(new THREE.EdgesGeometry(own(new THREE.BoxGeometry(size.x, size.y, size.z)))), own(new THREE.LineBasicMaterial({ color: FN.mystery, transparent: true, opacity: 0.6 })));
      edges.position.copy(center);
      const n = Math.min(500, Math.ceil(size.x * size.y * size.z * 2.5));
      const arr = new Float32Array(n * 3), speed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) arr[i * 3 + k] = min[k] + Math.random() * (max[k] - min[k]);
        speed[i] = 1.5 + Math.random() * 2.5;
      }
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pts = new THREE.Points(geo, own(new THREE.PointsMaterial({ color: 0xc9a8ff, size: 0.09, map: A.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      this.group.add(vol, edges, pts);
      this.fields.push({ pts, dir: f.dir, min, max, speed });
    }

    // energy cores
    const coreGeo = own(new THREE.IcosahedronGeometry(0.22, 0));
    for (const c of L.cores ?? []) {
      const mesh = new THREE.Mesh(coreGeo, own(new THREE.MeshStandardMaterial({ color: 0x1a0b33, emissive: FN.mystery, emissiveIntensity: 2.2, flatShading: true, roughness: 0.2, metalness: 0.5 })));
      mesh.position.set(...c.p);
      const halo = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: A.glow, color: FN.mystery, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
      halo.scale.setScalar(1.2);
      halo.position.copy(mesh.position);
      this.group.add(mesh, halo);
      this.cores.push({ mesh, halo, base: c.p });
    }

    // levers and gravity devices
    for (const s of L.switches ?? []) {
      const grp = new THREE.Group();
      grp.position.set(...s.p);
      grp.quaternion.copy(qUp(s.n));
      const base = new THREE.Mesh(own(new THREE.CylinderGeometry(0.28, 0.36, 0.25, 16)), own(new THREE.MeshStandardMaterial({ color: 0x232b3a, roughness: 0.5, metalness: 0.4 })));
      base.position.y = -0.18;
      grp.add(base);
      if (s.grav !== undefined) {
        const ring = new THREE.Mesh(own(new THREE.TorusGeometry(0.32, 0.04, 8, 32)), own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.mystery, emissiveIntensity: 2 })));
        ring.position.y = 0.35; ring.name = 'ring';
        const inner = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.14)), own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.mystery, emissiveIntensity: 2.5 })));
        inner.position.y = 0.35; inner.name = 'gem';
        grp.add(ring, inner);
      } else {
        const handle = new THREE.Mesh(own(new THREE.BoxGeometry(0.08, 0.55, 0.08)), own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.interact, emissiveIntensity: 1.6 })));
        handle.geometry.translate(0, 0.27, 0);
        handle.name = 'handle';
        handle.rotation.z = 0.6;
        grp.add(handle);
      }
      this.group.add(grp);
      this.switches.push(grp);
    }

    // checkpoints
    const cpGeo = own(new THREE.CylinderGeometry(0.55, 0.6, 0.06, 6));
    for (const c of L.checkpoints ?? []) {
      const m = new THREE.Mesh(cpGeo, own(new THREE.MeshStandardMaterial({ color: 0x0b0f16, emissive: FN.interact, emissiveIntensity: 0.5 })));
      const up = dirVec(c.g).negate();
      m.quaternion.setFromUnitVectors(Y, up);
      m.position.set(...c.p).addScaledVector(up, -0.72);
      this.group.add(m);
      this.checkpoints.push(m);
    }

    // exit portal
    const ex = L.exit;
    const group = new THREE.Group();
    group.position.set(...ex.p);
    group.quaternion.setFromUnitVectors(Y, dirVec(ex.n));
    const ring = new THREE.Mesh(own(new THREE.TorusGeometry(0.75, 0.07, 12, 48)), own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.success, emissiveIntensity: 2.4 })));
    const disc = new THREE.Mesh(own(new THREE.CircleGeometry(0.7, 40)), own(new THREE.MeshBasicMaterial({ color: FN.success, map: A.glow, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    const beam = new THREE.Mesh(own(new THREE.CylinderGeometry(0.55, 0.75, 6, 24, 1, true)), own(new THREE.MeshBasicMaterial({ color: FN.success, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    beam.position.y = 2.2;
    const light = new THREE.PointLight(FN.success, 3, 9, 1.6);
    light.position.y = 0.2;
    group.add(ring, disc, beam, light);
    this.group.add(group);
    this.exit = { group, ring, disc, beam, light };
  }

  /** Animate everything. Crate/platform positions arrive already interpolated by the caller. */
  update(t: number, dt: number, crates: V3[], platforms: V3[]) {
    const sim = this.sim;
    this.A.grid.offset.y = t * 0.15;
    const anyHeavyOn = (sim.level.plates ?? []).some((pd, k) => pd.heavy && sim.plateOn[k]);
    crates.forEach((p, i) => {
      const m = this.crates[i];
      m.position.set(...p);
      (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.0 + (anyHeavyOn ? 0.4 + 0.3 * Math.sin(t * 6) : 0);
    });
    this.plates.forEach((pad, i) => {
      const mat = pad.material as THREE.MeshStandardMaterial;
      const on = sim.plateOn[i];
      mat.emissive.setHex(on ? FN.success : (sim.level.plates![i].heavy ? FN.interact : 0xbff4ff));
      mat.emissiveIntensity = on ? 2 : 0.7 + 0.25 * Math.sin(t * 2 + i);
    });
    sim.doors.forEach((d, i) => {
      const { mesh, frame } = this.doors[i];
      const m = mesh.material as THREE.MeshBasicMaterial;
      m.opacity = 0.55 * (1 - d.open);
      m.color.setHex(d.target ? FN.success : FN.interact);
      mesh.visible = d.open < 0.99;
      mesh.scale.setScalar(1 - d.open * 0.15);
      (frame.material as THREE.LineBasicMaterial).color.setHex(d.target ? FN.success : FN.interact);
    });
    platforms.forEach((p, i) => {
      const s = sim.level.platforms![i].size;
      this.platforms[i].position.set(p[0] + s[0] / 2, p[1] + s[1] / 2, p[2] + s[2] / 2);
    });
    sim.beams.forEach((b, i) => {
      const fx = this.beams[i];
      const L = Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1], b.to[2] - b.from[2]);
      const on = b.on && L > 0.02;
      fx.core.visible = fx.glow.visible = on;
      (fx.emitter.material as THREE.MeshStandardMaterial).emissiveIntensity = b.on ? 1.8 : 0.25;
      if (on) {
        fx.core.position.set((b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2, (b.from[2] + b.to[2]) / 2);
        fx.glow.position.copy(fx.core.position);
        fx.core.scale.set(1, L, 1);
        const w = 1 + 0.15 * Math.sin(t * 30 + i);
        fx.glow.scale.set(w, L, w);
      }
    });
    for (const f of this.fields) {
      const attr = f.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const a = axisOf(f.dir), s = DIRS[f.dir][a];
      const span = f.max[a] - f.min[a];
      for (let i = 0; i < attr.count; i++) {
        let v = arr[i * 3 + a] + s * f.speed[i] * dt;
        if (v > f.max[a]) v -= span; else if (v < f.min[a]) v += span;
        arr[i * 3 + a] = v;
      }
      attr.needsUpdate = true;
    }
    this.cores.forEach((c, i) => {
      const taken = sim.coresTaken[i];
      c.mesh.visible = c.halo.visible = !taken;
      if (taken) return;
      c.mesh.position.set(c.base[0], c.base[1] + Math.sin(t * 2 + i) * 0.08, c.base[2]);
      c.mesh.rotation.set(t * 0.9, t * 1.3, 0);
      c.halo.position.copy(c.mesh.position);
      c.halo.scale.setScalar(1.1 + 0.15 * Math.sin(t * 3 + i));
    });
    this.switches.forEach((g, i) => {
      const ring = g.getObjectByName('ring');
      if (ring) { ring.rotation.x = t * 1.5; ring.rotation.y = t; }
      const gem = g.getObjectByName('gem');
      if (gem) gem.rotation.y = t * 2;
      const handle = g.getObjectByName('handle') as THREE.Mesh | undefined;
      if (handle) {
        handle.rotation.z += ((sim.levers[i] ? -0.6 : 0.6) - handle.rotation.z) * Math.min(1, dt * 10);
        (handle.material as THREE.MeshStandardMaterial).emissive.setHex(sim.levers[i] ? FN.success : FN.interact);
      }
    });
    this.checkpoints.forEach((m, i) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      const active = sim.checkpoint === i;
      mat.emissive.setHex(active ? FN.success : FN.interact);
      mat.emissiveIntensity = active ? 1.4 : 0.45 + 0.15 * Math.sin(t * 2 + i);
    });
    const open = sim.exitActive();
    const col = open ? FN.success : FN.mystery;
    const rm = this.exit.ring.material as THREE.MeshStandardMaterial;
    rm.emissive.setHex(col);
    rm.emissiveIntensity = open ? 2.4 + 0.6 * Math.sin(t * 4) : 0.7;
    (this.exit.disc.material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.exit.disc.material as THREE.MeshBasicMaterial).opacity = open ? 0.55 : 0.12;
    (this.exit.beam.material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.exit.beam.material as THREE.MeshBasicMaterial).opacity = open ? 0.1 : 0.03;
    this.exit.light.color.setHex(col);
    this.exit.light.intensity = open ? 3 : 0.8;
    this.exit.ring.rotation.z = t * 0.6;
    this.exit.disc.rotation.z = -t * 1.2;
  }

  dispose() {
    for (const o of this.owned) o.dispose();
    this.group.removeFromParent();
  }
}
