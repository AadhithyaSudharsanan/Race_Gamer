export type VehicleType = 'car' | 'bike';

export type MultiplayerRole = 'none' | 'host' | 'peer';

export type MultiplayerStatus =
  | 'idle'
  | 'connecting'
  | 'hosting'
  | 'connected'
  | 'racing'
  | 'error';

export type CloudSignalingStatus = 'idle' | 'registering' | 'ready' | 'local-only';

export interface LobbyPlayer {
  playerId: string;
  name: string;
  vehicleId: string;
  paintId: string;
  liveryColor: string;
  isHost: boolean;
  gridSlot: number;
}

export interface NetworkRacerState {
  playerId: string;
  name: string;
  vehicleId: string;
  paintId: string;
  liveryColor: string;
  gridSlot: number;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  velocity: [number, number, number];
  speed: number;
  steerAngle: number;
  leanAngle: number;
  isBraking: boolean;
  isNitro: boolean;
  lap: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface SyncedAiSnapshot {
  id: string;
  driverName: string;
  vehicleId: string;
  paintId: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  speed: number;
  steerAngle: number;
  leanAngle: number;
  isBraking: boolean;
  isNitro: boolean;
  lap: number;
  t: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export type VehicleBodyStyle =
  | 'f1'
  | 'sf90'
  | 'revuelto'
  | '765lt'
  | 'chiron'
  | 'panigale'
  | 'h2r'
  | 'm1000rr'
  | 'r1m'
  | 'hayabusa';

export type GamePhase = 'garage' | 'levels' | 'racing' | 'finished';

export type CameraMode = 'chase' | 'hood';

export type QualityMode = 'high' | 'medium';

export type EnvironmentPresetId = 'auto' | 'alpine' | 'rain' | 'desert' | 'sunset' | 'night';

export type AtmosphereTheme =
  | 'daylight'
  | 'valley'
  | 'coastal'
  | 'canyon'
  | 'sunset'
  | 'alpine'
  | 'neondusk'
  | 'storm'
  | 'night'
  | 'championship';

export interface PaintOption {
  id: string;
  name: string;
  hex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
}

export interface VehicleSpec {
  id: string;
  type: VehicleType;
  bodyStyle: VehicleBodyStyle;
  name: string;
  manufacturer: string;
  subtitle: string;
  category: string;
  unlockLevel: number;
  defaultPaintId: string;
  stats: {
    topSpeed: number; // 0 - 100 UI bar
    acceleration: number;
    handling: number;
    braking: number;
  };
  physics: {
    maxSpeedKmh: number;
    accelRate: number;
    nitroBoostFactor: number;
    gripLevel: number;
    brakeForce: number;
    driftRecovery: number;
    massKg: number;
    downforceFactor?: number;
  };
  audio: {
    baseFreqMin: number;
    baseFreqMax: number;
    harmonicRatio: number;
    maxRpmDisplay: number;
    cutoffMax: number;
  };
  specs: {
    powerLabel: string;
    weightLabel: string;
    drivetrain: string;
  };
}

export interface RaceStandingEntry {
  id: string;
  name: string;
  vehicleName: string;
  vehicleType: VehicleType;
  isPlayer: boolean;
  isHuman?: boolean;
  position: number;
  totalTimeMs: number;
  finished: boolean;
}

export interface LiveLeaderboardEntry {
  id: string;
  name: string;
  position: number;
  isPlayer: boolean;
  isHuman: boolean;
  lap: number;
  progress: number;
  finished: boolean;
}

export interface TelemetryData {
  speedKmh: number;
  rpm: number;
  maxRpmDisplay: number;
  gear: number;
  nitro: number;
  isDrifting: boolean;
  isBoosting: boolean;
  isBraking: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  currentLapTimeMs: number;
  bestLapTimeMs: number | null;
  lapTimesMs: number[];
  trackProgress: number;
  playerX: number;
  playerZ: number;
  headingRad: number;
  cameraMode: CameraMode;
  wrongWay: boolean;
  outOfBoundsCountdown: number; // >0 when >18m off-track, counts down 2.5 -> 0
  aiDots: { x: number; z: number; pos: number; isHuman?: boolean }[];
  liveLeaderboard?: LiveLeaderboardEntry[];
}

export const PAINT_OPTIONS: PaintOption[] = [
  {
    id: 'rosso',
    name: 'Corsa Red',
    hex: '#dc2626',
    accentHex: '#111827',
    metalness: 0.65,
    roughness: 0.18,
  },
  {
    id: 'silver',
    name: 'Silver Arrow',
    hex: '#cbd5e1',
    accentHex: '#0f172a',
    metalness: 0.85,
    roughness: 0.14,
  },
  {
    id: 'cobalt',
    name: 'Racing Blue',
    hex: '#2563eb',
    accentHex: '#0f172a',
    metalness: 0.72,
    roughness: 0.16,
  },
  {
    id: 'pearl',
    name: 'Glacier White',
    hex: '#f8fafc',
    accentHex: '#ef4444',
    metalness: 0.35,
    roughness: 0.14,
  },
  {
    id: 'amber',
    name: 'Solar Papaya',
    hex: '#f97316',
    accentHex: '#18181b',
    metalness: 0.6,
    roughness: 0.2,
  },
  {
    id: 'emerald',
    name: 'KRT Emerald',
    hex: '#10b981',
    accentHex: '#090d16',
    metalness: 0.7,
    roughness: 0.18,
  },
  {
    id: 'obsidian',
    name: 'Stealth Carbon',
    hex: '#1e293b',
    accentHex: '#38bdf8',
    metalness: 0.82,
    roughness: 0.24,
  },
  {
    id: 'acid',
    name: 'Acid Lime',
    hex: '#84cc16',
    accentHex: '#111827',
    metalness: 0.58,
    roughness: 0.18,
  },
];

export const INITIAL_TELEMETRY: TelemetryData = {
  speedKmh: 0,
  rpm: 0.12,
  maxRpmDisplay: 8800,
  gear: 1,
  nitro: 100,
  isDrifting: false,
  isBoosting: false,
  isBraking: false,
  lap: 1,
  totalLaps: 2,
  position: 1,
  totalRacers: 4,
  currentLapTimeMs: 0,
  bestLapTimeMs: null,
  lapTimesMs: [],
  trackProgress: 0,
  playerX: 0,
  playerZ: 0,
  headingRad: 0,
  cameraMode: 'chase',
  wrongWay: false,
  outOfBoundsCountdown: 0,
  aiDots: [],
};
