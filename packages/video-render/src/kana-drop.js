import {
  DeterministicRng,
  RENDER_API_VERSION,
  clamp,
  clampDuration,
  clampStage,
  easeInOutQuad,
  lerp,
  stepFixed,
} from './common.js';

export const GAME_ID = 'kana-drop';

const MODE_DEFAULT_STAGE = {
  hiragana: 1,
  katakana: 2,
  words: 6,
  kanji: 8,
};

const LANE_X = [175, 415, 665, 905];
export const SPAWN_Y = 445;
export const CATCH_Y = 1350;
export const PLAYER_GROUND_Y = 1525;

export const DEFAULT_SCENARIO = {
  version: 2,
  seed: 'kanadrop-20270101:0',
  mode: 'katakana',
  character: 'amaterasu',
  questions: [
    { targetText: 'シ', decoys: ['ツ', 'ン', 'ソ'], fallMs: 5000, catchMs: 4000 },
    { targetText: 'ぬ', decoys: ['め', 'ね', 'れ'], fallMs: 5000, catchMs: 4000 },
    { targetText: 'ソ', decoys: ['ン', 'シ', 'ツ'], fallMs: 5000, catchMs: 4000 },
    { targetText: 'あ', decoys: ['お', 'め', 'ぬ'], fallMs: 5000, catchMs: 4000 },
  ],
  finishHoldMs: 1200,
};

function normalizeQuestion(raw, index) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const fallback = DEFAULT_SCENARIO.questions[index % DEFAULT_SCENARIO.questions.length];
  const targetText = String(item.targetText || fallback.targetText).slice(0, 8);
  const decoys = Array.isArray(item.decoys) && item.decoys.length > 0
    ? item.decoys.slice(0, 3).map((d) => String(d).slice(0, 8))
    : [...fallback.decoys];
  const fallMs = clampDuration(item.fallMs, fallback.fallMs, 2400, 12000);
  const defaultCatch = Math.round(fallMs * 0.8);
  const catchMs = clamp(clampDuration(item.catchMs, defaultCatch, 1400, fallMs - 350), 1200, fallMs - 250);
  return { targetText, decoys, fallMs, catchMs };
}

export function normalizeScenario(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const mode = ['hiragana', 'katakana', 'words', 'kanji'].includes(input.mode)
    ? input.mode
    : DEFAULT_SCENARIO.mode;
  const character = ['amaterasu', 'zora'].includes(input.character) ? input.character : 'amaterasu';
  const rawQuestions = Array.isArray(input.questions) && input.questions.length > 0
    ? input.questions.slice(0, 8)
    : DEFAULT_SCENARIO.questions;
  const questions = rawQuestions.map((q, idx) => normalizeQuestion(q, idx));
  const stage = clampStage(input.stage, MODE_DEFAULT_STAGE[mode] ?? 2);

  return {
    version: 2,
    seed: input.seed ?? DEFAULT_SCENARIO.seed,
    mode,
    character,
    stage,
    questions,
    finishHoldMs: clampDuration(input.finishHoldMs, DEFAULT_SCENARIO.finishHoldMs, 0, 10000),
  };
}

export class KanaDropSimulation {
  constructor(rawScenario) {
    this.scenario = normalizeScenario(rawScenario);
    this.rng = new DeterministicRng(this.scenario.seed);
    this.timeMs = 0;
    this.phase = 'dropping';
    this.phaseTimeMs = 0;
    this.finished = false;
    this.audioQueue = [];

    this.currentQuestionIndex = 0;
    this.questionElapsedMs = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.score = 0;
    this.fever = false;

    this.playerX = 540;
    this.playerFacing = 1;
    this.playerStartX = 540;
    this.playerVelocityX = 0;
    this.catchEffectMs = -1;
    this.lastCaughtText = '';
    this.lastCaughtX = 540;
    this.lastScoreGain = 0;
    this.milestoneLabel = '';
    this.milestoneMs = 0;

    this.questionPlans = this.scenario.questions.map((q, index) => this.buildQuestionPlan(q, index));
    this.totalDurationMs =
      this.scenario.questions.reduce((sum, q) => sum + q.fallMs, 0) + this.scenario.finishHoldMs;

    this.emitAudio({
      type: 'bgm',
      action: 'start',
      track: `stage${this.scenario.stage}`,
    });

    this.beginQuestion(0);
  }

