import { DEFAULT_BATTLE_CONFIG } from './data/battleConfig.js';
import {
  getCharacterDefinition,
  getFormDefinition,
  getSkillDefinition,
} from './data/characters.js';
import { getEnemyDefinition, WAVE_DEFINITIONS } from './data/enemies.js';
import { QUESTIONS_BY_LEVEL } from './data/questions.js';
import { QuestionAdapter } from './questionAdapter.js';
import type {
  ActiveQuestionState,
  ActiveResolutionState,
  AllyUnitState,
  AnswerLogEntry,
  BattleConfig,
  BattleEvent,
  BattleMetrics,
  BattleOutcome,
  BattlePhase,
  BattleResultSummary,
  BattleSnapshot,
  EnemyActionDefinition,
  EnemyDefinition,
  EnemyIntent,
  EnemyUnitState,
  QuestionFeedbackState,
  ReadingLevel,
  ReadingQuestion,
  SelectedCommandDraft,
  SkillDefinition,
  SkillUsability,
  TimedStatus,
  TimedStatusKind,
  WaveDefinition,
  WaveTransitionState,
} from './types.js';

export function roundHalfUp(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value + 0.5);
}

export interface BattleEngineOptions {
  readonly level?: ReadingLevel;
  readonly config?: Partial<BattleConfig>;
  readonly waves?: readonly WaveDefinition[];
  readonly questionsByLevel?: Partial<Record<ReadingLevel, readonly ReadingQuestion[]>>;
  readonly questionSeed?: number;
}

interface PendingEnemyExecution {
  readonly enemyInstanceId: string;
  readonly intent: EnemyIntent;
}

let globalSessionCounter = 0;

export class BattleEngine {
  readonly config: BattleConfig;
  readonly waves: readonly WaveDefinition[];
  private readonly questionsByLevel: Record<ReadingLevel, readonly ReadingQuestion[]>;
  private readonly questionSeedBase: number | undefined;

  private sessionId = 0;
  private level: ReadingLevel;
  private phase: BattlePhase = 'SETUP';
  private paused = false;

  private waveIndex = 0;
  private ep = 0;
  private defeatTurns = 0;
  private battleElapsedMs = 0;
  private realElapsedMs = 0;
  private tickAccumulatorMs = 0;

  private allies: AllyUnitState[] = [];
  private enemies: EnemyUnitState[] = [];
  private actionQueue: string[] = [];
  private activeActorId: string | null = null;
  private activeActorWasHeld = false;
  private commandDraft: SelectedCommandDraft | null = null;

  private questionAdapter: QuestionAdapter | null = null;
  private encounterCounter = 0;
  private answeredEncounterIds = new Set<string>();
  private activeQuestion: ActiveQuestionState | null = null;
  private activeFeedback: QuestionFeedbackState | null = null;
  private pendingEnemyExecution: PendingEnemyExecution | null = null;

  private actionCounter = 0;
  private eventCounter = 0;
  private activeResolution: ActiveResolutionState | null = null;
  private waveTransition: WaveTransitionState | null = null;

  private answerLogs: AnswerLogEntry[] = [];
  private recentLog: string[] = [];
  private result: BattleResultSummary | null = null;
  private metrics: BattleMetrics;

  constructor(options: BattleEngineOptions = {}) {
    this.config = {
      ...DEFAULT_BATTLE_CONFIG,
      ...options.config,
      questionReward: {
        ...DEFAULT_BATTLE_CONFIG.questionReward,
        ...options.config?.questionReward,
      },
      stateDurations: {
        ...DEFAULT_BATTLE_CONFIG.stateDurations,
        ...options.config?.stateDurations,
      },
    };
    this.waves = options.waves ?? WAVE_DEFINITIONS;
    this.questionsByLevel = {
      N5: options.questionsByLevel?.N5 ?? QUESTIONS_BY_LEVEL.N5,
      N4: options.questionsByLevel?.N4 ?? QUESTIONS_BY_LEVEL.N4,
    };
    this.questionSeedBase = options.questionSeed;
    this.level = options.level ?? 'N5';
    this.metrics = this.createEmptyMetrics();
  }

  private createEmptyMetrics(): BattleMetrics {
    return {
      normalAttacks: 0,
      skillUses: 0,
      guards: 0,
      waits: 0,
      transforms: 0,
      allyKos: 0,
      revives: 0,
      epSpent: 0,
      epRawEarned: 0,
      epActualEarned: 0,
      epOverflow: 0,
      epZeroTurns: 0,
      waveDurationsMs: this.waves.map(() => 0),
      waveLogicalMs: this.waves.map(() => 0),
      waveQuestions: this.waves.map(() => 0),
    };
  }

  startBattle(level: ReadingLevel = this.level, seedOverride?: number): BattleSnapshot {
    const pool = this.questionsByLevel[level];
    const seed = seedOverride ?? this.questionSeedBase ?? (Date.now() ^ (++globalSessionCounter * 2654435761));
    // Validate and construct adapter BEFORE mutating battle state so invalid pools fail cleanly.
    const adapter = new QuestionAdapter(level, pool, seed);

    this.sessionId = ++globalSessionCounter;
    this.level = level;
    this.questionAdapter = adapter;
    this.phase = 'RUNNING';
    this.paused = false;

    this.waveIndex = 0;
    this.ep = this.config.initialEp;
    this.defeatTurns = 0;
    this.battleElapsedMs = 0;
    this.realElapsedMs = 0;
    this.tickAccumulatorMs = 0;

    this.actionQueue = [];
    this.activeActorId = null;
    this.activeActorWasHeld = false;
    this.commandDraft = null;
    this.encounterCounter = 0;
    this.answeredEncounterIds = new Set();
    this.activeQuestion = null;
    this.activeFeedback = null;
    this.pendingEnemyExecution = null;
    this.actionCounter = 0;
    this.eventCounter = 0;
    this.activeResolution = null;
    this.waveTransition = null;
    this.answerLogs = [];
    this.recentLog = [];
    this.result = null;
    this.metrics = this.createEmptyMetrics();

    this.allies = this.config.partyCharacterIds.map((characterId, slot) => {
      const charDef = getCharacterDefinition(characterId);
      const initialForm = getFormDefinition(charDef.initialFormId);
      return {
        instanceId: `ally-${slot}-${characterId}`,
        characterId,
        slot,
        formId: initialForm.formId,
        hp: initialForm.maxHp,
        maxHp: initialForm.maxHp,
        atb: 0,
        readyState: 'CHARGING',
        alive: true,
        guarding: false,
        shadowClone: false,
        statuses: [],
        transformedHistory: [initialForm.formId],
      };
    });

    this.spawnWave(0);
    this.pushLog(`戦闘開始！ ${this.currentWave().title}`);
    return this.getSnapshot();
  }

  resetToSetup(): BattleSnapshot {
    this.sessionId = ++globalSessionCounter;
    this.phase = 'SETUP';
    this.paused = false;
    this.actionQueue = [];
    this.activeActorId = null;
    this.activeActorWasHeld = false;
    this.commandDraft = null;
    this.activeQuestion = null;
    this.activeFeedback = null;
    this.pendingEnemyExecution = null;
    this.activeResolution = null;
    this.waveTransition = null;
    this.tickAccumulatorMs = 0;
    return this.getSnapshot();
  }

  getPhase(): BattlePhase {
    return this.phase;
  }

  isPaused(): boolean {
    return this.paused;
  }

  pause(): boolean {
    if (
      this.phase === 'SETUP' ||
      this.phase === 'RESULT' ||
      this.phase === 'REVIEW' ||
      this.paused
    ) {
      return false;
    }
    this.paused = true;
    return true;
  }

  resume(): boolean {
    if (!this.paused) return false;
    this.paused = false;
    return true;
  }

