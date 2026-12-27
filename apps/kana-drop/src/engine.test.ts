import { describe, expect, it } from 'vitest';
import { GAME_CONFIG as C, getComboMultiplier, getDifficultyStage } from './config.js';
import { MODES, MODE_ORDER, type GameModeId } from './data/index.js';
import { KanaDropEngine, type EngineEvent } from './engine.js';
import { commitRunResult, createDefaultSave, loadSaveData, saveAudioSettings } from './storage.js';

const IDLE = { left: false, right: false } as const;

function advancePastCountdown(engine: KanaDropEngine): EngineEvent[] {
  const all: EngineEvent[] = [];
  for (let i = 0; i < 120; i++) {
    const events = engine.step(0.05, IDLE);
    all.push(...events);
    if (engine.getSnapshot().phase === 'PLAYING') break;
  }
  return all;
}

function stepToCatchObject(
  engine: KanaDropEngine,
  predicate: (obj: { isCorrect: boolean }) => boolean,
): EngineEvent[] {
  const events: EngineEvent[] = [];
  for (let i = 0; i < 400; i++) {
    const snap = engine.getSnapshot();
    const target = snap.objects.find(predicate);
    if (!target) {
      events.push(...engine.step(0.02, IDLE));
      continue;
    }
    const dx = target.x - snap.playerX;
    const input =
      Math.abs(dx) < 6 ? IDLE : dx > 0 ? { left: false, right: true } : { left: true, right: false };
    const tickEvents = engine.step(0.02, input);
    events.push(...tickEvents);
    if (
      tickEvents.some(
        (e) => e.type === 'catch_correct' || e.type === 'catch_wrong' || e.type === 'game_end',
      )
    ) {
      break;
    }
  }
  return events;
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get(key: string) {
      return map.get(key) ?? null;
    },
    set(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('KanaDropEngine core gameplay', () => {
  it('runs 3-2-1-START countdown before spawning objects and starting timer', () => {
    const engine = new KanaDropEngine('hiragana', 42);
    expect(engine.getSnapshot().phase).toBe('COUNTDOWN');
    expect(engine.getSnapshot().countdownLabel).toBe('3');
    expect(engine.getSnapshot().objects.length).toBe(0);

    const events = advancePastCountdown(engine);
    const labels = events
      .filter((e): e is Extract<EngineEvent, { type: 'countdown_step' }> => e.type === 'countdown_step')
      .map((e) => e.label);
    expect(labels).toEqual(['2', '1', 'START!']);
    expect(events.some((e) => e.type === 'game_start')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('PLAYING');
    expect(engine.getSnapshot().timeLeftSec).toBe(C.roundDurationSec);
    expect(engine.getSnapshot().objects.length).toBeGreaterThanOrEqual(3);
  });

  it('awards score, increments combo, and advances question on correct catch', () => {
    const engine = new KanaDropEngine('hiragana', 101);
    advancePastCountdown(engine);
    const firstQuestionId = engine.getSnapshot().currentQuestion?.id;

    const events = stepToCatchObject(engine, (o) => o.isCorrect);
    const catchEvent = events.find(
      (e): e is Extract<EngineEvent, { type: 'catch_correct' }> => e.type === 'catch_correct',
    );
    expect(catchEvent).toBeDefined();
    expect(catchEvent?.points).toBe(100);
    expect(catchEvent?.combo).toBe(1);

    const snap = engine.getSnapshot();
    expect(snap.score).toBe(100);
    expect(snap.combo).toBe(1);
    expect(snap.maxCombo).toBe(1);
    expect(snap.correctCount).toBe(1);
    expect(snap.lives).toBe(3);
    expect(snap.currentQuestion?.id).not.toBe(firstQuestionId);
  });

  it('reduces life and resets combo on wrong catch, ending at 0 lives', () => {
    const engine = new KanaDropEngine('hiragana', 77);
    advancePastCountdown(engine);

    // Build a 1-combo first
    stepToCatchObject(engine, (o) => o.isCorrect);
    expect(engine.getSnapshot().combo).toBe(1);

    // Wait for next wave to spawn
    for (let i = 0; i < 30 && engine.getSnapshot().objects.length === 0; i++) {
      engine.step(0.02, IDLE);
    }

    // Catch 3 wrong tiles across waves (respecting invulnerability timer)
    const mistakes = [];
    for (let guard = 0; guard < 1500 && engine.getSnapshot().phase === 'PLAYING'; guard++) {
      const snap = engine.getSnapshot();
      const wrong = snap.objects.find((o) => !o.isCorrect);
      if (wrong && snap.damageInvulnTimer <= 0) {
        const dx = wrong.x - snap.playerX;
        const input =
          Math.abs(dx) < 6 ? IDLE : dx > 0 ? { left: false, right: true } : { left: true, right: false };
        const evs = engine.step(0.02, input);
        if (evs.some((e) => e.type === 'catch_wrong')) {
          mistakes.unshift({
            prompt: snap.currentQuestion!.prompt,
            caught: evs.find(event => event.type === 'catch_wrong')!.text,
            answer: snap.currentQuestion!.answer,
          });
          expect(engine.getSnapshot().combo).toBe(0);
        }
      } else {
        engine.step(0.02, IDLE);
      }
    }

    expect(mistakes).toHaveLength(3);
    expect(engine.getRunResult()?.mistakes).toEqual(mistakes);
    const finalSnap = engine.getSnapshot();
    expect(finalSnap.lives).toBe(0);
    expect(finalSnap.phase).toBe('FINISHED');
    expect(finalSnap.endReason).toBe('game_over');
    expect(engine.getRunResult()?.endReason).toBe('game_over');
  });

  it('resets combo without losing life and respawns the SAME question when correct is missed', () => {
    const engine = new KanaDropEngine('hiragana', 303);
    advancePastCountdown(engine);

    // Get 1 correct first so combo is 1
    stepToCatchObject(engine, (o) => o.isCorrect);
    expect(engine.getSnapshot().combo).toBe(1);

    // Wait for next wave
    for (let i = 0; i < 30 && engine.getSnapshot().objects.length === 0; i++) {
      engine.step(0.02, IDLE);
    }
    const targetQuestion = engine.getSnapshot().currentQuestion!;

    // Actively dodge ALL objects so correct falls past the ground
    let sawMissCorrect = false;
    for (let i = 0; i < 400; i++) {
      const snap = engine.getSnapshot();
      const nearest = [...snap.objects].sort((a, b) => b.y - a.y)[0];
      const dodgeLeft = nearest ? nearest.x > C.worldWidth / 2 : true;
      const evs = engine.step(0.025, { left: dodgeLeft, right: !dodgeLeft });
      if (evs.some((e) => e.type === 'miss_correct')) {
        sawMissCorrect = true;
        break;
      }
    }

    expect(sawMissCorrect).toBe(true);
    const afterMiss = engine.getSnapshot();
    expect(afterMiss.combo).toBe(0);
    expect(afterMiss.lives).toBe(3);
    expect(afterMiss.missedCorrectCount).toBe(1);
    expect(afterMiss.currentQuestion?.id).toBe(targetQuestion.id);

    // Step forward slightly to confirm the SAME question's correct answer respawns
    for (let i = 0; i < 25; i++) {
      engine.step(0.02, IDLE);
    }
    const respawnSnap = engine.getSnapshot();
    expect(respawnSnap.currentQuestion?.id).toBe(targetQuestion.id);
    expect(respawnSnap.objects.some((o) => o.isCorrect && o.text === targetQuestion.answer)).toBe(true);
  });

  it('applies combo multipliers and triggers milestones at 3, 5, 10, and 20 combo', () => {
    expect(getComboMultiplier(0)).toBe(1);
    expect(getComboMultiplier(4)).toBe(1);
    expect(getComboMultiplier(5)).toBe(1.5);
    expect(getComboMultiplier(10)).toBe(2);
    expect(getComboMultiplier(20)).toBe(3);

    const engine = new KanaDropEngine('hiragana', 555);
    advancePastCountdown(engine);

    const hitThresholds: number[] = [];
    for (let catches = 0; catches < 20; catches++) {
      // Wait for wave to spawn
      for (let w = 0; w < 30 && engine.getSnapshot().objects.length === 0; w++) {
        engine.step(0.02, IDLE);
      }
      const evs = stepToCatchObject(engine, (o) => o.isCorrect);
      for (const e of evs) {
        if (e.type === 'combo_milestone') {
          hitThresholds.push(e.milestone.threshold);
        }
      }
    }

    expect(hitThresholds).toEqual([3, 5, 10, 20]);
    const snap = engine.getSnapshot();
    expect(snap.combo).toBe(20);
    expect(snap.playerSuperForm).toBe(true);
    // 4*100 + 5*150 + 10*200 + 1*300 = 400 + 750 + 2000 + 300 = 3450
    expect(snap.score).toBe(3450);
  });

  it('scales difficulty progressively by time or correct count', () => {
    const start = getDifficultyStage(0, 0);
    const mid = getDifficultyStage(26, 0);
    const highByCorrect = getDifficultyStage(5, 22);

    expect(start.level).toBe(1);
    expect(mid.level).toBeGreaterThan(start.level);
    expect(mid.fallSpeed).toBeGreaterThan(start.fallSpeed);
    expect(mid.objectCount).toBeGreaterThanOrEqual(start.objectCount);
    expect(mid.similarChance).toBeGreaterThan(start.similarChance);
    expect(highByCorrect.level).toBe(5);
  });

  it('ends cleanly with time_up when 60 seconds elapse', () => {
    const engine = new KanaDropEngine('hiragana', 888);
    advancePastCountdown(engine);

    let sawLateAnswer = false;
    // Continuously catch the correct tile for the full 60-second round
    for (let i = 0; i < 2000 && engine.getSnapshot().phase === 'PLAYING'; i++) {
      const snap = engine.getSnapshot();
      const target = snap.objects.find((o) => o.isCorrect);
      if (target && snap.difficultyLevel >= 4 && snap.objects.filter(obj => obj.y > target.y).length >= 2) {
        sawLateAnswer = true;
      }
      const dx = target ? target.x - snap.playerX : 0;
      const input =
        !target || Math.abs(dx) < 6
          ? IDLE
          : dx > 0
            ? { left: false, right: true }
            : { left: true, right: false };
      engine.step(0.04, input);
    }

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('FINISHED');
    expect(sawLateAnswer).toBe(true);
    expect(snap.timeLeftSec).toBe(0);
    expect(snap.endReason).toBe('time_up');
    expect(snap.correctCount).toBeGreaterThan(0);
    expect(engine.getRunResult()?.endReason).toBe('time_up');
    expect(engine.getRunResult()?.gameId).toBe('kana-drop');
  });

  it('pauses and resumes cleanly without advancing time or positions', () => {
    const engine = new KanaDropEngine('hiragana', 123);
    advancePastCountdown(engine);
    engine.step(0.05, { left: false, right: true });

    const beforePause = engine.getSnapshot();
    const firstObjY = beforePause.objects[0]!.y;

    expect(engine.pause()).toBe(true);
    expect(engine.getSnapshot().phase).toBe('PAUSED');

    // Step multiple times while paused
    for (let i = 0; i < 20; i++) {
      expect(engine.step(0.05, { left: true, right: false })).toEqual([]);
    }
    const whilePaused = engine.getSnapshot();
    expect(whilePaused.timeLeftSec).toBe(beforePause.timeLeftSec);
    expect(whilePaused.playerX).toBe(beforePause.playerX);
    expect(whilePaused.objects[0]!.y).toBe(firstObjY);

    expect(engine.resume()).toBe(true);
    expect(engine.getSnapshot().phase).toBe('PLAYING');
    engine.step(0.05, { left: true, right: false });
    expect(engine.getSnapshot().timeLeftSec).toBeLessThan(beforePause.timeLeftSec);
    expect(engine.getSnapshot().objects[0]!.y).toBeGreaterThan(firstObjY);
  });

  it('maintains frame-rate independent player movement and falling physics', () => {
    const engine60 = new KanaDropEngine('hiragana', 999);
    const engine30 = new KanaDropEngine('hiragana', 999);
    advancePastCountdown(engine60);
    advancePastCountdown(engine30);

    // Advance 0.6s using 36 steps of 1/60s vs 18 steps of 1/30s
    for (let i = 0; i < 36; i++) {
      engine60.step(1 / 60, { left: false, right: true });
    }
    for (let i = 0; i < 18; i++) {
      engine30.step(1 / 30, { left: false, right: true });
    }

    const s60 = engine60.getSnapshot();
    const s30 = engine30.getSnapshot();
    expect(s60.playerX).toBeCloseTo(s30.playerX, 4);
    expect(s60.timeLeftSec).toBeCloseTo(s30.timeLeftSec, 4);
    expect(s60.objects[0]!.y).toBeCloseTo(s30.objects[0]!.y, 4);
  });

  it('imposes no penalty when letting wrong tiles fall past the ground', () => {
    const engine = new KanaDropEngine('hiragana', 404);
    advancePastCountdown(engine);

    // Move to the correct tile's column once to earn 1 combo, then verify wrong tiles leaving ground cause no damage
    stepToCatchObject(engine, (o) => o.isCorrect);
    expect(engine.getSnapshot().combo).toBe(1);
    expect(engine.getSnapshot().lives).toBe(3);

    // Wait for next wave
    for (let i = 0; i < 30 && engine.getSnapshot().objects.length === 0; i++) {
      engine.step(0.02, IDLE);
    }

    // Track initial wrong tiles and keep player safely on the correct tile column while earlier wrong tiles pass
    const snapBefore = engine.getSnapshot();
    const initialLives = snapBefore.lives;
    const initialWrongCount = snapBefore.wrongCount;

    // Position player far from wrong tiles until at least one wrong tile exits past groundY
    const wrongTile = snapBefore.objects.find((o) => !o.isCorrect)!;
    const safeRight = wrongTile.x < C.worldWidth / 2;
    for (let i = 0; i < 300; i++) {
      const snap = engine.getSnapshot();
      const stillPresent = snap.objects.some((o) => o.id === wrongTile.id);
      if (!stillPresent) break;
      // Avoid touching any tile while waiting for wrongTile to exit
      const close = snap.objects.find((o) => Math.abs(o.x - snap.playerX) < 70 && o.y > 400);
      const goRight = close ? close.x < snap.playerX : safeRight;
      engine.step(0.02, { left: !goRight, right: goRight });
    }

    expect(engine.getSnapshot().lives).toBe(initialLives);
    expect(engine.getSnapshot().wrongCount).toBe(initialWrongCount);
  });

  it('keeps player within bounds and neutralizes simultaneous left+right input', () => {
    const engine = new KanaDropEngine('katakana', 606);
    advancePastCountdown(engine);

    const startX = engine.getSnapshot().playerX;
    engine.step(0.05, { left: true, right: true });
    expect(engine.getSnapshot().playerX).toBe(startX);

    // Push far left beyond playfield edge
    for (let i = 0; i < 60; i++) {
      engine.step(0.05, { left: true, right: false });
    }
    expect(engine.getSnapshot().playerX).toBe(C.playerMarginX);

    // Push far right beyond playfield edge
    for (let i = 0; i < 60; i++) {
      engine.step(0.05, { left: false, right: true });
    }
    expect(engine.getSnapshot().playerX).toBe(C.worldWidth - C.playerMarginX);
  });

  it('starts a completely clean state when retrying with a new engine instance', () => {
    const first = new KanaDropEngine('words', 111);
    advancePastCountdown(first);
    stepToCatchObject(first, (o) => o.isCorrect);
    expect(first.getSnapshot().score).toBeGreaterThan(0);

    const retry = new KanaDropEngine('words', 222);
    const snap = retry.getSnapshot();
    expect(snap.phase).toBe('COUNTDOWN');
    expect(snap.score).toBe(0);
    expect(snap.combo).toBe(0);
    expect(snap.maxCombo).toBe(0);
    expect(snap.lives).toBe(C.initialLives);
    expect(snap.timeLeftSec).toBe(C.roundDurationSec);
    expect(snap.correctCount).toBe(0);
    expect(snap.wrongCount).toBe(0);
    expect(snap.objects.length).toBe(0);
  });

  it('guarantees every spawned correct tile is physically reachable and non-overlapping across all modes', () => {
    for (const mode of MODE_ORDER) {
      const engine = new KanaDropEngine(mode, 2026);
      advancePastCountdown(engine);

      for (let wave = 0; wave < 25 && engine.getSnapshot().phase === 'PLAYING'; wave++) {
        // Wait for wave objects
        for (let w = 0; w < 30 && engine.getSnapshot().objects.length === 0; w++) {
          engine.step(0.02, IDLE);
        }
        const snap = engine.getSnapshot();
        const correct = snap.objects.find((o) => o.isCorrect);
        expect(correct).toBeDefined();
        expect(correct!.text).toBe(snap.currentQuestion!.answer);

        // Early levels keep the answer near the front.
        const leadingY = Math.max(...snap.objects.map((o) => o.y));
        if (snap.difficultyLevel < 4) {
          expect(leadingY - correct!.y).toBeLessThanOrEqual(25);
          expect(correct!.y).toBeGreaterThanOrEqual(-70);
        }

        // Verify horizontal distance is strictly reachable before it reaches catch Y
        const timeToReachCatchY = (C.playerY - correct!.y) / correct!.vy;
        const maxPlayerTravel = C.playerSpeed * timeToReachCatchY;
        const distRequired = Math.abs(correct!.x - snap.playerX);
        expect(distRequired).toBeLessThan(maxPlayerTravel);

        // Verify unique text labels inside the wave (no duplicate answers!)
        const texts = snap.objects.map((o) => o.text);
        expect(new Set(texts).size).toBe(texts.length);

        // Catch it to advance to higher difficulties & move player to varied positions
        stepToCatchObject(engine, (o) => o.isCorrect);
      }
    }
  });
});

describe('Mode datasets & localStorage persistence', () => {
  it('validates all 4 mode datasets have clean non-empty prompts, answers, and distractors', () => {
    expect(MODES.hiragana.questions.length).toBe(46);
    expect(MODES.katakana.questions.length).toBe(46);
    expect(MODES.words.questions.length).toBeGreaterThanOrEqual(30);
    expect(MODES.kanji.questions.length).toBeGreaterThanOrEqual(30);

    for (const modeId of MODE_ORDER) {
      const mode = MODES[modeId];
      const ids = new Set<string>();
      for (const q of mode.questions) {
        expect(ids.has(q.id)).toBe(false);
        ids.add(q.id);
        expect(q.prompt.trim().length).toBeGreaterThan(0);
        expect(q.answer.trim().length).toBeGreaterThan(0);
        expect(q.confusables.includes(q.answer)).toBe(false);
      }
    }
  });

  it('persists per-mode best scores, max combo, play counts, and audio settings', () => {
    const storage = createMemoryStorage();
    expect(loadSaveData(storage)).toEqual(createDefaultSave());

    const commit1 = commitRunResult(
      {
        schemaVersion: 1,
        gameId: 'kana-drop',
        mode: 'hiragana',
        score: 1200,
        correctCount: 10,
        mistakes: [],
        wrongCount: 1,
        missedCorrectCount: 0,
        maxCombo: 7,
        durationSec: 60,
        difficultyReached: 4,
        endReason: 'time_up',
        completedAtIso: '2026-12-27T00:00:00.000Z',
      },
      storage,
    );

    expect(commit1.isNewBest).toBe(true);
    expect(commit1.save.bestByMode.hiragana).toBe(1200);
    expect(commit1.save.bestByMode.katakana).toBe(0);
    expect(commit1.save.maxComboOverall).toBe(7);
    expect(commit1.save.playCount).toBe(1);

    // Lower score does not overwrite best, still increments playCount
    const commit2 = commitRunResult(
      {
        schemaVersion: 1,
        gameId: 'kana-drop',
        mode: 'hiragana',
        score: 800,
        correctCount: 8,
        mistakes: [],
        wrongCount: 3,
        missedCorrectCount: 1,
        maxCombo: 4,
        durationSec: 42,
        difficultyReached: 3,
        endReason: 'game_over',
        completedAtIso: '2026-12-27T00:05:00.000Z',
      },
      storage,
    );
    expect(commit2.isNewBest).toBe(false);
    expect(commit2.save.bestByMode.hiragana).toBe(1200);
    expect(commit2.save.playCount).toBe(2);

    // Audio settings persist independently
    const afterAudio = saveAudioSettings({ bgmMuted: true, seVolume: 0.7 }, storage);
    expect(afterAudio.audio.bgmMuted).toBe(true);
    expect(afterAudio.audio.seVolume).toBe(0.7);
    expect(loadSaveData(storage).bestByMode.hiragana).toBe(1200);

    // Separate mode high score tracked independently
    const modes: GameModeId[] = ['katakana', 'words', 'kanji'];
    for (const m of modes) {
      const c = commitRunResult(
        {
          schemaVersion: 1,
          gameId: 'kana-drop',
          mode: m,
          score: 500,
          correctCount: 5,
          mistakes: [],
          wrongCount: 0,
          missedCorrectCount: 0,
          maxCombo: 5,
          durationSec: 60,
          difficultyReached: 2,
          endReason: 'time_up',
          completedAtIso: '2026-12-27T00:10:00.000Z',
        },
        storage,
      );
      expect(c.save.bestByMode[m]).toBe(500);
    }
    expect(loadSaveData(storage).playCount).toBe(5);
  });
});
