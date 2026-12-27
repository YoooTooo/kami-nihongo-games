import { safeStorage } from '@kami-nihongo/game-core';
import { GAME_CONFIG } from './config.js';
import type { GameModeId } from './data/types.js';

export interface AudioSettings {
  bgmMuted: boolean;
  seMuted: boolean;
  bgmVolume: number;
  seVolume: number;
}

export interface SaveData {
  schemaVersion: 1;
  bestByMode: Record<GameModeId, number>;
  maxComboByMode: Record<GameModeId, number>;
  maxComboOverall: number;
  playCount: number;
  playCountByMode: Record<GameModeId, number>;
  audio: AudioSettings;
}

/**
 * Independent, self-contained result payload produced at the end of each run.
 * Designed so future shared currency, pet growth, gacha, or account sync
 * features can consume it without coupling to the game engine.
 */
export interface WrongCatch {
  readonly prompt: string;
  readonly caught: string;
  readonly answer: string;
}

export interface GameRunResult {
  readonly mistakes: readonly WrongCatch[];
  readonly schemaVersion: 1;
  readonly gameId: 'kana-drop';
  readonly mode: GameModeId;
  readonly score: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly missedCorrectCount: number;
  readonly maxCombo: number;
  readonly durationSec: number;
  readonly difficultyReached: number;
  readonly endReason: 'time_up' | 'game_over';
  readonly completedAtIso: string;
}

export interface SaveCommitOutcome {
  readonly save: SaveData;
  readonly previousBest: number;
  readonly isNewBest: boolean;
  readonly isNewMaxCombo: boolean;
}

export function createDefaultSave(): SaveData {
  return {
    schemaVersion: 1,
    bestByMode: { hiragana: 0, katakana: 0, words: 0, kanji: 0 },
    maxComboByMode: { hiragana: 0, katakana: 0, words: 0, kanji: 0 },
    maxComboOverall: 0,
    playCount: 0,
    playCountByMode: { hiragana: 0, katakana: 0, words: 0, kanji: 0 },
    audio: {
      bgmMuted: false,
      seMuted: false,
      bgmVolume: GAME_CONFIG.defaultBgmVolume,
      seVolume: GAME_CONFIG.defaultSeVolume,
    },
  };
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function asVolume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

export function loadSaveData(storage = safeStorage()): SaveData {
  const defaults = createDefaultSave();
  const raw = storage.get(GAME_CONFIG.storageKey);
  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const modes: GameModeId[] = ['hiragana', 'katakana', 'words', 'kanji'];
    for (const mode of modes) {
      defaults.bestByMode[mode] = asNonNegativeInt(parsed.bestByMode?.[mode], 0);
      defaults.maxComboByMode[mode] = asNonNegativeInt(parsed.maxComboByMode?.[mode], 0);
      defaults.playCountByMode[mode] = asNonNegativeInt(parsed.playCountByMode?.[mode], 0);
    }
    defaults.maxComboOverall = Math.max(
      asNonNegativeInt(parsed.maxComboOverall, 0),
      ...modes.map((m) => defaults.maxComboByMode[m]),
    );
    defaults.playCount = Math.max(
      asNonNegativeInt(parsed.playCount, 0),
      modes.reduce((sum, m) => sum + defaults.playCountByMode[m], 0),
    );
    if (parsed.audio && typeof parsed.audio === 'object') {
      defaults.audio = {
        bgmMuted: Boolean(parsed.audio.bgmMuted),
        seMuted: Boolean(parsed.audio.seMuted),
        bgmVolume: asVolume(parsed.audio.bgmVolume, GAME_CONFIG.defaultBgmVolume),
        seVolume: asVolume(parsed.audio.seVolume, GAME_CONFIG.defaultSeVolume),
      };
    }
  } catch {
    return createDefaultSave();
  }
  return defaults;
}

export function writeSaveData(save: SaveData, storage = safeStorage()): void {
  storage.set(GAME_CONFIG.storageKey, JSON.stringify(save));
}

export function commitRunResult(
  result: GameRunResult,
  storage = safeStorage(),
): SaveCommitOutcome {
  const save = loadSaveData(storage);
  const mode = result.mode;
  const previousBest = save.bestByMode[mode];
  const isNewBest = result.score > 0 && result.score > previousBest;
  const isNewMaxCombo = result.maxCombo > 0 && result.maxCombo > save.maxComboByMode[mode];

  if (isNewBest) {
    save.bestByMode[mode] = result.score;
  }
  if (isNewMaxCombo) {
    save.maxComboByMode[mode] = result.maxCombo;
  }
  save.maxComboOverall = Math.max(save.maxComboOverall, result.maxCombo);
  save.playCount += 1;
  save.playCountByMode[mode] += 1;

  writeSaveData(save, storage);
  return { save, previousBest, isNewBest, isNewMaxCombo };
}

export function saveAudioSettings(
  audio: Partial<AudioSettings>,
  storage = safeStorage(),
): SaveData {
  const save = loadSaveData(storage);
  save.audio = {
    bgmMuted: audio.bgmMuted ?? save.audio.bgmMuted,
    seMuted: audio.seMuted ?? save.audio.seMuted,
    bgmVolume: asVolume(audio.bgmVolume, save.audio.bgmVolume),
    seVolume: asVolume(audio.seVolume, save.audio.seVolume),
  };
  writeSaveData(save, storage);
  return save;
}
