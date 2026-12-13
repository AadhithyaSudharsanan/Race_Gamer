import * as THREE from 'three';
import { LevelConfig } from './levels';

export const CURB_WIDTH = 1.25;
export const BARRIER_GAP = 0.55;
export const TRACK_SAMPLES = 520;

export interface TrackSample {
  index: number;
  t: number; // 0..1
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  bankAngle: number;
}

export interface ClosestTrackResult {
  sampleIndex: number;
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  lateralOffset: number;
  exactSurfaceY: number;
  distanceSq: number;
}

export interface TrackData {
  levelId: number;
  trackWidth: number;
  halfWidth: number;
  wallOffset: number;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadGeometry: THREE.BufferGeometry;
  curbGeometry: THREE.BufferGeometry;
  shoulderGeometry: THREE.BufferGeometry;
  barrierGeometry: THREE.BufferGeometry;
  railGeometry: THREE.BufferGeometry;
  postMatrices: THREE.Matrix4[];
  lightPoleMatrices: THREE.Matrix4[];
  treeMatrices: THREE.Matrix4[];
  treeColors: THREE.Color[];
  biomeRockMatrices: THREE.Matrix4[];
  grandstandTransforms: { position: THREE.Vector3; rotationY: number }[];
  archTransforms: { position: THREE.Vector3; rotationY: number; label: string }[];
  flagTransforms: { position: THREE.Vector3; rotationY: number; isCheckered: boolean }[];
  turbineTransforms: { position: THREE.Vector3; rotationY: number; scale: number }[];
  apexMarkerTransforms: { position: THREE.Vector3; rotationY: number; sector: number }[];
  pitLaneTransform: { position: THREE.Vector3; rotationY: number };
  colliderVertices: Float32Array;
  colliderIndices: Uint32Array;
  wallVertices: Float32Array;
  wallIndices: Uint32Array;
  minimapPoints: { x: number; z: number }[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const UP = new THREE.Vector3(0, 1, 0);

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildTrackData(level: LevelConfig): TrackData {
  const trackWidth = level.trackWidth;
  const halfWidth = trackWidth / 2;
  const wallOffset = halfWidth + CURB_WIDTH + BARRIER_GAP;

  const curve = new THREE.CatmullRomCurve3(
    level.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'centripetal',
    0.5
  );

  const totalLength = curve.getLength();
  const N = TRACK_SAMPLES;

  const rawPoints: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    rawPoints.push(curve.getPointAt(t));
  }

  // Gentle horizontal fairing passes so tight turns stay wide (R >= 18m) with zero pinched curbs
  for (let pass = 0; pass < 4; pass++) {
    const nextPts = rawPoints.map((p) => p.clone());
    for (let i = 0; i < N; i++) {
      const pPrev = rawPoints[(i - 2 + N) % N];
      const pCur = rawPoints[i];
      const pNext = rawPoints[(i + 2) % N];
      nextPts[i].x = pPrev.x * 0.25 + pCur.x * 0.5 + pNext.x * 0.25;
      nextPts[i].z = pPrev.z * 0.25 + pCur.z * 0.5 + pNext.z * 0.25;
    }
    for (let i = 0; i < N; i++) {
      rawPoints[i].copy(nextPts[i]);
    }
  }

  const rawTangents: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const pPrev = rawPoints[(i - 1 + N) % N];
    const pNext = rawPoints[(i + 1) % N];
    rawTangents.push(new THREE.Vector3().subVectors(pNext, pPrev).normalize());
  }

