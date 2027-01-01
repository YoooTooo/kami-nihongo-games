import {
  DeterministicRng,
  RENDER_API_VERSION,
  clamp,
  clampDuration,
  clampStage,
  stepFixed,
} from './common.js';

export const GAME_ID = 'grammar-battle';

export const DEFAULT_SCENARIO = {
  version: 2,
  seed: 'grammar-20270101:0',
  fighters: ['amaterasu', 'zora'],
  stage: 2,
  rounds: [
    {
      sentenceWithBlank: '電車（　）学校へ行きます。',
      choices: [
        { id: 'a', text: 'で' },
        { id: 'b', text: 'に' },
        { id: 'c', text: 'を' },
        { id: 'd', text: 'が' },
      ],
      correctId: 'a',
      thinkMs: 4500,
    },
    {
      sentenceWithBlank: '毎日 7時（　）起きます。',
      choices: [
        { id: 'a', text: 'で' },
        { id: 'b', text: 'に' },
        { id: 'c', text: 'へ' },
        { id: 'd', text: 'を' },
      ],
      correctId: 'b',
      thinkMs: 4500,
    },
    {
      sentenceWithBlank: '図書館（　）日本語を勉強します。',
      choices: [
        { id: 'a', text: 'に' },
        { id: 'b', text: 'を' },
        { id: 'c', text: 'で' },
        { id: 'd', text: 'へ' },
      ],
      correctId: 'c',
      thinkMs: 4500,
    },
  ],
  attackMs: 1750,
  finishHoldMs: 1200,
};

function normalizeChoices(rawChoices, fallbackChoices, correctId) {
  const list = Array.isArray(rawChoices) && rawChoices.length >= 2
    ? rawChoices.slice(0, 4).map((c, idx) => {
        if (typeof c === 'string') {
          return { id: String.fromCharCode(97 + idx), text: c };
        }
        return {
          id: String(c?.id ?? String.fromCharCode(97 + idx)),
          text: String(c?.text ?? c?.label ?? `Choice ${idx + 1}`),
        };
      })
    : fallbackChoices.map((c) => ({ ...c }));

  const validCorrect = list.some((c) => c.id === correctId) ? correctId : list[0].id;
  return { choices: list, correctId: validCorrect };
}

export function normalizeScenario(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const validFighters = ['amaterasu', 'zora'];
  const f0 = validFighters.includes(input.fighters?.[0]) ? input.fighters[0] : 'amaterasu';
  const f1 = validFighters.includes(input.fighters?.[1]) && input.fighters[1] !== f0
    ? input.fighters[1]
    : (f0 === 'amaterasu' ? 'zora' : 'amaterasu');

  const rawRounds = Array.isArray(input.rounds) && input.rounds.length > 0
    ? input.rounds.slice(0, 5)
    : DEFAULT_SCENARIO.rounds;

  const rounds = rawRounds.map((r, idx) => {
    const fb = DEFAULT_SCENARIO.rounds[idx % DEFAULT_SCENARIO.rounds.length];
    const { choices, correctId } = normalizeChoices(r?.choices, fb.choices, r?.correctId ?? fb.correctId);
    return {
      sentenceWithBlank: String(r?.sentenceWithBlank ?? fb.sentenceWithBlank),
      choices,
      correctId,
      thinkMs: clampDuration(r?.thinkMs, fb.thinkMs, 1500, 12000),
    };
  });

  return {
    version: 2,
    seed: input.seed ?? DEFAULT_SCENARIO.seed,
    fighters: [f0, f1],
    stage: clampStage(input.stage, DEFAULT_SCENARIO.stage),
    rounds,
    attackMs: clampDuration(input.attackMs, DEFAULT_SCENARIO.attackMs, 900, 4000),
    finishHoldMs: clampDuration(input.finishHoldMs, DEFAULT_SCENARIO.finishHoldMs, 0, 10000),
  };
}

export class GrammarBattleSimulation {
  constructor(rawScenario) {
    this.scenario = normalizeScenario(rawScenario);
    this.rng = new DeterministicRng(this.scenario.seed);
    this.timeMs = 0;
    this.phase = 'thinking';
    this.phaseTimeMs = 0;
    this.finished = false;
    this.audioQueue = [];

    this.currentQuestionIndex = 0;
    this.streak = 0;
    this.p1MaxHp = 100;
    this.p1Hp = 100;

    // Plan exact round damages so the final round is a STREAK BONUS 30 DMG KO!
    this.roundDamages = this.scenario.rounds.map((_, idx) =>
      idx === this.scenario.rounds.length - 1 ? 30 : 20,
    );
    this.p2MaxHp = this.roundDamages.reduce((a, b) => a + b, 0);
    this.p2Hp = this.p2MaxHp;

    this.cursorSteps = [];
    this.emittedCursorStep = -1;
    this.cursorChoiceId = null;
    this.selectedChoiceId = null;
    this.attackImpactAtMs = Math.round(this.scenario.attackMs * 0.42);
    this.attackHit = false;
    this.lastDamage = 0;
    this.lastWasStreakKo = false;

    this.totalDurationMs =
      this.scenario.rounds.reduce((sum, r) => sum + r.thinkMs + this.scenario.attackMs, 0) +
      this.scenario.finishHoldMs;

    this.emitAudio({
      type: 'bgm',
      action: 'start',
      track: `stage${this.scenario.stage}`,
    });

    this.beginRound(0);
  }

