export type CpuDifficulty = 'easy' | 'normal' | 'hard';
export type VocabLevel = 'N5' | 'N4' | 'N3';

export const GAME_CONFIG = {
  // Core match & round settings (preserved from existing spec)
  level: 'N5' as VocabLevel,
  maxHp: 100,
  roundsToWin: 2,
  roundTimeMs: 60_000,
  choiceCount: 4,

  // Standoff (FACE_OFF) & question timing (v0.2 spec §4, §11)
  faceOffMinMs: 1_500,
  faceOffMaxMs: 4_000,
  clashFaceOffMinMs: 300,
  clashFaceOffMaxMs: 600,
  answerLimitMs: 3_000,
  // Do not start a new question if less than this much round time remains
  minRoundTimeForQuestionMs: 3_000,

  // Prompt format mix (v0.2 spec §3.3, §11)
  textQuestionRatio: 0.7,
  imageQuestionRatio: 0.3,

  // Auto-defense & damage rules (v0.2 spec §5.1, §11)
  // Base damage D uses existing normal-attack baseline (25 against 100 max HP)
  baseDamage: 25,
  clashThresholdMs: 100, // <= 100ms -> CLASH (0 damage)
  guardThresholdMs: 300, // > 100ms and <= 300ms -> GUARD (0.5 * D)
  guardDamageMultiplier: 0.5,
  criticalDamageMultiplier: 1.5, // One correct, other wrong/timeout -> 1.5 * D

  // Legacy shield/special toggle (v0.2 spec §2, §5.3)
  // Disabled under standard v0.2 rules so shield stacks do not conflict with auto-defense.
  enableLegacyShieldsAndSpecials: false,
  maxShield: 4,
  specialDamage: 60,
  counterDamage: 30,

  // Animation timings (visual only; never alters combat calculation)
  animationMs: {
    battle: 900,
    clash: 520,
    noHit: 620,
    ko: 1_800,
    questionResult: 450,
    betweenRounds: 1_800,
    openFlash: 240,
    hitstopAttack: 70,
    hitstopCritical: 130,
  },

  // Online synchronization & anti-stall limits (v0.2 spec §8)
  online: {
    minClockSyncSamples: 3,
    clockSyncTimeoutMs: 1_500,
    minPrepareLeadMs: 420,
    clashPrepareLeadMs: 260,
    rescheduleSafetyMarginMs: 180,
    rescheduleAddMs: 550,
    maxReschedulesPerQuestion: 2,
    maxInvalidationsInRow: 3,
    minArrivalGraceMs: 120,
    maxArrivalGraceMs: 450,
    maxAllowedOpenDriftMs: 450,
    suspiciousFastThresholdMs: 140,
    clockToleranceMs: 120,
  },
} as const;

export type CpuDifficultyProfile = {
  accuracy: number;
  wrongRate: number;
  noAnswerRate: number;
  minAnswerMs: number;
  maxAnswerMs: number;
};

export const CPU_PROFILES: Record<CpuDifficulty, CpuDifficultyProfile> = {
  easy: {
    accuracy: 0.65,
    wrongRate: 0.2,
    noAnswerRate: 0.15,
    minAnswerMs: 1_150,
    maxAnswerMs: 2_750,
  },
  normal: {
    accuracy: 0.8,
    wrongRate: 0.13,
    noAnswerRate: 0.07,
    minAnswerMs: 780,
    maxAnswerMs: 2_250,
  },
  hard: {
    accuracy: 0.9,
    wrongRate: 0.07,
    noAnswerRate: 0.03,
    minAnswerMs: 520,
    maxAnswerMs: 1_650,
  },
};

export const DEFAULT_CPU_DIFFICULTY: CpuDifficulty = 'normal';
