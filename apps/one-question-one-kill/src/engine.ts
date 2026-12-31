import { GAME_CONFIG as C } from './config.js';

export type PlayerId = 'player' | 'cpu';

export type DuelPhase =
  | 'TITLE'
  | 'MATCH_READY'
  | 'PRELOAD'
  | 'INTRO'
  | 'FACE_OFF'
  | 'QUESTION_OPEN'
  | 'RESOLVE'
  | 'ROUND_END'
  | 'RESULT';

export type CombatOutcome = 'CLASH' | 'GUARD' | 'ATTACK' | 'CRITICAL' | 'NO_HIT';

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

export type CombatResult = {
  resultId: string;
  outcome: CombatOutcome;
  attackerId: PlayerId | null;
  defenderId: PlayerId | null;
  baseDamage: number;
  damageMultiplier: number;
  damage: number;
  deltaMs: number | null;
  hpBefore: Record<PlayerId, number>;
  hpAfter: Record<PlayerId, number>;
  shieldBefore: Record<PlayerId, number>;
  shieldAfter: Record<PlayerId, number>;
  isKnockout: boolean;
  suddenDeathWin: boolean;
};

export type ResolveCombatOptions = {
  resultId?: string;
  baseDamage?: number;
  clashThresholdMs?: number;
  guardThresholdMs?: number;
  guardMultiplier?: number;
  criticalMultiplier?: number;
  suddenDeath?: boolean;
};

export function otherPlayer(id: PlayerId): PlayerId {
  return id === 'player' ? 'cpu' : 'player';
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
 * Pure, deterministic combat resolver shared identically by CPU and Online 2P modes.
 *
 * Rules (v0.2 spec §5.1):
 * - Both correct, |tA - tB| <= 100ms          -> CLASH (0 damage)
 * - Both correct, 100ms < |tA - tB| <= 300ms  -> GUARD (0.5 * D to slower)
 * - Both correct, |tA - tB| > 300ms           -> ATTACK (D to slower)
 * - Exactly one correct (other wrong/timeout) -> CRITICAL (1.5 * D to loser)
 * - Both wrong / timeout / mixed              -> NO_HIT (0 damage)
 *
 * Always uses verified reaction times (never packet arrival order).
 * Never stacks legacy shields or double-penalizes wrong answers under standard rules.
 */
export function resolveCombat(
  fighters: Record<PlayerId, FighterState>,
  answers: Partial<Record<PlayerId, VerifiedAnswer>>,
  options?: ResolveCombatOptions,
): CombatResult {
  const resultId = options?.resultId ?? `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const baseDamage = options?.baseDamage ?? C.baseDamage;
  const clashThresholdMs = options?.clashThresholdMs ?? C.clashThresholdMs;
  const guardThresholdMs = options?.guardThresholdMs ?? C.guardThresholdMs;
  const guardMultiplier = options?.guardMultiplier ?? C.guardDamageMultiplier;
  const criticalMultiplier = options?.criticalMultiplier ?? C.criticalDamageMultiplier;
  const suddenDeath = Boolean(options?.suddenDeath);

  const hpBefore: Record<PlayerId, number> = {
    player: fighters.player.hp,
    cpu: fighters.cpu.hp,
  };
  const shieldBefore: Record<PlayerId, number> = {
    player: fighters.player.shield,
    cpu: fighters.cpu.shield,
  };

  const p = answers.player;
  const c = answers.cpu;
  const pCorrect = isValidCorrectAnswer(p);
  const cCorrect = isValidCorrectAnswer(c);

  // Neither player answered correctly
  if (!pCorrect && !cCorrect) {
    return {
      resultId,
      outcome: 'NO_HIT',
      attackerId: null,
      defenderId: null,
      baseDamage: 0,
      damageMultiplier: 0,
      damage: 0,
      deltaMs: null,
      hpBefore,
      hpAfter: { ...hpBefore },
      shieldBefore,
      shieldAfter: { ...shieldBefore },
      isKnockout: false,
      suddenDeathWin: false,
    };
  }

  let outcome: CombatOutcome;
  let attackerId: PlayerId | null;
  let defenderId: PlayerId | null;
  let damageMultiplier: number;
  let damage: number;
  let deltaMs: number | null = null;

  if (pCorrect && cCorrect) {
    deltaMs = Math.abs(p.responseTimeMs - c.responseTimeMs);
    if (deltaMs <= clashThresholdMs) {
      outcome = 'CLASH';
      attackerId = null;
      defenderId = null;
      damageMultiplier = 0;
      damage = 0;
    } else if (deltaMs <= guardThresholdMs) {
      outcome = 'GUARD';
      attackerId = p.responseTimeMs < c.responseTimeMs ? 'player' : 'cpu';
      defenderId = otherPlayer(attackerId);
      damageMultiplier = guardMultiplier;
      damage = Math.round(baseDamage * damageMultiplier);
    } else {
      outcome = 'ATTACK';
      attackerId = p.responseTimeMs < c.responseTimeMs ? 'player' : 'cpu';
      defenderId = otherPlayer(attackerId);
      damageMultiplier = 1;
      damage = Math.round(baseDamage);
    }
  } else {
    // Exactly one player answered correctly; the other was wrong or timed out
    outcome = 'CRITICAL';
    attackerId = pCorrect ? 'player' : 'cpu';
    defenderId = otherPlayer(attackerId);
    damageMultiplier = criticalMultiplier;
    damage = Math.round(baseDamage * damageMultiplier);
  }

  const hpAfter: Record<PlayerId, number> = { ...hpBefore };
  if (defenderId && damage > 0) {
    hpAfter[defenderId] = Math.max(0, hpAfter[defenderId] - damage);
  }

  const isKnockout = hpAfter.player === 0 || hpAfter.cpu === 0;
  const suddenDeathWin = suddenDeath && damage > 0 && attackerId !== null;

  return {
    resultId,
    outcome,
    attackerId,
    defenderId,
    baseDamage: damage > 0 ? baseDamage : 0,
    damageMultiplier,
    damage,
    deltaMs,
    hpBefore,
    hpAfter,
    shieldBefore,
    shieldAfter: { ...shieldBefore },
    isKnockout,
    suddenDeathWin,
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
   * Idempotently applies a resolved CombatResult.
   * Re-submitting the same resultId never reduces HP or awards a round twice.
   */
  apply(result: CombatResult): boolean {
    if (this.state.finished) return false;
    if (result.resultId && this.appliedResultIds.has(result.resultId)) return false;
    if (result.resultId) this.appliedResultIds.add(result.resultId);

    for (const id of ['player', 'cpu'] as const) {
      this.state.fighters[id].hp = result.hpAfter[id];
      this.state.fighters[id].shield = result.shieldAfter[id];
    }

    if (result.suddenDeathWin && result.attackerId) {
      this.winRound(result.attackerId);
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
      if (!C.enableLegacyShieldsAndSpecials) {
        this.state.fighters[id].shield = 0;
      }
    }
  }
}
