import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import { buildHumanoidPointCloud } from "./humanoidPoints";
import {
  buildFilamentNetwork,
  buildHaloCloud,
  writeJaggedArcSegments,
} from "./neuralCore";
import {
  CORE_FRAGMENT_SHADER,
  CORE_VERTEX_SHADER,
  FILAMENT_FRAGMENT_SHADER,
  FILAMENT_VERTEX_SHADER,
  HALO_FRAGMENT_SHADER,
  HALO_VERTEX_SHADER,
  MEMBRANE_FRAGMENT_SHADER,
  MEMBRANE_VERTEX_SHADER,
  NEURAL_CORE_FRAGMENT_SHADER,
  NEURAL_CORE_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
} from "./shaders";
import type { AudioLevels } from "../lib/types";

/* ============================================================================
 * TUNABLE HOLOGRAM CONSTANTS
 * ============================================================================ */

/** Switch between the spherical "neural" digital brain and legacy "humanoid" figure. */
export const HOLOGRAM_MODE: "neural" | "humanoid" = "neural";

/** Per-layer visibility switches for diagnostic inspection (all enabled by default). */
export const LAYER_VISIBILITY = {
  halo: true,
  membranes: true,
  core: true,
  filaments: true,
  arcs: true,
} as const;

// ---- Membrane Shape, Tearing & Fold Constants ----
/** Base discard threshold (~0.04 tears away ~55% of inner shells; higher = more empty space). */
export const MEMBRANE_DISCARD_THRESHOLD = 0.04;
/** Extra-sparse discard threshold on the outer shell (~68-72% torn away for wide interior gaps). */
export const OUTER_SHELL_DISCARD_THRESHOLD = 0.14;
/** Spatial noise frequency for membrane folds (lower = fewer, larger crumpled sheets). */
export const MEMBRANE_FOLD_FREQUENCY = 1.22;
/** Radial displacement amplitude on the outer shell so ragged sheets jut past a clean sphere. */
export const OUTER_SHELL_DISPLACEMENT = 0.22;
export const MEMBRANE_SUBDIVISIONS = 5;

// ---- Internal Filaments & Outer Halo Budgets ----
export const FILAMENT_ROOT_COUNT = 22;
export const FILAMENT_STEPS_PER_BRANCH = 9;
export const FILAMENT_MAX_RADIUS = 0.56;
/** Baseline opacity/brightness of internal branching filaments seen through shell gaps. */
export const FILAMENT_BRIGHTNESS = 0.52;

export const HALO_PARTICLE_COUNT = 580;
export const HALO_INNER_RADIUS = 0.78;
export const HALO_OUTER_RADIUS = 1.24;

export const ARC_POOL_SIZE = 8;
export const ARC_MAIN_SEGMENTS = 14;
export const ARC_FORK_SEGMENTS = 6;

// ---- Glow & Post-Processing Strength ----
export const BLOOM_STRENGTH = 0.56;
export const BLOOM_RADIUS = 0.36;
export const BLOOM_THRESHOLD = 0.76;
export const CORE_GLOW_STRENGTH = 1.55;
export const MEMBRANE_GLOW_STRENGTH = 1.08;
export const FILAMENT_GLOW_STRENGTH = 1.22;
export const HALO_GLOW_STRENGTH = 1.05;
export const ARC_GLOW_STRENGTH = 1.2;

// ---- Slow, Heavy Motion & Per-Shell Rotation Speeds ----
export const GLOBAL_ROTATION_SPEED = 0.75;
/** Per-shell angular speeds (rad/s) on distinct tilted axes for layered parallax depth. */
export const MEMBRANE_ROTATION_SPEEDS: readonly [number, number, number] = [0.095, -0.068, 0.044];
export const MEMBRANE_CHURN_SPEED = 0.18;
export const HALO_DRIFT_SPEED = 0.16;
export const FILAMENT_PULSE_SPEED = 0.42;

