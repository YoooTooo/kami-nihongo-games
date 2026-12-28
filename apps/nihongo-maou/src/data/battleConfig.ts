import type { BattleConfig } from '../types.js';

export const DEFAULT_BATTLE_CONFIG: BattleConfig = {
  rulesVersion: 'v0.3.0',
  questionSetVersion: 'v0.2.0',
  logicTickMs: 50,
  initialEp: 15,
  maxEp: 50,
  atbRate: 6,
  normalAttackMultiplier: 0.8,
  guardMitigation: 0.5,
  shadowCloneMitigation: 0.5,
  atkUpMultiplier: 1.5,
  defDownMultiplier: 0.7,
  slowSpdMultiplier: 0.7,
  healBetweenWavesRatio: 0.2,
  feedbackDurationMs: 500,
  resolveDurationMs: 280,
  waveTransitionDurationMs: 750,
  questionReward: {
    n5BaseSec: 30,
    n4BaseSec: 45,
    minCorrectEp: 15,
    maxCorrectEp: 20,
    wrongEp: 5,
  },
  stateDurations: {
    atk_up: 3,
    def_down: 3,
    slow: 3,
  },
  partyCharacterIds: ['jelrinne', 'amaterasu', 'zora', 'kaisei'],
};

export const STORAGE_KEY_PREFIX = 'kami-nihongo-maou';
export const MAX_DELTA_CLAMP_MS = 250;
