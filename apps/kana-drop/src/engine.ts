import { SeededRandom, clamp } from '@kami-nihongo/game-core';
import {
  GAME_CONFIG as C,
  getComboMilestoneHit,
  getComboMultiplier,
  getDifficultyStage,
  type ComboMilestone,
} from './config.js';
import { DropQuestionDeck, MODES, type DropQuestion, type GameModeId } from './data/index.js';
import type { GameRunResult, WrongCatch } from './storage.js';

export type EnginePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';
export type PlayerPose = 'idle' | 'walk' | 'joy' | 'power' | 'damage' | 'defeated';
export type PlayerFacing = -1 | 1;

export interface MovementInput {
  readonly left: boolean;
  readonly right: boolean;
}

export interface FallingObject {
  readonly id: number;
  readonly text: string;
  readonly isCorrect: boolean;
  x: number;
  y: number;
  readonly width: number;
  readonly height: number;
  readonly vy: number;
  readonly swayPhase: number;
  readonly swayAmp: number;
  readonly styleVariant: number;
}

export type EngineEvent =
  | { readonly type: 'countdown_step'; readonly label: string }
  | { readonly type: 'game_start' }
  | {
      readonly type: 'catch_correct';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly points: number;
      readonly combo: number;
      readonly multiplier: number;
    }
  | {
      readonly type: 'combo_milestone';
      readonly milestone: ComboMilestone;
      readonly combo: number;
    }
  | {
      readonly type: 'catch_wrong';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly livesLeft: number;
    }
  | { readonly type: 'miss_correct'; readonly x: number; readonly text: string }
  | { readonly type: 'wave_cleared'; readonly objects: ReadonlyArray<{ x: number; y: number }> }
  | { readonly type: 'game_end'; readonly result: GameRunResult };

export interface EngineSnapshot {
  readonly mode: GameModeId;
  readonly phase: EnginePhase;
  readonly countdownLabel: string | null;
  readonly score: number;
  readonly lives: number;
  readonly maxLives: number;
  readonly timeLeftSec: number;
  readonly elapsedSec: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly multiplier: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly missedCorrectCount: number;
  readonly difficultyLevel: number;
  readonly currentQuestion: DropQuestion | null;
  readonly playerX: number;
  readonly playerY: number;
  readonly playerFacing: PlayerFacing;
  readonly playerPose: PlayerPose;
  readonly playerSuperForm: boolean;
  readonly damageInvulnTimer: number;
  readonly walkAnimSec: number;
  readonly objects: readonly FallingObject[];
  readonly endReason: 'time_up' | 'game_over' | null;
}

const COUNTDOWN_LABELS = ['3', '2', '1', 'START!'] as const;

export class KanaDropEngine {
  private readonly mode: GameModeId;
  private readonly random: SeededRandom;
  private readonly deck: DropQuestionDeck;

  private phase: EnginePhase = 'COUNTDOWN';
  private pausedFromPhase: 'COUNTDOWN' | 'PLAYING' = 'PLAYING';
  private countdownIndex = 0;
  private countdownTimer: number = C.countdownStepSec;

  private score = 0;
  private lives: number = C.initialLives;
  private timeLeftSec: number = C.roundDurationSec;
  private elapsedSec = 0;
  private combo = 0;
  private maxCombo = 0;
  private correctCount = 0;
  private mistakes: WrongCatch[] = [];
  private missedCorrectCount = 0;
  private difficultyLevel = 1;
  private endReason: 'time_up' | 'game_over' | null = null;
  private runResult: GameRunResult | null = null;

  private playerX: number = C.worldWidth / 2;
  private playerFacing: PlayerFacing = 1;
  private playerPose: PlayerPose = 'idle';
  private poseLockTimer = 0;
  private damageInvulnTimer = 0;
  private walkAnimSec = 0;

  private currentQuestion: DropQuestion | null = null;
  private objects: FallingObject[] = [];
  private nextObjectId = 1;
  private waveSpawnTimer = 0;
  private awaitingSpawn = false;
  private respawnSameQuestion = false;

