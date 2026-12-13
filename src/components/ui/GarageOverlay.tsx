import React, { useMemo, useState } from 'react';
import {
  Bike,
  Car,
  Check,
  ChevronRight,
  CloudRain,
  Copy,
  Flame,
  Gauge,
  Lock,
  LogOut,
  Map,
  Moon,
  Mountain,
  Play,
  Radio,
  RotateCw,
  Sparkles,
  Sun,
  Sunset,
  User,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { ENVIRONMENT_PRESETS, getLevelById, LevelConfig } from '../../game/levels';
import { getVehicleById, VEHICLE_ROSTER } from '../../game/vehicles';
import {
  CloudSignalingStatus,
  EnvironmentPresetId,
  LobbyPlayer,
  MultiplayerRole,
  MultiplayerStatus,
  PAINT_OPTIONS,
  PaintOption,
  VehicleSpec,
  VehicleType,
} from '../../types/game';

export type ShowroomMode = 'solo' | 'multiplayer';

interface GarageOverlayProps {
  mode: ShowroomMode;
  onChangeMode: (mode: ShowroomMode) => void;
  driverName: string;
  onChangeDriverName: (name: string) => void;
  selectedVehicle: VehicleSpec;
  selectedPaint: PaintOption;
  selectedLevel: LevelConfig;
  envPreset: EnvironmentPresetId;
  unlockedLevel: number;
  onSelectVehicle: (vehicle: VehicleSpec) => void;
  onSelectPaint: (paint: PaintOption) => void;
  onSelectEnvPreset: (preset: EnvironmentPresetId) => void;
  onOpenLevels: () => void;
  onStartRace: () => void;
  // Multiplayer state & callbacks
  mpRole: MultiplayerRole;
  mpStatus: MultiplayerStatus;
  mpCloudStatus: CloudSignalingStatus;
  mpCloudNote: string | null;
  mpRoomCode: string;
  mpError: string | null;
  mpPlayers: LobbyPlayer[];
  mpLocalPlayerId: string;
  mpFillWithAi: boolean;
  mpRoomLevelId: number;
  mpRoomEnvPreset: EnvironmentPresetId;
  onHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleFillWithAi: (next: boolean) => void;
  onStartMultiplayerRace: () => void;
}

const StatBar: React.FC<{ label: string; value: number; accent: string }> = ({
  label,
  value,
  accent,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-slate-300 uppercase">
      <span>{label}</span>
      <span className="font-mono-tech text-xs font-extrabold text-white">{value}</span>
    </div>
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-white/5">
      <div
        className="relative h-full rounded-full transition-all duration-700 ease-out"
        style={{
          width: `${Math.max(8, Math.min(100, value))}%`,
          background: `linear-gradient(90deg, ${accent}, #fb7185, #fbbf24)`,
          boxShadow: `0 0 12px ${accent}99`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-shimmer-sweep" />
      </div>
    </div>
  </div>
);

const EnvironmentPreviewIcon: React.FC<{ id: EnvironmentPresetId; active: boolean }> = ({
  id,
  active,
}) => {
  switch (id) {
    case 'rain':
      return (
        <CloudRain
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-sky-300' : 'text-sky-400/80'
          } animate-rain-shimmer`}
        />
      );
    case 'desert':
      return (
        <Sun
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-amber-300' : 'text-amber-400/80'
          } animate-sun-pulse`}
        />
      );
    case 'night':
      return (
        <Moon
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-cyan-300' : 'text-indigo-300/80'
          } animate-floodlight-glow`}
        />
      );
    case 'sunset':
      return (
        <Sunset
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-orange-300' : 'text-orange-400/80'
          } animate-pulse`}
        />
      );
    case 'alpine':
      return (
        <Mountain
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-emerald-300' : 'text-emerald-400/80'
          }`}
        />
      );
    default:
      return (
        <Sparkles
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-rose-300' : 'text-slate-400'
          }`}
        />
      );
  }
};