// ---- Idle vs. Speaking State Multipliers ----
export const IDLE_INTENSITY_MULTIPLIER = 1.0;
export const SPEAKING_INTENSITY_MULTIPLIER = 1.85;
export const SPEAKING_CORE_SCALE_BOOST = 0.95;
export const SPEAKING_CORE_GLOW_BOOST = 1.55;
export const SPEAKING_MEMBRANE_CHURN_MULTIPLIER = 2.7;
export const SPEAKING_MEMBRANE_DISPLACE_BOOST = 0.75;
export const SPEAKING_PULSE_SPEED_MULTIPLIER = 3.4;
export const SPEAKING_PULSE_GLOW_BOOST = 1.8;
export const SPEAKING_ARC_RATE_MULTIPLIER = 7.5;

/** Vertical world offset elevating the hero sphere cleanly above the centered bottom chat. */
export const HOLOGRAM_VERTICAL_OFFSET = 0.26;

// ---- Palette ----
const DEEP_CYAN = new THREE.Color(0x0d5675);
const CYAN = new THREE.Color(0x5ce1ff);
const HOT_CYAN_WHITE = new THREE.Color(0xeafcff);

// ---- 3 Torn, Crumpled Spherical Membrane Shells ----
interface MembraneSpec {
  radius: number;
  noiseScale: number;
  baseDisplace: number;
  tearThreshold: number;
  opacity: number;
  fresnelPower: number;
  axis: [number, number, number];
  rotSpeed: number;
  seedOffset: number;
}

const MEMBRANE_LAYERS: readonly MembraneSpec[] = [
  {
    radius: 0.40,
    noiseScale: MEMBRANE_FOLD_FREQUENCY * 1.18,
    baseDisplace: OUTER_SHELL_DISPLACEMENT * 0.38,
    tearThreshold: MEMBRANE_DISCARD_THRESHOLD,
    opacity: 0.56,
    fresnelPower: 5.2,
    axis: [0.42, 0.9, 0.15],
    rotSpeed: MEMBRANE_ROTATION_SPEEDS[0],
    seedOffset: 1.9,
  },
  {
    radius: 0.57,
    noiseScale: MEMBRANE_FOLD_FREQUENCY * 1.0,
    baseDisplace: OUTER_SHELL_DISPLACEMENT * 0.62,
    tearThreshold: MEMBRANE_DISCARD_THRESHOLD + 0.04,
    opacity: 0.60,
    fresnelPower: 5.0,
    axis: [-0.75, 0.55, 0.36],
    rotSpeed: MEMBRANE_ROTATION_SPEEDS[1],
    seedOffset: 6.4,
  },
  {
    radius: 0.73,
    noiseScale: MEMBRANE_FOLD_FREQUENCY * 0.84,
    baseDisplace: OUTER_SHELL_DISPLACEMENT,
    tearThreshold: OUTER_SHELL_DISCARD_THRESHOLD,
    opacity: 0.66,
    fresnelPower: 4.6,
    axis: [0.18, -0.68, 0.71],
    rotSpeed: MEMBRANE_ROTATION_SPEEDS[2],
    seedOffset: 12.1,
  },
];

/* ============================================================================
 * INTERNAL RUNTIME RECORDS
 * ============================================================================ */

interface MembraneRuntime {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  axis: THREE.Vector3;
  rotSpeed: number;
  baseDisplace: number;
  baseOpacity: number;
}

