import { PAINT_OPTIONS, PaintOption, VehicleSpec } from '../types/game';
import { VEHICLE_ROSTER } from './vehicles';

export interface AiDifficultyTier {
  botCount: number;
  label: string;
  paceMin: number;
  paceMax: number;
  brakeMargin: number;
  apexSkill: number;
  usesNitro: boolean;
}

export interface AiBotConfig {
  id: string;
  driverName: string;
  vehicle: VehicleSpec;
  paint: PaintOption;
  paceFactor: number;
  brakeMargin: number;
  apexSkill: number;
  usesNitro: boolean;
  startT: number;
  baseLaneOffset: number;
}

const DRIVER_NAMES = [
  'M. Rossi',
  'L. Vance',
  'K. Sato',
  'A. Ferrari',
  'J. Mercer',
  'D. Kvyat',
  'S. Leclerc',
];

const F1_DRIVER_NAMES = [
  'M. Verstappen',
  'L. Hamilton',
  'C. Leclerc',
  'L. Norris',
  'O. Piastri',
  'G. Russell',
  'F. Alonso',
];

export function getAiDifficultyForLevel(levelId: number): AiDifficultyTier {
  const clamped = Math.max(1, Math.min(10, levelId));
  const paceMin = Number((0.76 + clamped * 0.02).toFixed(2));
  const paceMax = Number((0.80 + clamped * 0.02).toFixed(2));
  const brakeMargin = Number((1.12 - (clamped - 1) * 0.032).toFixed(3));
  const apexSkill = Number((0.45 + (clamped - 1) * 0.06).toFixed(2));
  const usesNitro = clamped >= 6;

  let botCount = 3;
  let label = 'ROOKIE';
  if (clamped === 1) {
    botCount = 3;
    label = 'ROOKIE';
  } else if (clamped === 2) {
    botCount = 3;
    label = 'ROOKIE+';
  } else if (clamped <= 4) {
    botCount = 4;
    label = 'AMATEUR';
  } else if (clamped <= 6) {
    botCount = 5;
    label = 'PRO';
  } else if (clamped <= 8) {
    botCount = 6;
    label = 'ELITE';
  } else if (clamped >= 9) {
    botCount = 7;
    label = 'APEX LEGEND';
  }

  return {
    botCount,
    label,
    paceMin,
    paceMax,
    brakeMargin,
    apexSkill,
    usesNitro,
  };
}

export function createAiBotsForLevel(
  levelId: number,
  playerSpec: VehicleSpec,
  playerPaintId?: string
): AiBotConfig[] {
  const tier = getAiDifficultyForLevel(levelId);
  const isF1Race = playerSpec.bodyStyle === 'f1';

  // If player selects F1 open-wheel racer, ALL rivals spawn as F1 open-wheel cars in distinct team liveries
  const candidates = isF1Race
    ? [playerSpec]
    : VEHICLE_ROSTER.filter((v) => v.type === playerSpec.type && v.id !== playerSpec.id);

  // Rival liveries (distinct from player's selected paint when possible)
  const teamLiveries = PAINT_OPTIONS.filter((p) => p.id !== playerPaintId);
  const paintPool = teamLiveries.length >= 3 ? teamLiveries : PAINT_OPTIONS;

  const bots: AiBotConfig[] = [];

  for (let i = 0; i < tier.botCount; i++) {
    const vehicle = isF1Race ? playerSpec : candidates[(i + levelId) % candidates.length];
    const paint = paintPool[i % paintPool.length];
    const frac = tier.botCount > 1 ? i / (tier.botCount - 1) : 0.5;
    const paceFactor = tier.paceMin + frac * (tier.paceMax - tier.paceMin);

    bots.push({
      id: `ai-${levelId}-${i}`,
      driverName: isF1Race
        ? F1_DRIVER_NAMES[i % F1_DRIVER_NAMES.length]
        : DRIVER_NAMES[i % DRIVER_NAMES.length],
      vehicle,
      paint,
      paceFactor,
      brakeMargin: tier.brakeMargin,
      apexSkill: tier.apexSkill,
      usesNitro: tier.usesNitro,
      startT: 0.008 + i * 0.006,
      baseLaneOffset: i % 2 === 0 ? -3.4 : 3.4,
    });
  }

  return bots;
}
