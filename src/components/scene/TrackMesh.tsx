import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TrackData } from '../../game/track';
import { LevelAtmosphere, LevelConfig } from '../../game/levels';
import {
  createAsphaltDetailMaps,
  createAsphaltTexture,
  createBillboardTexture,
  createCheckerTexture,
  createFlagTexture,
  createGantryBannerTexture,
  createTerrainTexture,
} from '../../game/textures';
import { RainEffect, SkyClouds } from './WeatherEffects';

interface TrackMeshProps {
  track: TrackData;
  level: LevelConfig;
  atmosphere: LevelAtmosphere;
}

export const TrackMesh: React.FC<TrackMeshProps> = ({ track, level, atmosphere }) => {
  const postInstRef = useRef<THREE.InstancedMesh>(null);
  const poleInstRef = useRef<THREE.InstancedMesh>(null);
  const lampInstRef = useRef<THREE.InstancedMesh>(null);
  const trunkInstRef = useRef<THREE.InstancedMesh>(null);
  const canopyCenterRef = useRef<THREE.InstancedMesh>(null);
  const canopyLeftRef = useRef<THREE.InstancedMesh>(null);
  const canopyRightRef = useRef<THREE.InstancedMesh>(null);
  const rockInstRef = useRef<THREE.InstancedMesh>(null);

  const turbineRotorRefs = useRef<(THREE.Group | null)[]>([]);
  const flagMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const gantryLightRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const apexGlowRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const animTimeRef = useRef(0);

  // Preallocated scratch objects for zero-GC 60 FPS foliage breeze animation
  const swayScratch = useMemo(
    () => ({
      swayMat: new THREE.Matrix4(),
      resMat: new THREE.Matrix4(),
      euler: new THREE.Euler(),
      quat: new THREE.Quaternion(),
      zeroPos: new THREE.Vector3(0, 0, 0),
      unitScale: new THREE.Vector3(1, 1, 1),
    }),
    []
  );

  const isWet = Boolean(atmosphere.isWetAsphalt);
  const biome = atmosphere.biomeType;
  const asphaltTex = useMemo(() => createAsphaltTexture(isWet), [isWet]);
  const { roughnessMap, bumpMap } = useMemo(() => createAsphaltDetailMaps(isWet), [isWet]);
  const terrainTex = useMemo(
    () => createTerrainTexture(atmosphere.terrainPrimary, atmosphere.terrainSecondary),
    [atmosphere.terrainPrimary, atmosphere.terrainSecondary]
  );
  const checkerTex = useMemo(() => createCheckerTexture(), []);
  const bannerTex = useMemo(
    () => createGantryBannerTexture(`LVL ${level.id} // ${level.name}`),
    [level.id, level.name]
  );
  const archTextures = useMemo(
    () => track.archTransforms.map((a) => createGantryBannerTexture(a.label)),
    [track.archTransforms]
  );
  const billboardTex = useMemo(() => createBillboardTexture(), []);
  const checkerFlagTex = useMemo(() => createFlagTexture(true), []);
  const racingFlagTex = useMemo(() => createFlagTexture(false), []);

  const flagGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.6, 0.9, 10, 4);
    g.translate(0.8, 0, 0);
    return g;
  }, []);

  // Distant mountain silhouette ring around horizon
  const mountainPeaks = useMemo(() => {
    const peaks: { x: number; z: number; radius: number; height: number; rot: number }[] = [];
    const count = 36;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const dist = 500 + (i % 3) * 65;
      // Leave east horizon open on coastal ocean track
      if (atmosphere.hasOcean && Math.cos(angle) > 0.35) continue;
      peaks.push({
        x: Math.cos(angle) * dist + 40,
        z: Math.sin(angle) * dist,
        radius: 95 + (i % 4) * 28,
        height: 75 + (i % 5) * 32,
        rot: angle,
      });
    }
    return peaks;
  }, [atmosphere.hasOcean]);

  const startSample = track.samples[0];
  const gantryRotationY = useMemo(
    () => Math.atan2(startSample.tangent.x, startSample.tangent.z),
    [startSample]
  );

  // Precompute base canopy matrices so useFrame breeze sway does zero allocations
  const baseCanopyMats = useMemo(() => {
    const offsetMat = new THREE.Matrix4();
    return track.treeMatrices.map((mat) => {
      const center = new THREE.Matrix4();
      const left = new THREE.Matrix4();
      const right = new THREE.Matrix4();
      if (biome === 'coastal') {
        offsetMat.makeTranslation(0, 6.2, 0);
        center.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(-1.35, 5.7, 0.35);
        left.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(1.35, 5.7, -0.35);
        right.copy(mat).multiply(offsetMat);
      } else if (biome === 'desert') {
        offsetMat.makeTranslation(0, 3.6, 0);
        center.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(-0.6, 2.3, 0);
        left.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(0.6, 2.6, 0);
        right.copy(mat).multiply(offsetMat);
      } else {
        offsetMat.makeTranslation(0, 4.9, 0);
        center.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(-1.15, 4.0, 0.5);
        left.copy(mat).multiply(offsetMat);
        offsetMat.makeTranslation(1.1, 4.2, -0.45);
        right.copy(mat).multiply(offsetMat);
      }
      return { center, left, right };
    });
  }, [track, biome]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const offsetMat = new THREE.Matrix4();

    if (postInstRef.current) {
      track.postMatrices.forEach((mat, i) => {
        postInstRef.current!.setMatrixAt(i, mat);
      });
      postInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (poleInstRef.current && lampInstRef.current) {
      track.lightPoleMatrices.forEach((mat, i) => {
        offsetMat.makeTranslation(0, 4.8, 0);
        dummy.matrix.copy(mat).multiply(offsetMat);
        poleInstRef.current!.setMatrixAt(i, dummy.matrix);

        offsetMat.makeTranslation(0, 9.6, 1.4);
        dummy.matrix.copy(mat).multiply(offsetMat);
        lampInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      poleInstRef.current.instanceMatrix.needsUpdate = true;
      lampInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (
      trunkInstRef.current &&
      canopyCenterRef.current &&
      canopyLeftRef.current &&
      canopyRightRef.current
    ) {
      track.treeMatrices.forEach((mat, i) => {
        const col = track.treeColors[i];

        if (biome === 'coastal') {
          offsetMat.makeTranslation(0, 3.0, 0);
        } else {
          offsetMat.makeTranslation(0, 1.8, 0);
        }
        dummy.matrix.copy(mat).multiply(offsetMat);
        trunkInstRef.current!.setMatrixAt(i, dummy.matrix);

        canopyCenterRef.current!.setMatrixAt(i, baseCanopyMats[i].center);
        canopyCenterRef.current!.setColorAt(i, col);
        canopyLeftRef.current!.setMatrixAt(i, baseCanopyMats[i].left);
        canopyLeftRef.current!.setColorAt(i, col);
        canopyRightRef.current!.setMatrixAt(i, baseCanopyMats[i].right);
        canopyRightRef.current!.setColorAt(i, col);
      });

      trunkInstRef.current.instanceMatrix.needsUpdate = true;
      canopyCenterRef.current.instanceMatrix.needsUpdate = true;
      canopyLeftRef.current.instanceMatrix.needsUpdate = true;
      canopyRightRef.current.instanceMatrix.needsUpdate = true;
      if (canopyCenterRef.current.instanceColor) canopyCenterRef.current.instanceColor.needsUpdate = true;
      if (canopyLeftRef.current.instanceColor) canopyLeftRef.current.instanceColor.needsUpdate = true;
      if (canopyRightRef.current.instanceColor) canopyRightRef.current.instanceColor.needsUpdate = true;
    }

    if (rockInstRef.current) {
      track.biomeRockMatrices.forEach((mat, i) => {
        rockInstRef.current!.setMatrixAt(i, mat);
      });
      rockInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [track, biome, baseCanopyMats]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    animTimeRef.current += dt;
    const t = animTimeRef.current;

    // 1. Rotate wind turbines smoothly at realistic RPM
    for (let i = 0; i < turbineRotorRefs.current.length; i++) {
      const rotor = turbineRotorRefs.current[i];
      if (rotor) {
        rotor.rotation.z -= dt * (1.25 + (i % 3) * 0.24);
      }
    }

    // 2. Scroll animated stadium LED billboards
    billboardTex.offset.x = (t * 0.28) % 1;

    // 3. Cloth vertex ripple + pole sway on waving trackside flags
    const flagPos = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < flagPos.count; v++) {
      const vx = flagPos.getX(v);
      const vy = flagPos.getY(v);
      const wave = Math.sin(vx * 3.8 - t * 8.2 + vy * 1.1) * 0.16 * (vx / 1.6);
      flagPos.setZ(v, wave);
    }
    flagPos.needsUpdate = true;

    for (let i = 0; i < flagMeshRefs.current.length; i++) {
      const flag = flagMeshRefs.current[i];
      if (flag) {
        flag.rotation.y = Math.sin(t * 2.6 + i * 0.9) * 0.22;
      }
    }

    // 4. Sway tree canopies gently in the breeze (skip rigid desert cacti)
    if (
      biome !== 'desert' &&
      canopyCenterRef.current &&
      canopyLeftRef.current &&
      canopyRightRef.current
    ) {
      const windGain = biome === 'rain' ? 0.075 : 0.042;
      for (let i = 0; i < baseCanopyMats.length; i++) {
        const sx = Math.sin(t * 1.7 + i * 0.63) * windGain;
        const sz = Math.cos(t * 1.3 + i * 0.81) * windGain * 0.75;
        swayScratch.euler.set(sx, 0, sz);
        swayScratch.quat.setFromEuler(swayScratch.euler);
        swayScratch.swayMat.compose(swayScratch.zeroPos, swayScratch.quat, swayScratch.unitScale);

        swayScratch.resMat.multiplyMatrices(baseCanopyMats[i].center, swayScratch.swayMat);
        canopyCenterRef.current.setMatrixAt(i, swayScratch.resMat);

        swayScratch.resMat.multiplyMatrices(baseCanopyMats[i].left, swayScratch.swayMat);
        canopyLeftRef.current.setMatrixAt(i, swayScratch.resMat);

        swayScratch.resMat.multiplyMatrices(baseCanopyMats[i].right, swayScratch.swayMat);
        canopyRightRef.current.setMatrixAt(i, swayScratch.resMat);
      }
      canopyCenterRef.current.instanceMatrix.needsUpdate = true;
      canopyLeftRef.current.instanceMatrix.needsUpdate = true;
      canopyRightRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Sequential pulse on start/finish gantry lights
    const activePhase = Math.floor(t * 4) % 5;
    for (let i = 0; i < 5; i++) {
      const mat = gantryLightRefs.current[i];
      if (mat) {
        const isLit = i <= activePhase || activePhase === 4;
        mat.emissiveIntensity = isLit ? 3.4 : 0.65;
      }
    }

    // 6. Pulse corner apex checkpoint markers
    for (let i = 0; i < apexGlowRefs.current.length; i++) {
      const mat = apexGlowRefs.current[i];
      if (mat) {
        mat.emissiveIntensity = 1.6 + Math.sin(t * 4.5 + i * 0.8) * 0.85;
      }
    }
  });

  const isNight = atmosphere.isNightOrDusk;
  const neonCurbs = Boolean(atmosphere.neonCurbs);

  return (
    <group>
      {/* Layered PBR Terrain Ground cleanly recessed at y = 0.0 below road surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[40, 0.0, 0]} receiveShadow>
        <planeGeometry args={[1500, 1500]} />
        <meshStandardMaterial map={terrainTex} roughness={0.94} metalness={0.02} />
      </mesh>

      {/* Coastal Ocean Plane on Coastal / Sunset Level */}
      {atmosphere.hasOcean && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[680, -0.02, 0]}>
          <planeGeometry args={[860, 1500]} />
          <meshPhysicalMaterial
            color="#0284c7"
            roughness={0.14}
            metalness={0.25}
            clearcoat={0.9}
            envMapIntensity={1.6}
          />
        </mesh>
      )}

      {/* Distant Mountain Silhouettes (with snow caps on Alpine biome) */}
      {mountainPeaks.map((m, idx) => (
        <group key={`mt-${idx}`} position={[m.x, m.height * 0.42 - 1, m.z]} rotation={[0, m.rot, 0]}>
          <mesh>
            <coneGeometry args={[m.radius, m.height, 6]} />
            <meshStandardMaterial
              color={atmosphere.mountainColor}
              roughness={0.95}
              metalness={0.05}
            />
          </mesh>
          {biome === 'alpine' && (
            <mesh position={[0, m.height * 0.28, 0]}>
              <coneGeometry args={[m.radius * 0.44, m.height * 0.44, 6]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.7} />
            </mesh>
          )}
        </group>
      ))}

      {/* Falling Rain Streaks + Drifting Sky Clouds */}
      {atmosphere.hasRain && <RainEffect />}
      <SkyClouds
        color={
          atmosphere.theme === 'sunset'
            ? '#fed7aa'
            : atmosphere.hasRain
              ? '#64748b'
              : atmosphere.isNightOrDusk
                ? '#1e293b'
                : '#ffffff'
        }
        opacity={atmosphere.isNightOrDusk ? 0.35 : 0.72}
      />

      {/* Asphalt Circuit Surface (Wet-look glossy reflections on Rainy biome!) */}
      <mesh geometry={track.roadGeometry} receiveShadow>
        <meshStandardMaterial
          map={asphaltTex}
          roughnessMap={roughnessMap}
          bumpMap={bumpMap}
          bumpScale={isWet ? 0.018 : 0.035}
          roughness={isWet ? 0.28 : 0.74}
          metalness={isWet ? 0.24 : 0.08}
          envMapIntensity={isWet ? 2.15 : 1.15}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* 3D Beveled Rumble Curbs (illuminated on Neon Dusk / Night) */}
      <mesh geometry={track.curbGeometry} receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.58}
          metalness={0.06}
          emissive={neonCurbs ? '#38bdf8' : '#000000'}
          emissiveIntensity={neonCurbs ? 0.32 : 0}
        />
      </mesh>

      {/* Gravel / Concrete Shoulder Runoff & Solid Roadbed Embankment Skirt */}
      <mesh geometry={track.shoulderGeometry} receiveShadow>
        <meshStandardMaterial color="#57534e" roughness={0.92} metalness={0.05} />
      </mesh>

      {/* Solid 3D Concrete Jersey Barriers */}
      <mesh geometry={track.barrierGeometry} castShadow receiveShadow>
        <meshStandardMaterial color="#cbd5e1" roughness={0.78} metalness={0.08} />
      </mesh>

      {/* Steel Top Guardrails */}
      <mesh geometry={track.railGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#e2e8f0"
          metalness={0.78}
          roughness={0.28}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Guardrail Posts */}
      <instancedMesh
        ref={postInstRef}
        args={[undefined, undefined, track.postMatrices.length]}
        castShadow
      >
        <boxGeometry args={[0.16, 0.65, 0.16]} />
        <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} />
      </instancedMesh>

      {/* Trackside Floodlight Poles */}
      <instancedMesh
        ref={poleInstRef}
        args={[undefined, undefined, track.lightPoleMatrices.length]}
        castShadow
      >
        <cylinderGeometry args={[0.14, 0.22, 9.6, 10]} />
        <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
      </instancedMesh>
      <instancedMesh
        ref={lampInstRef}
        args={[undefined, undefined, track.lightPoleMatrices.length]}
      >
        <boxGeometry args={[1.6, 0.24, 3.0]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={isNight ? '#e0f2fe' : '#fef9c3'}
          emissiveIntensity={isNight ? 3.2 : 1.45}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Biome-Adaptive Roadside Foliage (Broadleaf, Alpine Pine, Coastal Palms, Desert Cacti) */}
      <instancedMesh
        ref={trunkInstRef}
        args={[undefined, undefined, track.treeMatrices.length]}
        castShadow
      >
        <cylinderGeometry
          args={
            biome === 'coastal'
              ? [0.16, 0.28, 6.2, 7]
              : biome === 'desert'
                ? [0.24, 0.28, 3.6, 8]
                : [0.26, 0.44, 3.6, 7]
          }
        />
        <meshStandardMaterial
          color={biome === 'desert' ? '#3f6a34' : biome === 'coastal' ? '#7c583a' : '#5c4033'}
          roughness={0.9}
        />
      </instancedMesh>
      <instancedMesh
        ref={canopyCenterRef}
        args={[undefined, undefined, track.treeMatrices.length]}
        castShadow
        receiveShadow
      >
        {biome === 'alpine' ? (
          <coneGeometry args={[2.1, 4.6, 8]} />
        ) : biome === 'coastal' ? (
          <cylinderGeometry args={[2.6, 0.2, 0.7, 7]} />
        ) : biome === 'desert' ? (
          <sphereGeometry args={[0.26, 8, 8]} />
        ) : (
          <dodecahedronGeometry args={[2.35, 1]} />
        )}
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={canopyLeftRef}
        args={[undefined, undefined, track.treeMatrices.length]}
        castShadow
        receiveShadow
      >
        {biome === 'alpine' ? (
          <coneGeometry args={[1.5, 3.4, 8]} />
        ) : biome === 'coastal' ? (
          <boxGeometry args={[2.3, 0.14, 0.9]} />
        ) : biome === 'desert' ? (
          <capsuleGeometry args={[0.16, 0.9, 6, 8]} />
        ) : (
          <dodecahedronGeometry args={[1.65, 1]} />
        )}
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={canopyRightRef}
        args={[undefined, undefined, track.treeMatrices.length]}
        castShadow
        receiveShadow
      >
        {biome === 'alpine' ? (
          <coneGeometry args={[1.55, 3.6, 8]} />
        ) : biome === 'coastal' ? (
          <boxGeometry args={[2.3, 0.14, 0.9]} />
        ) : biome === 'desert' ? (
          <capsuleGeometry args={[0.16, 1.0, 6, 8]} />
        ) : (
          <dodecahedronGeometry args={[1.7, 1]} />
        )}
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {/* Biome-Adaptive Mesas / Hill Mounds / Boulders */}
      {track.biomeRockMatrices.length > 0 && (
        <instancedMesh
          ref={rockInstRef}
          args={[undefined, undefined, track.biomeRockMatrices.length]}
          castShadow
          receiveShadow
        >
          {biome === 'desert' ? (
            <cylinderGeometry args={[0.68, 1.05, 1.0, 7]} />
          ) : (
            <dodecahedronGeometry args={[1.0, 1]} />
          )}
          <meshStandardMaterial
            color={
              biome === 'desert'
                ? '#b45334'
                : biome === 'hills'
                  ? '#467438'
                  : biome === 'alpine'
                    ? '#64748b'
                    : '#57534e'
            }
            roughness={0.92}
          />
        </instancedMesh>
      )}

      {/* Pit Lane Garage Complex (parallel to straightaway, clear of spline corridor) */}
      {track.pitLaneTransform.position.y > -100 && (
        <group
          position={track.pitLaneTransform.position}
          rotation={[0, track.pitLaneTransform.rotationY, 0]}
        >
          <mesh position={[0, 2.8, 0]} castShadow receiveShadow>
            <boxGeometry args={[44, 5.6, 8.5]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.55} metalness={0.15} />
          </mesh>
          <mesh position={[0, 5.8, 1.4]} castShadow>
            <boxGeometry args={[46, 0.45, 12.0]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
          </mesh>
          {[-15, -7.5, 0, 7.5, 15].map((bx) => (
            <mesh key={bx} position={[bx, 1.85, 4.3]}>
              <boxGeometry args={[5.6, 3.3, 0.15]} />
              <meshStandardMaterial
                color="#1e293b"
                emissive="#fef08a"
                emissiveIntensity={isNight ? 1.4 : 0.35}
              />
            </mesh>
          ))}
          <mesh position={[-15, 9.2, -1.5]} castShadow>
            <boxGeometry args={[8.2, 7.2, 6.2]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.45} />
          </mesh>
          <mesh position={[-15, 10.6, 1.68]}>
            <boxGeometry args={[6.8, 2.2, 0.12]} />
            <meshStandardMaterial
              color="#020617"
              emissive="#38bdf8"
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* Trackside Grandstands + Animated Stadium Billboards */}
      {track.grandstandTransforms.map((gs, idx) => (
        <group key={idx} position={gs.position} rotation={[0, gs.rotationY, 0]}>
          {[0, 1, 2, 3].map((tier) => (
            <mesh
              key={tier}
              position={[0, 0.9 + tier * 1.15, -tier * 1.8]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[32, 0.9, 2.0]} />
              <meshStandardMaterial
                color={tier % 2 === 0 ? '#e2e8f0' : '#cbd5e1'}
                roughness={0.75}
              />
            </mesh>
          ))}
          {[0, 1, 2, 3].map((tier) => (
            <mesh key={`seat-${tier}`} position={[0, 1.45 + tier * 1.15, -tier * 1.8 + 0.15]}>
              <boxGeometry args={[30.5, 0.25, 0.8]} />
              <meshStandardMaterial
                color={tier % 2 === 0 ? '#dc2626' : '#2563eb'}
                roughness={0.5}
              />
            </mesh>
          ))}
          <mesh position={[0, 6.8, -3.2]} rotation={[0.14, 0, 0]} castShadow>
            <boxGeometry args={[33, 0.35, 9.5]} />
            <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[0, 7.65, 1.35]}>
            <planeGeometry args={[28, 1.75]} />
            <meshStandardMaterial
              map={billboardTex}
              emissive="#ffffff"
              emissiveMap={billboardTex}
              emissiveIntensity={isNight ? 1.55 : 0.85}
              roughness={0.3}
            />
          </mesh>
          {[-14, 0, 14].map((xCol) => (
            <mesh key={xCol} position={[xCol, 3.4, -6.2]} castShadow>
              <cylinderGeometry args={[0.28, 0.28, 6.8, 10]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Overhead Sponsor Arches around the Circuit (clear >= 8.2m above road) */}
      {track.archTransforms.map((arch, idx) => (
        <group
          key={`arch-${idx}`}
          position={[arch.position.x, arch.position.y, arch.position.z]}
          rotation={[0, arch.rotationY, 0]}
        >
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * (track.halfWidth + 2.6), 4.8, 0]} castShadow>
              <boxGeometry args={[0.7, 9.6, 0.7]} />
              <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, 9.1, 0]} castShadow>
            <boxGeometry args={[track.trackWidth + 5.8, 1.35, 0.9]} />
            <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 9.1, 0.48]}>
            <planeGeometry args={[track.trackWidth + 4.0, 1.15]} />
            <meshStandardMaterial
              map={archTextures[idx]}
              emissive="#ffffff"
              emissiveMap={archTextures[idx]}
              emissiveIntensity={isNight ? 0.9 : 0.25}
            />
          </mesh>
          <mesh position={[0, 9.1, -0.48]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[track.trackWidth + 4.0, 1.15]} />
            <meshStandardMaterial
              map={archTextures[idx]}
              emissive="#ffffff"
              emissiveMap={archTextures[idx]}
              emissiveIntensity={isNight ? 0.9 : 0.25}
            />
          </mesh>
        </group>
      ))}

      {/* Waving Trackside Flags */}
      {track.flagTransforms.map((f, idx) => (
        <group key={`flag-${idx}`} position={f.position} rotation={[0, f.rotationY, 0]}>
          <mesh position={[0, 2.4, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.06, 4.8, 8]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
          </mesh>
          <mesh
            ref={(el) => {
              flagMeshRefs.current[idx] = el;
            }}
            geometry={flagGeo}
            position={[0, 4.3, 0]}
          >
            <meshStandardMaterial
              map={f.isCheckered ? checkerFlagTex : racingFlagTex}
              side={THREE.DoubleSide}
              roughness={0.65}
            />
          </mesh>
        </group>
      ))}

      {/* Glowing Corner Apex / Checkpoint Markers */}
      {track.apexMarkerTransforms.map((ap, idx) => (
        <group key={`apex-${idx}`} position={ap.position} rotation={[0, ap.rotationY, 0]}>
          <mesh position={[0, 0.65, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.28, 1.3, 12]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[0, 1.38, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.28, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                apexGlowRefs.current[idx] = el;
              }}
              color="#38bdf8"
              emissive={ap.sector === 0 ? '#22c55e' : ap.sector === 1 ? '#38bdf8' : '#f59e0b'}
              emissiveIntensity={2.0}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Rotating Scenic Wind Turbines */}
      {track.turbineTransforms.map((wt, idx) => (
        <group
          key={`wt-${idx}`}
          position={wt.position}
          rotation={[0, wt.rotationY, 0]}
          scale={wt.scale}
        >
          <mesh position={[0, 18, 0]} castShadow>
            <cylinderGeometry args={[0.65, 1.35, 36, 12]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.15} />
          </mesh>
          <mesh position={[0, 36.2, 0.6]} castShadow>
            <boxGeometry args={[1.6, 1.6, 3.6]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
          <group
            position={[0, 36.2, 2.5]}
            ref={(el) => {
              turbineRotorRefs.current[idx] = el;
            }}
          >
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.75, 1.4, 12]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.3} />
            </mesh>
            {[0, 1, 2].map((b) => (
              <group key={b} rotation={[0, 0, (b * Math.PI * 2) / 3]}>
                <mesh position={[0, 7.2, 0]} castShadow>
                  <boxGeometry args={[0.55, 14.0, 0.14]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.28} />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      ))}

      {/* Start / Finish Checkered Line & Animated Overhead Gantry */}
      <group
        position={[startSample.point.x, startSample.point.y, startSample.point.z]}
        rotation={[0, gantryRotationY, 0]}
      >
        <mesh position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[track.trackWidth - 0.6, 3.2]} />
          <meshStandardMaterial map={checkerTex} roughness={0.7} />
        </mesh>

        {[-1, 1].map((side) => (
          <group key={side} position={[side * (track.halfWidth + 2.6), 0, 0]}>
            <mesh position={[0, 5.0, 0]} castShadow>
              <boxGeometry args={[0.85, 10.0, 0.85]} />
              <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.4, 0]} castShadow>
              <boxGeometry args={[1.5, 0.8, 1.5]} />
              <meshStandardMaterial color="#475569" roughness={0.5} />
            </mesh>
          </group>
        ))}

        <mesh position={[0, 9.2, 0]} castShadow>
          <boxGeometry args={[track.trackWidth + 5.8, 1.65, 1.2]} />
          <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 9.2, 0.62]}>
          <planeGeometry args={[track.trackWidth + 4.0, 1.45]} />
          <meshStandardMaterial
            map={bannerTex}
            emissive="#ffffff"
            emissiveMap={bannerTex}
            emissiveIntensity={isNight ? 0.85 : 0.2}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, 9.2, -0.62]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[track.trackWidth + 4.0, 1.45]} />
          <meshStandardMaterial
            map={bannerTex}
            emissive="#ffffff"
            emissiveMap={bannerTex}
            emissiveIntensity={isNight ? 0.85 : 0.2}
            roughness={0.35}
          />
        </mesh>

        {[-3, -1.5, 0, 1.5, 3].map((lx, idx) => (
          <mesh key={lx} position={[lx, 8.15, 0.45]}>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                gantryLightRefs.current[idx] = el;
              }}
              color="#22c55e"
              emissive="#22c55e"
              emissiveIntensity={2.2}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};