interface ArcRuntime {
  lines: THREE.LineSegments;
  positionsAttr: THREE.BufferAttribute;
  material: THREE.LineBasicMaterial;
  age: number;
  lifetime: number;
  peakOpacity: number;
  active: boolean;
}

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

  // Neural mode state
  private haloPoints: THREE.Points | null = null;
  private haloMaterial: THREE.ShaderMaterial | null = null;
  private membranes: MembraneRuntime[] = [];
  private innerCoreMesh: THREE.Mesh | null = null;
  private innerCoreMaterial: THREE.ShaderMaterial | null = null;
  private coronaMesh: THREE.Mesh | null = null;
  private coronaMaterial: THREE.ShaderMaterial | null = null;
  private filamentLines: THREE.LineSegments | null = null;
  private filamentMaterial: THREE.ShaderMaterial | null = null;
  private arcs: ArcRuntime[] = [];
  private membranePhase = 0;
  private pulsePhase = 0;
  private nextArcCooldown = 1.4;

  // Humanoid fallback mode state
  private humanoidParticleMaterial: THREE.ShaderMaterial | null = null;
  private humanoidCoreMaterial: THREE.ShaderMaterial | null = null;
  private humanoidLinePositionsAttr: THREE.BufferAttribute | null = null;
  private humanoidSkeletonPoints: SkeletonPointRec[] = [];
  private humanoidLineMaterial: THREE.LineBasicMaterial | null = null;

  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private disposed = false;

  private levels: AudioLevels = { bass: 0, mid: 0, treble: 0, amplitude: 0 };
  private targetLevels: AudioLevels = { bass: 0, mid: 0, treble: 0, amplitude: 0 };
  private speaking = 0;
  private targetSpeaking = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000103, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);

    if (HOLOGRAM_MODE === "neural") {
      this.camera.position.set(0, 0.04, 4.85);
      this.camera.lookAt(0, -0.02, 0);
      this.rig.position.set(0, HOLOGRAM_VERTICAL_OFFSET, 0);
      this.initNeuralCore();
    } else {
      this.camera.position.set(0, 1.02, 4.6);
      this.camera.lookAt(0, 0.92, 0);
      this.initHumanoid();
    }

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      BLOOM_STRENGTH,
      BLOOM_RADIUS,
      BLOOM_THRESHOLD
    );
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    (window as unknown as { __ultronSetLayers?: (vis: Partial<typeof LAYER_VISIBILITY>) => void }).__ultronSetLayers = (
      vis
    ) => {
      this.setLayerVisibility(vis);
    };

    this.renderer.setAnimationLoop(() => this.tick());
  }

  public setLayerVisibility(vis: Partial<Record<keyof typeof LAYER_VISIBILITY, boolean>>) {
    if (vis.halo !== undefined && this.haloPoints) {
      this.haloPoints.visible = vis.halo;
    }
    if (vis.membranes !== undefined) {
      for (const m of this.membranes) m.mesh.visible = vis.membranes;
    }
    if (vis.core !== undefined) {
      if (this.innerCoreMesh) this.innerCoreMesh.visible = vis.core;
      if (this.coronaMesh) this.coronaMesh.visible = vis.core;
    }
    if (vis.filaments !== undefined && this.filamentLines) {
      this.filamentLines.visible = vis.filaments;
    }
    if (vis.arcs !== undefined) {
      for (const a of this.arcs) {
        a.lines.visible = vis.arcs && a.active;
      }
    }
  }

  /* ------------------------------------------------------------------------
   * NEURAL CORE INITIALIZATION
   * ------------------------------------------------------------------------ */
  private initNeuralCore() {
    // 1. OUTER HALO: faint cyan specks drifting outside the ragged sphere
    const haloData = buildHaloCloud(HALO_PARTICLE_COUNT, HALO_INNER_RADIUS, HALO_OUTER_RADIUS);
    const haloGeom = new THREE.BufferGeometry();
    haloGeom.setAttribute("position", new THREE.BufferAttribute(haloData.positions.slice(), 3));
    haloGeom.setAttribute("aBase", new THREE.BufferAttribute(haloData.positions, 3));
    haloGeom.setAttribute("aSeed", new THREE.BufferAttribute(haloData.seeds, 1));
    haloGeom.setAttribute("aLayerBand", new THREE.BufferAttribute(haloData.bands, 1));

    this.haloMaterial = new THREE.ShaderMaterial({
      vertexShader: HALO_VERTEX_SHADER,
      fragmentShader: HALO_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uDriftSpeed: { value: HALO_DRIFT_SPEED },
        uTreble: { value: 0 },
        uAmp: { value: 0 },
        uSpeaking: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uColor: { value: CYAN },
        uGlowStrength: { value: HALO_GLOW_STRENGTH },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.haloPoints = new THREE.Points(haloGeom, this.haloMaterial);
    this.haloPoints.frustumCulled = false;
    this.haloPoints.visible = LAYER_VISIBILITY.halo;
    this.rig.add(this.haloPoints);

    // 2. MEMBRANE LAYERS: 3 torn, ragged spherical shells with larger crumpled sheets
    for (const spec of MEMBRANE_LAYERS) {
      const geom = new THREE.IcosahedronGeometry(spec.radius, MEMBRANE_SUBDIVISIONS);
      const mat = new THREE.ShaderMaterial({
        vertexShader: MEMBRANE_VERTEX_SHADER,
        fragmentShader: MEMBRANE_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uNoiseScale: { value: spec.noiseScale },
          uDisplaceAmp: { value: spec.baseDisplace },
          uChurnSpeed: { value: 1.0 }, // phase rate driven smoothly by this.membranePhase
          uSeedOffset: { value: spec.seedOffset },
          uTearThreshold: { value: spec.tearThreshold },
          uDeepColor: { value: DEEP_CYAN },
          uColor: { value: CYAN },
          uOpacity: { value: spec.opacity },
          uFresnelPower: { value: spec.fresnelPower },
          uGlowStrength: { value: MEMBRANE_GLOW_STRENGTH },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.frustumCulled = false;
      mesh.visible = LAYER_VISIBILITY.membranes;
      mesh.rotation.set(spec.seedOffset * 0.7, spec.seedOffset * 1.1, spec.seedOffset * 0.4);
      this.rig.add(mesh);

      this.membranes.push({
        mesh,
        material: mat,
        axis: new THREE.Vector3(...spec.axis).normalize(),
        rotSpeed: spec.rotSpeed,
        baseDisplace: spec.baseDisplace,
        baseOpacity: spec.opacity,
      });
    }

    // 3A. CORE: white-hot central nucleus + tight cyan corona
    const innerCoreGeom = new THREE.IcosahedronGeometry(0.038, 3);
    this.innerCoreMaterial = new THREE.ShaderMaterial({
      vertexShader: NEURAL_CORE_VERTEX_SHADER,
      fragmentShader: NEURAL_CORE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: CYAN },
        uHotColor: { value: HOT_CYAN_WHITE },
        uIntensity: { value: CORE_GLOW_STRENGTH },
        uIsCorona: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.innerCoreMesh = new THREE.Mesh(innerCoreGeom, this.innerCoreMaterial);
    this.innerCoreMesh.visible = LAYER_VISIBILITY.core;
    this.rig.add(this.innerCoreMesh);

    const coronaGeom = new THREE.IcosahedronGeometry(0.115, 3);
    this.coronaMaterial = new THREE.ShaderMaterial({
      vertexShader: NEURAL_CORE_VERTEX_SHADER,
      fragmentShader: NEURAL_CORE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: CYAN },
        uHotColor: { value: HOT_CYAN_WHITE },
        uIntensity: { value: CORE_GLOW_STRENGTH },
        uIsCorona: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coronaMesh = new THREE.Mesh(coronaGeom, this.coronaMaterial);
    this.coronaMesh.visible = LAYER_VISIBILITY.core;
    this.rig.add(this.coronaMesh);

    // 3B. FILAMENTS: internal branching wiring clearly visible through shell gaps
    const filData = buildFilamentNetwork(
      FILAMENT_ROOT_COUNT,
      FILAMENT_STEPS_PER_BRANCH,
      FILAMENT_MAX_RADIUS
    );
    const filGeom = new THREE.BufferGeometry();
    filGeom.setAttribute("position", new THREE.BufferAttribute(filData.positions, 3));
    filGeom.setAttribute("aPathDist", new THREE.BufferAttribute(filData.pathDists, 1));
    filGeom.setAttribute("aBranchId", new THREE.BufferAttribute(filData.branchIds, 1));
    filGeom.setAttribute("aDepth", new THREE.BufferAttribute(filData.depths, 1));

    this.filamentMaterial = new THREE.ShaderMaterial({
      vertexShader: FILAMENT_VERTEX_SHADER,
      fragmentShader: FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0 },
        uSpeaking: { value: 0 },
        uColor: { value: CYAN },
        uHotColor: { value: HOT_CYAN_WHITE },
        uPulsePhase: { value: 0 },
        uPulseIntensity: { value: 0.75 },
        uBaseOpacity: { value: FILAMENT_BRIGHTNESS },
        uGlowStrength: { value: FILAMENT_GLOW_STRENGTH },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.filamentLines = new THREE.LineSegments(filGeom, this.filamentMaterial);
    this.filamentLines.frustumCulled = false;
    this.filamentLines.visible = LAYER_VISIBILITY.filaments;
    this.rig.add(this.filamentLines);

    // 4. ARCS: pre-allocated pool of jagged electric bolts
    const totalArcSegments = ARC_MAIN_SEGMENTS + ARC_FORK_SEGMENTS;
    for (let i = 0; i < ARC_POOL_SIZE; i++) {
      const buf = new Float32Array(totalArcSegments * 2 * 3);
      const geom = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(buf, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geom.setAttribute("position", attr);

      const mat = new THREE.LineBasicMaterial({
        color: CYAN,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const lines = new THREE.LineSegments(geom, mat);
      lines.frustumCulled = false;
      lines.visible = false;
      this.rig.add(lines);

      this.arcs.push({
        lines,
        positionsAttr: attr,
        material: mat,
        age: 0,
        lifetime: 0.18,
        peakOpacity: 0,
        active: false,
      });
    }
  }

  /* ------------------------------------------------------------------------
   * HUMANOID INITIALIZATION (Preserved behind HOLOGRAM_MODE === "humanoid")
   * ------------------------------------------------------------------------ */
  private initHumanoid() {
    const cloud = buildHumanoidPointCloud();

    const geometry = new THREE.BufferGeometry();
    const targets = cloud.targets;
    const count = cloud.count;
    const spawns = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const tx = targets[i * 3];
      const ty = targets[i * 3 + 1];
      const tz = targets[i * 3 + 2];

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

    this.humanoidParticleMaterial = new THREE.ShaderMaterial({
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
    this.rig.add(new THREE.Points(geometry, this.humanoidParticleMaterial));

    const SEGMENTS_PER_BONE = 7;
    const linePositions: number[] = [];
    for (const [a, b] of cloud.skeletonLines) {
      for (let s = 0; s < SEGMENTS_PER_BONE; s++) {
        const t0 = s / SEGMENTS_PER_BONE;
        const t1 = (s + 1) / SEGMENTS_PER_BONE;
        const p0 = a.clone().lerp(b, t0);
        const p1 = a.clone().lerp(b, t1);
        linePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        this.humanoidSkeletonPoints.push({ base: p0, seed: Math.random() * 100 });
        this.humanoidSkeletonPoints.push({ base: p1, seed: Math.random() * 100 });
      }
    }
    const lineGeometry = new THREE.BufferGeometry();
    this.humanoidLinePositionsAttr = new THREE.BufferAttribute(new Float32Array(linePositions), 3);
    lineGeometry.setAttribute("position", this.humanoidLinePositionsAttr);
    this.humanoidLineMaterial = new THREE.LineBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rig.add(new THREE.LineSegments(lineGeometry, this.humanoidLineMaterial));

    const coreGeom = new THREE.IcosahedronGeometry(0.11, 3);
    this.humanoidCoreMaterial = new THREE.ShaderMaterial({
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
    const core = new THREE.Mesh(coreGeom, this.humanoidCoreMaterial);
    core.position.set(0, 1.16, 0.02);
    this.rig.add(core);
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const aspect = w / h;
    this.camera.aspect = aspect;

    if (HOLOGRAM_MODE === "neural") {
      const zDist = aspect < 1.05 ? 4.85 / Math.max(0.45, aspect * 0.95) : 4.85;
      this.camera.position.set(0, 0.04, zDist);
      this.camera.lookAt(0, -0.02, 0);
    }

    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, true);
    this.composer.setSize(w, h);
  }

  setAudioLevels(levels: AudioLevels) {
    this.targetLevels = levels;
  }

  setSpeaking(speaking: boolean) {
    this.targetSpeaking = speaking ? 1 : 0;
  }

  private triggerArc(energy: number) {
    if (!LAYER_VISIBILITY.arcs) return;
    const slot = this.arcs.find((a) => !a.active) ?? this.arcs[0];
    if (!slot) return;

    const fromCore = Math.random() < 0.5;
    const startR = fromCore ? 0.05 : 0.38 + Math.random() * 0.25;
    const endR = 0.82 + Math.random() * 0.28 + energy * 0.26;
    const jaggedness = 0.065 + energy * 0.075;

    writeJaggedArcSegments(
      slot.positionsAttr.array as Float32Array,
      ARC_MAIN_SEGMENTS,
      ARC_FORK_SEGMENTS,
      startR,
      endR,
      jaggedness
    );
    slot.positionsAttr.needsUpdate = true;

    slot.age = 0;
    slot.lifetime = 0.11 + Math.random() * 0.14;
    slot.peakOpacity = Math.min(1.0, (0.55 + energy * 0.6) * ARC_GLOW_STRENGTH);
    slot.material.color.copy(energy > 0.55 ? HOT_CYAN_WHITE : CYAN);
    slot.material.opacity = slot.peakOpacity;
    slot.lines.visible = true;
    slot.active = true;
  }

  private tick() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    const lerpSpeed = Math.min(1, 10 * dt);
    this.levels.bass += (this.targetLevels.bass - this.levels.bass) * lerpSpeed;
    this.levels.mid += (this.targetLevels.mid - this.levels.mid) * lerpSpeed;
    this.levels.treble += (this.targetLevels.treble - this.levels.treble) * lerpSpeed;
    this.levels.amplitude += (this.targetLevels.amplitude - this.levels.amplitude) * lerpSpeed;
    this.speaking += (this.targetSpeaking - this.speaking) * Math.min(1, 5.5 * dt);

    if (HOLOGRAM_MODE === "neural") {
      this.tickNeural(dt, t);
    } else {
      this.tickHumanoid(t);
    }

    this.composer.render();
  }

  private tickNeural(dt: number, t: number) {
    const speakDrive = this.speaking * SPEAKING_INTENSITY_MULTIPLIER;
    const amp = this.levels.amplitude * speakDrive;
    const bass = this.levels.bass * speakDrive;
    const treble = this.levels.treble * speakDrive;

    // Calm, slow breathing when idle
    const idleBreath = 0.5 + 0.5 * Math.sin(t * 0.9);
    const idleScale = IDLE_INTENSITY_MULTIPLIER;

    // 1. Halo specks (faint drifting specks outside sphere; treble -> twinkle)
    if (this.haloMaterial) {
      const hu = this.haloMaterial.uniforms;
      hu.uTime.value = t;
      hu.uTreble.value = treble;
      hu.uAmp.value = this.levels.amplitude;
      hu.uSpeaking.value = this.speaking;
    }

    // 2. Torn membrane shells (slow multi-axis sliding at idle; obvious heavy churn when speaking)
    const churnRate =
      MEMBRANE_CHURN_SPEED *
      idleScale *
      (1.0 + this.speaking * (SPEAKING_MEMBRANE_CHURN_MULTIPLIER - 1.0) * (0.45 + 0.85 * this.levels.amplitude));
    this.membranePhase += dt * churnRate;

    for (const m of this.membranes) {
      const rotBoost = 1.0 + this.speaking * (0.55 + 0.85 * this.levels.amplitude);
      m.mesh.rotateOnAxis(m.axis, dt * m.rotSpeed * GLOBAL_ROTATION_SPEED * rotBoost);
      const mu = m.material.uniforms;
      mu.uTime.value = this.membranePhase;
      mu.uDisplaceAmp.value =
        m.baseDisplace * (1.0 + 0.06 * idleBreath + SPEAKING_MEMBRANE_DISPLACE_BOOST * amp);
      mu.uOpacity.value = m.baseOpacity * idleScale * (0.94 + 0.06 * idleBreath + 0.25 * amp);
    }

    // 3A. White-hot core + tight cyan aura (calm at idle; unmistakably larger & brighter when speaking)
    const coreScale =
      1.0 +
      0.08 * idleBreath +
      this.speaking * (0.28 + SPEAKING_CORE_SCALE_BOOST * this.levels.amplitude);
    const coreEnergy =
      CORE_GLOW_STRENGTH *
      idleScale *
      (0.85 + 0.15 * idleBreath + this.speaking * (0.35 + SPEAKING_CORE_GLOW_BOOST * this.levels.amplitude));

    if (this.innerCoreMesh && this.innerCoreMaterial) {
      this.innerCoreMesh.scale.setScalar(coreScale);
      this.innerCoreMaterial.uniforms.uIntensity.value = coreEnergy;
    }
    if (this.coronaMesh && this.coronaMaterial) {
      this.coronaMesh.scale.setScalar(1.0 + 0.1 * idleBreath + this.speaking * (0.35 + 1.15 * this.levels.amplitude));
      this.coronaMaterial.uniforms.uIntensity.value = coreEnergy * 0.82;
    }

    // 3B. Internal filaments + outward pulses (clearly visible through gaps; rapid surges when speaking)
    const pulseRate =
      FILAMENT_PULSE_SPEED *
      (0.45 * idleScale +
        this.speaking * SPEAKING_PULSE_SPEED_MULTIPLIER * (0.35 + 0.9 * this.levels.bass + 0.35 * this.levels.amplitude));
    this.pulsePhase += dt * pulseRate;

    if (this.filamentMaterial) {
      const fu = this.filamentMaterial.uniforms;
      fu.uTime.value = t;
      fu.uAmp.value = this.levels.amplitude;
      fu.uSpeaking.value = this.speaking;
      fu.uPulsePhase.value = this.pulsePhase;
      fu.uPulseIntensity.value =
        (0.62 + 0.14 * idleBreath) * idleScale +
        this.speaking * SPEAKING_PULSE_GLOW_BOOST * (0.3 + 0.95 * this.levels.bass + 0.4 * this.levels.amplitude);
      fu.uBaseOpacity.value = FILAMENT_BRIGHTNESS * idleScale + 0.22 * amp;
    }

    // 4. Jagged electric arcs (rare & calm at idle; frequent crackling bolts when speaking)
    const arcDrive =
      0.55 * idleScale +
      this.speaking * SPEAKING_ARC_RATE_MULTIPLIER * (0.35 + 1.1 * this.levels.bass + 0.4 * this.levels.amplitude);
    this.nextArcCooldown -= dt * arcDrive;

    if (this.nextArcCooldown <= 0) {
      const energy = Math.min(
        1.0,
        0.22 * idleScale + this.speaking * (0.35 + 0.85 * this.levels.bass + 0.35 * this.levels.amplitude)
      );
      this.triggerArc(energy);
      if (this.speaking > 0.4 && (this.levels.bass > 0.28 || Math.random() < 0.45)) {
        this.triggerArc(energy * 0.92);
      }
      this.nextArcCooldown = 1.6 + Math.random() * 2.4;
    }

    for (const arc of this.arcs) {
      if (!arc.active) continue;
      arc.age += dt;
      if (arc.age >= arc.lifetime) {
        arc.active = false;
        arc.lines.visible = false;
        arc.material.opacity = 0;
        continue;
      }
      const norm = arc.age / arc.lifetime;
      const flicker = 0.78 + 0.22 * Math.sin(arc.age * 85.0);
      arc.material.opacity = arc.peakOpacity * Math.pow(1.0 - norm, 2.2) * flicker;
    }

    // Slow, heavy global drift elevated above the centered chat
    this.rig.rotation.y += dt * 0.038 * GLOBAL_ROTATION_SPEED;
    this.rig.rotation.x = Math.sin(t * 0.13) * 0.06;
    this.rig.position.set(0, HOLOGRAM_VERTICAL_OFFSET + Math.sin(t * 0.35) * 0.018, 0);
  }

  private tickHumanoid(t: number) {
    if (
      !this.humanoidParticleMaterial ||
      !this.humanoidCoreMaterial ||
      !this.humanoidLinePositionsAttr ||
      !this.humanoidLineMaterial
    ) {
      return;
    }

    const u = this.humanoidParticleMaterial.uniforms;
    u.uTime.value = t;
    u.uBass.value = this.levels.bass;
    u.uMid.value = this.levels.mid;
    u.uTreble.value = this.levels.treble;
    u.uAmp.value = this.levels.amplitude;
    u.uSpeaking.value = this.speaking;

    const turbAmount =
      0.16 + 0.09 * Math.sin(t * 0.15) + this.speaking * (0.55 * this.levels.amplitude + 0.35 * this.levels.bass);

    this.humanoidCoreMaterial.uniforms.uIntensity.value =
      0.55 + 0.5 * Math.sin(t * 0.8) * 0.3 + 0.9 * this.speaking * this.levels.amplitude + 0.25 * turbAmount;

    const arr = this.humanoidLinePositionsAttr.array as Float32Array;
    for (let i = 0; i < this.humanoidSkeletonPoints.length; i++) {
      const rec = this.humanoidSkeletonPoints[i];
      const jitter = (0.008 + 0.05 * turbAmount) * (0.6 + 0.4 * Math.sin(rec.seed));
      const wob =
        Math.sin(t * 1.6 + rec.seed) * jitter +
        Math.sin(t * 3.1 + rec.seed * 2.0) * jitter * 0.5 * this.speaking;
      arr[i * 3] = rec.base.x + wob;
      arr[i * 3 + 1] = rec.base.y + Math.cos(t * 1.3 + rec.seed) * jitter;
      arr[i * 3 + 2] = rec.base.z + wob * 0.7;
    }
    this.humanoidLinePositionsAttr.needsUpdate = true;
    this.humanoidLineMaterial.opacity = 0.22 + 0.35 * turbAmount + 0.25 * this.speaking * this.speaking * this.levels.amplitude;

    this.rig.rotation.y = Math.sin(t * 0.09) * 0.35 + t * 0.04;
    this.rig.position.y = Math.sin(t * 0.35) * 0.015;
  }

  dispose() {
    this.disposed = true;
    delete (window as unknown as { __ultronSetLayers?: unknown }).__ultronSetLayers;
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    this.scene.traverse((obj: THREE.Object3D) => {
      const mesh = obj as THREE.Mesh | THREE.Points | THREE.LineSegments;
      if ("geometry" in mesh && mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) (mat as THREE.Material).dispose();
    });
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
