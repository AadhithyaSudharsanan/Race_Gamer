import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PaintOption, VehicleBodyStyle } from '../../types/game';
import { FormulaCarModel } from './FormulaCarModel';

export interface VehicleVisualState {
  steerAngle: number;
  wheelSpin: number;
  isBraking: boolean;
  brakeHeat: number;
  isBoosting: boolean;
  leanAngle: number;
  wheelieAngle: number;
  bodyPitch: number;
  bodyRoll: number;
  wheelCompressions: [number, number, number, number];
  speedRatio: number;
}

interface SportsCarModelProps {
  paint: PaintOption;
  bodyStyle?: VehicleBodyStyle;
  visualRef?: React.MutableRefObject<VehicleVisualState>;
}

interface WheelAssemblyProps {
  radius?: number;
  width?: number;
  side: -1 | 1;
  caliperColor: string;
  rotorMatRef: (el: THREE.MeshStandardMaterial | null) => void;
  spinRef: (el: THREE.Group | null) => void;
}

const WheelAssembly: React.FC<WheelAssemblyProps> = ({
  radius = 0.35,
  width = 0.28,
  side,
  caliperColor,
  rotorMatRef,
  spinRef,
}) => (
  <group>
    <mesh position={[side * 0.04, 0.06, 0.14]} rotation={[0.4, 0, 0]} castShadow>
      <boxGeometry args={[0.09, 0.14, 0.11]} />
      <meshStandardMaterial color={caliperColor} roughness={0.3} metalness={0.65} />
    </mesh>
    <group ref={spinRef}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, width, 28]} />
        <meshStandardMaterial color="#16161a" roughness={0.8} metalness={0.06} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.68, radius * 0.68, width * 0.92, 24]} />
        <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.85} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[side * 0.03, 0, 0]}>
        <cylinderGeometry args={[radius * 0.56, radius * 0.56, 0.025, 24]} />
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
      {[0, 1, 2, 3, 4].map((idx) => (
        <mesh
          key={idx}
          position={[side * (width * 0.46), 0, 0]}
          rotation={[(idx * Math.PI * 2) / 5, 0, 0]}
        >
          <boxGeometry args={[0.028, radius * 1.18, 0.042]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
        </mesh>
      ))}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[side * (width * 0.47), 0, 0]}>
        <cylinderGeometry args={[0.065, 0.065, 0.032, 14]} />
        <meshStandardMaterial color="#ef4444" roughness={0.28} metalness={0.75} />
      </mesh>
    </group>
  </group>
);

