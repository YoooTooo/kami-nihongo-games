export type ReadingLevel = 'N5' | 'N4';

export type BattlePhase =
  | 'SETUP'
  | 'RUNNING'
  | 'COMMAND'
  | 'TARGET'
  | 'QUESTION'
  | 'FEEDBACK'
  | 'RESOLVING'
  | 'WAVE_TRANSITION'
  | 'RESULT'
  | 'REVIEW';

export type ReadyState = 'CHARGING' | 'READY';
export type UnitSide = 'ally' | 'enemy';
export type BattleOutcome = 'victory' | 'defeat' | 'retire';

export type TargetKind =
  | 'enemy_single'
  | 'enemy_all'
  | 'ally_single_alive'
  | 'ally_single_dead'
  | 'ally_all_alive'
  | 'self';

export type TimedStatusKind = 'atk_up' | 'def_down' | 'slow';

export interface TimedStatus {
  readonly kind: TimedStatusKind;
  remainingActions: number;
  /** True when applied by self during own action so that action doesn't immediately tick it down. */
  skipCurrentActionEnd: boolean;
}

export type SkillEffect =
  | { readonly type: 'damage'; readonly multiplier: number }
  | { readonly type: 'gain_ep'; readonly amount: number }
  | { readonly type: 'heal'; readonly maxHpRatio: number }
  | { readonly type: 'revive'; readonly maxHpRatio: number }
  | { readonly type: 'status'; readonly status: TimedStatusKind; readonly targetSelf?: boolean }
  | { readonly type: 'shadow_clone' }
  | { readonly type: 'transform'; readonly targetFormId: string }
  | { readonly type: 'taunt' };

export interface SkillDefinition {
  readonly skillId: string;
  readonly name: string;
  readonly description: string;
  readonly epCost: number;
  /** Number of subsequent ally actions before this skill can be used again (e.g., 2 = usable once every 3 actions). */
  readonly cooldownActions?: number;
  readonly targetKind: TargetKind;
  readonly effects: readonly SkillEffect[];
  readonly animationKey: string;
}

export interface FormDefinition {
  readonly formId: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly roleLabel: string;
  readonly maxHp: number;
  readonly atk: number;
  readonly def: number;
  readonly spd: number;
  readonly skillIds: readonly string[];
  readonly assetKey: string;
  readonly accentColor: string;
}

export interface AutoTransformRule {
  readonly trigger: 'post_damage_low_hp';
  readonly hpRatioThreshold: number;
  readonly fromFormId: string;
  readonly targetFormId: string;
}

export interface CharacterDefinition {
  readonly characterId: string;
  readonly name: string;
  readonly initialFormId: string;
  readonly forms: readonly FormDefinition[];
  readonly autoTransform?: AutoTransformRule;
}

export interface EnemyActionDefinition {
  readonly actionId: string;
  readonly name: string;
  readonly targetKind: 'ally_single' | 'ally_all';
  readonly multiplier: number;
  readonly selfStatus?: TimedStatusKind;
  readonly targetStatus?: TimedStatusKind;
  readonly animationKey: string;
}

export interface EnemyPhaseRule {
  readonly phase: number;
  /** Phase applies when hp/maxHp <= maxHpRatioExclusiveOrInclusive and > minHpRatioExclusive. */
  readonly minHpRatioExclusive: number;
  readonly maxHpRatioInclusive: number;
  readonly pattern: readonly string[];
  readonly spdMultiplier: number;
}

export interface EnemyDefinition {
  readonly enemyId: string;
  readonly name: string;
  readonly isBoss?: boolean;
  readonly maxHp: number;
  readonly atk: number;
  readonly def: number;
  readonly spd: number;
  readonly targetCycleStartOffset: number;
  readonly actions: Record<string, EnemyActionDefinition>;
  readonly defaultPattern: readonly string[];
  readonly phaseRules?: readonly EnemyPhaseRule[];
  readonly assetKey: string;
  readonly accentColor: string;
}

export interface WaveEnemySlot {
  readonly slot: number;
  readonly enemyId: string;
  readonly questionPriority: number;
  /** Optional starting ATB (0-99) when this wave begins, e.g. to trigger Wave 1's opening question early. */
  readonly initialAtb?: number;
}

