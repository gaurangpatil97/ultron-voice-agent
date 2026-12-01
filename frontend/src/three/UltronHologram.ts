import * as THREE from "three";
import { GUI } from "three/examples/jsm/libs/lil-gui.module.min.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

import { buildHumanoidPointCloud } from "./humanoidPoints";
import {
  buildFilamentNetwork,
  buildHaloCloud,
  buildSurfaceDataPoints,
  buildSurfaceDataTicks,
  writeJaggedArcSegments,
} from "./neuralCore";
import {
  CORE_FRAGMENT_SHADER,
  CORE_VERTEX_SHADER,
  FILAMENT_FRAGMENT_SHADER,
  FILAMENT_VERTEX_SHADER,
  HALO_FRAGMENT_SHADER,
  HALO_VERTEX_SHADER,
  HOLOGRAM_POST_FRAGMENT_SHADER,
  HOLOGRAM_POST_VERTEX_SHADER,
  MEMBRANE_FRAGMENT_SHADER,
  MEMBRANE_VERTEX_SHADER,
  NEURAL_CORE_FRAGMENT_SHADER,
  NEURAL_CORE_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
  SURFACE_DATA_POINT_FRAGMENT_SHADER,
  SURFACE_DATA_POINT_VERTEX_SHADER,
  SURFACE_DATA_TICK_FRAGMENT_SHADER,
  SURFACE_DATA_TICK_VERTEX_SHADER,
} from "./shaders";
import type { AudioLevels } from "../lib/types";

/* ============================================================================
 * TUNABLE HOLOGRAM CONSTANTS (Also live-editable via `?debug` panel)
 * ============================================================================ */

/** Switch between the spherical "neural" digital brain and legacy "humanoid" figure. */
export const HOLOGRAM_MODE: "neural" | "humanoid" = "neural";

/** Per-layer visibility switches for diagnostic inspection (all enabled by default). */
export const LAYER_VISIBILITY = {
  halo: true,
  membranes: true,
  surfaceData: true,
  core: true,
  filaments: true,
  arcs: true,
} as const;

// ---- Membrane Fill, Contours, Edges & Tearing (Hierarchy: Core > Edges/Filaments > Contours > Fill) ----
/** Faint matte translucent fill on intact membrane sheets (zero glossy highlights). */
export const MEMBRANE_FILL_OPACITY = 0.085;
/** Sparser topographic iso-contour density wrapped over membrane folds. */
export const MEMBRANE_CONTOUR_SPACING = 6;
/** Contour line brightness (kept dimmer than torn edges & sharp creases). */
export const MEMBRANE_CONTOUR_BRIGHTNESS = 0.13;
/** Bright cyan line intensity along ragged torn edges & sharp fold creases. */
export const MEMBRANE_EDGE_BRIGHTNESS = 0.46;
/** Base discard threshold on inner shells. */
export const MEMBRANE_DISCARD_THRESHOLD = -0.195;
/** Discard threshold on the outer shell. */
export const OUTER_SHELL_DISCARD_THRESHOLD = -0.205;
/** Spatial noise frequency for membrane folds. */
export const MEMBRANE_FOLD_FREQUENCY = 2.92;
/** Idle radial displacement amplitude on the outer shell. */
export const OUTER_SHELL_DISPLACEMENT = 0.035;
/** Speaking radial displacement amplitude on the outer shell (smoothly eased over ~0.4s). */
export const OUTER_SHELL_DISPLACEMENT_SPEAKING = 0.36;
export const MEMBRANE_SUBDIVISIONS = 5;

// ---- Fine Surface Data Detail ----
export const SURFACE_DATA_POINTS_PER_SHELL = 650;
export const SURFACE_DATA_TICKS_PER_SHELL = 280;
export const SURFACE_DATA_GLOW_STRENGTH = 0;

// ---- Core, Internal Filaments & Outer Halo Budgets ----
export const CORE_SIZE = 0.56;
export const CORE_GLOW_STRENGTH = 0.75;

export const FILAMENT_ROOT_COUNT = 22;
export const FILAMENT_STEPS_PER_BRANCH = 9;
export const FILAMENT_MAX_RADIUS = 0.56;
export const FILAMENT_BRIGHTNESS = 0.99;
export const FILAMENT_GLOW_STRENGTH = 1.06;

const MAX_HALO_PARTICLES = 2000;
export const HALO_PARTICLE_COUNT = 350;
export const HALO_INNER_RADIUS = 0.78;
export const HALO_OUTER_RADIUS = 1.24;
export const HALO_GLOW_STRENGTH = 0.3;

export const ARC_POOL_SIZE = 8;
export const ARC_MAIN_SEGMENTS = 14;
export const ARC_FORK_SEGMENTS = 6;
export const ARC_GLOW_STRENGTH = 1.2;

// ---- Glow & Post-Processing Bloom ----
export const BLOOM_STRENGTH = 0.37;
export const BLOOM_RADIUS = 0.91;
export const BLOOM_THRESHOLD = 0.2;
export const MEMBRANE_GLOW_STRENGTH = 0.84;

