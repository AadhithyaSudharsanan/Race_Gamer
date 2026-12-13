import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, Sky, Stars } from '@react-three/drei';
import { Bloom, ChromaticAberration, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { ChromaticAberrationEffect, VignetteEffect } from 'postprocessing';
import type RAPIER_TYPE from '@dimforge/rapier3d-compat';
import { getRapier } from '../../game/rapier';
import { findClosestTrackPoint, TrackData } from '../../game/track';
import { LevelAtmosphere, LevelConfig } from '../../game/levels';
import { AiBotConfig, createAiBotsForLevel } from '../../game/aiRacers';
import { getVehicleById } from '../../game/vehicles';
import {
  CameraMode,
  LobbyPlayer,
  MultiplayerRole,
  NetworkRacerState,
  PAINT_OPTIONS,
  PaintOption,
  QualityMode,
  RaceStandingEntry,
  SyncedAiSnapshot,
  TelemetryData,
  VehicleSpec,
} from '../../types/game';
import { SportsCarModel, VehicleVisualState } from '../vehicles/SportsCarModel';
import { SuperbikeModel } from '../vehicles/SuperbikeModel';
import { TrackMesh } from '../scene/TrackMesh';
import { SkidMarkBuffer, SkidMarks } from '../scene/SkidMarks';
import { ParticlePool, Particles } from '../scene/Particles';
import { soundEngine } from '../../audio/soundEngine';

export interface MultiplayerSceneConfig {
  active: boolean;
  role: MultiplayerRole;
  localPlayerId: string;
  localDriverName: string;
  localGridSlot: number;
  lobbyPlayers: LobbyPlayer[];
  fillWithAi: boolean;
  launchLocalTimeMs: number;
  remoteRacersRef: React.MutableRefObject<Record<string, NetworkRacerState>>;
  remoteLastSeenRef: React.MutableRefObject<Record<string, number>>;
  syncedAiStatesRef: React.MutableRefObject<SyncedAiSnapshot[]>;
  publishRaceSnapshot: (localState: NetworkRacerState, aiSnapshots: SyncedAiSnapshot[]) => void;
  onCountdownChange: (label: string | null) => void;
  onStandingsUpdate?: (standings: RaceStandingEntry[]) => void;
}

interface RaceSceneProps {
  track: TrackData;
  level: LevelConfig;
  atmosphere: LevelAtmosphere;
  vehicleSpec: VehicleSpec;
  paint: PaintOption;
  quality: QualityMode;
  multiplayer?: MultiplayerSceneConfig;
  onTelemetry: (data: TelemetryData) => void;
  onRaceFinish: (
    lapTimesMs: number[],
    bestLapMs: number | null,
    totalTimeMs: number,
    standings: RaceStandingEntry[]
  ) => void;
  resetSignal: number;
  cameraToggleSignal: number;
}

interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
}

interface AiBotRuntime {
  config: AiBotConfig;
  t: number;
  speedMs: number;
  laneOffset: number;
  lap: number;
  finished: boolean;
  finishTimeMs: number | null;
  wheelSpin: number;
  steerSmoothed: number;
  leanSmoothed: number;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  body: RAPIER_TYPE.RigidBody | null;
  visualRef: React.MutableRefObject<VehicleVisualState>;
  groupRef: React.RefObject<THREE.Group | null>;
  spriteRef: React.RefObject<THREE.Sprite | null>;
  lastBadgeRank: number;
}

interface RemoteRacerRuntime {
  player: LobbyPlayer;
  vehicle: VehicleSpec;
  paint: PaintOption;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  hasPacket: boolean;
  wheelSpin: number;
  steerSmoothed: number;
  leanSmoothed: number;
  speedMs: number;
  lap: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  disconnected: boolean;
  body: RAPIER_TYPE.RigidBody | null;
  visualRef: React.MutableRefObject<VehicleVisualState>;
  groupRef: React.RefObject<THREE.Group | null>;
  spriteRef: React.RefObject<THREE.Sprite | null>;
  lastBadgeRank: number;
}

const UP = new THREE.Vector3(0, 1, 0);

const STATIC_COLLISION_GROUP = (0x0001 << 16) | 0xffff;
const VEHICLE_COLLISION_GROUP = (0x0002 << 16) | 0x0009; // collides with static (1) + AI (8)
const RAYCAST_FILTER_GROUP = (0x0004 << 16) | 0x0001; // hits static world only
const AI_COLLISION_GROUP = (0x0008 << 16) | 0x0002; // collides with player (2)

function createBadgeTexture(rank: number, driverName: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 72);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 56, 18);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Rank pill
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.roundRect(14, 14, 46, 44, 12);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`P${rank}`, 37, 37);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(driverName, 72, 37);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const AiRacerMesh: React.FC<{
  bot: AiBotConfig;
  groupRef: React.RefObject<THREE.Group | null>;
  spriteRef: React.RefObject<THREE.Sprite | null>;
  visualRef: React.MutableRefObject<VehicleVisualState>;
  initialRank: number;
}> = ({ bot, groupRef, spriteRef, visualRef, initialRank }) => {
  const badgeTex = useMemo(
    () => createBadgeTexture(initialRank, bot.driverName, bot.paint.hex),
    [initialRank, bot.driverName, bot.paint.hex]
  );

  return (
    <group ref={groupRef}>
      {bot.vehicle.type === 'car' ? (
        <SportsCarModel
          paint={bot.paint}
          bodyStyle={bot.vehicle.bodyStyle}
          visualRef={visualRef}
        />
      ) : (
        <SuperbikeModel
          paint={bot.paint}
          bodyStyle={bot.vehicle.bodyStyle}
          visualRef={visualRef}
        />
      )}
      <sprite ref={spriteRef} position={[0, 2.35, 0]} scale={[3.0, 0.84, 1]}>
        <spriteMaterial map={badgeTex} transparent depthWrite={false} />
      </sprite>
    </group>
  );
};

const RemoteRacerMesh: React.FC<{
  racer: RemoteRacerRuntime;
}> = ({ racer }) => {
  const badgeTex = useMemo(
    () => createBadgeTexture(racer.player.gridSlot + 1, racer.player.name, racer.paint.hex),
    [racer.player.gridSlot, racer.player.name, racer.paint.hex]
  );

  return (
    <group ref={racer.groupRef}>
      {racer.vehicle.type === 'car' ? (
        <SportsCarModel
          paint={racer.paint}
          bodyStyle={racer.vehicle.bodyStyle}
          visualRef={racer.visualRef}
        />
      ) : (
        <SuperbikeModel
          paint={racer.paint}
          bodyStyle={racer.vehicle.bodyStyle}
          visualRef={racer.visualRef}
        />
      )}
      <sprite ref={racer.spriteRef} position={[0, 2.38, 0]} scale={[3.15, 0.88, 1]}>
        <spriteMaterial map={badgeTex} transparent depthWrite={false} />
      </sprite>
    </group>
  );
};

