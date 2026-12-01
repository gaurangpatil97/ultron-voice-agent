import { NOISE_GLSL } from "./noiseGlsl";

/* ============================================================================
 * NEURAL CORE SHADERS (Default Mode)
 * ============================================================================ */

/**
 * Layer 1: Sparse, Faint Outer Halo Dots
 * Drifts slowly via curl noise; stays faint/small at idle and shimmers on treble.
 */
export const HALO_VERTEX_SHADER = /* glsl */ `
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
  varying float vTwinkle;

  ${NOISE_GLSL}

  void main() {
    float t = uTime * uDriftSpeed;

    vec3 flowSlow = curlNoise(aBase * 0.85 + vec3(0.0, t * 0.32, aSeed * 7.3));
    vec3 flowFine = curlNoise(aBase * 2.1 + vec3(t * 0.55, aSeed * 3.1, 0.0));

    float driftAmp = mix(0.05, 0.14, aLayerBand) * (1.0 + 0.45 * uAmp * uSpeaking);
    vec3 displaced = aBase + flowSlow * driftAmp + flowFine * (driftAmp * 0.35);

    // Treble-driven twinkle: subtle at idle, lively sparkle on high frequencies
    float shimmerWave = 0.5 + 0.5 * sin(uTime * (2.6 + 18.0 * uTreble) + aSeed * 62.8318);
    float spark = pow(shimmerWave, mix(5.0, 1.6, clamp(uTreble * 1.8, 0.0, 1.0)));
    vTwinkle = spark * (0.2 + 1.4 * uTreble);

    // Keep dots faint so they never wash out or trigger bloom
    vAlpha = mix(0.24, 0.13, aLayerBand) * (0.45 + 0.95 * vTwinkle);

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    float baseSize = mix(0.55, 1.05, fract(aSeed * 13.7));
    float size = baseSize * (1.0 + 0.55 * uTreble * spark);
    gl_PointSize = size * uPixelRatio * (5.2 / max(-mvPosition.z, 0.5));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const HALO_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uGlowStrength;

  varying float vAlpha;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float crispDot = pow(1.0 - d, 2.6);
    float a = clamp(crispDot * vAlpha * uGlowStrength, 0.0, 0.48);
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/**
 * Layer 2: Wispy, Torn Translucent Membrane Shells
 * Higher-frequency irregular folds + fragment discard holes so shells are
 * broken, airy wisps of pure cyan creases -- faces stay invisible and dark.
 */
export const MEMBRANE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uNoiseScale;
  uniform float uDisplaceAmp;
  uniform float uChurnSpeed;
  uniform float uSeedOffset;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vSampleDir;
  varying float vCrease;

  ${NOISE_GLSL}

  float membraneHeight(vec3 dir, float t) {
    vec3 warp = curlNoise(dir * 1.9 + vec3(uSeedOffset, t * 0.28, 0.0)) * 0.24;
    vec3 p = (dir + warp) * uNoiseScale + vec3(uSeedOffset, t * 0.45, -t * 0.33);
    float ridges = ridgeFbm(p);
    float detail = valueNoise(p * 2.35 - vec3(t * 0.5));
    return (ridges - 0.38) * 0.85 + detail * 0.22;
  }

  vec3 displacedPoint(vec3 dir, float baseRadius, float t, out float hOut) {
    float h = membraneHeight(dir, t);
    hOut = h;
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
    vec3 dirU = normalize(dir + tanU * eps);
    vec3 dirV = normalize(dir + tanV * eps);

    float h0;
    float hU;
    float hV;
    vec3 p0 = displacedPoint(dir, baseRadius, t, h0);
    vec3 pU = displacedPoint(dirU, baseRadius, t, hU);
    vec3 pV = displacedPoint(dirV, baseRadius, t, hV);

    vec3 perturbedNormal = normalize(cross(pU - p0, pV - p0));
    if (dot(perturbedNormal, dir) < 0.0) {
      perturbedNormal = -perturbedNormal;
    }

    float slope = length(vec2(hU - h0, hV - h0)) / eps;
    vCrease = clamp(smoothstep(0.9, 3.6, slope), 0.0, 1.0);
    vSampleDir = dir;

    vec4 mvPosition = modelViewMatrix * vec4(p0, 1.0);
    vNormalView = normalize(normalMatrix * perturbedNormal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const MEMBRANE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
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
  varying float vCrease;

  ${NOISE_GLSL}

  void main() {
    float t = uTime * uChurnSpeed;
    vec3 dir = normalize(vSampleDir);

    // Break closed shell into irregular, torn wispy patches with large holes
    vec3 tearCoord = dir * (uNoiseScale * 1.15) + vec3(uSeedOffset, -t * 0.22, t * 0.17);
    vec3 warp = curlNoise(tearCoord * 0.9) * 0.30;
    float patchVal = fbm(tearCoord + warp);
    if (patchVal < uTearThreshold) discard;

    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);

    // Razor-thin silhouette rim only (steep exponent -> zero broad surface wash)
    float ndotv = abs(dot(N, V));
    float thinRim = pow(clamp(1.0 - ndotv, 0.0, 1.0), uFresnelPower);

    // High-frequency per-pixel wispy fold veins (zero-crossing creases only, never broad flanks)
    vec3 foldCoord = (dir + warp * 0.65) * (uNoiseScale * 2.4) + vec3(t * 0.28, uSeedOffset, -t * 0.19);
    float primaryCrease = pow(clamp(1.0 - abs(valueNoise(foldCoord)), 0.0, 1.0), 12.0);
    float secondaryCrease = pow(clamp(1.0 - abs(valueNoise(foldCoord * 2.15 + 4.7)), 0.0, 1.0), 14.0) * 0.65;
    float thinFold = max(primaryCrease, secondaryCrease);

    // Crisp hairline along the torn hole boundary
    float tearHairline = pow(1.0 - smoothstep(uTearThreshold, uTearThreshold + 0.042, patchVal), 3.5);

    // Faces between thin lines are completely invisible (0 base fill)
    float lineEnergy = max(max(thinFold, tearHairline * 0.6), thinRim * 0.85);

    float intensity = lineEnergy * (uOpacity * 1.25) * uGlowStrength;
    if (intensity < 0.03) discard;

    // Strictly cyan (#0b4c68 -> #5ce1ff), capped below BLOOM_THRESHOLD so shells never bloom white
    float capped = min(intensity, 0.62);
    vec3 col = mix(uDeepColor, uColor, clamp(lineEnergy * 1.25, 0.0, 1.0));

    gl_FragColor = vec4(col * capped, capped);
  }
`;

