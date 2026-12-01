import * as THREE from "three";

export interface HaloCloudData {
  positions: Float32Array;
  seeds: Float32Array;
  bands: Float32Array;
}

export interface SurfaceDataPoints {
  positions: Float32Array;
  dirs: Float32Array;
  radialOffsets: Float32Array;
  seeds: Float32Array;
}

export interface SurfaceDataTicks {
  positions: Float32Array;
  dirs: Float32Array;
  radialOffsets: Float32Array;
  seeds: Float32Array;
}

export interface FilamentNetworkData {
  positions: Float32Array;
  pathDists: Float32Array;
  branchIds: Float32Array;
  depths: Float32Array;
}

function randomUnitVector(out = new THREE.Vector3()): THREE.Vector3 {
  const theta = Math.random() * Math.PI * 2;
  const z = 2 * Math.random() - 1;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return out.set(r * Math.cos(theta), r * Math.sin(theta), z);
}

/**
 * Sparse spherical halo specks scattered loosely outside the neural core.
 */
export function buildHaloCloud(
  count: number,
  innerMinRadius: number,
  outerMaxRadius: number
): HaloCloudData {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const bands = new Float32Array(count);
  const dir = new THREE.Vector3();

  const midRadius = innerMinRadius + (outerMaxRadius - innerMinRadius) * 0.45;

  for (let i = 0; i < count; i++) {
    randomUnitVector(dir);
    const isOuter = Math.random() > 0.35;
    const t = Math.pow(Math.random(), 0.85);
    const radius = isOuter
      ? THREE.MathUtils.lerp(midRadius, outerMaxRadius, t)
      : THREE.MathUtils.lerp(innerMinRadius, midRadius, Math.random());

    positions[i * 3] = dir.x * radius * 1.03;
    positions[i * 3 + 1] = dir.y * radius * 0.97;
    positions[i * 3 + 2] = dir.z * radius * 1.01;

    seeds[i] = Math.random();
    bands[i] = isOuter ? 1.0 : 0.0;
  }

  return { positions, seeds, bands };
}

/**
 * Tiny data points sampled on and slightly hovering off a membrane shell.
 * Vertex shader displaces them with the exact same surface height/tear field.
 */
export function buildSurfaceDataPoints(count: number, baseRadius: number): SurfaceDataPoints {
  const positions = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const radialOffsets = new Float32Array(count);
  const seeds = new Float32Array(count);
  const d = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    randomUnitVector(d);
    // ~75% hug the surface closely, ~25% float slightly above/below the sheet
    const hover = Math.random() < 0.75 ? (Math.random() - 0.5) * 0.018 : (Math.random() - 0.35) * 0.075;

    positions[i * 3] = d.x * baseRadius;
    positions[i * 3 + 1] = d.y * baseRadius;
    positions[i * 3 + 2] = d.z * baseRadius;

    dirs[i * 3] = d.x;
    dirs[i * 3 + 1] = d.y;
    dirs[i * 3 + 2] = d.z;

    radialOffsets[i] = hover;
    seeds[i] = Math.random();
  }

  return { positions, dirs, radialOffsets, seeds };
}

/**
 * Short vector line fragments (tangent micro-dashes and occasional normal ticks)
 * sampled on and around a membrane shell so it reads as dense projected data.
 */