  // Signed horizontal curvature for inward turn banking
  const rawTurnRates: number[] = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const prev = rawTangents[(i - 2 + N) % N];
    const next = rawTangents[(i + 2) % N];
    const flatRight = new THREE.Vector3(-rawTangents[i].z, 0, rawTangents[i].x).normalize();
    const delta = new THREE.Vector3().subVectors(next, prev);
    rawTurnRates[i] = delta.dot(flatRight);
  }

  const samples: TrackSample[] = [];
  const smoothRadius = 11;
  const bankAngles: number[] = new Array(N).fill(0);

  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = -smoothRadius; k <= smoothRadius; k++) {
      sum += rawTurnRates[(i + k + N) % N];
    }
    const avgTurn = sum / (smoothRadius * 2 + 1);
    bankAngles[i] = THREE.MathUtils.clamp(avgTurn * level.bankStrength, -0.22, 0.22);
  }

  // Guarantee EVERY banked road & curb edge remains strictly above terrainY = 0.0 (zero grass overlap!)
  const minHeights = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const safeEdgeDrop = (wallOffset + 1.5) * Math.abs(Math.sin(bankAngles[i])) + 0.55;
    minHeights[i] = Math.max(rawPoints[i].y, safeEdgeDrop);
  }
  // Smooth elevation transitions cleanly while honoring minimum banked edge clearance
  let smoothedY = [...minHeights];
  for (let pass = 0; pass < 14; pass++) {
    const nextY = new Array<number>(N);
    for (let i = 0; i < N; i++) {
      const avg =
        (smoothedY[(i - 2 + N) % N] +
          smoothedY[(i - 1 + N) % N] +
          smoothedY[i] +
          smoothedY[(i + 1) % N] +
          smoothedY[(i + 2) % N]) /
        5;
      nextY[i] = Math.max(minHeights[i], avg);
    }
    smoothedY = nextY;
  }

  for (let i = 0; i < N; i++) {
    const pt = rawPoints[i].clone();
    pt.y = smoothedY[i];
    rawPoints[i] = pt;
  }

  for (let i = 0; i < N; i++) {
    const pPrev = rawPoints[(i - 1 + N) % N];
    const pNext = rawPoints[(i + 1) % N];
    const tangent = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
    const bankAngle = bankAngles[i];
    const flatRight = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    const normal = new THREE.Vector3()
      .copy(UP)
      .multiplyScalar(Math.cos(bankAngle))
      .addScaledVector(flatRight, Math.sin(bankAngle))
      .normalize();

    const right = new THREE.Vector3().crossVectors(tangent, normal).normalize();
    normal.crossVectors(right, tangent).normalize();

    samples.push({
      index: i,
      t: i / N,
      point: rawPoints[i],
      tangent,
      right,
      normal,
      bankAngle,
    });
  }

  // --- 1. Road Surface Geometry ---
  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const leftEdge = s.point.clone().addScaledVector(s.right, -halfWidth);
    const rightEdge = s.point.clone().addScaledVector(s.right, halfWidth);

    roadPositions.push(leftEdge.x, leftEdge.y, leftEdge.z);
    roadPositions.push(rightEdge.x, rightEdge.y, rightEdge.z);

    roadNormals.push(s.normal.x, s.normal.y, s.normal.z);
    roadNormals.push(s.normal.x, s.normal.y, s.normal.z);

    const vCoord = (i / N) * (totalLength / 16);
    roadUvs.push(0, vCoord);
    roadUvs.push(1, vCoord);

    if (i < N) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      roadIndices.push(a, b, c);
      roadIndices.push(b, d, c);
    }
  }

  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeometry.setIndex(roadIndices);

  // --- 2. 3D Beveled Rumble Curbs ---
  const colorA = new THREE.Color(level.atmosphere.curbColorA);
  const colorB = new THREE.Color(level.atmosphere.curbColorB);
  const curbPositions: number[] = [];
  const curbNormals: number[] = [];
  const curbColors: number[] = [];
  const curbIndices: number[] = [];

  const pushCurbStrip = (side: -1 | 1, vertexOffset: number): number => {
    const d0 = halfWidth - 0.05;
    const d1 = halfWidth + 0.35;
    const d2 = halfWidth + 0.95;
    const d3 = halfWidth + CURB_WIDTH;
    let count = 0;

    for (let i = 0; i < N; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % N];
      const col = i % 2 === 0 ? colorA : colorB;

      const pts0 = [
        s0.point.clone().addScaledVector(s0.right, side * d0).addScaledVector(s0.normal, 0.008),
        s0.point.clone().addScaledVector(s0.right, side * d1).addScaledVector(s0.normal, 0.085),
        s0.point.clone().addScaledVector(s0.right, side * d2).addScaledVector(s0.normal, 0.085),
        s0.point.clone().addScaledVector(s0.right, side * d3).addScaledVector(s0.normal, 0.015),
      ];
      const pts1 = [
        s1.point.clone().addScaledVector(s1.right, side * d0).addScaledVector(s1.normal, 0.008),
        s1.point.clone().addScaledVector(s1.right, side * d1).addScaledVector(s1.normal, 0.085),
        s1.point.clone().addScaledVector(s1.right, side * d2).addScaledVector(s1.normal, 0.085),
        s1.point.clone().addScaledVector(s1.right, side * d3).addScaledVector(s1.normal, 0.015),
      ];

      const base = vertexOffset + count;
      for (const p of pts0) {
        curbPositions.push(p.x, p.y, p.z);
        curbNormals.push(s0.normal.x, s0.normal.y, s0.normal.z);
        curbColors.push(col.r, col.g, col.b);
      }
      for (const p of pts1) {
        curbPositions.push(p.x, p.y, p.z);
        curbNormals.push(s1.normal.x, s1.normal.y, s1.normal.z);
        curbColors.push(col.r, col.g, col.b);
      }

      // 3 bevel quads per segment
      for (let q = 0; q < 3; q++) {
        const a = base + q;
        const b = base + q + 1;
        const c = base + 4 + q;
        const d = base + 4 + q + 1;
        if (side === 1) {
          curbIndices.push(a, b, c, b, d, c);
        } else {
          curbIndices.push(a, c, b, b, c, d);
        }
      }
      count += 8;
    }
    return count;
  };

  const leftCurbVerts = pushCurbStrip(-1, 0);
  pushCurbStrip(1, leftCurbVerts);

  const curbGeometry = new THREE.BufferGeometry();
  curbGeometry.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
  curbGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(curbNormals, 3));
  curbGeometry.setAttribute('color', new THREE.Float32BufferAttribute(curbColors, 3));
  curbGeometry.setIndex(curbIndices);

  // --- 3. Gravel / Concrete Runoff Shoulder + Solid Embankment Skirt into Terrain ---
  const shoulderPositions: number[] = [];
  const shoulderNormals: number[] = [];
  const shoulderIndices: number[] = [];

  const pushShoulder = (side: -1 | 1, baseVert: number): number => {
    const inner = halfWidth + CURB_WIDTH - 0.05;
    const outer = wallOffset + 1.0;
    const skirtOuter = wallOffset + 2.6;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const p0 = s.point.clone().addScaledVector(s.right, side * inner);
      const p1 = s.point.clone().addScaledVector(s.right, side * outer);
      const p2 = s.point.clone().addScaledVector(s.right, side * skirtOuter);
      p2.y = -1.6;

      shoulderPositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      shoulderNormals.push(
        s.normal.x,
        s.normal.y,
        s.normal.z,
        s.normal.x,
        s.normal.y,
        s.normal.z,
        s.right.x * side,
        0.5,
        s.right.z * side
      );

      if (i < N) {
        for (let q = 0; q < 2; q++) {
          const a = baseVert + i * 3 + q;
          const b = baseVert + i * 3 + q + 1;
          const c = baseVert + (i + 1) * 3 + q;
          const d = baseVert + (i + 1) * 3 + q + 1;
          if (side === 1) {
            shoulderIndices.push(a, b, c, b, d, c);
          } else {
            shoulderIndices.push(a, c, b, b, c, d);
          }
        }
      }
    }
    return (N + 1) * 3;
  };

  const sVerts = pushShoulder(-1, 0);
  pushShoulder(1, sVerts);

  const shoulderGeometry = new THREE.BufferGeometry();
  shoulderGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(shoulderPositions, 3)
  );
  shoulderGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(shoulderNormals, 3));
  shoulderGeometry.setIndex(shoulderIndices);

  // --- 4. 3D Concrete Jersey Barriers + Metallic Steel Guardrail ---
  const barrierPositions: number[] = [];
  const barrierNormals: number[] = [];
  const barrierIndices: number[] = [];

  const pushBarrier = (side: -1 | 1, baseVert: number): number => {
    const innerFoot = wallOffset;
    const innerTop = wallOffset + 0.16;
    const outerTop = wallOffset + 0.46;
    const outerFoot = wallOffset + 0.62;
    const h = 1.05;

    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const p0 = s.point.clone().addScaledVector(s.right, side * innerFoot);
      const p1 = s.point
        .clone()
        .addScaledVector(s.right, side * innerTop)
        .addScaledVector(s.normal, h);
      const p2 = s.point
        .clone()
        .addScaledVector(s.right, side * outerTop)
        .addScaledVector(s.normal, h);
      const p3 = s.point.clone().addScaledVector(s.right, side * outerFoot);

      const inN = s.right.clone().multiplyScalar(-side);
      const outN = s.right.clone().multiplyScalar(side);

      barrierPositions.push(
        p0.x,
        p0.y,
        p0.z,
        p1.x,
        p1.y,
        p1.z,
        p2.x,
        p2.y,
        p2.z,
        p3.x,
        p3.y,
        p3.z
      );
      barrierNormals.push(
        inN.x,
        inN.y,
        inN.z,
        s.normal.x,
        s.normal.y,
        s.normal.z,
        s.normal.x,
        s.normal.y,
        s.normal.z,
        outN.x,
        outN.y,
        outN.z
      );

      if (i < N) {
        for (let q = 0; q < 3; q++) {
          const a = baseVert + i * 4 + q;
          const b = baseVert + i * 4 + q + 1;
          const c = baseVert + (i + 1) * 4 + q;
          const d = baseVert + (i + 1) * 4 + q + 1;
          if (side === 1) {
            barrierIndices.push(a, c, b, b, c, d);
          } else {
            barrierIndices.push(a, b, c, b, d, c);
          }
        }
      }
    }
    return (N + 1) * 4;
  };

  const bVerts = pushBarrier(-1, 0);
  pushBarrier(1, bVerts);

  const barrierGeometry = new THREE.BufferGeometry();
  barrierGeometry.setAttribute('position', new THREE.Float32BufferAttribute(barrierPositions, 3));
  barrierGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(barrierNormals, 3));
  barrierGeometry.setIndex(barrierIndices);

  // Top Steel Guardrail Ribbon above Concrete Barrier
  const railPositions: number[] = [];
  const railNormals: number[] = [];
  const railIndices: number[] = [];
  const postMatrices: THREE.Matrix4[] = [];

  const pushRail = (side: -1 | 1, baseVertex: number): number => {
    const railDist = wallOffset + 0.14;
    const hBottom = 1.08;
    const hTop = 1.38;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const basePt = s.point.clone().addScaledVector(s.right, side * railDist);
      const pBot = basePt.clone().addScaledVector(s.normal, hBottom);
      const pTop = basePt.clone().addScaledVector(s.normal, hTop);
      const inward = s.right.clone().multiplyScalar(-side);

      railPositions.push(pBot.x, pBot.y, pBot.z, pTop.x, pTop.y, pTop.z);
      railNormals.push(inward.x, inward.y, inward.z, inward.x, inward.y, inward.z);

      if (i < N) {
        const a = baseVertex + i * 2;
        const b = baseVertex + i * 2 + 1;
        const c = baseVertex + (i + 1) * 2;
        const d = baseVertex + (i + 1) * 2 + 1;
        if (side === 1) {
          railIndices.push(a, c, b, b, c, d);
        } else {
          railIndices.push(a, b, c, b, d, c);
        }
      }
    }
    return (N + 1) * 2;
  };

  const leftRailCount = pushRail(-1, 0);
  pushRail(1, leftRailCount);

  const railGeometry = new THREE.BufferGeometry();
  railGeometry.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
  railGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(railNormals, 3));
  railGeometry.setIndex(railIndices);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < N; i += 4) {
    const s = samples[i];
    for (const side of [-1, 1] as const) {
      const pos = s.point
        .clone()
        .addScaledVector(s.right, side * (wallOffset + 0.3))
        .addScaledVector(s.normal, 1.12);
      dummy.position.copy(pos);
      dummy.quaternion.setFromUnitVectors(UP, s.normal);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());
    }
  }

  // --- 5. Unified Rapier Road + Curb Trimesh & Barrier Wall Colliders ---
  // Exact same elevation spline & banking as roadGeometry, extending across curbs to barrier base
  const colWidth = wallOffset + 0.25;
  const colliderVertices = new Float32Array((N + 1) * 2 * 3);
  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const l = s.point.clone().addScaledVector(s.right, -colWidth);
    const r = s.point.clone().addScaledVector(s.right, colWidth);
    colliderVertices[i * 6 + 0] = l.x;
    colliderVertices[i * 6 + 1] = l.y;
    colliderVertices[i * 6 + 2] = l.z;
    colliderVertices[i * 6 + 3] = r.x;
    colliderVertices[i * 6 + 4] = r.y;
    colliderVertices[i * 6 + 5] = r.z;
  }
  const colliderIndices = new Uint32Array(roadIndices);

  // Solid inward-facing smooth sliding barrier walls at ±wallOffset (never trap player outside!)
  const wallVertices = new Float32Array(N * 4 * 3);
  const wallIndices = new Uint32Array(N * 4 * 3);
  for (let i = 0; i < N; i++) {
    const s = samples[i];
    const lBase = s.point.clone().addScaledVector(s.right, -wallOffset);
    const lTop = lBase.clone().addScaledVector(s.normal, 1.5);
    const rBase = s.point.clone().addScaledVector(s.right, wallOffset);
    const rTop = rBase.clone().addScaledVector(s.normal, 1.5);

    const vOff = i * 12;
    wallVertices[vOff + 0] = lBase.x;
    wallVertices[vOff + 1] = lBase.y - 0.6;
    wallVertices[vOff + 2] = lBase.z;
    wallVertices[vOff + 3] = lTop.x;
    wallVertices[vOff + 4] = lTop.y;
    wallVertices[vOff + 5] = lTop.z;
    wallVertices[vOff + 6] = rBase.x;
    wallVertices[vOff + 7] = rBase.y - 0.6;
    wallVertices[vOff + 8] = rBase.z;
    wallVertices[vOff + 9] = rTop.x;
    wallVertices[vOff + 10] = rTop.y;
    wallVertices[vOff + 11] = rTop.z;

    const next = (i + 1) % N;
    const la = i * 4;
    const lb = i * 4 + 1;
    const lc = next * 4;
    const ld = next * 4 + 1;

    const ra = i * 4 + 2;
    const rb = i * 4 + 3;
    const rc = next * 4 + 2;
    const rd = next * 4 + 3;

    const iOff = i * 12;
    // Left wall inward-facing (+right)
    wallIndices[iOff + 0] = la;
    wallIndices[iOff + 1] = lc;
    wallIndices[iOff + 2] = lb;
    wallIndices[iOff + 3] = lb;
    wallIndices[iOff + 4] = lc;
    wallIndices[iOff + 5] = ld;

    // Right wall inward-facing (-right)
    wallIndices[iOff + 6] = ra;
    wallIndices[iOff + 7] = rb;
    wallIndices[iOff + 8] = rc;
    wallIndices[iOff + 9] = rb;
    wallIndices[iOff + 10] = rd;
    wallIndices[iOff + 11] = rc;
  }

  // --- 6. Scenery with Strict Spline Exclusion Corridor ---
  // Enforce clearance >= (halfWidth + CURB_WIDTH + objectBoundingRadius + 8m) from EVERY track sample
  const hasTrackClearance = (px: number, pz: number, objRadius: number): boolean => {
    const req = halfWidth + CURB_WIDTH + objRadius + 8.0;
    const reqSq = req * req;
    for (let i = 0; i < N; i++) {
      const sp = samples[i].point;
      const dx = px - sp.x;
      const dz = pz - sp.z;
      if (dx * dx + dz * dz < reqSq) return false;
    }
    return true;
  };

  // Check a building's 9-point footprint (center, edges, 4 corners) against EVERY track sample
  const hasBoxTrackClearance = (
    cx: number,
    cz: number,
    rotY: number,
    boxHalfW: number,
    boxHalfD: number
  ): boolean => {
    const req = halfWidth + CURB_WIDTH + 8.0;
    const reqSq = req * req;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const ptsX = [-boxHalfW, 0, boxHalfW];
    const ptsZ = [-boxHalfD, 0, boxHalfD];

    for (const lx of ptsX) {
      for (const lz of ptsZ) {
        const wx = cx + lx * cos + lz * sin;
        const wz = cz - lx * sin + lz * cos;
        for (let i = 0; i < N; i++) {
          const sp = samples[i].point;
          const dx = wx - sp.x;
          const dz = wz - sp.z;
          if (dx * dx + dz * dz < reqSq) return false;
        }
      }
    }
    return true;
  };

  // Helper to detect straightaway segments (low curvature & low banking across a window)
  const isStraightaway = (idx: number): boolean => {
    const baseTan = samples[idx].tangent;
    for (let k = -8; k <= 8; k += 2) {
      const s = samples[(idx + k + N) % N];
      if (Math.abs(s.bankAngle) > 0.05) return false;
      if (baseTan.dot(s.tangent) < 0.94) return false;
    }
    return true;
  };

  // Pit Lane Garage Complex (straightaway near start/finish, parallel to track)
  let pitLaneTransform: { position: THREE.Vector3; rotationY: number } = {
    position: new THREE.Vector3(-9999, -999, -9999),
    rotationY: 0,
  };
  const pitCandidates = [14, 22, 32, 42, 52, 8, N - 14, N - 22];
  let pitPlaced = false;
  for (const cIdx of pitCandidates) {
    if (pitPlaced) break;
    const idx = (cIdx + N) % N;
    const s = samples[idx];
    if (!isStraightaway(idx)) continue;
    for (const side of [1, -1] as const) {
      const dist = halfWidth + CURB_WIDTH + 16.5;
      const pos = s.point.clone().addScaledVector(s.right, side * dist);
      const faceDir = s.right.clone().multiplyScalar(-side);
      const rotY = Math.atan2(faceDir.x, faceDir.z);
      if (!hasBoxTrackClearance(pos.x, pos.z, rotY, 22.0, 6.0)) continue;
      pos.y = Math.max(0, s.point.y - 0.1);
      pitLaneTransform = { position: pos, rotationY: rotY };
      pitPlaced = true;
      break;
    }
  }

  // Grandstands (oriented outward along track normal on straightaways ONLY)
  const grandstandTransforms: { position: THREE.Vector3; rotationY: number }[] = [];
  for (let i = 10; i < N; i += 10) {
    if (grandstandTransforms.length >= 4) break;
    if (!isStraightaway(i)) continue;
    const s = samples[i];
    for (const side of [1, -1] as const) {
      const dist = halfWidth + CURB_WIDTH + 16.5;
      const pos = s.point.clone().addScaledVector(s.right, side * dist);
      const faceDir = s.right.clone().multiplyScalar(-side);
      const rotY = Math.atan2(faceDir.x, faceDir.z);
      const midZ = -2.5;
      const midX = pos.x + midZ * Math.sin(rotY);
      const midZWorld = pos.z + midZ * Math.cos(rotY);
      if (!hasBoxTrackClearance(midX, midZWorld, rotY, 16.5, 4.5)) continue;
      if (pitPlaced && pos.distanceToSquared(pitLaneTransform.position) < 42 * 42) continue;
      let overlapsOther = false;
      for (const existing of grandstandTransforms) {
        if (pos.distanceToSquared(existing.position) < 42 * 42) {
          overlapsOther = true;
          break;
        }
      }
      if (overlapsOther) continue;

      pos.y = Math.max(0, s.point.y - 0.25);
      grandstandTransforms.push({ position: pos, rotationY: rotY });
      break;
    }
  }

  // Light Poles (objRadius = 1.2m, strictly outside exclusion corridor)
  const lightPoleMatrices: THREE.Matrix4[] = [];
  const poleStep = level.atmosphere.isNightOrDusk ? 16 : 24;
  for (let i = 10; i < N; i += poleStep) {
    const s = samples[i];
    const side = (i / poleStep) % 2 === 0 ? 1 : -1;
    const dist = halfWidth + CURB_WIDTH + 1.2 + 8.6;
    const pos = s.point.clone().addScaledVector(s.right, side * dist);
    if (!hasTrackClearance(pos.x, pos.z, 1.2)) continue;
    pos.y = s.point.y;
    const angle =
      Math.atan2(s.tangent.x, s.tangent.z) + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
    dummy.position.copy(pos);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lightPoleMatrices.push(dummy.matrix.clone());
  }

  // Overhead Sponsor Arches around the circuit (clearance >= 8m high)
  const archLabels = ['TURBO X // TELEMETRY', 'APEX // MOTORSPORT', 'NITRO PRO SERIES'];
  const archTransforms = [0.25, 0.52, 0.78].map((tFrac, k) => {
    const s = samples[Math.floor(tFrac * N) % N];
    return {
      position: s.point.clone(),
      rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      label: archLabels[k],
    };
  });

  // Waving Flags (objRadius = 1.0m, strictly outside exclusion corridor)
  const flagTransforms: { position: THREE.Vector3; rotationY: number; isCheckered: boolean }[] = [];
  for (let i = 6; i < N; i += 24) {
    const s = samples[i];
    const side = (i / 24) % 2 === 0 ? 1 : -1;
    const dist = halfWidth + CURB_WIDTH + 1.0 + 8.4;
    const pos = s.point.clone().addScaledVector(s.right, side * dist);
    if (!hasTrackClearance(pos.x, pos.z, 1.0)) continue;
    flagTransforms.push({
      position: pos,
      rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      isCheckered: i < 40 || i > N - 40,
    });
  }

  // Apex Checkpoint Markers (mounted directly on outer barrier top, outside road)
  const apexMarkerTransforms: { position: THREE.Vector3; rotationY: number; sector: number }[] = [];
  const apexIndices = [78, 128, 185, 250, 315, 385, 445];
  apexIndices.forEach((idx, k) => {
    const s = samples[idx % N];
    const side = s.bankAngle >= 0 ? 1 : -1;
    const pos = s.point.clone().addScaledVector(s.right, side * (wallOffset + 0.35));
    apexMarkerTransforms.push({
      position: pos,
      rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      sector: k % 3,
    });
  });

  // Multi-Layered Trees (objRadius = 3.5m, strictly clear of track, pit lane & grandstands)
  const rand = seededRandom(42026 + level.id * 97);
  const treeMatrices: THREE.Matrix4[] = [];
  const treeColors: THREE.Color[] = [];

  const foliagePalette =
    level.atmosphere.theme === 'canyon'
      ? ['#5f7a44', '#7a8a4b', '#6d6b3c']
      : level.atmosphere.theme === 'sunset'
        ? ['#4b7537', '#7b8a38', '#9b6b2f']
        : level.atmosphere.theme === 'alpine'
          ? ['#2c5c34', '#387042', '#4c8056']
          : ['#2e6f35', '#3d8642', '#529948'];

  let attempts = 0;
  const maxTrees = level.atmosphere.hasOcean ? 160 : 280;
  while (treeMatrices.length < maxTrees && attempts < 2600) {
    attempts++;
    const x = (rand() - 0.5) * 640 + 40;
    const z = (rand() - 0.5) * 640;

    if (level.atmosphere.hasOcean && x > 265) continue;
    if (!hasTrackClearance(x, z, 3.8)) continue;
    if (pitPlaced) {
      const dx = x - pitLaneTransform.position.x;
      const dz = z - pitLaneTransform.position.z;
      if (dx * dx + dz * dz < 30 * 30) continue;
    }

    let nearStand = false;
    for (const gs of grandstandTransforms) {
      const dx = x - gs.position.x;
      const dz = z - gs.position.z;
      if (dx * dx + dz * dz < 26 * 26) {
        nearStand = true;
        break;
      }
    }
    if (nearStand) continue;

    const scale = 0.85 + rand() * 0.95;
    dummy.position.set(x, -0.05, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (0.9 + rand() * 0.35), scale);
    dummy.updateMatrix();
    treeMatrices.push(dummy.matrix.clone());
    treeColors.push(new THREE.Color(foliagePalette[Math.floor(rand() * foliagePalette.length)]));
  }

  // Biome Rocks / Sandstone Mesas / Rolling Hill Mounds (strictly clear of track)
  const biomeRockMatrices: THREE.Matrix4[] = [];
  const rockCount =
    level.atmosphere.biomeType === 'desert' ||
    level.atmosphere.biomeType === 'hills' ||
    level.atmosphere.biomeType === 'alpine'
      ? 45
      : 16;
  let rockAttempts = 0;
  while (biomeRockMatrices.length < rockCount && rockAttempts < 700) {
    rockAttempts++;
    const x = (rand() - 0.5) * 620 + 40;
    const z = (rand() - 0.5) * 620;
    if (level.atmosphere.hasOcean && x > 265) continue;
    const rScale = 4.0 + rand() * 8.0;
    if (!hasTrackClearance(x, z, rScale + 2.0)) continue;
    if (pitPlaced) {
      const dx = x - pitLaneTransform.position.x;
      const dz = z - pitLaneTransform.position.z;
      if (dx * dx + dz * dz < 36 * 36) continue;
    }
    dummy.position.set(x, -0.1, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(
      rScale,
      level.atmosphere.biomeType === 'desert' ? 5.0 + rand() * 10.0 : 1.8 + rand() * 4.5,
      rScale * (0.75 + rand() * 0.5)
    );
    dummy.updateMatrix();
    biomeRockMatrices.push(dummy.matrix.clone());
  }

  // Wind Turbines (objRadius = 10m, strictly clear of track)
  const rawTurbines = [
    { position: new THREE.Vector3(-145, -0.1, -185), rotationY: 0.4, scale: 1.0 },
    { position: new THREE.Vector3(-220, -0.1, -75), rotationY: 0.55, scale: 1.15 },
    { position: new THREE.Vector3(325, -0.1, -185), rotationY: -0.6, scale: 1.05 },
    { position: new THREE.Vector3(335, -0.1, 35), rotationY: -0.45, scale: 1.2 },
    { position: new THREE.Vector3(280, -0.1, 275), rotationY: -0.8, scale: 1.0 },
    { position: new THREE.Vector3(-225, -0.1, 260), rotationY: 0.7, scale: 1.1 },
  ];
  const turbineTransforms = rawTurbines.filter((wt) =>
    hasTrackClearance(wt.position.x, wt.position.z, 10.0)
  );

  // Minimap & Bounds
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const minimapPoints: { x: number; z: number }[] = [];

  for (let i = 0; i < N; i += 2) {
    const p = samples[i].point;
    minimapPoints.push({ x: p.x, z: p.z });
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  return {
    levelId: level.id,
    trackWidth,
    halfWidth,
    wallOffset,
    curve,
    samples,
    totalLength,
    roadGeometry,
    curbGeometry,
    shoulderGeometry,
    barrierGeometry,
    railGeometry,
    postMatrices,
    lightPoleMatrices,
    treeMatrices,
    treeColors,
    biomeRockMatrices,
    grandstandTransforms,
    archTransforms,
    flagTransforms,
    turbineTransforms,
    apexMarkerTransforms,
    pitLaneTransform,
    colliderVertices,
    colliderIndices,
    wallVertices,
    wallIndices,
    minimapPoints,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

const _seg = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _interpPt = new THREE.Vector3();
const _interpTan = new THREE.Vector3();
const _interpRight = new THREE.Vector3();
const _interpNormal = new THREE.Vector3();

/**
 * Samples the exact interpolated track spline height, banking normal, and lateral offset
 * directly beneath any world position so vehicles hug hills, dips, and banked turns with zero clipping.
 */
export function findClosestTrackPoint(
  track: TrackData,
  pos: THREE.Vector3,
  hintIndex?: number
): ClosestTrackResult {
  const { samples, halfWidth } = track;
  const N = samples.length;

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined) {
    const window = 32;
    for (let k = -window; k <= window; k++) {
      const idx = (hintIndex + k + N) % N;
      const p = samples[idx].point;
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    if (bestDistSq > 900) {
      for (let i = 0; i < N; i++) {
        const p = samples[i].point;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }
  } else {
    for (let i = 0; i < N; i++) {
      const p = samples[i].point;
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  // Project onto best adjacent segment for continuous sub-sample elevation & normal interpolation
  const sCur = samples[bestIdx];
  const sNext = samples[(bestIdx + 1) % N];
  const sPrev = samples[(bestIdx - 1 + N) % N];

  _rel.subVectors(pos, sCur.point);
  const alongNext = _rel.dot(sCur.tangent);

  let sA = sCur;
  let sB = sNext;
  if (alongNext < 0) {
    sA = sPrev;
    sB = sCur;
  }

  _seg.subVectors(sB.point, sA.point);
  const segLenSq = Math.max(0.0001, _seg.lengthSq());
  _rel.subVectors(pos, sA.point);
  const alpha = THREE.MathUtils.clamp(_rel.dot(_seg) / segLenSq, 0, 1);

  _interpPt.lerpVectors(sA.point, sB.point, alpha);
  _interpTan.lerpVectors(sA.tangent, sB.tangent, alpha).normalize();
  _interpRight.lerpVectors(sA.right, sB.right, alpha).normalize();
  _interpNormal.lerpVectors(sA.normal, sB.normal, alpha).normalize();

  _rel.subVectors(pos, _interpPt);
  const lateralOffset = _rel.dot(_interpRight);

  // Exact surface Y at this lateral offset on the banked road plane
  const clampedLat = THREE.MathUtils.clamp(lateralOffset, -track.wallOffset, track.wallOffset);
  let exactSurfaceY = _interpPt.y + _interpRight.y * clampedLat;
  // Account for 3D curb step height when riding on the rumble curbs
  const absLat = Math.abs(lateralOffset);
  if (absLat > halfWidth + 0.15 && absLat < halfWidth + CURB_WIDTH) {
    exactSurfaceY += 0.06;
  }

  const t = (sA.index + alpha) / N;

  return {
    sampleIndex: bestIdx,
    t: t >= 1 ? t - 1 : t,
    point: _interpPt.clone(),
    tangent: _interpTan.clone(),
    right: _interpRight.clone(),
    normal: _interpNormal.clone(),
    lateralOffset,
    exactSurfaceY,
    distanceSq: bestDistSq,
  };
}