  constructor(mode: GameModeId, seed = Date.now()) {
    this.mode = mode;
    this.random = new SeededRandom(seed);
    this.deck = new DropQuestionDeck(MODES[mode].questions, this.random);
    this.currentQuestion = this.deck.next();
  }

  getSnapshot(): EngineSnapshot {
    return {
      mode: this.mode,
      phase: this.phase,
      countdownLabel:
        this.phase === 'COUNTDOWN' ? (COUNTDOWN_LABELS[this.countdownIndex] ?? null) : null,
      score: this.score,
      lives: this.lives,
      maxLives: C.initialLives,
      timeLeftSec: this.timeLeftSec,
      elapsedSec: this.elapsedSec,
      combo: this.combo,
      maxCombo: this.maxCombo,
      multiplier: getComboMultiplier(this.combo),
      correctCount: this.correctCount,
      wrongCount: this.mistakes.length,
      missedCorrectCount: this.missedCorrectCount,
      difficultyLevel: this.difficultyLevel,
      currentQuestion: this.currentQuestion,
      playerX: this.playerX,
      playerY: C.playerY,
      playerFacing: this.playerFacing,
      playerPose: this.playerPose,
      playerSuperForm: this.combo >= 20,
      damageInvulnTimer: this.damageInvulnTimer,
      walkAnimSec: this.walkAnimSec,
      objects: this.objects,
      endReason: this.endReason,
    };
  }

  getRunResult(): GameRunResult | null {
    return this.runResult;
  }

  pause(): boolean {
    if (this.phase !== 'PLAYING' && this.phase !== 'COUNTDOWN') return false;
    this.pausedFromPhase = this.phase;
    this.phase = 'PAUSED';
    return true;
  }

  resume(): boolean {
    if (this.phase !== 'PAUSED') return false;
    this.phase = this.pausedFromPhase;
    return true;
  }

  /**
   * Advances simulation by `rawDtSec` seconds (clamped to prevent huge jumps).
   * Returns all gameplay events generated during this tick.
   */
  step(rawDtSec: number, input: MovementInput): EngineEvent[] {
    if (this.phase === 'PAUSED' || this.phase === 'FINISHED') {
      return [];
    }

    const dt = clamp(rawDtSec, 0, C.maxDeltaSec);
    if (dt <= 0) return [];

    const events: EngineEvent[] = [];

    if (this.phase === 'COUNTDOWN') {
      this.countdownTimer -= dt;
      if (this.countdownTimer <= 0) {
        this.countdownIndex += 1;
        if (this.countdownIndex < COUNTDOWN_LABELS.length) {
          const isGo = this.countdownIndex === COUNTDOWN_LABELS.length - 1;
          this.countdownTimer = isGo ? C.countdownGoSec : C.countdownStepSec;
          events.push({ type: 'countdown_step', label: COUNTDOWN_LABELS[this.countdownIndex]! });
        } else {
          this.phase = 'PLAYING';
          events.push({ type: 'game_start' });
          this.spawnWaveForCurrentQuestion();
        }
      }
      return events;
    }

    // PLAYING phase
    this.elapsedSec += dt;
    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);

    if (this.damageInvulnTimer > 0) {
      this.damageInvulnTimer = Math.max(0, this.damageInvulnTimer - dt);
    }

