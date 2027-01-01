import {
  DeterministicRng,
  RENDER_API_VERSION,
  clamp,
  clampDuration,
  easeOutCubic,
  lerp,
  stepFixed,
} from './common.js';

export const GAME_ID = 'cursed-home-run';

export const DEFAULT_SCENARIO = {
  version: 2,
  seed: 'homerun-20270101:0',
  questions: [
    {
      prompt: '電車',
      target: 'でんしゃ',
      choices: [
        { id: 'a', text: 'でんしゃ' },
        { id: 'b', text: 'てんしゃ' },
        { id: 'c', text: 'でんちゃ' },
      ],
      correctId: 'a',
      thinkMs: 3500,
    },
    {
      prompt: '図書館',
      target: 'としょかん',
      choices: [
        { id: 'a', text: 'ずしょかん' },
        { id: 'b', text: 'としょかん' },
        { id: 'c', text: 'としょうかん' },
      ],
      correctId: 'b',
      thinkMs: 3500,
    },
    {
      prompt: '約束',
      target: 'やくそく',
      choices: [
        { id: 'a', text: 'らくそく' },
        { id: 'b', text: 'やくぞく' },
        { id: 'c', text: 'やくそく' },
      ],
      correctId: 'c',
      thinkMs: 3500,
    },
  ],
  targetDistanceMeters: 640,
  hitHoldMs: 1100,
  launchMs: 800,
  flightMs: 8600,
  finishHoldMs: 1500,
};

function normalizeChoices(rawChoices, fallbackChoices, correctId) {
  const list = Array.isArray(rawChoices) && rawChoices.length >= 2
    ? rawChoices.slice(0, 4).map((c, idx) => {
        if (typeof c === 'string') {
          return { id: String.fromCharCode(97 + idx), text: c };
        }
        return {
          id: String(c?.id ?? String.fromCharCode(97 + idx)),
          text: String(c?.text ?? c?.label ?? `Option ${idx + 1}`),
        };
      })
    : fallbackChoices.map((c) => ({ ...c }));

  const validCorrect = list.some((c) => c.id === correctId) ? correctId : list[0].id;
  return { choices: list, correctId: validCorrect };
}

export function normalizeScenario(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawQuestions = Array.isArray(input.questions) && input.questions.length > 0
    ? input.questions.slice(0, 5)
    : DEFAULT_SCENARIO.questions;

  const questions = rawQuestions.map((q, idx) => {
    const fb = DEFAULT_SCENARIO.questions[idx % DEFAULT_SCENARIO.questions.length];
    const { choices, correctId } = normalizeChoices(q?.choices, fb.choices, q?.correctId ?? fb.correctId);
    return {
      prompt: String(q?.prompt ?? fb.prompt),
      target: String(q?.target ?? choices.find((c) => c.id === correctId)?.text ?? fb.target),
      choices,
      correctId,
      thinkMs: clampDuration(q?.thinkMs, fb.thinkMs, 1500, 10000),
    };
  });

  const dist = Number(input.targetDistanceMeters);
  const targetDistanceMeters = Number.isFinite(dist)
    ? Math.round(clamp(dist, 120, 1800))
    : DEFAULT_SCENARIO.targetDistanceMeters;

  return {
    version: 2,
    seed: input.seed ?? DEFAULT_SCENARIO.seed,
    questions,
    targetDistanceMeters,
    hitHoldMs: clampDuration(input.hitHoldMs, DEFAULT_SCENARIO.hitHoldMs, 400, 3000),
    launchMs: clampDuration(input.launchMs, DEFAULT_SCENARIO.launchMs, 400, 2000),
    flightMs: clampDuration(input.flightMs, DEFAULT_SCENARIO.flightMs, 4000, 14000),
    finishHoldMs: clampDuration(input.finishHoldMs, DEFAULT_SCENARIO.finishHoldMs, 0, 10000),
  };
}

