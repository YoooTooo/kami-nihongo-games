import {
  DeterministicRng,
  RENDER_API_VERSION,
  clamp,
  clampDuration,
  clampStage,
  stepFixed,
} from './common.js';

export const GAME_ID = 'one-question-one-kill';
const VALID_FIGHTERS = ['amaterasu', 'zora', 'lux'];
const VALID_PATTERNS = ['instant', 'clash', 'counter'];

export const DEFAULT_SCENARIO = {
  version: 2,
  seed: 'oqok-20270101:0',
  fighters: ['amaterasu', 'zora'],
  winner: 'amaterasu',
  pattern: 'clash',
  attackRank: 'S',
  thinkingMs: 4500,
  clashMs: 2800,
  strikeMs: 1500,
  finishHoldMs: 1200,
  stage: 6,
};

function sanitizeFighter(id, fallback) {
  const key = String(id ?? '').toLowerCase();
  return VALID_FIGHTERS.includes(key) ? key : fallback;
}

export function normalizeScenario(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const pair = Array.isArray(input.fighters) && input.fighters.length >= 2
    ? [
        sanitizeFighter(input.fighters[0], 'amaterasu'),
        sanitizeFighter(input.fighters[1], 'zora'),
      ]
    : ['amaterasu', 'zora'];
  if (pair[0] === pair[1]) {
    pair[1] = pair[0] === 'zora' ? 'amaterasu' : 'zora';
  }

  let winner = sanitizeFighter(input.winner, pair[0]);
  if (!pair.includes(winner)) {
    winner = pair[0];
  }

  const pattern = VALID_PATTERNS.includes(input.pattern) ? input.pattern : 'clash';
  const attackRank = ['S', 'A', 'B'].includes(input.attackRank) ? input.attackRank : 'S';

  return {
    version: 2,
    seed: input.seed ?? DEFAULT_SCENARIO.seed,
    fighters: pair,
    winner,
    pattern,
    attackRank,
    thinkingMs: clampDuration(input.thinkingMs, DEFAULT_SCENARIO.thinkingMs, 0, 20000),
    clashMs: clampDuration(input.clashMs, DEFAULT_SCENARIO.clashMs, 600, 10000),
    strikeMs: clampDuration(input.strikeMs, DEFAULT_SCENARIO.strikeMs, 600, 6000),
    finishHoldMs: clampDuration(input.finishHoldMs, DEFAULT_SCENARIO.finishHoldMs, 0, 10000),
    stage: clampStage(input.stage, DEFAULT_SCENARIO.stage),
  };
}

export class OneQuestionOneKillSimulation {
  constructor(rawScenario) {
    this.scenario = normalizeScenario(rawScenario);
    this.rng = new DeterministicRng(this.scenario.seed);
    this.timeMs = 0;
    this.phase = this.scenario.thinkingMs > 0 ? 'standoff' : 'clash';
    this.phaseTimeMs = 0;
    this.finished = false;
    this.audioQueue = [];

    this.leftId = this.scenario.fighters[0];
    this.rightId = this.scenario.fighters[1];
    this.winnerSide = this.scenario.winner === this.leftId ? 'left' : 'right';
    this.loserSide = this.winnerSide === 'left' ? 'right' : 'left';

    this.hp = { left: 100, right: 100 };
    this.shields = {
      left: this.winnerSide === 'left' && this.scenario.pattern === 'counter' ? 3 : 2,
      right: this.winnerSide === 'right' && this.scenario.pattern === 'counter' ? 3 : 2,
    };

    // Countdown cues during final 1800ms of standoff
    this.countdownEmitted = { 3: false, 2: false, 1: false };
    this.countdownValue = null;
    this.clashBalance = 0; // -1 favors left, +1 favors right
    this.guardFlashMs = 0;
    this.strikeHit = false;
    this.strikeImpactAtMs = Math.round(this.scenario.strikeMs * 0.24);
    this.clashGuardCues = this.buildGuardCues();
    this.emittedGuardCues = new Set();

    // Subtle deterministic sparkle seeds for clash/hit effects
    this.sparkSeed = this.rng.int(1, 999999);

    this.totalDurationMs =
      this.scenario.thinkingMs +
      this.scenario.clashMs +
      this.scenario.strikeMs +
      this.scenario.finishHoldMs;

    this.emitAudio({
      type: 'bgm',
      action: 'start',
      track: `stage${this.scenario.stage}`,
    });

    if (this.phase === 'standoff') {
      this.emitAudio({ type: 'thinking_start' });
    } else {
      this.emitAudio({ type: 'clash_start', pattern: this.scenario.pattern });
    }
  }

  buildGuardCues() {
    const d = this.scenario.clashMs;
    if (this.scenario.pattern === 'counter') {
      return [Math.round(d * 0.36)];
    }
    if (this.scenario.pattern === 'clash') {
      return [Math.round(d * 0.28), Math.round(d * 0.62)];
    }
    return [Math.round(d * 0.45)];
  }

  emitAudio(event) {
    this.audioQueue.push({
      ...event,
      atMs: Math.round(this.timeMs),
    });
  }

  drainAudioEvents() {
    const drained = this.audioQueue;
    this.audioQueue = [];
    return drained;
  }

  step(deltaMs) {
    stepFixed(deltaMs, (dt) => this.tick(dt));
    return this.getState();
  }