    // Update player movement
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      this.playerX = clamp(
        this.playerX + dir * C.playerSpeed * dt,
        C.playerMarginX,
        C.worldWidth - C.playerMarginX,
      );
      this.playerFacing = dir > 0 ? 1 : -1;
      this.walkAnimSec += dt;
    }

    if (this.poseLockTimer > 0) {
      this.poseLockTimer = Math.max(0, this.poseLockTimer - dt);
      if (this.poseLockTimer === 0) {
        this.playerPose = dir !== 0 ? 'walk' : 'idle';
      }
    } else {
      this.playerPose = dir !== 0 ? 'walk' : 'idle';
    }

    // Update difficulty tier
    const stage = getDifficultyStage(this.elapsedSec, this.correctCount);
    this.difficultyLevel = stage.level;

    // Handle wave respawn timer
    if (this.awaitingSpawn) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0) {
        this.awaitingSpawn = false;
        if (!this.respawnSameQuestion) {
          this.currentQuestion = this.deck.next();
        }
        this.respawnSameQuestion = false;
        if (this.objects.length > 0) {
          events.push({
            type: 'wave_cleared',
            objects: this.objects.map((o) => ({ x: o.x, y: o.y })),
          });
          this.objects = [];
        }
        this.spawnWaveForCurrentQuestion();
      }
    } else if (!this.objects.some((o) => o.isCorrect)) {
      // Defensive invariant: never leave an active round without the correct tile
      this.spawnWaveForCurrentQuestion();
    }

    // Move falling objects
    for (const obj of this.objects) {
      obj.y += obj.vy * dt;
    }

    // 1. Check correct object catch FIRST (generous & fair priority)
    let caughtCorrectIndex = -1;
    for (let i = 0; i < this.objects.length; i++) {
      const obj = this.objects[i]!;
      if (!obj.isCorrect) continue;
      if (this.intersectsPlayer(obj, C.correctCatchRadiusX, C.correctCatchRadiusY)) {
        caughtCorrectIndex = i;
        break;
      }
    }

    if (caughtCorrectIndex >= 0) {
      const caught = this.objects[caughtCorrectIndex]!;
      this.correctCount += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const multiplier = getComboMultiplier(this.combo);
      const points = Math.round(C.basePoints * multiplier);
      this.score += points;

      const milestone = getComboMilestoneHit(this.combo);
      this.playerPose = milestone && (milestone.tier === 'flashy' || milestone.tier === 'special')
        ? 'power'
        : 'joy';
      this.poseLockTimer = 0.42;

      events.push({
        type: 'catch_correct',
        x: caught.x,
        y: caught.y,
        text: caught.text,
        points,
        combo: this.combo,
        multiplier,
      });

      if (milestone) {
        events.push({ type: 'combo_milestone', milestone, combo: this.combo });
      }

      const clearedPositions = this.objects
        .filter((_, idx) => idx !== caughtCorrectIndex)
        .map((o) => ({ x: o.x, y: o.y }));
      this.objects = [];
      if (clearedPositions.length > 0) {
        events.push({ type: 'wave_cleared', objects: clearedPositions });
      }

      // Immediately prepare the next question so prompt updates right away
      this.currentQuestion = this.deck.next();
      this.awaitingSpawn = true;
      this.respawnSameQuestion = true; // already advanced above
      this.waveSpawnTimer = C.nextWaveDelaySec;
    } else {
      // 2. Check wrong object catches & floor exits
      const remaining: FallingObject[] = [];
      let tookDamageThisTick = false;

      for (const obj of this.objects) {
        // Wrong catch check
        if (
          !obj.isCorrect &&
          !tookDamageThisTick &&
          this.damageInvulnTimer <= 0 &&
          this.intersectsPlayer(obj, C.wrongCatchRadiusX, C.wrongCatchRadiusY)
        ) {
          tookDamageThisTick = true;
          const question = this.currentQuestion!;
          this.mistakes.unshift({ prompt: question.prompt, caught: obj.text, answer: question.answer });
          this.lives = Math.max(0, this.lives - 1);
          this.combo = 0;
          this.damageInvulnTimer = C.damageInvulnSec;
          this.playerPose = this.lives <= 0 ? 'defeated' : 'damage';
          this.poseLockTimer = 0.46;

          events.push({
            type: 'catch_wrong',
            x: obj.x,
            y: obj.y,
            text: obj.text,
            livesLeft: this.lives,
          });
          continue;
        }

        // Ground exit check
        if (obj.y > C.groundY + 24) {
          if (obj.isCorrect) {
            this.missedCorrectCount += 1;
            this.combo = 0;
            events.push({ type: 'miss_correct', x: obj.x, text: obj.text });
            // Same question stays active and respawns its correct answer
            this.awaitingSpawn = true;
            this.respawnSameQuestion = true;
            this.waveSpawnTimer = C.respawnAfterMissDelaySec;
          }
          // Wrong object exiting ground has zero penalty
          continue;
        }

        remaining.push(obj);
      }

      this.objects = remaining;
    }

    // 3. Check end conditions
    if (this.lives <= 0) {
      this.finishRun('game_over', events);
    } else if (this.timeLeftSec <= 0) {
      this.finishRun('time_up', events);
    }

    return events;
  }

  /**
   * Computes the horizontal interval that is guaranteed reachable by the player
   * before a tile falling at `fallSpeed` from `spawnY` reaches `playerY`.
   */
  computeReachableRange(spawnY: number, fallSpeed: number): { minX: number; maxX: number } {
    const dy = Math.max(1, C.playerY - spawnY);
    const fallTimeSec = dy / fallSpeed;
    const travelSec = Math.max(0.2, fallTimeSec - C.reachReactionMarginSec);
    const maxReach = C.playerSpeed * travelSec * C.reachSafetyFactor;

    const minBound = C.objectMarginX;
    const maxBound = C.worldWidth - C.objectMarginX;
    return {
      minX: clamp(this.playerX - maxReach, minBound, maxBound),
      maxX: clamp(this.playerX + maxReach, minBound, maxBound),
    };
  }

  /**
   * Spawns a new wave for `currentQuestion` with mathematically guaranteed
   * catchability for the correct tile and non-overlapping lane separation.
   */
  private spawnWaveForCurrentQuestion(): void {
    const question = this.currentQuestion;
    if (!question) return;

    const modeDef = MODES[this.mode];
    const stage = getDifficultyStage(this.elapsedSec, this.correctCount);
    const tileWidth = modeDef.wideTiles ? C.objectWidthWord : C.objectWidthKana;
    const tileHeight = C.objectHeight;
    const count = modeDef.wideTiles ? Math.min(stage.objectCount, 4) : stage.objectCount;

    const distractors = this.deck.pickDistractors(question, count - 1, stage.similarChance);
    const totalCount = 1 + distractors.length;

    const marginX = Math.max(C.objectMarginX, Math.ceil(tileWidth / 2) + 12);
    const usableWidth = C.worldWidth - marginX * 2;
    const slotWidth = usableWidth / totalCount;

    // Build evenly distributed horizontal lane centers with gentle jitter
    const laneXs: number[] = [];
    for (let i = 0; i < totalCount; i++) {
      const slotCenter = marginX + slotWidth * (i + 0.5);
      const maxJitter = Math.max(0, (slotWidth - tileWidth) * 0.28);
      const jitter = (this.random.next() * 2 - 1) * maxJitter;
      laneXs.push(clamp(slotCenter + jitter, marginX, C.worldWidth - marginX));
    }

    // Ensure the correct object falls in a reachable X coordinate
    const correctVy = stage.fallSpeed;
    const correctSpawnY = C.objectSpawnY;
    const reachable = this.computeReachableRange(correctSpawnY, correctVy);

    // Filter lanes inside the reachable range
    const reachableLaneIndices: number[] = [];
    for (let i = 0; i < laneXs.length; i++) {
      const lx = laneXs[i]!;
      if (lx >= reachable.minX && lx <= reachable.maxX) {
        reachableLaneIndices.push(i);
      }
    }

    let correctLaneIndex: number;
    if (reachableLaneIndices.length > 0) {
      correctLaneIndex = this.random.pick(reachableLaneIndices);
    } else {
      // Fallback: pick the lane closest to the reachable interval and clamp its X
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < laneXs.length; i++) {
        const clampedX = clamp(laneXs[i]!, reachable.minX, reachable.maxX);
        const dist = Math.abs(laneXs[i]! - clampedX);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      correctLaneIndex = bestIdx;
      laneXs[correctLaneIndex] = clamp(laneXs[correctLaneIndex]!, reachable.minX, reachable.maxX);
    }

    // Give beginners an early look at the answer. Later slots add travel time.
    const order = this.random.shuffle(Array.from({ length: totalCount }, (_, i) => i));
    if (stage.level < 4 && order[correctLaneIndex]! > 1) {
      const frontSlot = this.random.int(0, Math.min(1, totalCount - 1));
      const swapIdx = order.indexOf(frontSlot);
      if (swapIdx >= 0) {
        order[swapIdx] = order[correctLaneIndex]!;
        order[correctLaneIndex] = frontSlot;
      }
    }
    const distractorQueue = [...distractors];

    const spawned: FallingObject[] = [];
    const correctX = laneXs[correctLaneIndex]!;

    for (let i = 0; i < totalCount; i++) {
      const isCorrect = i === correctLaneIndex;
      const text = isCorrect ? question.answer : distractorQueue.shift()!;
      const staggerIndex = order[i]!;
      const yOffset = staggerIndex * stage.staggerSec * stage.fallSpeed;

      // Avoid any active objects already occupying the top area from overlapping
      let spawnY = C.objectSpawnY - yOffset;
      let x = laneXs[i]!;

      // Guarantee wrong tiles do not crowd the exact X column of the correct tile
      if (!isCorrect && Math.abs(x - correctX) < tileWidth + 8) {
        const pushDir = x >= correctX ? 1 : -1;
        const nudged = clamp(
          correctX + pushDir * (tileWidth + 10),
          marginX,
          C.worldWidth - marginX,
        );
        if (Math.abs(nudged - correctX) >= tileWidth + 6) {
          x = nudged;
        } else {
          // If near wall, add extra vertical separation so player has clean space
          spawnY -= tileHeight * 1.6;
        }
      }

      const speedVariance = isCorrect
        ? 1
        : 0.96 + this.random.next() * (C.maxFallSpeedFactor - 0.96);

      spawned.push({
        id: this.nextObjectId++,
        text,
        isCorrect,
        x,
        y: spawnY,
        width: tileWidth,
        height: tileHeight,
        vy: stage.fallSpeed * speedVariance,
        swayPhase: this.random.next() * Math.PI * 2,
        swayAmp: isCorrect ? 2.5 : 3.5,
        styleVariant: this.random.int(0, 3),
      });
    }

    // Ensure no two spawned tiles overlap each other in (x, y)
    for (let i = 0; i < spawned.length; i++) {
      const a = spawned[i]!;
      for (let j = i + 1; j < spawned.length; j++) {
        const b = spawned[j]!;
        const xOverlap = Math.abs(a.x - b.x) < tileWidth + 8;
        const yOverlap = Math.abs(a.y - b.y) < tileHeight + 20;
        if (xOverlap && yOverlap) {
          // Shift the non-correct tile higher so the correct tile's reachability is untouched
          const mover = b.isCorrect ? a : b;
          const anchor = mover === a ? b : a;
          mover.y = anchor.y - (tileHeight + 28);
        }
      }
    }

    this.objects = spawned;
  }

  private intersectsPlayer(obj: FallingObject, radiusX: number, radiusY: number): boolean {
    const dx = Math.abs(obj.x - this.playerX);
    const dy = Math.abs(obj.y - C.playerY);
    const halfW = obj.width * 0.44;
    const halfH = obj.height * 0.44;
    return dx <= radiusX + halfW && dy <= radiusY + halfH;
  }

  private finishRun(reason: 'time_up' | 'game_over', events: EngineEvent[]): void {
    this.phase = 'FINISHED';
    this.endReason = reason;
    if (reason === 'game_over') {
      this.playerPose = 'defeated';
    }
    this.runResult = {
      schemaVersion: 1,
      gameId: C.gameId,
      mode: this.mode,
      score: this.score,
      correctCount: this.correctCount,
      wrongCount: this.mistakes.length,
      mistakes: this.mistakes,
      missedCorrectCount: this.missedCorrectCount,
      maxCombo: this.maxCombo,
      durationSec: Number(this.elapsedSec.toFixed(2)),
      difficultyReached: this.difficultyLevel,
      endReason: reason,
      completedAtIso: new Date().toISOString(),
    };
    events.push({ type: 'game_end', result: this.runResult });
  }
}
