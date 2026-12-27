import type { GameModeId } from './data/types.js';

export interface DifficultyStage {
  readonly level: number;
  readonly minElapsedSec: number;
  readonly minCorrect: number;
  readonly fallSpeed: number; // logical px / sec
  readonly objectCount: number;
  readonly similarChance: number; // 0..1 chance to pull from visually-similar confusables
  readonly staggerSec: number; // vertical release spacing between objects in a wave
}

export interface ComboMilestone {
  readonly threshold: number;
  readonly multiplier: number;
  readonly label: string;
  readonly tier: 'small' | 'multiplier' | 'flashy' | 'special';
}

export const GAME_CONFIG = {
  gameId: 'kana-drop' as const,
  brandName: 'KAMI × NIHONGO',
  gameTitle: 'KANA DROP',
  gamesHubUrl: 'https://kamixnihongo.com/',
  runnerUrl: '../../index.html',
  storageKey: 'kami.kana-drop.v1.save',

  // Logical playfield dimensions (scaled smoothly to any screen size)
  worldWidth: 480,
  worldHeight: 640,
  groundY: 586,
  playerY: 536,
  playerRadiusX: 34,
  playerRadiusY: 42,
  playerSpeed: 420, // logical px / sec
  playerMarginX: 40,

  // Catch hitbox tuning (fair & generous for correct, tight for wrong)
  correctCatchRadiusX: 46,
  correctCatchRadiusY: 46,
  wrongCatchRadiusX: 30,
  wrongCatchRadiusY: 32,
  damageInvulnSec: 0.5,

  // Falling object geometry
  objectSpawnY: -36,
  objectMarginX: 46,
  objectWidthKana: 68,
  objectWidthWord: 98,
  objectHeight: 66,
  minHorizontalGapKana: 80,
  minHorizontalGapWord: 106,

  // Reachability safety margin so the correct object is ALWAYS catchable
  reachReactionMarginSec: 0.32,
  reachSafetyFactor: 0.72,
  maxFallSpeedFactor: 1.02, // gentle variance so wrong tiles never far outrace the answer

  // Core game parameters
  roundDurationSec: 60,
  initialLives: 3,
  basePoints: 100,
  countdownStepSec: 0.72,
  countdownGoSec: 0.5,
  nextWaveDelaySec: 0.25,
  respawnAfterMissDelaySec: 0.18,
  maxDeltaSec: 0.05,

  // Combo & score multiplier curve
  comboMilestones: [
    { threshold: 3, multiplier: 1.0, label: '3 COMBO!', tier: 'small' },
    { threshold: 5, multiplier: 1.5, label: '5 COMBO! x1.5', tier: 'multiplier' },
    { threshold: 10, multiplier: 2.0, label: '10 COMBO! FEVER!', tier: 'flashy' },
    { threshold: 20, multiplier: 3.0, label: '20 COMBO! SUPER!', tier: 'special' },
  ] as readonly ComboMilestone[],

  // Progressive difficulty tiers (advances by time OR correct answers)
  difficultyStages: [
    {
      level: 1,
      minElapsedSec: 0,
      minCorrect: 0,
      fallSpeed: 155,
      objectCount: 3,
      similarChance: 0.25,
      staggerSec: 0.07,
    },
    {
      level: 2,
      minElapsedSec: 12,
      minCorrect: 4,
      fallSpeed: 185,
      objectCount: 3,
      similarChance: 0.45,
      staggerSec: 0.065,
    },
    {
      level: 3,
      minElapsedSec: 25,
      minCorrect: 9,
      fallSpeed: 215,
      objectCount: 4,
      similarChance: 0.65,
      staggerSec: 0.06,
    },
    {
      level: 4,
      minElapsedSec: 38,
      minCorrect: 15,
      fallSpeed: 245,
      objectCount: 4,
      similarChance: 0.82,
      staggerSec: 0.055,
    },
    {
      level: 5,
      minElapsedSec: 49,
      minCorrect: 22,
      fallSpeed: 272,
      objectCount: 5,
      similarChance: 0.95,
      staggerSec: 0.05,
    },
  ] as readonly DifficultyStage[],

  // Per-mode background art (existing optimized WebP assets, lazy loaded)
  modeBackgrounds: {
    hiragana: '1.webp',
    katakana: '2.webp',
    words: '6.webp',
    kanji: '8.webp',
  } as Record<GameModeId, string>,

  // Audio defaults
  defaultBgmVolume: 0.14,
  defaultSeVolume: 0.55,
} as const;

export function getComboMultiplier(combo: number): number {
  let mult = 1;
  for (const milestone of GAME_CONFIG.comboMilestones) {
    if (combo >= milestone.threshold) {
      mult = milestone.multiplier;
    }
  }
  return mult;
}

export function getComboMilestoneHit(combo: number): ComboMilestone | null {
  for (const milestone of GAME_CONFIG.comboMilestones) {
    if (combo === milestone.threshold) {
      return milestone;
    }
  }
  return null;
}

export function getDifficultyStage(elapsedSec: number, correctCount: number): DifficultyStage {
  const stages = GAME_CONFIG.difficultyStages;
  let current = stages[0]!;
  for (const stage of stages) {
    if (elapsedSec >= stage.minElapsedSec || correctCount >= stage.minCorrect) {
      current = stage;
    }
  }
  return current;
}