export class CursedHomeRunSimulation {
  constructor(rawScenario) {
    this.scenario = normalizeScenario(rawScenario);
    this.rng = new DeterministicRng(this.scenario.seed);
    this.timeMs = 0;
    this.phase = 'charge';
    this.phaseTimeMs = 0;
    this.finished = false;
    this.audioQueue = [];

    this.currentQuestionIndex = 0;
    this.questionElapsedMs = 0;
    this.questionHit = false;
    this.chargeCount = 0;
    this.powerRatio = 0; // 0..1
    this.launchSpeedMs = 24;
    this.launchAngleDeg = 42;
    this.chargeBurstMs = 0;
    this.highlightedChoiceId = null;

    // Flight state (exact deterministic parametric trajectory hitting targetDistanceMeters)
    this.distanceMeters = 0;
    this.altitudeMeters = 0;
    this.pitchRad = -0.7;
    this.flightStage = 0;
    this.bouncesEmitted = new Set();
    this.bounceFlashMs = 0;
    this.landed = false;

    // Bounce timing fractions within flightMs: main arc (0..0.66), bounce 1 (0.66..0.82), bounce 2 (0.82..0.92), skid (0.92..1.0)
    this.bounceFractions = [0.66, 0.82, 0.92];
    this.skyObjects = this.buildSkyObjects();

    const chargeTotal = this.scenario.questions.reduce(
      (sum, q) => sum + q.thinkMs + this.scenario.hitHoldMs,
      0,
    );
    this.totalDurationMs =
      chargeTotal + this.scenario.launchMs + this.scenario.flightMs + this.scenario.finishHoldMs;

    this.emitAudio({ type: 'bgm', action: 'start', track: 'stage1' });
    this.beginQuestion(0);
  }

