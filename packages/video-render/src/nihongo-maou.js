import {
  DeterministicRng,
  RENDER_API_VERSION,
  clamp,
  clampDuration,
  clampStage,
  stepFixed,
} from './common.js';

export const GAME_ID = 'nihongo-maou';

export const DEFAULT_SCENARIO = {
  version: 2,
  seed: 'maou-20270101:0',
  boss: 'roppi_genma',
  bossName: '六臂言魔',
  enemyIntentLabel: '言霊大崩壊 (999 DMG!)',
  skillName: '天照・言霊浄化光',
  prompt: '準備',
  choices: [
    { id: 'a', text: 'じゅんび' },
    { id: 'b', text: 'じゅんぴ' },
    { id: 'c', text: 'しゅんび' },
  ],
  correctId: 'a',
  enemyIntentMs: 1500,
  thinkingMs: 4500,
  skillCastMs: 3500,
  finishHoldMs: 1500,
  stage: 7,
};

function normalizeChoices(rawChoices, fallbackChoices, correctId) {
  const list = Array.isArray(rawChoices) && rawChoices.length >= 2
    ? rawChoices.slice(0, 3).map((c, idx) => {
        if (typeof c === 'string') {
          return { id: String.fromCharCode(97 + idx), text: c };
        }
        return {
          id: String(c?.id ?? String.fromCharCode(97 + idx)),
          text: String(c?.text ?? c?.label ?? `Skill ${idx + 1}`),
        };
      })
    : fallbackChoices.map((c) => ({ ...c }));

  const validCorrect = list.some((c) => c.id === correctId) ? correctId : list[0].id;
  return { choices: list, correctId: validCorrect };
}

export function normalizeScenario(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const boss = ['roppi_genma', 'o_oni'].includes(input.boss) ? input.boss : 'roppi_genma';
  const defaultBossName = boss === 'o_oni' ? '鬼神' : '六臂言魔';
  const { choices, correctId } = normalizeChoices(
    input.choices,
    DEFAULT_SCENARIO.choices,
    input.correctId ?? DEFAULT_SCENARIO.correctId,
  );

  return {
    version: 2,
    seed: input.seed ?? DEFAULT_SCENARIO.seed,
    boss,
    bossName: String(input.bossName || defaultBossName),
    enemyIntentLabel: String(input.enemyIntentLabel || DEFAULT_SCENARIO.enemyIntentLabel),
    skillName: String(input.skillName || DEFAULT_SCENARIO.skillName),
    prompt: String(input.prompt || DEFAULT_SCENARIO.prompt),
    choices,
    correctId,
    enemyIntentMs: clampDuration(input.enemyIntentMs, DEFAULT_SCENARIO.enemyIntentMs, 400, 6000),
    thinkingMs: clampDuration(input.thinkingMs, DEFAULT_SCENARIO.thinkingMs, 1000, 15000),
    skillCastMs: clampDuration(input.skillCastMs, DEFAULT_SCENARIO.skillCastMs, 1600, 8000),
    finishHoldMs: clampDuration(input.finishHoldMs, DEFAULT_SCENARIO.finishHoldMs, 0, 10000),
    stage: clampStage(input.stage, DEFAULT_SCENARIO.stage),
  };
}

