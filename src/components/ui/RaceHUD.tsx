import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  ChevronRight,
  Lock,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { TrackData } from '../../game/track';
import {
  ENVIRONMENT_PRESETS,
  LevelAtmosphere,
  LevelConfig,
} from '../../game/levels';
import { getAiDifficultyForLevel } from '../../game/aiRacers';
import { isQualificationMet } from '../../game/progress';
import {
  EnvironmentPresetId,
  MultiplayerRole,
  QualityMode,
  RaceStandingEntry,
  TelemetryData,
  VehicleType,
} from '../../types/game';

interface RaceHUDProps {
  telemetry: TelemetryData;
  track: TrackData;
  level: LevelConfig;
  atmosphere: LevelAtmosphere;
  envPreset: EnvironmentPresetId;
  vehicleType: VehicleType;
  quality: QualityMode;
  finished: boolean;
  finalLapTimesMs: number[];
  finalBestLapMs: number | null;
  finalTotalTimeMs: number;
  finalStandings: RaceStandingEntry[];
  newlyUnlockedLevel: number | null;
  muted: boolean;
  multiplayerInfo?: {
    active: boolean;
    role: MultiplayerRole;
    roomCode: string;
    countdownLabel: string | null;
  };
  onSelectEnvPreset: (preset: EnvironmentPresetId) => void;
  onToggleQuality: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
  onRestartRace: () => void;
  onNextLevel: () => void;
  onBackToGarage: () => void;
}