// ---- Hologram Post-Effects & Anti-Banding ----
export const HOLOGRAM_SCANLINE_STRENGTH = 0;
export const HOLOGRAM_SCANLINE_SPEED = 7;
export const HOLOGRAM_FLICKER_IDLE = 0;
export const HOLOGRAM_FLICKER_SPEAKING = 0.125;
export const HOLOGRAM_GRAIN_STRENGTH = 0.014;
export const HOLOGRAM_CHROMATIC_ABERRATION = 0.00135;
export const HOLOGRAM_DITHER_STRENGTH = 1.85;

// ---- Slow, Heavy Motion & Per-Shell Rotation Speeds ----
export const GLOBAL_ROTATION_SPEED = 1.36;
export const MEMBRANE_ROTATION_SPEEDS: readonly [number, number, number] = [0.085, -0.07, 0.065];
export const MEMBRANE_CHURN_SPEED = 0.33;
export const HALO_DRIFT_SPEED = 0.21;
export const FILAMENT_PULSE_SPEED = 0.18;

// ---- Idle vs. Speaking State Multipliers ----
export const IDLE_INTENSITY_MULTIPLIER = 0.92;
export const SPEAKING_INTENSITY_MULTIPLIER = 1.25;
export const SPEAKING_CORE_SCALE_BOOST = 2.1;
export const SPEAKING_CORE_GLOW_BOOST = 0.65;
export const SPEAKING_MEMBRANE_CHURN_MULTIPLIER = 2.2;
export const SPEAKING_MEMBRANE_DISPLACE_BOOST = 1.8;
export const SPEAKING_PULSE_SPEED_MULTIPLIER = 1.3;
export const SPEAKING_PULSE_GLOW_BOOST = 1.8;
export const SPEAKING_ARC_RATE_MULTIPLIER = 13.75;

/** Vertical world offset elevating the hero sphere cleanly above the centered bottom chat. */
export const HOLOGRAM_VERTICAL_OFFSET = 0.21;

// ---- Pure Electric Cyan / Cobalt-Blue Palette (counteracts ACES green shift) ----
const DEEP_CYAN = new THREE.Color(0x0d4ca6); // rich deep cobalt-blue for fill & shadow creases
const CYAN = new THREE.Color(0x52dcff);      // crisp sky-cyan (#5ce1ff post-ACES) with zero green tint
const HOT_CYAN_WHITE = new THREE.Color(0xebfbff);

// ---- 3 Torn, Crumpled Spherical Membrane Shells ----
const SHELL_RADII = [0.4, 0.57, 0.73] as const;
const SHELL_FREQ_SCALES = [1.18, 1.0, 0.84] as const;
const SHELL_DISPLACE_SCALES = [0.38, 0.62, 1.0] as const;
const SHELL_OPACITIES = [0.64, 0.7, 0.78] as const;
const SHELL_AXES: readonly [number, number, number][] = [
  [0.42, 0.9, 0.15],
  [-0.75, 0.55, 0.36],
  [0.18, -0.68, 0.71],
];
const SHELL_SEEDS = [1.9, 6.4, 12.1] as const;

/* ============================================================================
 * LIVE DEBUG PARAMETERS STATE
 * ============================================================================ */

export interface HologramDebugParams {
  membraneFillOpacity: number;
  contourSpacing: number;
  contourBrightness: number;
  edgeBrightness: number;
  discardThreshold: number;
  outerDiscardThreshold: number;
  foldFrequency: number;
  outerDisplacement: number;
  outerDisplacementSpeaking: number;
  membraneGlowStrength: number;
  surfaceDataGlowStrength: number;
  filamentBrightness: number;
  filamentGlowStrength: number;
  coreSize: number;
  coreBrightness: number;
  haloDensity: number;
  haloGlowStrength: number;
  verticalOffset: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  scanlineStrength: number;
  scanlineSpeed: number;
  flickerIdle: number;
  flickerSpeaking: number;
  grainStrength: number;
  chromaticAberration: number;
  ditherStrength: number;
  globalRotationSpeed: number;
  shell1RotSpeed: number;
  shell2RotSpeed: number;
  shell3RotSpeed: number;
  membraneChurnSpeed: number;
  haloDriftSpeed: number;
  filamentPulseSpeed: number;
  idleIntensityMultiplier: number;
  speakingIntensityMultiplier: number;
  speakingCoreScaleBoost: number;
  speakingCoreGlowBoost: number;
  speakingMembraneChurnMultiplier: number;
  speakingMembraneDisplaceBoost: number;
  speakingPulseSpeedMultiplier: number;
  speakingPulseGlowBoost: number;
  speakingArcRateMultiplier: number;
  simulateSpeaking: boolean;
}