  beginRound(index) {
    this.currentQuestionIndex = index;
    this.phase = 'thinking';
    this.phaseTimeMs = 0;
    this.selectedChoiceId = null;
    this.attackHit = false;
    this.lastDamage = 0;
    this.lastWasStreakKo = false;

    const round = this.scenario.rounds[index];
    const distractors = round.choices.filter((c) => c.id !== round.correctId);
    const firstChoice = distractors[index % Math.max(1, distractors.length)] ?? round.choices[0];
    const secondChoice = distractors[(index + 1) % Math.max(1, distractors.length)] ?? round.choices[0];

    // Cursor hesitates across distractors before landing on the answer
    this.cursorSteps = [
      { atMs: Math.round(round.thinkMs * 0.24), choiceId: firstChoice.id },
      { atMs: Math.round(round.thinkMs * 0.56), choiceId: secondChoice.id },
      { atMs: Math.round(round.thinkMs * 0.84), choiceId: round.correctId },
    ];
    this.emittedCursorStep = -1;
    this.cursorChoiceId = round.choices[0].id;

    this.emitAudio({
      type: 'round_start',
      index,
      round: index + 1,
      sentenceWithBlank: round.sentenceWithBlank,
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

    if (this.phase === 'thinking') {
      const round = this.scenario.rounds[this.currentQuestionIndex];
      for (let i = 0; i < this.cursorSteps.length; i += 1) {
        if (i > this.emittedCursorStep && this.phaseTimeMs >= this.cursorSteps[i].atMs) {
          this.emittedCursorStep = i;
          this.cursorChoiceId = this.cursorSteps[i].choiceId;
          this.emitAudio({
            type: 'cursor_move',
            index: this.currentQuestionIndex,
            choiceId: this.cursorChoiceId,
          });
        }
      }

      if (this.phaseTimeMs >= round.thinkMs) {
        this.selectedChoiceId = round.correctId;
        this.cursorChoiceId = round.correctId;
        this.phase = 'attack';
        this.phaseTimeMs = 0;
        this.attackHit = false;
        this.emitAudio({
          type: 'select_correct',
          index: this.currentQuestionIndex,
          choiceId: round.correctId,
        });
      }
      return;
    }

    if (this.phase === 'attack') {
      const isFinal = this.currentQuestionIndex === this.scenario.rounds.length - 1;
      if (!this.attackHit && this.phaseTimeMs >= this.attackImpactAtMs) {
        this.attackHit = true;
        this.streak += 1;
        const dmg = this.roundDamages[this.currentQuestionIndex];
        this.lastDamage = dmg;
        this.p2Hp = Math.max(0, this.p2Hp - dmg);
        this.lastWasStreakKo = isFinal || this.p2Hp === 0;

        if (this.lastWasStreakKo) {
          this.emitAudio({
            type: 'streak_ko',
            index: this.currentQuestionIndex,
            damage: dmg,
            streak: this.streak,
          });
        } else {
          this.emitAudio({
            type: 'attack',
            index: this.currentQuestionIndex,
            damage: dmg,
            streak: this.streak,
          });
        }
      }

      if (this.phaseTimeMs >= this.scenario.attackMs) {
        if (this.currentQuestionIndex + 1 < this.scenario.rounds.length && this.p2Hp > 0) {
          this.beginRound(this.currentQuestionIndex + 1);
        } else {
          this.phase = 'finishHold';
          this.phaseTimeMs = 0;
          this.emitAudio({
            type: 'finish',
            winner: this.scenario.fighters[0],
            streak: this.streak,
          });
          if (this.scenario.finishHoldMs <= 0) {
            this.finished = true;
            this.emitAudio({ type: 'bgm', action: 'stop' });
          }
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
    const round = this.scenario.rounds[this.currentQuestionIndex] ?? null;
    const correctText = round
      ? (round.choices.find((c) => c.id === round.correctId)?.text ?? '')
      : '';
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
      winner: this.phase === 'finishHold' || this.p2Hp === 0 ? this.scenario.fighters[0] : null,
      currentQuestionIndex: this.currentQuestionIndex,
      roundNumber: this.currentQuestionIndex + 1,
      totalRounds: this.scenario.rounds.length,
      currentRound: round ? { ...round, choices: round.choices.map((c) => ({ ...c })) } : null,
      correctText,
      cursorChoiceId: this.cursorChoiceId,
      selectedChoiceId: this.selectedChoiceId,
      thinkProgress: this.phase === 'thinking' && round
        ? clamp(this.phaseTimeMs / Math.max(1, round.thinkMs), 0, 1)
        : 1,
      attackProgress: this.phase === 'attack'
        ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.attackMs), 0, 1)
        : 0,
      attackImpactAtMs: this.attackImpactAtMs,
      attackHit: this.attackHit,
      lastDamage: this.lastDamage,
      lastWasStreakKo: this.lastWasStreakKo,
      streak: this.streak,
      hp: {
        p1: this.p1Hp,
        p1Max: this.p1MaxHp,
        p2: this.p2Hp,
        p2Max: this.p2MaxHp,
      },
    };
  }
}
