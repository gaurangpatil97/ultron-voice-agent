import * as THREE from "three";

/**
 * Procedurally builds a humanoid-shaped point cloud (no external 3D asset --
 * this samples points on the "shell" of a set of capsule/sphere volumes
 * approximating a standing figure: head, torso, arms, legs). Facing +Z,
 * standing on the XZ plane, roughly 1.75 units tall.
 *
 * Returns both the dense point cloud used by the GPU particle system and a
 * much smaller set of named joint positions + line segments used to draw
 * a sparse "structural skeleton" of connecting lines.
 */

export interface HumanoidPointCloud {
  targets: Float32Array; // xyz per particle
  count: number;
  joints: Record<string, THREE.Vector3>;
  skeletonLines: [THREE.Vector3, THREE.Vector3][];
}

function sampleCapsuleShell(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  count: number,
  out: number[]
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  dir.normalize();
  const arbitrary = Math.abs(dir.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, arbitrary).normalize();
  const v = new THREE.Vector3().crossVectors(dir, u);

  for (let i = 0; i < count; i++) {
    // extend slightly past [0,1] so the ends round off like hemispherical caps
    const t = -0.15 + Math.random() * 1.3;
    const tt = Math.min(1, Math.max(0, t));
    const capFalloff = t < 0 || t > 1 ? Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t < 0 ? t : t - 1) / 0.15, 2))) : 1;

    const along = a.clone().addScaledVector(dir, tt * len);
    const theta = Math.random() * Math.PI * 2;
    const rr = radius * capFalloff * (0.8 + 0.2 * Math.random());
    const offset = u.clone().multiplyScalar(Math.cos(theta) * rr).add(v.clone().multiplyScalar(Math.sin(theta) * rr));
    const p = along.add(offset);
    out.push(p.x, p.y, p.z);
  }
}

function sampleSphereShell(center: THREE.Vector3, radius: number, count: number, out: number[]) {
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = radius * (0.78 + 0.22 * Math.random());
    const p = new THREE.Vector3(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.sin(phi) * Math.sin(theta) * 0.9,
      r * Math.cos(phi)
    ).add(center);
    out.push(p.x, p.y, p.z);
  }
}

export function buildHumanoidPointCloud(): HumanoidPointCloud {
  const pts: number[] = [];

  const J = {
    pelvis: new THREE.Vector3(0, 0.94, 0),
    chestLow: new THREE.Vector3(0, 1.14, 0),
    chestHigh: new THREE.Vector3(0, 1.4, 0),
    neck: new THREE.Vector3(0, 1.48, 0),
    head: new THREE.Vector3(0, 1.63, 0.01),
    shoulderR: new THREE.Vector3(0.22, 1.4, 0),
    shoulderL: new THREE.Vector3(-0.22, 1.4, 0),
    elbowR: new THREE.Vector3(0.35, 1.08, 0.03),
    elbowL: new THREE.Vector3(-0.35, 1.08, 0.03),
    wristR: new THREE.Vector3(0.39, 0.78, 0.07),
    wristL: new THREE.Vector3(-0.39, 0.78, 0.07),
    handR: new THREE.Vector3(0.41, 0.71, 0.09),
    handL: new THREE.Vector3(-0.41, 0.71, 0.09),
    hipR: new THREE.Vector3(0.115, 0.92, 0),
    hipL: new THREE.Vector3(-0.115, 0.92, 0),
    kneeR: new THREE.Vector3(0.13, 0.52, 0.02),
    kneeL: new THREE.Vector3(-0.13, 0.52, 0.02),
    ankleR: new THREE.Vector3(0.12, 0.12, 0.04),
    ankleL: new THREE.Vector3(-0.12, 0.12, 0.04),
    footR: new THREE.Vector3(0.12, 0.03, 0.15),
    footL: new THREE.Vector3(-0.12, 0.03, 0.15),
  };

  // head
  sampleSphereShell(J.head, 0.135, 480, pts);
  // torso (two segments for a bit of taper)
  sampleCapsuleShell(J.pelvis, J.chestLow, 0.235, 1300, pts);
  sampleCapsuleShell(J.chestLow, J.chestHigh, 0.205, 1500, pts);
  sampleCapsuleShell(J.neck, J.chestHigh, 0.09, 220, pts);
  // arms
  sampleCapsuleShell(J.shoulderR, J.elbowR, 0.065, 560, pts);
  sampleCapsuleShell(J.shoulderL, J.elbowL, 0.065, 560, pts);
  sampleCapsuleShell(J.elbowR, J.wristR, 0.05, 480, pts);
  sampleCapsuleShell(J.elbowL, J.wristL, 0.05, 480, pts);
  sampleSphereShell(J.handR, 0.06, 160, pts);
  sampleSphereShell(J.handL, 0.06, 160, pts);
  // pelvis/hips connective
  sampleCapsuleShell(J.hipR, J.hipL, 0.16, 360, pts);
  // legs
  sampleCapsuleShell(J.hipR, J.kneeR, 0.1, 760, pts);
  sampleCapsuleShell(J.hipL, J.kneeL, 0.1, 760, pts);
  sampleCapsuleShell(J.kneeR, J.ankleR, 0.075, 680, pts);
  sampleCapsuleShell(J.kneeL, J.ankleL, 0.075, 680, pts);
  sampleSphereShell(J.footR, 0.07, 170, pts);
  sampleSphereShell(J.footL, 0.07, 170, pts);

  const skeletonLines: [THREE.Vector3, THREE.Vector3][] = [
    [J.pelvis, J.chestLow],
    [J.chestLow, J.chestHigh],
    [J.chestHigh, J.neck],
    [J.neck, J.head],
    [J.chestHigh, J.shoulderR],
    [J.chestHigh, J.shoulderL],
    [J.shoulderR, J.elbowR],
    [J.elbowR, J.wristR],
    [J.wristR, J.handR],
    [J.shoulderL, J.elbowL],
    [J.elbowL, J.wristL],
    [J.wristL, J.handL],
    [J.pelvis, J.hipR],
    [J.pelvis, J.hipL],
    [J.hipR, J.kneeR],
    [J.kneeR, J.ankleR],
    [J.ankleR, J.footR],
    [J.hipL, J.kneeL],
    [J.kneeL, J.ankleL],
    [J.ankleL, J.footL],
  ];

  return {
    targets: new Float32Array(pts),
    count: pts.length / 3,
    joints: J,
    skeletonLines,
  };
}
