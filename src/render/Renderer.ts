import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DIRS } from '../sim/math';
import { FN, PALETTES, WorldPalette } from './palette';
import { arrowTexture, crateTextures, glowTexture, gridTexture, labelTexture, panelTexture } from './Textures';
import type { Assets } from './LevelView';

export type Quality = 'low' | 'medium' | 'high';

/** Six-arrow gravity compass rendered in a corner viewport, oriented like the main camera. */
class GravityGizmo {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  private arrows: { group: THREE.Group; mat: THREE.MeshBasicMaterial; label: THREE.Sprite }[] = [];
  private pulse = 0;
  constructor() {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshBasicMaterial({ color: 0xe9edf3, wireframe: true }));
    this.scene.add(core);
    const shaft = new THREE.CylinderGeometry(0.045, 0.045, 0.7, 8);
    const head = new THREE.ConeGeometry(0.14, 0.28, 12);
    for (let d = 0; d < 6; d++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
      const s = new THREE.Mesh(shaft, mat); s.position.y = 0.6;
      const h = new THREE.Mesh(head, mat); h.position.y = 1.08;
      g.add(s, h);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...DIRS[d]));
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(d + 1)), transparent: true, depthTest: false }));
      label.scale.setScalar(0.42);
      label.position.set(...DIRS[d]).multiplyScalar(1.5);
      this.scene.add(g, label);
      this.arrows.push({ group: g, mat, label });
    }
  }
  flash() { this.pulse = 1; }
  update(dt: number, mainCam: THREE.Camera, gravity: number, allow: number[]) {
    this.pulse = Math.max(0, this.pulse - dt * 2);
    this.camera.quaternion.copy(mainCam.quaternion);
    this.camera.position.set(0, 0, 5.2).applyQuaternion(mainCam.quaternion);
    this.arrows.forEach((a, d) => {
      const active = d === gravity, ok = allow.includes(d);
      a.mat.color.setHex(active ? FN.interact : ok ? 0xdfe6f0 : 0x3a4250);
      a.mat.opacity = active ? 1 : ok ? 0.55 : 0.25;
      a.group.scale.setScalar(active ? 1.15 + this.pulse * 0.4 : 0.9);
      (a.label.material as THREE.SpriteMaterial).opacity = active ? 1 : ok ? 0.7 : 0.25;
    });
  }
}

export class Renderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  assets: Assets;
  private hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private monoliths: THREE.InstancedMesh;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  gizmo = new GravityGizmo();
  showGizmo = false;
  quality: Quality = 'high';
  palette: WorldPalette = PALETTES[0];

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 600);
    const crate = crateTextures();
    this.assets = { panel: panelTexture(), crateMap: crate.map, crateEmissive: crate.emissive, glow: glowTexture(), grid: gridTexture(), arrow: arrowTexture() };

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x101010, 1.1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.near = 1; sc.far = 120;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, time: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform float time; varying vec3 vDir;
        float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
        void main(){
          float y = vDir.y;
          vec3 c = mix(horizon, top, smoothstep(-0.15, 0.85, abs(y)));
          c += horizon * 0.35 * exp(-abs(y) * 6.0);
          vec3 cell = floor(vDir * 220.0);
          float s = step(0.9965, h(cell)) * (0.5 + 0.5 * sin(time * 1.5 + h(cell + 3.0) * 30.0));
          c += vec3(s) * 0.7;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);

    // distant monolithic architecture for scale and parallax
    const n = 70;
    this.monoliths = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.9, map: this.assets.panel }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = (Math.random() - 0.5) * 1.6, r = 55 + Math.random() * 90;
      p.set(Math.cos(th) * Math.cos(ph) * r, Math.sin(ph) * r, Math.sin(th) * Math.cos(ph) * r);
      const axis = Math.floor(Math.random() * 3);
      s.set(2 + Math.random() * 6, 2 + Math.random() * 6, 2 + Math.random() * 6).setComponent(axis, 10 + Math.random() * 35);
      q.identity();
      m.compose(p, q, s);
      this.monoliths.setMatrixAt(i, m);
    }
    this.scene.add(this.monoliths);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.setQuality('high');
    this.setWorld(0, new THREE.Vector3());
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(q: Quality) {
    this.quality = q;
    const pr = q === 'low' ? 1 : q === 'medium' ? Math.min(1.5, devicePixelRatio) : Math.min(2, devicePixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    this.scene.traverse((o) => { const mt = (o as THREE.Mesh).material as THREE.Material | undefined; if (mt) mt.needsUpdate = true; });
    this.resize();
  }

  setWorld(world: number, center: THREE.Vector3) {
    const pal = PALETTES[world];
    this.palette = pal;
    const mat = this.sky.material as THREE.ShaderMaterial;
    mat.uniforms.top.value.setHex(pal.sky[0]);
    mat.uniforms.horizon.value.setHex(pal.sky[1]);
    this.scene.fog = new THREE.FogExp2(pal.fog, pal.fogDensity);
    this.hemi.color.setHex(pal.hemiSky);
    this.hemi.groundColor.setHex(pal.hemiGround);
    this.sun.color.setHex(pal.sun);
    this.sun.intensity = pal.sunIntensity;
    (this.monoliths.material as THREE.MeshStandardMaterial).color.setHex(pal.dark).multiplyScalar(0.8);
    this.monoliths.position.copy(center);
  }

  resize() {
    // the canvas always fills the window; clientWidth is 300 until the stylesheet loads
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Keep the shadow frustum centred on the action. */
  follow(p: THREE.Vector3) {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(new THREE.Vector3(18, 34, 12));
    this.sky.position.copy(this.camera.position);
  }

  render(dt: number, t: number, gravity: number, allow: number[]) {
    (this.sky.material as THREE.ShaderMaterial).uniforms.time.value = t;
    if (this.quality === 'high') this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    if (this.showGizmo) {
      this.gizmo.update(dt, this.camera, gravity, allow);
      const size = Math.round(Math.min(150, innerWidth * 0.22));
      const r = this.renderer;
      r.autoClear = false;
      r.setScissorTest(true);
      r.setViewport(innerWidth - size - 14, 14, size, size);
      r.setScissor(innerWidth - size - 14, 14, size, size);
      r.clearDepth();
      r.render(this.gizmo.scene, this.gizmo.camera);
      r.setScissorTest(false);
      r.setViewport(0, 0, innerWidth, innerHeight);
      r.autoClear = true;
    }
  }
}
