import { SeededRandom, clamp } from '@kami-nihongo/game-core';
import type {
  AnswerLogEntry,
  QuestionRewardConfig,
  QuestionSnapshot,
  ReadingChoice,
  ReadingLevel,
  ReadingQuestion,
} from './types.js';

export interface QuestionPoolValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export interface DrawnQuestion {
  readonly snapshot: QuestionSnapshot;
  readonly displayedChoices: readonly ReadingChoice[];
}

export interface EpCalculationResult {
  readonly rawEPReward: number;
  readonly actualEPGain: number;
}

export function validateQuestionPool(
  questions: readonly ReadingQuestion[],
  expectedLevel?: ReadingLevel,
): QuestionPoolValidationResult {
  const errors: string[] = [];

  if (!questions || questions.length === 0) {
    return { valid: false, errors: ['問題プールが空です。問題データを設定してください。'] };
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i]!;
    const label = q.id || `index:${i}`;

    if (!q.id || !q.id.trim()) {
      errors.push(`問題(${label})のidが空です。`);
    } else if (seenIds.has(q.id)) {
      errors.push(`問題ID「${q.id}」が重複しています。`);
    } else {
      seenIds.add(q.id);
    }

    if (expectedLevel && q.level !== expectedLevel) {
      errors.push(`問題(${label})のレベル(${q.level})が${expectedLevel}と一致しません。`);
    }

    if (!q.passage || !q.passage.trim()) {
      errors.push(`問題(${label})の本文(passage)が空です。`);
    }
    if (!q.prompt || !q.prompt.trim()) {
      errors.push(`問題(${label})の設問(prompt)が空です。`);
    }
    if (!q.explanation || !q.explanation.trim()) {
      errors.push(`問題(${label})の解説(explanation)が空です。`);
    }

    if (!Array.isArray(q.choices) || q.choices.length < 2) {
      errors.push(`問題(${label})の選択肢は2つ以上必要です。`);
      continue;
    }

    const choiceIds = new Set<string>();
    for (const c of q.choices) {
      if (!c.id || !c.id.trim()) {
        errors.push(`問題(${label})にIDが空の選択肢があります。`);
      } else if (choiceIds.has(c.id)) {
        errors.push(`問題(${label})の選択肢ID「${c.id}」が重複しています。`);
      } else {
        choiceIds.add(c.id);
      }
      if (!c.text || !c.text.trim()) {
        errors.push(`問題(${label})にテキストが空の選択肢があります。`);
      }
    }

    if (!q.correctChoiceId || !choiceIds.has(q.correctChoiceId)) {
      errors.push(`問題(${label})の正答ID「${q.correctChoiceId}」が選択肢に存在しません。`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function calculateQuestionEp(
  level: ReadingLevel,
  isCorrect: boolean,
  answerMs: number,
  currentEp: number,
  maxEp: number,
  rewardConfig: QuestionRewardConfig,
): EpCalculationResult {
  const safeAnswerMs = Math.max(0, Number.isFinite(answerMs) ? answerMs : 0);
  let rawEPReward: number;

  if (!isCorrect) {
    rawEPReward = rewardConfig.wrongEp;
  } else {
    const baseSec = level === 'N4' ? rewardConfig.n4BaseSec : rewardConfig.n5BaseSec;
    const answerSec = safeAnswerMs / 1000;
    const penalty = Math.floor((answerSec / baseSec) * 5);
    rawEPReward = clamp(
      rewardConfig.maxCorrectEp - penalty,
      rewardConfig.minCorrectEp,
      rewardConfig.maxCorrectEp,
    );
  }

  const headroom = Math.max(0, maxEp - currentEp);
  const actualEPGain = Math.min(rawEPReward, headroom);
  return { rawEPReward, actualEPGain };
}

export interface EpPreviewResult extends EpCalculationResult {
  readonly msUntilNextDrop: number | null;
  readonly nextActualEPGain: number | null;
}

export function getQuestionEpPreview(
  level: ReadingLevel,
  answerMs: number,
  currentEp: number,
  maxEp: number,
  rewardConfig: QuestionRewardConfig,
): EpPreviewResult {
  const safeAnswerMs = Math.max(0, Number.isFinite(answerMs) ? answerMs : 0);
  const current = calculateQuestionEp(level, true, safeAnswerMs, currentEp, maxEp, rewardConfig);
  const baseSec = level === 'N4' ? rewardConfig.n4BaseSec : rewardConfig.n5BaseSec;
  const stepMs = (baseSec / 5) * 1000;
  const penalty = Math.floor(safeAnswerMs / stepMs);

  if (current.rawEPReward <= rewardConfig.minCorrectEp) {
    return { ...current, msUntilNextDrop: null, nextActualEPGain: null };
  }

  const nextThresholdMs = (penalty + 1) * stepMs;
  const msUntilNextDrop = Math.max(0, nextThresholdMs - safeAnswerMs);
  const nextRaw = Math.max(rewardConfig.minCorrectEp, current.rawEPReward - 1);
  const nextActualEPGain = Math.min(nextRaw, Math.max(0, maxEp - currentEp));
  return { ...current, msUntilNextDrop, nextActualEPGain };
}

/**
 * Independent question deck and grading adapter.
 * Uses its own SeededRandom instance decoupled from combat logic.
 */
export class QuestionAdapter {
  private readonly pool: readonly ReadingQuestion[];
  private readonly random: SeededRandom;
  private queue: ReadingQuestion[] = [];
  private lastQuestionId: string | null = null;

  constructor(
    readonly level: ReadingLevel,
    questions: readonly ReadingQuestion[],
    seed = Date.now(),
  ) {
    const validation = validateQuestionPool(questions, level);
    if (!validation.valid) {
      throw new Error(`問題データ検証エラー: ${validation.errors.join(' / ')}`);
    }
    this.pool = questions.map((q) => ({
      ...q,
      choices: q.choices.map((c) => ({ ...c })),
    }));
    this.random = new SeededRandom(seed);
  }

  draw(): DrawnQuestion {
    if (this.queue.length === 0) {
      this.queue = this.random.shuffle(this.pool);
      // Avoid immediate repeat across reshuffle boundary when pool has > 1 question.
      if (this.queue.length > 1 && this.queue[0]?.id === this.lastQuestionId) {
        const first = this.queue.shift()!;
        this.queue.push(first);
      }
    }

    const picked = this.queue.shift()!;
    this.lastQuestionId = picked.id;

    const displayedChoices = this.random.shuffle(picked.choices).map((c) => ({ ...c }));
    const snapshot: QuestionSnapshot = {
      id: picked.id,
      level: picked.level,
      passage: picked.passage,
      prompt: picked.prompt,
      choices: displayedChoices.map((c) => ({ ...c })),
      correctChoiceId: picked.correctChoiceId,
      explanation: picked.explanation,
      ...(picked.optionalTranslation !== undefined
        ? { optionalTranslation: picked.optionalTranslation }
        : {}),
    };

    return { snapshot, displayedChoices };
  }

  grade(params: {
    encounterId: string;
    snapshot: QuestionSnapshot;
    displayedChoices: readonly ReadingChoice[];
    selectedChoiceId: string;
    answerMs: number;
    currentEp: number;
    maxEp: number;
    rewardConfig: QuestionRewardConfig;
    waveIndex: number;
    questionTurn: number;
    enemyInstanceId: string;
  }): AnswerLogEntry {
    const displayedIds = params.displayedChoices.map((c) => c.id);
    if (!displayedIds.includes(params.selectedChoiceId)) {
      throw new Error(`Invalid choiceId "${params.selectedChoiceId}" for question ${params.snapshot.id}`);
    }

    const isCorrect = params.selectedChoiceId === params.snapshot.correctChoiceId;
    const { rawEPReward, actualEPGain } = calculateQuestionEp(
      this.level,
      isCorrect,
      params.answerMs,
      params.currentEp,
      params.maxEp,
      params.rewardConfig,
    );

    return {
      encounterId: params.encounterId,
      questionId: params.snapshot.id,
      questionSnapshot: params.snapshot,
      displayedChoiceIds: displayedIds,
      selectedChoiceId: params.selectedChoiceId,
      correctChoiceId: params.snapshot.correctChoiceId,
      isCorrect,
      answerMs: Math.max(0, Math.round(params.answerMs)),
      rawEPReward,
      actualEPGain,
      waveIndex: params.waveIndex,
      questionTurn: params.questionTurn,
      enemyInstanceId: params.enemyInstanceId,
    };
  }
}
