import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Lightformer,
  MeshReflectorMaterial,
  OrbitControls,
} from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { LevelAtmosphere } from '../../game/levels';
import { EnvironmentPresetId, PaintOption, VehicleSpec } from '../../types/game';
import { SportsCarModel } from '../vehicles/SportsCarModel';
import { SuperbikeModel } from '../vehicles/SuperbikeModel';

interface GarageSceneProps {
  vehicleSpec: VehicleSpec;
  paint: PaintOption;
  atmosphere: LevelAtmosphere;
  envPreset: EnvironmentPresetId;
}

const STREAK_COUNT = 36;
const EMBER_COUNT = 110;

export const GarageScene: React.FC<GarageSceneProps> = ({
  vehicleSpec,
  paint,
  atmosphere,
  envPreset,
}) => {
  const { camera } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const turntableRef = useRef<THREE.Group>(null);
  const rimLightARef = useRef<THREE.PointLight>(null);
  const rimLightBRef = useRef<THREE.PointLight>(null);
  const streakInstRef = useRef<THREE.InstancedMesh>(null);
  const emberInstRef = useRef<THREE.InstancedMesh>(null);

  const zoomTargetDistRef = useRef(7.45);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const targetColorA = useMemo(() => new THREE.Color(), []);
  const targetColorB = useMemo(() => new THREE.Color(), []);

  const turntableScale = useMemo(
    () => (vehicleSpec.type === 'bike' ? 0.92 : 0.85),
    [vehicleSpec.type]
  );

  // Speed-light streaks sweeping around showroom perimeter
  const streaks = useMemo(
    () =>
      Array.from({ length: STREAK_COUNT }, (_, i) => ({
        angle: (i / STREAK_COUNT) * Math.PI * 2,
        radius: 12 + (i % 4) * 3.5,
        y: 0.35 + (i % 5) * 1.15,
        speed: 0.45 + (i % 3) * 0.22,
        len: 2.2 + (i % 4) * 1.1,
      })),
    []
  );

  // Drifting dust / ember particles floating through volumetric beams
  const embers = useMemo(
    () =>
      Array.from({ length: EMBER_COUNT }, () => ({
        x: (Math.random() - 0.5) * 20,
        y: Math.random() * 7.5,
        z: (Math.random() - 0.5) * 20,
        vy: 0.28 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.25,
        scale: 0.025 + Math.random() * 0.04,
      })),
    []
  );

  // Reset camera cleanly on mount (pulled-back three-quarter front framing)
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(4.8, 2.0, 5.4);
    cam.fov = 45;
    cam.lookAt(0, 0.2, 0);
    cam.updateProjectionMatrix();
  }, [camera]);

  // Subtle cinematic zoom easing when switching vehicle, paint, or biome
  useEffect(() => {
    zoomTargetDistRef.current = vehicleSpec.type === 'bike' ? 6.65 : 7.45;
  }, [vehicleSpec.id, vehicleSpec.type, paint.id, envPreset]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    // 1. Slow 360-degree turntable rotation
    if (turntableRef.current) {
      turntableRef.current.rotation.y += dt * 0.26;
    }

    // 2. Smoothly morph rim light colors to match livery paint & selected biome atmosphere
    targetColorA.set(paint.hex === '#f8fafc' ? '#38bdf8' : paint.hex);
    targetColorB.set(atmosphere.sunColor);
    if (rimLightARef.current) {
      rimLightARef.current.color.lerp(targetColorA, 1 - Math.exp(-4 * dt));
    }
    if (rimLightBRef.current) {
      rimLightBRef.current.color.lerp(targetColorB, 1 - Math.exp(-4 * dt));
    }

    // 3. Subtle cinematic camera zoom easing on selection changes
    if (controlsRef.current) {
      const ctrl = controlsRef.current;
      const offset = camera.position.clone().sub(ctrl.target);
      const curDist = offset.length();
      const breath = Math.sin(t * 0.45) * 0.12;
      const desired = zoomTargetDistRef.current + breath;
      if (Math.abs(curDist - desired) > 0.02) {
        const nextDist = THREE.MathUtils.lerp(curDist, desired, 1 - Math.exp(-2.8 * dt));
        offset.setLength(nextDist);
        camera.position.copy(ctrl.target).add(offset);
      }
    }

    // 4. Animate sweeping perimeter speed-light streaks
    if (streakInstRef.current) {
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = streaks[i];
        s.angle += s.speed * dt;
        const x = Math.cos(s.angle) * s.radius;
        const z = Math.sin(s.angle) * s.radius;
        dummy.position.set(x, s.y, z);
        dummy.rotation.set(0, -s.angle, 0);
        dummy.scale.set(0.05, 0.04, s.len);
        dummy.updateMatrix();
        streakInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      streakInstRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Animate drifting ember / dust particles
    if (emberInstRef.current) {
      for (let i = 0; i < EMBER_COUNT; i++) {
        const e = embers[i];
        e.y += e.vy * dt;
        e.x += e.vx * dt;
        if (e.y > 7.5) e.y = 0.1;
        dummy.position.set(e.x, e.y, e.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(e.scale);
        dummy.updateMatrix();
        emberInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      emberInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const haloHex = paint.hex === '#f8fafc' ? '#38bdf8' : paint.hex;
  const biomeAccent = atmosphere.hasRain
    ? '#38bdf8'
    : atmosphere.biomeType === 'desert'
      ? '#f97316'
      : atmosphere.isNightOrDusk
        ? '#ec4899'
        : '#60a5fa';

  return (
    <>
      <color attach="background" args={['#060913']} />
      <fog attach="fog" args={['#060913', 13, 38]} />

      {/* Showroom Key & Rim Lighting */}
      <ambientLight intensity={0.42} />
      <directionalLight
        position={[5, 11, 6]}
        intensity={2.2}
        color="#f8fafc"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
      />
      <pointLight ref={rimLightARef} position={[-4.5, 2.6, -3.5]} intensity={24} distance={16} />
      <pointLight ref={rimLightBRef} position={[4.5, 3.0, -4.0]} intensity={20} distance={16} />

      {/* Showroom Softbox & Color-Tinted Reflections */}
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer
            form="rect"
            intensity={3.0}
            color="#ffffff"
            rotation-x={Math.PI / 2}
            position={[0, 6, -6]}
            scale={[14, 3, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2.2}
            color={haloHex}
            rotation-y={Math.PI / 2}
            position={[-7, 2.5, 0]}
            scale={[12, 2.2, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2.0}
            color={biomeAccent}
            rotation-y={-Math.PI / 2}
            position={[7, 2.5, 0]}
            scale={[12, 2.2, 1]}
          />
          <Lightformer
            form="ring"
            intensity={1.6}
            color="#bae6fd"
            rotation-x={Math.PI / 2}
            position={[0, 8, 0]}
            scale={7}
          />
        </group>
      </Environment>

      {/* Overhead Volumetric Light Beam Cones */}
      {[-3.2, 3.2].map((bx, idx) => (
        <mesh
          key={`beam-${idx}`}
          position={[bx * 0.45, 4.6, -0.5]}
          rotation={[0, 0, bx < 0 ? -0.22 : 0.22]}
        >
          <coneGeometry args={[3.4, 9.5, 24, 1, true]} />
          <meshBasicMaterial
            color={idx === 0 ? haloHex : biomeAccent}
            transparent
            opacity={0.055}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* Rotating 360° Turntable Pedestal + Active Vehicle */}
      <group position={[0, -0.35, 0]} ref={turntableRef}>
        <group scale={turntableScale}>
          {vehicleSpec.type === 'car' ? (
            <SportsCarModel paint={paint} bodyStyle={vehicleSpec.bodyStyle} />
          ) : (
            <SuperbikeModel paint={paint} bodyStyle={vehicleSpec.bodyStyle} />
          )}
        </group>

        <ContactShadows
          position={[0, 0.008, 0]}
          opacity={0.7}
          scale={8.5}
          blur={1.8}
          far={4}
          resolution={512}
          color="#000000"
        />

        {/* Glossy Dark Carbon Turntable Disc */}
        <mesh position={[0, -0.06, 0]} receiveShadow>
          <cylinderGeometry args={[3.0, 3.2, 0.12, 64]} />
          <meshStandardMaterial color="#0b101d" roughness={0.2} metalness={0.7} />
        </mesh>
        {/* Glowing Livery-Matched LED Ring */}
        <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.88, 3.0, 64]} />
          <meshStandardMaterial
            color={haloHex}
            emissive={haloHex}
            emissiveIntensity={2.6}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Glossy Reflective Dark Showroom Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.47, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <MeshReflectorMaterial
          mirror={0.55}
          blur={[280, 90]}
          resolution={512}
          mixBlur={0.9}
          mixStrength={20}
          roughness={0.55}
          depthScale={1.0}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#070b14"
          metalness={0.55}
        />
      </mesh>

      {/* Distant Showroom Track Floodlight Towers */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const ang = (i / 6) * Math.PI * 2 + 0.35;
        const dist = 19;
        return (
          <group
            key={`tower-${i}`}
            position={[Math.cos(ang) * dist, -0.44, Math.sin(ang) * dist]}
            rotation={[0, -ang + Math.PI / 2, 0]}
          >
            <mesh position={[0, 4.5, 0]}>
              <cylinderGeometry args={[0.1, 0.16, 9, 8]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[0, 8.8, 0.3]}>
              <boxGeometry args={[2.2, 0.36, 0.22]} />
              <meshStandardMaterial
                color="#ffffff"
                emissive={i % 2 === 0 ? biomeAccent : '#e0f2fe'}
                emissiveIntensity={2.4}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Animated Speed-Light Streaks */}
      <instancedMesh ref={streakInstRef} args={[undefined, undefined, STREAK_COUNT]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={biomeAccent} toneMapped={false} transparent opacity={0.72} />
      </instancedMesh>

      {/* Drifting Showroom Ember / Dust Particles */}
      <instancedMesh ref={emberInstRef} args={[undefined, undefined, EMBER_COUNT]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color={haloHex} toneMapped={false} transparent opacity={0.65} />
      </instancedMesh>

      <OrbitControls
        ref={controlsRef}
        target={[0, 0.2, 0]}
        enablePan={false}
        minDistance={4.2}
        maxDistance={9.5}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.45}
        autoRotate
        autoRotateSpeed={0.55}
        enableDamping
        dampingFactor={0.06}
      />

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1.02} luminanceSmoothing={0.22} intensity={0.88} />
        <Vignette eskil={false} offset={0.2} darkness={0.48} />
      </EffectComposer>
    </>
  );
};
