import { NOISE_GLSL } from "./noiseGlsl";

/* ============================================================================
 * SHARED MEMBRANE SURFACE FIELD
 * Used by the membrane shells AND the surface-sampled fine data points/ticks
 * so all three lock onto and drift with the exact same 3D crumpled folds.
 * ============================================================================ */

const MEMBRANE_FIELD_GLSL = /* glsl */ `
  ${NOISE_GLSL}

  float evalMembraneHeight(vec3 dir, float noiseScale, float seedOffset, float t) {
    vec3 warp = curlNoise(dir * 1.15 + vec3(seedOffset, t * 0.22, 0.0)) * 0.26;
    vec3 p = (dir + warp) * noiseScale + vec3(seedOffset, t * 0.34, -t * 0.25);
    float ridges = ridgeFbm(p);
    float lobes = fbm(p * 0.65 - vec3(t * 0.2));
    return (ridges - 0.30) * 1.05 + lobes * 0.42;
  }

  float evalMembraneTear(vec3 dir, float noiseScale, float seedOffset, float t, out vec3 outWarp) {
    vec3 tearCoord = dir * (noiseScale * 0.92) + vec3(seedOffset, -t * 0.18, t * 0.14);
    outWarp = curlNoise(tearCoord * 0.75) * 0.24;
    return fbm(tearCoord + outWarp);
  }
`;

/* ============================================================================
 * NEURAL CORE SHADERS (Default Mode)
 * Every stage explicitly declares `precision highp float;`.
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
 * Layer 2A: Holographic Membrane Sheets (Matte Translucent Fill + Line-Work Hierarchy)
 * Brightness hierarchy:
 *   torn edges & sharp creases (bright cyan) > sparse iso-contours (dimmer cyan) > flat matte sheet fill (~10-14% deep cyan-blue)
 * Zero fresnel/glossy/specular surface shading.
 */
