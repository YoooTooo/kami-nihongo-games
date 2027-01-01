export type QuizMode = 'vocab' | 'grammar';
export type QuizLevel = 'N5' | 'N4' | 'N3';

export const GAME_CONFIG = {
  // Core match & round settings
  defaultMode: 'vocab' as QuizMode,
  defaultLevel: 'N5' as QuizLevel,
  maxHp: 100,
  roundsToWin: 2,
  roundTimeMs: 60_000,
  choiceCount: 4,

  // Standoff (FACE_OFF) & question timing
  faceOffMinMs: 1_000,
  faceOffMaxMs: 2_400,
  // First-answer time limit: snappy for single-word vocab, longer (+readingBonus) for grammar
  vocabFirstAnswerMs: 4_500,
  grammarFirstAnswerMs: 8_000,
  // Strictly finite defense window after the first correct answer
  defenseWindowMs: 1_200,
  exactTieMs: 0,
  // Do not start a new question if less than this much round time remains
  minRoundTimeForQuestionMs: 2_500,

  // Prompt format mix in Vocab mode
  textQuestionRatio: 0.7,
  imageQuestionRatio: 0.3,

  // Classic Attack Ranks (S-D) & Shield / Special / Counter
  maxShield: 4,
  wrongAnswerMultiplier: 1.5,
  specialDamage: 60,
  counterDamage: 30,
  attackRanks: [
    { rank: 'S', underMs: 1_000, damage: 50, label: '神速攻撃' },
    { rank: 'A', underMs: 2_000, damage: 35, label: '強攻撃' },
    { rank: 'B', underMs: 3_500, damage: 25, label: '通常攻撃' },
    { rank: 'C', underMs: 5_000, damage: 15, label: '弱攻撃' },
    { rank: 'D', underMs: 9_999_999, damage: 10, label: '最低威力攻撃' },
  ],
  // Finite 1,200ms defense window tiers (delta from first correct answer)
  defenseRanks: [
    { rank: 'DODGE', underMs: 200, multiplier: 0, label: '完全回避' },
    { rank: 'JUST', underMs: 450, multiplier: 0.2, label: 'ジャストガード' },
    { rank: 'STRONG', underMs: 800, multiplier: 0.4, label: '強ガード' },
    { rank: 'NORMAL', underMs: 1_201, multiplier: 0.7, label: '通常ガード' },
  ],

  // Animation timings (visual only; never alters combat calculation)
  animationMs: {
    battle: 950,
    noHit: 620,
    ko: 1_800,
    questionResult: 650,
    betweenRounds: 1_200,
    openFlash: 220,
    hitstopAttack: 60,
    hitstopSpecial: 120,
  },

  // Online synchronization & anti-stall limits
  online: {
    minClockSyncSamples: 3,
    clockSyncTimeoutMs: 1_500,
    minPrepareLeadMs: 380,
    rescheduleSafetyMarginMs: 160,
    rescheduleAddMs: 500,
    maxReschedulesPerQuestion: 2,
    maxInvalidationsInRow: 3,
    minArrivalGraceMs: 120,
    maxArrivalGraceMs: 400,
    maxAllowedOpenDriftMs: 500,
    suspiciousFastThresholdMs: 140,
    clockToleranceMs: 120,
  },
} as const;

export type CpuLevelProfile = {
  accuracy: number;
  wrongRate: number;
  noAnswerRate: number;
  minAnswerMs: number;
  maxAnswerMs: number;
};

// CPU pacing scales naturally with JLPT level (N5 -> N4 -> N3)
export const CPU_PROFILE_BY_LEVEL: Record<QuizLevel, CpuLevelProfile> = {
  N5: {
    accuracy: 0.75,
    wrongRate: 0.15,
    noAnswerRate: 0.1,
    minAnswerMs: 1_050,
    maxAnswerMs: 3_100,
  },
  N4: {
    accuracy: 0.82,
    wrongRate: 0.12,
    noAnswerRate: 0.06,
    minAnswerMs: 850,
    maxAnswerMs: 2_650,
  },
  N3: {
    accuracy: 0.88,
    wrongRate: 0.08,
    noAnswerRate: 0.04,
    minAnswerMs: 680,
    maxAnswerMs: 2_200,
  },
};
