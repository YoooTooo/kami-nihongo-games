import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, QuizRaceSimulation, normalizeScenario } from './index.js';

const V1_SCENARIO = {
  version: 1,
  seed: 20261202,
  winner: 'amaterasu',
  pattern: 'comeback',
  durationMs: 15000,
  title: 'Which kana wins?',
  answer: 'あ',
  stage: 1,
};

const runWithAudio = (scenario, step = 1000 / 30) => {
  const race = new QuizRaceSimulation(scenario);
  const audio = [...race.drainAudioEvents()];
  const phasesSeen = [race.getState().phase];
  let guard = 0;
  while (!race.finished && guard < 10000) {
    const s = race.step(step);
    audio.push(...race.drainAudioEvents());
    if (phasesSeen[phasesSeen.length - 1] !== s.phase) phasesSeen.push(s.phase);
    guard++;
  }
  return { state: race.getState(), audio, phasesSeen };
};

describe('QuizRaceSimulation v2 & v1 compatibility', () => {
  it('is 100% deterministic at fixed 30fps and across step sizes', () => {
    const a = runWithAudio(DEFAULT_SCENARIO, 1000 / 30);
    const b = runWithAudio(DEFAULT_SCENARIO, 1000 / 30);
    const c = runWithAudio(DEFAULT_SCENARIO, 1000 / 60);
    const d = runWithAudio(DEFAULT_SCENARIO, 100);

    expect(a.state).toEqual(b.state);
    expect(a.audio).toEqual(b.audio);
    expect(a.state.winner).toBe('zora');
    expect(c.state.winner).toBe('zora');
    expect(d.state.winner).toBe('zora');
    expect(a.state.racers.zora.progress).toBe(1);
    expect(c.state.racers.zora.progress).toBe(1);
    expect(a.state.eventLog).toEqual(c.state.eventLog);
    expect(a.state.eventLog).toEqual(d.state.eventLog);
  });

  it('transitions seamlessly through thinking -> countdown -> racing -> finish with audio timeline', () => {
    const scenario = {
      version: 2,
      seed: 'quiz-20261230:0',
      racers: ['zora', 'lux'],
      winner: 'zora',
      pattern: 'comeback',
      thinkingMs: 5000,
      countdownMs: 2000,
      durationMs: 15000,
      finishHoldMs: 1200,
      stage: 2,
      title: '銀行',
      answer: 'ぎんこう  VS  ぎんごう',
    };
    const { state, audio, phasesSeen } = runWithAudio(scenario, 1000 / 30);

    expect(phasesSeen).toEqual(['thinking', 'countdown', 'racing', 'finish']);
    expect(state.finished).toBe(true);
    expect(state.winner).toBe('zora');
    expect(state.timeMs).toBe(5000 + 2000 + 15000 + 1200);

    const thinkingStart = audio.find((e) => e.type === 'thinking_start');
    expect(thinkingStart).toEqual({ type: 'thinking_start', atMs: 0 });

    const countdowns = audio.filter((e) => e.type === 'countdown');
    expect(countdowns.map((e) => e.value)).toEqual([3, 2, 1]);
    expect(countdowns[0].atMs).toBe(5000);

    const goEvent = audio.find((e) => e.type === 'go');
    expect(goEvent).toEqual({ type: 'go', atMs: 7000 });

    const finishEvent = audio.find((e) => e.type === 'finish');
    expect(finishEvent).toEqual({ type: 'finish', racer: 'zora', atMs: 22000 });

    const bgmStop = audio.find((e) => e.type === 'bgm' && e.action === 'stop');
    expect(bgmStop?.atMs).toBe(23200);

    // Must emit jump, land, and hit events with valid racer IDs during racing
    const jumps = audio.filter((e) => e.type === 'jump');
    const lands = audio.filter((e) => e.type === 'land');
    const hits = audio.filter((e) => e.type === 'hit');
    expect(jumps.length).toBeGreaterThan(0);
    expect(lands.length).toBeGreaterThan(0);
    expect(hits.length).toBeGreaterThan(0);
    for (const ev of [...jumps, ...lands, ...hits]) {
      expect(['zora', 'lux']).toContain(ev.racer);
      expect(ev.atMs).toBeGreaterThanOrEqual(7000);
      expect(ev.atMs).toBeLessThanOrEqual(22000);
    }
  });

  it('skips thinking phase cleanly when thinkingMs is 0', () => {
    const { state, audio, phasesSeen } = runWithAudio(
      { ...DEFAULT_SCENARIO, thinkingMs: 0, countdownMs: 1800, durationMs: 8000, finishHoldMs: 1000 },
      1000 / 30
    );
    expect(phasesSeen).toEqual(['countdown', 'racing', 'finish']);
    expect(audio.find((e) => e.type === 'thinking_start')).toBeUndefined();
    expect(audio.find((e) => e.type === 'countdown' && e.value === 3)).toEqual({ type: 'countdown', value: 3, atMs: 0 });
    expect(audio.find((e) => e.type === 'go')).toEqual({ type: 'go', atMs: 1800 });
    expect(state.timeMs).toBe(10800);
  });

  it('holds finish phase for finishHoldMs before setting finished=true', () => {
    const race = new QuizRaceSimulation({
      ...DEFAULT_SCENARIO,
      thinkingMs: 0,
      countdownMs: 0,
      durationMs: 6000,
      finishHoldMs: 1200,
      winner: 'lux',
    });
    // Step right to goal crossing (6000ms)
    for (let i = 0; i < 180; i++) race.step(1000 / 30);
    const atGoal = race.getState();
    expect(atGoal.phase).toBe('finish');
    expect(atGoal.winner).toBe('lux');
    expect(atGoal.finished).toBe(false);

    // Step midway through finish hold (6600ms)
    for (let i = 0; i < 18; i++) race.step(1000 / 30);
    const midHold = race.getState();
    expect(midHold.phase).toBe('finish');
    expect(midHold.finished).toBe(false);

    // Step to end of finish hold (7200ms)
    for (let i = 0; i < 18; i++) race.step(1000 / 30);
    const done = race.getState();
    expect(done.phase).toBe('finish');
    expect(done.finished).toBe(true);
    expect(done.winner).toBe('lux');
  });

  it.each([
    ['escape', 'zora', 8000],
    ['comeback', 'lux', 15000],
    ['close', 'zora', 25000],
    ['comeback', 'zora', 12000],
  ])('always honors pattern=%s with winner=%s and durationMs=%i', (pattern, winner, durationMs) => {
    const { state } = runWithAudio({
      ...DEFAULT_SCENARIO,
      racers: ['zora', 'lux'],
      winner,
      pattern,
      durationMs,
      seed: `case-${pattern}-${winner}-${durationMs}`,
    });
    const loser = winner === 'zora' ? 'lux' : 'zora';
    expect(state.winner).toBe(winner);
    expect(state.racers[winner].progress).toBe(1);
    expect(state.racers[loser].progress).toBeLessThan(1);
    expect(state.obstacles.length).toBeGreaterThanOrEqual(4);
  });

  it('preserves v1 scenario backward compatibility (defaults racers to amaterasu/zora and 0 thinking/countdown/hold)', () => {
    const normalized = normalizeScenario(V1_SCENARIO);
    expect(normalized.racers).toEqual(['amaterasu', 'zora']);
    expect(normalized.thinkingMs).toBe(0);
    expect(normalized.countdownMs).toBe(0);
    expect(normalized.finishHoldMs).toBe(0);

    const { state } = runWithAudio(V1_SCENARIO, 1000 / 60);
    expect(state.winner).toBe('amaterasu');
    expect(state.timeMs).toBe(15000);
    expect(state.racers.amaterasu.progress).toBe(1);
    expect(state.racers.zora.progress).toBeLessThan(1);
  });

  it('triggers deterministic power-ups in v2 and supports powerUps=false or explicit cues', () => {
    const { state, audio } = runWithAudio(
      { ...DEFAULT_SCENARIO, racers: ['zora', 'lux'], winner: 'lux', pattern: 'comeback', stage: 3, powerUps: true },
      1000 / 30
    );
    const powerEvents = audio.filter((e) => e.type === 'powerup');
    expect(powerEvents.length).toBeGreaterThanOrEqual(2);
    expect(state.racers.zora.form).toBe('scooter');
    expect(state.racers.lux.form).toBe('super');
    expect(state.winner).toBe('lux');

    const disabled = runWithAudio({ ...DEFAULT_SCENARIO, powerUps: false }, 1000 / 30);
    expect(disabled.audio.filter((e) => e.type === 'powerup')).toHaveLength(0);
    expect(disabled.state.racers.zora.form).toBe('uniform');
    expect(disabled.state.racers.lux.form).toBe('lux');

    const custom = runWithAudio(
      {
        ...DEFAULT_SCENARIO,
        initialForms: { zora: 'sweatsuit' },
        powerUps: [
          { racer: 'zora', atRatio: 0.25, toForm: 'uniform' },
          { racer: 'zora', atRatio: 0.6, toForm: 'scooter' },
        ],
      },
      1000 / 30
    );
    expect(custom.audio.filter((e) => e.type === 'powerup').map((e) => e.toForm)).toEqual(['uniform', 'scooter']);
    expect(custom.state.racers.zora.form).toBe('scooter');
  });

  it('places depth duck obstacles such as torii gates alongside jump obstacles', () => {
    const { state } = runWithAudio(
      { ...DEFAULT_SCENARIO, stage: 1, durationMs: 15000, seed: 'quiz-shrine-torii:0' },
      1000 / 30
    );
    const toriis = state.obstacles.filter((o) => o.kind === 'torii' && o.obstacleType === 'duck');
    const groundObs = state.obstacles.filter((o) => o.obstacleType === 'jump');
    expect(toriis.length).toBeGreaterThanOrEqual(2);
    expect(groundObs.length).toBeGreaterThanOrEqual(4);
    expect(state.winner).toBe('zora');
  });

  it('rejects invalid scenarios', () => {
    expect(() => normalizeScenario({ ...DEFAULT_SCENARIO, winner: 'random' })).toThrow();
    expect(() => normalizeScenario({ ...DEFAULT_SCENARIO, racers: ['zora', 'lux'], winner: 'amaterasu' })).toThrow();
    expect(() => normalizeScenario({ ...DEFAULT_SCENARIO, racers: ['zora', 'zora'], winner: 'zora' })).toThrow();
    expect(() => normalizeScenario({ ...DEFAULT_SCENARIO, thinkingMs: -100 })).toThrow();
    expect(() => normalizeScenario({ ...DEFAULT_SCENARIO, durationMs: 500 })).toThrow();
  });
});