export interface WaveDefinition {
  readonly waveId: string;
  readonly waveNumber: number;
  readonly title: string;
  readonly backgroundKey: string;
  readonly bgmKey: string;
  readonly enemySlots: readonly WaveEnemySlot[];
}

export interface QuestionRewardConfig {
  readonly n5BaseSec: number;
  readonly n4BaseSec: number;
  readonly minCorrectEp: number;
  readonly maxCorrectEp: number;
  readonly wrongEp: number;
}

export interface StateDurationsConfig {
  readonly atk_up: number;
  readonly def_down: number;
  readonly slow: number;
}

export interface BattleConfig {
  readonly rulesVersion: string;
  readonly questionSetVersion: string;
  readonly logicTickMs: number;
  readonly initialEp: number;
  readonly maxEp: number;
  readonly atbRate: number;
  readonly normalAttackMultiplier: number;
  readonly shadowCloneMitigation: number;
  readonly atkUpMultiplier: number;
  readonly defDownMultiplier: number;
  readonly slowSpdMultiplier: number;
  readonly healBetweenWavesRatio: number;
  readonly feedbackDurationMs: number;
  readonly resolveDurationMs: number;
  readonly waveTransitionDurationMs: number;
  readonly questionReward: QuestionRewardConfig;
  readonly stateDurations: StateDurationsConfig;
  readonly partyCharacterIds: readonly string[];
}

export interface ReadingChoice {
  readonly id: string;
  readonly text: string;
}

export interface ReadingQuestion {
  readonly id: string;
  readonly level: ReadingLevel;
  readonly passage: string;
  readonly prompt: string;
  readonly choices: readonly ReadingChoice[];
  readonly correctChoiceId: string;
  readonly explanation: string;
  readonly optionalTranslation?: string;
}

export interface QuestionSnapshot {
  readonly id: string;
  readonly level: ReadingLevel;
  readonly passage: string;
  readonly prompt: string;
  readonly choices: readonly ReadingChoice[];
  readonly correctChoiceId: string;
  readonly explanation: string;
  readonly optionalTranslation?: string;
}

export interface AnswerLogEntry {
  readonly encounterId: string;
  readonly questionId: string;
  readonly questionSnapshot: QuestionSnapshot;
  readonly displayedChoiceIds: readonly string[];
  readonly selectedChoiceId: string;
  readonly correctChoiceId: string;
  readonly isCorrect: boolean;
  readonly answerMs: number;
  readonly rawEPReward: number;
  readonly actualEPGain: number;
  readonly waveIndex: number;
  readonly questionTurn: number;
  readonly enemyInstanceId: string;
}

export interface AllyUnitState {
  readonly instanceId: string;
  readonly characterId: string;
  readonly slot: number;
  formId: string;
  hp: number;
  readonly maxHp: number;
  atb: number;
  readyState: ReadyState;
  alive: boolean;
  shadowClone: boolean;
  statuses: TimedStatus[];
  skillCooldowns: Record<string, number>;
  transformedHistory: string[];
}

export interface EnemyIntent {
  readonly actionId: string;
  readonly actionName: string;
  readonly targetKind: 'ally_single' | 'ally_all';
  targetAllyId: string | null;
}

export interface EnemyUnitState {
  readonly instanceId: string;
  readonly enemyId: string;
  readonly name: string;
  readonly slot: number;
  readonly questionPriority: number;
  hp: number;
  readonly maxHp: number;
  atb: number;
  readyState: ReadyState;
  alive: boolean;
  statuses: TimedStatus[];
  phase: number;
  patternIndex: number;
  nextCycleSlotIndex: number;
  tauntedByAllyId: string | null;
  nextIntent: EnemyIntent;
}

export interface ActiveQuestionState {
  readonly encounterId: string;
  readonly enemyInstanceId: string;
  readonly enemyName: string;
  readonly intendedActionName: string;
  readonly question: QuestionSnapshot;
  readonly displayedChoices: readonly ReadingChoice[];
  readonly waveIndex: number;
  elapsedAnswerMs: number;
  answered: boolean;
}

