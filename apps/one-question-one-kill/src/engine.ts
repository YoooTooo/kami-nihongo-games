import { GAME_CONFIG as C } from './config.js';

export type PlayerId = 'player' | 'cpu';

export type DuelPhase =
  | 'TITLE'
  | 'PRELOAD'
  | 'INTRO'
  | 'FACE_OFF'
  | 'QUESTION_OPEN'
  | 'RESOLVE'
  | 'ROUND_END'
  | 'RESULT';

export type AttackRank = 'S' | 'A' | 'B' | 'C' | 'D';
export type DefenseRank = 'DODGE' | 'JUST' | 'STRONG' | 'NORMAL' | 'FAILED' | 'BREAK' | null;

export type VerifiedAnswer = {
  playerId: PlayerId;
  choiceId: string;
  correct: boolean;
  responseTimeMs: number;
  timedOut?: boolean;
};

export type FighterState = {
  hp: number;
  shield: number;
  roundWins: number;
};

export type MatchState = {
  fighters: Record<PlayerId, FighterState>;
  round: number;
  finished: boolean;
  winner: PlayerId | null;
};

export type BattleResult = {
  resultId: string;
  attackerId: PlayerId | null;
  defenderId: PlayerId | null;
  attackRank: AttackRank | null;
  defenseRank: DefenseRank;
  attackType: 'none' | 'normal' | 'special';
  baseDamage: number;
  damageMultiplier: number;
  finalDamage: number;
  counterDamage: number;
  deltaMs: number | null;
  hpBefore: Record<PlayerId, number>;
  hpAfter: Record<PlayerId, number>;
  shieldBefore: Record<PlayerId, number>;
  shieldAfter: Record<PlayerId, number>;
  isSpecialAttack: boolean;
  isSpecialCounter: boolean;
  isKnockout: boolean;
  suddenDeathWin: boolean;
  tie: boolean;
};

export type ResolveBattleOptions = {
  resultId?: string;
  rankGraceMs?: number;
  defenseWindowMs?: number;
  suddenDeath?: boolean;
};

export function otherPlayer(id: PlayerId): PlayerId {
  return id === 'player' ? 'cpu' : 'player';
}

export function attackFor(elapsedMs: number): { rank: AttackRank; damage: number; label: string } {
  const safeMs = Math.max(0, elapsedMs);
  const item = C.attackRanks.find((x) => safeMs < x.underMs) ?? C.attackRanks[C.attackRanks.length - 1]!;
  return { rank: item.rank as AttackRank, damage: item.damage, label: item.label };
}

export function defenseFor(
  deltaMs: number,
  defenseWindowMs: number = C.defenseWindowMs,
): { rank: Exclude<DefenseRank, 'FAILED' | 'BREAK' | null>; multiplier: number; label: string } | null {
  if (!Number.isFinite(deltaMs) || deltaMs < 0 || deltaMs > defenseWindowMs) return null;
  const item = C.defenseRanks.find((x) => deltaMs < x.underMs);
  return item
    ? { rank: item.rank as Exclude<DefenseRank, 'FAILED' | 'BREAK' | null>, multiplier: item.multiplier, label: item.label }
    : null;
}

function isValidCorrectAnswer(answer: VerifiedAnswer | undefined): answer is VerifiedAnswer {
  return Boolean(
    answer
    && answer.correct
    && !answer.timedOut
    && Number.isFinite(answer.responseTimeMs)
    && answer.responseTimeMs >= 0,
  );
}

/**
 * Pure, deterministic combat resolver shared identically by CPU and Online 2P modes
 * across both Vocab and Grammar modes.
 *
 * - First valid correct answer attacks with rank S-D (based on responseTimeMs - rankGraceMs).
 * - Defender who answers correctly within the strictly finite defenseWindowMs (1,200ms)
 *   triggers DODGE / JUST / STRONG / NORMAL guard and gains +1 shield (max 4, carried across rounds).
 * - Wrong defender answer triggers BREAK (1.5x damage).
 * - No / late defender answer triggers FAILED (1.0x damage).
 * - Full 4 shields unleashes Special Attack (60 dmg) or Special Counter (0 taken, 30 counter dmg).
 * - Always resolves by verified reaction time (never packet arrival order).
 */
