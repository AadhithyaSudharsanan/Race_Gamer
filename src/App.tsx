import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { buildTrackData } from './game/track';
import { getLevelById, resolveLevelAtmosphere } from './game/levels';
import { getVehicleById, VEHICLE_ROSTER } from './game/vehicles';
import { CareerProgress, loadCareerProgress, saveLevelCompletion } from './game/progress';
import { GarageScene } from './components/scene/GarageScene';
import { MultiplayerSceneConfig, RaceScene } from './components/game/RaceScene';
import { GarageOverlay, ShowroomMode } from './components/ui/GarageOverlay';
import { LevelSelectOverlay } from './components/ui/LevelSelectOverlay';
import { RaceHUD } from './components/ui/RaceHUD';
import { useMultiplayer } from './multiplayer/useMultiplayer';
import {
  EnvironmentPresetId,
  GamePhase,
  INITIAL_TELEMETRY,
  PAINT_OPTIONS,
  PaintOption,
  QualityMode,
  RaceStandingEntry,
  TelemetryData,
  VehicleSpec,
} from './types/game';
import { soundEngine } from './audio/soundEngine';

const DRIVER_NAME_KEY = 'apex-racer-driver-name';

function loadInitialDriverName(): string {
  try {
    const saved = localStorage.getItem(DRIVER_NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 14);
  } catch {
    // ignore storage access issues
  }
  return `Racer-${Math.floor(10 + Math.random() * 89)}`;
}

