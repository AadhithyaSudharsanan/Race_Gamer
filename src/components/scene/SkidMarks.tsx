import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

const MAX_SKIDS = 560;
const SKID_LIFETIME_SEC = 14;

export class SkidMarkBuffer {
  public head = 0;
  public count = 0;
  public matrices: THREE.Matrix4[] = Array.from({ length: MAX_SKIDS }, () => new THREE.Matrix4());
  public ages: Float32Array = new Float32Array(MAX_SKIDS);
  public baseWidths: Float32Array = new Float32Array(MAX_SKIDS);
  public baseLengths: Float32Array = new Float32Array(MAX_SKIDS);
  public positions: THREE.Vector3[] = Array.from({ length: MAX_SKIDS }, () => new THREE.Vector3());
  public quaternions: THREE.Quaternion[] = Array.from(
    { length: MAX_SKIDS },
    () => new THREE.Quaternion()
  );

  private dummy = new THREE.Object3D();
  private quat = new THREE.Quaternion();
  private forwardVec = new THREE.Vector3();

  public push(
    position: THREE.Vector3,
    normal: THREE.Vector3,
    direction: THREE.Vector3,
    width = 0.28,
    length = 0.75
  ): void {
    const idx = this.head;
    this.positions[idx].copy(position).addScaledVector(normal, 0.028);

    this.forwardVec.copy(direction);
    if (this.forwardVec.lengthSq() < 0.001) {
      this.forwardVec.set(0, 0, -1);
    } else {
      this.forwardVec.normalize();
    }

    const right = new THREE.Vector3().crossVectors(this.forwardVec, normal).normalize();
    const orthoForward = new THREE.Vector3().crossVectors(normal, right).normalize();
    const m = new THREE.Matrix4().makeBasis(right, normal, orthoForward);
    this.quat.setFromRotationMatrix(m);

    this.quaternions[idx].copy(this.quat);
    this.baseWidths[idx] = width;
    this.baseLengths[idx] = length;
    this.ages[idx] = 0;

    this.dummy.position.copy(this.positions[idx]);
    this.dummy.quaternion.copy(this.quat);
    this.dummy.scale.set(width, 1, length);
    this.dummy.updateMatrix();
    this.matrices[idx].copy(this.dummy.matrix);

    this.head = (this.head + 1) % MAX_SKIDS;
    this.count = Math.min(MAX_SKIDS, this.count + 1);
  }

  public clear(): void {
    this.head = 0;
    this.count = 0;
    this.ages.fill(SKID_LIFETIME_SEC + 1);
  }
}

interface SkidMarksProps {
  buffer: SkidMarkBuffer;
}

export const SkidMarks: React.FC<SkidMarksProps> = ({ buffer }) => {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const zeroMat = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);

  const flatPlaneGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  useFrame((_, rawDelta) => {
    const mesh = instRef.current;
    if (!mesh) return;
    if (buffer.count === 0) {
      for (let i = 0; i < MAX_SKIDS; i++) {
        mesh.setMatrixAt(i, zeroMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }

    const dt = Math.min(rawDelta, 0.05);
    let anyActive = false;

    for (let i = 0; i < MAX_SKIDS; i++) {
      if (i >= buffer.count) {
        mesh.setMatrixAt(i, zeroMat);
        continue;
      }
      buffer.ages[i] += dt;
      const lifeRatio = 1 - buffer.ages[i] / SKID_LIFETIME_SEC;
      if (lifeRatio <= 0) {
        mesh.setMatrixAt(i, zeroMat);
        continue;
      }

      anyActive = true;
      // Gracefully taper width & fade visually as skid mark ages
      const widthScale = buffer.baseWidths[i] * Math.min(1, lifeRatio * 1.6);
      dummy.position.copy(buffer.positions[i]);
      dummy.quaternion.copy(buffer.quaternions[i]);
      dummy.scale.set(widthScale, 1, buffer.baseLengths[i]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    if (anyActive || buffer.count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={instRef} args={[flatPlaneGeo, undefined, MAX_SKIDS]} frustumCulled={false}>
      <meshBasicMaterial
        color="#09090b"
        transparent
        opacity={0.56}
        depthWrite={false}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </instancedMesh>
  );
};
