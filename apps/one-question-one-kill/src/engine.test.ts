import { describe, expect, it } from 'vitest';
import { GAME_CONFIG as C } from './config.js';
import { MatchEngine, resolveCombat, type FighterState, type VerifiedAnswer } from './engine.js';

const fighters = (
  p: Partial<FighterState> = {},
  c: Partial<FighterState> = {},
): Record<'player' | 'cpu', FighterState> => ({
  player: { hp: C.maxHp, shield: 0, roundWins: 0, ...p },
  cpu: { hp: C.maxHp, shield: 0, roundWins: 0, ...c },
});

const ans = (
  playerId: 'player' | 'cpu',
  correct: boolean,
  responseTimeMs: number,
  choiceId = 'c1',
): VerifiedAnswer => ({
  playerId,
  choiceId,
  correct,
  responseTimeMs,
});

describe('v0.2 auto-defense & combat resolution boundaries', () => {
  const D = C.baseDamage; // 25
  const guardDamage = Math.round(D * C.guardDamageMultiplier); // 13
  const criticalDamage = Math.round(D * C.criticalDamageMultiplier); // 38

  it.each([
    [0, 'CLASH', 0],
    [50, 'CLASH', 0],
    [100, 'CLASH', 0],
    [101, 'GUARD', guardDamage],
    [200, 'GUARD', guardDamage],
    [300, 'GUARD', guardDamage],
    [301, 'ATTACK', D],
    [700, 'ATTACK', D],
  ] as const)('delta %dms => %s (%d dmg)', (delta, expectedOutcome, expectedDamage) => {
    const r = resolveCombat(fighters(), {
      player: ans('player', true, 700),
      cpu: ans('cpu', true, 700 + delta),
    });
    expect(r.outcome).toBe(expectedOutcome);
    expect(r.damage).toBe(expectedDamage);
    expect(r.deltaMs).toBe(delta);
    if (expectedOutcome === 'CLASH') {
      expect(r.attackerId).toBeNull();
      expect(r.defenderId).toBeNull();
      expect(r.hpAfter).toEqual({ player: 100, cpu: 100 });
    } else {
      expect(r.attackerId).toBe('player');
      expect(r.defenderId).toBe('cpu');
      expect(r.hpAfter.cpu).toBe(100 - expectedDamage);
      expect(r.hpAfter.player).toBe(100);
    }
  });

  it('triggers CRITICAL (1.5D) when one is correct and the other is wrong or times out (no double penalty)', () => {
    // Player wrong 400ms, CPU correct 1200ms -> CPU critical
    const r1 = resolveCombat(fighters(), {
      player: ans('player', false, 400),
      cpu: ans('cpu', true, 1200),
    });
    expect(r1.outcome).toBe('CRITICAL');
    expect(r1.attackerId).toBe('cpu');
    expect(r1.defenderId).toBe('player');
    expect(r1.damage).toBe(criticalDamage);
    expect(r1.hpAfter.player).toBe(100 - criticalDamage);

    // Player correct 1000ms, CPU timeout -> Player critical
    const r2 = resolveCombat(fighters(), {
      player: ans('player', true, 1000),
    });
    expect(r2.outcome).toBe('CRITICAL');
    expect(r2.attackerId).toBe('player');
    expect(r2.defenderId).toBe('cpu');
    expect(r2.damage).toBe(criticalDamage);
    expect(r2.hpAfter.cpu).toBe(100 - criticalDamage);
  });

  it('triggers NO_HIT (0 dmg) when both are wrong, both time out, or mixed wrong/timeout', () => {
    expect(resolveCombat(fighters(), {
      player: ans('player', false, 500),
      cpu: ans('cpu', false, 650),
    })).toMatchObject({ outcome: 'NO_HIT', damage: 0, hpAfter: { player: 100, cpu: 100 } });

    expect(resolveCombat(fighters(), {})).toMatchObject({
      outcome: 'NO_HIT',
      damage: 0,
      hpAfter: { player: 100, cpu: 100 },
    });

    expect(resolveCombat(fighters(), {
      player: ans('player', false, 800),
    })).toMatchObject({ outcome: 'NO_HIT', damage: 0, hpAfter: { player: 100, cpu: 100 } });
  });

  it('resolves by verified reaction time regardless of object insertion/arrival order', () => {
    // CPU answered faster (620ms) than Player (980ms), even if Player property came first
    const r = resolveCombat(fighters(), {
      player: ans('player', true, 980),
      cpu: ans('cpu', true, 620),
    });
    expect(r.outcome).toBe('ATTACK');
    expect(r.attackerId).toBe('cpu');
    expect(r.defenderId).toBe('player');
    expect(r.deltaMs).toBe(360);
    expect(r.damage).toBe(D);
  });

  it('never drops HP below 0 and does not grant legacy shields in standard mode', () => {
    expect(C.enableLegacyShieldsAndSpecials).toBe(false);
    const r = resolveCombat(fighters({}, { hp: 10 }), {
      player: ans('player', true, 600),
      cpu: ans('cpu', true, 800), // GUARD -> 13 dmg > 10 hp
    });
    expect(r.hpAfter.cpu).toBe(0);
    expect(r.isKnockout).toBe(true);
    expect(r.shieldAfter).toEqual({ player: 0, cpu: 0 });
  });
});