export function App() {
  const [phase, setPhase] = useState<GamePhase>('garage');
  const [showroomMode, setShowroomMode] = useState<ShowroomMode>('solo');
  const [driverName, setDriverName] = useState<string>(loadInitialDriverName);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(VEHICLE_ROSTER[0].id);
  const [paint, setPaint] = useState<PaintOption>(
    PAINT_OPTIONS.find((p) => p.id === VEHICLE_ROSTER[0].defaultPaintId) ?? PAINT_OPTIONS[0]
  );
  const [quality, setQuality] = useState<QualityMode>('high');
  const [envPreset, setEnvPreset] = useState<EnvironmentPresetId>('auto');

  const [progress, setProgress] = useState<CareerProgress>(() => loadCareerProgress());
  const [selectedLevelId, setSelectedLevelId] = useState<number>(() =>
    loadCareerProgress().unlockedLevel
  );

  const [telemetry, setTelemetry] = useState<TelemetryData>(INITIAL_TELEMETRY);
  const [raceRunId, setRaceRunId] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [cameraToggleSignal, setCameraToggleSignal] = useState(0);
  const [muted, setMuted] = useState(false);

  const [isMultiplayerRace, setIsMultiplayerRace] = useState(false);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(null);

  const [finalLapTimesMs, setFinalLapTimesMs] = useState<number[]>([]);
  const [finalBestLapMs, setFinalBestLapMs] = useState<number | null>(null);
  const [finalTotalTimeMs, setFinalTotalTimeMs] = useState<number>(0);
  const [finalStandings, setFinalStandings] = useState<RaceStandingEntry[]>([]);
  const [newlyUnlockedLevel, setNewlyUnlockedLevel] = useState<number | null>(null);
  const [launching, setLaunching] = useState(false);
  const launchTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of launchTimersRef.current) window.clearTimeout(id);
    };
  }, []);

  const handleChangeDriverName = useCallback((nextName: string) => {
    setDriverName(nextName);
    try {
      localStorage.setItem(DRIVER_NAME_KEY, nextName);
    } catch {
      // ignore
    }
  }, []);

  const activeVehicle = useMemo(() => getVehicleById(selectedVehicleId), [selectedVehicleId]);
  const activeLevel = useMemo(() => getLevelById(selectedLevelId), [selectedLevelId]);
  const activeAtmosphere = useMemo(
    () => resolveLevelAtmosphere(activeLevel, envPreset),
    [activeLevel, envPreset]
  );
  const track = useMemo(() => buildTrackData(activeLevel), [activeLevel]);

  const mp = useMultiplayer(
    {
      name: driverName.trim() || 'Racer',
      vehicleId: activeVehicle.id,
      paintId: paint.id,
      liveryColor: paint.hex,
    },
    selectedLevelId,
    envPreset
  );

  const handleSelectVehicle = useCallback((v: VehicleSpec) => {
    setSelectedVehicleId(v.id);
    const defPaint = PAINT_OPTIONS.find((p) => p.id === v.defaultPaintId);
    if (defPaint) setPaint(defPaint);
  }, []);

  const triggerLaunchTransition = useCallback(
    (levelId: number, multiplayerRace: boolean) => {
      for (const id of launchTimersRef.current) window.clearTimeout(id);
      launchTimersRef.current = [];
      const lvl = getLevelById(levelId);
      setSelectedLevelId(levelId);
      setIsMultiplayerRace(multiplayerRace);
      setCountdownLabel(multiplayerRace ? '3' : null);
      soundEngine.init();
      soundEngine.setActive(true);
      setTelemetry({
        ...INITIAL_TELEMETRY,
        totalLaps: lvl.laps,
        maxRpmDisplay: activeVehicle.audio.maxRpmDisplay,
      });
      setFinalLapTimesMs([]);
      setFinalBestLapMs(null);
      setFinalTotalTimeMs(0);
      setFinalStandings([]);
      setNewlyUnlockedLevel(null);
      setRaceRunId((n) => n + 1);
      setLaunching(true);
      const t1 = window.setTimeout(() => setPhase('racing'), 160);
      const t2 = window.setTimeout(() => setLaunching(false), 360);
      launchTimersRef.current = [t1, t2];
    },
    [activeVehicle]
  );

  // Synced launch from PeerJS (triggers for both Host and connected Peers)
  useEffect(() => {
    if (!mp.raceLaunch) return;
    setEnvPreset(mp.raceLaunch.envPreset);
    triggerLaunchTransition(mp.raceLaunch.levelId, true);
  }, [mp.raceLaunch, triggerLaunchTransition]);

  // Host returned everyone to the lobby
  useEffect(() => {
    if (mp.lobbyReturnSignal === 0) return;
    soundEngine.setActive(false);
    setIsMultiplayerRace(false);
    setCountdownLabel(null);
    setPhase('garage');
  }, [mp.lobbyReturnSignal]);

  const startRaceForLevel = useCallback(
    (levelId: number) => {
      if (showroomMode === 'multiplayer' && mp.role === 'host') {
        setSelectedLevelId(levelId);
        mp.startMultiplayerRace();
        return;
      }
      triggerLaunchTransition(levelId, false);
    },
    [showroomMode, mp, triggerLaunchTransition]
  );

  const handleStartRace = useCallback(() => {
    if (isMultiplayerRace && mp.role === 'host') {
      mp.startMultiplayerRace();
      return;
    }
    startRaceForLevel(selectedLevelId);
  }, [isMultiplayerRace, mp, selectedLevelId, startRaceForLevel]);

  const handleBackToGarage = useCallback(() => {
    soundEngine.setActive(false);
    setCountdownLabel(null);
    if (isMultiplayerRace) {
      mp.returnToLobby();
      setIsMultiplayerRace(false);
    }
    setPhase('garage');
  }, [isMultiplayerRace, mp]);

  const handleChangeShowroomMode = useCallback(
    (nextMode: ShowroomMode) => {
      setShowroomMode(nextMode);
      if (nextMode === 'solo' && mp.role !== 'none') {
        mp.leaveRoom();
      }
    },
    [mp]
  );

  const handleRaceFinish = useCallback(
    (
      lapTimesMs: number[],
      bestLapMs: number | null,
      totalTimeMs: number,
      standings: RaceStandingEntry[]
    ) => {
      const playerEntry = standings.find((s) => s.isPlayer);
      const finishRank = playerEntry?.position ?? 4;
      if (!isMultiplayerRace) {
        const prevUnlocked = progress.unlockedLevel;
        const updated = saveLevelCompletion(selectedLevelId, totalTimeMs, finishRank);
        setProgress(updated);
        setNewlyUnlockedLevel(
          updated.unlockedLevel > prevUnlocked ? updated.unlockedLevel : null
        );
      } else {
        setNewlyUnlockedLevel(null);
      }
      setFinalLapTimesMs(lapTimesMs);
      setFinalBestLapMs(bestLapMs);
      setFinalTotalTimeMs(totalTimeMs);
      setFinalStandings(standings);
      setPhase('finished');
    },
    [isMultiplayerRace, progress.unlockedLevel, selectedLevelId]
  );

  const handleNextLevel = useCallback(() => {
    const nextId = Math.min(10, selectedLevelId + 1);
    startRaceForLevel(nextId);
  }, [selectedLevelId, startRaceForLevel]);

  const handleToggleMute = useCallback(() => {
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    setMuted(next);
  }, []);

  const handleToggleQuality = useCallback(() => {
    setQuality((q) => (q === 'high' ? 'medium' : 'high'));
  }, []);

  const multiplayerSceneConfig = useMemo<MultiplayerSceneConfig | undefined>(() => {
    if (!isMultiplayerRace || !mp.raceLaunch) return undefined;
    return {
      active: true,
      role: mp.role,
      localPlayerId: mp.localPlayerId,
      localDriverName: driverName.trim() || 'YOU',
      localGridSlot: mp.localGridSlot,
      lobbyPlayers: mp.raceLaunch.players,
      fillWithAi: mp.raceLaunch.fillWithAi,
      launchLocalTimeMs: mp.raceLaunch.launchLocalTimeMs,
      remoteRacersRef: mp.remoteRacersRef,
      remoteLastSeenRef: mp.remoteLastSeenRef,
      syncedAiStatesRef: mp.syncedAiStatesRef,
      publishRaceSnapshot: mp.publishRaceSnapshot,
      onCountdownChange: setCountdownLabel,
      onStandingsUpdate: setFinalStandings,
    };
  }, [
    isMultiplayerRace,
    mp.raceLaunch,
    mp.role,
    mp.localPlayerId,
    mp.localGridSlot,
    mp.remoteRacersRef,
    mp.remoteLastSeenRef,
    mp.syncedAiStatesRef,
    mp.publishRaceSnapshot,
    driverName,
  ]);

  const isRacingOrFinished = phase === 'racing' || phase === 'finished';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#060913]">
      <Canvas
        shadows
        dpr={quality === 'high' ? [1, 2] : [1, 1.5]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        camera={{ position: [4.8, 2.0, 5.4], fov: 45, near: 0.2, far: 1400 }}
      >
        {phase === 'garage' || phase === 'levels' ? (
          <GarageScene
            vehicleSpec={activeVehicle}
            paint={paint}
            atmosphere={activeAtmosphere}
            envPreset={envPreset}
          />
        ) : (
          <RaceScene
            key={`${selectedLevelId}-${activeVehicle.id}-${raceRunId}`}
            track={track}
            level={activeLevel}
            atmosphere={activeAtmosphere}
            vehicleSpec={activeVehicle}
            paint={paint}
            quality={quality}
            multiplayer={multiplayerSceneConfig}
            onTelemetry={setTelemetry}
            onRaceFinish={handleRaceFinish}
            resetSignal={resetSignal}
            cameraToggleSignal={cameraToggleSignal}
          />
        )}
      </Canvas>

      {phase === 'garage' && (
        <GarageOverlay
          mode={showroomMode}
          onChangeMode={handleChangeShowroomMode}
          driverName={driverName}
          onChangeDriverName={handleChangeDriverName}
          selectedVehicle={activeVehicle}
          selectedPaint={paint}
          selectedLevel={activeLevel}
          envPreset={envPreset}
          unlockedLevel={progress.unlockedLevel}
          onSelectVehicle={handleSelectVehicle}
          onSelectPaint={setPaint}
          onSelectEnvPreset={setEnvPreset}
          onOpenLevels={() => setPhase('levels')}
          onStartRace={handleStartRace}
          mpRole={mp.role}
          mpStatus={mp.status}
          mpCloudStatus={mp.cloudStatus}
          mpCloudNote={mp.cloudNote}
          mpRoomCode={mp.roomCode}
          mpError={mp.error}
          mpPlayers={mp.players}
          mpLocalPlayerId={mp.localPlayerId}
          mpFillWithAi={mp.fillWithAi}
          mpRoomLevelId={mp.roomLevelId}
          mpRoomEnvPreset={mp.roomEnvPreset}
          onHostRoom={() => mp.hostRoom()}
          onJoinRoom={mp.joinRoom}
          onLeaveRoom={mp.leaveRoom}
          onToggleFillWithAi={mp.toggleFillWithAi}
          onStartMultiplayerRace={mp.startMultiplayerRace}
        />
      )}

      {phase === 'levels' && (
        <LevelSelectOverlay
          selectedLevelId={selectedLevelId}
          progress={progress}
          onSelectLevel={setSelectedLevelId}
          onStartLevel={(lvlId) => {
            if (showroomMode === 'multiplayer' && mp.role === 'host') {
              setSelectedLevelId(lvlId);
              setPhase('garage');
              return;
            }
            startRaceForLevel(lvlId);
          }}
          onBackToGarage={() => setPhase('garage')}
        />
      )}

      {isRacingOrFinished && (
        <RaceHUD
          telemetry={telemetry}
          track={track}
          level={activeLevel}
          atmosphere={activeAtmosphere}
          envPreset={envPreset}
          vehicleType={activeVehicle.type}
          quality={quality}
          finished={phase === 'finished'}
          finalLapTimesMs={finalLapTimesMs}
          finalBestLapMs={finalBestLapMs}
          finalTotalTimeMs={finalTotalTimeMs}
          finalStandings={finalStandings}
          newlyUnlockedLevel={newlyUnlockedLevel}
          muted={muted}
          multiplayerInfo={
            isMultiplayerRace
              ? {
                  active: true,
                  role: mp.role,
                  roomCode: mp.roomCode,
                  countdownLabel,
                }
              : undefined
          }
          onSelectEnvPreset={setEnvPreset}
          onToggleQuality={handleToggleQuality}
          onToggleMute={handleToggleMute}
          onToggleCamera={() => setCameraToggleSignal((n) => n + 1)}
          onResetVehicle={() => setResetSignal((n) => n + 1)}
          onRestartRace={handleStartRace}
          onNextLevel={handleNextLevel}
          onBackToGarage={handleBackToGarage}
        />
      )}

      {launching && (
        <div
          className="pointer-events-none fixed inset-0 z-50 animate-launch-flash"
          style={{
            background:
              'radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(244,63,94,0.55) 45%, rgba(6,9,19,0.95) 100%)',
          }}
        />
      )}
    </div>
  );
}

export default App;