  retire(): BattleSnapshot {
    if (this.phase === 'SETUP' || this.phase === 'RESULT' || this.phase === 'REVIEW') {
      return this.getSnapshot();
    }
    this.paused = false;
    // Unanswered active question is NOT counted toward defeatTurns or answerLogs.
    this.activeQuestion = null;
    this.activeFeedback = null;
    this.pendingEnemyExecution = null;
    this.activeResolution = null;
    this.waveTransition = null;
    this.commandDraft = null;
    this.activeActorId = null;
    this.actionQueue = [];
    this.finalizeBattle('retire');
    return this.getSnapshot();
  }

  openReview(): boolean {
    if (this.phase !== 'RESULT') return false;
    this.phase = 'REVIEW';
    return true;
  }

  closeReview(): boolean {
    if (this.phase !== 'REVIEW') return false;
    this.phase = 'RESULT';
    return true;
  }

  /**
   * Advance logical time deterministically.
   * Safe against variable frame rates via fixed logical tick slices.
   */
  step(deltaMs: number): BattleSnapshot {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
      return this.getSnapshot();
    }
    if (
      this.paused ||
      this.phase === 'SETUP' ||
      this.phase === 'RESULT' ||
      this.phase === 'REVIEW'
    ) {
      return this.getSnapshot();
    }

    this.realElapsedMs += deltaMs;
    if (this.waveIndex < this.metrics.waveDurationsMs.length) {
      this.metrics.waveDurationsMs[this.waveIndex] =
        (this.metrics.waveDurationsMs[this.waveIndex] ?? 0) + deltaMs;
    }

    if (this.phase === 'QUESTION') {
      if (this.activeQuestion && !this.activeQuestion.answered) {
        this.activeQuestion.elapsedAnswerMs += deltaMs;
      }
      return this.getSnapshot();
    }

    if (this.phase === 'FEEDBACK') {
      if (this.activeFeedback) {
        const nextRemaining = this.activeFeedback.remainingMs - deltaMs;
        if (nextRemaining <= 0) {
          this.completeFeedback();
        } else {
          this.activeFeedback = { ...this.activeFeedback, remainingMs: nextRemaining };
        }
      }
      return this.getSnapshot();
    }

    if (this.phase === 'RESOLVING') {
      if (this.activeResolution) {
        const nextRemaining = this.activeResolution.remainingMs - deltaMs;
        if (nextRemaining <= 0) {
          this.completeResolution();
        } else {
          this.activeResolution = { ...this.activeResolution, remainingMs: nextRemaining };
        }
      }
      return this.getSnapshot();
    }

    if (this.phase === 'WAVE_TRANSITION') {
      if (this.waveTransition) {
        const nextRemaining = this.waveTransition.remainingMs - deltaMs;
        if (nextRemaining <= 0) {
          this.completeWaveTransition();
        } else {
          this.waveTransition = { ...this.waveTransition, remainingMs: nextRemaining };
        }
      }
      return this.getSnapshot();
    }

    if (this.phase === 'COMMAND' || this.phase === 'TARGET') {
      return this.getSnapshot();
    }

    // RUNNING: accumulate fixed logical ticks.
    this.tickAccumulatorMs += deltaMs;
    const tickMs = this.config.logicTickMs;

    while (this.phase === 'RUNNING' && this.tickAccumulatorMs >= tickMs) {
      this.tickAccumulatorMs -= tickMs;
      this.processLogicalTick(tickMs);
      if (this.actionQueue.length > 0) {
        // Discard leftover sub-frame accumulation when stopping RUNNING for an action.
        this.tickAccumulatorMs = 0;
        this.processNextQueueItem();
        break;
      }
    }

