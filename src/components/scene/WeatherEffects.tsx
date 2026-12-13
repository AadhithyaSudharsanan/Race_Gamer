import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

const RAIN_COUNT = 420;
const BOX_XZ = 72;
const BOX_Y = 26;

export const RainEffect: React.FC = () => {
  const { camera } = useThree();
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const drops = useMemo(() => {
    return Array.from({ length: RAIN_COUNT }, () => ({
      ox: (Math.random() - 0.5) * BOX_XZ,
      y: Math.random() * BOX_Y,
      oz: (Math.random() - 0.5) * BOX_XZ,
      speed: 28 + Math.random() * 14,
      len: 0.75 + Math.random() * 0.55,
    }));
  }, []);

  useFrame((_, rawDelta) => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDelta, 0.05);
    const cx = camera.position.x;
    const cy = Math.max(0, camera.position.y - 4);
    const cz = camera.position.z;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const d = drops[i];
      d.y -= d.speed * dt;
      d.ox -= 2.2 * dt;
      if (d.y < 0) d.y += BOX_Y;
      if (d.ox < -BOX_XZ / 2) d.ox += BOX_XZ;

      dummy.position.set(cx + d.ox, cy + d.y, cz + d.oz);
      dummy.rotation.set(0, 0, 0.08);
      dummy.scale.set(1, d.len, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, RAIN_COUNT]} frustumCulled={false}>
      <boxGeometry args={[0.022, 1.0, 0.022]} />
      <meshBasicMaterial color="#dbeafe" transparent opacity={0.44} depthWrite={false} />
    </instancedMesh>
  );
};

const CLOUD_COUNT = 26;

export const SkyClouds: React.FC<{ color?: string; opacity?: number }> = ({
  color = '#ffffff',
  opacity = 0.78,
}) => {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const clouds = useMemo(() => {
    return Array.from({ length: CLOUD_COUNT }, (_, i) => ({
      x: ((i % 7) - 3) * 140 + (Math.random() - 0.5) * 60,
      y: 120 + (i % 4) * 18 + Math.random() * 12,
      z: (Math.floor(i / 7) - 1.5) * 190 + (Math.random() - 0.5) * 60,
      sx: 38 + Math.random() * 34,
      sy: 9 + Math.random() * 7,
      sz: 24 + Math.random() * 20,
      speed: 2.5 + Math.random() * 2.2,
      rotY: Math.random() * Math.PI,
    }));
  }, []);

  useFrame((_, rawDelta) => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDelta, 0.05);

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = clouds[i];
      c.x += c.speed * dt;
      if (c.x > 520) c.x = -520;

      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, CLOUD_COUNT]} frustumCulled={false}>
      <dodecahedronGeometry args={[1, 1]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </instancedMesh>
  );
};
