export interface CareerProgress {
  unlockedLevel: number; // 1..10
  bestTimesMs: Record<number, number>; // levelId -> best total time ms
  bestPositions: Record<number, number>; // levelId -> best finish rank (1..8)
}

const STORAGE_KEY = 'apex_circuit_career_v2';

export function loadCareerProgress(): CareerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { unlockedLevel: 1, bestTimesMs: {}, bestPositions: {} };
    }
    const parsed = JSON.parse(raw) as Partial<CareerProgress>;
    return {
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number'
          ? Math.max(1, Math.min(10, parsed.unlockedLevel))
          : 1,
      bestTimesMs:
        parsed.bestTimesMs && typeof parsed.bestTimesMs === 'object' ? parsed.bestTimesMs : {},
      bestPositions:
        parsed.bestPositions && typeof parsed.bestPositions === 'object'
          ? parsed.bestPositions
          : {},
    };
  } catch {
    return { unlockedLevel: 1, bestTimesMs: {}, bestPositions: {} };
  }
}

export function isQualificationMet(levelId: number, finishPosition: number): boolean {
  if (levelId >= 10) return finishPosition === 1;
  return finishPosition <= 3;
}

export function saveLevelCompletion(
  levelId: number,
  totalTimeMs: number,
  finishPosition: number
): CareerProgress {
  const current = loadCareerProgress();
  const qualified = isQualificationMet(levelId, finishPosition);
  const nextUnlocked = qualified
    ? Math.max(current.unlockedLevel, Math.min(10, levelId + 1))
    : current.unlockedLevel;

  const prevBest = current.bestTimesMs[levelId];
  const nextBest = prevBest === undefined ? totalTimeMs : Math.min(prevBest, totalTimeMs);

  const prevPos = current.bestPositions[levelId];
  const nextPos = prevPos === undefined ? finishPosition : Math.min(prevPos, finishPosition);

  const updated: CareerProgress = {
    unlockedLevel: nextUnlocked,
    bestTimesMs: {
      ...current.bestTimesMs,
      [levelId]: nextBest,
    },
    bestPositions: {
      ...current.bestPositions,
      [levelId]: nextPos,
    },
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
  return updated;
}
