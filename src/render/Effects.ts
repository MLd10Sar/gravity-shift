import * as THREE from 'three';
import { DIRS } from '../sim/math';

const MAX = 1400;

/** Pooled additive particle system (one draw call) + expanding pulse rings + ambient motes. */
export class Effects {
  group = new THREE.Group();
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private baseSize = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private next = 0;
  private geo = new THREE.BufferGeometry();
  private pts: THREE.Points;
  private rings: { mesh: THREE.Mesh; t: number; dur: number; scale: number }[] = [];
  private ringGeo = new THREE.TorusGeometry(1, 0.03, 6, 48);
  private motes: THREE.Points;
  private moteVel = new THREE.Vector3(0, -0.4, 0);
  private moteGoal = new THREE.Vector3(0, -0.4, 0);

  constructor(glow: THREE.Texture) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: glow }, scale: { value: 400 } },
      vertexShader: `attribute float size; varying vec3 vColor; uniform float scale;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vColor;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor * t.a, t.a); }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.pts = new THREE.Points(this.geo, mat);
    this.pts.frustumCulled = false;
    this.group.add(this.pts);

    // ambient motes drifting in the current gravity direction — a constant, subtle "which way is down" cue
    const n = 600, arr = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) arr[i] = (Math.random() - 0.5) * 40;
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.06, map: glow, color: 0x8fdcff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.motes.frustumCulled = false;
    this.group.add(this.motes);
  }

  setMoteColor(c: number) { (this.motes.material as THREE.PointsMaterial).color.setHex(c); }
  setGravity(d: number) { this.moteGoal.set(...DIRS[d]).multiplyScalar(0.45); }

  burst(p: THREE.Vector3 | [number, number, number], count: number, color: number, speed = 3, life = 0.8, size = 0.25, dragK = 2, plane?: THREE.Vector3) {
    const c = new THREE.Color(color);
    const px = Array.isArray(p) ? p : [p.x, p.y, p.z];
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      if (plane) v.addScaledVector(plane, -v.dot(plane)).normalize().addScaledVector(plane, 0.25);
      v.multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      this.pos.set(px, i * 3);
      this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.4);
      this.baseSize[i] = size * (0.6 + Math.random() * 0.6);
      this.drag[i] = dragK;
    }
  }

  ring(p: THREE.Vector3, normal: THREE.Vector3, color: number, scale = 2.5, dur = 0.6) {
    const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.position.copy(p);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
    this.group.add(mesh);
    this.rings.push({ mesh, t: 0, dur, scale });
  }

  update(dt: number, camPos: THREE.Vector3) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      for (let a = 0; a < 3; a++) { this.vel[i * 3 + a] *= k; this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; }
      this.size[i] = this.baseSize[i] * Math.max(0, this.life[i] / this.maxLife[i]);
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('size') as THREE.BufferAttribute).needsUpdate = true;

    for (let r = this.rings.length - 1; r >= 0; r--) {
      const ring = this.rings[r];
      ring.t += dt;
      const f = ring.t / ring.dur;
      ring.mesh.scale.setScalar(0.3 + f * ring.scale);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - f);
      if (f >= 1) { ring.mesh.removeFromParent(); (ring.mesh.material as THREE.Material).dispose(); this.rings.splice(r, 1); }
    }

    this.moteVel.lerp(this.moteGoal, 1 - Math.exp(-dt * 2));
    const attr = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const c = [camPos.x, camPos.y, camPos.z], mv = [this.moteVel.x, this.moteVel.y, this.moteVel.z];
    for (let i = 0; i < attr.count; i++) for (let a = 0; a < 3; a++) {
      let v = arr[i * 3 + a] + mv[a] * dt * (0.6 + (i % 7) * 0.12);
      if (v - c[a] > 20) v -= 40; else if (v - c[a] < -20) v += 40; // wrap around the camera
      arr[i * 3 + a] = v;
    }
    attr.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    for (const r of this.rings) { r.mesh.removeFromParent(); (r.mesh.material as THREE.Material).dispose(); }
    this.rings = [];
  }
}