export const MEMBRANE_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uDisplaceAmp;

  varying vec3 vSampleDir;
  varying float vHeight;

  ${MEMBRANE_FIELD_GLSL}

  void main() {
    float baseRadius = length(position);
    vec3 dir = normalize(position);
    float t = uTime * uChurnSpeed;

    float h = evalMembraneHeight(dir, uNoiseScale, uSeedOffset, t);
    vec3 displaced = dir * (baseRadius + h * uDisplaceAmp);

    vSampleDir = dir;
    vHeight = h;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const MEMBRANE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uTearThreshold;
  uniform float uFillOpacity;
  uniform float uContourSpacing;
  uniform float uContourBrightness;
  uniform float uEdgeBrightness;
  uniform vec3 uDeepColor;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uGlowStrength;

  varying vec3 vSampleDir;
  varying float vHeight;

  ${MEMBRANE_FIELD_GLSL}

  void main() {
    float t = uTime * uChurnSpeed;
    vec3 dir = normalize(vSampleDir);

    vec3 warp;
    float patchVal = evalMembraneTear(dir, uNoiseScale, uSeedOffset, t, warp);

    // Sparse topographic iso-contour field wrapped over the 3D crumpled sheet
    float topoField = vHeight + 0.14 * valueNoise((dir + warp * 0.35) * (uNoiseScale * 1.4) + vec3(uSeedOffset));
    float contourScaled = topoField * uContourSpacing;
    float majorScaled = contourScaled * 0.3333; // every 3rd contour slightly stronger

    // Sharp fold-crease zero-crossing field
    vec3 foldCoord = (dir + warp * 0.35) * (uNoiseScale * 1.05) + vec3(t * 0.20, uSeedOffset, -t * 0.15);
    float creaseField = valueNoise(foldCoord);

    // Evaluate all screen-space derivatives in uniform control flow BEFORE discard
    float patchFw = max(fwidth(patchVal), 1e-4);
    float contourFw = max(fwidth(contourScaled), 1e-4);
    float majorFw = max(fwidth(majorScaled), 1e-4);
    float creaseFw = max(fwidth(creaseField), 1e-4);

    if (patchVal < uTearThreshold) discard;

    // 1. Sparser, dimmer topographic contours (~1.05px minor, ~1.25px index)
    float minorDist = abs(fract(contourScaled - 0.5) - 0.5) / contourFw;
    float majorDist = abs(fract(majorScaled - 0.5) - 0.5) / majorFw;
    float dashMask = 0.65 + 0.35 * smoothstep(-0.2, 0.35, valueNoise(dir * 16.0 + vec3(uSeedOffset * 3.1)));
    float minorContour = (1.0 - smoothstep(0.0, 1.08, minorDist)) * 0.55 * dashMask;
    float majorContour = (1.0 - smoothstep(0.0, 1.28, majorDist)) * 1.0;
    float contourContrib = max(minorContour, majorContour) * uContourBrightness;

    // 2. Bright thin lines along sharp fold creases & ragged torn edges
    float creaseDist = abs(creaseField) / creaseFw;
    float creaseLine = (1.0 - smoothstep(0.0, 1.38, creaseDist)) * 0.85;

    float tearDist = (patchVal - uTearThreshold) / patchFw;
    float tearEdgeLine = (1.0 - smoothstep(0.0, 1.65, tearDist)) * 1.0;
    float edgeContrib = max(creaseLine, tearEdgeLine) * uEdgeBrightness;

    // 3. Flat matte translucent sheet fill (no normal/view gloss!) + line hierarchy
    float lineContrib = max(contourContrib, edgeContrib);
    float rawAlpha = (uFillOpacity + lineContrib) * uOpacity * uGlowStrength;
    if (rawAlpha < 0.008) discard;

    // Cap below BLOOM_THRESHOLD so sheets and lines stay crisp cyan/blue, never milky white
    float alpha = min(rawAlpha, 0.64);
    float colorMix = clamp(0.22 + (contourContrib * 0.55) + (edgeContrib * 0.95), 0.0, 1.0);
    vec3 col = mix(uDeepColor, uColor, colorMix);

    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Layer 2B: Surface-Bound Fine Data Points & Short Vector Line Fragments
 */
export const SURFACE_DATA_POINT_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uRealTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uDisplaceAmp;
  uniform float uTearThreshold;
  uniform float uPixelRatio;
  uniform float uTreble;

  attribute vec3 aDir;
  attribute float aRadialOffset;
  attribute float aSeed;

  varying float vAlpha;

  ${MEMBRANE_FIELD_GLSL}

  void main() {
    float baseRadius = length(position);
    vec3 dir = normalize(aDir);
    float t = uTime * uChurnSpeed;

    vec3 drift = curlNoise(dir * 2.4 + vec3(uSeedOffset, uRealTime * 0.14, aSeed * 5.0));
    vec3 driftedDir = normalize(dir + drift * 0.055);

    vec3 warp;
    float patchVal = evalMembraneTear(driftedDir, uNoiseScale, uSeedOffset, t, warp);
    bool survived = (patchVal >= uTearThreshold - 0.02) || (aSeed > 0.82);

    float h = evalMembraneHeight(driftedDir, uNoiseScale, uSeedOffset, t);
    vec3 worldLocal = driftedDir * (baseRadius + h * uDisplaceAmp + aRadialOffset);

    float blink = 0.45 + 0.55 * sin(uRealTime * (2.5 + 10.0 * uTreble) + aSeed * 62.831);
    vAlpha = survived ? (0.20 + 0.38 * pow(blink, 2.2)) : 0.0;

    vec4 mvPosition = modelViewMatrix * vec4(worldLocal, 1.0);
    float ptSize = mix(0.65, 1.2, fract(aSeed * 19.3)) * (1.0 + 0.4 * uTreble);
    gl_PointSize = survived ? (ptSize * uPixelRatio * (4.5 / max(-mvPosition.z, 0.5))) : 0.0;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const SURFACE_DATA_POINT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform float uGlowStrength;

  varying float vAlpha;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float dotMask = smoothstep(1.0, 0.15, d);
    float alpha = clamp(dotMask * vAlpha * uGlowStrength, 0.0, 0.52);
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export const SURFACE_DATA_TICK_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uRealTime;
  uniform float uChurnSpeed;
  uniform float uNoiseScale;
  uniform float uSeedOffset;
  uniform float uDisplaceAmp;
  uniform float uTearThreshold;

  attribute vec3 aDir;
  attribute float aRadialOffset;
  attribute float aSeed;

  varying float vAlpha;

  ${MEMBRANE_FIELD_GLSL}

  void main() {
    float baseRadius = length(position);
    vec3 dir = normalize(aDir);
    float t = uTime * uChurnSpeed;

    vec3 drift = curlNoise(dir * 2.1 + vec3(uSeedOffset, uRealTime * 0.12, aSeed * 3.7));
    vec3 driftedDir = normalize(dir + drift * 0.04);

    vec3 warp;
    float patchVal = evalMembraneTear(driftedDir, uNoiseScale, uSeedOffset, t, warp);
    bool survived = (patchVal >= uTearThreshold - 0.015) || (aSeed > 0.88);

    float h = evalMembraneHeight(driftedDir, uNoiseScale, uSeedOffset, t);
    vec3 displaced = driftedDir * (baseRadius + h * uDisplaceAmp + aRadialOffset);

    float pulse = 0.4 + 0.6 * sin(uRealTime * 3.1 + aSeed * 47.1);
    vAlpha = survived ? (0.14 + 0.24 * pow(pulse, 2.0)) : 0.0;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const SURFACE_DATA_TICK_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uDeepColor;
  uniform vec3 uColor;
  uniform float uGlowStrength;

  varying float vAlpha;

  void main() {
    if (vAlpha < 0.02) discard;
    float alpha = clamp(vAlpha * uGlowStrength, 0.0, 0.44);
    vec3 col = mix(uDeepColor, uColor, 0.72);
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

    float baseAlpha = clamp((uBaseOpacity * depthFade + coreStem) * uGlowStrength, 0.0, 0.58);
    float hdrPulse = pulse * uGlowStrength;
    float whiteMix = clamp(pow(pulsePeak, 2.4) * uPulseIntensity * 0.75, 0.0, 0.90);
    vec3 col = mix(uColor, uHotColor, whiteMix);

    float totalEnergy = baseAlpha + hdrPulse;
    gl_FragColor = vec4(col * max(1.0, totalEnergy), clamp(totalEnergy, 0.0, 1.0));
  }
`;

/**
 * Post-Processing Pass:
 * Preserves pure cyan-blue line centers (never stripping blue on 1px lines so
 * nothing shifts green) while adding subtle optical fringing, scanlines,
 * flicker, film grain, and anti-banding IGN dithering.
 */
export const HOLOGRAM_POST_VERTEX_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const HOLOGRAM_POST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uSpeaking;
  uniform float uScanlineStrength;
  uniform float uScanlineSpeed;
  uniform float uFlickerIdle;
  uniform float uFlickerSpeaking;
  uniform float uGrainStrength;
  uniform float uChromaticAberration;
  uniform float uDitherStrength;

  varying vec2 vUv;

  float interleavedGradientNoise(vec2 screenPos) {
    vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
    return fract(magic.z * fract(dot(screenPos, magic.xy)));
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec4 centerSample = texture2D(tDiffuse, vUv);
    vec3 col = centerSample.rgb;

    // 1. Subtle chromatic fringe that preserves center blue on 1px lines
    //    (prevents shifting thin cyan lines toward green!)
    float lum = max(col.r, max(col.g, col.b));
    vec2 fromCenter = vUv - vec2(0.5, 0.42);
    float radialDist = length(fromCenter);
    vec2 caDir = radialDist > 1e-4 ? (fromCenter / radialDist) : vec2(1.0, 0.0);
    vec2 caOffset = caDir * uChromaticAberration * (0.35 + radialDist * 1.1);

    float rShift = texture2D(tDiffuse, vUv + caOffset).r;
    float bShift = texture2D(tDiffuse, vUv - caOffset).b;
    col.r = max(col.r, rShift * 0.55);
    col.b = max(col.b, bShift * 0.85);

    // Smooth floating-point ambient deep-blue/cyan glow around hologram center
    vec2 aspectDelta = (vUv - vec2(0.5, 0.39)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float bgGlow = exp(-dot(aspectDelta, aspectDelta) * 3.4);
    col += vec3(0.004, 0.015, 0.036) * bgGlow;

    // 2. Faint scrolling horizontal scanlines
    float scanWave = 0.5 + 0.5 * sin(vUv.y * uResolution.y * 1.35 - uTime * uScanlineSpeed);
    float scanMask = mix(0.2, 1.0, smoothstep(0.015, 0.22, lum));
    col *= 1.0 - uScanlineStrength * scanWave * scanMask;

    // 3. Subtle global projector flicker
    float flickerAmt = mix(uFlickerIdle, uFlickerSpeaking, uSpeaking);
    float flickerWave =
      0.55 * sin(uTime * 23.7) * sin(uTime * 37.9 + 1.3) +
      0.45 * (hash12(vec2(floor(uTime * 24.0), 7.13)) * 2.0 - 1.0);
    col *= 1.0 + flickerAmt * flickerWave * smoothstep(0.01, 0.18, lum);

    // 4. Light temporal film grain
    float grain = hash12(gl_FragCoord.xy + fract(uTime * 11.73) * 413.0) - 0.5;
    col += grain * uGrainStrength;

    // 5. Triangular-PDF dithering to eliminate concentric ring banding
    float frameJitter = fract(uTime * 7.31) * 64.0;
    float d1 = interleavedGradientNoise(gl_FragCoord.xy + vec2(frameJitter, 0.0));
    float d2 = interleavedGradientNoise(gl_FragCoord.xy + vec2(17.0, 29.0 + frameJitter));
    float triDither = (d1 - d2) * (uDitherStrength / 255.0);
    col = max(vec3(0.0), col + vec3(triDither));

    gl_FragColor = vec4(col, 1.0);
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
