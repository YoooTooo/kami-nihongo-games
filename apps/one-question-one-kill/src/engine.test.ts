import { describe, expect, it } from 'vitest';
import { GAME_CONFIG as C } from './config.js';
import { attackFor, defenseFor, MatchEngine, resolveBattle, type FighterState, type VerifiedAnswer } from './engine.js';

const fighters = (
  p: Partial<FighterState> = {},
  c: Partial<FighterState> = {},
): Record<'player' | 'cpu', FighterState> => ({
  player: { hp: C.maxHp, shield: 0, roundWins: 0, ...p },
  cpu: { hp: C.maxHp, shield: 0, roundWins: 0, ...c },
});

const correct = (playerId: 'player' | 'cpu', responseTimeMs: number): VerifiedAnswer => ({
  playerId,
  choiceId: 'c1',
  correct: true,
  responseTimeMs,
});

const wrong = (playerId: 'player' | 'cpu', responseTimeMs: number): VerifiedAnswer => ({
  playerId,
  choiceId: 'c2',
  correct: false,
  responseTimeMs,
});

describe('attack ranks & strictly finite 1.2s defense window boundaries', () => {
  it.each([
    [999, 'S', 50],
    [1000, 'A', 35],
    [1999, 'A', 35],
    [2000, 'B', 25],
    [3499, 'B', 25],
    [3500, 'C', 15],
    [4999, 'C', 15],
    [5000, 'D', 10],
    [8000, 'D', 10],
  ] as const)('%dms => rank %s (%d dmg)', (ms, rank, damage) => {
    expect(attackFor(ms)).toMatchObject({ rank, damage });
  });

  it.each([
    [0, 'DODGE', 0],
    [199, 'DODGE', 0],
    [200, 'JUST', 0.2],
    [449, 'JUST', 0.2],
    [450, 'STRONG', 0.4],
    [799, 'STRONG', 0.4],
    [800, 'NORMAL', 0.7],
    [1200, 'NORMAL', 0.7],
  ] as const)('%dms delta => %s (x%s)', (ms, rank, multiplier) => {
    expect(defenseFor(ms)).toMatchObject({ rank, multiplier });
  });

  it('rejects defense strictly beyond the finite 1200ms window', () => {
    expect(defenseFor(1201)).toBeNull();
    expect(defenseFor(1500)).toBeNull();
    const r = resolveBattle(fighters(), {
      player: correct('player', 1000),
      cpu: correct('cpu', 2201), // 1201ms > 1200ms finite window -> FAILED!
    });
    expect(r.defenseRank).toBe('FAILED');
    expect(r.finalDamage).toBe(35);
    expect(r.shieldAfter.cpu).toBe(0);
  });
});