/**
 * Layer 3A: Tight White-Hot Central Nucleus + Subtle Cyan Corona
 */
export const NEURAL_CORE_VERTEX_SHADER = /* glsl */ `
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
  precision mediump float;
  uniform vec3 uColor;
  uniform vec3 uHotColor;
  uniform float uIntensity;
  uniform float uIsCorona;

  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndotv = max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
    if (uIsCorona > 0.5) {
      // Tight cyan-only radial aura (never white, steep falloff)
      float falloff = pow(ndotv, 4.8);
      float a = falloff * uIntensity * 0.34;
      gl_FragColor = vec4(uColor * a, clamp(a, 0.0, 1.0));
    } else {
      // Pinpoint white-hot center that triggers a tight bloom star
      float centerHot = pow(ndotv, 1.8);
      vec3 col = mix(uColor, uHotColor, clamp(0.35 + centerHot * 0.65, 0.0, 1.0));
      float energy = (0.65 + centerHot * 0.95) * uIntensity;
      gl_FragColor = vec4(col * energy, 1.0);
    }
  }
`;

/**
 * Layer 3B: Primary Visible Structure -- Branching Cyan Filaments + Outward Pulses
 */
export const FILAMENT_VERTEX_SHADER = /* glsl */ `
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

    vec3 sway = curlNoise(position * 2.4 + vec3(uTime * 0.24, aBranchId * 11.0, 0.0));
    float swayAmp = aPathDist * (0.018 + 0.038 * uAmp * uSpeaking);
    vec3 displaced = position + sway * swayAmp;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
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
    // Bold trunks near core, delicate outer dendrites
    float depthFade = mix(1.0, 0.42, clamp(vDepth * 0.34, 0.0, 1.0));
    float coreStem = pow(max(0.0, 1.0 - vPathDist), 3.2) * 0.45;

    // Sharp outward-travelling synaptic pulses
    float waveA = fract(uPulsePhase - vPathDist * 1.05 + vBranchId * 5.13);
    float waveB = fract(uPulsePhase * 0.63 - vPathDist * 1.05 + fract(vBranchId * 17.37));

    float pulseA = exp(-pow((1.0 - waveA) * 11.5, 2.0));
    float pulseB = exp(-pow((1.0 - waveB) * 13.5, 2.0)) * 0.7;
    float pulsePeak = max(pulseA, pulseB);
    float pulse = (pulseA + pulseB) * uPulseIntensity * (1.0 - 0.2 * vPathDist);

    // Base filaments stay crisp cyan; only high pulse peaks cross into white + bloom
    float energy = (uBaseOpacity * depthFade + coreStem + pulse) * uGlowStrength;
    float whiteMix = clamp(pow(pulsePeak, 2.5) * uPulseIntensity * 0.75, 0.0, 0.9);
    vec3 col = mix(uColor, uHotColor, whiteMix);

    gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
  }
`;

/* ============================================================================
 * HUMANOID SHADERS (Retained for HOLOGRAM_MODE = "humanoid")
 * ============================================================================ */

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
