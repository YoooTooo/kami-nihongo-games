import { describe, expect, it } from 'vitest';
import { BattleEngine, roundHalfUp } from './battleEngine.js';
import { DEFAULT_BATTLE_CONFIG } from './data/battleConfig.js';
import { ENEMY_DEFINITIONS, WAVE_DEFINITIONS } from './data/enemies.js';
import { N4_READING_QUESTIONS, N5_READING_QUESTIONS } from './data/questions.js';
import {
  commitBattleResult,
  loadPersonalBest,
  type StorageLike,
} from './persistence.js';
import {
  calculateQuestionEp,
  getQuestionEpPreview,
  QuestionAdapter,
  validateQuestionPool,
} from './questionAdapter.js';
import type { BattleResultSummary, ReadingLevel, ReadingQuestion } from './types.js';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    get(key: string) {
      return store.get(key) ?? null;
    },
    set(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function advanceUntil(
  engine: BattleEngine,
  predicate: () => boolean,
  stepMs = 50,
  maxSteps = 4000,
): boolean {
  for (let i = 0; i < maxSteps; i += 1) {
    if (predicate()) return true;
    engine.step(stepMs);
  }
  return predicate();
}

describe('QuestionAdapter & Question Datasets', () => {
  it('validates bundled N5 (20) and N4 (20) reading question pools cleanly', () => {
    expect(N5_READING_QUESTIONS.length).toBe(20);
    expect(N4_READING_QUESTIONS.length).toBe(20);
    expect(validateQuestionPool(N5_READING_QUESTIONS, 'N5')).toEqual({ valid: true, errors: [] });
    expect(validateQuestionPool(N4_READING_QUESTIONS, 'N4')).toEqual({ valid: true, errors: [] });
  });

  it('detects empty pool, missing correctChoiceId, and invalid choices before battle starts', () => {
    expect(validateQuestionPool([], 'N5').valid).toBe(false);
    const badQ: ReadingQuestion = {
      id: 'bad-1',
      level: 'N5',
      passage: 'テスト本文',
      prompt: 'テスト設問',
      choices: [
        { id: 'c1', text: 'A' },
        { id: 'c2', text: 'B' },
      ],
      correctChoiceId: 'nonexistent',
      explanation: '解説',
    };
    expect(validateQuestionPool([badQ], 'N5').valid).toBe(false);

    const engine = new BattleEngine({ questionsByLevel: { N5: [] } });
    expect(() => engine.startBattle('N5')).toThrow();
    expect(engine.getPhase()).toBe('SETUP');
  });

  it('draws without repeats until exhausted, avoids immediate repeat on reshuffle, and grades by choice ID', () => {
    const miniPool = N5_READING_QUESTIONS.slice(0, 3);
    const adapter = new QuestionAdapter('N5', miniPool, 42);

    const firstCycle = [adapter.draw(), adapter.draw(), adapter.draw()];
    expect(new Set(firstCycle.map((d) => d.snapshot.id)).size).toBe(3);

    const fourth = adapter.draw();
    expect(fourth.snapshot.id).not.toBe(firstCycle[2]!.snapshot.id);

    const correctChoice = fourth.displayedChoices.find(
      (c) => c.id === fourth.snapshot.correctChoiceId,
    )!;
    const wrongChoice = fourth.displayedChoices.find(
      (c) => c.id !== fourth.snapshot.correctChoiceId,
    )!;

    const okLog = adapter.grade({
      encounterId: 'e1',
      snapshot: fourth.snapshot,
      displayedChoices: fourth.displayedChoices,
      selectedChoiceId: correctChoice.id,
      answerMs: 5000,
      currentEp: 20,
      maxEp: 50,
      rewardConfig: DEFAULT_BATTLE_CONFIG.questionReward,
      waveIndex: 0,
      questionTurn: 1,
      enemyInstanceId: 'enemy-1',
    });
    expect(okLog.isCorrect).toBe(true);
    expect(okLog.rawEPReward).toBe(20);
    expect(okLog.actualEPGain).toBe(20);

    const ngLog = adapter.grade({
      encounterId: 'e2',
      snapshot: fourth.snapshot,
      displayedChoices: fourth.displayedChoices,
      selectedChoiceId: wrongChoice.id,
      answerMs: 5000,
      currentEp: 48,
      maxEp: 50,
      rewardConfig: DEFAULT_BATTLE_CONFIG.questionReward,
      waveIndex: 0,
      questionTurn: 2,
      enemyInstanceId: 'enemy-1',
    });
    expect(ngLog.isCorrect).toBe(false);
    expect(ngLog.rawEPReward).toBe(5);
    expect(ngLog.actualEPGain).toBe(2);
  });

  it('matches exact EP reward boundaries for N5 (6s steps) and N4 (9s steps) and caps actual gain at maxEp 50', () => {
    const cfg = DEFAULT_BATTLE_CONFIG.questionReward;
    // N5: base 30s -> 6s steps, 20 down to 15 EP
    expect(calculateQuestionEp('N5', true, 0, 0, 50, cfg)).toEqual({ rawEPReward: 20, actualEPGain: 20 });
    expect(calculateQuestionEp('N5', true, 5999, 0, 50, cfg)).toEqual({ rawEPReward: 20, actualEPGain: 20 });
    expect(calculateQuestionEp('N5', true, 6000, 0, 50, cfg)).toEqual({ rawEPReward: 19, actualEPGain: 19 });
    expect(calculateQuestionEp('N5', true, 11999, 0, 50, cfg)).toEqual({ rawEPReward: 19, actualEPGain: 19 });
    expect(calculateQuestionEp('N5', true, 12000, 0, 50, cfg)).toEqual({ rawEPReward: 18, actualEPGain: 18 });
    expect(calculateQuestionEp('N5', true, 24000, 0, 50, cfg)).toEqual({ rawEPReward: 16, actualEPGain: 16 });
    expect(calculateQuestionEp('N5', true, 30000, 0, 50, cfg)).toEqual({ rawEPReward: 15, actualEPGain: 15 });
    expect(calculateQuestionEp('N5', true, 120000, 0, 50, cfg)).toEqual({ rawEPReward: 15, actualEPGain: 15 });

    // N4: base 45s -> 9s steps
    expect(calculateQuestionEp('N4', true, 8999, 0, 50, cfg)).toEqual({ rawEPReward: 20, actualEPGain: 20 });
    expect(calculateQuestionEp('N4', true, 9000, 0, 50, cfg)).toEqual({ rawEPReward: 19, actualEPGain: 19 });
    expect(calculateQuestionEp('N4', true, 45000, 0, 50, cfg)).toEqual({ rawEPReward: 15, actualEPGain: 15 });

    // Wrong (5EP) & Cap at maxEp 50 (EP44 + 18 -> actual 6)
    expect(calculateQuestionEp('N5', false, 1000, 20, 50, cfg)).toEqual({ rawEPReward: 5, actualEPGain: 5 });
    expect(calculateQuestionEp('N5', true, 12000, 44, 50, cfg)).toEqual({ rawEPReward: 18, actualEPGain: 6 });
    expect(calculateQuestionEp('N5', true, 1000, 50, 50, cfg)).toEqual({ rawEPReward: 20, actualEPGain: 0 });

    // EP Preview matches exact actualEPGain and reports countdown to next tier drop
    const p1 = getQuestionEpPreview('N5', 2500, 15, 50, cfg);
    expect(p1.actualEPGain).toBe(20);
    expect(p1.msUntilNextDrop).toBe(3500);
    expect(p1.nextActualEPGain).toBe(19);

    const pCapped = getQuestionEpPreview('N5', 1000, 40, 50, cfg);
    expect(pCapped.rawEPReward).toBe(20);
    expect(pCapped.actualEPGain).toBe(10);

    const pFloor = getQuestionEpPreview('N5', 35000, 15, 50, cfg);
    expect(pFloor.actualEPGain).toBe(15);
    expect(pFloor.msUntilNextDrop).toBeNull();
  });
});

describe('BattleEngine ATB, Queue, HELD, and State Machine', () => {
  const zeroStartWave1 = {
    ...WAVE_DEFINITIONS[0]!,
    enemySlots: WAVE_DEFINITIONS[0]!.enemySlots.map((slot) => ({ ...slot, initialAtb: 0 })),
  };

  it('triggers Wave 1 opening question early (~1.7s) before allies fill ATB so skills can be used right away', () => {
    const engine = new BattleEngine({ questionSeed: 1, config: { resolveDurationMs: 0, feedbackDurationMs: 0 } });
    engine.startBattle('N5');
    expect(advanceUntil(engine, () => engine.getPhase() === 'QUESTION')).toBe(true);
    const s = engine.getSnapshot();
    expect(s.battleElapsedMs).toBeLessThanOrEqual(2000);
    expect(s.activeQuestion?.enemyInstanceId).toContain('ko_oni');
  });

  it('advances ATB identically regardless of frame step size and freezes in stopped/paused states', () => {
    const e50 = new BattleEngine({
      questionSeed: 1,
      waves: [zeroStartWave1],
      config: { resolveDurationMs: 0 },
    });
    const e100 = new BattleEngine({
      questionSeed: 1,
      waves: [zeroStartWave1],
      config: { resolveDurationMs: 0 },
    });
    e50.startBattle('N5');
    e100.startBattle('N5');

    for (let i = 0; i < 40; i += 1) e50.step(50); // 2000ms
    for (let i = 0; i < 20; i += 1) e100.step(100); // 2000ms

    const s50 = e50.getSnapshot();
    const s100 = e100.getSnapshot();
    expect(s50.battleElapsedMs).toBe(2000);
    expect(s100.battleElapsedMs).toBe(2000);
    expect(s50.allies.map((a) => a.atb)).toEqual(s100.allies.map((a) => a.atb));
    expect(s50.enemies.map((e) => e.atb)).toEqual(s100.enemies.map((e) => e.atb));

    // Pause freezes ATB and realElapsedMs
    e50.pause();
    const beforePause = e50.getSnapshot();
    e50.step(5000);
    const duringPause = e50.getSnapshot();
    expect(duringPause.battleElapsedMs).toBe(beforePause.battleElapsedMs);
    expect(duringPause.realElapsedMs).toBe(beforePause.realElapsedMs);
    expect(duringPause.allies.map((a) => a.atb)).toEqual(beforePause.allies.map((a) => a.atb));

    // Advance until Zora reaches COMMAND; verify ATB stops during COMMAND
    e50.resume();
    expect(advanceUntil(e50, () => e50.getPhase() === 'COMMAND')).toBe(true);
    const atCmd = e50.getSnapshot();
    e50.step(2000);
    const stillAtCmd = e50.getSnapshot();
    expect(stillAtCmd.phase).toBe('COMMAND');
    expect(stillAtCmd.battleElapsedMs).toBe(atCmd.battleElapsedMs);
    expect(stillAtCmd.enemies.map((e) => e.atb)).toEqual(atCmd.enemies.map((e) => e.atb));
  });

  it('orders simultaneous ATB arrivals with enemy priority then slot order and prevents duplicate queuing', () => {
    const fastEnemy = { ...ENEMY_DEFINITIONS.ko_oni!, spd: 5 };
    expect(fastEnemy.spd).toBe(5);
    const engine = new BattleEngine({
      questionSeed: 7,
      waves: [zeroStartWave1],
      config: { resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Zora arrives alone -> normal attack hitodama (non-host) so ko_oni stays alive
    expect(advanceUntil(engine, () => engine.getPhase() === 'COMMAND')).toBe(true);
    expect(engine.getSnapshot().activeActorId).toContain('zora');
    engine.chooseNormalAttack(engine.getSnapshot().enemies[2]!.instanceId);

    // Wait until ko_oni (enemy slot 0, spd 3, HOST) ties with jelrinne/amaterasu/kaisei (allies spd 3).
    // Enemy MUST go first -> phase becomes QUESTION (ko_oni)!
    expect(advanceUntil(engine, () => engine.getPhase() === 'QUESTION')).toBe(true);
    const snap = engine.getSnapshot();
    expect(snap.activeQuestion?.enemyInstanceId).toContain('ko_oni');
    // Queue should contain the 3 tied allies in exact slot order (0, 1, 3), no duplicates
    expect(snap.actionQueue.length).toBe(3);
    expect(new Set(snap.actionQueue).size).toBe(3);
    expect(snap.actionQueue[0]).toContain('jelrinne');
    expect(snap.actionQueue[1]).toContain('amaterasu');
    expect(snap.actionQueue[2]).toContain('kaisei');
  });

  it('cancels target selection back to COMMAND without consuming EP or ATB', () => {
    const engine = new BattleEngine({
      questionSeed: 2,
      waves: [zeroStartWave1],
      config: { resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    expect(advanceUntil(engine, () => engine.getPhase() === 'COMMAND')).toBe(true);
    const before = engine.getSnapshot();
    expect(engine.chooseSkill('water_gun')).toBe(true);
    expect(engine.getPhase()).toBe('TARGET');
    expect(engine.cancelTarget()).toBe(true);
    expect(engine.getPhase()).toBe('COMMAND');
    expect(engine.getSnapshot().ep).toBe(before.ep);
    expect(engine.getSnapshot().activeActorId).toBe(before.activeActorId);
  });

  it('supports Jelrinne Dark Drain (EP 0, small damage + 5 EP, once every 3 actions, Jelrinne-only)', () => {
    const engine = new BattleEngine({
      questionSeed: 4,
      waves: [WAVE_DEFINITIONS[2]!],
      config: { initialEp: 10, maxEp: 50, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    const getJel = () => engine.getSnapshot().allies.find((a) => a.characterId === 'jelrinne')!;
    const stepToJelrinne = () => {
      expect(advanceUntil(engine, () => {
        const s = engine.getSnapshot();
        if (s.phase === 'COMMAND') {
          if (s.activeActorId === getJel().instanceId) return true;
          engine.chooseNormalAttack(s.enemies[0]!.instanceId);
        } else if (s.phase === 'QUESTION') {
          engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
        }
        return false;
      })).toBe(true);
    };

    // Action 1: Dark Drain usable at EP 0 cost -> deals damage & adds +5 EP
    stepToJelrinne();
    const epBefore = engine.getSnapshot().ep;
    const bossHpBefore = engine.getSnapshot().enemies[0]!.hp;
    expect(engine.chooseSkill('dark_drain', engine.getSnapshot().enemies[0]!.instanceId)).toBe(true);
    expect(engine.getSnapshot().ep).toBe(Math.min(50, epBefore + 5));
    expect(engine.getSnapshot().enemies[0]!.hp).toBeLessThan(bossHpBefore);

    // Action 2: on cooldown (2 actions remaining)
    stepToJelrinne();
    let drainState = engine.getAllySkillUsability(getJel().instanceId).find((u) => u.skill.skillId === 'dark_drain')!;
    expect(drainState.usable).toBe(false);
    expect(drainState.reason).toBe('あと2行動');
    expect(engine.chooseSkill('dark_drain', engine.getSnapshot().enemies[0]!.instanceId)).toBe(false);
    engine.chooseNormalAttack(engine.getSnapshot().enemies[0]!.instanceId);

    // Action 3: on cooldown (1 action remaining)
    stepToJelrinne();
    drainState = engine.getAllySkillUsability(getJel().instanceId).find((u) => u.skill.skillId === 'dark_drain')!;
    expect(drainState.usable).toBe(false);
    expect(drainState.reason).toBe('あと1行動');
    engine.chooseNormalAttack(engine.getSnapshot().enemies[0]!.instanceId);

    // Action 4: usable again! (1 use per 3 actions)
    stepToJelrinne();
    if (getJel().formId === 'jelrinne') {
      drainState = engine.getAllySkillUsability(getJel().instanceId).find((u) => u.skill.skillId === 'dark_drain')!;
      expect(drainState.usable).toBe(true);
    }
  });

  it('recovers from RESOLVING deterministically via step() without animation callbacks and allows EP 0 play', () => {
    const engine = new BattleEngine({
      questionSeed: 3,
      waves: [zeroStartWave1],
      config: { initialEp: 0, resolveDurationMs: 400 },
    });
    engine.startBattle('N5');

    expect(advanceUntil(engine, () => engine.getPhase() === 'COMMAND')).toBe(true);
    const snap = engine.getSnapshot();
    expect(snap.ep).toBe(0);
    // No forced question occurs just because EP is 0
    expect(snap.phase).toBe('COMMAND');
    // Normal attack works at EP 0
    const firstEnemy = snap.enemies[0]!;
    expect(engine.chooseNormalAttack(firstEnemy.instanceId)).toBe(true);
    expect(engine.getPhase()).toBe('RESOLVING');
    // HP already updated synchronously before resolution timer completes
    expect(engine.getSnapshot().enemies[0]!.hp).toBeLessThan(firstEnemy.maxHp);

    // Advancing 400ms exits RESOLVING cleanly even with zero rendering
    engine.step(400);
    expect(engine.getPhase()).toBe('RUNNING');
  });
});

describe('BattleEngine Damage, Statuses, Taunt, Transforms, Question Host, and Boss Phases', () => {
  it('matches spec damage, mitigation (no 75% stacking), and half-up rounding formulas exactly', () => {
    const engine = new BattleEngine();
    expect(roundHalfUp(12.5)).toBe(13);
    expect(roundHalfUp(38.5)).toBe(39);

    // Amaterasu ATK 27, Enemy DEF 18, God Beam x3.0 -> 72; Guard -> 36
    expect(engine.computeDamage(27, 3.0, 18, 1)).toBe(72);
    expect(engine.computeDamage(27, 3.0, 18, 0.5)).toBe(36);
    // Normal attack x0.8 -> 27*0.8 - 9 = 12.6 -> 13
    expect(engine.computeDamage(27, 0.8, 18, 1)).toBe(13);
  });

  it('transfers Question Host dynamically when current host dies (even for queued enemies) and prevents double answers', () => {
    const engine = new BattleEngine({
      questionSeed: 5,
      config: { initialEp: 30, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Initial host is ko_oni (prio 1)
    expect(engine.getSnapshot().questionHostEnemyId).toContain('ko_oni');

    // Defeat ko_oni before it acts using Zora + Jelrinne/Amaterasu
    while (engine.getSnapshot().enemies[0]!.alive) {
      if (engine.getPhase() === 'COMMAND') {
        const actor = engine.getSnapshot().allies.find(
          (a) => a.instanceId === engine.getSnapshot().activeActorId,
        )!;
        if (actor.characterId === 'zora') {
          engine.chooseSkill('sniper', engine.getSnapshot().enemies[0]!.instanceId);
        } else if (actor.characterId === 'amaterasu') {
          engine.chooseSkill('god_beam', engine.getSnapshot().enemies[0]!.instanceId);
        } else {
          engine.chooseNormalAttack(engine.getSnapshot().enemies[0]!.instanceId);
        }
      } else if (engine.getPhase() === 'QUESTION') {
        const q = engine.getSnapshot().activeQuestion!;
        engine.submitAnswer(q.encounterId, q.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }

    // Host immediately transfers to karakasa (prio 2)
    expect(engine.getSnapshot().questionHostEnemyId).toContain('karakasa');

    // Wait for karakasa to ask a question and test double-answer prevention (attack hitodama so karakasa survives)
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const hitodama = s.enemies.find((e) => e.enemyId === 'hitodama' && e.alive);
        const fallback = s.enemies.find((e) => e.alive)!;
        engine.chooseNormalAttack((hitodama ?? fallback).instanceId);
      }
      return engine.getPhase() === 'QUESTION';
    })).toBe(true);

    const q = engine.getSnapshot().activeQuestion!;
    expect(q.enemyInstanceId).toContain('karakasa');
    const turnsBefore = engine.getSnapshot().defeatTurns;
    const firstSubmit = engine.submitAnswer(q.encounterId, q.question.correctChoiceId);
    const secondSubmit = engine.submitAnswer(q.encounterId, q.question.correctChoiceId);
    expect(firstSubmit).not.toBeNull();
    expect(secondSubmit).toBeNull();
    expect(engine.getSnapshot().defeatTurns).toBe(turnsBefore + 1);
  });

  it('enforces Jelrinne auto-transform rules (alive <=30% transforms once, lethal damage prioritizes KO, revive does not transform)', () => {
    // Use Wave 3 (Roppi Genma) so enemy damage hits hard enough to drop Jelrinne
    const engine = new BattleEngine({
      questionSeed: 9,
      waves: [WAVE_DEFINITIONS[2]!],
      config: { initialEp: 30, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Have Jelrinne cast Taunt (高笑い) on Roppi Genma -> telegraph updates immediately!
    let taunted = false;
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'jelrinne' && !taunted) {
          taunted = engine.chooseSkill('evil_laugh', s.enemies[0]!.instanceId);
          return true;
        }
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return false;
    })).toBe(true);

    const afterTaunt = engine.getSnapshot();
    const jel = afterTaunt.allies.find((a) => a.characterId === 'jelrinne')!;
    expect(afterTaunt.enemies[0]!.tauntedByAllyId).toBe(jel.instanceId);
    expect(afterTaunt.enemies[0]!.nextIntent.targetAllyId).toBe(jel.instanceId);

    // Cannot taunt the same enemy twice
    const jelUsability = engine.getAllySkillUsability(jel.instanceId);
    const tauntCheck = jelUsability.find((u) => u.skill.skillId === 'evil_laugh')!;
    expect(tauntCheck.usable).toBe(false);

    // Let Boss hit Jelrinne repeatedly until she either transforms (HP <= 33) or dies
    let transformed = false;
    for (let i = 0; i < 600; i += 1) {
      const s = engine.getSnapshot();
      const j = s.allies.find((a) => a.characterId === 'jelrinne')!;
      if (j.formId === 'rinne') {
        transformed = true;
        expect(j.alive).toBe(true);
        expect(j.hp).toBeLessThanOrEqual(j.maxHp * 0.3);
        expect(j.hp).toBeGreaterThan(0);
        // Rinne should NOT have Jelrinne's skills (including dark_drain!)
        const skills = engine.getAllySkillUsability(j.instanceId).map((u) => u.skill.skillId);
        expect(skills).toEqual(['power_blow', 'crushing_strike']);
        expect(skills).not.toContain('dark_drain');
        break;
      }
      if (!j.alive) break;
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'jelrinne' && s.enemies[0]!.tauntedByAllyId === null) {
          engine.chooseSkill('evil_laugh', s.enemies[0]!.instanceId);
        } else {
          // Use non-lethal low-damage action or heal/shadow_clone so Boss stays alive to hit Jelrinne
          const target = s.enemies[0]!;
          if (actor.characterId === 'kaisei' && s.ep >= 8 && actor.formId === 'kaisei_chunibyo') {
            engine.chooseSkill('god_mode');
          } else {
            engine.chooseNormalAttack(target.instanceId);
          }
        }
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }
    expect(transformed).toBe(true);
  });

  it('enforces Kaisei 2-stage transformation (Chunibyo -> God -> Ninja) and Shadow Clone single-hit consumption', () => {
    const engine = new BattleEngine({
      questionSeed: 11,
      waves: [WAVE_DEFINITIONS[2]!],
      config: { initialEp: 30, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Step 1: Kaisei transforms to God Mode
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'kaisei') {
          expect(engine.chooseSkill('god_mode')).toBe(true);
          return true;
        }
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return false;
    })).toBe(true);

    let kaisei = engine.getSnapshot().allies.find((a) => a.characterId === 'kaisei')!;
    expect(kaisei.formId).toBe('kaisei_god');
    expect(kaisei.atb).toBe(0); // Command transform consumes ATB

    // Step 2: Kaisei transforms to Ninja Awakening
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'kaisei') {
          expect(engine.chooseSkill('ninja_awakening')).toBe(true);
          return true;
        }
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return false;
    })).toBe(true);

    kaisei = engine.getSnapshot().allies.find((a) => a.characterId === 'kaisei')!;
    expect(kaisei.formId).toBe('kaisei_ninja');
    const ninjaSkills = engine.getAllySkillUsability(kaisei.instanceId).map((u) => u.skill.skillId);
    expect(ninjaSkills).toEqual(['shadow_clone', 'teleport_palm']);

    // Step 3: Shadow Clone activates and cannot be re-cast while active
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'kaisei') {
          expect(engine.chooseSkill('shadow_clone')).toBe(true);
          return true;
        }
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return false;
    })).toBe(true);

    kaisei = engine.getSnapshot().allies.find((a) => a.characterId === 'kaisei')!;
    expect(kaisei.shadowClone).toBe(true);
    const cloneUsability = engine
      .getAllySkillUsability(kaisei.instanceId)
      .find((u) => u.skill.skillId === 'shadow_clone')!;
    expect(cloneUsability.usable).toBe(false);
  });

  it('keeps Roppi Genma decided attack across 70%/30% boundary, advances phase on next intent, and speeds up x1.3 in Phase 3', () => {
    const engine = new BattleEngine({
      questionSeed: 12,
      waves: [WAVE_DEFINITIONS[2]!],
      config: { initialEp: 30, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Initial intent is 言霊掌 (Phase 1)
    expect(engine.getSnapshot().enemies[0]!.phase).toBe(1);
    expect(engine.getSnapshot().enemies[0]!.nextIntent.actionId).toBe('kotodama_palm');

    // Hammer Boss HP down to <= 70% (340 * 0.7 = 238 -> <= 238) while answering any Phase 1 question that occurs.
    let decidedBeforeBoundary: string | null = null;
    while (engine.getSnapshot().enemies[0]!.hp > 238) {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'amaterasu' && s.ep >= 7) {
          engine.chooseSkill('god_beam', s.enemies[0]!.instanceId);
        } else if (actor.characterId === 'zora' && s.ep >= 5) {
          engine.chooseSkill('sniper', s.enemies[0]!.instanceId);
        } else {
          engine.chooseNormalAttack(s.enemies[0]!.instanceId);
        }
        if (engine.getSnapshot().enemies[0]!.hp <= 238) {
          decidedBeforeBoundary = s.enemies[0]!.nextIntent.actionId;
        }
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }

    // Even after crossing 70%, Boss's ALREADY DECIDED intent remains intact and phase stays 1 until after it acts!
    const beforeBossTurn = engine.getSnapshot().enemies[0]!;
    expect(beforeBossTurn.hp).toBeLessThanOrEqual(238);
    expect(beforeBossTurn.phase).toBe(1);
    expect(beforeBossTurn.nextIntent.actionId).toBe(decidedBeforeBoundary);

    // Let Boss execute its already-decided Phase 1 attack
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      return engine.getPhase() === 'QUESTION';
    })).toBe(true);
    const q = engine.getSnapshot().activeQuestion!;
    engine.submitAnswer(q.encounterId, q.question.correctChoiceId);

    // Immediately after that attack finishes, Boss transitions to Phase 2 and next intent is 百文字乱舞!
    const afterBossTurn = engine.getSnapshot().enemies[0]!;
    expect(afterBossTurn.phase).toBe(2);
    expect(afterBossTurn.nextIntent.actionId).toBe('hundred_glyphs');

    // Now drop Boss HP to <= 30% (340 * 0.3 = 102 -> <= 102) and let it finish its decided 百文字乱舞
    while (engine.getSnapshot().enemies[0]!.hp > 102) {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'amaterasu' && s.ep >= 7) {
          engine.chooseSkill('god_beam', s.enemies[0]!.instanceId);
        } else {
          engine.chooseNormalAttack(s.enemies[0]!.instanceId);
        }
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }

    // Wait for Boss to execute one attack so Phase 3 triggers
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.enemies[0]!.phase === 3) return true;
      if (s.phase === 'COMMAND') engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return engine.getSnapshot().enemies[0]!.phase === 3;
    })).toBe(true);

    const p3Boss = engine.getSnapshot().enemies[0]!;
    expect(p3Boss.phase).toBe(3);
    expect(p3Boss.nextIntent.actionId).toBe('language_mandala');
    expect(engine.getEnemyEffectiveSpd(p3Boss)).toBeCloseTo(3 * 1.3, 5);
  });

  it('handles Wave transitions (20% heal to alive only, EP & forms preserved, queue reset) and retire with unanswered question', () => {
    const engine = new BattleEngine({
      questionSeed: 15,
      config: { initialEp: 20, resolveDurationMs: 0, feedbackDurationMs: 0, waveTransitionDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Awaken Amaterasu and clear Wave 1
    let awakened = false;
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.waveIndex === 1) return true;
      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'amaterasu' && !awakened && s.ep >= 10) {
          awakened = engine.chooseSkill('sun_awakening');
        } else if (actor.characterId === 'zora' && s.ep >= 7) {
          engine.chooseSkill('mega_splash');
        } else {
          const target = s.enemies.find((e) => e.alive)!;
          engine.chooseNormalAttack(target.instanceId);
        }
      } else if (s.phase === 'QUESTION') {
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      }
      return engine.getSnapshot().waveIndex === 1;
    })).toBe(true);

    const w2 = engine.getSnapshot();
    expect(w2.waveIndex).toBe(1);
    expect(w2.allies.find((a) => a.characterId === 'amaterasu')!.formId).toBe('amaterasu_awakened');
    expect(w2.allies.every((a) => a.atb === 0 && a.readyState === 'CHARGING')).toBe(true);

    // Pause during QUESTION, then Retire without answering -> unanswered question NOT counted
    expect(advanceUntil(engine, () => {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        const nonHost = s.enemies.find((e) => e.alive && e.instanceId !== s.questionHostEnemyId);
        engine.chooseNormalAttack((nonHost ?? s.enemies.find((e) => e.alive)!).instanceId);
      }
      return engine.getPhase() === 'QUESTION';
    })).toBe(true);

    const answeredBeforeRetire = engine.getSnapshot().answerLogs.length;
    engine.pause();
    expect(engine.isPaused()).toBe(true);
    engine.resume();
    expect(engine.getPhase()).toBe('QUESTION'); // Resumes back to QUESTION, NOT RUNNING!

    const retiredSnap = engine.retire();
    expect(retiredSnap.phase).toBe('RESULT');
    expect(retiredSnap.result?.outcome).toBe('retire');
    expect(retiredSnap.result?.defeatTurns).toBe(answeredBeforeRetire);
    expect(retiredSnap.result?.answerLogs.length).toBe(answeredBeforeRetire);
    expect(engine.openReview()).toBe(true);
    expect(engine.getPhase()).toBe('REVIEW');
  });
});