  buildSkyObjects() {
    const kinds = ['choochin', 'paper-plane', 'balloon', 'tori', 'tako', 'ufo', 'ryuu'];
    const objects = [];
    const total = this.scenario.targetDistanceMeters;
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const frac = 0.09 + (i / count) * 0.72;
      objects.push({
        id: `sky-${i}`,
        kind: kinds[i % kinds.length],
        meters: Math.round(total * frac),
        altitude: 16 + ((i * 11 + this.rng.int(0, 7)) % 28),
        boosted: false,
      });
    }
    return objects;
  }

  beginQuestion(index) {
    this.currentQuestionIndex = index;
    this.questionElapsedMs = 0;
    this.questionHit = false;
    const q = this.scenario.questions[index];
    this.highlightedChoiceId = q.choices[0]?.id ?? null;
    this.emitAudio({
      type: 'question_start',
      index,
      prompt: q.prompt,
      target: q.target,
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
    if (this.chargeBurstMs > 0) this.chargeBurstMs = Math.max(0, this.chargeBurstMs - dt);
    if (this.bounceFlashMs > 0) this.bounceFlashMs = Math.max(0, this.bounceFlashMs - dt);

    if (this.phase === 'charge') {
      this.questionElapsedMs += dt;
      const q = this.scenario.questions[this.currentQuestionIndex];
      const totalQ = this.scenario.questions.length;

      // Cursor thinks across choices during thinkMs, then locks onto correctId
      if (!this.questionHit) {
        const thinkProgress = clamp(this.questionElapsedMs / Math.max(1, q.thinkMs), 0, 1);
        const stepIdx = Math.floor(thinkProgress * 4);
        if (thinkProgress > 0.78) {
          this.highlightedChoiceId = q.correctId;
        } else {
          this.highlightedChoiceId = q.choices[stepIdx % q.choices.length].id;
        }
        // Subtle barrel aim sweep during thinking
        this.launchAngleDeg = Math.round(38 + Math.sin(this.timeMs * 0.004) * 6);
      }

      if (!this.questionHit && this.questionElapsedMs >= q.thinkMs) {
        this.questionHit = true;
        this.highlightedChoiceId = q.correctId;
        this.chargeCount += 1;
        this.powerRatio = clamp(this.chargeCount / totalQ, 0, 1);
        this.launchSpeedMs = Math.round(lerp(32, 96, this.powerRatio));
        this.launchAngleDeg = 42;
        this.chargeBurstMs = 700;

        this.emitAudio({
          type: 'charge_hit',
          index: this.currentQuestionIndex,
          power: Number(this.powerRatio.toFixed(2)),
          speedMs: this.launchSpeedMs,
        });
      }

      if (this.questionElapsedMs >= q.thinkMs + this.scenario.hitHoldMs) {
        if (this.currentQuestionIndex + 1 < totalQ) {
          this.beginQuestion(this.currentQuestionIndex + 1);
        } else {
          this.phase = 'launch';
          this.phaseTimeMs = 0;
          this.emitAudio({
            type: 'cannon_fire',
            power: Number(this.powerRatio.toFixed(2)),
            speedMs: this.launchSpeedMs,
          });
        }
      }
      return;
    }

    if (this.phase === 'launch') {
      const p = clamp(this.phaseTimeMs / Math.max(1, this.scenario.launchMs), 0, 1);
      // Initial cannon barrel pop
      if (p > 0.45) {
        const sub = (p - 0.45) / 0.55;
        this.distanceMeters = sub * 18;
        this.altitudeMeters = sub * 14;
      }
      if (this.phaseTimeMs >= this.scenario.launchMs) {
        this.phase = 'flight';
        this.phaseTimeMs = 0;
      }
      return;
    }

    if (this.phase === 'flight') {
      const f = clamp(this.phaseTimeMs / Math.max(1, this.scenario.flightMs), 0, 1);
      const target = this.scenario.targetDistanceMeters;
      const [b1, b2, b3] = this.bounceFractions;

      // Distance advances fast during main flight, slows across bounces & ground roll
      let distFrac;
      let alt = 0;
      if (f < b1) {
        const u = f / b1;
        distFrac = 0.03 + 0.72 * Math.pow(u, 0.88);
        alt = 14 * (1 - u) + Math.sin(u * Math.PI) * 58;
        this.pitchRad = lerp(-0.72, 0.65, u);
      } else if (f < b2) {
        const u = (f - b1) / (b2 - b1);
        distFrac = 0.75 + 0.14 * easeOutCubic(u);
        alt = Math.sin(u * Math.PI) * 18;
        this.pitchRad = lerp(-0.5, 0.5, u);
      } else if (f < b3) {
        const u = (f - b2) / (b3 - b2);
        distFrac = 0.89 + 0.07 * easeOutCubic(u);
        alt = Math.sin(u * Math.PI) * 6.5;
        this.pitchRad = lerp(-0.3, 0.3, u);
      } else {
        const u = (f - b3) / (1 - b3);
        distFrac = 0.96 + 0.04 * easeOutCubic(u);
        alt = 0;
        this.pitchRad = 0;
        this.landed = true;
      }

      this.distanceMeters = Math.min(target, target * distFrac);
      this.altitudeMeters = Math.max(0, alt);
      this.flightStage = Math.min(3, Math.floor((this.distanceMeters / Math.max(1, target)) * 4));

      // Check sky object pass-by sparkles
      for (const obj of this.skyObjects) {
        if (!obj.boosted && this.distanceMeters >= obj.meters) {
          obj.boosted = true;
        }
      }

      // Emit bounce events right when touching down at b1, b2, b3
      for (let i = 0; i < this.bounceFractions.length; i += 1) {
        if (!this.bouncesEmitted.has(i) && f >= this.bounceFractions[i]) {
          this.bouncesEmitted.add(i);
          this.bounceFlashMs = 360;
          this.emitAudio({
            type: 'bounce',
            bounceIndex: i + 1,
            distanceMeters: Number(this.distanceMeters.toFixed(1)),
          });
        }
      }

      if (this.phaseTimeMs >= this.scenario.flightMs) {
        this.distanceMeters = target;
        this.altitudeMeters = 0;
        this.landed = true;
        this.phase = 'finishHold';
        this.phaseTimeMs = 0;
        this.emitAudio({
          type: 'finish',
          distanceMeters: target,
        });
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
    const q = this.scenario.questions[this.currentQuestionIndex] ?? null;
    return {
      version: RENDER_API_VERSION,
      gameId: GAME_ID,
      phase: this.phase,
      finished: this.finished,
      timeMs: Math.round(this.timeMs),
      phaseTimeMs: Math.round(this.phaseTimeMs),
      totalDurationMs: this.totalDurationMs,
      currentQuestionIndex: this.currentQuestionIndex,
      totalQuestions: this.scenario.questions.length,
      currentQuestion: q ? { ...q, choices: q.choices.map((c) => ({ ...c })) } : null,
      questionElapsedMs: Math.round(this.questionElapsedMs),
      questionHit: this.questionHit,
      highlightedChoiceId: this.highlightedChoiceId,
      chargeCount: this.chargeCount,
      powerRatio: Number(this.powerRatio.toFixed(3)),
      launchSpeedMs: this.launchSpeedMs,
      launchAngleDeg: this.launchAngleDeg,
      chargeBurstMs: Math.round(this.chargeBurstMs),
      targetDistanceMeters: this.scenario.targetDistanceMeters,
      distanceMeters: Number(this.distanceMeters.toFixed(1)),
      altitudeMeters: Number(this.altitudeMeters.toFixed(1)),
      pitchRad: Number(this.pitchRad.toFixed(3)),
      flightProgress: this.phase === 'flight' ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.flightMs), 0, 1) : (this.phase === 'finishHold' ? 1 : 0),
      launchProgress: this.phase === 'launch' ? clamp(this.phaseTimeMs / Math.max(1, this.scenario.launchMs), 0, 1) : 0,
      flightStage: this.flightStage,
      bounceCount: this.bouncesEmitted.size,
      bounceFlashMs: Math.round(this.bounceFlashMs),
      landed: this.landed,
      skyObjects: this.skyObjects.map((o) => ({ ...o })),
    };
  }
}