  tick(dt) {
    if (this.finished) return;
    this.timeMs += dt;
    this.phaseTimeMs += dt;
    if (this.guardFlashMs > 0) {
      this.guardFlashMs = Math.max(0, this.guardFlashMs - dt);
    }

    if (this.phase === 'standoff') {
      const remaining = this.scenario.thinkingMs - this.phaseTimeMs;
      const windowMs = Math.min(1800, this.scenario.thinkingMs);
      const beatMs = windowMs / 3;

      if (windowMs >= 600 && remaining <= windowMs && remaining > 0) {
        const beat = Math.min(3, Math.max(1, Math.ceil(remaining / beatMs)));
        this.countdownValue = beat;
        if (!this.countdownEmitted[beat]) {
          this.countdownEmitted[beat] = true;
          this.emitAudio({ type: 'countdown', value: beat });
        }
      } else {
        this.countdownValue = null;
      }

      if (this.phaseTimeMs >= this.scenario.thinkingMs) {
        this.phase = 'clash';
        this.phaseTimeMs = 0;
        this.countdownValue = null;
        this.emitAudio({ type: 'clash_start', pattern: this.scenario.pattern });
      }
      return;
    }

    if (this.phase === 'clash') {
      const t = clamp(this.phaseTimeMs / Math.max(1, this.scenario.clashMs), 0, 1);
      const dir = this.winnerSide === 'left' ? -1 : 1;

      if (this.scenario.pattern === 'clash') {
        // Dramatic tug-of-war: initially pushed slightly back, then winner surges!
        const oscillation = Math.sin(t * Math.PI * 5) * 0.14;
        const curve = t < 0.48
          ? -dir * 0.25 * (t / 0.48)
          : dir * (-0.25 + 1.15 * ((t - 0.48) / 0.52));
        this.clashBalance = clamp(curve + oscillation, -1, 1);
      } else if (this.scenario.pattern === 'counter') {
        this.clashBalance = t < 0.36 ? -dir * 0.5 : dir * (0.2 + 0.7 * ((t - 0.36) / 0.64));
      } else {
        this.clashBalance = dir * Math.min(1, t * 1.4);
      }

      for (let i = 0; i < this.clashGuardCues.length; i += 1) {
        const cueMs = this.clashGuardCues[i];
        if (!this.emittedGuardCues.has(i) && this.phaseTimeMs >= cueMs) {
          this.emittedGuardCues.add(i);
          this.guardFlashMs = 420;
          if (this.scenario.pattern === 'counter' && i === 0) {
            this.shields[this.winnerSide] = Math.min(4, this.shields[this.winnerSide] + 1);
          }
          this.emitAudio({
            type: 'guard',
            defender: this.scenario.pattern === 'counter' ? this.scenario.winner : this.scenario.fighters[i % 2],
            justGuard: this.scenario.pattern === 'counter',
          });
        }
      }

      if (this.phaseTimeMs >= this.scenario.clashMs) {
        this.phase = 'strike';
        this.phaseTimeMs = 0;
        this.strikeHit = false;
      }
      return;
    }

    if (this.phase === 'strike') {
      if (!this.strikeHit && this.phaseTimeMs >= this.strikeImpactAtMs) {
        this.strikeHit = true;
        this.hp[this.loserSide] = 0;
        this.emitAudio({
          type: 'strike',
          winner: this.scenario.winner,
          attackRank: this.scenario.attackRank,
          pattern: this.scenario.pattern,
        });
      }

      if (this.phaseTimeMs >= this.scenario.strikeMs) {
        this.hp[this.loserSide] = 0;
        this.phase = 'finishHold';
        this.phaseTimeMs = 0;
        this.emitAudio({ type: 'finish', winner: this.scenario.winner });
        if (this.scenario.finishHoldMs <= 0) {
          this.finished = true;
          this.emitAudio({ type: 'bgm', action: 'stop' });
        }
      }
      return;
    }

    if (this.phase === 'finishHold') {
      if (this.phaseTimeMs >= this.scenario.finishHoldMs) {
        this.finished = true;
        this.emitAudio({ type: 'bgm', action: 'stop' });
      }
    }
  }

  getState() {
    const windowMs = Math.min(1800, this.scenario.thinkingMs);
    const beatMs = windowMs / 3;
    let countdownProgress = 0;
    if (this.phase === 'standoff' && this.countdownValue) {
      const remaining = Math.max(0, this.scenario.thinkingMs - this.phaseTimeMs);
      const inBeat = (this.countdownValue * beatMs) - remaining;
      countdownProgress = clamp(inBeat / Math.max(1, beatMs), 0, 1);
    }

    return {
      version: RENDER_API_VERSION,
      gameId: GAME_ID,
      phase: this.phase,
      finished: this.finished,
      timeMs: Math.round(this.timeMs),
      phaseTimeMs: Math.round(this.phaseTimeMs),
      totalDurationMs: this.totalDurationMs,
      stage: this.scenario.stage,
      fighters: [...this.scenario.fighters],
      winner: this.phase === 'finishHold' || this.strikeHit ? this.scenario.winner : null,
      winnerSide: this.winnerSide,
      loserSide: this.loserSide,
      pattern: this.scenario.pattern,
      attackRank: this.scenario.attackRank,
      countdownValue: this.countdownValue,
      countdownProgress,
      clashBalance: Number(this.clashBalance.toFixed(4)),
      clashProgress: this.phase === 'clash' ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.clashMs), 0, 1) : 0,
      strikeProgress: this.phase === 'strike' ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.strikeMs), 0, 1) : 0,
      strikeHit: this.strikeHit,
      strikeImpactAtMs: this.strikeImpactAtMs,
      guardFlashMs: Math.round(this.guardFlashMs),
      hp: { ...this.hp },
      shields: { ...this.shields },
      sparkSeed: this.sparkSeed,
    };
  }
}