export function buildSurfaceDataTicks(count: number, baseRadius: number): SurfaceDataTicks {
  const positions = new Float32Array(count * 2 * 3);
  const dirs = new Float32Array(count * 2 * 3);
  const radialOffsets = new Float32Array(count * 2);
  const seeds = new Float32Array(count * 2);

  const dA = new THREE.Vector3();
  const dB = new THREE.Vector3();
  const tangent = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    randomUnitVector(dA);
    randomUnitVector(tangent);
    tangent.addScaledVector(dA, -tangent.dot(dA)).normalize();

    const seed = Math.random();
    const isRadialTick = Math.random() < 0.22;
    const hoverA = (Math.random() - 0.4) * 0.032;
    let hoverB = hoverA;

    if (isRadialTick) {
      // Short normal/depth tick jutting slightly outward from the membrane
      dB.copy(dA);
      hoverB = hoverA + (0.018 + Math.random() * 0.032);
    } else {
      // Short tangential vector dash wrapped along the shell surface
      const arcAngle = 0.022 + Math.random() * 0.048;
      dB.copy(dA).addScaledVector(tangent, arcAngle).normalize();
    }

    const v0 = i * 6;
    positions[v0] = dA.x * baseRadius;
    positions[v0 + 1] = dA.y * baseRadius;
    positions[v0 + 2] = dA.z * baseRadius;
    positions[v0 + 3] = dB.x * baseRadius;
    positions[v0 + 4] = dB.y * baseRadius;
    positions[v0 + 5] = dB.z * baseRadius;

    dirs[v0] = dA.x;
    dirs[v0 + 1] = dA.y;
    dirs[v0 + 2] = dA.z;
    dirs[v0 + 3] = dB.x;
    dirs[v0 + 4] = dB.y;
    dirs[v0 + 5] = dB.z;

    radialOffsets[i * 2] = hoverA;
    radialOffsets[i * 2 + 1] = hoverB;
    seeds[i * 2] = seed;
    seeds[i * 2 + 1] = seed;
  }

  return { positions, dirs, radialOffsets, seeds };
}

/**
 * Procedurally grows internal branching neural/lightning filaments from the
 * core outward inside the membrane volume.
 */
export function buildFilamentNetwork(
  rootCount: number,
  stepsPerBranch: number,
  maxRadius: number
): FilamentNetworkData {
  const positions: number[] = [];
  const pathDists: number[] = [];
  const branchIds: number[] = [];
  const depths: number[] = [];

  const maxDepth = 2;

  function growBranch(
    startPos: THREE.Vector3,
    startDir: THREE.Vector3,
    startDistNorm: number,
    endDistNorm: number,
    steps: number,
    depth: number,
    branchSeed: number
  ) {
    const pos = startPos.clone();
    const dir = startDir.clone().normalize();
    const tangent = new THREE.Vector3();
    const stepLen = ((endDistNorm - startDistNorm) * maxRadius) / Math.max(1, steps);

    for (let s = 0; s < steps; s++) {
      const t0 = THREE.MathUtils.lerp(startDistNorm, endDistNorm, s / steps);
      const t1 = THREE.MathUtils.lerp(startDistNorm, endDistNorm, (s + 1) / steps);

      randomUnitVector(tangent);
      tangent.addScaledVector(dir, -tangent.dot(dir)).normalize();
      const jitterStrength = depth === 0 ? 0.44 : depth === 1 ? 0.56 : 0.64;
      dir.addScaledVector(tangent, jitterStrength).normalize();

      if (pos.lengthSq() > 1e-4) {
        const radial = pos.clone().normalize();
        dir.lerp(radial, 0.11).normalize();
      }

      const next = pos.clone().addScaledVector(dir, stepLen);
      if (next.length() > maxRadius) {
        next.setLength(maxRadius);
      }

      positions.push(pos.x, pos.y, pos.z, next.x, next.y, next.z);
      pathDists.push(t0, t1);
      branchIds.push(branchSeed, branchSeed);
      depths.push(depth, depth);

      pos.copy(next);

      const canFork = depth < maxDepth && s >= 2 && s < steps - 1;
      const forkChance = depth === 0 ? 0.3 : 0.22;
      if (canFork && Math.random() < forkChance) {
        const forkTangent = randomUnitVector().addScaledVector(dir, -0.2).normalize();
        const childDir = dir.clone().lerp(forkTangent, 0.6).normalize();
        const remainingNorm = Math.min(1.0, t1 + (1.0 - t1) * (0.62 + 0.3 * Math.random()));
        const childSteps = Math.max(4, Math.floor(steps * 0.65));
        growBranch(pos, childDir, t1, remainingNorm, childSteps, depth + 1, branchSeed);
      }
    }
  }

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < rootCount; i++) {
    const y = 1 - ((i + 0.5) / rootCount) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;

    const dir = new THREE.Vector3(r * Math.cos(theta), y, r * Math.sin(theta));
    dir.addScaledVector(randomUnitVector(), 0.26).normalize();

    const start = dir.clone().multiplyScalar(0.025);
    const reach = 0.76 + 0.24 * Math.random();
    const branchSeed = (i + Math.random()) / rootCount;

    growBranch(start, dir, 0.02, reach, stepsPerBranch, 0, branchSeed);
  }

  return {
    positions: new Float32Array(positions),
    pathDists: new Float32Array(pathDists),
    branchIds: new Float32Array(branchIds),
    depths: new Float32Array(depths),
  };
}

