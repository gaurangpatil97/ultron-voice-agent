import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import { buildHumanoidPointCloud } from "./humanoidPoints";
import {
  CORE_FRAGMENT_SHADER,
  CORE_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
} from "./shaders";
import type { AudioLevels } from "../lib/types";

const CYAN = new THREE.Color(0x5ce1ff);

interface SkeletonPointRec {
  base: THREE.Vector3;
  seed: number;
}

export class UltronHologram {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private rig: THREE.Group;

  private particleMaterial: THREE.ShaderMaterial;
  private coreMaterial: THREE.ShaderMaterial;
  private lineGeometry: THREE.BufferGeometry;
  private linePositionsAttr: THREE.BufferAttribute;
  private skeletonPoints: SkeletonPointRec[] = [];
  private lineMaterial: THREE.LineBasicMaterial;

  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private disposed = false;

  // current + target audio-derived levels, smoothed each frame
  private levels: AudioLevels = { bass: 0, mid: 0, treble: 0, amplitude: 0 };
  private targetLevels: AudioLevels = { bass: 0, mid: 0, treble: 0, amplitude: 0 };
  private speaking = 0;
  private targetSpeaking = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000103, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    this.camera.position.set(0, 1.02, 4.6);
    this.camera.lookAt(0, 0.92, 0);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);

    const cloud = buildHumanoidPointCloud();

    // ---- dense GPU particle layer ----
    const geometry = new THREE.BufferGeometry();
    const targets = cloud.targets;
    const count = cloud.count;
    const spawns = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const tx = targets[i * 3];
      const ty = targets[i * 3 + 1];
      const tz = targets[i * 3 + 2];

      // fragment position: fly outward from the target along a random
      // direction, so disassembly reads as "this particle's home region
      // breaking apart," not a jump to an unrelated point in space.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const dist = 0.5 + Math.random() * 1.1;
      spawns[i * 3] = tx + Math.sin(phi) * Math.cos(theta) * dist;
      spawns[i * 3 + 1] = ty + Math.cos(phi) * dist * 0.6 + (Math.random() - 0.5) * 0.4;
      spawns[i * 3 + 2] = tz + Math.sin(phi) * Math.sin(theta) * dist;

      seeds[i] = Math.random();
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(targets.slice(), 3));
    geometry.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
    geometry.setAttribute("aSpawn", new THREE.BufferAttribute(spawns, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    this.particleMaterial = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uTreble: { value: 0 },
        uAmp: { value: 0 },
        uSpeaking: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uColor: { value: CYAN },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, this.particleMaterial);
    this.rig.add(points);

    // ---- sparse CPU-updated "connecting lines" skeleton layer ----
    const SEGMENTS_PER_BONE = 7;
    const linePositions: number[] = [];
    for (const [a, b] of cloud.skeletonLines) {
      for (let s = 0; s < SEGMENTS_PER_BONE; s++) {
        const t0 = s / SEGMENTS_PER_BONE;
        const t1 = (s + 1) / SEGMENTS_PER_BONE;
        const p0 = a.clone().lerp(b, t0);
        const p1 = a.clone().lerp(b, t1);
        linePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        this.skeletonPoints.push({ base: p0, seed: Math.random() * 100 });
        this.skeletonPoints.push({ base: p1, seed: Math.random() * 100 });
      }
    }
    this.lineGeometry = new THREE.BufferGeometry();
    this.linePositionsAttr = new THREE.BufferAttribute(new Float32Array(linePositions), 3);
    this.lineGeometry.setAttribute("position", this.linePositionsAttr);
    this.lineMaterial = new THREE.LineBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(this.lineGeometry, this.lineMaterial);
    this.rig.add(lines);

    // ---- glowing core ----
    const coreGeom = new THREE.IcosahedronGeometry(0.11, 3);
    this.coreMaterial = new THREE.ShaderMaterial({
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: CYAN },
        uIntensity: { value: 0.8 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(coreGeom, this.coreMaterial);
    core.position.set(0, 1.16, 0.02);
    this.rig.add(core);

    // ---- postprocessing: bloom for the glow/energy look ----
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.3);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.renderer.setAnimationLoop(() => this.tick());
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  }

  setAudioLevels(levels: AudioLevels) {
    this.targetLevels = levels;
  }

  setSpeaking(speaking: boolean) {
    this.targetSpeaking = speaking ? 1 : 0;
  }

  private tick() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // smooth toward target audio levels so per-frame analyser noise doesn't
    // make the hologram flicker harshly
    const lerpSpeed = 10 * dt;
    this.levels.bass += (this.targetLevels.bass - this.levels.bass) * lerpSpeed;
    this.levels.mid += (this.targetLevels.mid - this.levels.mid) * lerpSpeed;
    this.levels.treble += (this.targetLevels.treble - this.levels.treble) * lerpSpeed;
    this.levels.amplitude += (this.targetLevels.amplitude - this.levels.amplitude) * lerpSpeed;
    this.speaking += (this.targetSpeaking - this.speaking) * Math.min(1, 6 * dt);

    const u = this.particleMaterial.uniforms;
    u.uTime.value = t;
    u.uBass.value = this.levels.bass;
    u.uMid.value = this.levels.mid;
    u.uTreble.value = this.levels.treble;
    u.uAmp.value = this.levels.amplitude;
    u.uSpeaking.value = this.speaking;

    const turbAmount =
      0.16 + 0.09 * Math.sin(t * 0.15) + this.speaking * (0.55 * this.levels.amplitude + 0.35 * this.levels.bass);

    // core pulses with amplitude while speaking, gentle idle breathing otherwise
    this.coreMaterial.uniforms.uIntensity.value =
      0.55 + 0.5 * Math.sin(t * 0.8) * 0.3 + 0.9 * this.speaking * this.levels.amplitude + 0.25 * turbAmount;

    // sparse skeleton line jitter -- cheap sinusoidal displacement (this
    // layer is decorative/structural, so it doesn't need the full GPU
    // curl-noise treatment the dense particle layer gets)
    const arr = this.linePositionsAttr.array as Float32Array;
    for (let i = 0; i < this.skeletonPoints.length; i++) {
      const rec = this.skeletonPoints[i];
      const jitter = (0.008 + 0.05 * turbAmount) * (0.6 + 0.4 * Math.sin(rec.seed));
      const wob =
        Math.sin(t * 1.6 + rec.seed) * jitter +
        Math.sin(t * 3.1 + rec.seed * 2.0) * jitter * 0.5 * this.speaking;
      arr[i * 3] = rec.base.x + wob;
      arr[i * 3 + 1] = rec.base.y + Math.cos(t * 1.3 + rec.seed) * jitter;
      arr[i * 3 + 2] = rec.base.z + wob * 0.7;
    }
    this.linePositionsAttr.needsUpdate = true;
    this.lineMaterial.opacity = 0.22 + 0.35 * turbAmount + 0.25 * this.speaking * this.levels.amplitude;

    // slow perpetual rotation -- the figure never stands perfectly still
    this.rig.rotation.y = Math.sin(t * 0.09) * 0.35 + t * 0.04;
    this.rig.position.y = Math.sin(t * 0.35) * 0.015;

    this.composer.render();
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    this.scene.traverse((obj: THREE.Object3D) => {
      const mesh = obj as THREE.Mesh | THREE.Points | THREE.LineSegments;
      if ("geometry" in mesh && mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) (mat as THREE.Material).dispose();
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