export function resolveBattle(
  fighters: Record<PlayerId, FighterState>,
  answers: Partial<Record<PlayerId, VerifiedAnswer>>,
  options?: ResolveBattleOptions,
): BattleResult {
  const resultId = options?.resultId ?? `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rankGraceMs = options?.rankGraceMs ?? 0;
  const defenseWindowMs = options?.defenseWindowMs ?? C.defenseWindowMs;
  const suddenDeath = Boolean(options?.suddenDeath);

  const hpBefore: Record<PlayerId, number> = {
    player: fighters.player.hp,
    cpu: fighters.cpu.hp,
  };
  const shieldBefore: Record<PlayerId, number> = {
    player: fighters.player.shield,
    cpu: fighters.cpu.shield,
  };

  const correct = (['player', 'cpu'] as const)
    .map((id) => answers[id])
    .filter(isValidCorrectAnswer)
    .sort((a, b) => a.responseTimeMs - b.responseTimeMs);

  const tie = Boolean(correct[0] && correct[1] && Math.abs(correct[1].responseTimeMs - correct[0].responseTimeMs) <= C.exactTieMs);
  if (!correct[0] || tie) {
    return emptyResult(resultId, hpBefore, shieldBefore, tie);
  }

  const first = correct[0];
  const attackerId = first.playerId;
  const defenderId = otherPlayer(attackerId);
  const defenderAnswer = answers[defenderId];

  const attack = attackFor(Math.max(0, first.responseTimeMs - rankGraceMs));
  const isSpecialAttack = shieldBefore[attackerId] >= C.maxShield;

  let defenseRank: DefenseRank = 'FAILED';
  let multiplier = 1;
  let deltaMs: number | null = null;

  const defenderCorrect = isValidCorrectAnswer(defenderAnswer);
  if (defenderCorrect) {
    deltaMs = Math.max(0, defenderAnswer.responseTimeMs - first.responseTimeMs);
  }
  const timelyDefense = Boolean(defenderCorrect && deltaMs !== null && deltaMs <= defenseWindowMs);

  if (defenderAnswer && !defenderAnswer.correct && !defenderAnswer.timedOut) {
    defenseRank = 'BREAK';
    multiplier = C.wrongAnswerMultiplier;
  } else if (timelyDefense && deltaMs !== null) {
    const defense = defenseFor(deltaMs, defenseWindowMs);
    if (defense) {
      defenseRank = defense.rank;
      multiplier = defense.multiplier;
    }
  }

  const isSpecialCounter = timelyDefense && shieldBefore[defenderId] >= C.maxShield;
  const baseDamage = isSpecialAttack ? C.specialDamage : attack.damage;
  const finalDamage = isSpecialCounter ? 0 : Math.round(baseDamage * multiplier);
  const counterDamage = isSpecialCounter ? C.counterDamage : 0;

  const hpAfter: Record<PlayerId, number> = { ...hpBefore };
  hpAfter[defenderId] = Math.max(0, hpAfter[defenderId] - finalDamage);
  hpAfter[attackerId] = Math.max(0, hpAfter[attackerId] - counterDamage);

  const shieldAfter: Record<PlayerId, number> = { ...shieldBefore };
  if (isSpecialAttack) shieldAfter[attackerId] = 0;
  if (isSpecialCounter) shieldAfter[defenderId] = 0;
  else if (timelyDefense) shieldAfter[defenderId] = Math.min(C.maxShield, shieldAfter[defenderId] + 1);

  const isKnockout = hpAfter.player === 0 || hpAfter.cpu === 0;
  // In Sudden Death, first decisive hit (or counter) wins immediately; pure DODGE/tie continues!
  const suddenDeathWin = suddenDeath && (finalDamage > 0 || counterDamage > 0);

  return {
    resultId,
    attackerId,
    defenderId,
    attackRank: attack.rank,
    defenseRank,
    attackType: isSpecialAttack ? 'special' : 'normal',
    baseDamage,
    damageMultiplier: multiplier,
    finalDamage,
    counterDamage,
    deltaMs,
    hpBefore,
    hpAfter,
    shieldBefore,
    shieldAfter,
    isSpecialAttack,
    isSpecialCounter,
    isKnockout,
    suddenDeathWin,
    tie: false,
  };
}

function emptyResult(
  resultId: string,
  hp: Record<PlayerId, number>,
  shield: Record<PlayerId, number>,
  tie: boolean,
): BattleResult {
  return {
    resultId,
    attackerId: null,
    defenderId: null,
    attackRank: null,
    defenseRank: null,
    attackType: 'none',
    baseDamage: 0,
    damageMultiplier: 0,
    finalDamage: 0,
    counterDamage: 0,
    deltaMs: tie ? 0 : null,
    hpBefore: { ...hp },
    hpAfter: { ...hp },
    shieldBefore: { ...shield },
    shieldAfter: { ...shield },
    isSpecialAttack: false,
    isSpecialCounter: false,
    isKnockout: false,
    suddenDeathWin: false,
    tie,
  };
}

export class MatchEngine {
  state: MatchState = this.initial();
  private appliedResultIds = new Set<string>();

  initial(): MatchState {
    return {
      fighters: {
        player: { hp: C.maxHp, shield: 0, roundWins: 0 },
        cpu: { hp: C.maxHp, shield: 0, roundWins: 0 },
      },
      round: 1,
      finished: false,
      winner: null,
    };
  }

  reset(): void {
    this.state = this.initial();
    this.appliedResultIds.clear();
  }

  hasAppliedResult(resultId: string): boolean {
    return this.appliedResultIds.has(resultId);
  }

  /**
   * Idempotently applies a resolved BattleResult.
   * Re-submitting the same resultId never reduces HP or awards a round twice.
   * Shields carry over across rounds (classic rule).
   */
  apply(result: BattleResult): boolean {
    if (this.state.finished) return false;
    if (result.resultId && this.appliedResultIds.has(result.resultId)) return false;
    if (result.resultId) this.appliedResultIds.add(result.resultId);

    for (const id of ['player', 'cpu'] as const) {
      this.state.fighters[id].hp = result.hpAfter[id];
      this.state.fighters[id].shield = result.shieldAfter[id];
    }

    if (result.suddenDeathWin) {
      const winner: PlayerId | null = result.isSpecialCounter ? result.defenderId : result.attackerId;
      if (winner) this.winRound(winner);
    } else if (result.isKnockout) {
      const winner: PlayerId = this.state.fighters.player.hp === 0 ? 'cpu' : 'player';
      this.winRound(winner);
    }
    return true;
  }

  /**
   * Called when the 60s round timer expires after resolving any in-flight question.
   * Returns the round winner, or null if HP is tied (entering Sudden Death).
   */
  timeUp(): PlayerId | null {
    if (this.state.finished) return this.state.winner;
    const { player, cpu } = this.state.fighters;
    if (player.hp === cpu.hp) return null;
    const winner: PlayerId = player.hp > cpu.hp ? 'player' : 'cpu';
    this.winRound(winner);
    return winner;
  }

  private winRound(winner: PlayerId): void {
    this.state.fighters[winner].roundWins += 1;
    if (this.state.fighters[winner].roundWins >= C.roundsToWin) {
      this.state.finished = true;
      this.state.winner = winner;
      return;
    }
    this.state.round += 1;
    for (const id of ['player', 'cpu'] as const) {
      this.state.fighters[id].hp = C.maxHp;
    }
  }
}
