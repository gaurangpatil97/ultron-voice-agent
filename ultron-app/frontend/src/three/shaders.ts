import { NOISE_GLSL } from "./noiseGlsl";

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uMid;
  uniform float uTreble;
  uniform float uAmp;
  uniform float uSpeaking;
  uniform float uPixelRatio;

  attribute vec3 aTarget;
  attribute vec3 aSpawn;
  attribute float aSeed;

  varying float vGlow;

  ${NOISE_GLSL}

  void main() {
    // Baseline idle motion: the structure is never fully "solid" -- always
    // gently reconstructing itself, even in silence.
    float idleTurb = 0.16 + 0.09 * sin(uTime * 0.15 + aSeed * 6.2831);

    // Speech-driven turbulence: bass/amplitude push large slow displacement,
    // treble adds fast fine jitter -- so louder, brighter moments read as
    // more energetic reconstruction, not just a louder speaker icon.
    float speechTurb = uSpeaking * (0.55 * uAmp + 0.35 * uBass + 0.25 * uTreble);
    float turbAmount = idleTurb + speechTurb;

    vec3 flowA = curlNoise(aTarget * 0.9 + vec3(0.0, 0.0, uTime * 0.22 + aSeed * 10.0));
    vec3 flowB = curlNoise(aTarget * 2.4 + vec3(uTime * 0.55, aSeed * 4.0, 0.0));

    // Per-particle disassembly: as turbulence rises, a growing FRACTION of
    // particles (selected by their fixed random seed, not all of them at
    // once) detach toward their fragment position -- reads as fragmentation
    // and reassembly rather than uniform shaking. Kept rare at idle so the
    // silhouette reads clearly as a standing figure at rest.
    float disassembleChance = smoothstep(0.32, 1.1, turbAmount);
    float disassembled = step(aSeed, disassembleChance);

    vec3 base = mix(aTarget, aSpawn, disassembled * 0.75);
    vec3 displaced = base
      + flowA * (0.018 + 0.32 * turbAmount)
      + flowB * (0.009 + 0.14 * turbAmount);

    vGlow = 0.35 + 0.65 * turbAmount + 0.55 * uAmp * uSpeaking;

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    float size = (0.7 + 1.1 * aSeed) * (1.0 + 0.6 * uAmp * uSpeaking + 0.3 * turbAmount);
    gl_PointSize = size * uPixelRatio * (9.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  varying float vGlow;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    float core = smoothstep(1.0, 0.0, d);
    float alpha = core * core;
    vec3 color = uColor * (0.55 + vGlow);
    gl_FragColor = vec4(color * alpha, alpha * (0.55 + 0.45 * vGlow));
  }
`;

export const CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const CORE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 2.2);
    float glow = 0.35 + fresnel * 1.4;
    gl_FragColor = vec4(uColor * glow * uIntensity, glow * uIntensity);
  }
`;