describe('MatchEngine round, sudden death, and idempotency', () => {
  it('applies each resultId at most once so retransmitted results never double-reduce HP', () => {
    const engine = new MatchEngine();
    const res = resolveCombat(engine.state.fighters, {
      player: ans('player', true, 500),
      cpu: ans('cpu', true, 1200),
    }, { resultId: 'res_q1' });

    expect(engine.apply(res)).toBe(true);
    expect(engine.state.fighters.cpu.hp).toBe(75);

    // Duplicate delivery with same resultId must be ignored
    expect(engine.apply(res)).toBe(false);
    expect(engine.state.fighters.cpu.hp).toBe(75);
  });

  it('advances rounds on KO and finishes match on two round wins', () => {
    const engine = new MatchEngine();
    engine.state.fighters.cpu.hp = 20;
    const ko1 = resolveCombat(engine.state.fighters, {
      player: ans('player', true, 500),
      cpu: ans('cpu', true, 1000),
    }, { resultId: 'res_ko1' });

    expect(engine.apply(ko1)).toBe(true);
    expect(engine.state.round).toBe(2);
    expect(engine.state.finished).toBe(false);
    expect(engine.state.fighters.player).toMatchObject({ hp: 100, roundWins: 1 });
    expect(engine.state.fighters.cpu).toMatchObject({ hp: 100, roundWins: 0 });

    engine.state.fighters.cpu.hp = 20;
    const ko2 = resolveCombat(engine.state.fighters, {
      player: ans('player', true, 500),
    }, { resultId: 'res_ko2' });

    expect(engine.apply(ko2)).toBe(true);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('player');
  });

  it('resolves 60s time-up by remaining HP and enters sudden death on equal HP', () => {
    const engine = new MatchEngine();
    engine.state.fighters.player.hp = 75;
    engine.state.fighters.cpu.hp = 62;
    expect(engine.timeUp()).toBe('player');
    expect(engine.state.fighters.player.roundWins).toBe(1);
    expect(engine.state.round).toBe(2);

    // Equal HP triggers sudden death (returns null)
    const tied = new MatchEngine();
    tied.state.fighters.player.hp = 50;
    tied.state.fighters.cpu.hp = 50;
    expect(tied.timeUp()).toBeNull();

    // In sudden death, CLASH and NO_HIT do NOT end the round
    const clashSd = resolveCombat(tied.state.fighters, {
      player: ans('player', true, 700),
      cpu: ans('cpu', true, 780),
    }, { resultId: 'sd_clash', suddenDeath: true });
    expect(clashSd.outcome).toBe('CLASH');
    expect(clashSd.suddenDeathWin).toBe(false);
    tied.apply(clashSd);
    expect(tied.state.fighters.player.roundWins).toBe(0);
    expect(tied.state.fighters.cpu.roundWins).toBe(0);

    const noHitSd = resolveCombat(tied.state.fighters, {}, { resultId: 'sd_miss', suddenDeath: true });
    expect(noHitSd.suddenDeathWin).toBe(false);
    tied.apply(noHitSd);
    expect(tied.state.fighters.player.roundWins).toBe(0);

    // First valid damage (>0, even GUARD) wins sudden death immediately!
    const guardSd = resolveCombat(tied.state.fighters, {
      player: ans('player', true, 900),
      cpu: ans('cpu', true, 700),
    }, { resultId: 'sd_guard', suddenDeath: true });
    expect(guardSd.outcome).toBe('GUARD');
    expect(guardSd.suddenDeathWin).toBe(true);
    tied.apply(guardSd);
    expect(tied.state.fighters.cpu.roundWins).toBe(1);
    expect(tied.state.round).toBe(2);
  });
});