export interface QuestionFeedbackState {
  readonly encounterId: string;
  readonly isCorrect: boolean;
  readonly selectedChoiceId: string;
  readonly correctChoiceId: string;
  readonly rawEPReward: number;
  readonly actualEPGain: number;
  readonly explanation: string;
  readonly remainingMs: number;
}

export interface BattleEvent {
  readonly id: number;
  readonly kind:
    | 'action_start'
    | 'damage'
    | 'ep_gain'
    | 'heal'
    | 'revive'
    | 'status'
    | 'shadow_clone'
    | 'taunt'
    | 'transform'
    | 'ko'
    | 'question_result'
    | 'wave_clear'
    | 'phase_change';
  readonly actorId?: string;
  readonly targetId?: string;
  readonly value?: number;
  readonly label: string;
  readonly animationKey?: string;
}

export interface ActiveResolutionState {
  readonly actionId: number;
  readonly actorId: string;
  readonly actorSide: UnitSide;
  readonly actionName: string;
  readonly animationKey: string;
  readonly targetIds: readonly string[];
  readonly events: readonly BattleEvent[];
  readonly remainingMs: number;
  readonly totalMs: number;
}

export interface WaveTransitionState {
  readonly clearedWaveNumber: number;
  readonly nextWaveNumber: number;
  readonly nextWaveTitle: string;
  readonly healSummary: readonly { readonly allyId: string; readonly amount: number }[];
  readonly remainingMs: number;
}

export interface SelectedCommandDraft {
  readonly actorId: string;
  readonly kind: 'normal' | 'skill';
  readonly skillId?: string;
  readonly targetKind: TargetKind;
  readonly validTargetIds: readonly string[];
}

export interface BattleMetrics {
  normalAttacks: number;
  skillUses: number;
  transforms: number;
  allyKos: number;
  revives: number;
  epSpent: number;
  epRawEarned: number;
  epActualEarned: number;
  epOverflow: number;
  epZeroTurns: number;
  waveDurationsMs: number[];
  waveLogicalMs: number[];
  waveQuestions: number[];
}

export interface BattleResultSummary {
  readonly outcome: BattleOutcome;
  readonly level: ReadingLevel;
  readonly rulesVersion: string;
  readonly questionSetVersion: string;
  readonly reachedWave: number;
  readonly totalWaves: number;
  readonly defeatTurns: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly accuracyPercent: number | null;
  readonly survivorsCount: number;
  readonly partySize: number;
  readonly realElapsedMs: number;
  readonly battleElapsedMs: number;
  readonly answerLogs: readonly AnswerLogEntry[];
  readonly metrics: BattleMetrics;
}

export interface PersonalBestRecord {
  readonly level: ReadingLevel;
  readonly rulesVersion: string;
  readonly questionSetVersion: string;
  readonly defeatTurns: number;
  readonly correctCount: number;
  readonly survivorsCount: number;
  readonly battleElapsedMs: number;
  readonly realElapsedMs: number;
  readonly recordedAtIso: string;
}

export interface SkillUsability {
  readonly skill: SkillDefinition;
  readonly usable: boolean;
  readonly reason?: string;
  readonly validTargetIds: readonly string[];
}

export interface BattleSnapshot {
  readonly sessionId: number;
  readonly level: ReadingLevel;
  readonly phase: BattlePhase;
  readonly paused: boolean;
  readonly waveIndex: number;
  readonly totalWaves: number;
  readonly waveTitle: string;
  readonly backgroundKey: string;
  readonly bgmKey: string;
  readonly ep: number;
  readonly maxEp: number;
  readonly defeatTurns: number;
  readonly battleElapsedMs: number;
  readonly realElapsedMs: number;
  readonly allies: readonly AllyUnitState[];
  readonly enemies: readonly EnemyUnitState[];
  readonly questionHostEnemyId: string | null;
  readonly actionQueue: readonly string[];
  readonly activeActorId: string | null;
  readonly commandDraft: SelectedCommandDraft | null;
  readonly activeQuestion: ActiveQuestionState | null;
  readonly activeFeedback: QuestionFeedbackState | null;
  readonly activeResolution: ActiveResolutionState | null;
  readonly waveTransition: WaveTransitionState | null;
  readonly result: BattleResultSummary | null;
  readonly answerLogs: readonly AnswerLogEntry[];
  readonly recentLog: readonly string[];
}
