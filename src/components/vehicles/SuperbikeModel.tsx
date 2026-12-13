import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PaintOption, VehicleBodyStyle } from '../../types/game';
import { VehicleVisualState } from './SportsCarModel';

interface SuperbikeModelProps {
  paint: PaintOption;
  bodyStyle?: VehicleBodyStyle;
  visualRef?: React.MutableRefObject<VehicleVisualState>;
}

const BikeWheel: React.FC<{
  radius?: number;
  width?: number;
  caliperColor: string;
  isFront?: boolean;
  rotorMatRef: (el: THREE.MeshStandardMaterial | null) => void;
  spinRef: (el: THREE.Group | null) => void;
}> = ({ radius = 0.33, width = 0.17, caliperColor, isFront = false, rotorMatRef, spinRef }) => (
  <group>
    {/* Twin Radial Brake Calipers (front) / Single Rear Caliper */}
    {[-1, 1].map((side) => {
      if (!isFront && side === 1) return null;
      return (
        <mesh
          key={side}
          position={[side * (width * 0.44), 0.06, 0.15]}
          rotation={[0.35, 0, 0]}
          castShadow
        >
          <boxGeometry args={[0.045, 0.105, 0.085]} />
          <meshStandardMaterial color={caliperColor} metalness={0.78} roughness={0.26} />
        </mesh>
      );
    })}

    <group ref={spinRef}>
      {/* Rounded Radial Sportbike Tire */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <torusGeometry args={[radius - 0.068, 0.075, 18, 36]} />
        <meshStandardMaterial color="#16161a" roughness={0.72} metalness={0.08} />
      </mesh>
      {/* Forged Alloy Rim Barrel */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.67, radius * 0.67, width * 0.72, 26]} />
        <meshStandardMaterial color="#1e293b" roughness={0.22} metalness={0.88} />
      </mesh>
      {/* Thin Rim Pinstripe */}
      <mesh position={[width * 0.365, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[radius * 0.61, radius * 0.66, 28]} />
        <meshStandardMaterial color={caliperColor} roughness={0.35} />
      </mesh>
      <mesh position={[-width * 0.365, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <ringGeometry args={[radius * 0.61, radius * 0.66, 28]} />
        <meshStandardMaterial color={caliperColor} roughness={0.35} />
      </mesh>
      {/* Split 6-Y Forged Spokes */}
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <group key={idx} rotation={[(idx * Math.PI) / 3, 0, 0]}>
          <mesh position={[0, radius * 0.34, 0.014]} rotation={[0.14, 0, 0]}>
            <boxGeometry args={[width * 0.64, radius * 0.54, 0.022]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
          </mesh>
          <mesh position={[0, radius * 0.34, -0.014]} rotation={[-0.14, 0, 0]}>
            <boxGeometry args={[width * 0.64, radius * 0.54, 0.022]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
          </mesh>
        </group>
      ))}
      {/* Twin/Single Drilled Floating Brake Rotor Discs (glow under braking) */}
      {[-1, 1].map((side) => {
        if (!isFront && side === 1) return null;
        return (
          <mesh
            key={`rot-${side}`}
            position={[side * (width * 0.48), 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[radius * 0.59, radius * 0.59, 0.015, 28]} />
            <meshStandardMaterial
              ref={side === -1 ? rotorMatRef : undefined}
              color="#94a3b8"
              roughness={0.22}
              metalness={0.95}
              emissive="#ff4500"
              emissiveIntensity={0}
              toneMapped={false}
            />
          </mesh>
        );
      })}
      {/* Hub Axle */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.048, 0.048, width * 0.96, 16]} />
        <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.25} />
      </mesh>
    </group>
  </group>
);

export const SuperbikeModel: React.FC<SuperbikeModelProps> = ({
  paint,
  bodyStyle = 'panigale',
  visualRef,
}) => {
  const leanRef = useRef<THREE.Group>(null);
  const wheelieRef = useRef<THREE.Group>(null);
  const forkSteerRef = useRef<THREE.Group>(null);
  const frontWheelSuspRef = useRef<THREE.Group>(null);
  const rearWheelSuspRef = useRef<THREE.Group>(null);
  const frontSpinRef = useRef<THREE.Group>(null);
  const rearSpinRef = useRef<THREE.Group>(null);
  const frontRotorRef = useRef<THREE.MeshStandardMaterial>(null);
  const rearRotorRef = useRef<THREE.MeshStandardMaterial>(null);
  const tailMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const flameOuterRef = useRef<THREE.Mesh>(null);
  const flameInnerRef = useRef<THREE.Mesh>(null);

  const riderPivotRef = useRef<THREE.Group>(null);
  const riderTorsoRef = useRef<THREE.Group>(null);
  const riderHeadRef = useRef<THREE.Group>(null);

  const isH2R = bodyStyle === 'h2r';
  const isHayabusa = bodyStyle === 'hayabusa';
  const isBMW = bodyStyle === 'm1000rr';
  const rearOffsetZ = isHayabusa ? 0.86 : 0.74;

  // Sculpted Fuel Tank Profile (curved knee-grip contour)
  const tankGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.34, 0.0);
    s.lineTo(0.28, 0.04);
    s.quadraticCurveTo(0.32, 0.24, 0.14, 0.28);
    s.quadraticCurveTo(-0.08, 0.3, -0.32, 0.14);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: isHayabusa ? 0.34 : 0.3,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.05,
      bevelSegments: 4,
    });
    geo.center();
    geo.rotateY(Math.PI / 2);
    return geo;
  }, [isHayabusa]);

  // Sculpted Aerodynamic Side & Nose Cowling
  const fairingGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.36, 0.28);
    s.lineTo(0.32, 0.32);
    s.lineTo(0.34, 0.56);
    s.quadraticCurveTo(0.18, 0.84, -0.36, 0.94);
    s.quadraticCurveTo(-0.62, 0.88, -0.68, 0.68);
    s.quadraticCurveTo(-0.56, 0.38, -0.36, 0.28);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: isHayabusa ? 0.38 : 0.34,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.04,
      bevelSegments: 4,
    });
    geo.center();
    geo.rotateY(Math.PI / 2);
    return geo;
  }, [isHayabusa]);

  // Curved Bubble Windscreen Arc
  const windscreenGeo = useMemo(() => {
    const geo = new THREE.CylinderGeometry(
      0.19,
      0.22,
      0.34,
      16,
      1,
      true,
      -Math.PI * 0.36,
      Math.PI * 0.72
    );
    geo.rotateX(Math.PI * 0.34);
    return geo;
  }, []);

  useFrame(({ clock }) => {
    const v = visualRef?.current;
    if (!v) return;

    if (leanRef.current) leanRef.current.rotation.z = v.leanAngle;
    if (wheelieRef.current) wheelieRef.current.rotation.x = -v.wheelieAngle + v.bodyPitch * 0.6;
    if (forkSteerRef.current) forkSteerRef.current.rotation.y = v.steerAngle * 0.65;

    const compF = v.wheelCompressions ? v.wheelCompressions[0] : 0;
    const compR = v.wheelCompressions ? v.wheelCompressions[2] : 0;
    if (frontWheelSuspRef.current) frontWheelSuspRef.current.position.y = -0.32 + compF * 0.5;
    if (rearWheelSuspRef.current) rearWheelSuspRef.current.position.y = 0.34 + compR * 0.5;

    if (frontSpinRef.current) frontSpinRef.current.rotation.x = -v.wheelSpin;
    if (rearSpinRef.current) rearSpinRef.current.rotation.x = -v.wheelSpin;

    const heat = v.brakeHeat * 4.2;
    if (frontRotorRef.current) frontRotorRef.current.emissiveIntensity = heat;
    if (rearRotorRef.current) rearRotorRef.current.emissiveIntensity = heat * 0.75;
    if (tailMatRef.current) tailMatRef.current.emissiveIntensity = v.isBraking ? 5.8 : 1.4;

    if (riderPivotRef.current) {
      riderPivotRef.current.rotation.z = v.leanAngle * 0.38;
      riderPivotRef.current.position.x = -Math.sin(v.leanAngle) * 0.16;
    }
    if (riderTorsoRef.current) {
      const tuck = 0.48 + v.speedRatio * 0.34 + (v.isBoosting ? 0.14 : 0);
      riderTorsoRef.current.rotation.x = tuck;
    }
    if (riderHeadRef.current) {
      riderHeadRef.current.rotation.z = -v.leanAngle * 0.58;
      riderHeadRef.current.rotation.y = v.steerAngle * 0.55;
      riderHeadRef.current.rotation.x = -0.25 - v.speedRatio * 0.16;
    }

    const flicker = 0.85 + Math.sin(clock.elapsedTime * 62) * 0.2;
    if (flameOuterRef.current) {
      flameOuterRef.current.visible = v.isBoosting;
      flameOuterRef.current.scale.set(
        v.isBoosting ? flicker : 0.001,
        v.isBoosting ? flicker : 0.001,
        v.isBoosting ? 1.35 * flicker : 0.001
      );
    }
    if (flameInnerRef.current) {
      flameInnerRef.current.visible = v.isBoosting;
      flameInnerRef.current.scale.set(
        v.isBoosting ? 0.65 * flicker : 0.001,
        v.isBoosting ? 0.65 * flicker : 0.001,
        v.isBoosting ? 0.95 * flicker : 0.001
      );
    }
  });

  const caliperColor = isBMW ? '#2563eb' : paint.hex === '#dc2626' ? '#f59e0b' : '#ef4444';

  return (
    <group ref={leanRef}>
      <group position={[0, 0.34, rearOffsetZ]} ref={wheelieRef}>
        <group position={[0, -0.34, -rearOffsetZ]}>
          {/* Rear Wheel + Drilled Rotor */}
          <group position={[0, 0.34, rearOffsetZ]} ref={rearWheelSuspRef}>
            <BikeWheel
              radius={0.34}
              width={0.21}
              caliperColor={caliperColor}
              isFront={false}
              rotorMatRef={(el) => {
                rearRotorRef.current = el;
              }}
              spinRef={(el) => {
                rearSpinRef.current = el;
              }}
            />
          </group>

          {/* Sculpted Twin-Spar Gull-Arm Swingarm + Chain Guard + Rear Hugger */}
          {[-0.12, 0.12].map((sx) => (
            <mesh key={sx} position={[sx, 0.36, 0.46]} rotation={[0.1, 0, 0]} castShadow>
              <boxGeometry args={[0.048, 0.085, isHayabusa ? 0.8 : 0.68]} />
              <meshStandardMaterial color="#64748b" metalness={0.88} roughness={0.22} />
            </mesh>
          ))}
          <mesh position={[-0.14, 0.41, 0.48]} rotation={[0.1, 0, 0]}>
            <boxGeometry args={[0.025, 0.04, 0.56]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
          {/* Rear Mono-Shock Coil */}
          <mesh position={[0, 0.56, 0.36]} rotation={[-0.6, 0, 0]}>
            <cylinderGeometry args={[0.038, 0.038, 0.28, 12]} />
            <meshStandardMaterial color="#ef4444" metalness={0.6} roughness={0.28} />
          </mesh>

          {/* Engine Crankcase, Clutch Cover & Twin-Spar Aluminum Frame */}
          <mesh position={[0, 0.5, -0.02]} castShadow>
            <boxGeometry args={[0.32, 0.36, 0.58]} />
            <meshStandardMaterial color="#1e293b" metalness={0.78} roughness={0.32} />
          </mesh>
          <mesh position={[0.18, 0.45, 0.04]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.11, 0.11, 0.05, 18]} />
            <meshStandardMaterial color="#b45309" metalness={0.86} roughness={0.22} />
          </mesh>
          {/* Frame Spars */}
          {[-0.17, 0.17].map((fx) => (
            <mesh key={`spar-${fx}`} position={[fx, 0.72, -0.04]} rotation={[0.28, 0, 0]} castShadow>
              <boxGeometry args={[0.04, 0.09, 0.68]} />
              <meshStandardMaterial
                color={isH2R ? '#22c55e' : '#94a3b8'}
                metalness={isH2R ? 0.5 : 0.88}
                roughness={0.25}
              />
            </mesh>
          ))}

          {/* Sculpted Fuel Tank with Knee Recesses & Tank Cap */}
          <mesh geometry={tankGeo} position={[0, 0.87, -0.14]} castShadow receiveShadow>
            <meshPhysicalMaterial
              color={paint.hex}
              metalness={paint.metalness}
              roughness={paint.roughness}
              clearcoat={1}
              clearcoatRoughness={0.05}
              envMapIntensity={1.45}
            />
          </mesh>
          <mesh position={[0, 1.03, -0.22]} rotation={[Math.PI / 2 - 0.1, 0, 0]}>
            <cylinderGeometry args={[0.045, 0.045, 0.025, 14]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
          </mesh>

          {/* Sculpted Aero Main Fairing / Cowling */}
          <mesh geometry={fairingGeo} position={[0, 0.62, -0.34]} castShadow receiveShadow>
            <meshPhysicalMaterial
              color={paint.hex}
              metalness={paint.metalness}
              roughness={paint.roughness}
              clearcoat={1}
              clearcoatRoughness={0.05}
              envMapIntensity={1.45}
            />
          </mesh>

          {/* Biplane / Carbon Aero Winglets */}
          {!isHayabusa &&
            [-0.22, 0.22].map((fx) => (
              <mesh
                key={`wing-${fx}`}
                position={[fx * (isH2R ? 1.4 : 1.25), 0.74, -0.66]}
                rotation={[0.08, fx < 0 ? 0.24 : -0.24, fx < 0 ? -0.14 : 0.14]}
                castShadow
              >
                <boxGeometry args={[isH2R ? 0.2 : 0.15, 0.025, 0.15]} />
                <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
              </mesh>
            ))}

          {/* Lower Carbon Belly Pan */}
          <mesh position={[0, 0.27, -0.14]} rotation={[0.08, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.14, 0.76]} />
            <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.4} />
          </mesh>

          {/* Dual Projective Headlight Housing + Curved Tinted Windscreen + Aero Stalk Mirrors */}
          <group position={[0, 0.84, -0.68]}>
            {/* Recessed Headlamp Housing */}
            <mesh position={[0, -0.02, -0.21]}>
              <boxGeometry args={[0.32, 0.11, 0.06]} />
              <meshStandardMaterial color="#090d16" roughness={0.6} />
            </mesh>
            {/* Twin Projective LED Lenses & DRL Eyebrows */}
            {[-0.095, 0.095].map((hx) => (
              <group key={hx}>
                <mesh position={[hx, -0.02, -0.23]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.036, 0.036, 0.04, 14]} />
                  <meshStandardMaterial
                    color="#ffffff"
                    emissive="#e0f2fe"
                    emissiveIntensity={3.2}
                    toneMapped={false}
                  />
                </mesh>
                <mesh position={[hx, 0.028, -0.22]} rotation={[0, 0, hx < 0 ? -0.22 : 0.22]}>
                  <boxGeometry args={[0.11, 0.018, 0.04]} />
                  <meshStandardMaterial
                    color="#ffffff"
                    emissive="#bae6fd"
                    emissiveIntensity={2.6}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            ))}

            {/* Curved Smoke Bubble Windscreen */}
            <mesh geometry={windscreenGeo} position={[0, 0.2, 0.08]}>
              <meshPhysicalMaterial
                color="#090d16"
                metalness={0.15}
                roughness={0.05}
                clearcoat={1}
                transparent
                opacity={0.72}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Fairing-Mounted Aero Stalk Mirrors */}
            {[-0.22, 0.22].map((mx) => (
              <group key={mx} position={[mx, 0.16, -0.04]}>
                <mesh rotation={[0.3, 0, mx < 0 ? 0.65 : -0.65]}>
                  <cylinderGeometry args={[0.009, 0.009, 0.16, 8]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
                </mesh>
                <mesh position={[mx < 0 ? -0.06 : 0.06, 0.05, 0.02]}>
                  <boxGeometry args={[0.09, 0.045, 0.035]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
                </mesh>
              </group>
            ))}
          </group>

          {/* Rider Alcantara Seat & Swept Aero Tail Cowl */}
          <mesh position={[0, 0.77, 0.28]} rotation={[-0.08, 0, 0]} castShadow>
            <boxGeometry args={[0.26, 0.075, 0.44]} />
            <meshStandardMaterial color="#18181b" roughness={0.88} />
          </mesh>
          <mesh position={[0, isHayabusa ? 0.91 : 0.87, 0.68]} rotation={[-0.28, 0, 0]} castShadow>
            <boxGeometry args={[isHayabusa ? 0.3 : 0.22, isHayabusa ? 0.18 : 0.12, 0.54]} />
            <meshPhysicalMaterial
              color={paint.hex}
              metalness={paint.metalness}
              roughness={paint.roughness}
              clearcoat={1}
            />
          </mesh>
          <mesh position={[0, 0.93, 0.94]} rotation={[-0.3, 0, 0]}>
            <boxGeometry args={[0.17, 0.045, 0.05]} />
            <meshStandardMaterial
              ref={tailMatRef}
              color="#ff1e2d"
              emissive="#ff1e2d"
              emissiveIntensity={1.4}
              toneMapped={false}
            />
          </mesh>

          {/* Animated Superbike GP Rider */}
          <group ref={riderPivotRef} position={[0, 0.83, 0.24]}>
            {[-0.16, 0.16].map((lx) => (
              <group key={lx} position={[lx, -0.08, -0.12]}>
                <mesh rotation={[0.65, 0, lx < 0 ? 0.18 : -0.18]} castShadow>
                  <capsuleGeometry args={[0.065, 0.26, 6, 10]} />
                  <meshStandardMaterial color="#18181b" roughness={0.68} />
                </mesh>
                <mesh position={[0, -0.19, 0.08]} rotation={[-0.4, 0, 0]} castShadow>
                  <capsuleGeometry args={[0.052, 0.22, 6, 10]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.72} />
                </mesh>
              </group>
            ))}

            <group ref={riderTorsoRef} rotation={[0.52, 0, 0]}>
              <mesh position={[0, 0.22, -0.04]} castShadow>
                <capsuleGeometry args={[0.135, 0.28, 8, 12]} />
                <meshStandardMaterial color="#0f172a" roughness={0.55} />
              </mesh>
              {/* Aerodynamic Suit Speed Hump */}
              <mesh position={[0, 0.28, 0.08]} rotation={[-0.12, 0, 0]} castShadow>
                <boxGeometry args={[0.15, 0.24, 0.1]} />
                <meshPhysicalMaterial color={paint.hex} clearcoat={0.7} roughness={0.3} />
              </mesh>
              {[-0.17, 0.17].map((ax) => (
                <mesh
                  key={ax}
                  position={[ax, 0.26, -0.22]}
                  rotation={[1.1, 0, ax < 0 ? -0.18 : 0.18]}
                  castShadow
                >
                  <capsuleGeometry args={[0.05, 0.34, 6, 10]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.65} />
                </mesh>
              ))}
              <group ref={riderHeadRef} position={[0, 0.48, -0.08]}>
                <mesh castShadow>
                  <sphereGeometry args={[0.132, 18, 18]} />
                  <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.12} />
                </mesh>
                <mesh position={[0, 0.04, 0.11]} rotation={[-0.35, 0, 0]}>
                  <boxGeometry args={[0.12, 0.055, 0.1]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.3} />
                </mesh>
                <mesh position={[0, 0.0, -0.095]}>
                  <boxGeometry args={[0.185, 0.07, 0.09]} />
                  <meshStandardMaterial color="#020617" metalness={0.95} roughness={0.08} />
                </mesh>
              </group>
            </group>
          </group>

          {/* Swept Header Pipe & Titanium Muffler + Dual-Tone Nitro Flame */}
          <mesh position={[0.16, 0.28, 0.14]} rotation={[Math.PI / 2 - 0.12, 0.14, 0]}>
            <cylinderGeometry args={[0.032, 0.036, 0.56, 12]} />
            <meshStandardMaterial color="#a8a29e" metalness={0.88} roughness={0.28} />
          </mesh>
          <group position={[0.21, 0.44, 0.55]} rotation={[-0.22, 0.06, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.065, 0.52, 16]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh
              ref={flameOuterRef}
              position={[0, 0, 0.62]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.105, 0.95, 14]} />
              <meshBasicMaterial color="#38bdf8" toneMapped={false} transparent opacity={0.88} />
            </mesh>
            <mesh
              ref={flameInnerRef}
              position={[0, 0, 0.46]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.065, 0.64, 12]} />
              <meshBasicMaterial color="#fb923c" toneMapped={false} />
            </mesh>
          </group>

          {/* Steering Head, Telescopic Forks, Clip-ons, Levers, Front Fender & Front Wheel */}
          <group position={[0, 0.65, -0.58]} ref={forkSteerRef}>
            {/* Upper Triple Clamp */}
            <mesh position={[0, 0.16, 0.01]}>
              <boxGeometry args={[0.26, 0.035, 0.08]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.3} />
            </mesh>
            {/* Telescopic Fork Outer Stanchions + Lower Inner Chrome Sliders */}
            {[-0.105, 0.105].map((fx) => (
              <group key={fx}>
                <mesh position={[fx, -0.02, -0.04]} rotation={[-0.38, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.029, 0.028, 0.42, 12]} />
                  <meshStandardMaterial
                    color={isBMW ? '#334155' : '#f59e0b'}
                    metalness={0.86}
                    roughness={0.2}
                  />
                </mesh>
                <mesh position={[fx, -0.22, -0.14]} rotation={[-0.38, 0, 0]}>
                  <cylinderGeometry args={[0.021, 0.021, 0.34, 12]} />
                  <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.12} />
                </mesh>
              </group>
            ))}
            {/* Front Carbon Mudguard Fender */}
            <mesh position={[0, -0.04, -0.24]} rotation={[0.45, 0, 0]} castShadow>
              <boxGeometry args={[0.17, 0.03, 0.28]} />
              <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
            </mesh>
            {/* Clip-on Handlebars & Brake/Clutch Levers */}
            {[-1, 1].map((side) => (
              <group key={`bar-${side}`} position={[side * 0.2, 0.2, 0.04]}>
                <mesh rotation={[0, side * -0.25, side * 0.18]} castShadow>
                  <cylinderGeometry args={[0.018, 0.018, 0.26, 10]} />
                  <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.4} />
                </mesh>
                <mesh position={[side * 0.04, -0.01, -0.04]} rotation={[0, side * 0.2, 0]}>
                  <boxGeometry args={[0.11, 0.01, 0.016]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
                </mesh>
              </group>
            ))}
            <group position={[0, -0.32, -0.22]} ref={frontWheelSuspRef}>
              <BikeWheel
                radius={0.33}
                width={0.15}
                caliperColor={caliperColor}
                isFront
                rotorMatRef={(el) => {
                  frontRotorRef.current = el;
                }}
                spinRef={(el) => {
                  frontSpinRef.current = el;
                }}
              />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};