function createDefaultParams(): HologramDebugParams {
  return {
    membraneFillOpacity: MEMBRANE_FILL_OPACITY,
    contourSpacing: MEMBRANE_CONTOUR_SPACING,
    contourBrightness: MEMBRANE_CONTOUR_BRIGHTNESS,
    edgeBrightness: MEMBRANE_EDGE_BRIGHTNESS,
    discardThreshold: MEMBRANE_DISCARD_THRESHOLD,
    outerDiscardThreshold: OUTER_SHELL_DISCARD_THRESHOLD,
    foldFrequency: MEMBRANE_FOLD_FREQUENCY,
    outerDisplacement: OUTER_SHELL_DISPLACEMENT,
    outerDisplacementSpeaking: OUTER_SHELL_DISPLACEMENT_SPEAKING,
    membraneGlowStrength: MEMBRANE_GLOW_STRENGTH,
    surfaceDataGlowStrength: SURFACE_DATA_GLOW_STRENGTH,
    filamentBrightness: FILAMENT_BRIGHTNESS,
    filamentGlowStrength: FILAMENT_GLOW_STRENGTH,
    coreSize: CORE_SIZE,
    coreBrightness: CORE_GLOW_STRENGTH,
    haloDensity: HALO_PARTICLE_COUNT,
    haloGlowStrength: HALO_GLOW_STRENGTH,
    verticalOffset: HOLOGRAM_VERTICAL_OFFSET,
    bloomStrength: BLOOM_STRENGTH,
    bloomRadius: BLOOM_RADIUS,
    bloomThreshold: BLOOM_THRESHOLD,
    scanlineStrength: HOLOGRAM_SCANLINE_STRENGTH,
    scanlineSpeed: HOLOGRAM_SCANLINE_SPEED,
    flickerIdle: HOLOGRAM_FLICKER_IDLE,
    flickerSpeaking: HOLOGRAM_FLICKER_SPEAKING,
    grainStrength: HOLOGRAM_GRAIN_STRENGTH,
    chromaticAberration: HOLOGRAM_CHROMATIC_ABERRATION,
    ditherStrength: HOLOGRAM_DITHER_STRENGTH,
    globalRotationSpeed: GLOBAL_ROTATION_SPEED,
    shell1RotSpeed: MEMBRANE_ROTATION_SPEEDS[0],
    shell2RotSpeed: MEMBRANE_ROTATION_SPEEDS[1],
    shell3RotSpeed: MEMBRANE_ROTATION_SPEEDS[2],
    membraneChurnSpeed: MEMBRANE_CHURN_SPEED,
    haloDriftSpeed: HALO_DRIFT_SPEED,
    filamentPulseSpeed: FILAMENT_PULSE_SPEED,
    idleIntensityMultiplier: IDLE_INTENSITY_MULTIPLIER,
    speakingIntensityMultiplier: SPEAKING_INTENSITY_MULTIPLIER,
    speakingCoreScaleBoost: SPEAKING_CORE_SCALE_BOOST,
    speakingCoreGlowBoost: SPEAKING_CORE_GLOW_BOOST,
    speakingMembraneChurnMultiplier: SPEAKING_MEMBRANE_CHURN_MULTIPLIER,
    speakingMembraneDisplaceBoost: SPEAKING_MEMBRANE_DISPLACE_BOOST,
    speakingPulseSpeedMultiplier: SPEAKING_PULSE_SPEED_MULTIPLIER,
    speakingPulseGlowBoost: SPEAKING_PULSE_GLOW_BOOST,
    speakingArcRateMultiplier: SPEAKING_ARC_RATE_MULTIPLIER,
    simulateSpeaking: false,
  };
}

/* ============================================================================
 * INTERNAL RUNTIME RECORDS
 * ============================================================================ */