describe('classic battle resolution with shields, specials & counters', () => {
  it('applies normal first-correct attack and guard tiers + shield gain', () => {
    const r0 = resolveBattle(fighters(), { player: correct('player', 2500) });
    expect(r0).toMatchObject({ attackerId: 'player', attackRank: 'B', defenseRank: 'FAILED', finalDamage: 25 });
    expect(r0.hpAfter.cpu).toBe(75);

    for (const [delta, rank, dmg] of [
      [100, 'DODGE', 0],
      [300, 'JUST', 5],
      [600, 'STRONG', 10],
      [1000, 'NORMAL', 18],
    ] as const) {
      const r = resolveBattle(fighters(), {
        player: correct('player', 2000),
        cpu: correct('cpu', 2000 + delta),
      });
      expect(r.defenseRank).toBe(rank);
      expect(r.finalDamage).toBe(dmg);
      expect(r.shieldAfter.cpu).toBe(1);
    }
  });

  it('applies 1.5x Guard Break on wrong defender answer', () => {
    const r = resolveBattle(fighters(), {
      player: correct('player', 1500),
      cpu: wrong('cpu', 900),
    });
    expect(r.defenseRank).toBe('BREAK');
    expect(r.finalDamage).toBe(53);
  });

  it('resolves by verified reaction time regardless of object order', () => {
    const r = resolveBattle(fighters(), {
      player: correct('player', 1400),
      cpu: correct('cpu', 1050),
    });
    expect(r.attackerId).toBe('cpu');
    expect(r.defenderId).toBe('player');
    expect(r.defenseRank).toBe('JUST'); // 350ms delta
    expect(r.shieldAfter.player).toBe(1);
  });

  it('fires Special Attack and Special Counter at 4 shields and consumes stacks', () => {
    const special = resolveBattle(fighters({ shield: C.maxShield }), {
      player: correct('player', 1200),
    });
    expect(special).toMatchObject({ isSpecialAttack: true, baseDamage: 60, finalDamage: 60 });
    expect(special.shieldAfter.player).toBe(0);

    const counter = resolveBattle(fighters({ shield: 4 }, { shield: 4 }), {
      player: correct('player', 1000),
      cpu: correct('cpu', 1500), // 500ms <= 1200ms timely defense
    });
    expect(counter).toMatchObject({ isSpecialAttack: true, isSpecialCounter: true, finalDamage: 0, counterDamage: 30 });
    expect(counter.hpAfter).toEqual({ player: 70, cpu: 100 });
    expect(counter.shieldAfter).toEqual({ player: 0, cpu: 0 });
  });

  it('does nothing when both are wrong, absent, or exact tie', () => {
    expect(resolveBattle(fighters(), { player: wrong('player', 400) }).attackType).toBe('none');
    expect(resolveBattle(fighters(), {}).finalDamage).toBe(0);
    const tie = resolveBattle(fighters(), { player: correct('player', 900), cpu: correct('cpu', 900) });
    expect(tie.tie).toBe(true);
    expect(tie.hpAfter).toEqual({ player: 100, cpu: 100 });
  });
});

describe('MatchEngine round flow, shield carry-over, sudden death & idempotency', () => {
  it('never applies the same resultId twice', () => {
    const e = new MatchEngine();
    const res = resolveBattle(e.state.fighters, { player: correct('player', 2100) }, { resultId: 'r1' });
    expect(e.apply(res)).toBe(true);
    expect(e.state.fighters.cpu.hp).toBe(75);
    expect(e.apply(res)).toBe(false);
    expect(e.state.fighters.cpu.hp).toBe(75);
  });

  it('resets HP but carries shields across rounds and ends at 2 wins', () => {
    const e = new MatchEngine();
    e.state.fighters.player.shield = 2;
    e.state.fighters.cpu.hp = 10;
    e.state.fighters.cpu.shield = 3;
    const ko1 = resolveBattle(e.state.fighters, { player: correct('player', 500) }, { resultId: 'ko1' });
    e.apply(ko1);
    expect(e.state).toMatchObject({ round: 2, finished: false });
    expect(e.state.fighters.player).toMatchObject({ hp: 100, shield: 2, roundWins: 1 });
    expect(e.state.fighters.cpu).toMatchObject({ hp: 100, shield: 3, roundWins: 0 });

    e.state.fighters.cpu.hp = 10;
    const ko2 = resolveBattle(e.state.fighters, { player: correct('player', 500) }, { resultId: 'ko2' });
    e.apply(ko2);
    expect(e.state).toMatchObject({ finished: true, winner: 'player' });
  });

  it('resolves sudden death on first decisive hit or counter (continues on DODGE/tie)', () => {
    const e = new MatchEngine();
    expect(e.timeUp()).toBeNull();

    const dodged = resolveBattle(e.state.fighters, {
      player: correct('player', 800),
      cpu: correct('cpu', 900),
    }, { resultId: 'sd_dodge', suddenDeath: true });
    expect(dodged.defenseRank).toBe('DODGE');
    expect(dodged.suddenDeathWin).toBe(false);
    e.apply(dodged);
    expect(e.state.fighters.player.roundWins).toBe(0);

    const hit = resolveBattle(e.state.fighters, {
      player: correct('player', 800),
      cpu: correct('cpu', 1200),
    }, { resultId: 'sd_hit', suddenDeath: true });
    expect(hit.suddenDeathWin).toBe(true);
    e.apply(hit);
    expect(e.state.fighters.player.roundWins).toBe(1);
    expect(e.state.round).toBe(2);
  });
});
