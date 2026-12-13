import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Play,
  Star,
  Trophy,
} from 'lucide-react';
import { LEVELS, LevelConfig } from '../../game/levels';
import { CareerProgress } from '../../game/progress';

interface LevelSelectOverlayProps {
  selectedLevelId: number;
  progress: CareerProgress;
  onSelectLevel: (id: number) => void;
  onStartLevel: (id: number) => void;
  onBackToGarage: () => void;
}

function formatTime(ms: number | undefined): string {
  if (ms === undefined || ms < 0) return '--:--.---';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

const TrackPreviewSvg: React.FC<{ level: LevelConfig; locked: boolean }> = ({
  level,
  locked,
}) => {
  const pathD = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      level.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'centripetal',
      0.5
    );
    const pts = curve.getSpacedPoints(72);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const w = 96;
    const h = 56;
    const pad = 8;
    const scale = Math.min(
      (w - pad * 2) / Math.max(1, maxX - minX),
      (h - pad * 2) / Math.max(1, maxZ - minZ)
    );
    const ox = (w - (maxX - minX) * scale) / 2;
    const oz = (h - (maxZ - minZ) * scale) / 2;
    return (
      pts
        .map((p, i) => {
          const sx = ox + (p.x - minX) * scale;
          const sy = oz + (p.z - minZ) * scale;
          return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  }, [level]);

  return (
    <svg width={96} height={56} className="shrink-0 drop-shadow-[0_0_8px_rgba(244,63,94,0.3)]">
      <path
        d={pathD}
        fill="none"
        stroke={locked ? '#475569' : level.atmosphere.curbColorA}
        strokeWidth={3}
        strokeLinejoin="round"
        opacity={locked ? 0.45 : 0.95}
      />
    </svg>
  );
};

export const LevelSelectOverlay: React.FC<LevelSelectOverlayProps> = ({
  selectedLevelId,
  progress,
  onSelectLevel,
  onStartLevel,
  onBackToGarage,
}) => {
  const completedCount = Object.keys(progress.bestTimesMs).length;

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-slate-950/72 backdrop-blur-2xl p-4 md:p-8 overflow-y-auto showroom-scroll">
      {/* Header */}
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 pb-6 animate-fade-up">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onBackToGarage}
            className="flex items-center gap-2 rounded-2xl border border-white/15 bg-slate-900/75 px-4 py-2.5 text-xs font-bold tracking-wider uppercase text-slate-100 shadow-lg backdrop-blur-xl transition-all hover:border-rose-500/60 hover:bg-slate-800/85 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 text-rose-400" />
            <span>Garage</span>
          </button>
          <div>
            <h1 className="text-xl md:text-2xl font-black italic tracking-tight text-white uppercase">
              Career Circuits <span className="text-rose-500">//</span> 1–10
            </h1>
            <p className="text-xs font-medium text-slate-400">
              Finish Top 3 to unlock the next circuit &amp; championship rides
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-white/12 bg-slate-900/70 px-4 py-2.5 shadow-lg backdrop-blur-xl">
          <Trophy className="h-4 w-4 text-amber-400" />
          <div className="text-xs font-bold tracking-wider uppercase text-slate-300">
            Cleared:{' '}
            <span className="font-mono-tech text-white">{completedCount} / 10</span>
          </div>
        </div>
      </div>

      {/* 10-Level Grid */}
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {LEVELS.map((lvl, idx) => {
          const isLocked = lvl.id > progress.unlockedLevel;
          const isSelected = lvl.id === selectedLevelId;
          const bestMs = progress.bestTimesMs[lvl.id];
          const beatTarget = bestMs !== undefined && bestMs <= lvl.targetTimeMs;

          return (
            <div
              key={lvl.id}
              onClick={() => {
                if (!isLocked) onSelectLevel(lvl.id);
              }}
              style={{ animationDelay: `${idx * 42}ms` }}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border p-4 backdrop-blur-xl transition-all duration-300 animate-fade-up ${
                isLocked
                  ? 'border-white/8 bg-slate-950/45 opacity-55 cursor-not-allowed'
                  : isSelected
                    ? 'border-rose-500/80 bg-slate-900/80 shadow-[0_0_28px_rgba(244,63,94,0.28)] ring-1 ring-rose-400/40 scale-[1.01] cursor-pointer'
                    : 'border-white/12 bg-slate-900/55 shadow-lg hover:border-white/30 hover:bg-slate-900/75 hover:-translate-y-0.5 cursor-pointer'
              }`}
            >
              {/* Animated sweeping rim accent on active card */}
              {isSelected && !isLocked && (
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] animate-border-sweep"
                  style={{
                    backgroundImage:
                      'linear-gradient(90deg, #f43f5e, #fb923c, #38bdf8, #f43f5e)',
                  }}
                />
              )}

              {/* Atmosphere Top Accent Bar */}
              <div
                className="mb-3 h-1.5 w-full rounded-full"
                style={{
                  background: isLocked
                    ? 'rgba(71, 85, 105, 0.4)'
                    : `linear-gradient(90deg, ${lvl.atmosphere.skyColor}, ${lvl.atmosphere.curbColorA})`,
                }}
              />

              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tech text-xs font-extrabold text-rose-400">
                      LVL {String(lvl.id).padStart(2, '0')}
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/8 px-2 py-0.5 text-[9px] font-bold tracking-wider text-slate-300 uppercase">
                      {lvl.difficulty}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-extrabold italic leading-snug text-white">
                    {lvl.name}
                  </h3>
                </div>

                {isLocked ? (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800/80 text-slate-400 border border-white/10">
                    <Lock className="h-3.5 w-3.5" />
                  </div>
                ) : beatTarget ? (
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 border border-amber-400/30"
                    title="Target Time Beaten"
                  >
                    <Star className="h-3.5 w-3.5 fill-current" />
                  </div>
                ) : bestMs !== undefined ? (
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-400/30"
                    title="Completed"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                ) : null}
              </div>

              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400 line-clamp-2">
                {lvl.subtitle}
              </p>

              {/* Track Silhouette Preview */}
              <div className="my-3 flex items-center justify-center rounded-2xl bg-slate-950/60 py-2 border border-white/8">
                <TrackPreviewSvg level={lvl} locked={isLocked} />
              </div>

              {/* Meta & Times */}
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="flex items-center gap-1">
                    <Flag className="h-3 w-3 text-slate-400" />
                    {lvl.laps} Laps
                  </span>
                  <span className="flex items-center gap-1 font-mono-tech font-semibold text-slate-200">
                    <Clock className="h-3 w-3 text-slate-400" />
                    {formatTime(lvl.targetTimeMs)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Best</span>
                  <span
                    className={`font-mono-tech font-bold ${
                      bestMs !== undefined ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {formatTime(bestMs)}
                  </span>
                </div>
              </div>

              {!isLocked && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartLevel(lvl.id);
                  }}
                  className={`relative mt-3 flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-xl py-2 text-xs font-extrabold italic tracking-wider uppercase transition-all cursor-pointer active:scale-[0.97] ${
                    isSelected
                      ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-[0_0_18px_rgba(244,63,94,0.45)] hover:brightness-110'
                      : 'border border-white/15 bg-white/10 text-white hover:bg-rose-600 hover:border-rose-500'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>RACE LEVEL {lvl.id}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
