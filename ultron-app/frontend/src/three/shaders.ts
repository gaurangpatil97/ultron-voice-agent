import { NOISE_GLSL } from "./noiseGlsl";

/* ============================================================================
 * NEURAL CORE SHADERS (Default Mode)
 * Note: Every vertex and fragment shader explicitly declares `precision highp float;`
 * so shared uniforms (uTime, uChurnSpeed, uNoiseScale, uSeedOffset, etc.) and
 * varyings match across stages on strict ANGLE/WebGL linkers, and 3D hash noise
 * retains full floating-point precision.
 * ============================================================================ */

/**
 * Layer 1: Sparse, Faint Outer Halo Specks
 */
export const HALO_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uDriftSpeed;
  uniform float uTreble;
  uniform float uAmp;
  uniform float uSpeaking;
  uniform float uPixelRatio;

  attribute vec3 aBase;
  attribute float aSeed;
  attribute float aLayerBand;

  varying float vAlpha;

  ${NOISE_GLSL}

  void main() {
    float t = uTime * uDriftSpeed;

    vec3 flowSlow = curlNoise(aBase * 0.85 + vec3(0.0, t * 0.32, aSeed * 7.3));
    vec3 flowFine = curlNoise(aBase * 2.1 + vec3(t * 0.55, aSeed * 3.1, 0.0));

    float driftAmp = mix(0.05, 0.13, aLayerBand) * (1.0 + 0.45 * uAmp * uSpeaking);
    vec3 displaced = aBase + flowSlow * driftAmp + flowFine * (driftAmp * 0.35);

    // Treble-driven twinkle: faint specks at idle, crisp sparkle on high frequencies
    float shimmerWave = 0.5 + 0.5 * sin(uTime * (2.0 + 16.0 * uTreble) + aSeed * 62.8318);
    float spark = pow(shimmerWave, mix(3.8, 1.5, clamp(uTreble * 1.8, 0.0, 1.0)));
    float twinkle = spark * (0.35 + 1.45 * uTreble);

    vAlpha = mix(0.36, 0.20, aLayerBand) * (0.62 + 0.85 * twinkle);

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    float baseSize = mix(0.75, 1.35, fract(aSeed * 13.7));
    float size = baseSize * (1.0 + 0.6 * uTreble * spark);
    gl_PointSize = size * uPixelRatio * (5.4 / max(-mvPosition.z, 0.5));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const HALO_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform float uGlowStrength;

  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float crispDot = pow(1.0 - d, 2.4);
    float alpha = clamp(crispDot * vAlpha * uGlowStrength, 0.0, 0.45);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Layer 2: Torn, Crumpled Spherical Membrane Shells
 * Defines the outer spherical "digital brain" silhouette with thin glowing
 * cyan crease lines and irregular torn holes -- flat faces discard so the
 * interior stays dark and high-contrast.
 */
export const MEMBRANE_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uDisplaceAmp;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vSampleDir;

  ${NOISE_GLSL}

  float membraneHeight(vec3 dir, float t) {
    vec3 warp = curlNoise(dir * 1.15 + vec3(uSeedOffset, t * 0.22, 0.0)) * 0.26;
    vec3 p = (dir + warp) * uNoiseScale + vec3(uSeedOffset, t * 0.34, -t * 0.25);
    float ridges = ridgeFbm(p);
    float lobes = fbm(p * 0.65 - vec3(t * 0.2));
    // Broad, irregular crumpled sheets that jut outward raggedly
    return (ridges - 0.30) * 1.05 + lobes * 0.42;
  }

  vec3 displacedPoint(vec3 dir, float baseRadius, float t) {
    float h = membraneHeight(dir, t);
    return dir * (baseRadius + h * uDisplaceAmp);
  }

  void main() {
    float baseRadius = length(position);
    vec3 dir = normalize(position);
    float t = uTime * uChurnSpeed;

    vec3 helper = abs(dir.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tanU = normalize(cross(dir, helper));
    vec3 tanV = cross(dir, tanU);

    float eps = 0.022;
    vec3 p0 = displacedPoint(dir, baseRadius, t);
    vec3 pU = displacedPoint(normalize(dir + tanU * eps), baseRadius, t);
    vec3 pV = displacedPoint(normalize(dir + tanV * eps), baseRadius, t);

    vec3 perturbedNormal = normalize(cross(pU - p0, pV - p0));
    if (dot(perturbedNormal, dir) < 0.0) {
      perturbedNormal = -perturbedNormal;
    }

    vSampleDir = dir;

    vec4 mvPosition = modelViewMatrix * vec4(p0, 1.0);
    vNormalView = normalize(normalMatrix * perturbedNormal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const MEMBRANE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uTearThreshold;
  uniform vec3 uDeepColor;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uFresnelPower;
  uniform float uGlowStrength;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vSampleDir;

  ${NOISE_GLSL}

  void main() {
    float t = uTime * uChurnSpeed;
    vec3 dir = normalize(vSampleDir);
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);

    float ndotv = abs(dot(N, V));
    float grazing = clamp(1.0 - ndotv, 0.0, 1.0);

    // Low-frequency domain-warped tear field: tears away half or more of each
    // shell (including the outer perimeter) into large ragged sheets with wide gaps
    vec3 tearCoord = dir * (uNoiseScale * 0.92) + vec3(uSeedOffset, -t * 0.18, t * 0.14);
    vec3 warp = curlNoise(tearCoord * 0.75) * 0.24;
    float patchVal = fbm(tearCoord + warp) + pow(grazing, 4.0) * 0.025;
    if (patchVal < uTearThreshold) discard;

    // Sharp, thin grazing edge along crumpled sheet silhouettes
    float thinRim = pow(grazing, uFresnelPower);

    // Bigger, fewer crumpled sheet folds: low spatial frequency + steep exponent
    // so creases stay razor-thin and sharp with dark empty faces between them
    vec3 foldCoord = (dir + warp * 0.35) * (uNoiseScale * 1.05) + vec3(t * 0.20, uSeedOffset, -t * 0.15);
    float primaryCrease = pow(clamp(1.0 - abs(valueNoise(foldCoord)), 0.0, 1.0), 16.0);
    float secondaryCrease = pow(clamp(1.0 - abs(valueNoise(foldCoord * 1.7 + 4.7)), 0.0, 1.0), 20.0) * 0.45;
    float thinFold = max(primaryCrease, secondaryCrease);

    // Sharp, bright cyan hairline tracing the ragged torn edges
    float tearHairline = pow(1.0 - smoothstep(uTearThreshold, uTearThreshold + 0.032, patchVal), 2.8);

    // Zero base face fill: only sharp creases, ragged tear edges, and thin rims glow
    float lineEnergy = max(max(thinFold * 1.05, tearHairline * 0.92), thinRim * 0.92);

    float alpha = lineEnergy * uOpacity * uGlowStrength;
    if (alpha < 0.025) discard;

    // Cap below BLOOM_THRESHOLD so stacked membrane lines stay crisp cyan, never milky white
    alpha = min(alpha, 0.62);
    vec3 col = mix(uDeepColor, uColor, clamp(lineEnergy * 1.25, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Layer 3A: White-Hot Central Nucleus + Tight Cyan Corona
 */
export const NEURAL_CORE_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const NEURAL_CORE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform vec3 uHotColor;
  uniform float uIntensity;
  uniform float uIsCorona;

  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndotv = max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
    if (uIsCorona > 0.5) {
      float falloff = pow(ndotv, 4.8);
      float alpha = clamp(falloff * uIntensity * 0.30, 0.0, 0.65);
      gl_FragColor = vec4(uColor, alpha);
    } else {
      float centerHot = pow(ndotv, 1.6);
      vec3 col = mix(uColor, uHotColor, clamp(0.4 + centerHot * 0.6, 0.0, 1.0));
      float hdr = (0.75 + centerHot * 0.95) * uIntensity;
      gl_FragColor = vec4(col * hdr, 1.0);
    }
  }
`;

/**
 * Layer 3B: Internal Neural Filaments + Outward Travelling Pulses
 */
export const FILAMENT_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uAmp;
  uniform float uSpeaking;

  attribute float aPathDist;
  attribute float aBranchId;
  attribute float aDepth;

  varying float vPathDist;
  varying float vBranchId;
  varying float vDepth;

  ${NOISE_GLSL}

  void main() {
    vPathDist = aPathDist;
    vBranchId = aBranchId;
    vDepth = aDepth;

    vec3 sway = curlNoise(position * 2.5 + vec3(uTime * 0.24, aBranchId * 11.0, 0.0));
    float swayAmp = aPathDist * (0.016 + 0.034 * uAmp * uSpeaking);
    vec3 displaced = position + sway * swayAmp;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform vec3 uHotColor;
  uniform float uPulsePhase;
  uniform float uPulseIntensity;
  uniform float uBaseOpacity;
  uniform float uGlowStrength;

  varying float vPathDist;
  varying float vBranchId;
  varying float vDepth;

  void main() {
    float depthFade = mix(1.0, 0.45, clamp(vDepth * 0.45, 0.0, 1.0));
    float coreStem = pow(max(0.0, 1.0 - vPathDist), 3.2) * 0.35;

    float waveA = fract(uPulsePhase - vPathDist * 1.05 + vBranchId * 5.13);
    float waveB = fract(uPulsePhase * 0.63 - vPathDist * 1.05 + fract(vBranchId * 17.37));

    float pulseA = exp(-pow((1.0 - waveA) * 11.5, 2.0));
    float pulseB = exp(-pow((1.0 - waveB) * 13.5, 2.0)) * 0.68;
    float pulsePeak = max(pulseA, pulseB);
    float pulse = (pulseA + pulseB) * uPulseIntensity * (1.0 - 0.2 * vPathDist);

    float baseAlpha = clamp((uBaseOpacity * depthFade + coreStem) * uGlowStrength, 0.0, 0.55);
    float hdrPulse = pulse * uGlowStrength;
    float whiteMix = clamp(pow(pulsePeak, 2.4) * uPulseIntensity * 0.72, 0.0, 0.88);
    vec3 col = mix(uColor, uHotColor, whiteMix);

    // Base wiring stays subtle non-blooming cyan; outward pulse peaks push HDR to bloom
    float totalEnergy = baseAlpha + hdrPulse;
    gl_FragColor = vec4(col * max(1.0, totalEnergy), clamp(totalEnergy, 0.0, 1.0));
  }
`;

/* ============================================================================
 * HUMANOID SHADERS (Retained for HOLOGRAM_MODE = "humanoid")
 * ============================================================================ */

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
  precision highp float;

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
    float idleTurb = 0.16 + 0.09 * sin(uTime * 0.15 + aSeed * 6.2831);
    float speechTurb = uSpeaking * (0.55 * uAmp + 0.35 * uBass + 0.25 * uTreble);
    float turbAmount = idleTurb + speechTurb;

    vec3 flowA = curlNoise(aTarget * 0.9 + vec3(0.0, 0.0, uTime * 0.22 + aSeed * 10.0));
    vec3 flowB = curlNoise(aTarget * 2.4 + vec3(uTime * 0.55, aSeed * 4.0, 0.0));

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
  precision highp float;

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
  precision highp float;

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
  precision highp float;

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