const _arcDir = new THREE.Vector3();
const _arcU = new THREE.Vector3();
const _arcV = new THREE.Vector3();
const _arcPrev = new THREE.Vector3();
const _arcCur = new THREE.Vector3();
const _forkDir = new THREE.Vector3();

export function writeJaggedArcSegments(
  out: Float32Array,
  mainSegments: number,
  forkSegments: number,
  startRadius: number,
  endRadius: number,
  jaggedness: number
): void {
  randomUnitVector(_arcDir);
  const helper = Math.abs(_arcDir.y) < 0.98 ? _arcU.set(0, 1, 0) : _arcU.set(1, 0, 0);
  _arcU.crossVectors(_arcDir, helper).normalize();
  _arcV.crossVectors(_arcDir, _arcU).normalize();

  _arcPrev.copy(_arcDir).multiplyScalar(startRadius);

  const forkStartIdx = Math.floor(mainSegments * (0.35 + 0.3 * Math.random()));
  const forkOrigin = new THREE.Vector3();
  let ptr = 0;

  for (let s = 1; s <= mainSegments; s++) {
    const t = s / mainSegments;
    const r = THREE.MathUtils.lerp(startRadius, endRadius, t);
    const env = Math.sin(t * Math.PI) * jaggedness + t * jaggedness * 0.4;
    const jU = (Math.random() - 0.5) * 2 * env;
    const jV = (Math.random() - 0.5) * 2 * env;

    _arcCur
      .copy(_arcDir)
      .multiplyScalar(r)
      .addScaledVector(_arcU, jU)
      .addScaledVector(_arcV, jV);

    out[ptr++] = _arcPrev.x;
    out[ptr++] = _arcPrev.y;
    out[ptr++] = _arcPrev.z;
    out[ptr++] = _arcCur.x;
    out[ptr++] = _arcCur.y;
    out[ptr++] = _arcCur.z;

    if (s === forkStartIdx) {
      forkOrigin.copy(_arcCur);
    }
    _arcPrev.copy(_arcCur);
  }

  _forkDir
    .copy(_arcDir)
    .addScaledVector(_arcU, (Math.random() - 0.5) * 1.1)
    .addScaledVector(_arcV, (Math.random() - 0.5) * 1.1)
    .normalize();

  _arcPrev.copy(forkOrigin);
  const forkLen = (endRadius - startRadius) * 0.4;

  for (let f = 1; f <= forkSegments; f++) {
    const tf = f / forkSegments;
    const stepR = (forkLen / forkSegments) * f;
    const jU = (Math.random() - 0.5) * jaggedness * 0.85;
    const jV = (Math.random() - 0.5) * jaggedness * 0.85;

    _arcCur
      .copy(forkOrigin)
      .addScaledVector(_forkDir, stepR)
      .addScaledVector(_arcU, jU * tf)
      .addScaledVector(_arcV, jV * tf);

    out[ptr++] = _arcPrev.x;
    out[ptr++] = _arcPrev.y;
    out[ptr++] = _arcPrev.z;
    out[ptr++] = _arcCur.x;
    out[ptr++] = _arcCur.y;
    out[ptr++] = _arcCur.z;

    _arcPrev.copy(_arcCur);
  }
}
