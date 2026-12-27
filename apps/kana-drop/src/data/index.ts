import { SeededRandom } from '@kami-nihongo/game-core';
import { HIRAGANA_QUESTIONS } from './hiragana.js';
import { KANJI_QUESTIONS } from './kanji.js';
import { KATAKANA_QUESTIONS } from './katakana.js';
import type { DropQuestion, GameModeId, ModeDefinition } from './types.js';
import { WORD_QUESTIONS } from './words.js';

export type { DropQuestion, GameModeId, ModeDefinition } from './types.js';

export const MODE_ORDER: readonly GameModeId[] = ['hiragana', 'katakana', 'words', 'kanji'];

export const MODES: Record<GameModeId, ModeDefinition> = {
  hiragana: {
    id: 'hiragana',
    title: 'HIRAGANA',
    badge: '46 BASIC',
    samplePrompt: 'KA',
    sampleAnswer: 'か',
    subtitle: 'Catch the matching Hiragana!',
    accentColor: '#ff7062',
    wideTiles: false,
    questions: HIRAGANA_QUESTIONS,
  },
  katakana: {
    id: 'katakana',
    title: 'KATAKANA',
    badge: '46 BASIC',
    samplePrompt: 'KA',
    sampleAnswer: 'カ',
    subtitle: 'Catch the matching Katakana!',
    accentColor: '#4fd2f5',
    wideTiles: false,
    questions: KATAKANA_QUESTIONS,
  },
  words: {
    id: 'words',
    title: 'WORDS',
    badge: '40 WORDS',
    samplePrompt: 'Cat',
    sampleAnswer: 'ねこ',
    subtitle: 'Catch the Japanese word!',
    accentColor: '#7be07b',
    wideTiles: true,
    questions: WORD_QUESTIONS,
  },
  kanji: {
    id: 'kanji',
    title: 'KANJI',
    badge: '40 KANJI',
    samplePrompt: 'ねこ',
    sampleAnswer: '猫',
    subtitle: 'Catch the matching Kanji!',
    accentColor: '#ffc94a',
    wideTiles: false,
    questions: KANJI_QUESTIONS,
  },
};

/**
 * Shuffled non-repeating question deck that never repeats the same item
 * back-to-back across deck reshuffles.
 */
export class DropQuestionDeck {
  private queue: DropQuestion[] = [];
  private lastId: string | null = null;

  constructor(
    private readonly questions: readonly DropQuestion[],
    private readonly random: SeededRandom = new SeededRandom(1),
  ) {
    if (!questions.length) {
      throw new Error('Mode question list cannot be empty');
    }
  }

  next(): DropQuestion {
    if (!this.queue.length) {
      this.queue = this.random.shuffle(this.questions);
      if (this.queue.length > 1 && this.queue[0]?.id === this.lastId) {
        this.queue.push(this.queue.shift()!);
      }
    }
    const item = this.queue.shift()!;
    this.lastId = item.id;
    return item;
  }

  /**
   * Pick `count` unique wrong answers, blending visually-similar confusables
   * with random answers from the same mode according to `similarChance`.
   */
  pickDistractors(question: DropQuestion, count: number, similarChance: number): string[] {
    const chosen = new Set<string>();
    const forbidden = question.answer;

    // 1. Candidate confusables (excluding the answer itself and any duplicates)
    const confusables = this.random.shuffle(
      question.confusables.filter((c) => c !== forbidden),
    );
    // 2. Fallback pool from all answers in the same mode
    const pool = this.random.shuffle(
      this.questions.map((q) => q.answer).filter((a) => a !== forbidden),
    );

    let confIdx = 0;
    let poolIdx = 0;
    while (chosen.size < count && (confIdx < confusables.length || poolIdx < pool.length)) {
      const useSimilar = confIdx < confusables.length && this.random.next() < similarChance;
      if (useSimilar) {
        const candidate = confusables[confIdx++]!;
        if (!chosen.has(candidate)) chosen.add(candidate);
      } else if (poolIdx < pool.length) {
        const candidate = pool[poolIdx++]!;
        if (!chosen.has(candidate)) chosen.add(candidate);
      } else if (confIdx < confusables.length) {
        const candidate = confusables[confIdx++]!;
        if (!chosen.has(candidate)) chosen.add(candidate);
      }
    }

    return [...chosen];
  }
}