export const RaceScene: React.FC<RaceSceneProps> = ({
  track,
  level,
  atmosphere,
  vehicleSpec,
  paint,
  quality,
  multiplayer,
  onTelemetry,
  onRaceFinish,
  resetSignal,
  cameraToggleSignal,
}) => {
  const { camera } = useThree();
  const [rapierReady, setRapierReady] = useState(false);
  const atmosphereRef = useRef(atmosphere);
  atmosphereRef.current = atmosphere;
  const multiplayerRef = useRef(multiplayer);
  multiplayerRef.current = multiplayer;
  const lastCountdownLabelRef = useRef<string | null>(null);

  const worldRef = useRef<RAPIER_TYPE.World | null>(null);
  const rapierRef = useRef<typeof RAPIER_TYPE | null>(null);
  const bodyRef = useRef<RAPIER_TYPE.RigidBody | null>(null);
  const colliderRef = useRef<RAPIER_TYPE.Collider | null>(null);

  const vehicleGroupRef = useRef<THREE.Group>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const headlightTarget = useMemo(() => new THREE.Object3D(), []);
  const headlightRef = useRef<THREE.SpotLight>(null);
  const sunTargetObj = useMemo(() => new THREE.Object3D(), []);
  const skidBuffer = useMemo(() => new SkidMarkBuffer(), []);
  const particlePool = useMemo(() => new ParticlePool(), []);

  const chromaRef = useRef<ChromaticAberrationEffect>(null);
  const vignetteRef = useRef<VignetteEffect>(null);
  const chromaOffset = useMemo(() => new THREE.Vector2(0, 0), []);

  const aiBotConfigs = useMemo(() => {
    const base = createAiBotsForLevel(level.id, vehicleSpec, paint.id);
    if (!multiplayer?.active) return base;
    if (!multiplayer.fillWithAi) return [];
    const emptySlots = Math.max(0, 4 - multiplayer.lobbyPlayers.length);
    return base.slice(0, emptySlots).map((b, idx) => {
      const slot = multiplayer.lobbyPlayers.length + idx;
      return {
        ...b,
        startT: slot * 0.0055,
        baseLaneOffset: slot % 2 === 0 ? -3.0 : 3.0,
      };
    });
  }, [
    level.id,
    vehicleSpec,
    paint.id,
    multiplayer?.active,
    multiplayer?.fillWithAi,
    multiplayer?.lobbyPlayers.length,
  ]);

  const remoteRuntimeRef = useRef<RemoteRacerRuntime[]>([]);
  remoteRuntimeRef.current = useMemo(() => {
    if (!multiplayer?.active) return [];
    const N = track.samples.length;
    return multiplayer.lobbyPlayers
      .filter((p) => p.playerId !== multiplayer.localPlayerId)
      .map((p) => {
        const veh = getVehicleById(p.vehicleId);
        const foundPaint =
          PAINT_OPTIONS.find((opt) => opt.id === p.paintId) ?? {
            ...PAINT_OPTIONS[0],
            id: p.paintId,
            hex: p.liveryColor || '#38bdf8',
          };
        const slot = p.gridSlot;
        const startT = slot * 0.0055;
        const laneOffset = slot % 2 === 0 ? -3.0 : 3.0;
        const sIdx = Math.floor(startT * N) % N;
        const s = track.samples[sIdx];
        const initPos = s.point
          .clone()
          .addScaledVector(s.right, laneOffset)
          .addScaledVector(s.normal, 0.04);
        const basis = new THREE.Matrix4().makeBasis(s.right, s.normal, s.tangent.clone().negate());
        const initQuat = new THREE.Quaternion().setFromRotationMatrix(basis);

        return {
          player: p,
          vehicle: veh,
          paint: foundPaint,
          pos: initPos.clone(),
          quat: initQuat.clone(),
          targetPos: initPos.clone(),
          targetQuat: initQuat.clone(),
          hasPacket: false,
          wheelSpin: 0,
          steerSmoothed: 0,
          leanSmoothed: 0,
          speedMs: 0,
          lap: 1,
          progress: startT,
          finished: false,
          finishTimeMs: null,
          disconnected: false,
          body: null,
          visualRef: {
            current: {
              steerAngle: 0,
              wheelSpin: 0,
              isBraking: false,
              brakeHeat: 0,
              isBoosting: false,
              leanAngle: 0,
              wheelieAngle: 0,
              bodyPitch: 0,
              bodyRoll: 0,
              wheelCompressions: [0, 0, 0, 0],
              speedRatio: 0,
            },
          },
          groupRef: React.createRef<THREE.Group | null>(),
          spriteRef: React.createRef<THREE.Sprite | null>(),
          lastBadgeRank: p.gridSlot + 1,
        };
      });
  }, [multiplayer?.active, multiplayer?.localPlayerId, multiplayer?.lobbyPlayers, track]);

  const aiRuntimeRef = useRef<AiBotRuntime[]>([]);
  aiRuntimeRef.current = useMemo(
    () =>
      aiBotConfigs.map((cfg, idx) => ({
        config: cfg,
        t: cfg.startT,
        speedMs: 0,
        laneOffset: cfg.baseLaneOffset,
        lap: 1,
        finished: false,
        finishTimeMs: null,
        wheelSpin: 0,
        steerSmoothed: 0,
        leanSmoothed: 0,
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        body: null,
        visualRef: {
          current: {
            steerAngle: 0,
            wheelSpin: 0,
            isBraking: false,
            brakeHeat: 0,
            isBoosting: false,
            leanAngle: 0,
            wheelieAngle: 0,
            bodyPitch: 0,
            bodyRoll: 0,
            wheelCompressions: [0, 0, 0, 0],
            speedRatio: 0,
          },
        },
        groupRef: React.createRef<THREE.Group | null>(),
        spriteRef: React.createRef<THREE.Sprite | null>(),
        lastBadgeRank: idx + 1,
      })),
    [aiBotConfigs]
  );

  const inputRef = useRef<InputState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  });

  const cameraModeRef = useRef<CameraMode>('chase');
  const visualRef = useRef<VehicleVisualState>({
    steerAngle: 0,
    wheelSpin: 0,
    isBraking: false,
    brakeHeat: 0,
    isBoosting: false,
    leanAngle: 0,
    wheelieAngle: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    wheelCompressions: [0, 0, 0, 0],
    speedRatio: 0,
  });

  const simRef = useRef({
    steerSmoothed: 0,
    nitro: 100,
    wheelSpin: 0,
    leanSmoothed: 0,
    wheelieSmoothed: 0,
    pitchSmoothed: 0,
    rollSmoothed: 0,
    brakeHeat: 0,
    prevForwardSpeed: 0,
    prevVerticalVel: 0,
    closestIdx: 0,
    lastT: 0,
    lap: 1,
    lapStartMs: performance.now(),
    raceStartMs: performance.now(),
    lapTimesMs: [] as number[],
    bestLapMs: null as number | null,
    finished: false,
    passedS1: false,
    passedS2: false,
    passedS3: false,
    camPos: new THREE.Vector3(0, 4, 64),
    camLook: new THREE.Vector3(0, 1, 40),
    camRoll: 0,
    nitroKick: 0,
    telemetryTimer: 0,
    skidTimer: 0,
    particleTimer: 0,
    sparkTimer: 0,
    outOfBoundsTimer: 0,
    barrierStuckTimer: 0,
    rpmSmoothed: 0.14,
  });

  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      vel: new THREE.Vector3(),
      fwd: new THREE.Vector3(),
      right: new THREE.Vector3(),
      upVec: new THREE.Vector3(),
      rayDir: new THREE.Vector3(),
      wheelWorld: new THREE.Vector3(),
      desiredCamPos: new THREE.Vector3(),
      desiredCamLook: new THREE.Vector3(),
      surfaceNormal: new THREE.Vector3(0, 1, 0),
    }),
    []
  );

  const placeVehicleAtSample = (sampleIdx: number) => {
    const body = bodyRef.current;
    if (!body) return;
    const s = track.samples[sampleIdx];
    const startPos = s.point.clone().addScaledVector(s.normal, 1.2);
    const basis = new THREE.Matrix4().makeBasis(
      s.right,
      s.normal,
      s.tangent.clone().negate()
    );
    const q = new THREE.Quaternion().setFromRotationMatrix(basis);

    body.resetForces(true);
    body.resetTorques(true);
    body.setTranslation({ x: startPos.x, y: startPos.y, z: startPos.z }, true);
    body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    simRef.current.closestIdx = sampleIdx;
    simRef.current.prevForwardSpeed = 0;
    simRef.current.prevVerticalVel = 0;

    const camOffset = s.tangent.clone().multiplyScalar(-7.5).addScaledVector(s.normal, 3.0);
    simRef.current.camPos.copy(startPos).add(camOffset);
    simRef.current.camLook.copy(startPos).addScaledVector(s.tangent, 8);
  };

  // Initialize Rapier world, static track colliders, player & AI bots
  useEffect(() => {
    let cancelled = false;

    getRapier().then((RAPIER) => {
      if (cancelled) return;
      rapierRef.current = RAPIER;

      const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
      worldRef.current = world;

      const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const roadCol = RAPIER.ColliderDesc.trimesh(
        track.colliderVertices,
        track.colliderIndices,
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
      )
        .setCollisionGroups(STATIC_COLLISION_GROUP)
        .setFriction(0.0)
        .setRestitution(0.0);
      world.createCollider(roadCol, roadBody);

      const groundBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1.0, 0)
      );
      const groundCol = RAPIER.ColliderDesc.cuboid(1200, 1.0, 1200)
        .setCollisionGroups(STATIC_COLLISION_GROUP)
        .setFriction(0.05)
        .setRestitution(0.0);
      world.createCollider(groundCol, groundBody);

      const wallBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const wallCol = RAPIER.ColliderDesc.trimesh(
        track.wallVertices,
        track.wallIndices,
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
      )
        .setCollisionGroups(STATIC_COLLISION_GROUP)
        .setFriction(0.0)
        .setRestitution(0.28);
      world.createCollider(wallCol, wallBody);

      world.step();

      // Player Body (spawn at assigned multiplayer grid slot or pole in solo)
      const mp = multiplayerRef.current;
      const N = track.samples.length;
      const startSlot = mp?.active ? mp.localGridSlot : 0;
      const startSampleIdx = mp?.active ? Math.floor(startSlot * 0.0055 * N) % N : 0;
      const startLaneOffset = mp?.active ? (startSlot % 2 === 0 ? -3.0 : 3.0) : 0;

      const s0 = track.samples[startSampleIdx];
      const spawnPos = s0.point
        .clone()
        .addScaledVector(s0.right, startLaneOffset)
        .addScaledVector(s0.normal, 1.2);
      const basis = new THREE.Matrix4().makeBasis(
        s0.right,
        s0.normal,
        s0.tangent.clone().negate()
      );
      const spawnQuat = new THREE.Quaternion().setFromRotationMatrix(basis);

      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
        .setRotation({
          x: spawnQuat.x,
          y: spawnQuat.y,
          z: spawnQuat.z,
          w: spawnQuat.w,
        })
        .setLinvel(0, 0, 0)
        .setAngvel({ x: 0, y: 0, z: 0 })
        .setLinearDamping(0.08)
        .setAngularDamping(3.6)
        .setCanSleep(false);

      const playerBody = world.createRigidBody(bodyDesc);
      bodyRef.current = playerBody;

      const hullDesc =
        vehicleSpec.type === 'car'
          ? RAPIER.ColliderDesc.cuboid(0.86, 0.32, 1.92)
              .setTranslation(0, 0.58, 0)
              .setMass(vehicleSpec.physics.massKg)
          : RAPIER.ColliderDesc.cuboid(0.3, 0.36, 0.9)
              .setTranslation(0, 0.62, 0)
              .setMass(vehicleSpec.physics.massKg + 70);

      hullDesc
        .setCollisionGroups(VEHICLE_COLLISION_GROUP)
        .setFriction(0.0)
        .setRestitution(0.16);

      const col = world.createCollider(hullDesc, playerBody);
      colliderRef.current = col;

      // Spawn Remote Human Player Kinematic RigidBodies
      remoteRuntimeRef.current.forEach((remote) => {
        const remoteBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(remote.pos.x, remote.pos.y, remote.pos.z)
            .setRotation({
              x: remote.quat.x,
              y: remote.quat.y,
              z: remote.quat.z,
              w: remote.quat.w,
            })
        );
        const remoteHull =
          remote.vehicle.type === 'car'
            ? RAPIER.ColliderDesc.cuboid(0.85, 0.42, 1.9).setTranslation(0, 0.6, 0)
            : RAPIER.ColliderDesc.cuboid(0.32, 0.45, 0.92).setTranslation(0, 0.6, 0);
        remoteHull.setCollisionGroups(AI_COLLISION_GROUP).setFriction(0.05).setRestitution(0.35);
        world.createCollider(remoteHull, remoteBody);
        remote.body = remoteBody;
      });

      // Spawn AI Kinematic RigidBodies on staggered grid ahead of start line
      aiRuntimeRef.current.forEach((bot) => {
        const sIdx = Math.floor(bot.config.startT * N) % N;
        const bs = track.samples[sIdx];
        const bPos = bs.point
          .clone()
          .addScaledVector(bs.right, bot.laneOffset)
          .addScaledVector(bs.normal, 0.04);
        const bBasis = new THREE.Matrix4().makeBasis(
          bs.right,
          bs.normal,
          bs.tangent.clone().negate()
        );
        const bQuat = new THREE.Quaternion().setFromRotationMatrix(bBasis);
        bot.pos.copy(bPos);
        bot.quat.copy(bQuat);

        const aiBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(bPos.x, bPos.y, bPos.z)
            .setRotation({ x: bQuat.x, y: bQuat.y, z: bQuat.z, w: bQuat.w })
        );
        const aiHull =
          bot.config.vehicle.type === 'car'
            ? RAPIER.ColliderDesc.cuboid(0.85, 0.42, 1.9).setTranslation(0, 0.6, 0)
            : RAPIER.ColliderDesc.cuboid(0.32, 0.45, 0.92).setTranslation(0, 0.6, 0);
        aiHull.setCollisionGroups(AI_COLLISION_GROUP).setFriction(0.05).setRestitution(0.35);
        world.createCollider(aiHull, aiBody);
        bot.body = aiBody;
      });

      const now = performance.now();
      const raceOriginMs = mp?.active ? mp.launchLocalTimeMs : now;
      simRef.current.lap = 1;
      simRef.current.lapStartMs = raceOriginMs;
      simRef.current.raceStartMs = raceOriginMs;
      simRef.current.lapTimesMs = [];
      simRef.current.bestLapMs = null;
      simRef.current.finished = false;
      simRef.current.passedS1 = false;
      simRef.current.passedS2 = false;
      simRef.current.passedS3 = false;
      simRef.current.nitro = 100;
      simRef.current.closestIdx = startSampleIdx;
      simRef.current.lastT = startSampleIdx / Math.max(1, N);
      simRef.current.brakeHeat = 0;
      simRef.current.camRoll = 0;
      simRef.current.nitroKick = 0;
      simRef.current.outOfBoundsTimer = 0;
      simRef.current.barrierStuckTimer = 0;
      skidBuffer.clear();
      particlePool.clear();

      const camOffset = s0.tangent.clone().multiplyScalar(-7.5).addScaledVector(s0.normal, 3.0);
      simRef.current.camPos.copy(spawnPos).add(camOffset);
      simRef.current.camLook.copy(spawnPos).addScaledVector(s0.tangent, 8);

      setRapierReady(true);
    });

    return () => {
      cancelled = true;
      if (worldRef.current) {
        worldRef.current.free();
        worldRef.current = null;
      }
      bodyRef.current = null;
      colliderRef.current = null;
    };
  }, [track, vehicleSpec, skidBuffer, particlePool]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') inputRef.current.forward = true;
      if (code === 'KeyS' || code === 'ArrowDown') inputRef.current.backward = true;
      if (code === 'KeyA' || code === 'ArrowLeft') inputRef.current.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') inputRef.current.right = true;
      if (code === 'Space') {
        e.preventDefault();
        inputRef.current.handbrake = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') inputRef.current.nitro = true;
      if (code === 'KeyC') {
        cameraModeRef.current = cameraModeRef.current === 'chase' ? 'hood' : 'chase';
      }
      if (code === 'KeyR') {
        placeVehicleAtSample(simRef.current.closestIdx);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') inputRef.current.forward = false;
      if (code === 'KeyS' || code === 'ArrowDown') inputRef.current.backward = false;
      if (code === 'KeyA' || code === 'ArrowLeft') inputRef.current.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') inputRef.current.right = false;
      if (code === 'Space') inputRef.current.handbrake = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') inputRef.current.nitro = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [track]);

  useEffect(() => {
    if (resetSignal > 0) {
      placeVehicleAtSample(simRef.current.closestIdx);
    }
  }, [resetSignal]);

  useEffect(() => {
    if (cameraToggleSignal > 0) {
      cameraModeRef.current = cameraModeRef.current === 'chase' ? 'hood' : 'chase';
    }
  }, [cameraToggleSignal]);

  useFrame(({ clock }, rawDelta) => {
    const world = worldRef.current;
    const RAPIER = rapierRef.current;
    const body = bodyRef.current;
    const collider = colliderRef.current;
    if (!rapierReady || !world || !RAPIER || !body || !collider) return;

    const dt = Math.min(rawDelta, 0.033);
    const sim = simRef.current;
    const inp = inputRef.current;
    const isBike = vehicleSpec.type === 'bike';
    const phys = vehicleSpec.physics;
    const N = track.samples.length;
    const mp = multiplayerRef.current;
    const nowPerf = performance.now();

    // Synchronized 3-2-1-GO countdown handling in multiplayer
    let isCountdownHold = false;
    if (mp?.active) {
      const remMs = mp.launchLocalTimeMs - nowPerf;
      let nextLabel: string | null = null;
      if (remMs > 0) {
        isCountdownHold = true;
        const sec = Math.min(3, Math.max(1, Math.ceil(remMs / 1000)));
        nextLabel = String(sec);
      } else if (remMs > -900) {
        nextLabel = 'GO!';
      }
      if (nextLabel !== lastCountdownLabelRef.current) {
        lastCountdownLabelRef.current = nextLabel;
        mp.onCountdownChange(nextLabel);
      }
    } else if (lastCountdownLabelRef.current !== null) {
      lastCountdownLabelRef.current = null;
    }

    body.resetForces(true);
    body.resetTorques(true);

    const tPos = body.translation();
    const tRot = body.rotation();
    tmp.pos.set(tPos.x, tPos.y, tPos.z);
    tmp.quat.set(tRot.x, tRot.y, tRot.z, tRot.w);

    const closest = findClosestTrackPoint(track, tmp.pos, sim.closestIdx);
    sim.closestIdx = closest.sampleIndex;

    if (tmp.pos.y < -5) {
      placeVehicleAtSample(sim.closestIdx);
      return;
    }

    const lv = body.linvel();
    if (lv.y < -28) {
      body.setLinvel({ x: lv.x, y: -28, z: lv.z }, true);
      lv.y = -28;
    }
    tmp.vel.set(lv.x, lv.y, lv.z);

    tmp.fwd.set(0, 0, -1).applyQuaternion(tmp.quat).normalize();
    tmp.right.set(1, 0, 0).applyQuaternion(tmp.quat).normalize();
    tmp.upVec.set(0, 1, 0).applyQuaternion(tmp.quat).normalize();

    // --- Player Suspension Raycast + Spline Contact ---
    const wheelOffsets: [number, number, number][] = isBike
      ? [
          [0, 0.8, -0.8],
          [0, 0.8, 0.74],
        ]
      : [
          [-0.86, 0.8, -1.38],
          [0.86, 0.8, -1.38],
          [-0.88, 0.8, 1.36],
          [0.88, 0.8, 1.36],
        ];

    const maxRayLen = 1.02;
    const springK = isBike ? 16500 : 42000;
    const damperC = isBike ? 2200 : 5500;
    const mass = body.mass();

    let groundedCount = 0;
    tmp.surfaceNormal.set(0, 0, 0);
    tmp.rayDir.copy(tmp.upVec).negate();
    const compressions: [number, number, number, number] = [0, 0, 0, 0];

    for (let i = 0; i < wheelOffsets.length; i++) {
      const [wx, wy, wz] = wheelOffsets[i];
      tmp.wheelWorld.set(wx, wy, wz).applyQuaternion(tmp.quat).add(tmp.pos);

      const wheelTrackSample = findClosestTrackPoint(track, tmp.wheelWorld, sim.closestIdx);
      const analyticalGroundY = wheelTrackSample.exactSurfaceY;

      const ray = new RAPIER.Ray(
        { x: tmp.wheelWorld.x, y: tmp.wheelWorld.y, z: tmp.wheelWorld.z },
        { x: tmp.rayDir.x, y: tmp.rayDir.y, z: tmp.rayDir.z }
      );

      const hit = world.castRayAndGetNormal(
        ray,
        maxRayLen,
        true,
        undefined,
        RAYCAST_FILTER_GROUP,
        collider
      );

      const rayBottomY = tmp.wheelWorld.y - maxRayLen;
      let hitToi: number | null = hit ? hit.timeOfImpact : null;
      let nx = wheelTrackSample.normal.x;
      let ny = wheelTrackSample.normal.y;
      let nz = wheelTrackSample.normal.z;

      if (hit) {
        const nLen = Math.hypot(hit.normal.x, hit.normal.y, hit.normal.z) || 1;
        nx = hit.normal.x / nLen;
        ny = hit.normal.y / nLen;
        nz = hit.normal.z / nLen;
      }

      const wheelOnTrack = Math.abs(wheelTrackSample.lateralOffset) <= track.wallOffset + 1.2;
      if (wheelOnTrack && rayBottomY <= analyticalGroundY) {
        const analyticalToi = Math.max(0, tmp.wheelWorld.y - analyticalGroundY);
        if (hitToi === null || analyticalToi < hitToi) {
          hitToi = analyticalToi;
          nx = wheelTrackSample.normal.x;
          ny = wheelTrackSample.normal.y;
          nz = wheelTrackSample.normal.z;
        }
      }

      if (hitToi !== null && hitToi <= maxRayLen) {
        groundedCount++;
        const compression = Math.max(0, maxRayLen - hitToi);
        const compVis = THREE.MathUtils.clamp(compression - 0.14, -0.06, 0.16);
        if (isBike) {
          if (i === 0) compressions[0] = compVis;
          else compressions[2] = compVis;
        } else {
          compressions[i] = compVis;
        }

        const pointVel = body.velocityAtPoint({
          x: tmp.wheelWorld.x,
          y: tmp.wheelWorld.y,
          z: tmp.wheelWorld.z,
        });
        const pvDotN = pointVel.x * nx + pointVel.y * ny + pointVel.z * nz;

        tmp.surfaceNormal.x += nx;
        tmp.surfaceNormal.y += ny;
        tmp.surfaceNormal.z += nz;

        const springForce = Math.max(0, compression * springK - pvDotN * damperC);

        body.addForceAtPoint(
          { x: nx * springForce, y: ny * springForce, z: nz * springForce },
          { x: tmp.wheelWorld.x, y: tmp.wheelWorld.y, z: tmp.wheelWorld.z },
          true
        );
      }
    }

    const isGrounded = groundedCount > 0;
    if (groundedCount > 0) {
      tmp.surfaceNormal.divideScalar(groundedCount).normalize();
    } else {
      tmp.surfaceNormal.copy(closest.normal);
    }

    const vertDelta = lv.y - sim.prevVerticalVel;
    sim.prevVerticalVel = lv.y;
    if (isGrounded && vertDelta > 8.5) {
      particlePool.emitSparks(tmp.pos, tmp.vel, 8);
    }

    const alignAxis = new THREE.Vector3().crossVectors(tmp.upVec, tmp.surfaceNormal);
    const alignStrength = isBike ? 16.0 : 12.5;
    const av = body.angvel();
    body.applyTorqueImpulse(
      {
        x: (alignAxis.x * alignStrength - av.x * 1.45) * mass * dt * 2.2,
        y: 0,
        z: (alignAxis.z * alignStrength - av.z * 1.45) * mass * dt * 2.2,
      },
      true
    );

    // --- Player Driving & Steering (High-responsiveness cornering & instant reverse) ---
    const targetSteer = isCountdownHold ? 0 : (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
    const steerRate = isBike ? 14.5 : 12.5;
    sim.steerSmoothed = THREE.MathUtils.lerp(
      sim.steerSmoothed,
      targetSteer,
      1 - Math.exp(-steerRate * dt)
    );

    const forwardSpeed = tmp.vel.dot(tmp.fwd);
    const lateralSpeed = tmp.vel.dot(tmp.right);
    const speedAbs = Math.abs(forwardSpeed);
    const speedKmh = tmp.vel.length() * 3.6;

    const wantsNitro = inp.nitro && inp.forward && !inp.handbrake && sim.nitro > 1.5;
    const isBoosting = !isCountdownHold && wantsNitro && !sim.finished;
    if (isBoosting) {
      sim.nitro = Math.max(0, sim.nitro - 24 * dt);
      sim.nitroKick = THREE.MathUtils.lerp(sim.nitroKick, 1, 1 - Math.exp(-8 * dt));
    } else {
      const recharge = inp.handbrake && speedAbs > 10 ? 11.5 : 6.8;
      sim.nitro = Math.min(100, sim.nitro + recharge * dt);
      sim.nitroKick = THREE.MathUtils.lerp(sim.nitroKick, 0, 1 - Math.exp(-6 * dt));
    }

    const baseMaxMs = phys.maxSpeedKmh / 3.6;
    const maxSpeedMs = isBoosting ? baseMaxMs * 1.15 : baseMaxMs;
    const baseAccel = phys.accelRate;
    const nitroAccel = phys.accelRate * phys.nitroBoostFactor;
    const brakeDecel = phys.brakeForce;

    let throttleInput = 0;
    let isBraking = false;

    if (isCountdownHold) {
      // Hold vehicle cleanly on starting grid while allowing neutral revving
      throttleInput = inp.forward ? 0.85 : 0;
      body.setLinvel({ x: 0, y: Math.min(0, lv.y), z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    } else if (isGrounded && !sim.finished) {
      if (inp.forward) {
        throttleInput = 1;
        if (forwardSpeed < maxSpeedMs) {
          const speedRatio = Math.max(0, forwardSpeed / maxSpeedMs);
          const torqueCurve = 1.0 - 0.52 * speedRatio * speedRatio;
          const accel = (isBoosting ? nitroAccel : baseAccel) * torqueCurve;
          body.applyImpulse(
            {
              x: tmp.fwd.x * accel * mass * dt,
              y: tmp.fwd.y * accel * mass * dt,
              z: tmp.fwd.z * accel * mass * dt,
            },
            true
          );
        }
      }

      if (inp.backward) {
        isBraking = true;
        if (forwardSpeed > 0.8) {
          body.applyImpulse(
            {
              x: -tmp.fwd.x * brakeDecel * mass * dt,
              y: -tmp.fwd.y * brakeDecel * mass * dt,
              z: -tmp.fwd.z * brakeDecel * mass * dt,
            },
            true
          );
        } else if (forwardSpeed > -22) {
          // Immediate reverse gear with strong torque to back off barriers cleanly
          const revAccel = 22.0;
          body.applyImpulse(
            {
              x: -tmp.fwd.x * revAccel * mass * dt,
              y: -tmp.fwd.y * revAccel * mass * dt,
              z: -tmp.fwd.z * revAccel * mass * dt,
            },
            true
          );
        }
      }

      if (inp.handbrake && forwardSpeed > 1.5) {
        isBraking = true;
        const drag = isBike ? 22.0 : 7.5;
        body.applyImpulse(
          {
            x: -tmp.fwd.x * drag * mass * dt,
            y: -tmp.fwd.y * drag * mass * dt,
            z: -tmp.fwd.z * drag * mass * dt,
          },
          true
        );
      }

      if (!inp.forward && !inp.backward) {
        const coastDrag = 0.28;
        body.applyImpulse(
          {
            x: -tmp.fwd.x * forwardSpeed * coastDrag * mass * dt,
            y: -tmp.fwd.y * forwardSpeed * coastDrag * mass * dt,
            z: -tmp.fwd.z * forwardSpeed * coastDrag * mass * dt,
          },
          true
        );
      }

      // High-grip cornering + speed-dependent F1 aerodynamic downforce + controlled drift
      const downforceBonus = (phys.downforceFactor ?? 0) * Math.min(1, speedAbs / 60) * 6.5;
      const isCarDrifting = !isBike && inp.handbrake && speedAbs > 8;
      const latGrip = isBike
        ? phys.gripLevel * 1.45
        : isCarDrifting
          ? 2.85
          : phys.gripLevel * 1.38 + downforceBonus;

      if ((phys.downforceFactor ?? 0) > 0 && speedAbs > 10) {
        // Push car into road surface proportional to v^2 for crisp high-speed stability
        const aeroPush = (phys.downforceFactor ?? 0) * speedAbs * speedAbs * 0.085 * mass * dt;
        body.applyImpulse(
          {
            x: -tmp.upVec.x * aeroPush,
            y: -tmp.upVec.y * aeroPush,
            z: -tmp.upVec.z * aeroPush,
          },
          true
        );
      }
      const latImpulse = -lateralSpeed * Math.min(1, latGrip * dt) * mass;
      body.applyImpulse(
        {
          x: tmp.right.x * latImpulse,
          y: tmp.right.y * latImpulse,
          z: tmp.right.z * latImpulse,
        },
        true
      );

      const isReversing = inp.backward && forwardSpeed <= 1.0;
      const minSteerSpeed = isReversing
        ? 0.85
        : Math.max(inp.forward ? 0.35 : 0.15, Math.min(1, speedAbs / 2.4));
      // Preserve >= 72% steering responsiveness even at top speed (> 150 km/h)
      const highSpeedDamp = 1.0 - 0.28 * Math.min(1, speedAbs / 95);
      const steerDirSign = forwardSpeed >= -0.4 ? 1 : -1;
      const baseYawRate = isBike
        ? 3.05
        : isCarDrifting
          ? 3.15
          : 2.45 + (phys.gripLevel - 8.5) * 0.16;
      const targetYaw =
        sim.steerSmoothed * baseYawRate * minSteerSpeed * highSpeedDamp * steerDirSign;

      // Crisp counter-steering & exit stabilization when releasing drift
      const yawSnap = isCarDrifting ? phys.driftRecovery : phys.driftRecovery * 1.45;
      const avCurrent = body.angvel();
      const newYaw = THREE.MathUtils.lerp(
        avCurrent.y,
        targetYaw,
        1 - Math.exp(-yawSnap * dt)
      );
      body.setAngvel({ x: avCurrent.x, y: newYaw, z: avCurrent.z }, true);
    }

    // --- Update AI Bot Racers (Host simulates; Peer interpolates from Host; Freeze on Countdown) ---
    const aiBots = aiRuntimeRef.current;
    const nowMs = performance.now();
    const maxLane = track.halfWidth - 1.8;
    const playerTotalDist = ((sim.finished ? level.laps : sim.lap - 1) + closest.t) * track.totalLength;

    if (mp?.active && mp.role === 'peer') {
      const syncedList = mp.syncedAiStatesRef.current;
      for (let i = 0; i < aiBots.length; i++) {
        const bot = aiBots[i];
        const snap = syncedList.find((s) => s.id === bot.config.id);
        if (snap) {
          const tPosVec = new THREE.Vector3(snap.position[0], snap.position[1], snap.position[2]);
          const tQuatVec = new THREE.Quaternion(
            snap.quaternion[0],
            snap.quaternion[1],
            snap.quaternion[2],
            snap.quaternion[3]
          );
          if (bot.pos.lengthSq() === 0) {
            bot.pos.copy(tPosVec);
            bot.quat.copy(tQuatVec);
          } else {
            bot.pos.lerp(tPosVec, 1 - Math.exp(-15 * dt));
            bot.quat.slerp(tQuatVec, 1 - Math.exp(-15 * dt));
          }
          bot.speedMs = snap.speed;
          bot.lap = snap.lap;
          bot.t = snap.t;
          bot.finished = snap.finished;
          bot.finishTimeMs = snap.finishTimeMs;
          bot.wheelSpin += (snap.speed / 0.35) * dt;

          const bv = bot.visualRef.current;
          bv.wheelSpin = bot.wheelSpin;
          bv.steerAngle = snap.steerAngle;
          bv.leanAngle = snap.leanAngle;
          bv.isBraking = snap.isBraking;
          bv.brakeHeat = snap.isBraking ? 0.8 : 0;
          bv.isBoosting = snap.isNitro;
          bv.speedRatio = THREE.MathUtils.clamp(
            snap.speed / (bot.config.vehicle.physics.maxSpeedKmh / 3.6),
            0,
            1
          );
        }
        if (bot.body) {
          bot.body.setNextKinematicTranslation({ x: bot.pos.x, y: bot.pos.y, z: bot.pos.z });
          bot.body.setNextKinematicRotation({
            x: bot.quat.x,
            y: bot.quat.y,
            z: bot.quat.z,
            w: bot.quat.w,
          });
        }
        if (bot.groupRef.current) {
          bot.groupRef.current.position.copy(bot.pos);
          bot.groupRef.current.quaternion.copy(bot.quat);
        }
      }
    } else if (isCountdownHold) {
      for (let i = 0; i < aiBots.length; i++) {
        const bot = aiBots[i];
        bot.speedMs = 0;
        const bv = bot.visualRef.current;
        bv.isBraking = true;
        bv.isBoosting = false;
        bv.speedRatio = 0;
        if (bot.groupRef.current) {
          bot.groupRef.current.position.copy(bot.pos);
          bot.groupRef.current.quaternion.copy(bot.quat);
        }
      }
    } else {
      for (let i = 0; i < aiBots.length; i++) {
        const bot = aiBots[i];
        const curIdx = Math.floor(bot.t * N) % N;
        const nextIdx = (curIdx + 1) % N;
        const alpha = (bot.t * N) % 1;

        const sA = track.samples[curIdx];
        const sB = track.samples[nextIdx];
        const look1 = track.samples[(curIdx + 14) % N];
        const look2 = track.samples[(curIdx + 28) % N];

        const curve1 = 1 - Math.max(-1, sA.tangent.dot(look1.tangent));
        const curve2 = 1 - Math.max(-1, sA.tangent.dot(look2.tangent));
        const aheadCurve = Math.max(curve1, curve2 * 0.85);

        // Gentle rubber-banding: ease off slightly if >45m ahead, gentle catch-up if >75m behind
        const botTotalDist = ((bot.finished ? level.laps : bot.lap - 1) + bot.t) * track.totalLength;
        const leadGap = botTotalDist - playerTotalDist;
        const rubberBand =
          bot.finished
            ? 1.0
            : leadGap > 45
              ? 0.94
              : leadGap < -75
                ? 1.04
                : 1.0;

        // Scale bot speed relative to player's vehicle top speed with brisk cornering speed
        const playerMaxMs = phys.maxSpeedKmh / 3.6;
        const botMaxMs = Math.min(playerMaxMs * 1.02, playerMaxMs * bot.config.paceFactor * rubberBand);
        const curvePenalty = aheadCurve * (105 * bot.config.brakeMargin);
        const cornerSpeedLimit = THREE.MathUtils.clamp(
          botMaxMs - curvePenalty,
          28 * bot.config.paceFactor,
          botMaxMs
        );

        const isAiBoosting =
          bot.config.usesNitro &&
          leadGap <= 40 &&
          aheadCurve < 0.032 &&
          bot.speedMs > botMaxMs * 0.68 &&
          !bot.finished;

        const targetSpeed = isAiBoosting
          ? Math.min(playerMaxMs * 1.06, cornerSpeedLimit * 1.08)
          : cornerSpeedLimit;
        const isAiBraking = bot.speedMs > targetSpeed + 5.0;
        const botIsBike = bot.config.vehicle.type === 'bike';
        const accelLerp = isAiBraking
          ? 2.8
          : isAiBoosting
            ? 2.6
            : (botIsBike ? 2.2 : 1.75) * (0.85 + bot.config.paceFactor * 0.35);
        bot.speedMs = THREE.MathUtils.lerp(
          bot.speedMs,
          targetSpeed,
          1 - Math.exp(-accelLerp * dt)
        );

        // Apex-hugging target lane + obstacle avoidance against player & other bots
        const apexSign = look1.bankAngle > 0.02 ? 1 : look1.bankAngle < -0.02 ? -1 : 0;
        let desiredLane =
          bot.config.baseLaneOffset * (1 - bot.config.apexSkill * 0.6) +
          apexSign * (track.halfWidth * 0.45) * bot.config.apexSkill;

        // Avoid player if close
        const distToPlayerSq = bot.pos.distanceToSquared(tmp.pos);
        if (distToPlayerSq < 36) {
          const playerLat = closest.lateralOffset;
          desiredLane += bot.laneOffset >= playerLat ? 2.4 : -2.4;
        }
        // Avoid sibling bots
        for (let j = 0; j < aiBots.length; j++) {
          if (i === j) continue;
          if (bot.pos.distanceToSquared(aiBots[j].pos) < 28) {
            desiredLane += bot.laneOffset >= aiBots[j].laneOffset ? 2.0 : -2.0;
          }
        }
        desiredLane = THREE.MathUtils.clamp(desiredLane, -maxLane, maxLane);
        bot.laneOffset = THREE.MathUtils.lerp(bot.laneOffset, desiredLane, 1 - Math.exp(-3.2 * dt));

        // Advance along spline
        const prevT = bot.t;
        const dtSpline = (bot.speedMs * dt) / track.totalLength;
        bot.t += dtSpline;
        if (bot.t >= 1) {
          bot.t -= 1;
          if (prevT > 0.8 && !bot.finished) {
            if (bot.lap >= level.laps) {
              bot.finished = true;
              bot.finishTimeMs = nowMs - sim.raceStartMs;
            } else {
              bot.lap += 1;
            }
          }
        }

        // Compute world transform aligned to banked track surface
        const pInterp = new THREE.Vector3().lerpVectors(sA.point, sB.point, alpha);
        const tInterp = new THREE.Vector3().lerpVectors(sA.tangent, sB.tangent, alpha).normalize();
        const rInterp = new THREE.Vector3().lerpVectors(sA.right, sB.right, alpha).normalize();
        const nInterp = new THREE.Vector3().lerpVectors(sA.normal, sB.normal, alpha).normalize();

        bot.pos.copy(pInterp).addScaledVector(rInterp, bot.laneOffset).addScaledVector(nInterp, 0.03);
        const basis = new THREE.Matrix4().makeBasis(
          rInterp,
          nInterp,
          tInterp.clone().negate()
        );
        bot.quat.setFromRotationMatrix(basis);

        if (bot.body) {
          bot.body.setNextKinematicTranslation({ x: bot.pos.x, y: bot.pos.y, z: bot.pos.z });
          bot.body.setNextKinematicRotation({
            x: bot.quat.x,
            y: bot.quat.y,
            z: bot.quat.z,
            w: bot.quat.w,
          });
        }

        if (bot.groupRef.current) {
          bot.groupRef.current.position.copy(bot.pos);
          bot.groupRef.current.quaternion.copy(bot.quat);
        }

        // Animate bot wheels, steer & superbike lean
        bot.wheelSpin += (bot.speedMs / 0.35) * dt;
        const turnDir = THREE.MathUtils.clamp(-look1.tangent.dot(rInterp) * 3.8, -1, 1);
        bot.steerSmoothed = THREE.MathUtils.lerp(
          bot.steerSmoothed,
          turnDir,
          1 - Math.exp(-9 * dt)
        );
        bot.leanSmoothed = botIsBike
          ? THREE.MathUtils.lerp(
              bot.leanSmoothed,
              bot.steerSmoothed * 0.68 * Math.min(1, bot.speedMs / 24),
              1 - Math.exp(-9 * dt)
            )
          : 0;

        const bv = bot.visualRef.current;
        bv.wheelSpin = bot.wheelSpin;
        bv.steerAngle = bot.steerSmoothed * 0.35;
        bv.leanAngle = bot.leanSmoothed;
        bv.isBraking = isAiBraking;
        bv.brakeHeat = isAiBraking ? 0.8 : 0;
        bv.isBoosting = isAiBoosting;
        bv.speedRatio = THREE.MathUtils.clamp(bot.speedMs / (botMaxMs || 1), 0, 1);
      }
    }

    // --- Update Remote Human Players (Smooth Lerp/Slerp + Visuals + Collider) ---
    const remoteRacers = remoteRuntimeRef.current;
    if (mp?.active) {
      for (let i = 0; i < remoteRacers.length; i++) {
        const remote = remoteRacers[i];
        const pid = remote.player.playerId;
        const pkt = mp.remoteRacersRef.current[pid];
        const lastSeen = mp.remoteLastSeenRef.current[pid];
        if (lastSeen && nowPerf - lastSeen > 5000) {
          remote.disconnected = true;
          if (remote.groupRef.current) remote.groupRef.current.visible = false;
          if (remote.body) {
            remote.body.setNextKinematicTranslation({ x: 0, y: -120, z: 0 });
          }
          continue;
        }
        remote.disconnected = false;
        if (remote.groupRef.current) remote.groupRef.current.visible = true;

        if (pkt) {
          const dtPacket = lastSeen ? Math.min(0.06, Math.max(0, (nowPerf - lastSeen) / 1000)) : 0;
          remote.targetPos.set(
            pkt.position[0] + pkt.velocity[0] * dtPacket,
            pkt.position[1] + pkt.velocity[1] * dtPacket,
            pkt.position[2] + pkt.velocity[2] * dtPacket
          );
          remote.targetQuat.set(
            pkt.quaternion[0],
            pkt.quaternion[1],
            pkt.quaternion[2],
            pkt.quaternion[3]
          );

          if (!remote.hasPacket) {
            remote.pos.copy(remote.targetPos);
            remote.quat.copy(remote.targetQuat);
            remote.hasPacket = true;
          } else {
            remote.pos.lerp(remote.targetPos, 1 - Math.exp(-16 * dt));
            remote.quat.slerp(remote.targetQuat, 1 - Math.exp(-16 * dt));
          }

          remote.speedMs = pkt.speed;
          remote.lap = pkt.lap;
          remote.progress = pkt.progress;
          remote.finished = pkt.finished;
          remote.finishTimeMs = pkt.finishTimeMs;
          remote.wheelSpin += (pkt.speed / 0.35) * dt;
          remote.steerSmoothed = THREE.MathUtils.lerp(
            remote.steerSmoothed,
            pkt.steerAngle,
            1 - Math.exp(-14 * dt)
          );
          remote.leanSmoothed = THREE.MathUtils.lerp(
            remote.leanSmoothed,
            pkt.leanAngle,
            1 - Math.exp(-14 * dt)
          );

          const rv = remote.visualRef.current;
          rv.wheelSpin = remote.wheelSpin;
          rv.steerAngle = remote.steerSmoothed;
          rv.leanAngle = remote.leanSmoothed;
          rv.isBraking = pkt.isBraking;
          rv.brakeHeat = pkt.isBraking && pkt.speed > 4 ? 0.85 : 0;
          rv.isBoosting = pkt.isNitro;
          rv.speedRatio = THREE.MathUtils.clamp(
            (pkt.speed * 3.6) / remote.vehicle.physics.maxSpeedKmh,
            0,
            1
          );
        }

        if (remote.body) {
          remote.body.setNextKinematicTranslation({
            x: remote.pos.x,
            y: remote.pos.y,
            z: remote.pos.z,
          });
          remote.body.setNextKinematicRotation({
            x: remote.quat.x,
            y: remote.quat.y,
            z: remote.quat.z,
            w: remote.quat.w,
          });
        }
        if (remote.groupRef.current) {
          remote.groupRef.current.position.copy(remote.pos);
          remote.groupRef.current.quaternion.copy(remote.quat);
        }
      }
    }

    // Step Rapier physics world
    world.timestep = dt;
    world.step();

    // Anti-clipping hard road floor enforcement
    const steppedPos = body.translation();
    const steppedRot = body.rotation();
    tmp.pos.set(steppedPos.x, steppedPos.y, steppedPos.z);
    tmp.quat.set(steppedRot.x, steppedRot.y, steppedRot.z, steppedRot.w);

    const postClosest = findClosestTrackPoint(track, tmp.pos, sim.closestIdx);
    sim.closestIdx = postClosest.sampleIndex;

    // Only enforce spline road height when within the road/shoulder corridor; off-track rides smoothly on ground plane
    const absLatPost = Math.abs(postClosest.lateralOffset);
    const minSurfaceY = absLatPost <= track.wallOffset + 1.5 ? postClosest.exactSurfaceY : 0.0;
    const minVehicleY = minSurfaceY + 0.025;
    if (tmp.pos.y < minVehicleY) {
      tmp.pos.y = minVehicleY;
      body.setTranslation({ x: tmp.pos.x, y: tmp.pos.y, z: tmp.pos.z }, true);
      const postVel = body.linvel();
      if (postVel.y < 0) {
        body.setLinvel({ x: postVel.x, y: 0, z: postVel.z }, true);
      }
    }

    // Barrier Elastic Bounce + Gentle Inward Track-Normal Push + 1.2s Anti-Stuck Auto-Nudge
    const barrierContactThreshold = track.wallOffset - (isBike ? 0.9 : 1.4);
    if (absLatPost >= barrierContactThreshold && absLatPost <= track.wallOffset + 1.5 && !sim.finished) {
      const inwardSign = postClosest.lateralOffset >= 0 ? -1 : 1;
      const inwardDir = postClosest.right.clone().multiplyScalar(inwardSign);
      const postVel = body.linvel();
      const velAlongInward =
        postVel.x * inwardDir.x + postVel.y * inwardDir.y + postVel.z * inwardDir.z;

      if (velAlongInward < 0) {
        // Elastic inward rebound so vehicle glides off barrier instead of pinning
        const reboundSpeed = Math.max(2.6, -velAlongInward * 0.45);
        const deltaV = reboundSpeed - velAlongInward;
        body.setLinvel(
          {
            x: postVel.x + inwardDir.x * deltaV,
            y: postVel.y,
            z: postVel.z + inwardDir.z * deltaV,
          },
          true
        );
      } else {
        // Gentle inward push away from barrier face
        body.applyImpulse(
          {
            x: inwardDir.x * 6.5 * mass * dt,
            y: 0,
            z: inwardDir.z * 6.5 * mass * dt,
          },
          true
        );
      }

      const currentKmh = Math.hypot(postVel.x, postVel.z) * 3.6;
      const tryingToMove = inp.forward || inp.left || inp.right;
      if (currentKmh < 8 && tryingToMove) {
        sim.barrierStuckTimer += dt;
        if (sim.barrierStuckTimer >= 1.2) {
          sim.barrierStuckTimer = 0;
          tmp.pos.addScaledVector(inwardDir, 2.5);
          body.setTranslation({ x: tmp.pos.x, y: tmp.pos.y, z: tmp.pos.z }, true);
          body.setLinvel(
            {
              x: inwardDir.x * 4.5 + postClosest.tangent.x * 4.0,
              y: 0,
              z: inwardDir.z * 4.5 + postClosest.tangent.z * 4.0,
            },
            true
          );
        }
      } else {
        sim.barrierStuckTimer = 0;
      }
    } else {
      sim.barrierStuckTimer = 0;
    }

    // Automatic Out-of-Bounds recovery (> 18m from track centerline for > 2.5s)
    if (absLatPost > 18.0 && !sim.finished) {
      sim.outOfBoundsTimer += dt;
      if (sim.outOfBoundsTimer >= 2.5) {
        sim.outOfBoundsTimer = 0;
        placeVehicleAtSample((sim.closestIdx + 4) % N);
        return;
      }
    } else {
      sim.outOfBoundsTimer = 0;
    }

    tmp.fwd.set(0, 0, -1).applyQuaternion(tmp.quat).normalize();
    tmp.right.set(1, 0, 0).applyQuaternion(tmp.quat).normalize();
    tmp.upVec.set(0, 1, 0).applyQuaternion(tmp.quat).normalize();

    // Player Visual Animation State
    sim.wheelSpin += (forwardSpeed / 0.35) * dt;
    const slipAbs = Math.abs(lateralSpeed);
    const isDrifting =
      isGrounded &&
      ((!isBike && (inp.handbrake || slipAbs > 7.5) && speedAbs > 9) ||
        (isBike && slipAbs > 10 && speedAbs > 12));

    const longAccel = (forwardSpeed - sim.prevForwardSpeed) / Math.max(0.008, dt);
    sim.prevForwardSpeed = forwardSpeed;

    const targetHeat = isBraking && speedAbs > 12 ? 1.0 : 0.0;
    sim.brakeHeat = THREE.MathUtils.lerp(
      sim.brakeHeat,
      targetHeat,
      1 - Math.exp(-(targetHeat > sim.brakeHeat ? 6.5 : 1.8) * dt)
    );

    if (isBike) {
      const speedLeanFactor = THREE.MathUtils.clamp(speedAbs / 24, 0, 1);
      const targetLean = sim.steerSmoothed * 0.72 * speedLeanFactor;
      sim.leanSmoothed = THREE.MathUtils.lerp(
        sim.leanSmoothed,
        targetLean,
        1 - Math.exp(-9 * dt)
      );
      const targetWheelie = isBoosting && isGrounded ? 0.19 : Math.max(0, longAccel * 0.0025);
      sim.wheelieSmoothed = THREE.MathUtils.lerp(
        sim.wheelieSmoothed,
        THREE.MathUtils.clamp(targetWheelie, 0, 0.24),
        1 - Math.exp(-7 * dt)
      );
      sim.pitchSmoothed = 0;
      sim.rollSmoothed = 0;
    } else {
      sim.leanSmoothed = 0;
      sim.wheelieSmoothed = 0;
      const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0024, -0.055, 0.055);
      const targetRoll = THREE.MathUtils.clamp(
        -sim.steerSmoothed * (speedAbs / 55) * 0.065,
        -0.075,
        0.075
      );
      sim.pitchSmoothed = THREE.MathUtils.lerp(
        sim.pitchSmoothed,
        targetPitch,
        1 - Math.exp(-10 * dt)
      );
      sim.rollSmoothed = THREE.MathUtils.lerp(
        sim.rollSmoothed,
        targetRoll,
        1 - Math.exp(-10 * dt)
      );
    }

    const speedRatio = THREE.MathUtils.clamp(speedKmh / phys.maxSpeedKmh, 0, 1);

    visualRef.current.steerAngle = sim.steerSmoothed * 0.52;
    visualRef.current.wheelSpin = sim.wheelSpin;
    visualRef.current.isBraking = isBraking;
    visualRef.current.brakeHeat = sim.brakeHeat;
    visualRef.current.isBoosting = isBoosting;
    visualRef.current.leanAngle = sim.leanSmoothed;
    visualRef.current.wheelieAngle = sim.wheelieSmoothed;
    visualRef.current.bodyPitch = sim.pitchSmoothed;
    visualRef.current.bodyRoll = sim.rollSmoothed;
    visualRef.current.wheelCompressions = compressions;
    visualRef.current.speedRatio = speedRatio;

    if (vehicleGroupRef.current) {
      vehicleGroupRef.current.position.copy(tmp.pos);
      vehicleGroupRef.current.quaternion.copy(tmp.quat);
    }

    if (headlightRef.current) {
      const beamOrigin = new THREE.Vector3(0, 0.9, -2.1)
        .applyQuaternion(tmp.quat)
        .add(tmp.pos);
      const beamLook = new THREE.Vector3(0, 0.2, -26)
        .applyQuaternion(tmp.quat)
        .add(tmp.pos);
      headlightRef.current.position.copy(beamOrigin);
      headlightTarget.position.copy(beamLook);
      headlightTarget.updateMatrixWorld();
    }

    // Skid Marks & Particles
    sim.skidTimer += dt;
    sim.particleTimer += dt;
    sim.sparkTimer += dt;

    if (isDrifting && sim.skidTimer > 0.024) {
      sim.skidTimer = 0;
      const segLen = Math.max(0.55, speedAbs * 0.048);
      if (isBike) {
        const rearWheel = new THREE.Vector3(0, 0.04, 0.74)
          .applyQuaternion(tmp.quat)
          .add(tmp.pos);
        skidBuffer.push(rearWheel, tmp.surfaceNormal, tmp.vel, 0.19, segLen);
        if (sim.particleTimer > 0.038) {
          sim.particleTimer = 0;
          particlePool.emitSmoke(rearWheel, tmp.vel);
        }
      } else {
        for (const side of [-0.9, 0.9]) {
          const rearWheel = new THREE.Vector3(side, 0.04, 1.36)
            .applyQuaternion(tmp.quat)
            .add(tmp.pos);
          skidBuffer.push(rearWheel, tmp.surfaceNormal, tmp.vel, 0.28, segLen);
          if (sim.particleTimer > 0.04) {
            particlePool.emitSmoke(rearWheel, tmp.vel);
          }
        }
        if (sim.particleTimer > 0.04) sim.particleTimer = 0;
      }
    }

    const absLat = Math.abs(postClosest.lateralOffset);
    if (
      isGrounded &&
      speedAbs > 8 &&
      absLat > track.halfWidth + 1.0 &&
      sim.particleTimer > 0.045
    ) {
      sim.particleTimer = 0;
      const dustPt = new THREE.Vector3(0, 0.08, 1.2).applyQuaternion(tmp.quat).add(tmp.pos);
      particlePool.emitDust(dustPt, tmp.vel);
    }

    if (absLat > track.wallOffset - 1.3 && speedAbs > 10 && sim.sparkTimer > 0.04) {
      sim.sparkTimer = 0;
      const sideSign = postClosest.lateralOffset >= 0 ? 1 : -1;
      const sparkPt = tmp.pos
        .clone()
        .addScaledVector(tmp.right, sideSign * (isBike ? 0.35 : 0.92));
      particlePool.emitSparks(sparkPt, tmp.vel, 3);
    }

    // Wet-Asphalt Rooster-Tail Spray & Nitro Boost Trail Particles
    if (atmosphereRef.current.isWetAsphalt && isGrounded && speedAbs > 14 && sim.particleTimer > 0.045) {
      sim.particleTimer = 0;
      const sprayPt = new THREE.Vector3(0, 0.14, 1.45).applyQuaternion(tmp.quat).add(tmp.pos);
      particlePool.emitSpray(sprayPt, tmp.vel);
    }
    if (isBoosting && sim.particleTimer > 0.032) {
      sim.particleTimer = 0;
      const trailPt = new THREE.Vector3(0, 0.36, 2.35).applyQuaternion(tmp.quat).add(tmp.pos);
      particlePool.emitBoostTrail(trailPt, tmp.vel);
    }

    // --- Race Standings Calculation (Human Players + AI Bots) ---
    const t = postClosest.t;
    const playerRaceProgress = sim.finished
      ? level.laps + 1
      : sim.lap - 1 + (t > 0.92 && sim.lastT < 0.15 ? 0 : t);
    const localId = mp?.active ? mp.localPlayerId : 'player';
    const localName = mp?.active ? mp.localDriverName : 'YOU';

    const racers = [
      {
        id: localId,
        name: localName,
        isPlayer: true,
        isHuman: true,
        lap: sim.lap,
        progress: playerRaceProgress,
        finishTime: sim.finished ? Math.max(0, sim.lapTimesMs.reduce((a, b) => a + b, 0)) : null,
      },
      ...remoteRacers
        .filter((r) => !r.disconnected)
        .map((r) => ({
          id: r.player.playerId,
          name: r.player.name,
          isPlayer: false,
          isHuman: true,
          lap: r.lap,
          progress: r.finished ? level.laps + 1 : r.progress,
          finishTime: r.finishTimeMs,
        })),
      ...aiBots.map((b) => ({
        id: b.config.id,
        name: b.config.driverName,
        isPlayer: false,
        isHuman: false,
        lap: b.lap,
        progress: b.finished ? level.laps + 1 : b.lap - 1 + b.t,
        finishTime: b.finishTimeMs,
      })),
    ];

    racers.sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.progress - a.progress;
    });

    const rankById = new Map<string, number>();
    racers.forEach((r, idx) => rankById.set(r.id, idx + 1));
    const playerPosition = rankById.get(localId) ?? 1;

    // Update overhead rank badges only when rank changes
    for (const bot of aiBots) {
      const rank = rankById.get(bot.config.id) ?? 2;
      if (rank !== bot.lastBadgeRank && bot.spriteRef.current) {
        bot.lastBadgeRank = rank;
        const mat = bot.spriteRef.current.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        mat.map = createBadgeTexture(rank, bot.config.driverName, bot.config.paint.hex);
        mat.needsUpdate = true;
      }
    }
    for (const remote of remoteRacers) {
      const rank = rankById.get(remote.player.playerId) ?? 2;
      if (rank !== remote.lastBadgeRank && remote.spriteRef.current) {
        remote.lastBadgeRank = rank;
        const mat = remote.spriteRef.current.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        mat.map = createBadgeTexture(rank, remote.player.name, remote.paint.hex);
        mat.needsUpdate = true;
      }
    }

    const buildUnifiedStandings = (playerTotalMs: number): RaceStandingEntry[] => {
      const totalLapsDist = level.laps * track.totalLength;
      const list: RaceStandingEntry[] = [
        {
          id: localId,
          name: localName,
          vehicleName: vehicleSpec.name,
          vehicleType: vehicleSpec.type,
          isPlayer: true,
          isHuman: true,
          position: 0,
          totalTimeMs: playerTotalMs,
          finished: true,
        },
        ...remoteRacers
          .filter((r) => !r.disconnected)
          .map((r) => {
            const coveredDist = r.progress * track.totalLength;
            const remDist = Math.max(20, totalLapsDist - coveredDist);
            const projMs =
              r.finishTimeMs ??
              playerTotalMs + (remDist / Math.max(25, r.speedMs || 45)) * 1000;
            return {
              id: r.player.playerId,
              name: r.player.name,
              vehicleName: r.vehicle.name,
              vehicleType: r.vehicle.type,
              isPlayer: false,
              isHuman: true,
              position: 0,
              totalTimeMs: projMs,
              finished: r.finished,
            };
          }),
        ...aiBots.map((b) => {
          const coveredDist = ((b.lap - 1) + b.t) * track.totalLength;
          const remDist = Math.max(20, totalLapsDist - coveredDist);
          const projMs =
            b.finishTimeMs ??
            playerTotalMs + (remDist / Math.max(25, b.speedMs || 45)) * 1000;
          return {
            id: b.config.id,
            name: b.config.driverName,
            vehicleName: b.config.vehicle.name,
            vehicleType: b.config.vehicle.type,
            isPlayer: false,
            isHuman: false,
            position: 0,
            totalTimeMs: projMs,
            finished: b.finished,
          };
        }),
      ];
      list.sort((a, b) => a.totalTimeMs - b.totalTimeMs);
      list.forEach((s, idx) => {
        s.position = idx + 1;
      });
      return list;
    };

    // Lap & Checkpoint Progress
    if (t > 0.2 && t < 0.4) sim.passedS1 = true;
    if (sim.passedS1 && t > 0.45 && t < 0.65) sim.passedS2 = true;
    if (sim.passedS2 && t > 0.72 && t < 0.92) sim.passedS3 = true;

    if (
      !isCountdownHold &&
      sim.lastT > 0.85 &&
      t < 0.15 &&
      sim.passedS1 &&
      sim.passedS2 &&
      sim.passedS3 &&
      !sim.finished
    ) {
      const lapDuration = Math.max(1000, nowMs - sim.lapStartMs);
      sim.lapTimesMs.push(lapDuration);
      if (sim.bestLapMs === null || lapDuration < sim.bestLapMs) {
        sim.bestLapMs = lapDuration;
      }
      sim.lapStartMs = nowMs;
      sim.passedS1 = false;
      sim.passedS2 = false;
      sim.passedS3 = false;

      if (sim.lap >= level.laps) {
        sim.finished = true;
        const playerTotalMs = Math.max(1000, nowMs - sim.raceStartMs);
        onRaceFinish(
          [...sim.lapTimesMs],
          sim.bestLapMs,
          playerTotalMs,
          buildUnifiedStandings(playerTotalMs)
        );
      } else {
        sim.lap += 1;
      }
    }
    sim.lastT = t;

    // Publish local vehicle + AI snapshots over PeerJS (~30 Hz)
    if (mp?.active) {
      const totalRaceMs = sim.finished
        ? Math.max(1000, sim.lapTimesMs.reduce((a, b) => a + b, 0))
        : null;
      const localNetState: NetworkRacerState = {
        playerId: localId,
        name: localName,
        vehicleId: vehicleSpec.id,
        paintId: paint.id,
        liveryColor: paint.hex,
        gridSlot: mp.localGridSlot,
        position: [tmp.pos.x, tmp.pos.y, tmp.pos.z],
        quaternion: [tmp.quat.x, tmp.quat.y, tmp.quat.z, tmp.quat.w],
        velocity: [tmp.vel.x, tmp.vel.y, tmp.vel.z],
        speed: forwardSpeed,
        steerAngle: visualRef.current.steerAngle,
        leanAngle: visualRef.current.leanAngle,
        isBraking,
        isNitro: isBoosting,
        lap: sim.lap,
        progress: playerRaceProgress,
        finished: sim.finished,
        finishTimeMs: totalRaceMs,
      };
      const aiSnapshots: SyncedAiSnapshot[] =
        mp.role === 'host'
          ? aiBots.map((b) => ({
              id: b.config.id,
              driverName: b.config.driverName,
              vehicleId: b.config.vehicle.id,
              paintId: b.config.paint.id,
              position: [b.pos.x, b.pos.y, b.pos.z],
              quaternion: [b.quat.x, b.quat.y, b.quat.z, b.quat.w],
              speed: b.speedMs,
              steerAngle: b.visualRef.current.steerAngle,
              leanAngle: b.visualRef.current.leanAngle,
              isBraking: b.visualRef.current.isBraking,
              isNitro: b.visualRef.current.isBoosting,
              lap: b.lap,
              t: b.t,
              finished: b.finished,
              finishTimeMs: b.finishTimeMs,
            }))
          : [];
      mp.publishRaceSnapshot(localNetState, aiSnapshots);

      if (sim.finished && mp.onStandingsUpdate && sim.telemetryTimer + dt >= 0.04) {
        const playerTotalMs = Math.max(1000, sim.lapTimesMs.reduce((a, b) => a + b, 0));
        mp.onStandingsUpdate(buildUnifiedStandings(playerTotalMs));
      }
    }

    const wrongWay = speedAbs > 6 && tmp.fwd.dot(postClosest.tangent) < -0.35;

    // Camera Motion
    const cam = camera as THREE.PerspectiveCamera;
    const elapsed = clock.elapsedTime;
    const curbRumble = absLat > track.halfWidth - 0.3 ? 0.025 : 0;
    const shakeAmp =
      (Math.max(0, speedRatio - 0.55) * 0.055 + curbRumble + (isBoosting ? 0.022 : 0)) *
      (isGrounded ? 1 : 0.3);
    const shakeX = Math.sin(elapsed * 53) * shakeAmp;
    const shakeY = Math.cos(elapsed * 67) * shakeAmp * 0.7;

    if (cameraModeRef.current === 'chase') {
      const dist = (isBike ? 5.6 : 6.8) + sim.nitroKick * 0.65;
      const height = isBike ? 2.22 : 2.52;
      const lookAhead = isBike ? 7.5 : 8.0;

      const chaseDir = tmp.fwd.clone();
      if (speedAbs > 10) {
        const velDir = tmp.vel.clone().normalize();
        chaseDir.lerp(velDir, 0.35).normalize();
      }

      tmp.desiredCamPos
        .copy(tmp.pos)
        .addScaledVector(chaseDir, -dist)
        .addScaledVector(UP, height);
      tmp.desiredCamLook.copy(tmp.pos).addScaledVector(tmp.fwd, lookAhead).addScaledVector(UP, 1.0);

      sim.camPos.lerp(tmp.desiredCamPos, 1 - Math.exp(-9.5 * dt));
      sim.camLook.lerp(tmp.desiredCamLook, 1 - Math.exp(-13.0 * dt));

      cam.position.set(sim.camPos.x + shakeX, sim.camPos.y + shakeY, sim.camPos.z);
      cam.lookAt(sim.camLook);

      const targetCamRoll =
        THREE.MathUtils.clamp(-sim.steerSmoothed * speedRatio * 0.055, -0.06, 0.06) +
        (isBike ? sim.leanSmoothed * 0.14 : 0);
      sim.camRoll = THREE.MathUtils.lerp(sim.camRoll, targetCamRoll, 1 - Math.exp(-7 * dt));
      cam.rotateZ(sim.camRoll);

      const targetFov = 62 + speedRatio * 13 + sim.nitroKick * 7;
      cam.fov = THREE.MathUtils.lerp(cam.fov, targetFov, 1 - Math.exp(-6 * dt));
      cam.updateProjectionMatrix();
    } else {
      const hoodOffset = isBike
        ? new THREE.Vector3(0, 1.24, -0.35)
        : new THREE.Vector3(0, 1.18, -0.58);
      const lookOffset = new THREE.Vector3(0, 1.08, -14);

      tmp.desiredCamPos.copy(hoodOffset).applyQuaternion(tmp.quat).add(tmp.pos);
      tmp.desiredCamLook.copy(lookOffset).applyQuaternion(tmp.quat).add(tmp.pos);

      cam.position.set(
        tmp.desiredCamPos.x + shakeX * 0.45,
        tmp.desiredCamPos.y + shakeY * 0.45,
        tmp.desiredCamPos.z
      );
      cam.lookAt(tmp.desiredCamLook);
      if (isBike) cam.rotateZ(sim.leanSmoothed * 0.32);

      const targetFov = 70 + speedRatio * 6 + sim.nitroKick * 6;
      cam.fov = THREE.MathUtils.lerp(cam.fov, targetFov, 1 - Math.exp(-8 * dt));
      cam.updateProjectionMatrix();
    }

    if (chromaRef.current) {
      const abAmount =
        quality === 'high' ? sim.nitroKick * 0.0024 + Math.max(0, speedRatio - 0.65) * 0.0014 : 0;
      chromaOffset.set(abAmount, abAmount * 0.65);
      chromaRef.current.offset.copy(chromaOffset);
    }
    if (vignetteRef.current) {
      vignetteRef.current.darkness = 0.34 + speedRatio * 0.14 + sim.nitroKick * 0.12;
    }

    if (sunLightRef.current) {
      const [sx, sy, sz] = atmosphereRef.current.sunPosition;
      sunLightRef.current.position.set(
        tmp.pos.x + sx * 0.55,
        tmp.pos.y + Math.max(45, sy * 0.85),
        tmp.pos.z + sz * 0.55
      );
      sunTargetObj.position.copy(tmp.pos);
      sunTargetObj.updateMatrixWorld();
    }

    // Gear, RPM & Vehicle-Specific Audio Profile
    const maxKmh = phys.maxSpeedKmh;
    const gearThresholds = [
      0,
      maxKmh * 0.18,
      maxKmh * 0.34,
      maxKmh * 0.52,
      maxKmh * 0.7,
      maxKmh * 0.88,
      maxKmh + 60,
    ];
    let gear = 1;
    if (forwardSpeed < -0.5 && inp.backward) {
      gear = 0; // Reverse ('R')
    } else {
      for (let g = 1; g <= 6; g++) {
        if (speedKmh >= gearThresholds[g - 1]) gear = g;
      }
    }
    const activeGearIdx = Math.max(1, gear);
    const gMin = gearThresholds[activeGearIdx - 1] * 0.65;
    const gMax = gearThresholds[activeGearIdx];
    const rawRpm = THREE.MathUtils.clamp(
      0.16 + ((speedKmh - gMin) / Math.max(25, gMax - gMin)) * 0.8 + throttleInput * 0.08,
      0.12,
      1.0
    );
    sim.rpmSmoothed = THREE.MathUtils.lerp(sim.rpmSmoothed, rawRpm, 1 - Math.exp(-12 * dt));

    const slipIntensity = isDrifting
      ? THREE.MathUtils.clamp((slipAbs - 3) / 14 + (inp.handbrake ? 0.35 : 0), 0, 1)
      : 0;

    soundEngine.update({
      vehicleSpec,
      rpm: sim.rpmSmoothed,
      throttle: throttleInput,
      slipIntensity,
      isBoosting,
      speedKmh,
    });

    sim.telemetryTimer += dt;
    if (sim.telemetryTimer >= 0.04) {
      sim.telemetryTimer = 0;
      const headingRad = Math.atan2(tmp.fwd.x, tmp.fwd.z);
      onTelemetry({
        speedKmh: Math.round(speedKmh),
        rpm: sim.rpmSmoothed,
        maxRpmDisplay: vehicleSpec.audio.maxRpmDisplay,
        gear,
        nitro: Math.round(sim.nitro),
        isDrifting,
        isBoosting,
        isBraking,
        lap: sim.lap,
        totalLaps: level.laps,
        position: playerPosition,
        totalRacers: racers.length,
        currentLapTimeMs: sim.finished || isCountdownHold ? 0 : Math.max(0, nowMs - sim.lapStartMs),
        bestLapTimeMs: sim.bestLapMs,
        lapTimesMs: sim.lapTimesMs,
        trackProgress: t,
        playerX: tmp.pos.x,
        playerZ: tmp.pos.z,
        headingRad,
        cameraMode: cameraModeRef.current,
        wrongWay,
        outOfBoundsCountdown:
          sim.outOfBoundsTimer > 0.25 ? Math.max(0, 2.5 - sim.outOfBoundsTimer) : 0,
        aiDots: [
          ...remoteRacers
            .filter((r) => !r.disconnected)
            .map((r) => ({
              x: r.pos.x,
              z: r.pos.z,
              pos: rankById.get(r.player.playerId) ?? 2,
              isHuman: true,
            })),
          ...aiBots.map((b) => ({
            x: b.pos.x,
            z: b.pos.z,
            pos: rankById.get(b.config.id) ?? 2,
            isHuman: false,
          })),
        ],
        liveLeaderboard: racers.slice(0, 4).map((r, idx) => ({
          id: r.id,
          name: r.name,
          position: idx + 1,
          isPlayer: r.isPlayer,
          isHuman: r.isHuman,
          lap: r.lap,
          progress: r.progress,
          finished: r.finishTime !== null,
        })),
      });
    }
  });

  const shadowMapSize = quality === 'high' ? 2048 : 1024;

  return (
    <>
      <color attach="background" args={[atmosphere.skyColor]} />
      <fog attach="fog" args={[atmosphere.fogColor, atmosphere.fogNear, atmosphere.fogFar]} />

      {atmosphere.theme === 'night' ? (
        <Stars radius={320} depth={80} count={2400} factor={4} saturation={0.2} fade />
      ) : (
        <Sky
          distance={450000}
          sunPosition={atmosphere.sunPosition}
          inclination={atmosphere.skyInclination}
          azimuth={0.22}
          turbidity={atmosphere.skyTurbidity}
          rayleigh={atmosphere.skyRayleigh}
        />
      )}

      <Environment resolution={quality === 'high' ? 256 : 128}>
        <group rotation={[-Math.PI / 3, 0, 0]}>
          <Lightformer
            form="circle"
            intensity={atmosphere.isNightOrDusk ? 1.8 : 3.5}
            color={atmosphere.sunColor}
            position={[20, 25, 15]}
            scale={14}
          />
          <Lightformer
            form="rect"
            intensity={atmosphere.isNightOrDusk ? 0.9 : 1.35}
            color={atmosphere.hemiSky}
            rotation-x={Math.PI / 2}
            position={[0, 12, 0]}
            scale={[40, 40, 1]}
          />
        </group>
      </Environment>

      <hemisphereLight
        args={[atmosphere.hemiSky, atmosphere.hemiGround, atmosphere.hemiIntensity]}
      />
      <primitive object={sunTargetObj} />
      <directionalLight
        ref={sunLightRef}
        target={sunTargetObj}
        position={[55, 85, 40]}
        intensity={atmosphere.sunIntensity}
        color={atmosphere.sunColor}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={10}
        shadow-camera-far={240}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0005}
      />

      {atmosphere.isNightOrDusk && (
        <>
          <primitive object={headlightTarget} />
          <spotLight
            ref={headlightRef}
            target={headlightTarget}
            color="#e0f2fe"
            intensity={180}
            distance={95}
            angle={0.55}
            penumbra={0.55}
            decay={1.4}
          />
        </>
      )}

      <TrackMesh track={track} level={level} atmosphere={atmosphere} />
      <SkidMarks buffer={skidBuffer} />
      <Particles pool={particlePool} />

      {/* Player Vehicle */}
      <group ref={vehicleGroupRef}>
        {vehicleSpec.type === 'car' ? (
          <SportsCarModel
            paint={paint}
            bodyStyle={vehicleSpec.bodyStyle}
            visualRef={visualRef}
          />
        ) : (
          <SuperbikeModel
            paint={paint}
            bodyStyle={vehicleSpec.bodyStyle}
            visualRef={visualRef}
          />
        )}
      </group>

      {/* Remote Human Racers */}
      {remoteRuntimeRef.current.map((remote) => (
        <RemoteRacerMesh key={remote.player.playerId} racer={remote} />
      ))}

      {/* AI Opponent Racers */}
      {aiRuntimeRef.current.map((bot, idx) => (
        <AiRacerMesh
          key={bot.config.id}
          bot={bot.config}
          groupRef={bot.groupRef}
          spriteRef={bot.spriteRef}
          visualRef={bot.visualRef}
          initialRank={idx + 1}
        />
      ))}

      {quality === 'high' ? (
        <EffectComposer multisampling={0}>
          <Bloom
            mipmapBlur
            luminanceThreshold={1.04}
            luminanceSmoothing={0.2}
            intensity={atmosphere.isNightOrDusk ? 1.05 : 0.82}
          />
          <ChromaticAberration
            ref={chromaRef}
            offset={chromaOffset}
            radialModulation={false}
            modulationOffset={0.15}
          />
          <Vignette ref={vignetteRef} eskil={false} offset={0.22} darkness={0.36} />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={0}>
          <Bloom luminanceThreshold={1.1} luminanceSmoothing={0.2} intensity={0.62} />
          <Vignette ref={vignetteRef} eskil={false} offset={0.22} darkness={0.34} />
        </EffectComposer>
      )}
    </>
  );
};
