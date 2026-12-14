import * as THREE from 'three';
import { DIRS, axisOf } from '../sim/math';
import type { Grid } from '../sim/Grid';

const Y = new THREE.Vector3(0, 1, 0);

/**
 * Third-person orbit camera that lives in the player's gravity frame.
 * `frame` maps the camera's local Y-up space onto the player's current "up".
 * On a gravity change the target frame is rotated by the shortest arc from old up to new up
 * (180° flips roll around the camera's right axis), then slerped — so floors never read as walls
 * after the transition and the camera never snaps.
 */
export class CameraRig {
  frame = new THREE.Quaternion();
  private target = new THREE.Quaternion();
  yaw = 0;
  pitch = 0.35;
  private dist = 6.5;
  desiredDist = 6.5;
  private lookAt = new THREE.Vector3();
  private gDir = 0;
  invertY = false;
  sensitivity = 1;
  transition = 0; // 1 right after a shift, decays to 0

  constructor(public camera: THREE.PerspectiveCamera) {}

  reset(gravDir: number, pos: THREE.Vector3, yaw = 0) {
    this.gDir = gravDir;
    this.target.setFromUnitVectors(Y, new THREE.Vector3(...DIRS[gravDir]).negate());
    this.frame.copy(this.target);
    this.yaw = yaw; this.pitch = 0.35; this.dist = this.desiredDist;
    this.lookAt.copy(pos);
  }

  /** Returns the rotation applied (for rotating the player's facing). */
  setGravity(gravDir: number): THREE.Quaternion {
    const oldUp = new THREE.Vector3(...DIRS[this.gDir]).negate();
    const newUp = new THREE.Vector3(...DIRS[gravDir]).negate();
    this.gDir = gravDir;
    const r = new THREE.Quaternion();
    if (oldUp.dot(newUp) < -0.999) {
      // roll around the view's horizontal forward so the player keeps heading the same way
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).applyQuaternion(this.target);
      r.setFromAxisAngle(fwd.normalize(), Math.PI);
    } else r.setFromUnitVectors(oldUp, newUp);
    this.target.premultiply(r);
    this.transition = 1;
    return r;
  }

  rotate(dx: number, dy: number) {
    this.yaw -= dx * 0.0032 * this.sensitivity;
    this.pitch += (this.invertY ? -dy : dy) * 0.0032 * this.sensitivity;
    this.pitch = Math.max(-0.5, Math.min(1.25, this.pitch));
  }

  /** World-space unit vectors for camera-relative movement, projected onto the walking plane. */
  moveBasis(gravDir: number): { fwd: THREE.Vector3; right: THREE.Vector3 } {
    const ga = axisOf(gravDir);
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).applyQuaternion(this.frame);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).applyQuaternion(this.frame);
    fwd.setComponent(ga, 0); right.setComponent(ga, 0);
    if (fwd.lengthSq() < 1e-4) fwd.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(this.frame)).setComponent(ga, 0);
    return { fwd: fwd.normalize(), right: right.normalize() };
  }

  /** Camera forward/back/left/right expressed as the dominant world direction (for arrow-key shifts). */
  relativeDir(which: 'fwd' | 'back' | 'left' | 'right'): number {
    const v = new THREE.Vector3(
      which === 'fwd' ? 0 : which === 'back' ? 0 : which === 'left' ? -1 : 1, 0,
      which === 'fwd' ? -1 : which === 'back' ? 1 : 0,
    ).applyAxisAngle(Y, this.yaw).applyQuaternion(this.frame);
    const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
    const ax = a[0] > a[1] ? (a[0] > a[2] ? 0 : 2) : (a[1] > a[2] ? 1 : 2);
    const s = v.getComponent(ax) > 0 ? 1 : 0;
    return (ax === 1 ? 0 : ax === 0 ? 2 : 4) + s;
  }

  recenter(facing: THREE.Vector3) {
    const local = facing.clone().applyQuaternion(this.frame.clone().invert());
    this.yaw = Math.atan2(-local.x, -local.z);
    this.pitch = 0.35;
  }

  update(dt: number, playerPos: THREE.Vector3, grid: Grid) {
    this.frame.slerp(this.target, 1 - Math.exp(-dt * 6));
    this.transition = Math.max(0, this.transition - dt * 1.6);
    const up = Y.clone().applyQuaternion(this.frame);
    const goal = playerPos.clone().addScaledVector(up, 0.55);
    this.lookAt.lerp(goal, 1 - Math.exp(-dt * 14));
    const local = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const dir = local.applyQuaternion(this.frame).normalize();
    // collision-aware distance: ray from the look target toward the camera
    const hit = grid.raycast([this.lookAt.x, this.lookAt.y, this.lookAt.z], [dir.x, dir.y, dir.z], this.desiredDist + 0.4);
    const allowed = Math.max(1.2, Math.min(this.desiredDist, hit - 0.35));
    this.dist += (allowed - this.dist) * (allowed < this.dist ? 1 - Math.exp(-dt * 25) : 1 - Math.exp(-dt * 3));
    this.camera.position.copy(this.lookAt).addScaledVector(dir, this.dist);
    this.camera.up.copy(up);
    this.camera.lookAt(this.lookAt);
  }
}