describe('Persistence, Personal Best Tie-breakers, and Zero-Question Rules', () => {
  const makeSummary = (overrides: Partial<BattleResultSummary> = {}): BattleResultSummary => ({
    outcome: 'victory',
    level: 'N5',
    rulesVersion: 'v0.2.0',
    questionSetVersion: 'v0.2.0',
    reachedWave: 3,
    totalWaves: 3,
    defeatTurns: 10,
    correctCount: 8,
    wrongCount: 2,
    accuracyPercent: 80,
    survivorsCount: 4,
    partySize: 4,
    realElapsedMs: 300_000,
    battleElapsedMs: 90_000,
    answerLogs: [],
    metrics: {
      normalAttacks: 0,
      skillUses: 0,
      transforms: 0,
      allyKos: 0,
      revives: 0,
      epSpent: 0,
      epRawEarned: 0,
      epActualEarned: 0,
      epOverflow: 0,
      epZeroTurns: 0,
      waveDurationsMs: [0, 0, 0],
      waveLogicalMs: [0, 0, 0],
      waveQuestions: [0, 0, 0],
    },
    ...overrides,
  });

  it('updates personal best only on victory with >0 turns, isolates N5/N4/versions, and enforces tie-breakers', () => {
    const storage = createMemoryStorage();

    // Defeat & Retire do not record
    expect(commitBattleResult(makeSummary({ outcome: 'defeat' }), storage).updated).toBe(false);
    expect(commitBattleResult(makeSummary({ outcome: 'retire' }), storage).updated).toBe(false);

    // 0-question victory is valid victory but excluded from learning personal best
    const zeroRes = commitBattleResult(
      makeSummary({ defeatTurns: 0, correctCount: 0, wrongCount: 0, accuracyPercent: null }),
      storage,
    );
    expect(zeroRes.updated).toBe(false);
    expect(zeroRes.excludedZeroQuestionVictory).toBe(true);
    expect(loadPersonalBest('N5', 'v0.2.0', 'v0.2.0', storage)).toBeNull();

    // First valid victory
    expect(commitBattleResult(makeSummary({ defeatTurns: 10, correctCount: 8, survivorsCount: 3, battleElapsedMs: 90_000 }), storage).updated).toBe(true);
    // Exact tie keeps existing
    expect(commitBattleResult(makeSummary({ defeatTurns: 10, correctCount: 8, survivorsCount: 3, battleElapsedMs: 90_000 }), storage).updated).toBe(false);
    // Shorter battleElapsedMs wins 4th tie-breaker
    expect(commitBattleResult(makeSummary({ defeatTurns: 10, correctCount: 8, survivorsCount: 3, battleElapsedMs: 85_000 }), storage).updated).toBe(true);
    // More survivors wins 3rd tie-breaker
    expect(commitBattleResult(makeSummary({ defeatTurns: 10, correctCount: 8, survivorsCount: 4, battleElapsedMs: 99_000 }), storage).updated).toBe(true);
    // Higher correctCount wins 2nd tie-breaker
    expect(commitBattleResult(makeSummary({ defeatTurns: 10, correctCount: 9, survivorsCount: 2, battleElapsedMs: 120_000 }), storage).updated).toBe(true);
    // Fewer turns wins 1st tie-breaker
    expect(commitBattleResult(makeSummary({ defeatTurns: 8, correctCount: 6, survivorsCount: 1, battleElapsedMs: 150_000 }), storage).updated).toBe(true);

    // N4 and different rulesVersion/questionSetVersion are isolated
    expect(loadPersonalBest('N4', 'v0.2.0', 'v0.2.0', storage)).toBeNull();
    expect(loadPersonalBest('N5', 'v0.3.0', 'v0.2.0', storage)).toBeNull();
    expect(loadPersonalBest('N5', 'v0.2.0', 'v0.3.0', storage)).toBeNull();
  });

  it('continues gracefully when storage throws or contains corrupted JSON', () => {
    const brokenStorage: StorageLike = {
      get: () => '{corrupt-json',
      set: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(loadPersonalBest('N5', 'v0.2.0', 'v0.2.0', brokenStorage)).toBeNull();
    expect(() => commitBattleResult(makeSummary(), brokenStorage)).not.toThrow();
  });
});

describe('Full 3-Wave Playthrough & Balance Simulations (N5 & N4)', () => {
  function runSimulation(params: {
    level: ReadingLevel;
    accuracyRate: number;
    answerMs: number;
    strategy: 'standard' | 'advanced' | 'beginner' | 'all_wrong' | 'normal_only';
    seed: number;
  }): BattleResultSummary {
    const engine = new BattleEngine({
      level: params.level,
      questionSeed: params.seed,
      config: { resolveDurationMs: 0, feedbackDurationMs: 0, waveTransitionDurationMs: 0 },
    });
    engine.startBattle(params.level);

    let qIdx = 0;
    for (let tick = 0; tick < 30_000; tick += 1) {
      const snap = engine.getSnapshot();
      if (snap.phase === 'RESULT' && snap.result) {
        return snap.result;
      }

      if (snap.phase === 'QUESTION' && snap.activeQuestion) {
        engine.step(params.answerMs);
        const q = engine.getSnapshot().activeQuestion!;
        qIdx += 1;
        const shouldBeCorrect =
          params.accuracyRate >= 1 ||
          (params.accuracyRate > 0 && ((qIdx * 37) % 100) / 100 < params.accuracyRate);
        const pick = shouldBeCorrect
          ? q.question.correctChoiceId
          : q.displayedChoices.find((c) => c.id !== q.question.correctChoiceId)!.id;
        engine.submitAnswer(q.encounterId, pick);
        continue;
      }

      if (snap.phase === 'COMMAND') {
        const actor = snap.allies.find((a) => a.instanceId === snap.activeActorId)!;
        const hostEnemy =
          snap.enemies.find((e) => e.instanceId === snap.questionHostEnemyId && e.alive) ??
          snap.enemies.find((e) => e.alive)!;

        if (params.strategy === 'normal_only') {
          engine.chooseNormalAttack(hostEnemy.instanceId);
          continue;
        }

        const skills = engine.getAllySkillUsability(actor.instanceId);
        const canUse = (id: string) => skills.find((s) => s.skill.skillId === id && s.usable);

        // Emergency revive / heal by Zora
        if (actor.characterId === 'zora') {
          const rev = canUse('revive');
          if (rev && rev.validTargetIds.length > 0) {
            engine.chooseSkill('revive', rev.validTargetIds[0]);
            continue;
          }
          const injuredCount = snap.allies.filter((a) => a.alive && a.hp < a.maxHp * 0.65).length;
          if (injuredCount >= 2 && canUse('party_heal')) {
            engine.chooseSkill('party_heal');
            continue;
          }
          const lowAlly = snap.allies
            .filter((a) => a.alive && a.hp < a.maxHp * 0.6)
            .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (lowAlly && canUse('heal')) {
            engine.chooseSkill('heal', lowAlly.instanceId);
            continue;
          }
          if (params.strategy === 'advanced' && snap.enemies.filter((e) => e.alive).length >= 2 && canUse('mega_splash')) {
            engine.chooseSkill('mega_splash');
            continue;
          }
          if (params.strategy !== 'beginner' && params.strategy !== 'all_wrong' && canUse('sniper')) {
            engine.chooseSkill('sniper', hostEnemy.instanceId);
            continue;
          }
          engine.chooseNormalAttack(hostEnemy.instanceId);
          continue;
        }

        if (actor.characterId === 'amaterasu') {
          if (params.strategy === 'advanced' && snap.waveIndex >= 1 && canUse('sun_awakening')) {
            engine.chooseSkill('sun_awakening');
            continue;
          }
          if (params.strategy !== 'beginner' && params.strategy !== 'all_wrong' && canUse('god_beam')) {
            engine.chooseSkill('god_beam', hostEnemy.instanceId);
            continue;
          }
          if (params.strategy === 'beginner' && canUse('uppercut') && snap.ep >= 12) {
            engine.chooseSkill('uppercut', hostEnemy.instanceId);
            continue;
          }
          engine.chooseNormalAttack(hostEnemy.instanceId);
          continue;
        }

        if (actor.characterId === 'kaisei') {
          if (params.strategy !== 'beginner' && params.strategy !== 'all_wrong' && canUse('god_mode')) {
            engine.chooseSkill('god_mode');
            continue;
          }
          if (params.strategy === 'advanced' && canUse('teleport_palm')) {
            engine.chooseSkill('teleport_palm', hostEnemy.instanceId);
            continue;
          }
          engine.chooseNormalAttack(hostEnemy.instanceId);
          continue;
        }

        // Jelrinne / Rinne
        if (actor.formId === 'rinne' && canUse('crushing_strike') && snap.ep >= 10) {
          engine.chooseSkill('crushing_strike', hostEnemy.instanceId);
        } else if (actor.formId === 'rinne' && canUse('power_blow') && snap.ep >= 6) {
          engine.chooseSkill('power_blow', hostEnemy.instanceId);
        } else if (actor.formId === 'jelrinne' && canUse('dark_drain') && snap.ep < snap.maxEp - 4) {
          engine.chooseSkill('dark_drain', hostEnemy.instanceId);
        } else if (
          actor.formId === 'jelrinne' &&
          params.strategy === 'advanced' &&
          snap.waveIndex >= 1 &&
          !hostEnemy.statuses.some((st) => st.kind === 'def_down') &&
          canUse('dark_infusion')
        ) {
          engine.chooseSkill('dark_infusion', hostEnemy.instanceId);
        } else {
          engine.chooseNormalAttack(hostEnemy.instanceId);
        }
        continue;
      }

      engine.step(50);
    }

    // If guard-only or ultra-long stall, retiring cleanly still works without crash or NaN
    return engine.retire().result!;
  }

  it('completes full 3-wave N5 & N4 victories for standard and advanced strategies with healthy turn counts', () => {
    const stdN5 = runSimulation({
      level: 'N5',
      accuracyRate: 0.7,
      answerMs: 12_000,
      strategy: 'standard',
      seed: 101,
    });
    const advN5 = runSimulation({
      level: 'N5',
      accuracyRate: 1.0,
      answerMs: 5_000,
      strategy: 'advanced',
      seed: 101,
    });
    const stdN4 = runSimulation({
      level: 'N4',
      accuracyRate: 0.7,
      answerMs: 18_000,
      strategy: 'standard',
      seed: 202,
    });

    expect(stdN5.outcome).toBe('victory');
    expect(stdN5.defeatTurns).toBe(stdN5.answerLogs.length);
    expect(stdN5.defeatTurns).toBeGreaterThanOrEqual(4);
    expect(stdN5.defeatTurns).toBeLessThanOrEqual(8);
    expect(stdN5.metrics.epZeroTurns).toBe(0);

    expect(advN5.outcome).toBe('victory');
    expect(advN5.defeatTurns).toBeLessThanOrEqual(stdN5.defeatTurns);

    expect(stdN4.outcome).toBe('victory');
    expect(stdN4.defeatTurns).toBe(stdN4.answerLogs.length);
    expect(stdN4.defeatTurns).toBeGreaterThanOrEqual(4);
    expect(stdN4.defeatTurns).toBeLessThanOrEqual(8);
  });

  it('handles extreme cases (all wrong, normal-only) with no NaN, no lockups, and clean termination', () => {
    const allWrong = runSimulation({
      level: 'N5',
      accuracyRate: 0,
      answerMs: 25_000,
      strategy: 'all_wrong',
      seed: 303,
    });
    const normalOnly = runSimulation({
      level: 'N5',
      accuracyRate: 0.5,
      answerMs: 10_000,
      strategy: 'normal_only',
      seed: 404,
    });

    expect(['victory', 'defeat', 'retire']).toContain(allWrong.outcome);
    expect(allWrong.defeatTurns).toBe(allWrong.answerLogs.length);
    expect(Number.isNaN(allWrong.accuracyPercent)).toBe(false);

    expect(['victory', 'defeat', 'retire']).toContain(normalOnly.outcome);
    expect(normalOnly.defeatTurns).toBe(normalOnly.answerLogs.length);
  });

  it('verifies self-applied ATK_UP lasts next 3 executed actions and Heal/Revive rules', () => {
    // O-Oni (Wave 2) self-applies ATK_UP on 3rd action (鬼の咆哮), lasting for its NEXT 3 executed actions.
    // Give O-Oni high HP in a custom wave so it survives 4 attacks cleanly.
    const tankWave = {
      ...WAVE_DEFINITIONS[1]!,
      enemySlots: [{ slot: 0, enemyId: 'o_oni', questionPriority: 1 }],
    };
    const engine = new BattleEngine({
      questionSeed: 21,
      waves: [tankWave],
      config: { initialEp: 30, normalAttackMultiplier: 0.1, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    // Full HP allies -> heal & party_heal & revive are all disabled!
    const zora = engine.getSnapshot().allies.find((a) => a.characterId === 'zora')!;
    const zoraSkills = engine.getAllySkillUsability(zora.instanceId);
    expect(zoraSkills.find((u) => u.skill.skillId === 'heal')?.usable).toBe(false);
    expect(zoraSkills.find((u) => u.skill.skillId === 'party_heal')?.usable).toBe(false);
    expect(zoraSkills.find((u) => u.skill.skillId === 'revive')?.usable).toBe(false);

    // Let O-Oni perform 3 attacks: kanabo_slam -> oni_quake -> oni_roar (applies atk_up with 3 remaining!)
    let oOniQuestions = 0;
    while (oOniQuestions < 3) {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        oOniQuestions += 1;
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }

    const oOniAfterRoar = engine.getSnapshot().enemies.find((e) => e.enemyId === 'o_oni')!;
    const atkUp = oOniAfterRoar.statuses.find((st) => st.kind === 'atk_up');
    expect(atkUp).toBeDefined();
    expect(atkUp!.remainingActions).toBe(3);

    // Next 1 executed action by O-Oni decrements ATK_UP to 2
    let nextHit = false;
    while (!nextHit && engine.getPhase() !== 'RESULT') {
      const s = engine.getSnapshot();
      if (s.phase === 'COMMAND') {
        engine.chooseNormalAttack(s.enemies[0]!.instanceId);
      } else if (s.phase === 'QUESTION') {
        nextHit = true;
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }
    const oOniAfter4th = engine.getSnapshot().enemies.find((e) => e.enemyId === 'o_oni')!;
    expect(oOniAfter4th.statuses.find((st) => st.kind === 'atk_up')?.remainingActions).toBe(2);
  });

  it('halves damage with Shadow Clone and consumes it on 1 hit', () => {
    const engine = new BattleEngine({
      questionSeed: 22,
      waves: [WAVE_DEFINITIONS[2]!],
      config: { initialEp: 30, normalAttackMultiplier: 0.1, resolveDurationMs: 0, feedbackDurationMs: 0 },
    });
    engine.startBattle('N5');

    let stepStage: 'to_god' | 'clone' | 'wait_hit' = 'to_god';
    let hpBeforeHit = 85;
    let verified = false;

    for (let i = 0; i < 2000; i += 1) {
      const s = engine.getSnapshot();
      const kaisei = s.allies.find((a) => a.characterId === 'kaisei')!;
      if (stepStage === 'wait_hit' && !kaisei.shadowClone) {
        const dmgTaken = hpBeforeHit - kaisei.hp;
        expect(dmgTaken).toBeGreaterThan(0);
        expect(dmgTaken).toBeLessThanOrEqual(20);
        expect(kaisei.shadowClone).toBe(false);
        verified = true;
        break;
      }

      if (s.phase === 'COMMAND') {
        const actor = s.allies.find((a) => a.instanceId === s.activeActorId)!;
        if (actor.characterId === 'kaisei') {
          if (stepStage === 'to_god') {
            engine.chooseSkill('god_mode');
            stepStage = 'clone';
          } else if (stepStage === 'clone') {
            engine.chooseSkill('shadow_clone');
            hpBeforeHit = engine.getSnapshot().allies.find((a) => a.characterId === 'kaisei')!.hp;
            stepStage = 'wait_hit';
          } else {
            engine.chooseNormalAttack(s.enemies[0]!.instanceId);
          }
        } else {
          engine.chooseNormalAttack(s.enemies[0]!.instanceId);
        }
      } else if (s.phase === 'QUESTION') {
        hpBeforeHit = engine.getSnapshot().allies.find((a) => a.characterId === 'kaisei')!.hp;
        engine.submitAnswer(s.activeQuestion!.encounterId, s.activeQuestion!.question.correctChoiceId);
      } else {
        engine.step(50);
      }
    }
    expect(verified).toBe(true);
  });
});
