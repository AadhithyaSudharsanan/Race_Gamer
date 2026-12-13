import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

const MAX_PARTICLES = 280;

interface ParticleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  gravity: number;
  color: THREE.Color;
}

export class ParticlePool {
  public slots: ParticleSlot[];
  private cursor = 0;

  constructor() {
    this.slots = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      age: 0,
      maxAge: 1,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.2,
      endScale: 0.8,
      gravity: 0,
      color: new THREE.Color('#ffffff'),
    }));
  }

  public spawn(opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    gravity: number;
    hexColor: string;
  }): void {
    const s = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    s.active = true;
    s.age = 0;
    s.maxAge = opts.maxAge;
    s.x = opts.x;
    s.y = opts.y;
    s.z = opts.z;
    s.vx = opts.vx;
    s.vy = opts.vy;
    s.vz = opts.vz;
    s.startScale = opts.startScale;
    s.endScale = opts.endScale;
    s.gravity = opts.gravity;
    s.color.set(opts.hexColor);
  }

  public emitSmoke(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.spawn({
      x: pos.x + (Math.random() - 0.5) * 0.25,
      y: pos.y + 0.12,
      z: pos.z + (Math.random() - 0.5) * 0.25,
      vx: vel.x * 0.12 + (Math.random() - 0.5) * 1.4,
      vy: 0.9 + Math.random() * 0.9,
      vz: vel.z * 0.12 + (Math.random() - 0.5) * 1.4,
      maxAge: 0.55 + Math.random() * 0.25,
      startScale: 0.26,
      endScale: 1.05,
      gravity: -0.6,
      hexColor: '#e2e8f0',
    });
  }

  public emitDust(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.spawn({
      x: pos.x + (Math.random() - 0.5) * 0.35,
      y: pos.y + 0.1,
      z: pos.z + (Math.random() - 0.5) * 0.35,
      vx: vel.x * 0.15 + (Math.random() - 0.5) * 2.2,
      vy: 1.1 + Math.random() * 1.2,
      vz: vel.z * 0.15 + (Math.random() - 0.5) * 2.2,
      maxAge: 0.48 + Math.random() * 0.22,
      startScale: 0.22,
      endScale: 0.95,
      gravity: 2.2,
      hexColor: '#a18868',
    });
  }

  public emitSpray(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.spawn({
      x: pos.x + (Math.random() - 0.5) * 0.22,
      y: pos.y + 0.12,
      z: pos.z + (Math.random() - 0.5) * 0.22,
      vx: vel.x * 0.2 + (Math.random() - 0.5) * 1.8,
      vy: 1.4 + Math.random() * 1.4,
      vz: vel.z * 0.2 + (Math.random() - 0.5) * 1.8,
      maxAge: 0.36 + Math.random() * 0.16,
      startScale: 0.18,
      endScale: 0.72,
      gravity: 6.5,
      hexColor: '#bae6fd',
    });
  }

  public emitBoostTrail(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.spawn({
      x: pos.x + (Math.random() - 0.5) * 0.16,
      y: pos.y + (Math.random() - 0.5) * 0.12,
      z: pos.z + (Math.random() - 0.5) * 0.16,
      vx: -vel.x * 0.08 + (Math.random() - 0.5) * 0.8,
      vy: (Math.random() - 0.5) * 0.5,
      vz: -vel.z * 0.08 + (Math.random() - 0.5) * 0.8,
      maxAge: 0.22 + Math.random() * 0.12,
      startScale: 0.22,
      endScale: 0.04,
      gravity: -0.4,
      hexColor: Math.random() > 0.35 ? '#38bdf8' : '#fb923c',
    });
  }

  public emitSparks(pos: THREE.Vector3, vel: THREE.Vector3, count = 3): void {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.25,
        y: pos.y + 0.25,
        z: pos.z + (Math.random() - 0.5) * 0.25,
        vx: -vel.x * 0.2 + (Math.random() - 0.5) * 9.0,
        vy: 2.5 + Math.random() * 5.0,
        vz: -vel.z * 0.2 + (Math.random() - 0.5) * 9.0,
        maxAge: 0.26 + Math.random() * 0.16,
        startScale: 0.14,
        endScale: 0.02,
        gravity: 18.0,
        hexColor: i % 2 === 0 ? '#fbbf24' : '#fb923c',
      });
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots[i].active = false;
    }
  }
}

interface ParticlesProps {
  pool: ParticlePool;
}

export const Particles: React.FC<ParticlesProps> = ({ pool }) => {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const zeroMat = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);

  useFrame((_, rawDelta) => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDelta, 0.05);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = pool.slots[i];
      if (!s.active) {
        mesh.setMatrixAt(i, zeroMat);
        continue;
      }

      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        mesh.setMatrixAt(i, zeroMat);
        continue;
      }

      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const t = s.age / s.maxAge;
      const scale = s.startScale + (s.endScale - s.startScale) * t;
      const fadeScale = scale * (1 - t * 0.45);

      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.setScalar(Math.max(0.001, fadeScale));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, s.color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, MAX_PARTICLES]} frustumCulled={false}>
      <icosahedronGeometry args={[0.5, 0]} />
      <meshBasicMaterial transparent opacity={0.72} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
};