  buildQuestionPlan(q, index) {
    const laneIndices = [0, 1, 2, 3];
    // Deterministic Fisher-Yates shuffle
    for (let i = laneIndices.length - 1; i > 0; i -= 1) {
      const j = this.rng.int(0, i);
      [laneIndices[i], laneIndices[j]] = [laneIndices[j], laneIndices[i]];
    }

    const cardCount = Math.min(4, 1 + q.decoys.length);
    const targetLane = laneIndices[0];
    const decoyLanes = laneIndices.slice(1, cardCount);
    const fakeLane = decoyLanes[0] ?? (targetLane === 0 ? 1 : 0);

    const cards = [];
    // Target card falls smoothly from SPAWN_Y to CATCH_Y right at catchMs
    cards.push({
      id: `q${index}-target`,
      text: q.targetText,
      isTarget: true,
      lane: targetLane,
      x: LANE_X[targetLane],
      spawnDelayMs: 280,
      speedMultiplier: 1.0,
      paletteVariant: (index + targetLane) % 4,
      swayPhase: this.rng.range(0, Math.PI * 2),
      caught: false,
      caughtAtMs: null,
    });

    for (let d = 0; d < decoyLanes.length; d += 1) {
      const lane = decoyLanes[d];
      // Stagger decoys slightly earlier/later so cards feel lively and avoid flat horizontal walls
      const spawnDelayMs = d === 0 ? 80 : 480 + d * 260;
      const speedMultiplier = d === 0 ? 1.06 : 0.92 + (d % 2) * 0.14;
      cards.push({
        id: `q${index}-decoy-${d}`,
        text: q.decoys[d],
        isTarget: false,
        lane,
        x: LANE_X[lane],
        spawnDelayMs,
        speedMultiplier,
        paletteVariant: (index + lane + d + 1) % 4,
        swayPhase: this.rng.range(0, Math.PI * 2),
        caught: false,
        caughtAtMs: null,
      });
    }

    return {
      index,
      question: q,
      targetLane,
      targetX: LANE_X[targetLane],
      fakeX: LANE_X[fakeLane],
      cards,
      fakeMoveAtMs: Math.round(q.catchMs * 0.24),
      commitMoveAtMs: Math.round(q.catchMs * 0.52),
      emittedFakeMove: false,
      emittedCommitMove: false,
      caught: false,
    };
  }