function formatTime(ms: number | null): string {
  if (ms === null || ms < 0) return '--:--.---';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function formatOrdinal(n: number): string {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

export const RaceHUD: React.FC<RaceHUDProps> = ({
  telemetry,
  track,
  level,
  atmosphere,
  envPreset,
  vehicleType,
  quality,
  finished,
  finalLapTimesMs,
  finalBestLapMs,
  finalTotalTimeMs,
  finalStandings,
  newlyUnlockedLevel,
  muted,
  multiplayerInfo,
  onSelectEnvPreset,
  onToggleQuality,
  onToggleMute,
  onToggleCamera,
  onResetVehicle,
  onRestartRace,
  onNextLevel,
  onBackToGarage,
}) => {
  const aiTier = useMemo(() => getAiDifficultyForLevel(level.id), [level.id]);

  const minimap = useMemo(() => {
    const pad = 12;
    const size = 144;
    const { minX, maxX, minZ, maxZ } = track.bounds;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const offsetX = (size - spanX * scale) / 2;
    const offsetZ = (size - spanZ * scale) / 2;

    const toSvg = (x: number, z: number) => ({
      sx: offsetX + (x - minX) * scale,
      sy: offsetZ + (z - minZ) * scale,
    });

    const pts = track.minimapPoints.map((p) => toSvg(p.x, p.z));
    const pathD =
      pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ') +
      ' Z';

    const startPt = toSvg(track.samples[0].point.x, track.samples[0].point.z);

    return { size, pathD, toSvg, startPt };
  }, [track]);

  const playerMapPos = minimap.toSvg(telemetry.playerX, telemetry.playerZ);
  const arrowDeg = -(telemetry.headingRad * 180) / Math.PI + 180;

  // Sweeping Curved F1 Steering-Wheel LED Rev Strip (15 LEDs along an arc)
  const ledCount = 15;
  const activeLeds = Math.round(telemetry.rpm * ledCount);
  const isShiftFlash = telemetry.rpm >= 0.9;
  const gearLabel = telemetry.gear === 0 ? 'R' : String(telemetry.gear);
  const keysFaded = telemetry.speedKmh > 30;

  const playerStanding = finalStandings.find((s) => s.isPlayer);
  const playerRank = playerStanding?.position ?? telemetry.position;
  const qualified = isQualificationMet(level.id, playerRank);
  const beatTarget = finalTotalTimeMs > 0 && finalTotalTimeMs <= level.targetTimeMs;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 md:p-6">
      {/* Top Row: Minimalist F1 Broadcast Timing Tower & Floating Quick-Bar + Borderless Minimap */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Slim F1 Broadcast Timing Strip (No bulky card box) */}
        <div className="flex flex-col gap-2">
          <div className="border-l-[3px] border-rose-500 pl-3 py-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]">
            <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest text-white/85 uppercase">
              <span className="text-rose-400">L{String(level.id).padStart(2, '0')}</span>
              <span>{level.name}</span>
              <span className="rounded bg-slate-950/45 px-1.5 py-0.5 text-[9px] text-sky-300 backdrop-blur-sm">
                {atmosphere.biomeType}
              </span>
              <span className="rounded bg-slate-950/45 px-1.5 py-0.5 text-[9px] text-amber-300 backdrop-blur-sm">
                {multiplayerInfo?.active ? `ONLINE • ${multiplayerInfo.roomCode}` : aiTier.label}
              </span>
            </div>

            <div className="mt-1 flex items-baseline gap-4 text-white">
              <div className="flex items-baseline gap-1">
                <span className="text-[10px] font-bold tracking-widest text-amber-300/90">POS</span>
                <span className="font-mono-tech text-2xl font-black text-amber-400 leading-none">
                  {formatOrdinal(telemetry.position)}
                </span>
                <span className="font-mono-tech text-xs text-white/65">
                  /{telemetry.totalRacers}
                </span>
              </div>

              <div className="h-4 w-px bg-white/25" />

              <div className="flex items-baseline gap-1">
                <span className="text-[10px] font-bold tracking-widest text-white/70">LAP</span>
                <span className="font-mono-tech text-xl font-black leading-none">
                  {telemetry.lap}
                </span>
                <span className="font-mono-tech text-xs text-white/65">
                  /{telemetry.totalLaps}
                </span>
              </div>

              <div className="h-4 w-px bg-white/25" />

              <div className="flex items-center gap-3 font-mono-tech text-xs">
                <div>
                  <span className="mr-1 text-[9px] font-sans font-bold text-white/65">TIME</span>
                  <span className="font-bold text-white">
                    {formatTime(telemetry.currentLapTimeMs)}
                  </span>
                </div>
                <div>
                  <span className="mr-1 text-[9px] font-sans font-bold text-white/65">BEST</span>
                  <span className="font-bold text-emerald-300">
                    {formatTime(telemetry.bestLapTimeMs)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Timing Tower (Shows real human players + AI bots) */}
          {telemetry.liveLeaderboard && telemetry.liveLeaderboard.length > 1 && (
            <div className="mt-1 flex flex-col gap-0.5 pl-3">
              {telemetry.liveLeaderboard.map((row) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between gap-3 rounded px-2 py-0.5 text-[10px] backdrop-blur-sm max-w-[205px] ${
                    row.isPlayer
                      ? 'bg-rose-600/70 font-black text-white'
                      : row.isHuman
                        ? 'bg-sky-900/65 font-bold text-sky-100 border-l-2 border-sky-400'
                        : 'bg-slate-950/45 font-semibold text-white/80'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono-tech w-4 text-amber-300">{row.position}</span>
                    <span className="truncate">{row.name}</span>
                  </div>
                  <span className="font-mono-tech text-[9px] text-white/75 shrink-0">
                    {row.finished ? 'FIN' : `L${row.lap}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Active Race Status Badges */}
          <div className="flex flex-wrap gap-1.5 pl-3">
            {telemetry.isBoosting && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/85 px-2.5 py-0.5 text-[10px] font-black tracking-widest text-white shadow">
                <Zap className="h-3 w-3 fill-current" />
                DRS / NITRO
              </span>
            )}
            {telemetry.isDrifting && (
              <span className="inline-flex items-center rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[10px] font-black tracking-widest text-slate-950 shadow">
                DRIFT
              </span>
            )}
            {telemetry.wrongWay && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black tracking-widest text-white shadow animate-pulse">
                <AlertTriangle className="h-3 w-3" />
                WRONG WAY
              </span>
            )}
            {telemetry.outOfBoundsCountdown > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-[10px] font-black tracking-widest text-white shadow animate-pulse">
                <AlertTriangle className="h-3 w-3" />
                RESPAWN {telemetry.outOfBoundsCountdown.toFixed(1)}S (R)
              </span>
            )}
          </div>
        </div>

        {/* Top-Right: Floating Quick Controls, Environment Pill Bar & Borderless Minimap */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onBackToGarage}
              title="Back to Garage"
              className="flex items-center gap-1 rounded-full bg-slate-950/45 px-2.5 py-1 text-[11px] font-bold text-white/90 backdrop-blur-md hover:bg-slate-950/75 transition cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Garage</span>
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              title="Toggle Camera (C)"
              className="flex items-center gap-1 rounded-full bg-slate-950/45 px-2.5 py-1 text-[11px] font-bold text-white/90 backdrop-blur-md hover:bg-slate-950/75 transition cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="uppercase">{telemetry.cameraMode}</span>
            </button>
            <button
              type="button"
              onClick={onToggleQuality}
              title="Toggle Graphics Quality"
              className="flex items-center gap-1 rounded-full bg-slate-950/45 px-2.5 py-1 text-[10px] font-extrabold text-white/90 backdrop-blur-md hover:bg-slate-950/75 transition cursor-pointer"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  quality === 'high' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{quality === 'high' ? 'HIGH' : 'MED'}</span>
            </button>
            <button
              type="button"
              onClick={onResetVehicle}
              title="Reset on Track (R)"
              className="flex items-center rounded-full bg-slate-950/45 p-1.5 text-white/90 backdrop-blur-md hover:bg-slate-950/75 transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="flex items-center rounded-full bg-slate-950/45 p-1.5 text-white/90 backdrop-blur-md hover:bg-slate-950/75 transition cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Live Environment / Weather Pill Switcher */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
            {ENVIRONMENT_PRESETS.map((preset) => {
              const active = preset.id === envPreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectEnvPreset(preset.id)}
                  className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wider transition cursor-pointer backdrop-blur-md ${
                    active
                      ? 'bg-sky-500 text-white shadow-[0_0_10px_rgba(56,189,248,0.65)]'
                      : 'bg-slate-950/40 text-white/75 hover:bg-slate-950/70 hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Borderless Vector Track Minimap */}
          <svg
            width={minimap.size}
            height={minimap.size}
            className="block drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
          >
            <path
              d={minimap.pathD}
              fill="none"
              stroke="rgba(15,23,42,0.55)"
              strokeWidth={6}
              strokeLinejoin="round"
            />
            <path
              d={minimap.pathD}
              fill="none"
              stroke="rgba(248,250,252,0.88)"
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
            <circle
              cx={minimap.startPt.sx}
              cy={minimap.startPt.sy}
              r={3.8}
              fill="#22c55e"
              stroke="#0f172a"
              strokeWidth={1.4}
            />
            {telemetry.aiDots.map((dot, idx) => {
              const dp = minimap.toSvg(dot.x, dot.z);
              return (
                <circle
                  key={idx}
                  cx={dp.sx}
                  cy={dp.sy}
                  r={dot.isHuman ? 4.0 : 3.2}
                  fill={dot.isHuman ? '#22d3ee' : dot.pos === 1 ? '#fbbf24' : '#38bdf8'}
                  stroke={dot.isHuman ? '#ffffff' : '#0f172a'}
                  strokeWidth={dot.isHuman ? 1.5 : 1.1}
                />
              );
            })}
            <g transform={`translate(${playerMapPos.sx}, ${playerMapPos.sy}) rotate(${arrowDeg})`}>
              <polygon
                points="0,-7.5 5.5,5.5 0,2.5 -5.5,5.5"
                fill="#ef4444"
                stroke="#ffffff"
                strokeWidth={1.4}
              />
            </g>
          </svg>
        </div>
      </div>

      {/* Bottom Row: Subtle Fading Keycaps + Borderless F1 Halo Speed/Rev Cluster */}
      <div className="flex items-end justify-between gap-4">
        {/* Micro Keycap Hints (fade gently once speed > 30 km/h) */}
        <div
          className={`hidden items-center gap-3 text-[10px] font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-opacity duration-500 md:flex ${
            keysFaded ? 'opacity-25' : 'opacity-80'
          }`}
        >
          <span>
            <kbd className="rounded bg-slate-950/50 px-1.5 py-0.5 font-mono-tech text-[9px]">
              WASD
            </kbd>{' '}
            Drive
          </span>
          <span>
            <kbd className="rounded bg-slate-950/50 px-1.5 py-0.5 font-mono-tech text-[9px]">
              SPACE
            </kbd>{' '}
            {vehicleType === 'car' ? 'Drift' : 'Brake'}
          </span>
          <span>
            <kbd className="rounded bg-slate-950/50 px-1.5 py-0.5 font-mono-tech text-[9px]">
              SHIFT
            </kbd>{' '}
            Nitro
          </span>
          <span>
            <kbd className="rounded bg-slate-950/50 px-1.5 py-0.5 font-mono-tech text-[9px]">
              C
            </kbd>{' '}
            Cam
          </span>
          <span>
            <kbd className="rounded bg-slate-950/50 px-1.5 py-0.5 font-mono-tech text-[9px]">
              R
            </kbd>{' '}
            Reset
          </span>
        </div>

        {/* Bottom-Right: Borderless F1 Steering-Wheel / Halo Telemetry Cluster */}
        <div className="ml-auto flex flex-col items-end pr-1 pb-1 select-none">
          {/* Curved Sweeping F1 LED Rev-Light Strip */}
          <svg
            width={220}
            height={44}
            viewBox="0 0 220 44"
            className="overflow-visible drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
          >
            {Array.from({ length: ledCount }).map((_, idx) => {
              const frac = idx / (ledCount - 1);
              const angle = (-Math.PI * 0.34) + frac * (Math.PI * 0.68);
              const r = 132;
              const cx = 110 + Math.sin(angle) * r;
              const cy = 148 - Math.cos(angle) * r;
              const lit = idx < activeLeds;

              let fill = 'rgba(255,255,255,0.16)';
              if (lit) {
                if (isShiftFlash && idx >= 10) {
                  fill = '#38bdf8';
                } else if (idx < 5) {
                  fill = '#22c55e';
                } else if (idx < 10) {
                  fill = '#facc15';
                } else {
                  fill = '#ef4444';
                }
              }

              return (
                <circle
                  key={idx}
                  cx={cx}
                  cy={cy}
                  r={lit ? 4.3 : 3.4}
                  fill={fill}
                  className={isShiftFlash && lit ? 'animate-pulse' : ''}
                />
              );
            })}
          </svg>

          {/* Borderless Digital Speed & Central Gear Number */}
          <div className="-mt-2 flex items-end gap-3 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            <div className="flex flex-col items-end">
              <div className="font-mono-tech text-6xl font-black tracking-tighter text-white leading-none">
                {telemetry.speedKmh}
              </div>
              <div className="text-[10px] font-black tracking-[0.26em] text-white/70">
                KM/H
              </div>
            </div>

            <div className="flex flex-col items-center pb-0.5">
              <span
                className={`font-mono-tech text-4xl font-black leading-none ${
                  gearLabel === 'R'
                    ? 'text-rose-500'
                    : isShiftFlash
                      ? 'text-sky-400 animate-pulse'
                      : 'text-amber-400'
                }`}
              >
                {gearLabel}
              </span>
              <span className="mt-0.5 text-[9px] font-extrabold tracking-widest text-white/65">
                GEAR
              </span>
            </div>
          </div>

          {/* Sleek Angled DRS / Nitro Boost Bar */}
          <div className="mt-2 flex w-48 items-center gap-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
            <span className="text-[9px] font-black tracking-widest text-sky-300">
              {telemetry.isBoosting ? 'DRS' : 'NITRO'}
            </span>
            <div className="h-2 flex-1 -skew-x-12 overflow-hidden bg-slate-950/55 ring-1 ring-white/25">
              <div
                className={`h-full transition-all duration-100 ${
                  telemetry.isBoosting
                    ? 'bg-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.95)]'
                    : 'bg-sky-500'
                }`}
                style={{ width: `${telemetry.nitro}%` }}
              />
            </div>
            <span className="font-mono-tech w-8 text-right text-[10px] font-bold text-white/85">
              {telemetry.nitro}%
            </span>
          </div>
        </div>
      </div>

      {/* Synchronized Multiplayer 3-2-1-GO Starting Lights Countdown */}
      {multiplayerInfo?.countdownLabel && !finished && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
          <div className="rounded-3xl border border-white/20 bg-slate-950/75 px-10 py-6 text-center shadow-[0_0_60px_rgba(0,0,0,0.65)] backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-center gap-2.5">
              {[3, 2, 1].map((n) => {
                const isGo = multiplayerInfo.countdownLabel === 'GO!';
                const cur = Number(multiplayerInfo.countdownLabel);
                const lit = !isGo && !Number.isNaN(cur) && n >= cur;
                return (
                  <span
                    key={n}
                    className={`h-4 w-4 rounded-full transition-all duration-150 ${
                      isGo
                        ? 'bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.95)]'
                        : lit
                          ? 'bg-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.95)]'
                          : 'bg-white/15'
                    }`}
                  />
                );
              })}
            </div>
            <div
              className={`font-mono-tech text-6xl md:text-7xl font-black italic tracking-tight ${
                multiplayerInfo.countdownLabel === 'GO!'
                  ? 'text-emerald-400 drop-shadow-[0_0_24px_rgba(52,211,153,0.9)]'
                  : 'text-white drop-shadow-[0_0_24px_rgba(244,63,94,0.85)]'
              }`}
            >
              {multiplayerInfo.countdownLabel}
            </div>
            <div className="mt-1 text-[10px] font-extrabold tracking-[0.26em] text-slate-300 uppercase">
              {multiplayerInfo.countdownLabel === 'GO!'
                ? 'LIGHTS OUT — RACE LIVE'
                : `ONLINE GRID SYNC • ${multiplayerInfo.roomCode}`}
            </div>
          </div>
        </div>
      )}

      {/* Race Complete Standings & Qualification Modal */}
      {finished && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl border border-white/20 bg-slate-900 p-6 text-white shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    qualified
                      ? 'bg-amber-500/20 text-amber-400'
                      : 'bg-rose-500/20 text-rose-400'
                  }`}
                >
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">
                    Finished {formatOrdinal(playerRank)} • Level {level.id}
                  </div>
                  <h2 className="text-xl font-extrabold">{level.name}</h2>
                </div>
              </div>
              {beatTarget && qualified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-[11px] font-extrabold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  GOLD
                </span>
              )}
            </div>

            {qualified ? (
              newlyUnlockedLevel ? (
                <div className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-300">
                  Level {newlyUnlockedLevel} Unlocked! New garage rides may also be unlocked.
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
                  Podium Qualification Met!
                </div>
              )
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-300">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  {level.id === 10
                    ? 'Finish 1st Place to claim the Apex Championship!'
                    : 'Finish in the Top 3 to unlock the next level!'}
                </span>
              </div>
            )}

            <div className="mt-4 rounded-2xl bg-white/5 p-3.5">
              <div className="mb-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                Final Race Standings
              </div>
              <div className="space-y-1.5">
                {finalStandings.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs ${
                      entry.isPlayer
                        ? 'bg-rose-600/25 border border-rose-500/50 font-bold text-white'
                        : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-tech w-7 font-extrabold ${
                          entry.position === 1
                            ? 'text-amber-400'
                            : entry.position <= 3
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatOrdinal(entry.position)}
                      </span>
                      <div className="truncate">
                        <span className="font-bold">{entry.name}</span>
                        {entry.isHuman && !entry.isPlayer && (
                          <span className="ml-1.5 rounded bg-sky-500/25 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-300">
                            ONLINE
                          </span>
                        )}
                        <span className="ml-2 text-[10px] text-slate-400">
                          {entry.vehicleName}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono-tech ml-2 shrink-0 text-slate-200">
                      {formatTime(entry.totalTimeMs)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/5 px-4 py-2.5 text-xs">
              <span className="text-slate-400">
                Best Lap:{' '}
                <strong className="font-mono-tech text-emerald-400">
                  {formatTime(finalBestLapMs)}
                </strong>
              </span>
              <span className="text-slate-400">
                Your Laps: <strong className="font-mono-tech text-white">{finalLapTimesMs.length}</strong>
              </span>
              <span className="text-slate-400">
                Target:{' '}
                <strong className="font-mono-tech text-slate-200">
                  {formatTime(level.targetTimeMs)}
                </strong>
              </span>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onBackToGarage}
                className="rounded-2xl border border-white/15 bg-white/5 px-3 py-3 text-xs font-bold text-white hover:bg-white/10 transition cursor-pointer"
              >
                {multiplayerInfo?.active ? 'Lobby' : 'Garage'}
              </button>
              <button
                type="button"
                disabled={multiplayerInfo?.active && multiplayerInfo.role === 'peer'}
                onClick={onRestartRace}
                className={`rounded-2xl border border-white/15 px-3 py-3 text-xs font-bold transition ${
                  multiplayerInfo?.active && multiplayerInfo.role === 'peer'
                    ? 'bg-white/5 text-slate-500 cursor-not-allowed'
                    : 'bg-white/10 text-white hover:bg-white/15 cursor-pointer'
                }`}
              >
                {multiplayerInfo?.active ? 'Re-Race' : 'Retry'}
              </button>
              {multiplayerInfo?.active ? (
                <button
                  type="button"
                  onClick={onBackToGarage}
                  className="rounded-2xl bg-sky-600 px-3 py-3 text-xs font-extrabold text-white hover:bg-sky-500 transition cursor-pointer"
                >
                  Showroom
                </button>
              ) : level.id < 10 ? (
                <button
                  type="button"
                  disabled={!qualified && newlyUnlockedLevel === null}
                  onClick={onNextLevel}
                  className={`flex items-center justify-center gap-1 rounded-2xl px-3 py-3 text-xs font-extrabold transition ${
                    qualified
                      ? 'bg-rose-600 text-white hover:bg-rose-500 cursor-pointer'
                      : 'bg-white/10 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBackToGarage}
                  className="rounded-2xl bg-amber-500 px-3 py-3 text-xs font-extrabold text-slate-950 hover:bg-amber-400 transition cursor-pointer"
                >
                  Champion!
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