interface MembraneRuntime {
  index: number;
  group: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dataPoints: THREE.Points;
  dataPointsMaterial: THREE.ShaderMaterial;
  dataTicks: THREE.LineSegments;
  dataTicksMaterial: THREE.ShaderMaterial;
  axis: THREE.Vector3;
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
  private bloomPass: UnrealBloomPass;
  private postPass: ShaderPass;
  private rig: THREE.Group;
  private gui: GUI | null = null;
  private params: HologramDebugParams = createDefaultParams();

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
  private speakingProgress = 0;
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
      this.rig.position.set(0, this.params.verticalOffset, 0);
      this.initNeuralCore();
    } else {
      this.camera.position.set(0, 1.02, 4.6);
      this.camera.lookAt(0, 0.92, 0);
      this.initHumanoid();
    }

    const hdrTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.composer = new EffectComposer(this.renderer, hdrTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      this.params.bloomStrength,
      this.params.bloomRadius,
      this.params.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.postPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uSpeaking: { value: 0 },
        uScanlineStrength: { value: this.params.scanlineStrength },
        uScanlineSpeed: { value: this.params.scanlineSpeed },
        uFlickerIdle: { value: this.params.flickerIdle },
        uFlickerSpeaking: { value: this.params.flickerSpeaking },
        uGrainStrength: { value: this.params.grainStrength },
        uChromaticAberration: { value: this.params.chromaticAberration },
        uDitherStrength: { value: this.params.ditherStrength },
      },
      vertexShader: HOLOGRAM_POST_VERTEX_SHADER,
      fragmentShader: HOLOGRAM_POST_FRAGMENT_SHADER,
    });
    this.composer.addPass(this.postPass);

    this.syncParamsToUniforms();

    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug")) {
      this.initDebugGui();
    }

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

  /* ------------------------------------------------------------------------
   * LIVE ?debug PANEL (lil-gui)
   * ------------------------------------------------------------------------ */
  private initDebugGui() {
    const gui = new GUI({ title: "Neural Core Controls", width: 310 });
    gui.domElement.style.zIndex = "60";
    gui.domElement.style.top = "2.75rem";
    gui.domElement.style.maxHeight = "calc(100vh - 3.5rem)";
    gui.domElement.style.overflowY = "auto";
    this.gui = gui;

    const p = this.params;
    const sync = () => this.syncParamsToUniforms();

    const actions = {
      copyValues: () => {
        const { simulateSpeaking: _ignored, ...exportable } = this.params;
        void _ignored;
        const json = JSON.stringify(exportable, null, 2);
        navigator.clipboard?.writeText(json).then(() => {
          copyCtrl.name("Copied JSON!");
          setTimeout(() => copyCtrl.name("Copy Values (JSON)"), 1500);
        });
      },
    };
    const copyCtrl = gui.add(actions, "copyValues").name("Copy Values (JSON)");
    gui.add(p, "simulateSpeaking").name("Simulate Speaking");

    const fMembrane = gui.addFolder("Membranes & Contours");
    fMembrane.add(p, "membraneFillOpacity", 0, 0.35, 0.005).name("Fill Opacity").onChange(sync);
    fMembrane.add(p, "contourSpacing", 1, 24, 0.25).name("Contour Density").onChange(sync);
    fMembrane.add(p, "contourBrightness", 0, 1.2, 0.01).name("Contour Brightness").onChange(sync);
    fMembrane.add(p, "edgeBrightness", 0, 1.6, 0.01).name("Edge/Crease Bright").onChange(sync);
    fMembrane.add(p, "discardThreshold", -0.25, 0.35, 0.005).name("Inner Discard").onChange(sync);
    fMembrane.add(p, "outerDiscardThreshold", -0.25, 0.4, 0.005).name("Outer Discard").onChange(sync);
    fMembrane.add(p, "foldFrequency", 0.4, 3.5, 0.02).name("Fold Frequency").onChange(sync);
    fMembrane.add(p, "outerDisplacement", 0, 0.6, 0.005).name("Outer Displace").onChange(sync);
    fMembrane
      .add(p, "outerDisplacementSpeaking", 0, 0.6, 0.005)
      .name("Outer Displace (Speak)")
      .onChange(sync);
    fMembrane.add(p, "membraneGlowStrength", 0.1, 2.2, 0.02).name("Membrane Glow").onChange(sync);
    fMembrane.add(p, "surfaceDataGlowStrength", 0, 2.0, 0.02).name("Surface Data Glow").onChange(sync);

    const fCore = gui.addFolder("Core, Filaments & Halo");
    fCore.add(p, "coreSize", 0.3, 2.5, 0.02).name("Core Size").onChange(sync);
    fCore.add(p, "coreBrightness", 0.2, 3.5, 0.05).name("Core Brightness").onChange(sync);
    fCore.add(p, "filamentBrightness", 0.05, 1.2, 0.01).name("Filament Brightness").onChange(sync);
    fCore.add(p, "filamentGlowStrength", 0.2, 2.5, 0.02).name("Filament Glow").onChange(sync);
    fCore.add(p, "haloDensity", 0, MAX_HALO_PARTICLES, 10).name("Halo Density").onChange(sync);
    fCore.add(p, "haloGlowStrength", 0, 2.2, 0.02).name("Halo Brightness").onChange(sync);
    fCore.add(p, "verticalOffset", -0.3, 0.65, 0.01).name("Vertical Offset").onChange(sync);

    const fBloom = gui.addFolder("Bloom & Hologram FX");
    fBloom.add(p, "bloomStrength", 0, 1.8, 0.01).name("Bloom Strength").onChange(sync);
    fBloom.add(p, "bloomRadius", 0, 1.2, 0.01).name("Bloom Radius").onChange(sync);
    fBloom.add(p, "bloomThreshold", 0, 1.2, 0.01).name("Bloom Threshold").onChange(sync);
    fBloom.add(p, "scanlineStrength", 0, 0.25, 0.005).name("Scanlines").onChange(sync);
    fBloom.add(p, "scanlineSpeed", 0, 40, 0.5).name("Scanline Speed").onChange(sync);
    fBloom.add(p, "flickerIdle", 0, 0.15, 0.002).name("Flicker (Idle)").onChange(sync);
    fBloom.add(p, "flickerSpeaking", 0, 0.25, 0.005).name("Flicker (Speak)").onChange(sync);
    fBloom.add(p, "grainStrength", 0, 0.08, 0.002).name("Film Grain").onChange(sync);
    fBloom.add(p, "chromaticAberration", 0, 0.004, 0.00005).name("Chromatic Aberr").onChange(sync);
    fBloom.add(p, "ditherStrength", 0, 3.0, 0.05).name("Dither Strength").onChange(sync);

    const fMotion = gui.addFolder("Motion & Speaking Multipliers");
    fMotion.add(p, "globalRotationSpeed", 0, 2.5, 0.02).name("Global Rot Speed");
    fMotion.add(p, "shell1RotSpeed", -0.35, 0.35, 0.005).name("Inner Shell Rot");
    fMotion.add(p, "shell2RotSpeed", -0.35, 0.35, 0.005).name("Mid Shell Rot");
    fMotion.add(p, "shell3RotSpeed", -0.35, 0.35, 0.005).name("Outer Shell Rot");
    fMotion.add(p, "membraneChurnSpeed", 0, 0.8, 0.01).name("Churn Speed");
    fMotion.add(p, "haloDriftSpeed", 0, 0.8, 0.01).name("Halo Drift Speed").onChange(sync);
    fMotion.add(p, "filamentPulseSpeed", 0, 1.8, 0.02).name("Pulse Speed");
    fMotion.add(p, "idleIntensityMultiplier", 0.2, 2.0, 0.02).name("Idle Multiplier");
    fMotion.add(p, "speakingIntensityMultiplier", 0.5, 4.0, 0.05).name("Speaking Mult");
    fMotion.add(p, "speakingCoreScaleBoost", 0, 2.5, 0.05).name("Speak Core Scale");
    fMotion.add(p, "speakingCoreGlowBoost", 0, 3.5, 0.05).name("Speak Core Glow");
    fMotion.add(p, "speakingMembraneChurnMultiplier", 1, 6, 0.1).name("Speak Churn Mult");
    fMotion.add(p, "speakingMembraneDisplaceBoost", 0, 2.5, 0.05).name("Speak Displace");
    fMotion.add(p, "speakingPulseSpeedMultiplier", 1, 8, 0.1).name("Speak Pulse Speed");
    fMotion.add(p, "speakingPulseGlowBoost", 0, 4, 0.05).name("Speak Pulse Glow");
    fMotion.add(p, "speakingArcRateMultiplier", 1, 18, 0.25).name("Speak Arc Rate");
    fMotion.close();
  }

  private syncParamsToUniforms() {
    const p = this.params;

    if (this.bloomPass) {
      this.bloomPass.strength = p.bloomStrength;
      this.bloomPass.radius = p.bloomRadius;
      this.bloomPass.threshold = p.bloomThreshold;
    }

    if (this.postPass) {
      const pu = this.postPass.uniforms;
      pu.uScanlineStrength.value = p.scanlineStrength;
      pu.uScanlineSpeed.value = p.scanlineSpeed;
      pu.uFlickerIdle.value = p.flickerIdle;
      pu.uFlickerSpeaking.value = p.flickerSpeaking;
      pu.uGrainStrength.value = p.grainStrength;
      pu.uChromaticAberration.value = p.chromaticAberration;
      pu.uDitherStrength.value = p.ditherStrength;
    }

    if (this.haloPoints && this.haloMaterial) {
      this.haloPoints.geometry.setDrawRange(0, Math.round(p.haloDensity));
      this.haloMaterial.uniforms.uDriftSpeed.value = p.haloDriftSpeed;
      this.haloMaterial.uniforms.uGlowStrength.value = p.haloGlowStrength;
    }

    if (this.filamentMaterial) {
      this.filamentMaterial.uniforms.uGlowStrength.value = p.filamentGlowStrength;
    }

    for (const m of this.membranes) {
      const i = m.index;
      const noiseScale = p.foldFrequency * SHELL_FREQ_SCALES[i];
      const tear =
        i === 0 ? p.discardThreshold : i === 1 ? p.discardThreshold + 0.04 : p.outerDiscardThreshold;

      const mu = m.material.uniforms;
      mu.uNoiseScale.value = noiseScale;
      mu.uTearThreshold.value = tear;
      mu.uFillOpacity.value = p.membraneFillOpacity;
      mu.uContourSpacing.value = p.contourSpacing;
      mu.uContourBrightness.value = p.contourBrightness;
      mu.uEdgeBrightness.value = p.edgeBrightness;
      mu.uGlowStrength.value = p.membraneGlowStrength;

      const dpu = m.dataPointsMaterial.uniforms;
      dpu.uNoiseScale.value = noiseScale;
      dpu.uTearThreshold.value = tear;
      dpu.uGlowStrength.value = p.surfaceDataGlowStrength;

      const dtu = m.dataTicksMaterial.uniforms;
      dtu.uNoiseScale.value = noiseScale;
      dtu.uTearThreshold.value = tear;
      dtu.uGlowStrength.value = p.surfaceDataGlowStrength;
    }
  }

  public setLayerVisibility(vis: Partial<Record<keyof typeof LAYER_VISIBILITY, boolean>>) {
    if (vis.halo !== undefined && this.haloPoints) {
      this.haloPoints.visible = vis.halo;
    }
    if (vis.membranes !== undefined) {
      for (const m of this.membranes) m.mesh.visible = vis.membranes;
    }
    if (vis.surfaceData !== undefined) {
      for (const m of this.membranes) {
        m.dataPoints.visible = vis.surfaceData;
        m.dataTicks.visible = vis.surfaceData;
      }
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
    const pixelRatio = Math.min(window.devicePixelRatio, 2);

    // 1. OUTER HALO (allocated to MAX_HALO_PARTICLES so ?debug slider adjusts drawRange live)
    const haloData = buildHaloCloud(MAX_HALO_PARTICLES, HALO_INNER_RADIUS, HALO_OUTER_RADIUS);
    const haloGeom = new THREE.BufferGeometry();
    haloGeom.setAttribute("position", new THREE.BufferAttribute(haloData.positions.slice(), 3));
    haloGeom.setAttribute("aBase", new THREE.BufferAttribute(haloData.positions, 3));
    haloGeom.setAttribute("aSeed", new THREE.BufferAttribute(haloData.seeds, 1));
    haloGeom.setAttribute("aLayerBand", new THREE.BufferAttribute(haloData.bands, 1));
    haloGeom.setDrawRange(0, this.params.haloDensity);

    this.haloMaterial = new THREE.ShaderMaterial({
      vertexShader: HALO_VERTEX_SHADER,
      fragmentShader: HALO_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uDriftSpeed: { value: this.params.haloDriftSpeed },
        uTreble: { value: 0 },
        uAmp: { value: 0 },
        uSpeaking: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uColor: { value: CYAN },
        uGlowStrength: { value: this.params.haloGlowStrength },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.haloPoints = new THREE.Points(haloGeom, this.haloMaterial);
    this.haloPoints.frustumCulled = false;
    this.haloPoints.visible = LAYER_VISIBILITY.halo;
    this.rig.add(this.haloPoints);

    // 2. MEMBRANE SHELLS (matte translucent fill + sparse contours + bright edges + surface data)
    for (let i = 0; i < 3; i++) {
      const radius = SHELL_RADII[i];
      const seedOffset = SHELL_SEEDS[i];
      const noiseScale = this.params.foldFrequency * SHELL_FREQ_SCALES[i];
      const baseDisplace = this.params.outerDisplacement * SHELL_DISPLACE_SCALES[i];
      const tearThreshold =
        i === 0
          ? this.params.discardThreshold
          : i === 1
            ? this.params.discardThreshold + 0.04
            : this.params.outerDiscardThreshold;
      const baseOpacity = SHELL_OPACITIES[i];

      const group = new THREE.Group();
      group.rotation.set(seedOffset * 0.7, seedOffset * 1.1, seedOffset * 0.4);
      this.rig.add(group);

      const geom = new THREE.IcosahedronGeometry(radius, MEMBRANE_SUBDIVISIONS);
      const mat = new THREE.ShaderMaterial({
        vertexShader: MEMBRANE_VERTEX_SHADER,
        fragmentShader: MEMBRANE_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uNoiseScale: { value: noiseScale },
          uDisplaceAmp: { value: baseDisplace },
          uChurnSpeed: { value: 1.0 },
          uSeedOffset: { value: seedOffset },
          uTearThreshold: { value: tearThreshold },
          uFillOpacity: { value: this.params.membraneFillOpacity },
          uContourSpacing: { value: this.params.contourSpacing },
          uContourBrightness: { value: this.params.contourBrightness },
          uEdgeBrightness: { value: this.params.edgeBrightness },
          uDeepColor: { value: DEEP_CYAN },
          uColor: { value: CYAN },
          uOpacity: { value: baseOpacity },
          uGlowStrength: { value: this.params.membraneGlowStrength },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.frustumCulled = false;
      mesh.visible = LAYER_VISIBILITY.membranes;
      group.add(mesh);

      const ptsData = buildSurfaceDataPoints(SURFACE_DATA_POINTS_PER_SHELL, radius);
      const ptsGeom = new THREE.BufferGeometry();
      ptsGeom.setAttribute("position", new THREE.BufferAttribute(ptsData.positions, 3));
      ptsGeom.setAttribute("aDir", new THREE.BufferAttribute(ptsData.dirs, 3));
      ptsGeom.setAttribute("aRadialOffset", new THREE.BufferAttribute(ptsData.radialOffsets, 1));
      ptsGeom.setAttribute("aSeed", new THREE.BufferAttribute(ptsData.seeds, 1));

      const ptsMat = new THREE.ShaderMaterial({
        vertexShader: SURFACE_DATA_POINT_VERTEX_SHADER,
        fragmentShader: SURFACE_DATA_POINT_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uRealTime: { value: 0 },
          uChurnSpeed: { value: 1.0 },
          uNoiseScale: { value: noiseScale },
          uSeedOffset: { value: seedOffset },
          uDisplaceAmp: { value: baseDisplace },
          uTearThreshold: { value: tearThreshold },
          uPixelRatio: { value: pixelRatio },
          uTreble: { value: 0 },
          uColor: { value: CYAN },
          uGlowStrength: { value: this.params.surfaceDataGlowStrength },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const dataPoints = new THREE.Points(ptsGeom, ptsMat);
      dataPoints.frustumCulled = false;
      dataPoints.visible = LAYER_VISIBILITY.surfaceData;
      group.add(dataPoints);

      const ticksData = buildSurfaceDataTicks(SURFACE_DATA_TICKS_PER_SHELL, radius);
      const ticksGeom = new THREE.BufferGeometry();
      ticksGeom.setAttribute("position", new THREE.BufferAttribute(ticksData.positions, 3));
      ticksGeom.setAttribute("aDir", new THREE.BufferAttribute(ticksData.dirs, 3));
      ticksGeom.setAttribute("aRadialOffset", new THREE.BufferAttribute(ticksData.radialOffsets, 1));
      ticksGeom.setAttribute("aSeed", new THREE.BufferAttribute(ticksData.seeds, 1));

      const ticksMat = new THREE.ShaderMaterial({
        vertexShader: SURFACE_DATA_TICK_VERTEX_SHADER,
        fragmentShader: SURFACE_DATA_TICK_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uRealTime: { value: 0 },
          uChurnSpeed: { value: 1.0 },
          uNoiseScale: { value: noiseScale },
          uSeedOffset: { value: seedOffset },
          uDisplaceAmp: { value: baseDisplace },
          uTearThreshold: { value: tearThreshold },
          uDeepColor: { value: DEEP_CYAN },
          uColor: { value: CYAN },
          uGlowStrength: { value: this.params.surfaceDataGlowStrength },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const dataTicks = new THREE.LineSegments(ticksGeom, ticksMat);
      dataTicks.frustumCulled = false;
      dataTicks.visible = LAYER_VISIBILITY.surfaceData;
      group.add(dataTicks);

      this.membranes.push({
        index: i,
        group,
        mesh,
        material: mat,
        dataPoints,
        dataPointsMaterial: ptsMat,
        dataTicks,
        dataTicksMaterial: ticksMat,
        axis: new THREE.Vector3(...SHELL_AXES[i]).normalize(),
        baseOpacity,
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
        uIntensity: { value: this.params.coreBrightness },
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
        uIntensity: { value: this.params.coreBrightness },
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
        uBaseOpacity: { value: this.params.filamentBrightness },
        uGlowStrength: { value: this.params.filamentGlowStrength },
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
    const dpr = Math.min(window.devicePixelRatio, 2);

    this.camera.aspect = aspect;

    if (HOLOGRAM_MODE === "neural") {
      const zDist = aspect < 1.05 ? 4.85 / Math.max(0.45, aspect * 0.95) : 4.85;
      this.camera.position.set(0, 0.04, zDist);
      this.camera.lookAt(0, -0.02, 0);
    }

    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, true);
    this.composer.setSize(w, h);
    this.postPass.uniforms.uResolution.value.set(w * dpr, h * dpr);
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

    const sim = this.params.simulateSpeaking;
    const tgtBass = sim ? 0.42 + 0.32 * Math.max(0, Math.sin(t * 7.3) * Math.cos(t * 3.1)) : this.targetLevels.bass;
    const tgtMid = sim ? 0.38 + 0.25 * Math.sin(t * 9.1) : this.targetLevels.mid;
    const tgtTreble = sim ? 0.3 + 0.28 * Math.abs(Math.sin(t * 13.7)) : this.targetLevels.treble;
    const tgtAmp = sim ? 0.45 + 0.35 * Math.abs(Math.sin(t * 6.4) * Math.cos(t * 2.3)) : this.targetLevels.amplitude;
    const tgtSpeak = sim ? 1 : this.targetSpeaking;

    const lerpSpeed = Math.min(1, 10 * dt);
    this.levels.bass += (tgtBass - this.levels.bass) * lerpSpeed;
    this.levels.mid += (tgtMid - this.levels.mid) * lerpSpeed;
    this.levels.treble += (tgtTreble - this.levels.treble) * lerpSpeed;
    this.levels.amplitude += (tgtAmp - this.levels.amplitude) * lerpSpeed;

    // Smooth ~0.4s cubic ease-in-out transition between idle and speaking states
    const speakStep = dt / 0.4;
    this.speakingProgress =
      tgtSpeak > 0.5
        ? Math.min(1, this.speakingProgress + speakStep)
        : Math.max(0, this.speakingProgress - speakStep);
    this.speaking =
      this.speakingProgress * this.speakingProgress * (3 - 2 * this.speakingProgress);

    this.postPass.uniforms.uTime.value = t;
    this.postPass.uniforms.uSpeaking.value = this.speaking;

    if (HOLOGRAM_MODE === "neural") {
      this.tickNeural(dt, t);
    } else {
      this.tickHumanoid(t);
    }

    this.composer.render();
  }

  private tickNeural(dt: number, t: number) {
    const p = this.params;
    const speakDrive = this.speaking * p.speakingIntensityMultiplier;
    const amp = this.levels.amplitude * speakDrive;
    const treble = this.levels.treble * speakDrive;

    const idleBreath = 0.5 + 0.5 * Math.sin(t * 0.9);
    const idleScale = p.idleIntensityMultiplier;

    // 1. Halo specks
    if (this.haloMaterial) {
      const hu = this.haloMaterial.uniforms;
      hu.uTime.value = t;
      hu.uTreble.value = treble;
      hu.uAmp.value = this.levels.amplitude;
      hu.uSpeaking.value = this.speaking;
    }

    // 2. Membrane shells + synced surface data points & vector ticks
    const churnRate =
      p.membraneChurnSpeed *
      idleScale *
      (1.0 + this.speaking * (p.speakingMembraneChurnMultiplier - 1.0) * (0.45 + 0.85 * this.levels.amplitude));
    this.membranePhase += dt * churnRate;

    const shellRotSpeeds = [p.shell1RotSpeed, p.shell2RotSpeed, p.shell3RotSpeed];
    const effectiveOuterDisplacement = THREE.MathUtils.lerp(
      p.outerDisplacement,
      p.outerDisplacementSpeaking,
      this.speaking
    );

    for (const m of this.membranes) {
      const rotSpeed = shellRotSpeeds[m.index];
      const rotBoost = 1.0 + this.speaking * (0.55 + 0.85 * this.levels.amplitude);
      m.group.rotateOnAxis(m.axis, dt * rotSpeed * p.globalRotationSpeed * rotBoost);

      const baseDisplace = effectiveOuterDisplacement * SHELL_DISPLACE_SCALES[m.index];
      const dispAmp = baseDisplace * (1.0 + 0.06 * idleBreath + p.speakingMembraneDisplaceBoost * amp);

      const mu = m.material.uniforms;
      mu.uTime.value = this.membranePhase;
      mu.uDisplaceAmp.value = dispAmp;
      mu.uOpacity.value = m.baseOpacity * idleScale * (0.94 + 0.06 * idleBreath + 0.25 * amp);

      const pu = m.dataPointsMaterial.uniforms;
      pu.uTime.value = this.membranePhase;
      pu.uRealTime.value = t;
      pu.uDisplaceAmp.value = dispAmp;
      pu.uTreble.value = treble;

      const tu = m.dataTicksMaterial.uniforms;
      tu.uTime.value = this.membranePhase;
      tu.uRealTime.value = t;
      tu.uDisplaceAmp.value = dispAmp;
    }

    // 3A. White-hot core + tight cyan aura
    const coreScale =
      p.coreSize *
      (1.0 + 0.08 * idleBreath + this.speaking * (0.28 + p.speakingCoreScaleBoost * this.levels.amplitude));
    const coreEnergy =
      p.coreBrightness *
      idleScale *
      (0.85 + 0.15 * idleBreath + this.speaking * (0.35 + p.speakingCoreGlowBoost * this.levels.amplitude));

    if (this.innerCoreMesh && this.innerCoreMaterial) {
      this.innerCoreMesh.scale.setScalar(coreScale);
      this.innerCoreMaterial.uniforms.uIntensity.value = coreEnergy;
    }
    if (this.coronaMesh && this.coronaMaterial) {
      this.coronaMesh.scale.setScalar(
        p.coreSize * (1.0 + 0.1 * idleBreath + this.speaking * (0.35 + 1.15 * this.levels.amplitude))
      );
      this.coronaMaterial.uniforms.uIntensity.value = coreEnergy * 0.82;
    }

    // 3B. Internal filaments + outward pulses
    const pulseRate =
      p.filamentPulseSpeed *
      (0.45 * idleScale +
        this.speaking * p.speakingPulseSpeedMultiplier * (0.35 + 0.9 * this.levels.bass + 0.35 * this.levels.amplitude));
    this.pulsePhase += dt * pulseRate;

    if (this.filamentMaterial) {
      const fu = this.filamentMaterial.uniforms;
      fu.uTime.value = t;
      fu.uAmp.value = this.levels.amplitude;
      fu.uSpeaking.value = this.speaking;
      fu.uPulsePhase.value = this.pulsePhase;
      fu.uPulseIntensity.value =
        (0.62 + 0.14 * idleBreath) * idleScale +
        this.speaking * p.speakingPulseGlowBoost * (0.3 + 0.95 * this.levels.bass + 0.4 * this.levels.amplitude);
      fu.uBaseOpacity.value = p.filamentBrightness * idleScale + 0.22 * amp;
    }

    // 4. Jagged electric arcs
    const arcDrive =
      0.55 * idleScale +
      this.speaking * p.speakingArcRateMultiplier * (0.35 + 1.1 * this.levels.bass + 0.4 * this.levels.amplitude);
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
    this.rig.rotation.y += dt * 0.038 * p.globalRotationSpeed;
    this.rig.rotation.x = Math.sin(t * 0.13) * 0.06;
    this.rig.position.set(0, p.verticalOffset + Math.sin(t * 0.35) * 0.018, 0);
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
    this.humanoidLineMaterial.opacity = 0.22 + 0.35 * turbAmount + 0.25 * this.speaking * this.levels.amplitude;

    this.rig.rotation.y = Math.sin(t * 0.09) * 0.35 + t * 0.04;
    this.rig.position.y = Math.sin(t * 0.35) * 0.015;
  }

  dispose() {
    this.disposed = true;
    if (this.gui) {
      this.gui.destroy();
      this.gui = null;
    }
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
    this.postPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
