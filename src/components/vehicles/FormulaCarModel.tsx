import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PaintOption } from '../../types/game';
import type { VehicleVisualState } from './SportsCarModel';

interface FormulaCarModelProps {
  paint: PaintOption;
  visualRef?: React.MutableRefObject<VehicleVisualState>;
}

const OpenWheelSlick: React.FC<{
  radius: number;
  width: number;
  side: -1 | 1;
  stripeColor: string;
  rotorMatRef: (el: THREE.MeshStandardMaterial | null) => void;
  spinRef: (el: THREE.Group | null) => void;
}> = ({ radius, width, side, stripeColor, rotorMatRef, spinRef }) => (
  <group>
    {/* Carbon Brake Duct & Stationary Caliper */}
    <mesh position={[-side * (width * 0.32), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[radius * 0.52, radius * 0.52, 0.08, 18]} />
      <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.4} />
    </mesh>
    <mesh position={[-side * 0.03, 0.07, 0.14]}>
      <boxGeometry args={[0.08, 0.13, 0.1]} />
      <meshStandardMaterial color="#ef4444" roughness={0.3} metalness={0.65} />
    </mesh>

    <group ref={spinRef}>
      {/* Wide F1 Slick Tire */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, width, 30]} />
        <meshStandardMaterial color="#141418" roughness={0.52} metalness={0.08} />
      </mesh>
      {/* Pirelli-Style Sidewall Compound Ring */}
      <mesh position={[side * (width * 0.502), 0, 0]} rotation={[0, side * (Math.PI / 2), 0]}>
        <ringGeometry args={[radius * 0.72, radius * 0.79, 28]} />
        <meshStandardMaterial color={stripeColor} roughness={0.4} />
      </mesh>
      {/* Aero Wheel Rim Cover */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.62, radius * 0.62, width * 0.96, 24]} />
        <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.8} />
      </mesh>
      {/* Glowing Brake Rotor Disc */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[-side * 0.04, 0, 0]}>
        <cylinderGeometry args={[radius * 0.5, radius * 0.5, 0.025, 22]} />
        <meshStandardMaterial
          ref={rotorMatRef}
          color="#94a3b8"
          metalness={0.92}
          roughness={0.25}
          emissive="#ff4500"
          emissiveIntensity={0}
          toneMapped={false}
        />
      </mesh>
      {/* Center Lock Wheel Nut */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[side * (width * 0.49), 0, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.04, 12]} />
        <meshStandardMaterial color={stripeColor} metalness={0.85} roughness={0.2} />
      </mesh>
    </group>
  </group>
);