export const GarageOverlay: React.FC<GarageOverlayProps> = ({
  mode,
  onChangeMode,
  driverName,
  onChangeDriverName,
  selectedVehicle,
  selectedPaint,
  selectedLevel,
  envPreset,
  unlockedLevel,
  onSelectVehicle,
  onSelectPaint,
  onSelectEnvPreset,
  onOpenLevels,
  onStartRace,
  mpRole,
  mpStatus,
  mpCloudStatus,
  mpCloudNote,
  mpRoomCode,
  mpError,
  mpPlayers,
  mpLocalPlayerId,
  mpFillWithAi,
  mpRoomLevelId,
  mpRoomEnvPreset,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleFillWithAi,
  onStartMultiplayerRace,
}) => {
  const [categoryTab, setCategoryTab] = useState<VehicleType>(selectedVehicle.type);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copied, setCopied] = useState(false);

  const vehiclesInTab = useMemo(
    () => VEHICLE_ROSTER.filter((v) => v.type === categoryTab),
    [categoryTab]
  );

  // Allow choosing any unlocked vehicle in solo; in multiplayer unlock at least first 3 or respect career unlocks
  const isVehicleLocked = mode === 'solo' && selectedVehicle.unlockLevel > unlockedLevel;
  const accentColor =
    selectedPaint.hex === '#f8fafc' ? '#38bdf8' : selectedPaint.hex;

  const nitroStatValue = useMemo(
    () =>
      Math.min(
        100,
        Math.max(55, Math.round(55 + (selectedVehicle.physics.nitroBoostFactor - 1.35) * 220))
      ),
    [selectedVehicle.physics.nitroBoostFactor]
  );

  const handleTabSwitch = (tab: VehicleType) => {
    setCategoryTab(tab);
    if (selectedVehicle.type !== tab) {
      const firstUnlocked =
        VEHICLE_ROSTER.find(
          (v) => v.type === tab && (mode === 'multiplayer' || v.unlockLevel <= unlockedLevel)
        ) ?? VEHICLE_ROSTER.find((v) => v.type === tab)!;
      onSelectVehicle(firstUnlocked);
    }
  };

  const handleCopyCode = () => {
    if (!mpRoomCode) return;
    navigator.clipboard?.writeText(mpRoomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const peerSyncedLevel = useMemo(() => getLevelById(mpRoomLevelId), [mpRoomLevelId]);
  const peerSyncedEnvLabel =
    ENVIRONMENT_PRESETS.find((e) => e.id === mpRoomEnvPreset)?.shortLabel ?? 'AUTO';

  const isInActiveRoom = mpRole === 'host' || mpRole === 'peer';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      <div className="max-w-[1440px] mx-auto w-full h-full px-6 py-5 flex flex-col justify-between gap-4">
        {/* Centered Top Showroom Header Bar + Mode Toggle */}
        <div className="flex flex-col items-center justify-between gap-2.5 lg:flex-row animate-fade-up">
          <div className="pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-2xl border border-white/15 bg-slate-950/65 px-4 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
              style={{
                background: `linear-gradient(90deg, ${accentColor}, #f43f5e, transparent)`,
              }}
            />
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.55)]">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm md:text-base font-black italic tracking-tight text-white uppercase">
                APEX <span className="text-rose-500">//</span> SHOWROOM
              </h1>
              <p className="text-[10px] font-semibold tracking-widest text-slate-300 uppercase">
                {VEHICLE_ROSTER.filter((v) => v.unlockLevel <= unlockedLevel).length}/10 Rides •{' '}
                {unlockedLevel}/10 Circuits
              </p>
            </div>
          </div>

          {/* SOLO CAREER vs MULTIPLAYER ONLINE Toggle */}
          <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/75 p-1 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-xl">
            <button
              type="button"
              onClick={() => onChangeMode('solo')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[11px] font-black italic tracking-wider uppercase transition-all cursor-pointer ${
                mode === 'solo'
                  ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Car className="h-3.5 w-3.5" />
              <span>SOLO CAREER</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('multiplayer')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[11px] font-black italic tracking-wider uppercase transition-all cursor-pointer ${
                mode === 'multiplayer'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-[0_0_18px_rgba(56,189,248,0.45)]'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>MULTIPLAYER ONLINE</span>
              {isInActiveRoom && (
                <span className="ml-0.5 h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>
          </div>

          <div className="pointer-events-auto hidden xl:flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/65 px-4 py-2 text-[11px] font-semibold tracking-wider text-slate-200 uppercase shadow-lg backdrop-blur-xl">
            <RotateCw
              className="h-3.5 w-3.5 shrink-0 text-rose-400 animate-spin"
              style={{ animationDuration: '9s' }}
            />
            <span className="whitespace-nowrap">360° Turntable • Drag to Orbit</span>
          </div>
        </div>

        {/* Balanced Left & Right Glass Panels Framing the Central 3D Vehicle */}
        <div className="flex flex-1 flex-col items-center justify-end gap-4 md:flex-row md:items-end md:justify-between min-h-0">
          {/* Left Panel: Vehicle Roster, Specs & Livery (w-[340px]) */}
          <div className="pointer-events-auto relative w-full md:w-[340px] shrink-0 max-h-[calc(100vh-116px)] overflow-y-auto showroom-scroll rounded-3xl border border-white/15 bg-slate-950/65 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/5 backdrop-blur-xl animate-slide-in-left">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] animate-border-sweep"
              style={{
                backgroundImage: `linear-gradient(90deg, ${accentColor}, #f43f5e, #38bdf8, ${accentColor})`,
              }}
            />

            {/* Category Switcher */}
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-slate-900/75 p-1">
              <button
                type="button"
                onClick={() => handleTabSwitch('car')}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-extrabold italic tracking-wider uppercase transition-all duration-200 cursor-pointer active:scale-[0.97] ${
                  categoryTab === 'car'
                    ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-[0_0_18px_rgba(244,63,94,0.45)]'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Car className="h-3.5 w-3.5 shrink-0" />
                <span>Cars (5)</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('bike')}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-extrabold italic tracking-wider uppercase transition-all duration-200 cursor-pointer active:scale-[0.97] ${
                  categoryTab === 'bike'
                    ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-[0_0_18px_rgba(244,63,94,0.45)]'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Bike className="h-3.5 w-3.5 shrink-0" />
                <span>Bikes (5)</span>
              </button>
            </div>

            {/* 5-Vehicle Roster List */}
            <div className="mb-3 grid grid-cols-1 gap-1.5 max-h-[144px] overflow-y-auto pr-1 showroom-scroll">
              {vehiclesInTab.map((v, idx) => {
                const active = v.id === selectedVehicle.id;
                const locked = mode === 'solo' && v.unlockLevel > unlockedLevel;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectVehicle(v)}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className={`group relative flex items-center justify-between overflow-hidden rounded-xl border px-3 py-1.5 text-left transition-all duration-200 cursor-pointer hover:scale-[1.01] active:scale-[0.985] ${
                      active
                        ? 'border-rose-500/80 bg-white/12 text-white shadow-[0_0_18px_rgba(244,63,94,0.22)]'
                        : locked
                          ? 'border-white/5 bg-slate-900/40 text-slate-500 hover:border-white/15'
                          : 'border-white/10 bg-slate-900/55 text-slate-200 hover:border-white/25 hover:bg-white/8'
                    }`}
                  >
                    {active && (
                      <span
                        className="pointer-events-none absolute inset-y-0 left-0 w-1 animate-border-sweep"
                        style={{
                          backgroundImage: `linear-gradient(180deg, ${accentColor}, #f43f5e, #fbbf24)`,
                        }}
                      />
                    )}
                    <div className="min-w-0 pl-1">
                      <div className="truncate text-xs font-extrabold italic tracking-wide">
                        {v.name}
                      </div>
                      <div className="font-mono-tech text-[10px] font-semibold text-slate-400">
                        {v.specs.powerLabel} • {v.physics.maxSpeedKmh} KM/H
                      </div>
                    </div>
                    {locked ? (
                      <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/25 bg-amber-500/15 px-2 py-0.5 text-[9px] font-bold text-amber-300">
                        <Lock className="h-2.5 w-2.5" />
                        LVL {v.unlockLevel}
                      </span>
                    ) : (
                      <span
                        className={`ml-2 shrink-0 text-[9px] font-bold tracking-wider uppercase ${
                          active ? 'text-rose-400' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      >
                        {v.manufacturer}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Machine Header */}
            <div className="mb-2.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[9px] font-extrabold tracking-widest text-rose-300 uppercase">
                  <Sparkles className="h-2.5 w-2.5 text-amber-400" />
                  {selectedVehicle.category}
                </span>
                {isVehicleLocked ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[9px] font-extrabold text-amber-300">
                    <Lock className="h-2.5 w-2.5" />
                    LVL {selectedVehicle.unlockLevel}
                  </span>
                ) : (
                  <span className="font-mono-tech text-[10px] font-semibold text-slate-400 truncate">
                    {selectedVehicle.specs.drivetrain}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg font-black italic tracking-tight text-white truncate">
                {selectedVehicle.name}
              </h2>
              <p className="text-[11px] font-medium text-slate-400 truncate">
                {selectedVehicle.subtitle}
              </p>
            </div>

            {/* Telemetry Specs Strip */}
            <div className="mb-3 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-slate-900/60 p-2">
              <div>
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Output
                </div>
                <div className="font-mono-tech text-[11px] font-extrabold text-white">
                  {selectedVehicle.specs.powerLabel}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Mass
                </div>
                <div className="font-mono-tech text-[11px] font-extrabold text-white">
                  {selectedVehicle.specs.weightLabel}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  V-Max
                </div>
                <div className="font-mono-tech text-[11px] font-extrabold text-rose-400">
                  {selectedVehicle.physics.maxSpeedKmh} KM/H
                </div>
              </div>
            </div>

            {/* Animated Gradient Performance Bars */}
            <div className="mb-3 grid grid-cols-2 gap-x-3.5 gap-y-2">
              <StatBar
                label="Top Speed"
                value={selectedVehicle.stats.topSpeed}
                accent={accentColor}
              />
              <StatBar
                label="Accel"
                value={selectedVehicle.stats.acceleration}
                accent={accentColor}
              />
              <StatBar
                label="Handling"
                value={selectedVehicle.stats.handling}
                accent={accentColor}
              />
              <StatBar label="Nitro" value={nitroStatValue} accent={accentColor} />
            </div>

            {/* Livery Paint Swatch Bar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px]">
                <span className="font-bold tracking-widest text-slate-400 uppercase">
                  Showroom Livery
                </span>
                <span className="font-semibold text-white">{selectedPaint.name}</span>
              </div>
              <div className="flex items-center gap-2">
                {PAINT_OPTIONS.map((paint) => {
                  const active = paint.id === selectedPaint.id;
                  return (
                    <button
                      key={paint.id}
                      type="button"
                      title={paint.name}
                      onClick={() => onSelectPaint(paint)}
                      className={`h-6 w-6 rounded-full border transition-all duration-200 cursor-pointer active:scale-90 ${
                        active
                          ? 'scale-115 ring-2 ring-white ring-offset-2 ring-offset-slate-950 border-white shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                          : 'border-white/25 hover:scale-108 hover:border-white/60'
                      }`}
                      style={{ backgroundColor: paint.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Panel: Solo Career OR Online Multiplayer Lobby (w-[320px]) */}
          <div className="pointer-events-auto flex w-full md:w-[320px] shrink-0 max-h-[calc(100vh-116px)] overflow-y-auto showroom-scroll flex-col gap-3 rounded-3xl border border-white/15 bg-slate-950/65 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/5 backdrop-blur-xl animate-slide-in-right">
            {mode === 'solo' ? (
              <>
                {/* Active Circuit Selector Card */}
                <button
                  type="button"
                  onClick={onOpenLevels}
                  className="group relative flex w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl border border-white/15 bg-slate-900/65 p-3 text-left transition-all duration-200 hover:border-rose-500/60 hover:bg-slate-900/85 hover:scale-[1.01] active:scale-[0.985] cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 font-mono-tech text-xs font-extrabold text-rose-300">
                      L{String(selectedLevel.id).padStart(2, '0')}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                        Circuit • {selectedLevel.laps} Laps
                      </div>
                      <div className="truncate text-xs font-extrabold italic text-white">
                        {selectedLevel.name}
                      </div>
                    </div>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-xl border border-white/12 bg-white/8 px-2 py-1 text-[10px] font-extrabold tracking-wider text-slate-200 uppercase transition group-hover:border-rose-400/50 group-hover:text-white">
                    <Map className="h-3 w-3 text-rose-400" />
                    <span>Map</span>
                    <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>

                {/* Animated Weather / Biome Selector Pills */}
                <div className="rounded-2xl border border-white/10 bg-slate-900/55 p-3">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    <span>Environment</span>
                    <span className="text-rose-400">
                      {ENVIRONMENT_PRESETS.find((e) => e.id === envPreset)?.shortLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ENVIRONMENT_PRESETS.map((preset) => {
                      const active = preset.id === envPreset;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectEnvPreset(preset.id)}
                          className={`relative flex items-center justify-center gap-1 overflow-hidden rounded-xl border px-2 py-1.5 text-[10px] font-extrabold tracking-wide uppercase transition-all duration-200 cursor-pointer hover:scale-[1.03] active:scale-[0.96] ${
                            active
                              ? 'border-rose-500/75 bg-white/15 text-white shadow-[0_0_14px_rgba(244,63,94,0.28)]'
                              : 'border-white/10 bg-slate-900/70 text-slate-400 hover:border-white/25 hover:text-slate-100'
                          }`}
                        >
                          <EnvironmentPreviewIcon id={preset.id} active={active} />
                          <span className="truncate">{preset.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Telemetry Controls Hint */}
                <div className="rounded-2xl border border-white/10 bg-slate-900/55 px-3 py-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    <Gauge className="h-3.5 w-3.5 text-rose-400" />
                    Cockpit Controls
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Drive</span>
                      <kbd className="rounded border border-white/12 bg-white/8 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-white">
                        WASD
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Drift</span>
                      <kbd className="rounded border border-white/12 bg-white/8 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-white">
                        SPACE
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Nitro</span>
                      <kbd className="rounded border border-white/12 bg-white/8 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-white">
                        SHIFT
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Cam/Rst</span>
                      <kbd className="rounded border border-white/12 bg-white/8 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-white">
                        C / R
                      </kbd>
                    </div>
                  </div>
                </div>

                {/* Motorsport Ignition CTA */}
                <button
                  type="button"
                  disabled={isVehicleLocked}
                  onClick={onStartRace}
                  className={`group relative flex w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl py-3.5 px-5 text-center text-sm font-black italic tracking-wider uppercase transition-all duration-200 ${
                    isVehicleLocked
                      ? 'border border-white/10 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                      : 'border border-rose-400/65 bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 text-white animate-pulse-glow hover:scale-[1.02] hover:brightness-110 active:scale-[0.97] cursor-pointer'
                  }`}
                >
                  {!isVehicleLocked && (
                    <span className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-shimmer-sweep" />
                  )}
                  {isVehicleLocked ? (
                    <>
                      <Lock className="h-4 w-4 shrink-0" />
                      <span className="truncate">UNLOCK AT LEVEL {selectedVehicle.unlockLevel}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 shrink-0 fill-current transition-transform duration-200 group-hover:translate-x-0.5" />
                      <span>LAUNCH RACE • LVL {selectedLevel.id}</span>
                      <Zap className="h-4 w-4 shrink-0 text-amber-300 transition-transform duration-200 group-hover:scale-125" />
                    </>
                  )}
                </button>
              </>
            ) : (
              /* MULTIPLAYER ONLINE LOBBY PANEL */
              <>
                {/* Driver Callsign Input */}
                <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-2.5">
                  <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    <User className="h-3 w-3 text-sky-400" />
                    Driver Callsign
                  </label>
                  <input
                    type="text"
                    maxLength={14}
                    value={driverName}
                    onChange={(e) => onChangeDriverName(e.target.value)}
                    placeholder="Enter your tag..."
                    className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-3 py-1.5 font-mono-tech text-xs font-bold text-white outline-none focus:border-sky-400/70"
                  />
                </div>

                {mpRole === 'none' || (mpRole === 'peer' && mpStatus === 'error') ? (
                  <>
                    {/* Host Race Action */}
                    <button
                      type="button"
                      onClick={onHostRoom}
                      className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl border border-sky-400/50 bg-gradient-to-r from-sky-600 to-indigo-600 py-3 px-4 text-xs font-black italic tracking-wider uppercase text-white shadow-[0_0_24px_rgba(56,189,248,0.3)] transition hover:brightness-110 active:scale-[0.98] cursor-pointer"
                    >
                      <Radio className="h-4 w-4 animate-pulse" />
                      <span>HOST ONLINE RACE</span>
                    </button>

                    <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest text-slate-500 uppercase">
                      <span className="h-px flex-1 bg-white/10" />
                      <span>OR JOIN BY CODE</span>
                      <span className="h-px flex-1 bg-white/10" />
                    </div>

                    {/* Join Room Input */}
                    <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-3 space-y-2">
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onJoinRoom(joinCodeInput);
                        }}
                        placeholder="ROOM CODE (e.g. APEX-7K2M)"
                        className="w-full rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-center font-mono-tech text-xs font-extrabold tracking-widest text-white uppercase outline-none focus:border-rose-400/70"
                      />
                      <button
                        type="button"
                        onClick={() => onJoinRoom(joinCodeInput)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-black italic tracking-wider uppercase text-white transition hover:bg-rose-600 hover:border-rose-500 active:scale-[0.98] cursor-pointer"
                      >
                        <Wifi className="h-3.5 w-3.5" />
                        <span>JOIN RACE</span>
                      </button>
                    </div>

                    {mpError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-[11px] font-semibold text-rose-300">
                        {mpError}
                      </div>
                    )}
                  </>
                ) : (
                  /* ACTIVE ROOM LOBBY (HOST OR CONNECTED PEER) */
                  <>
                    {/* Room Code Banner + Live Status Pill + Copy + Leave */}
                    <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 px-3 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-widest uppercase">
                            <span className="text-sky-300">
                              {mpRole === 'host' ? 'Room Code' : 'Connected Room'}
                            </span>
                            {mpRoomCode && mpStatus !== 'connecting' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-1.5 py-0.5 text-[8px] font-black text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                LIVE &amp; READY
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[8px] font-black text-amber-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
                                {mpRole === 'peer' ? 'CONNECTING' : 'REGISTERING'}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-base font-black tracking-widest text-white">
                            {mpRoomCode || 'OPENING...'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {mpRoomCode && (
                            <button
                              type="button"
                              onClick={handleCopyCode}
                              title="Copy Room Code"
                              className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-white/20 transition cursor-pointer"
                            >
                              {copied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span className="text-emerald-300">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onLeaveRoom}
                            title="Leave Room"
                            className="flex items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/30 transition cursor-pointer"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {mpCloudNote && (
                        <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2 py-1 text-[9px] font-semibold text-amber-200">
                          {mpCloudNote}
                        </div>
                      )}
                      {mpCloudStatus === 'ready' && (
                        <div className="text-[9px] font-semibold text-emerald-300/80">
                          Cross-device PeerJS + Same-PC Tab channels active
                        </div>
                      )}
                    </div>

                    {/* Peer Waiting Status */}
                    {mpRole === 'peer' && (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-300">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-ping" />
                        <span>
                          {mpStatus === 'connecting'
                            ? 'Connecting to Host...'
                            : 'Connected — Waiting for Host to Launch'}
                        </span>
                      </div>
                    )}

                    {/* Live 4-Slot Lobby Grid Roster */}
                    <div className="rounded-2xl border border-white/10 bg-slate-900/55 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                        <span>Starting Grid ({mpPlayers.length}/4)</span>
                        <span className="text-sky-300">
                          {mpFillWithAi ? '+ AI Fill' : 'PvP Only'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {mpPlayers.map((p) => {
                          const veh = getVehicleById(p.vehicleId);
                          const isMe = p.playerId === mpLocalPlayerId;
                          return (
                            <div
                              key={p.playerId}
                              className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] ${
                                isMe
                                  ? 'border border-sky-400/40 bg-sky-500/15 text-white'
                                  : 'bg-white/5 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/40"
                                  style={{ backgroundColor: p.liveryColor }}
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-bold">
                                    {p.name}
                                    {p.isHost && (
                                      <span className="ml-1 text-[9px] text-amber-300">
                                        [HOST]
                                      </span>
                                    )}
                                  </div>
                                  <div className="truncate text-[9px] text-slate-400">
                                    {veh.name}
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono-tech ml-2 shrink-0 text-[10px] font-bold text-slate-400">
                                P{p.gridSlot + 1}
                              </span>
                            </div>
                          );
                        })}

                        {Array.from({ length: Math.max(0, 4 - mpPlayers.length) }).map((_, i) => (
                          <div
                            key={`empty-${i}`}
                            className="flex items-center justify-between rounded-xl border border-dashed border-white/10 px-2.5 py-1.5 text-[10px] text-slate-500"
                          >
                            <span>{mpFillWithAi ? 'AI Rival Slot' : 'Open Player Slot'}</span>
                            <span className="font-mono-tech">P{mpPlayers.length + i + 1}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Host Circuit, Environment & AI Fill Controls vs Peer Read-Only Track Info */}
                    {mpRole === 'host' ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={onOpenLevels}
                            className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-white/15 bg-slate-900/65 px-2.5 py-2 text-left hover:border-rose-500/60 transition cursor-pointer min-w-0"
                          >
                            <div className="min-w-0">
                              <div className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">
                                L{selectedLevel.id} • {selectedLevel.laps} Laps
                              </div>
                              <div className="truncate text-[11px] font-extrabold italic text-white">
                                {selectedLevel.name}
                              </div>
                            </div>
                            <Map className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleFillWithAi(!mpFillWithAi)}
                            className={`shrink-0 rounded-xl border px-2.5 py-2 text-[10px] font-extrabold uppercase transition cursor-pointer ${
                              mpFillWithAi
                                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                                : 'border-white/15 bg-slate-900/65 text-slate-400'
                            }`}
                          >
                            {mpFillWithAi ? 'AI: ON' : 'PVP ONLY'}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1">
                          {ENVIRONMENT_PRESETS.map((preset) => {
                            const active = preset.id === envPreset;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => onSelectEnvPreset(preset.id)}
                                className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[9px] font-extrabold uppercase transition cursor-pointer ${
                                  active
                                    ? 'border-sky-400/70 bg-sky-500/20 text-white'
                                    : 'border-white/10 bg-slate-900/60 text-slate-400 hover:text-white'
                                }`}
                              >
                                <EnvironmentPreviewIcon id={preset.id} active={active} />
                                <span className="truncate">{preset.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          disabled={!mpRoomCode || mpStatus === 'connecting'}
                          onClick={onStartMultiplayerRace}
                          className={`group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl py-3.5 px-5 text-center text-xs font-black italic tracking-wider uppercase transition ${
                            !mpRoomCode || mpStatus === 'connecting'
                              ? 'border border-white/10 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                              : 'border border-rose-400/65 bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 text-white animate-pulse-glow hover:scale-[1.02] active:scale-[0.97] cursor-pointer'
                          }`}
                        >
                          <span className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-shimmer-sweep" />
                          <Play className="h-4 w-4 fill-current" />
                          <span>START MULTIPLAYER RACE</span>
                          <Zap className="h-4 w-4 text-amber-300" />
                        </button>
                      </>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-slate-900/55 px-3 py-2.5 text-[11px]">
                        <div className="text-[9px] font-bold tracking-widest text-slate-400 uppercase">
                          Host Track Settings
                        </div>
                        <div className="mt-1 flex items-center justify-between font-bold text-white">
                          <span className="truncate">
                            L{peerSyncedLevel.id} • {peerSyncedLevel.name}
                          </span>
                          <span className="ml-2 shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] text-sky-300">
                            {peerSyncedEnvLabel}
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
