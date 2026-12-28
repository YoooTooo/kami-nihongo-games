import { safeStorage } from '@kami-nihongo/game-core';
import { STORAGE_KEY_PREFIX } from './data/battleConfig.js';
import type { BattleResultSummary, PersonalBestRecord, ReadingLevel } from './types.js';

export interface StorageLike {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface UserPreferences {
  readonly tutorialSeen: boolean;
  readonly enemyOnLeft: boolean;
  readonly bgmMuted: boolean;
  readonly seMuted: boolean;
}

export interface PersonalBestCommitOutcome {
  readonly updated: boolean;
  readonly excludedZeroQuestionVictory: boolean;
  readonly best: PersonalBestRecord | null;
  readonly previousBest: PersonalBestRecord | null;
}

const PREFS_KEY = `${STORAGE_KEY_PREFIX}:prefs:v1`;

export function makeBestStorageKey(
  level: ReadingLevel,
  rulesVersion: string,
  questionSetVersion: string,
): string {
  return `${STORAGE_KEY_PREFIX}:best:${level}:${rulesVersion}:${questionSetVersion}`;
}

export function isBetterPersonalBest(
  candidate: PersonalBestRecord,
  existing: PersonalBestRecord | null,
): boolean {
  if (!existing) return true;
  if (candidate.defeatTurns !== existing.defeatTurns) {
    return candidate.defeatTurns < existing.defeatTurns;
  }
  if (candidate.correctCount !== existing.correctCount) {
    return candidate.correctCount > existing.correctCount;
  }
  if (candidate.survivorsCount !== existing.survivorsCount) {
    return candidate.survivorsCount > existing.survivorsCount;
  }
  if (candidate.battleElapsedMs !== existing.battleElapsedMs) {
    return candidate.battleElapsedMs < existing.battleElapsedMs;
  }
  // Exact tie keeps existing record.
  return false;
}

function isValidRecord(value: unknown): value is PersonalBestRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<PersonalBestRecord>;
  return (
    (r.level === 'N5' || r.level === 'N4') &&
    typeof r.rulesVersion === 'string' &&
    typeof r.questionSetVersion === 'string' &&
    typeof r.defeatTurns === 'number' &&
    Number.isFinite(r.defeatTurns) &&
    r.defeatTurns > 0 &&
    typeof r.correctCount === 'number' &&
    Number.isFinite(r.correctCount) &&
    r.correctCount >= 0 &&
    typeof r.survivorsCount === 'number' &&
    Number.isFinite(r.survivorsCount) &&
    r.survivorsCount >= 0 &&
    typeof r.battleElapsedMs === 'number' &&
    Number.isFinite(r.battleElapsedMs) &&
    r.battleElapsedMs >= 0 &&
    typeof r.realElapsedMs === 'number' &&
    Number.isFinite(r.realElapsedMs) &&
    r.realElapsedMs >= 0
  );
}

export function loadPersonalBest(
  level: ReadingLevel,
  rulesVersion: string,
  questionSetVersion: string,
  storage: StorageLike = safeStorage(),
): PersonalBestRecord | null {
  try {
    const raw = storage.get(makeBestStorageKey(level, rulesVersion, questionSetVersion));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function commitBattleResult(
  result: BattleResultSummary,
  storage: StorageLike = safeStorage(),
): PersonalBestCommitOutcome {
  const previousBest = loadPersonalBest(
    result.level,
    result.rulesVersion,
    result.questionSetVersion,
    storage,
  );

  // Only victories update personal best.
  if (result.outcome !== 'victory') {
    return {
      updated: false,
      excludedZeroQuestionVictory: false,
      best: previousBest,
      previousBest,
    };
  }

  // Spec §10: 0-question victories are valid victories, but excluded from learning personal best.
  if (result.defeatTurns <= 0) {
    return {
      updated: false,
      excludedZeroQuestionVictory: true,
      best: previousBest,
      previousBest,
    };
  }

  const candidate: PersonalBestRecord = {
    level: result.level,
    rulesVersion: result.rulesVersion,
    questionSetVersion: result.questionSetVersion,
    defeatTurns: result.defeatTurns,
    correctCount: result.correctCount,
    survivorsCount: result.survivorsCount,
    battleElapsedMs: result.battleElapsedMs,
    realElapsedMs: result.realElapsedMs,
    recordedAtIso: new Date().toISOString(),
  };

  if (!isBetterPersonalBest(candidate, previousBest)) {
    return {
      updated: false,
      excludedZeroQuestionVictory: false,
      best: previousBest,
      previousBest,
    };
  }

  try {
    storage.set(
      makeBestStorageKey(result.level, result.rulesVersion, result.questionSetVersion),
      JSON.stringify(candidate),
    );
  } catch {
    // Storage failures must not interrupt gameplay.
  }

  return {
    updated: true,
    excludedZeroQuestionVictory: false,
    best: candidate,
    previousBest,
  };
}

const DEFAULT_PREFS: UserPreferences = {
  tutorialSeen: false,
  enemyOnLeft: true,
  bgmMuted: false,
  seMuted: false,
};

export function loadUserPreferences(storage: StorageLike = safeStorage()): UserPreferences {
  try {
    const raw = storage.get(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      tutorialSeen: Boolean(parsed.tutorialSeen),
      enemyOnLeft: parsed.enemyOnLeft !== undefined ? Boolean(parsed.enemyOnLeft) : true,
      bgmMuted: Boolean(parsed.bgmMuted),
      seMuted: Boolean(parsed.seMuted),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveUserPreferences(
  patch: Partial<UserPreferences>,
  storage: StorageLike = safeStorage(),
): UserPreferences {
  const current = loadUserPreferences(storage);
  const next: UserPreferences = { ...current, ...patch };
  try {
    storage.set(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors.
  }
  return next;
}
