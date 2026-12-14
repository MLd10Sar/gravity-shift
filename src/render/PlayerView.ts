import * as THREE from 'three';
import { DIRS, axisOf } from '../sim/math';
import { FN } from './palette';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();

/** Procedural astronaut explorer. Feet at local y = -0.75 (collider centre at origin). */
export class PlayerView {
  root = new THREE.Group();      // world position + orientation
  private body = new THREE.Group(); // squash/bob
  private armL: THREE.Group; private armR: THREE.Group;
  private legL: THREE.Group; private legR: THREE.Group;
  private pack: THREE.Mesh; private visor: THREE.Mesh;
  private owned: (THREE.BufferGeometry | THREE.Material)[] = [];
  facing = new THREE.Vector3(1, 0, 0);
  private phase = 0;
  private squash = 0;
  private glow = 0;
  private stepAcc = 0;
  onStep: (() => void) | null = null;

  constructor() {
    const own = <T extends THREE.BufferGeometry | THREE.Material>(x: T) => { this.owned.push(x); return x; };
    const suit = own(new THREE.MeshStandardMaterial({ color: 0xe9edf3, roughness: 0.55, metalness: 0.05 }));
    const dark = own(new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.4, metalness: 0.4 }));
    const glowMat = own(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: FN.interact, emissiveIntensity: 2 }));

    const torso = new THREE.Mesh(own(new THREE.CapsuleGeometry(0.2, 0.28, 6, 14)), suit);
    torso.position.y = 0.12;
    const belt = new THREE.Mesh(own(new THREE.TorusGeometry(0.2, 0.03, 6, 20)), dark);
    belt.rotation.x = Math.PI / 2; belt.position.y = -0.04;
    const chest = new THREE.Mesh(own(new THREE.BoxGeometry(0.16, 0.05, 0.02)), glowMat);
    chest.position.set(0, 0.22, 0.2);
    const helmet = new THREE.Mesh(own(new THREE.SphereGeometry(0.19, 20, 16)), suit);
    helmet.position.y = 0.52;
    this.visor = new THREE.Mesh(own(new THREE.SphereGeometry(0.15, 20, 12, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.28, Math.PI * 0.38)),
      own(new THREE.MeshStandardMaterial({ color: 0x0a1220, roughness: 0.08, metalness: 0.9, emissive: FN.interact, emissiveIntensity: 0.35 })));
    this.visor.position.set(0, 0.52, 0.05);
    this.visor.scale.set(1.08, 1, 1.08);
    this.pack = new THREE.Mesh(own(new THREE.BoxGeometry(0.28, 0.32, 0.14)), dark);
    this.pack.position.set(0, 0.18, -0.2);
    const core = new THREE.Mesh(own(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10)), glowMat);
    core.position.set(0, 0.18, -0.28);
    this.body.add(torso, belt, chest, helmet, this.visor, this.pack, core);

    const limb = (len: number, r: number) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(own(new THREE.CapsuleGeometry(r, len, 4, 10)), suit);
      m.position.y = -len / 2 - r * 0.5;
      const cuff = new THREE.Mesh(own(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.05, 10)), dark);
      cuff.position.y = -len - r * 0.4;
      g.add(m, cuff);
      return g;
    };
    this.armL = limb(0.26, 0.065); this.armL.position.set(0.27, 0.32, 0);
    this.armR = limb(0.26, 0.065); this.armR.position.set(-0.27, 0.32, 0);
    this.legL = limb(0.3, 0.08); this.legL.position.set(0.1, -0.12, 0);
    this.legR = limb(0.3, 0.08); this.legR.position.set(-0.1, -0.12, 0);
    this.body.add(this.armL, this.armR, this.legL, this.legR);
    this.root.add(this.body);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
    this.glowMat = glowMat;
  }
  private glowMat: THREE.MeshStandardMaterial;

  /** Called once per gravity change so the facing direction rotates with the player. */
  rotateFacing(q: THREE.Quaternion) { this.facing.applyQuaternion(q); }

  landed(speed: number) { this.squash = Math.min(0.28, speed * 0.018); }
  shifted() { this.glow = 1; }

  update(dt: number, pos: THREE.Vector3, gravDir: number, vel: [number, number, number], grounded: boolean, alive: boolean) {
    this.root.visible = alive;
    this.root.position.copy(pos);
    _up.set(...DIRS[gravDir]).negate();
    const ga = axisOf(gravDir);
    const planar = new THREE.Vector3(...vel);
    planar.setComponent(ga, 0);
    const speed = planar.length();
    if (speed > 0.4) this.facing.lerp(planar.clone().normalize(), Math.min(1, dt * 12));
    this.facing.setComponent(ga, 0);
    if (this.facing.lengthSq() < 1e-4) this.facing.set(...DIRS[(gravDir + 2) % 6]).setComponent(ga, 0);
    this.facing.normalize();
    // orthonormal basis: x = right, y = up, z = forward
    _f.copy(this.facing);
    _r.crossVectors(_up, _f).normalize();
    _f.crossVectors(_r, _up).normalize();
    _m.makeBasis(_r, _up, _f);
    _q.setFromRotationMatrix(_m);
    this.root.quaternion.slerp(_q, 1 - Math.exp(-dt * 14));

    // procedural animation
    const run = Math.min(1, speed / 6.8);
    if (grounded && speed > 0.3) {
      this.phase += dt * (6 + speed * 1.6);
      this.stepAcc += speed * dt;
      if (this.stepAcc > (run > 0.7 ? 1.05 : 0.8)) { this.stepAcc = 0; this.onStep?.(); }
    } else this.phase += dt * 1.5;
    const swing = grounded ? Math.sin(this.phase) * (0.25 + 0.55 * Math.min(1, speed / 4)) : 0;
    const air = grounded ? 0 : 1;
    const t = performance.now() / 1000;
    this.legL.rotation.x = swing + air * -0.7;
    this.legR.rotation.x = -swing + air * 0.25;
    this.armL.rotation.x = -swing * 0.8 + air * -1.1;
    this.armR.rotation.x = swing * 0.8 + air * -1.1;
    this.armL.rotation.z = 0.12 + air * 0.4;
    this.armR.rotation.z = -0.12 - air * 0.4;
    const bob = grounded ? Math.abs(Math.cos(this.phase)) * 0.05 * Math.min(1, speed / 3) : 0;
    const breathe = Math.sin(t * 2.2) * 0.012 * (1 - Math.min(1, speed));
    this.squash = Math.max(0, this.squash - dt * 1.6);
    this.body.position.y = bob + breathe - this.squash * 0.4;
    this.body.scale.set(1 + this.squash * 0.5, 1 - this.squash, 1 + this.squash * 0.5);
    this.body.rotation.x = run * 0.18;
    this.glow = Math.max(0, this.glow - dt * 1.5);
    this.glowMat.emissiveIntensity = 1.6 + this.glow * 5 + Math.sin(t * 3) * 0.2;
  }

  dispose() { for (const o of this.owned) o.dispose(); }
}