export const FormulaCarModel: React.FC<FormulaCarModelProps> = ({ paint, visualRef }) => {
  const chassisRef = useRef<THREE.Group>(null);
  const driverHeadRef = useRef<THREE.Group>(null);
  const drsFlapRef = useRef<THREE.Mesh>(null);
  const flSteerRef = useRef<THREE.Group>(null);
  const frSteerRef = useRef<THREE.Group>(null);
  const wheelHeightRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wishboneRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
  const wheelSpinRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const rotorMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([null, null, null, null]);
  const brakeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const flameOuterRef = useRef<THREE.Mesh>(null);
  const flameInnerRef = useRef<THREE.Mesh>(null);

  // Sculpted Monocoque Tub & Nosecone Profile
  const monocoqueGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-2.35, 0.16);
    shape.lineTo(2.05, 0.16);
    shape.lineTo(2.12, 0.46);
    shape.lineTo(1.25, 0.72);
    shape.lineTo(0.45, 0.96); // Airbox roll hoop
    shape.lineTo(-0.05, 0.96);
    shape.lineTo(-0.42, 0.66); // Cockpit opening
    shape.lineTo(-1.05, 0.62); // Front bulkhead
    shape.lineTo(-2.38, 0.25); // Low nosecone tip
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
    });
    extrude.center();
    extrude.rotateY(Math.PI / 2);
    return extrude;
  }, []);

  const baseWheelHeights = [0.35, 0.35, 0.37, 0.37];

  useFrame(({ clock }, rawDelta) => {
    const v = visualRef?.current;
    if (!v) return;
    const dt = Math.min(rawDelta, 0.05);

    if (chassisRef.current) {
      chassisRef.current.rotation.x = v.bodyPitch * 0.7;
      chassisRef.current.rotation.z = v.bodyRoll * 0.65;
    }
    if (driverHeadRef.current) {
      driverHeadRef.current.rotation.y = v.steerAngle * 0.55;
      driverHeadRef.current.rotation.z = -v.bodyRoll * 1.4 + v.steerAngle * 0.2;
    }

    // Active DRS Rear Flap opens flat during Nitro boost or high speed (>78%)
    if (drsFlapRef.current) {
      const drsOpen = v.isBoosting || v.speedRatio > 0.78;
      const targetAngle = drsOpen ? -0.42 : 0.18;
      drsFlapRef.current.rotation.x = THREE.MathUtils.lerp(
        drsFlapRef.current.rotation.x,
        targetAngle,
        1 - Math.exp(-14 * dt)
      );
    }

    if (flSteerRef.current) flSteerRef.current.rotation.y = v.steerAngle;
    if (frSteerRef.current) frSteerRef.current.rotation.y = v.steerAngle;

    for (let i = 0; i < 4; i++) {
      const comp = v.wheelCompressions ? v.wheelCompressions[i] : 0;
      const wh = wheelHeightRefs.current[i];
      if (wh) wh.position.y = baseWheelHeights[i] + comp * 0.45;
      const arm = wishboneRefs.current[i];
      if (arm) {
        const side = i % 2 === 0 ? -1 : 1;
        arm.rotation.z = side * (comp * 0.85 - 0.04);
      }
      const ws = wheelSpinRefs.current[i];
      if (ws) ws.rotation.x = -v.wheelSpin;
      const rm = rotorMatRefs.current[i];
      if (rm) rm.emissiveIntensity = v.brakeHeat * 4.2;
    }

    if (brakeMatRef.current) {
      brakeMatRef.current.emissiveIntensity = v.isBraking ? 5.6 : 1.5;
    }

    const flicker = 0.84 + Math.sin(clock.elapsedTime * 64) * 0.22;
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

  const stripeColor = paint.hex === '#dc2626' ? '#facc15' : '#ef4444';

  return (
    <group>
      <group ref={chassisRef}>
        {/* Main Monocoque & Engine Cover */}
        <mesh geometry={monocoqueGeo} position={[0, 0.56, -0.1]} castShadow receiveShadow>
          <meshPhysicalMaterial
            color={paint.hex}
            metalness={paint.metalness}
            roughness={paint.roughness}
            clearcoat={1}
            clearcoatRoughness={0.05}
            envMapIntensity={1.55}
          />
        </mesh>

        {/* Carbon Ground-Effect Floor Plank & Venturi Edge */}
        <mesh position={[0, 0.14, 0.25]} castShadow receiveShadow>
          <boxGeometry args={[1.64, 0.04, 3.1]} />
          <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.45} />
        </mesh>

        {/* Sculpted Left & Right Sidepods with Dark Radiator Intakes */}
        {[-0.48, 0.48].map((sx) => (
          <group key={sx} position={[sx, 0.39, 0.35]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.42, 0.34, 1.78]} />
              <meshPhysicalMaterial
                color={paint.hex}
                metalness={paint.metalness}
                roughness={paint.roughness}
                clearcoat={1}
              />
            </mesh>
            {/* Sidepod Intake Scoop */}
            <mesh position={[0, 0.02, -0.9]}>
              <boxGeometry args={[0.38, 0.26, 0.06]} />
              <meshStandardMaterial color="#090d16" roughness={0.8} />
            </mesh>
            {/* Sidepod Undercut Sponsor Fin */}
            <mesh position={[sx < 0 ? -0.22 : 0.22, -0.08, -0.55]} castShadow>
              <boxGeometry args={[0.04, 0.22, 0.48]} />
              <meshStandardMaterial color="#111827" roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Shark Fin Engine Spine */}
        <mesh position={[0, 0.92, 1.05]} castShadow>
          <boxGeometry args={[0.04, 0.32, 1.08]} />
          <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.18} />
        </mesh>

        {/* Airbox Intake + Overhead T-Cam Pod */}
        <mesh position={[0, 1.02, 0.28]}>
          <boxGeometry args={[0.24, 0.18, 0.34]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.15, 0.28]}>
          <boxGeometry args={[0.36, 0.035, 0.08]} />
          <meshStandardMaterial color="#eab308" roughness={0.3} />
        </mesh>

        {/* Driver Helmet Inside Open Cockpit */}
        <group position={[0, 0.56, -0.24]}>
          <mesh position={[0, 0.02, 0.04]}>
            <boxGeometry args={[0.3, 0.22, 0.28]} />
            <meshStandardMaterial color="#1e293b" roughness={0.7} />
          </mesh>
          <group ref={driverHeadRef} position={[0, 0.22, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.135, 18, 18]} />
              <meshPhysicalMaterial color="#f8fafc" clearcoat={1} roughness={0.12} />
            </mesh>
            <mesh position={[0, 0.01, -0.095]}>
              <boxGeometry args={[0.19, 0.07, 0.09]} />
              <meshStandardMaterial color="#020617" metalness={0.95} roughness={0.08} />
            </mesh>
          </group>
        </group>

        {/* Titanium Halo Cockpit Protection Hoop */}
        <group position={[0, 0.72, -0.32]}>
          {/* Center Front Pylon */}
          <mesh position={[0, -0.04, -0.35]} rotation={[-0.45, 0, 0]} castShadow>
            <cylinderGeometry args={[0.025, 0.03, 0.28, 10]} />
            <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.22} />
          </mesh>
          {/* Halo Upper Ring */}
          <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2 + 0.12, 0, 0]} castShadow>
            <torusGeometry args={[0.31, 0.03, 10, 24, Math.PI * 1.15]} />
            <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.22} />
          </mesh>
        </group>

        {/* Multi-Element Front Wing Assembly */}
        <group position={[0, 0.17, -2.28]}>
          {/* Main Carbon Plane */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.98, 0.04, 0.44]} />
            <meshStandardMaterial color="#111827" roughness={0.38} metalness={0.5} />
          </mesh>
          {/* Painted Upper Cascade Flaps */}
          <mesh position={[0, 0.06, 0.1]} rotation={[0.16, 0, 0]} castShadow>
            <boxGeometry args={[1.88, 0.03, 0.22]} />
            <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.18} />
          </mesh>
          {/* Left & Right Front Wing Endplates */}
          {[-0.99, 0.99].map((ex) => (
            <mesh key={ex} position={[ex, 0.1, 0]} castShadow>
              <boxGeometry args={[0.035, 0.26, 0.5]} />
              <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.2} />
            </mesh>
          ))}
        </group>

        {/* Rear Wing Assembly with Animated DRS Flap */}
        <group position={[0, 1.04, 2.02]}>
          {/* Center Swan-Neck Pillar */}
          <mesh position={[0, -0.32, -0.05]} castShadow>
            <boxGeometry args={[0.06, 0.64, 0.18]} />
            <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.3} />
          </mesh>
          {/* Lower Main Plane */}
          <mesh position={[0, -0.05, 0]} rotation={[-0.12, 0, 0]} castShadow>
            <boxGeometry args={[1.38, 0.045, 0.28]} />
            <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.55} />
          </mesh>
          {/* Animated Upper DRS Flap */}
          <mesh ref={drsFlapRef} position={[0, 0.08, 0.06]} rotation={[0.18, 0, 0]} castShadow>
            <boxGeometry args={[1.36, 0.035, 0.18]} />
            <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.16} />
          </mesh>
          {/* Rear Wing Endplates */}
          {[-0.7, 0.7].map((ex) => (
            <mesh key={ex} position={[ex, -0.04, 0]} castShadow>
              <boxGeometry args={[0.035, 0.38, 0.42]} />
              <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.2} />
            </mesh>
          ))}
        </group>

        {/* Rear Crash Structure + Glowing Rain/Brake LED + Single Exhaust */}
        <mesh position={[0, 0.24, 2.15]} castShadow>
          <boxGeometry args={[0.42, 0.18, 0.34]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.26, 2.33]}>
          <boxGeometry args={[0.09, 0.12, 0.04]} />
          <meshStandardMaterial
            ref={brakeMatRef}
            color="#ff1e2d"
            emissive="#ff1e2d"
            emissiveIntensity={1.5}
            toneMapped={false}
          />
        </mesh>

        {/* Single Central Titanium Exhaust & Nitro Flame */}
        <group position={[0, 0.4, 2.22]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.07, 0.08, 0.2, 16]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
          </mesh>
          <mesh
            ref={flameOuterRef}
            position={[0, 0, 0.48]}
            rotation={[Math.PI / 2, 0, 0]}
            visible={false}
          >
            <coneGeometry args={[0.13, 0.96, 16]} />
            <meshBasicMaterial color="#38bdf8" toneMapped={false} transparent opacity={0.86} />
          </mesh>
          <mesh
            ref={flameInnerRef}
            position={[0, 0, 0.34]}
            rotation={[Math.PI / 2, 0, 0]}
            visible={false}
          >
            <coneGeometry args={[0.08, 0.64, 14]} />
            <meshBasicMaterial color="#fb923c" toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Exposed Double-Wishbone Suspension Arms */}
      {[
        [-0.56, 0.37, -1.48],
        [0.56, 0.37, -1.48],
        [-0.58, 0.38, 1.46],
        [0.58, 0.38, 1.46],
      ].map(([ax, ay, az], idx) => (
        <mesh
          key={`f1-arm-${idx}`}
          ref={(el) => {
            wishboneRefs.current[idx] = el;
          }}
          position={[ax, ay, az]}
        >
          <boxGeometry args={[0.64, 0.032, 0.14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}

      {/* 4 Exposed Open-Wheel Slicks */}
      <group
        position={[-0.9, 0.35, -1.48]}
        ref={(el) => {
          wheelHeightRefs.current[0] = el;
        }}
      >
        <group ref={flSteerRef}>
          <OpenWheelSlick
            radius={0.35}
            width={0.3}
            side={-1}
            stripeColor={stripeColor}
            rotorMatRef={(el) => {
              rotorMatRefs.current[0] = el;
            }}
            spinRef={(el) => {
              wheelSpinRefs.current[0] = el;
            }}
          />
        </group>
      </group>

      <group
        position={[0.9, 0.35, -1.48]}
        ref={(el) => {
          wheelHeightRefs.current[1] = el;
        }}
      >
        <group ref={frSteerRef}>
          <OpenWheelSlick
            radius={0.35}
            width={0.3}
            side={1}
            stripeColor={stripeColor}
            rotorMatRef={(el) => {
              rotorMatRefs.current[1] = el;
            }}
            spinRef={(el) => {
              wheelSpinRefs.current[1] = el;
            }}
          />
        </group>
      </group>

      <group
        position={[-0.94, 0.37, 1.46]}
        ref={(el) => {
          wheelHeightRefs.current[2] = el;
        }}
      >
        <OpenWheelSlick
          radius={0.37}
          width={0.38}
          side={-1}
          stripeColor={stripeColor}
          rotorMatRef={(el) => {
            rotorMatRefs.current[2] = el;
          }}
          spinRef={(el) => {
            wheelSpinRefs.current[2] = el;
          }}
        />
      </group>

      <group
        position={[0.94, 0.37, 1.46]}
        ref={(el) => {
          wheelHeightRefs.current[3] = el;
        }}
      >
        <OpenWheelSlick
          radius={0.37}
          width={0.38}
          side={1}
          stripeColor={stripeColor}
          rotorMatRef={(el) => {
            rotorMatRefs.current[3] = el;
          }}
          spinRef={(el) => {
            wheelSpinRefs.current[3] = el;
          }}
        />
      </group>
    </group>
  );
};