export class NihongoMaouSimulation {
  constructor(rawScenario) {
    this.scenario = normalizeScenario(rawScenario);
    this.rng = new DeterministicRng(this.scenario.seed);
    this.timeMs = 0;
    this.phase = 'enemy_intent';
    this.phaseTimeMs = 0;
    this.finished = false;
    this.audioQueue = [];

    this.bossMaxHp = 9999;
    this.bossHp = 9999;
    this.partyHpRatio = 0.34; // Low HP crisis for dramatic comeback feel!
    this.cursorChoiceId = this.scenario.choices[0].id;
    this.selectedChoiceId = null;

    // Skill cast milestone timestamps
    this.awakenAtMs = Math.round(this.scenario.skillCastMs * 0.20);
    this.skillHitAtMs = Math.round(this.scenario.skillCastMs * 0.48);
    this.bossDefeatAtMs = Math.round(this.scenario.skillCastMs * 0.74);

    this.awakened = false;
    this.skillHit = false;
    this.bossDefeated = false;

    this.totalDurationMs =
      this.scenario.enemyIntentMs +
      this.scenario.thinkingMs +
      this.scenario.skillCastMs +
      this.scenario.finishHoldMs;

    this.emitAudio({
      type: 'bgm',
      action: 'start',
      track: `stage${this.scenario.stage}`,
    });
    this.emitAudio({
      type: 'enemy_intent',
      boss: this.scenario.boss,
      label: this.scenario.enemyIntentLabel,
    });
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

    if (this.phase === 'enemy_intent') {
      if (this.phaseTimeMs >= this.scenario.enemyIntentMs) {
        this.phase = 'thinking';
        this.phaseTimeMs = 0;
        this.emitAudio({ type: 'thinking_start' });
      }
      return;
    }

    if (this.phase === 'thinking') {
      const p = clamp(this.phaseTimeMs / Math.max(1, this.scenario.thinkingMs), 0, 1);
      if (p < 0.78) {
        const idx = Math.floor(p * 4.5) % this.scenario.choices.length;
        this.cursorChoiceId = this.scenario.choices[idx].id;
      } else {
        this.cursorChoiceId = this.scenario.correctId;
      }

      if (this.phaseTimeMs >= this.scenario.thinkingMs) {
        this.selectedChoiceId = this.scenario.correctId;
        this.cursorChoiceId = this.scenario.correctId;
        this.phase = 'skill_cast';
        this.phaseTimeMs = 0;
        this.emitAudio({
          type: 'skill_select',
          choiceId: this.scenario.correctId,
          skillName: this.scenario.skillName,
        });
      }
      return;
    }

    if (this.phase === 'skill_cast') {
      if (!this.awakened && this.phaseTimeMs >= this.awakenAtMs) {
        this.awakened = true;
        this.emitAudio({ type: 'awaken', character: 'amaterasu' });
      }
      if (!this.skillHit && this.phaseTimeMs >= this.skillHitAtMs) {
        this.skillHit = true;
        this.bossHp = 0;
        this.emitAudio({
          type: 'skill_hit',
          damage: this.bossMaxHp,
          skillName: this.scenario.skillName,
        });
      }
      if (!this.bossDefeated && this.phaseTimeMs >= this.bossDefeatAtMs) {
        this.bossDefeated = true;
        this.emitAudio({ type: 'boss_defeat', boss: this.scenario.boss });
      }

      if (this.phaseTimeMs >= this.scenario.skillCastMs) {
        this.phase = 'finishHold';
        this.phaseTimeMs = 0;
        this.emitAudio({ type: 'finish', winner: 'party' });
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
    return {
      version: RENDER_API_VERSION,
      gameId: GAME_ID,
      phase: this.phase,
      finished: this.finished,
      timeMs: Math.round(this.timeMs),
      phaseTimeMs: Math.round(this.phaseTimeMs),
      totalDurationMs: this.totalDurationMs,
      stage: this.scenario.stage,
      boss: this.scenario.boss,
      bossName: this.scenario.bossName,
      enemyIntentLabel: this.scenario.enemyIntentLabel,
      skillName: this.scenario.skillName,
      prompt: this.scenario.prompt,
      choices: this.scenario.choices.map((c) => ({ ...c })),
      correctId: this.scenario.correctId,
      cursorChoiceId: this.cursorChoiceId,
      selectedChoiceId: this.selectedChoiceId,
      bossHp: this.bossHp,
      bossMaxHp: this.bossMaxHp,
      partyHpRatio: this.partyHpRatio,
      awakened: this.awakened,
      skillHit: this.skillHit,
      bossDefeated: this.bossDefeated,
      awakenAtMs: this.awakenAtMs,
      skillHitAtMs: this.skillHitAtMs,
      bossDefeatAtMs: this.bossDefeatAtMs,
      intentProgress: this.phase === 'enemy_intent'
        ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.enemyIntentMs), 0, 1)
        : 1,
      thinkProgress: this.phase === 'thinking'
        ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.thinkingMs), 0, 1)
        : (this.phase === 'enemy_intent' ? 0 : 1),
      skillProgress: this.phase === 'skill_cast'
        ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.skillCastMs), 0, 1)
        : (this.phase === 'finishHold' ? 1 : 0),
      winner: this.phase === 'finishHold' || this.bossDefeated ? 'party' : null,
    };
  }
}