    return this.getSnapshot();
  }

  private processLogicalTick(tickMs: number): void {
    const dtSec = tickMs / 1000;
    const arrivals: {
      instanceId: string;
      side: 'enemy' | 'ally';
      slot: number;
      arrivalFraction: number;
    }[] = [];

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.readyState !== 'CHARGING') continue;
      const spd = this.getEnemyEffectiveSpd(enemy);
      const gain = dtSec * spd * this.config.atbRate;
      const prev = enemy.atb;
      const next = prev + gain;
      if (next >= 100) {
        const arrivalFraction = gain > 0 ? Math.max(0, (100 - prev) / gain) : 0;
        enemy.atb = 100;
        enemy.readyState = 'READY';
        arrivals.push({
          instanceId: enemy.instanceId,
          side: 'enemy',
          slot: enemy.slot,
          arrivalFraction,
        });
      } else {
        enemy.atb = next;
      }
    }

    for (const ally of this.allies) {
      if (!ally.alive || ally.readyState !== 'CHARGING') continue;
      const spd = this.getAllyEffectiveSpd(ally);
      const gain = dtSec * spd * this.config.atbRate;
      const prev = ally.atb;
      const next = prev + gain;
      if (next >= 100) {
        const arrivalFraction = gain > 0 ? Math.max(0, (100 - prev) / gain) : 0;
        ally.atb = 100;
        ally.readyState = 'READY';
        arrivals.push({
          instanceId: ally.instanceId,
          side: 'ally',
          slot: ally.slot,
          arrivalFraction,
        });
      } else {
        ally.atb = next;
      }
    }

    this.battleElapsedMs += tickMs;
    if (this.waveIndex < this.metrics.waveLogicalMs.length) {
      this.metrics.waveLogicalMs[this.waveIndex] =
        (this.metrics.waveLogicalMs[this.waveIndex] ?? 0) + tickMs;
    }

    if (arrivals.length > 0) {
      arrivals.sort((a, b) => {
        if (Math.abs(a.arrivalFraction - b.arrivalFraction) > 1e-9) {
          return a.arrivalFraction - b.arrivalFraction;
        }
        // Same tick & simultaneous arrival: enemy priority, then fixed slot order.
        if (a.side !== b.side) {
          return a.side === 'enemy' ? -1 : 1;
        }
        return a.slot - b.slot;
      });

      for (const item of arrivals) {
        if (!this.actionQueue.includes(item.instanceId)) {
          this.actionQueue.push(item.instanceId);
        }
      }
    }
  }

  private processNextQueueItem(): void {
    this.pruneDeadFromQueue();

    while (this.actionQueue.length > 0) {
      const nextId = this.actionQueue.shift()!;
      const ally = this.allies.find((a) => a.instanceId === nextId);
      if (ally) {
        if (!ally.alive || ally.readyState !== 'READY') continue;
        this.activeActorId = ally.instanceId;
        this.activeActorWasHeld = false;
        this.commandDraft = null;
        this.phase = 'COMMAND';
        if (this.ep === 0) {
          this.metrics.epZeroTurns += 1;
        }
        return;
      }

      const enemy = this.enemies.find((e) => e.instanceId === nextId);
      if (enemy) {
        if (!enemy.alive || enemy.readyState !== 'READY') continue;
        this.beginEnemyTurn(enemy);
        return;
      }
    }

    this.activeActorId = null;
    this.activeActorWasHeld = false;
    this.commandDraft = null;
    this.phase = 'RUNNING';
  }

  /**
   * Manually open command menu for a HELD ally during RUNNING.
   * Cannot interrupt ongoing enemy turns, questions, or other ally commands.
   */
  selectHeldAlly(allyInstanceId: string): boolean {
    if (this.paused || this.phase !== 'RUNNING') return false;
    const ally = this.allies.find((a) => a.instanceId === allyInstanceId);
    if (!ally || !ally.alive || ally.readyState !== 'HELD') return false;

    this.tickAccumulatorMs = 0;
    this.activeActorId = ally.instanceId;
    this.activeActorWasHeld = true;
    this.commandDraft = null;
    this.phase = 'COMMAND';
    return true;
  }

  /**
   * Returns usability status for every skill of the given ally's current form.
   */
  getAllySkillUsability(allyInstanceId: string): SkillUsability[] {
    const ally = this.allies.find((a) => a.instanceId === allyInstanceId);
    if (!ally || !ally.alive) return [];
    const form = getFormDefinition(ally.formId);
    return form.skillIds.map((skillId) => {
      const skill = getSkillDefinition(skillId);
      return this.evaluateSkillUsability(ally, skill);
    });
  }

  private evaluateSkillUsability(ally: AllyUnitState, skill: SkillDefinition): SkillUsability {
    // Check EP
    if (this.ep < skill.epCost) {
      return {
        skill,
        usable: false,
        reason: `EP不足（必要:${skill.epCost}）`,
        validTargetIds: [],
      };
    }

    // Check effect-specific constraints
    for (const eff of skill.effects) {
      if (eff.type === 'shadow_clone' && ally.shadowClone) {
        return {
          skill,
          usable: false,
          reason: '影分身が既に有効',
          validTargetIds: [],
        };
      }
      if (eff.type === 'transform' && ally.transformedHistory.includes(eff.targetFormId)) {
        return {
          skill,
          usable: false,
          reason: '変身済み',
          validTargetIds: [],
        };
      }
    }

    const validTargetIds = this.getValidTargetIds(ally, skill);
    if (validTargetIds.length === 0) {
      let reason = '有効な対象がいない';
      if (skill.targetKind === 'ally_single_alive' || skill.targetKind === 'ally_all_alive') {
        reason = '全員HP満タン';
      } else if (skill.targetKind === 'ally_single_dead') {
        reason = '戦闘不能の味方がいない';
      } else if (skill.effects.some((e) => e.type === 'taunt')) {
        reason = '挑発可能な敵がいない';
      }
      return { skill, usable: false, reason, validTargetIds: [] };
    }

    return { skill, usable: true, validTargetIds };
  }

  private getValidTargetIds(ally: AllyUnitState, skill: SkillDefinition): string[] {
    const isHeal = skill.effects.some((e) => e.type === 'heal');
    const isTaunt = skill.effects.some((e) => e.type === 'taunt');

    switch (skill.targetKind) {
      case 'self':
        return [ally.instanceId];
      case 'enemy_single': {
        const aliveEnemies = this.enemies.filter((e) => e.alive);
        if (isTaunt) {
          return aliveEnemies
            .filter((e) => e.tauntedByAllyId !== ally.instanceId)
            .map((e) => e.instanceId);
        }
        return aliveEnemies.map((e) => e.instanceId);
      }
      case 'enemy_all':
        return this.enemies.filter((e) => e.alive).map((e) => e.instanceId);
      case 'ally_single_alive': {
        const aliveAllies = this.allies.filter((a) => a.alive);
        if (isHeal) {
          return aliveAllies.filter((a) => a.hp < a.maxHp).map((a) => a.instanceId);
        }
        return aliveAllies.map((a) => a.instanceId);
      }
      case 'ally_all_alive': {
        const aliveAllies = this.allies.filter((a) => a.alive);
        if (isHeal && aliveAllies.every((a) => a.hp >= a.maxHp)) {
          return [];
        }
        return aliveAllies.map((a) => a.instanceId);
      }
      case 'ally_single_dead':
        return this.allies.filter((a) => !a.alive).map((a) => a.instanceId);
    }
  }

  /**
   * Choose normal attack. If targetEnemyId is provided and valid, executes immediately.
   * Otherwise, if only 1 enemy is alive, auto-targets and executes immediately.
   * Otherwise enters TARGET phase.
   */
  chooseNormalAttack(targetEnemyId?: string): boolean {
    if (this.paused || (this.phase !== 'COMMAND' && this.phase !== 'TARGET')) return false;
    const ally = this.getActiveAlly();
    if (!ally) return false;

    const aliveEnemyIds = this.enemies.filter((e) => e.alive).map((e) => e.instanceId);
    if (aliveEnemyIds.length === 0) return false;

    if (targetEnemyId) {
      if (!aliveEnemyIds.includes(targetEnemyId)) return false;
      this.executeAllyNormalAttack(ally, targetEnemyId);
      return true;
    }

    if (aliveEnemyIds.length === 1) {
      this.executeAllyNormalAttack(ally, aliveEnemyIds[0]!);
      return true;
    }

    this.commandDraft = {
      actorId: ally.instanceId,
      kind: 'normal',
      targetKind: 'enemy_single',
      validTargetIds: aliveEnemyIds,
    };
    this.phase = 'TARGET';
    return true;
  }

  /**
   * Choose a skill. Self, AoE, or single-valid-target skills execute immediately.
   * Multi-choice single-target skills enter TARGET phase unless targetId is provided.
   */
  chooseSkill(skillId: string, targetId?: string): boolean {
    if (this.paused || (this.phase !== 'COMMAND' && this.phase !== 'TARGET')) return false;
    const ally = this.getActiveAlly();
    if (!ally) return false;

    const form = getFormDefinition(ally.formId);
    if (!form.skillIds.includes(skillId)) return false;

    const skill = getSkillDefinition(skillId);
    const usability = this.evaluateSkillUsability(ally, skill);
    if (!usability.usable) return false;

    if (
      skill.targetKind === 'self' ||
      skill.targetKind === 'enemy_all' ||
      skill.targetKind === 'ally_all_alive'
    ) {
      this.executeAllySkill(ally, skill, usability.validTargetIds);
      return true;
    }

    if (targetId) {
      if (!usability.validTargetIds.includes(targetId)) return false;
      this.executeAllySkill(ally, skill, [targetId]);
      return true;
    }

    if (usability.validTargetIds.length === 1) {
      this.executeAllySkill(ally, skill, [usability.validTargetIds[0]!]);
      return true;
    }

    this.commandDraft = {
      actorId: ally.instanceId,
      kind: 'skill',
      skillId: skill.skillId,
      targetKind: skill.targetKind,
      validTargetIds: usability.validTargetIds,
    };
    this.phase = 'TARGET';
    return true;
  }

  /**
   * Confirm a target while in TARGET phase.
   */
  confirmTarget(targetId: string): boolean {
    if (this.paused || this.phase !== 'TARGET' || !this.commandDraft) return false;
    const ally = this.getActiveAlly();
    if (!ally || ally.instanceId !== this.commandDraft.actorId) return false;

    if (this.commandDraft.kind === 'normal') {
      return this.chooseNormalAttack(targetId);
    }
    if (this.commandDraft.kind === 'skill' && this.commandDraft.skillId) {
      return this.chooseSkill(this.commandDraft.skillId, targetId);
    }
    return false;
  }

  /**
   * Cancel target selection back to COMMAND without spending EP or ATB.
   */
  cancelTarget(): boolean {
    if (this.paused || this.phase !== 'TARGET') return false;
    this.commandDraft = null;
    this.phase = 'COMMAND';
    return true;
  }

  /**
   * Guard: halves incoming damage until the start of this ally's next executed action.
   */
  chooseGuard(): boolean {
    if (this.paused || (this.phase !== 'COMMAND' && this.phase !== 'TARGET')) return false;
    const ally = this.getActiveAlly();
    if (!ally) return false;

    const actionId = ++this.actionCounter;
    this.commandDraft = null;
    // Step 6: clear previous guard, then apply new guard.
    ally.guarding = false;
    ally.guarding = true;
    this.metrics.guards += 1;

    const form = getFormDefinition(ally.formId);
    const events: BattleEvent[] = [
      this.makeEvent({
        kind: 'guard',
        actorId: ally.instanceId,
        targetId: ally.instanceId,
        label: `${form.displayName}は防御の構えをとった！`,
      }),
    ];
    this.pushLog(`${form.displayName}：防御`);

    // Step 8: end action (ATB 0, tick statuses).
    this.finishAllyActionState(ally);
    this.enterResolution({
      actionId,
      actorId: ally.instanceId,
      actorSide: 'ally',
      actionName: '防御',
      animationKey: 'guard',
      targetIds: [ally.instanceId],
      events,
    });
    return true;
  }

  /**
   * Wait (待機): keep ATB at 100, move to HELD, remove from auto queue.
   * Consumes no EP, does not tick status durations, does not create new EP or turns.
   */
  chooseWait(): boolean {
    if (this.paused || (this.phase !== 'COMMAND' && this.phase !== 'TARGET')) return false;
    const ally = this.getActiveAlly();
    if (!ally) return false;

    ally.atb = 100;
    ally.readyState = 'HELD';
    this.actionQueue = this.actionQueue.filter((id) => id !== ally.instanceId);
    this.commandDraft = null;
    this.activeActorId = null;
    const wasAlreadyHeld = this.activeActorWasHeld;
    this.activeActorWasHeld = false;

    if (!wasAlreadyHeld) {
      this.metrics.waits += 1;
      const form = getFormDefinition(ally.formId);
      this.pushLog(`${form.displayName}は待機した。`);
    }

    // Process remaining READY queue items; if empty, returns to RUNNING so enemies progress.
    this.processNextQueueItem();
    return true;
  }

  /**
   * Submit answer for the active reading question.
   * Guarded by encounterId to strictly prevent double submission / double EP / double turn count.
   */
  submitAnswer(encounterId: string, selectedChoiceId: string): AnswerLogEntry | null {
    if (this.paused || this.phase !== 'QUESTION' || !this.activeQuestion || !this.questionAdapter) {
      return null;
    }
    if (
      this.activeQuestion.encounterId !== encounterId ||
      this.activeQuestion.answered ||
      this.answeredEncounterIds.has(encounterId)
    ) {
      return null;
    }

    const validChoice = this.activeQuestion.displayedChoices.some((c) => c.id === selectedChoiceId);
    if (!validChoice) return null;

    this.activeQuestion.answered = true;
    this.answeredEncounterIds.add(encounterId);

    const nextTurn = this.defeatTurns + 1;
    const entry = this.questionAdapter.grade({
      encounterId,
      snapshot: this.activeQuestion.question,
      displayedChoices: this.activeQuestion.displayedChoices,
      selectedChoiceId,
      answerMs: this.activeQuestion.elapsedAnswerMs,
      currentEp: this.ep,
      maxEp: this.config.maxEp,
      rewardConfig: this.config.questionReward,
      waveIndex: this.activeQuestion.waveIndex,
      questionTurn: nextTurn,
      enemyInstanceId: this.activeQuestion.enemyInstanceId,
    });

    this.ep = Math.min(this.config.maxEp, this.ep + entry.actualEPGain);
    this.defeatTurns = nextTurn;
    this.answerLogs.push(entry);

    this.metrics.epRawEarned += entry.rawEPReward;
    this.metrics.epActualEarned += entry.actualEPGain;
    this.metrics.epOverflow += Math.max(0, entry.rawEPReward - entry.actualEPGain);
    if (this.waveIndex < this.metrics.waveQuestions.length) {
      this.metrics.waveQuestions[this.waveIndex] =
        (this.metrics.waveQuestions[this.waveIndex] ?? 0) + 1;
    }

    const epText =
      entry.actualEPGain < entry.rawEPReward
        ? `EP+${entry.actualEPGain}（理論+${entry.rawEPReward}・上限）`
        : `EP+${entry.actualEPGain}`;
    this.pushLog(
      entry.isCorrect
        ? `読解正解！ ${epText}（討伐ターン ${this.defeatTurns}）`
        : `読解不正解… ${epText}（討伐ターン ${this.defeatTurns}）`,
    );

    this.activeFeedback = {
      encounterId,
      isCorrect: entry.isCorrect,
      selectedChoiceId,
      correctChoiceId: entry.correctChoiceId,
      rawEPReward: entry.rawEPReward,
      actualEPGain: entry.actualEPGain,
      explanation: entry.questionSnapshot.explanation,
      remainingMs: this.config.feedbackDurationMs,
    };

    if (this.config.feedbackDurationMs <= 0) {
      this.completeFeedback();
    } else {
      this.phase = 'FEEDBACK';
    }

    return entry;
  }

  /**
   * Optionally allow UI to skip remaining feedback pause immediately after user sees it.
   */
  advanceFeedbackNow(): boolean {
    if (this.paused || this.phase !== 'FEEDBACK') return false;
    this.completeFeedback();
    return true;
  }

  private completeFeedback(): void {
    const pending = this.pendingEnemyExecution;
    this.activeQuestion = null;
    this.activeFeedback = null;
    this.pendingEnemyExecution = null;

    if (!pending) {
      this.processNextQueueItem();
      return;
    }

    const enemy = this.enemies.find((e) => e.instanceId === pending.enemyInstanceId);
    if (!enemy || !enemy.alive) {
      this.processNextQueueItem();
      return;
    }

    this.executeEnemyAttack(enemy, pending.intent);
  }

  private executeAllyNormalAttack(ally: AllyUnitState, targetEnemyId: string): void {
    const target = this.enemies.find((e) => e.instanceId === targetEnemyId && e.alive);
    if (!target) return;

    const actionId = ++this.actionCounter;
    this.commandDraft = null;
    // Step 6: clear actor's previous guard at action start.
    ally.guarding = false;
    this.metrics.normalAttacks += 1;

    const form = getFormDefinition(ally.formId);
    const dmg = this.computeDamage(
      this.getAllyEffectiveAtk(ally),
      this.config.normalAttackMultiplier,
      this.getEnemyEffectiveDef(target),
      1,
    );

    const events: BattleEvent[] = [];
    this.applyDamageToEnemy(ally, target, dmg, '通常攻撃', events);
    this.finishAllyActionState(ally);

    this.enterResolution({
      actionId,
      actorId: ally.instanceId,
      actorSide: 'ally',
      actionName: '通常攻撃',
      animationKey: this.defaultNormalAnimForForm(ally.formId),
      targetIds: [target.instanceId],
      events,
    });
  }

  private executeAllySkill(
    ally: AllyUnitState,
    skill: SkillDefinition,
    targetIds: readonly string[],
  ): void {
    const actionId = ++this.actionCounter;
    this.commandDraft = null;

    // Step 5: deduct EP ONCE on action commit.
    this.ep = Math.max(0, this.ep - skill.epCost);
    this.metrics.epSpent += skill.epCost;
    this.metrics.skillUses += 1;

    // Step 6: clear actor's previous guard at action start.
    ally.guarding = false;

    const form = getFormDefinition(ally.formId);
    const events: BattleEvent[] = [];

    for (const effect of skill.effects) {
      if (effect.type === 'damage') {
        // Snapshot alive targets at action start.
        const targets = targetIds
          .map((id) => this.enemies.find((e) => e.instanceId === id))
          .filter((e): e is EnemyUnitState => Boolean(e && e.alive));

        for (const target of targets) {
          const dmg = this.computeDamage(
            this.getAllyEffectiveAtk(ally),
            effect.multiplier,
            this.getEnemyEffectiveDef(target),
            1,
          );
          this.applyDamageToEnemy(ally, target, dmg, skill.name, events);
        }
      } else if (effect.type === 'heal') {
        const targets = targetIds
          .map((id) => this.allies.find((a) => a.instanceId === id))
          .filter((a): a is AllyUnitState => Boolean(a && a.alive));
        for (const target of targets) {
          const amount = roundHalfUp(target.maxHp * effect.maxHpRatio);
          const before = target.hp;
          target.hp = Math.min(target.maxHp, target.hp + amount);
          const gained = target.hp - before;
          const targetForm = getFormDefinition(target.formId);
          events.push(
            this.makeEvent({
              kind: 'heal',
              actorId: ally.instanceId,
              targetId: target.instanceId,
              value: gained,
              label: `${targetForm.displayName}のHPが${gained}回復！`,
            }),
          );
          this.pushLog(`${form.displayName}の${skill.name} → ${targetForm.displayName} HP+${gained}`);
        }
      } else if (effect.type === 'revive') {
        const target = this.allies.find((a) => a.instanceId === targetIds[0] && !a.alive);
        if (target) {
          const restoreHp = Math.max(1, roundHalfUp(target.maxHp * effect.maxHpRatio));
          target.alive = true;
          target.hp = Math.min(target.maxHp, restoreHp);
          target.atb = 0;
          target.readyState = 'CHARGING';
          target.guarding = false;
          target.shadowClone = false;
          target.statuses = [];
          // Form is preserved on revive; revive does NOT trigger Jelrinne's auto-transform.
          this.metrics.revives += 1;
          const targetForm = getFormDefinition(target.formId);
          events.push(
            this.makeEvent({
              kind: 'revive',
              actorId: ally.instanceId,
              targetId: target.instanceId,
              value: target.hp,
              label: `${targetForm.displayName}がHP${target.hp}で復帰！`,
            }),
          );
          this.pushLog(`${form.displayName}の${skill.name} → ${targetForm.displayName}復帰(HP${target.hp})`);
        }
      } else if (effect.type === 'status') {
        if (effect.targetSelf) {
          this.applyTimedStatus(ally.statuses, effect.status, true);
          events.push(
            this.makeEvent({
              kind: 'status',
              actorId: ally.instanceId,
              targetId: ally.instanceId,
              label: `${form.displayName}に${this.statusLabel(effect.status)}！`,
            }),
          );
        } else {
          const targets = targetIds
            .map((id) => this.enemies.find((e) => e.instanceId === id))
            .filter((e): e is EnemyUnitState => Boolean(e && e.alive));
          for (const target of targets) {
            this.applyTimedStatus(target.statuses, effect.status, false);
            events.push(
              this.makeEvent({
                kind: 'status',
                actorId: ally.instanceId,
                targetId: target.instanceId,
                label: `${target.name}に${this.statusLabel(effect.status)}！`,
              }),
            );
            this.pushLog(`${form.displayName}の${skill.name} → ${target.name}に${this.statusLabel(effect.status)}`);
          }
        }
      } else if (effect.type === 'shadow_clone') {
        ally.shadowClone = true;
        events.push(
          this.makeEvent({
            kind: 'shadow_clone',
            actorId: ally.instanceId,
            targetId: ally.instanceId,
            label: `${form.displayName}は影分身を展開！`,
          }),
        );
        this.pushLog(`${form.displayName}：影分身（次の被ダメ半減）`);
      } else if (effect.type === 'taunt') {
        const target = this.enemies.find((e) => e.instanceId === targetIds[0] && e.alive);
        if (target) {
          target.tauntedByAllyId = ally.instanceId;
          if (target.nextIntent.targetKind === 'ally_single') {
            target.nextIntent.targetAllyId = ally.instanceId;
          }
          events.push(
            this.makeEvent({
              kind: 'taunt',
              actorId: ally.instanceId,
              targetId: target.instanceId,
              label: `${target.name}は${form.displayName}を睨みつけた！`,
            }),
          );
          this.pushLog(`${form.displayName}の高笑い → ${target.name}の次の単体攻撃を引きつけた！`);
        }
      } else if (effect.type === 'transform') {
        const nextForm = getFormDefinition(effect.targetFormId);
        ally.formId = nextForm.formId;
        if (!ally.transformedHistory.includes(nextForm.formId)) {
          ally.transformedHistory.push(nextForm.formId);
        }
        this.metrics.transforms += 1;
        events.push(
          this.makeEvent({
            kind: 'transform',
            actorId: ally.instanceId,
            targetId: ally.instanceId,
            label: `${nextForm.displayName}に変身した！`,
          }),
        );
        this.pushLog(`${form.displayName} → ${nextForm.displayName}に変身！`);
      }
    }

    this.finishAllyActionState(ally);

    this.enterResolution({
      actionId,
      actorId: ally.instanceId,
      actorSide: 'ally',
      actionName: skill.name,
      animationKey: skill.animationKey,
      targetIds,
      events,
    });
  }

  private applyDamageToEnemy(
    ally: AllyUnitState,
    target: EnemyUnitState,
    damage: number,
    actionName: string,
    events: BattleEvent[],
  ): void {
    target.hp = Math.max(0, target.hp - damage);
    const allyForm = getFormDefinition(ally.formId);

    events.push(
      this.makeEvent({
        kind: 'damage',
        actorId: ally.instanceId,
        targetId: target.instanceId,
        value: damage,
        label: `${target.name}に${damage}ダメージ！`,
      }),
    );
    this.pushLog(`${allyForm.displayName}の${actionName} → ${target.name}に${damage}ダメージ`);

    if (target.hp <= 0) {
      target.alive = false;
      target.atb = 0;
      target.readyState = 'CHARGING';
      target.statuses = [];
      target.tauntedByAllyId = null;
      this.actionQueue = this.actionQueue.filter((id) => id !== target.instanceId);

      events.push(
        this.makeEvent({
          kind: 'ko',
          actorId: ally.instanceId,
          targetId: target.instanceId,
          label: `${target.name}を撃破！`,
        }),
      );
      this.pushLog(`${target.name}を撃破！`);
    }
  }

  private finishAllyActionState(ally: AllyUnitState): void {
    ally.atb = 0;
    ally.readyState = 'CHARGING';
    this.activeActorId = null;
    this.activeActorWasHeld = false;
    this.tickStatusesOnActionEnd(ally.statuses);
    this.pruneDeadFromQueue();
  }

  private beginEnemyTurn(enemy: EnemyUnitState): void {
    this.activeActorId = enemy.instanceId;
    this.commandDraft = null;

    // Step 3: re-validate enemy target BEFORE question starts so target doesn't change mid-question.
    this.ensureValidEnemyIntentTarget(enemy);
    const lockedIntent: EnemyIntent = { ...enemy.nextIntent };

    // Step 4: check Question Host dynamically from currently alive enemies.
    const hostId = this.getQuestionHostEnemyId();
    if (hostId === enemy.instanceId && this.questionAdapter) {
      const drawn = this.questionAdapter.draw();
      const encounterId = `${this.sessionId}-${++this.encounterCounter}`;
      this.pendingEnemyExecution = {
        enemyInstanceId: enemy.instanceId,
        intent: lockedIntent,
      };
      this.activeQuestion = {
        encounterId,
        enemyInstanceId: enemy.instanceId,
        enemyName: enemy.name,
        intendedActionName: lockedIntent.actionName,
        question: drawn.snapshot,
        displayedChoices: drawn.displayedChoices,
        waveIndex: this.waveIndex,
        elapsedAnswerMs: 0,
        answered: false,
      };
      this.phase = 'QUESTION';
      return;
    }

    this.executeEnemyAttack(enemy, lockedIntent);
  }

  private executeEnemyAttack(enemy: EnemyUnitState, intent: EnemyIntent): void {
    const enemyDef = getEnemyDefinition(enemy.enemyId);
    const actionDef = enemyDef.actions[intent.actionId];
    if (!actionDef) {
      this.finishEnemyActionState(enemy, intent, enemyDef);
      this.processNextQueueItem();
      return;
    }

    const actionId = ++this.actionCounter;
    const events: BattleEvent[] = [];

    // Resolve target list at action start.
    let targets: AllyUnitState[] = [];
    if (actionDef.targetKind === 'ally_all') {
      targets = this.allies.filter((a) => a.alive);
    } else {
      const chosen = this.allies.find((a) => a.instanceId === intent.targetAllyId && a.alive);
      if (chosen) {
        targets = [chosen];
      } else {
        const fallback = this.pickNextAliveAllyForEnemy(enemy);
        if (fallback) targets = [fallback];
      }
    }

    // Apply attack to each target (step 6 & 7).
    const atk = this.getEnemyEffectiveAtk(enemy);
    for (const target of targets) {
      const targetForm = getFormDefinition(target.formId);
      const mitigated = target.guarding || target.shadowClone;
      const mitigation = mitigated ? this.config.guardMitigation : 1;
      const dmg = this.computeDamage(
        atk,
        actionDef.multiplier,
        this.getAllyEffectiveDef(target),
        mitigation,
      );

      if (target.shadowClone) {
        // Consumed on 1 damage hit.
        target.shadowClone = false;
      }

      target.hp = Math.max(0, target.hp - dmg);
      events.push(
        this.makeEvent({
          kind: 'damage',
          actorId: enemy.instanceId,
          targetId: target.instanceId,
          value: dmg,
          label: `${targetForm.displayName}に${dmg}ダメージ！`,
        }),
      );
      this.pushLog(`${enemy.name}の${actionDef.name} → ${targetForm.displayName}に${dmg}ダメージ`);

      if (target.hp <= 0) {
        // KO takes priority over status effects and auto-transform.
        this.handleAllyKo(target, enemy.instanceId, events);
      } else {
        // Survives damage: apply target status effect (e.g., slow from 魔鐘)
        if (actionDef.targetStatus) {
          this.applyTimedStatus(target.statuses, actionDef.targetStatus, false);
          events.push(
            this.makeEvent({
              kind: 'status',
              actorId: enemy.instanceId,
              targetId: target.instanceId,
              label: `${targetForm.displayName}は${this.statusLabel(actionDef.targetStatus)}になった！`,
            }),
          );
        }

        // Check post-damage auto-transform (Jelrinne -> Rinne at <= 30% HP, surviving only, once only).
        this.checkPostDamageAutoTransform(target, events);
      }
    }

    // Apply self-status (e.g., 大鬼's 鬼の咆哮 -> ATK上昇, not counting this action).
    if (actionDef.selfStatus && enemy.alive) {
      this.applyTimedStatus(enemy.statuses, actionDef.selfStatus, true);
      events.push(
        this.makeEvent({
          kind: 'status',
          actorId: enemy.instanceId,
          targetId: enemy.instanceId,
          label: `${enemy.name}の${this.statusLabel(actionDef.selfStatus)}！`,
        }),
      );
      this.pushLog(`${enemy.name}は${this.statusLabel(actionDef.selfStatus)}状態になった！`);
    }

    // Step 8: end enemy action, tick enemy statuses, consume taunt if single-target, advance phase & decide next intent.
    this.finishEnemyActionState(enemy, intent, enemyDef, targets[0], events);

    this.enterResolution({
      actionId,
      actorId: enemy.instanceId,
      actorSide: 'enemy',
      actionName: actionDef.name,
      animationKey: actionDef.animationKey,
      targetIds: targets.map((t) => t.instanceId),
      events,
    });
  }

  private handleAllyKo(ally: AllyUnitState, killerId: string, events: BattleEvent[]): void {
    const form = getFormDefinition(ally.formId);
    ally.alive = false;
    ally.hp = 0;
    ally.atb = 0;
    ally.readyState = 'CHARGING';
    ally.guarding = false;
    ally.shadowClone = false;
    ally.statuses = [];
    this.metrics.allyKos += 1;

    this.actionQueue = this.actionQueue.filter((id) => id !== ally.instanceId);

    // Clear taunts from this ally and retarget any enemy telegraph pointing to them.
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.tauntedByAllyId === ally.instanceId) {
        enemy.tauntedByAllyId = null;
      }
      if (
        enemy.nextIntent.targetKind === 'ally_single' &&
        enemy.nextIntent.targetAllyId === ally.instanceId
      ) {
        this.ensureValidEnemyIntentTarget(enemy);
      }
    }

    events.push(
      this.makeEvent({
        kind: 'ko',
        actorId: killerId,
        targetId: ally.instanceId,
        label: `${form.displayName}は倒れた！`,
      }),
    );
    this.pushLog(`${form.displayName}は戦闘不能になった！`);
  }

  private checkPostDamageAutoTransform(ally: AllyUnitState, events: BattleEvent[]): void {
    if (!ally.alive || ally.hp <= 0) return;
    const charDef = getCharacterDefinition(ally.characterId);
    const rule = charDef.autoTransform;
    if (!rule) return;
    if (ally.formId !== rule.fromFormId) return;
    if (ally.transformedHistory.includes(rule.targetFormId)) return;

    if (ally.hp <= ally.maxHp * rule.hpRatioThreshold) {
      const nextForm = getFormDefinition(rule.targetFormId);
      ally.formId = nextForm.formId;
      ally.transformedHistory.push(nextForm.formId);
      this.metrics.transforms += 1;
      // Preserve current HP, ATB, and READY/HELD state.
      events.push(
        this.makeEvent({
          kind: 'transform',
          actorId: ally.instanceId,
          targetId: ally.instanceId,
          label: `ジェリンネは${nextForm.displayName}に戻った！`,
        }),
      );
      this.pushLog(`ピンチでジェリンネが${nextForm.displayName}に覚醒！（パワー型）`);
    }
  }

  private finishEnemyActionState(
    enemy: EnemyUnitState,
    executedIntent: EnemyIntent,
    enemyDef: EnemyDefinition,
    primaryTarget?: AllyUnitState,
    events?: BattleEvent[],
  ): void {
    enemy.atb = 0;
    enemy.readyState = 'CHARGING';
    this.activeActorId = null;
    this.tickStatusesOnActionEnd(enemy.statuses);

    // Taunt only consumed by single-target attacks; AoE keeps taunt for the next single-target attack.
    if (executedIntent.targetKind === 'ally_single') {
      if (enemy.tauntedByAllyId && primaryTarget?.instanceId === enemy.tauntedByAllyId) {
        enemy.tauntedByAllyId = null;
      } else if (primaryTarget) {
        enemy.nextCycleSlotIndex = (primaryTarget.slot + 1) % Math.max(1, this.allies.length);
      }
    }

    // Advance boss phase ONLY at next-action decision time; phase never regresses.
    if (enemy.alive && enemyDef.phaseRules && enemyDef.phaseRules.length > 0) {
      const ratio = enemy.hp / enemy.maxHp;
      const matched = enemyDef.phaseRules.find(
        (rule) => ratio > rule.minHpRatioExclusive && ratio <= rule.maxHpRatioInclusive,
      );
      if (matched && matched.phase > enemy.phase) {
        enemy.phase = matched.phase;
        enemy.patternIndex = 0;
        if (events) {
          events.push(
            this.makeEvent({
              kind: 'phase_change',
              actorId: enemy.instanceId,
              label: `${enemy.name}が第${enemy.phase}フェーズへ移行！`,
            }),
          );
        }
        this.pushLog(`${enemy.name}が第${enemy.phase}フェーズへ突入！`);
      }
    }

    if (enemy.alive && this.allies.some((a) => a.alive)) {
      this.decideNextEnemyIntent(enemy);
    }

    this.pruneDeadFromQueue();
  }

  private enterResolution(params: {
    actionId: number;
    actorId: string;
    actorSide: 'ally' | 'enemy';
    actionName: string;
    animationKey: string;
    targetIds: readonly string[];
    events: readonly BattleEvent[];
  }): void {
    this.activeResolution = {
      actionId: params.actionId,
      actorId: params.actorId,
      actorSide: params.actorSide,
      actionName: params.actionName,
      animationKey: params.animationKey,
      targetIds: [...params.targetIds],
      events: [...params.events],
      remainingMs: this.config.resolveDurationMs,
      totalMs: this.config.resolveDurationMs,
    };

    if (this.config.resolveDurationMs <= 0) {
      this.completeResolution();
    } else {
      this.phase = 'RESOLVING';
    }
  }

  /**
   * Step 9 & 10 after visual resolution finishes (or immediately if resolveDurationMs == 0).
   */
  private completeResolution(): void {
    this.activeResolution = null;

    // Step 9: defeat priority on simultaneous wipe.
    const anyAllyAlive = this.allies.some((a) => a.alive);
    if (!anyAllyAlive) {
      this.finalizeBattle('defeat');
      return;
    }

    const anyEnemyAlive = this.enemies.some((e) => e.alive);
    if (!anyEnemyAlive) {
      // Clear remaining queue on wave end.
      this.actionQueue = [];
      this.activeActorId = null;
      this.commandDraft = null;

      if (this.waveIndex + 1 >= this.waves.length) {
        // Final wave cleared -> victory (NO post-wave heal after final wave).
        this.finalizeBattle('victory');
        return;
      }

      // Prepare Wave Transition: heal surviving allies by 20% maxHP, reset transient states.
      const clearedWave = this.currentWave();
      const nextWave = this.waves[this.waveIndex + 1]!;
      const healSummary: { allyId: string; amount: number }[] = [];

      for (const ally of this.allies) {
        ally.atb = 0;
        ally.readyState = 'CHARGING';
        ally.guarding = false;
        ally.shadowClone = false;
        ally.statuses = [];
        if (ally.alive) {
          const healAmt = roundHalfUp(ally.maxHp * this.config.healBetweenWavesRatio);
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          healSummary.push({ allyId: ally.instanceId, amount: ally.hp - before });
        }
      }

      this.pushLog(`Wave ${clearedWave.waveNumber} 突破！ 生存味方のHPが20%回復。`);
      this.waveTransition = {
        clearedWaveNumber: clearedWave.waveNumber,
        nextWaveNumber: nextWave.waveNumber,
        nextWaveTitle: nextWave.title,
        healSummary,
        remainingMs: this.config.waveTransitionDurationMs,
      };

      if (this.config.waveTransitionDurationMs <= 0) {
        this.completeWaveTransition();
      } else {
        this.phase = 'WAVE_TRANSITION';
      }
      return;
    }

    // Step 10: process next queue item or return to RUNNING.
    this.processNextQueueItem();
  }

  private completeWaveTransition(): void {
    this.waveTransition = null;
    this.waveIndex += 1;
    this.spawnWave(this.waveIndex);
    this.phase = 'RUNNING';
    this.pushLog(`${this.currentWave().title} が現れた！`);
  }

  private spawnWave(index: number): void {
    const wave = this.waves[index]!;
    this.actionQueue = [];
    this.activeActorId = null;
    this.activeActorWasHeld = false;
    this.commandDraft = null;
    this.tickAccumulatorMs = 0;

    for (const ally of this.allies) {
      ally.atb = 0;
      ally.readyState = 'CHARGING';
      ally.guarding = false;
      ally.shadowClone = false;
      ally.statuses = [];
    }

    this.enemies = wave.enemySlots.map((slotDef) => {
      const def = getEnemyDefinition(slotDef.enemyId);
      const enemy: EnemyUnitState = {
        instanceId: `w${wave.waveNumber}-s${slotDef.slot}-${slotDef.enemyId}`,
        enemyId: def.enemyId,
        name: def.name,
        slot: slotDef.slot,
        questionPriority: slotDef.questionPriority,
        hp: def.maxHp,
        maxHp: def.maxHp,
        atb: 0,
        readyState: 'CHARGING',
        alive: true,
        statuses: [],
        phase: 1,
        patternIndex: 0,
        nextCycleSlotIndex:
          this.allies.length > 0 ? slotDef.slot % this.allies.length : def.targetCycleStartOffset,
        tauntedByAllyId: null,
        nextIntent: {
          actionId: def.defaultPattern[0]!,
          actionName: def.actions[def.defaultPattern[0]!]!.name,
          targetKind: def.actions[def.defaultPattern[0]!]!.targetKind,
          targetAllyId: null,
        },
      };
      // Respect definition offset if provided
      enemy.nextCycleSlotIndex =
        this.allies.length > 0
          ? (def.targetCycleStartOffset + slotDef.slot) % this.allies.length
          : 0;
      this.decideNextEnemyIntent(enemy);
      return enemy;
    });
  }

  private decideNextEnemyIntent(enemy: EnemyUnitState): void {
    const def = getEnemyDefinition(enemy.enemyId);
    const pattern = this.getEnemyPattern(enemy, def);
    const actionId = pattern[enemy.patternIndex % pattern.length]!;
    const actionDef: EnemyActionDefinition = def.actions[actionId]!;
    enemy.patternIndex = (enemy.patternIndex + 1) % pattern.length;

    let targetAllyId: string | null = null;
    if (actionDef.targetKind === 'ally_single') {
      const chosen = this.resolveSingleEnemyTarget(enemy);
      targetAllyId = chosen ? chosen.instanceId : null;
    }

    enemy.nextIntent = {
      actionId: actionDef.actionId,
      actionName: actionDef.name,
      targetKind: actionDef.targetKind,
      targetAllyId,
    };
  }

  private ensureValidEnemyIntentTarget(enemy: EnemyUnitState): void {
    if (enemy.nextIntent.targetKind !== 'ally_single') return;

    // Taunt overrides single-target if taunter is still alive.
    if (enemy.tauntedByAllyId) {
      const taunter = this.allies.find((a) => a.instanceId === enemy.tauntedByAllyId && a.alive);
      if (taunter) {
        enemy.nextIntent.targetAllyId = taunter.instanceId;
        return;
      }
      enemy.tauntedByAllyId = null;
    }

    const current = this.allies.find((a) => a.instanceId === enemy.nextIntent.targetAllyId && a.alive);
    if (current) return;

    const fallback = this.pickNextAliveAllyForEnemy(enemy);
    enemy.nextIntent.targetAllyId = fallback ? fallback.instanceId : null;
  }

  private resolveSingleEnemyTarget(enemy: EnemyUnitState): AllyUnitState | null {
    if (enemy.tauntedByAllyId) {
      const taunter = this.allies.find((a) => a.instanceId === enemy.tauntedByAllyId && a.alive);
      if (taunter) return taunter;
      enemy.tauntedByAllyId = null;
    }
    return this.pickNextAliveAllyForEnemy(enemy);
  }

  private pickNextAliveAllyForEnemy(enemy: EnemyUnitState): AllyUnitState | null {
    const total = this.allies.length;
    if (total === 0) return null;
    for (let offset = 0; offset < total; offset += 1) {
      const idx = (enemy.nextCycleSlotIndex + offset) % total;
      const candidate = this.allies[idx];
      if (candidate && candidate.alive) {
        return candidate;
      }
    }
    return null;
  }

  private getEnemyPattern(enemy: EnemyUnitState, def: EnemyDefinition): readonly string[] {
    if (def.phaseRules && def.phaseRules.length > 0) {
      const rule = def.phaseRules.find((r) => r.phase === enemy.phase);
      if (rule) return rule.pattern;
    }
    return def.defaultPattern;
  }

  getQuestionHostEnemyId(): string | null {
    const alive = this.enemies.filter((e) => e.alive);
    if (alive.length === 0) return null;
    alive.sort((a, b) => {
      if (a.questionPriority !== b.questionPriority) {
        return a.questionPriority - b.questionPriority;
      }
      return a.slot - b.slot;
    });
    return alive[0]!.instanceId;
  }

  getAllyEffectiveAtk(ally: AllyUnitState): number {
    const form = getFormDefinition(ally.formId);
    const hasAtkUp = ally.statuses.some((s) => s.kind === 'atk_up');
    return form.atk * (hasAtkUp ? this.config.atkUpMultiplier : 1);
  }

  getAllyEffectiveDef(ally: AllyUnitState): number {
    const form = getFormDefinition(ally.formId);
    const hasDefDown = ally.statuses.some((s) => s.kind === 'def_down');
    return form.def * (hasDefDown ? this.config.defDownMultiplier : 1);
  }

  getAllyEffectiveSpd(ally: AllyUnitState): number {
    const form = getFormDefinition(ally.formId);
    const hasSlow = ally.statuses.some((s) => s.kind === 'slow');
    return form.spd * (hasSlow ? this.config.slowSpdMultiplier : 1);
  }

  getEnemyEffectiveAtk(enemy: EnemyUnitState): number {
    const def = getEnemyDefinition(enemy.enemyId);
    const hasAtkUp = enemy.statuses.some((s) => s.kind === 'atk_up');
    return def.atk * (hasAtkUp ? this.config.atkUpMultiplier : 1);
  }

  getEnemyEffectiveDef(enemy: EnemyUnitState): number {
    const def = getEnemyDefinition(enemy.enemyId);
    const hasDefDown = enemy.statuses.some((s) => s.kind === 'def_down');
    return def.def * (hasDefDown ? this.config.defDownMultiplier : 1);
  }

  getEnemyEffectiveSpd(enemy: EnemyUnitState): number {
    const def = getEnemyDefinition(enemy.enemyId);
    const hasSlow = enemy.statuses.some((s) => s.kind === 'slow');
    let phaseMult = 1;
    if (def.phaseRules) {
      const rule = def.phaseRules.find((r) => r.phase === enemy.phase);
      if (rule) phaseMult = rule.spdMultiplier;
    }
    return def.spd * (hasSlow ? this.config.slowSpdMultiplier : 1) * phaseMult;
  }

  computeDamage(
    effectiveAtk: number,
    multiplier: number,
    effectiveDef: number,
    mitigation: number,
  ): number {
    const rawDamage = Math.max(1, effectiveAtk * multiplier - effectiveDef * 0.5);
    return Math.max(1, roundHalfUp(rawDamage * mitigation));
  }

  private applyTimedStatus(
    list: TimedStatus[],
    kind: TimedStatusKind,
    appliedToSelfDuringOwnAction: boolean,
  ): void {
    const duration = this.config.stateDurations[kind];
    const existing = list.find((s) => s.kind === kind);
    if (existing) {
      existing.remainingActions = duration;
      existing.skipCurrentActionEnd = appliedToSelfDuringOwnAction;
    } else {
      list.push({
        kind,
        remainingActions: duration,
        skipCurrentActionEnd: appliedToSelfDuringOwnAction,
      });
    }
  }

  private tickStatusesOnActionEnd(list: TimedStatus[]): void {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const st = list[i]!;
      if (st.skipCurrentActionEnd) {
        st.skipCurrentActionEnd = false;
        continue;
      }
      st.remainingActions -= 1;
      if (st.remainingActions <= 0) {
        list.splice(i, 1);
      }
    }
  }

  private pruneDeadFromQueue(): void {
    this.actionQueue = this.actionQueue.filter((id) => {
      const ally = this.allies.find((a) => a.instanceId === id);
      if (ally) return ally.alive && ally.readyState === 'READY';
      const enemy = this.enemies.find((e) => e.instanceId === id);
      if (enemy) return enemy.alive && enemy.readyState === 'READY';
      return false;
    });
  }

  private finalizeBattle(outcome: BattleOutcome): void {
    this.phase = 'RESULT';
    this.paused = false;
    this.actionQueue = [];
    this.activeActorId = null;
    this.commandDraft = null;
    this.activeQuestion = null;
    this.activeFeedback = null;
    this.pendingEnemyExecution = null;
    this.activeResolution = null;
    this.waveTransition = null;

    const totalAnswered = this.answerLogs.length;
    const correctCount = this.answerLogs.filter((l) => l.isCorrect).length;
    const wrongCount = totalAnswered - correctCount;
    const accuracyPercent =
      totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 1000) / 10 : null;
    const survivorsCount = this.allies.filter((a) => a.alive).length;

    this.result = {
      outcome,
      level: this.level,
      rulesVersion: this.config.rulesVersion,
      questionSetVersion: this.config.questionSetVersion,
      reachedWave: this.waveIndex + 1,
      totalWaves: this.waves.length,
      defeatTurns: this.defeatTurns,
      correctCount,
      wrongCount,
      accuracyPercent,
      survivorsCount,
      partySize: this.allies.length,
      realElapsedMs: Math.round(this.realElapsedMs),
      battleElapsedMs: Math.round(this.battleElapsedMs),
      answerLogs: [...this.answerLogs],
      metrics: {
        ...this.metrics,
        waveDurationsMs: [...this.metrics.waveDurationsMs],
        waveLogicalMs: [...this.metrics.waveLogicalMs],
        waveQuestions: [...this.metrics.waveQuestions],
      },
    };
  }

  private getActiveAlly(): AllyUnitState | null {
    if (!this.activeActorId) return null;
    const ally = this.allies.find((a) => a.instanceId === this.activeActorId);
    return ally && ally.alive ? ally : null;
  }

  private currentWave(): WaveDefinition {
    return this.waves[this.waveIndex] ?? this.waves[0]!;
  }

  private defaultNormalAnimForForm(formId: string): string {
    switch (formId) {
      case 'jelrinne':
        return 'jelrinne/dark-hammer';
      case 'rinne':
        return 'rinne/straight-punch';
      case 'amaterasu':
      case 'amaterasu_awakened':
        return 'amaterasu/uppercut';
      case 'zora':
        return 'zora/water-gun-medium';
      case 'kaisei_god':
      case 'kaisei_ninja':
        return 'kaisei-god/shadow-palm';
      default:
        return 'normal_attack';
    }
  }

  private statusLabel(kind: TimedStatusKind): string {
    switch (kind) {
      case 'atk_up':
        return 'ATK上昇';
      case 'def_down':
        return 'DEF低下';
      case 'slow':
        return 'スロウ';
    }
  }

  private makeEvent(event: Omit<BattleEvent, 'id'>): BattleEvent {
    return { id: ++this.eventCounter, ...event };
  }

  private pushLog(message: string): void {
    this.recentLog.push(message);
    if (this.recentLog.length > 30) {
      this.recentLog.shift();
    }
  }

  getSnapshot(): BattleSnapshot {
    const wave = this.currentWave();
    return {
      sessionId: this.sessionId,
      level: this.level,
      phase: this.phase,
      paused: this.paused,
      waveIndex: this.waveIndex,
      totalWaves: this.waves.length,
      waveTitle: wave.title,
      backgroundKey: wave.backgroundKey,
      bgmKey: wave.bgmKey,
      ep: this.ep,
      maxEp: this.config.maxEp,
      defeatTurns: this.defeatTurns,
      battleElapsedMs: this.battleElapsedMs,
      realElapsedMs: this.realElapsedMs,
      allies: this.allies.map((a) => ({
        ...a,
        statuses: a.statuses.map((s) => ({ ...s })),
        transformedHistory: [...a.transformedHistory],
      })),
      enemies: this.enemies.map((e) => ({
        ...e,
        statuses: e.statuses.map((s) => ({ ...s })),
        nextIntent: { ...e.nextIntent },
      })),
      questionHostEnemyId: this.getQuestionHostEnemyId(),
      actionQueue: [...this.actionQueue],
      activeActorId: this.activeActorId,
      commandDraft: this.commandDraft
        ? { ...this.commandDraft, validTargetIds: [...this.commandDraft.validTargetIds] }
        : null,
      activeQuestion: this.activeQuestion
        ? {
            ...this.activeQuestion,
            displayedChoices: this.activeQuestion.displayedChoices.map((c) => ({ ...c })),
          }
        : null,
      activeFeedback: this.activeFeedback ? { ...this.activeFeedback } : null,
      activeResolution: this.activeResolution
        ? {
            ...this.activeResolution,
            targetIds: [...this.activeResolution.targetIds],
            events: this.activeResolution.events.map((ev) => ({ ...ev })),
          }
        : null,
      waveTransition: this.waveTransition
        ? {
            ...this.waveTransition,
            healSummary: this.waveTransition.healSummary.map((h) => ({ ...h })),
          }
        : null,
      result: this.result,
      answerLogs: [...this.answerLogs],
      recentLog: [...this.recentLog],
    };
  }
}