export const SportsCarModel: React.FC<SportsCarModelProps> = ({
  paint,
  bodyStyle = 'sf90',
  visualRef,
}) => {
  if (bodyStyle === 'f1') {
    return <FormulaCarModel paint={paint} visualRef={visualRef} />;
  }
  const chassisRef = useRef<THREE.Group>(null);
  const driverHeadRef = useRef<THREE.Group>(null);
  const flSteerRef = useRef<THREE.Group>(null);
  const frSteerRef = useRef<THREE.Group>(null);
  const wheelHeightRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wishboneRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
  const wheelSpinRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const rotorMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([null, null, null, null]);
  const brakeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const flameOuterRefs = useRef<(THREE.Mesh | null)[]>([null, null]);
  const flameInnerRefs = useRef<(THREE.Mesh | null)[]>([null, null]);

  // Distinct side silhouette per real-life supercar
  const bodyGeo = useMemo(() => {
    const shape = new THREE.Shape();
    if (bodyStyle === 'revuelto') {
      // Lamborghini Revuelto razor wedge
      shape.moveTo(-2.22, 0.2);
      shape.lineTo(2.2, 0.2);
      shape.lineTo(2.28, 0.66);
      shape.lineTo(1.5, 0.88);
      shape.lineTo(0.55, 1.14);
      shape.lineTo(-0.45, 1.14);
      shape.lineTo(-1.35, 0.72);
      shape.lineTo(-2.25, 0.36);
    } else if (bodyStyle === 'chiron') {
      // Bugatti Chiron muscular hypercar arch
      shape.moveTo(-2.2, 0.22);
      shape.lineTo(2.22, 0.22);
      shape.lineTo(2.26, 0.68);
      shape.lineTo(1.35, 0.94);
      shape.lineTo(0.65, 1.23);
      shape.lineTo(-0.42, 1.23);
      shape.lineTo(-1.25, 0.84);
      shape.lineTo(-2.15, 0.62);
      shape.lineTo(-2.24, 0.38);
    } else {
      // SF90 / 765LT mid-engine longtail coupe
      shape.moveTo(-2.18, 0.21);
      shape.lineTo(2.22, 0.21);
      shape.lineTo(2.28, 0.58);
      shape.lineTo(1.45, 0.86);
      shape.lineTo(0.6, 1.19);
      shape.lineTo(-0.38, 1.19);
      shape.lineTo(-1.18, 0.78);
      shape.lineTo(-2.16, 0.52);
    }
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: bodyStyle === 'chiron' ? 1.84 : 1.72,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 4,
    });
    extrude.center();
    extrude.rotateY(Math.PI / 2);
    return extrude;
  }, [bodyStyle]);

  const baseWheelHeights = [0.35, 0.35, 0.36, 0.36];

  useFrame(({ clock }) => {
    const v = visualRef?.current;
    if (!v) return;

    if (chassisRef.current) {
      chassisRef.current.rotation.x = v.bodyPitch;
      chassisRef.current.rotation.z = v.bodyRoll;
    }
    if (driverHeadRef.current) {
      driverHeadRef.current.rotation.y = v.steerAngle * 0.48;
      driverHeadRef.current.rotation.z = -v.bodyRoll * 1.8 + v.steerAngle * 0.18;
    }
    if (flSteerRef.current) flSteerRef.current.rotation.y = v.steerAngle;
    if (frSteerRef.current) frSteerRef.current.rotation.y = v.steerAngle;

    for (let i = 0; i < 4; i++) {
      const comp = v.wheelCompressions ? v.wheelCompressions[i] : 0;
      const wh = wheelHeightRefs.current[i];
      if (wh) wh.position.y = baseWheelHeights[i] + comp * 0.55;
      const arm = wishboneRefs.current[i];
      if (arm) {
        const side = i % 2 === 0 ? -1 : 1;
        arm.rotation.z = side * (comp * 0.9 - 0.06);
      }
      const ws = wheelSpinRefs.current[i];
      if (ws) ws.rotation.x = -v.wheelSpin;
      const rm = rotorMatRefs.current[i];
      if (rm) rm.emissiveIntensity = v.brakeHeat * 3.8;
    }

    if (brakeMatRef.current) {
      brakeMatRef.current.emissiveIntensity = v.isBraking ? 5.2 : 1.15;
    }

    const flicker = 0.82 + Math.sin(clock.elapsedTime * 58) * 0.22;
    const flicker2 = 0.88 + Math.cos(clock.elapsedTime * 74) * 0.18;
    for (let i = 0; i < 2; i++) {
      const outer = flameOuterRefs.current[i];
      const inner = flameInnerRefs.current[i];
      if (outer) {
        outer.visible = v.isBoosting;
        outer.scale.set(
          v.isBoosting ? flicker : 0.001,
          v.isBoosting ? flicker : 0.001,
          v.isBoosting ? 1.25 * flicker : 0.001
        );
      }
      if (inner) {
        inner.visible = v.isBoosting;
        inner.scale.set(
          v.isBoosting ? 0.65 * flicker2 : 0.001,
          v.isBoosting ? 0.65 * flicker2 : 0.001,
          v.isBoosting ? 0.95 * flicker2 : 0.001
        );
      }
    }
  });

  const caliperColor =
    bodyStyle === 'chiron'
      ? '#38bdf8'
      : paint.hex === '#dc2626'
        ? '#f59e0b'
        : '#ef4444';

  const exhaustPositions =
    bodyStyle === '765lt'
      ? [-0.14, 0.14]
      : bodyStyle === 'revuelto'
        ? [-0.3, 0.3]
        : [-0.52, 0.52];
  const exhaustY = bodyStyle === 'revuelto' ? 0.62 : bodyStyle === '765lt' ? 0.48 : 0.32;

  return (
    <group>
      <group ref={chassisRef}>
        {/* Main Sculpted Body */}
        <mesh geometry={bodyGeo} position={[0, 0.72, 0]} castShadow receiveShadow>
          <meshPhysicalMaterial
            color={paint.hex}
            metalness={paint.metalness}
            roughness={paint.roughness}
            clearcoat={1}
            clearcoatRoughness={0.06}
            envMapIntensity={1.45}
          />
        </mesh>

        {/* Bugatti Chiron Signature Two-Tone Rear Accent & Horseshoe Grille */}
        {bodyStyle === 'chiron' && (
          <>
            <mesh position={[0, 0.72, 0.6]} castShadow>
              <boxGeometry args={[1.88, 0.68, 2.2]} />
              <meshPhysicalMaterial color="#0f172a" metalness={0.7} roughness={0.25} clearcoat={0.9} />
            </mesh>
            <mesh position={[0, 0.44, -2.26]}>
              <torusGeometry args={[0.2, 0.035, 10, 20]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.15} />
            </mesh>
          </>
        )}

        {/* Tinted Canopy + Visible Driver */}
        <mesh position={[0, 1.02, 0.12]} castShadow>
          <boxGeometry args={[1.42, 0.34, 1.56]} />
          <meshPhysicalMaterial
            color="#0b1322"
            metalness={0.2}
            roughness={0.05}
            clearcoat={1}
            transparent
            opacity={0.72}
            envMapIntensity={1.7}
          />
        </mesh>

        {/* Cockpit Driver */}
        <group position={[-0.3, 0.76, 0.18]}>
          <mesh position={[0, 0.16, 0.14]} rotation={[-0.22, 0, 0]}>
            <boxGeometry args={[0.38, 0.44, 0.09]} />
            <meshStandardMaterial color="#111827" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.16, 0.05]} rotation={[-0.18, 0, 0]}>
            <boxGeometry args={[0.32, 0.32, 0.2]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.65} />
          </mesh>
          <group ref={driverHeadRef} position={[0, 0.39, 0.02]}>
            <mesh>
              <sphereGeometry args={[0.125, 16, 16]} />
              <meshPhysicalMaterial color={paint.hex} clearcoat={1} roughness={0.15} />
            </mesh>
            <mesh position={[0, 0.01, -0.09]}>
              <boxGeometry args={[0.17, 0.065, 0.08]} />
              <meshStandardMaterial color="#090d16" metalness={0.9} roughness={0.1} />
            </mesh>
          </group>
        </group>

        {/* Front Carbon Splitter & Canards */}
        <mesh position={[0, 0.24, -2.18]} castShadow>
          <boxGeometry args={[1.98, 0.065, 0.46]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.45} />
        </mesh>

        {/* Side Skirts & Intakes */}
        {[-0.95, 0.95].map((xS) => (
          <group key={xS}>
            <mesh position={[xS, 0.26, 0]} castShadow>
              <boxGeometry args={[0.1, 0.1, 2.5]} />
              <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.4} />
            </mesh>
            <mesh position={[xS * 0.98, 0.58, 0.56]}>
              <boxGeometry args={[0.06, 0.26, 0.52]} />
              <meshStandardMaterial color="#090d16" roughness={0.7} />
            </mesh>
          </group>
        ))}

        {/* Rear Diffuser */}
        <mesh position={[0, 0.28, 2.18]} castShadow>
          <boxGeometry args={[1.82, 0.17, 0.28]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.5} />
        </mesh>

        {/* Signature Rear Wing per Model */}
        {bodyStyle === 'sf90' || bodyStyle === 'chiron' ? (
          // Low Integrated Active Aero Spoiler
          <mesh position={[0, 0.92, 2.12]} rotation={[-0.12, 0, 0]} castShadow>
            <boxGeometry args={[1.76, 0.05, 0.28]} />
            <meshPhysicalMaterial color={paint.accentHex} metalness={0.7} roughness={0.2} clearcoat={0.9} />
          </mesh>
        ) : (
          // Revuelto / 765LT Active Track Wing
          <group position={[0, 1.22, 2.04]}>
            {[-0.55, 0.55].map((wx) => (
              <mesh key={wx} position={[wx, -0.18, 0.04]} castShadow>
                <boxGeometry args={[0.05, 0.34, 0.16]} />
                <meshStandardMaterial color="#111827" metalness={0.7} roughness={0.3} />
              </mesh>
            ))}
            <mesh rotation={[-0.08, 0, 0]} castShadow>
              <boxGeometry args={[1.9, 0.05, 0.32]} />
              <meshPhysicalMaterial color={paint.accentHex} metalness={0.7} roughness={0.2} clearcoat={0.9} />
            </mesh>
          </group>
        )}

        {/* LED Headlights */}
        {[-0.66, 0.66].map((xH) => (
          <mesh key={xH} position={[xH, 0.54, -2.23]} rotation={[0, bodyStyle === 'revuelto' ? (xH < 0 ? 0.2 : -0.2) : 0, 0]}>
            <boxGeometry args={[0.38, 0.08, 0.08]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#e0f2fe"
              emissiveIntensity={2.6}
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* Full-Width Rear Brake Light Bar */}
        <mesh position={[0, 0.72, 2.26]}>
          <boxGeometry args={[1.68, 0.09, 0.06]} />
          <meshStandardMaterial
            ref={brakeMatRef}
            color="#ff1e2d"
            emissive="#ff1e2d"
            emissiveIntensity={1.25}
            toneMapped={false}
          />
        </mesh>

        {/* Exhausts & Dual-Tone Blue/Orange Nitro Afterburners */}
        {exhaustPositions.map((xPos, idx) => (
          <group key={idx} position={[xPos, exhaustY, 2.28]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.068, 0.078, 0.16, 16]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh
              ref={(el) => {
                flameOuterRefs.current[idx] = el;
              }}
              position={[0, 0, 0.48]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.13, 0.96, 16]} />
              <meshBasicMaterial color="#38bdf8" toneMapped={false} transparent opacity={0.86} />
            </mesh>
            <mesh
              ref={(el) => {
                flameInnerRefs.current[idx] = el;
              }}
              position={[0, 0, 0.34]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.08, 0.64, 14]} />
              <meshBasicMaterial color="#fb923c" toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* Side Mirrors */}
        {[-0.96, 0.96].map((xM) => (
          <mesh key={xM} position={[xM, 0.94, -0.58]} castShadow>
            <boxGeometry args={[0.2, 0.09, 0.14]} />
            <meshPhysicalMaterial color={paint.hex} metalness={0.6} roughness={0.2} clearcoat={1} />
          </mesh>
        ))}
      </group>

      {/* Suspension Wishbone Arms */}
      {[
        [-0.58, 0.38, -1.38],
        [0.58, 0.38, -1.38],
        [-0.6, 0.39, 1.36],
        [0.6, 0.39, 1.36],
      ].map(([ax, ay, az], idx) => (
        <mesh
          key={`arm-${idx}`}
          ref={(el) => {
            wishboneRefs.current[idx] = el;
          }}
          position={[ax, ay, az]}
        >
          <boxGeometry args={[0.56, 0.045, 0.12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}

      {/* 4 Independent Suspended Wheels */}
      <group
        position={[-0.89, 0.35, -1.38]}
        ref={(el) => {
          wheelHeightRefs.current[0] = el;
        }}
      >
        <group ref={flSteerRef}>
          <WheelAssembly
            side={-1}
            caliperColor={caliperColor}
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
        position={[0.89, 0.35, -1.38]}
        ref={(el) => {
          wheelHeightRefs.current[1] = el;
        }}
      >
        <group ref={frSteerRef}>
          <WheelAssembly
            side={1}
            caliperColor={caliperColor}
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
        position={[-0.91, 0.36, 1.36]}
        ref={(el) => {
          wheelHeightRefs.current[2] = el;
        }}
      >
        <WheelAssembly
          radius={0.36}
          width={0.32}
          side={-1}
          caliperColor={caliperColor}
          rotorMatRef={(el) => {
            rotorMatRefs.current[2] = el;
          }}
          spinRef={(el) => {
            wheelSpinRefs.current[2] = el;
          }}
        />
      </group>

      <group
        position={[0.91, 0.36, 1.36]}
        ref={(el) => {
          wheelHeightRefs.current[3] = el;
        }}
      >
        <WheelAssembly
          radius={0.36}
          width={0.32}
          side={1}
          caliperColor={caliperColor}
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