  beginQuestion(index) {
    this.currentQuestionIndex = index;
    this.questionElapsedMs = 0;
    this.playerStartX = this.playerX;
    this.catchEffectMs = -1;
    const plan = this.questionPlans[index];
    this.emitAudio({
      type: 'question_start',
      index,
      targetText: plan.question.targetText,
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
    if (this.milestoneMs > 0) {
      this.milestoneMs = Math.max(0, this.milestoneMs - dt);
    }

    if (this.phase === 'dropping') {
      this.questionElapsedMs += dt;
      const plan = this.questionPlans[this.currentQuestionIndex];
      const q = plan.question;
      const prevX = this.playerX;

      // Human-like movement: brief fake-out curiosity toward decoy, then crisp weave to target
      if (!plan.emittedFakeMove && this.questionElapsedMs >= plan.fakeMoveAtMs) {
        plan.emittedFakeMove = true;
        this.emitAudio({ type: 'move', index: this.currentQuestionIndex, kind: 'scan' });
      }
      if (!plan.emittedCommitMove && this.questionElapsedMs >= plan.commitMoveAtMs) {
        plan.emittedCommitMove = true;
        this.emitAudio({ type: 'move', index: this.currentQuestionIndex, kind: 'commit' });
      }

      const midX = lerp(this.playerStartX, plan.fakeX, 0.55);
      if (this.questionElapsedMs < plan.fakeMoveAtMs) {
        this.playerX = this.playerStartX;
      } else if (this.questionElapsedMs < plan.commitMoveAtMs) {
        const t = easeInOutQuad(
          (this.questionElapsedMs - plan.fakeMoveAtMs) /
          Math.max(1, plan.commitMoveAtMs - plan.fakeMoveAtMs),
        );
        this.playerX = lerp(this.playerStartX, midX, t);
      } else if (this.questionElapsedMs < q.catchMs) {
        const arriveMs = q.catchMs - 140;
        const t = easeInOutQuad(
          clamp(
            (this.questionElapsedMs - plan.commitMoveAtMs) /
            Math.max(1, arriveMs - plan.commitMoveAtMs),
            0,
            1,
          ),
        );
        this.playerX = lerp(midX, plan.targetX, t);
      } else {
        this.playerX = plan.targetX;
      }

      this.playerVelocityX = (this.playerX - prevX) / Math.max(0.001, dt / 1000);
      if (Math.abs(this.playerVelocityX) > 18) {
        this.playerFacing = this.playerVelocityX >= 0 ? 1 : -1;
      }

      // Trigger catch right at catchMs
      if (!plan.caught && this.questionElapsedMs >= q.catchMs) {
        plan.caught = true;
        const targetCard = plan.cards[0];
        targetCard.caught = true;
        targetCard.caughtAtMs = this.questionElapsedMs;
        this.combo += 1;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        const mult = this.combo >= 3 ? 2 : this.combo >= 2 ? 1.5 : 1;
        const gain = Math.round(100 * mult);
        this.score += gain;
        this.lastScoreGain = gain;
        this.lastCaughtText = q.targetText;
        this.lastCaughtX = plan.targetX;
        this.catchEffectMs = 0;

        this.emitAudio({
          type: 'catch_correct',
          index: this.currentQuestionIndex,
          combo: this.combo,
          targetText: q.targetText,
          score: this.score,
        });

        if (this.combo === 2) {
          this.milestoneLabel = '2 COMBO! ×1.5';
          this.milestoneMs = 1100;
        } else if (this.combo === 3) {
          this.fever = true;
          this.milestoneLabel = '3 COMBO! FEVER!!';
          this.milestoneMs = 1350;
          this.emitAudio({ type: 'fever', combo: this.combo });
        } else if (this.combo >= 4) {
          this.fever = true;
          this.milestoneLabel = `${this.combo} COMBO! SUPER FEVER!!`;
          this.milestoneMs = 1350;
        }
      }

      if (this.catchEffectMs >= 0) {
        this.catchEffectMs += dt;
      }

      if (this.questionElapsedMs >= q.fallMs) {
        if (this.currentQuestionIndex + 1 < this.questionPlans.length) {
          this.beginQuestion(this.currentQuestionIndex + 1);
        } else {
          this.phase = 'finishHold';
          this.phaseTimeMs = 0;
          this.emitAudio({
            type: 'finish',
            score: this.score,
            combo: this.maxCombo,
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

  computeVisibleCards() {
    if (this.phase !== 'dropping') return [];
    const plan = this.questionPlans[this.currentQuestionIndex];
    const q = plan.question;
    const elapsed = this.questionElapsedMs;

    return plan.cards.map((card) => {
      const activeMs = elapsed - card.spawnDelayMs;
      const travelMs = Math.max(400, q.catchMs - card.spawnDelayMs);
      const baseProgress = activeMs / travelMs;
      const progress = card.isTarget ? baseProgress : baseProgress * card.speedMultiplier;
      const y = SPAWN_Y + progress * (CATCH_Y - SPAWN_Y);
      const swayX = Math.sin(elapsed * 0.0042 + card.swayPhase) * 14;
      const visible = activeMs >= 0 && !card.caught && y <= PLAYER_GROUND_Y + 95;
      return {
        id: card.id,
        text: card.text,
        isTarget: card.isTarget,
        lane: card.lane,
        x: Math.round(card.x + swayX),
        y: Math.round(y),
        swayDir: swayX > 5 ? 1 : swayX < -5 ? -1 : 0,
        paletteVariant: card.paletteVariant,
        visible,
        caught: card.caught,
      };
    });
  }

  getState() {
    const plan = this.questionPlans[this.currentQuestionIndex];
    return {
      version: RENDER_API_VERSION,
      gameId: GAME_ID,
      phase: this.phase,
      finished: this.finished,
      timeMs: Math.round(this.timeMs),
      phaseTimeMs: Math.round(this.phaseTimeMs),
      totalDurationMs: this.totalDurationMs,
      mode: this.scenario.mode,
      character: this.scenario.character,
      stage: this.scenario.stage,
      currentQuestionIndex: this.currentQuestionIndex,
      totalQuestions: this.scenario.questions.length,
      currentTargetText: plan ? plan.question.targetText : '',
      questionElapsedMs: Math.round(this.questionElapsedMs),
      combo: this.combo,
      maxCombo: this.maxCombo,
      score: this.score,
      fever: this.fever,
      playerX: Math.round(this.playerX),
      playerFacing: this.playerFacing,
      playerMoving: Math.abs(this.playerVelocityX) > 22,
      catchEffectMs: this.catchEffectMs >= 0 ? Math.round(this.catchEffectMs) : -1,
      lastCaughtText: this.lastCaughtText,
      lastCaughtX: Math.round(this.lastCaughtX),
      lastScoreGain: this.lastScoreGain,
      milestoneLabel: this.milestoneMs > 0 ? this.milestoneLabel : '',
      milestoneMs: Math.round(this.milestoneMs),
      cards: this.computeVisibleCards(),
    };
  }
}
