import { describe, expect, it } from 'vitest';
import { SeededRandom } from '@kami-nihongo/game-core';
import { ALL_APP_LANGUAGES, isRtlLanguage } from './i18n.js';
import {
  buildClientQuestionPayload,
  GrammarDeck,
  IMAGE_ASSET_REGISTRY,
  N3_VOCAB_ENTRIES,
  N4_VOCAB_ENTRIES,
  N5_VOCAB_ENTRIES,
  renderRubyHtml,
  selectPlayableVocabPool,
  stripRubyToPlain,
  stripRubyToReading,
  validateVocabDataset,
  VOCAB_ENTRIES_BY_LEVEL,
  VocabDeck,
  type VocabEntry,
} from './vocab.js';

describe('Kanji + Furigana ruby helpers', () => {
  it('converts {漢字|ふりがな} to plain, reading, and safe <ruby> HTML', () => {
    expect(stripRubyToPlain('{犬|いぬ}')).toBe('犬');
    expect(stripRubyToReading('{犬|いぬ}')).toBe('いぬ');
    expect(renderRubyHtml('{犬|いぬ}')).toBe('<ruby translate="no" class="notranslate">犬<rp>(</rp><rt>いぬ</rt><rp>)</rp></ruby>');

    expect(stripRubyToPlain('{食|た}べる')).toBe('食べる');
    expect(stripRubyToReading('{食|た}べる')).toBe('たべる');
    expect(renderRubyHtml('{食|た}べる')).toBe('<ruby translate="no" class="notranslate">食<rp>(</rp><rt>た</rt><rp>)</rp></ruby>べる');

    expect(stripRubyToPlain('りんご')).toBe('りんご');
    expect(renderRubyHtml('りんご')).toBe('りんご');
  });
});

describe('JLPT N5 / N4 / N3 vocabulary dataset quality', () => {
  it('passes all dataset integrity checks across N5, N4, and N3 with zero errors', () => {
    const allEntries = [...N5_VOCAB_ENTRIES, ...N4_VOCAB_ENTRIES, ...N3_VOCAB_ENTRIES];
    expect(validateVocabDataset(allEntries)).toEqual([]);
    expect(N5_VOCAB_ENTRIES.length).toBeGreaterThanOrEqual(50);
    expect(N4_VOCAB_ENTRIES.length).toBeGreaterThanOrEqual(30);
    expect(N3_VOCAB_ENTRIES.length).toBeGreaterThanOrEqual(30);
  });

  it('contains pure vocabulary with natural kanji+furigana and complete 6-language translations across N5-N3', () => {
    const dog = N5_VOCAB_ENTRIES.find((e) => e.conceptId === 'dog');
    expect(dog?.translations.en).toBe('Dog');
    expect(dog?.answerJa).toBe('{犬|いぬ}');

    for (const level of ['N5', 'N4', 'N3'] as const) {
      for (const entry of VOCAB_ENTRIES_BY_LEVEL[level]) {
        expect(entry.level).toBe(level);
        expect(['noun', 'verb', 'adjective', 'adverb']).toContain(entry.partOfSpeech);
        expect(entry.distractorsJa).toHaveLength(3);
        for (const lang of ALL_APP_LANGUAGES) {
          const text = entry.translations[lang];
          expect(text, `Missing ${lang} translation for ${entry.questionId}`).toBeTruthy();
          expect(text!).not.toContain('_____');
          expect(text!.length).toBeLessThanOrEqual(40);
        }
      }
    }
  });

  it('registers valid opaque imageAssetIds without leaking answer text in IDs', () => {
    const withImages = N5_VOCAB_ENTRIES.filter((e) => e.imageAssetId);
    expect(withImages.length).toBeGreaterThanOrEqual(17);
    for (const entry of withImages) {
      const id = entry.imageAssetId!;
      expect(id).toMatch(/^asset_v\d+$/);
      expect(IMAGE_ASSET_REGISTRY[id]).toBeDefined();
    }
  });

  it('marks Arabic as RTL and other languages as LTR', () => {
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('en')).toBe(false);
    expect(isRtlLanguage('ja')).toBe(false);
  });
});

describe('VocabDeck and GrammarDeck', () => {
  it('excludes entries missing a translation in either player language', () => {
    const customPool: VocabEntry[] = [
      {
        questionId: 'q_both',
        conceptId: 'apple',
        level: 'N5',
        partOfSpeech: 'noun',
        answerJa: 'りんご',
        distractorsJa: ['みかん', 'ぶどう', '{桃|もも}'],
        translations: { en: 'Apple', ar: 'تفاحة' },
      },
      {
        questionId: 'q_missing_ar',
        conceptId: 'pear',
        level: 'N5',
        partOfSpeech: 'noun',
        answerJa: '{梨|なし}',
        distractorsJa: ['りんご', 'ぶどう', '{桃|もも}'],
        translations: { en: 'Pear' },
      },
    ];

    const { textPool } = selectPlayableVocabPool(customPool, ['en', 'ar']);
    expect(textPool.map((e) => e.questionId)).toEqual(['q_both']);
  });

  it('delivers identical kanji+ruby choice order to EN and AR players without leaking correctChoiceId', () => {
    const deck = new VocabDeck(N5_VOCAB_ENTRIES, ['en', 'ar'], new SeededRandom(42), { allowImages: false });
    const instance = deck.next({ forceFormat: 'localized_text' });

    const enPayload = buildClientQuestionPayload(instance, 'en');
    const arPayload = buildClientQuestionPayload(instance, 'ar');

    expect(enPayload.questionInstanceId).toBe(arPayload.questionInstanceId);
    expect(enPayload.choices).toEqual(arPayload.choices);
    expect(enPayload.choices.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(enPayload.choices.every((c) => Boolean(c.jaRuby))).toBe(true);
    expect('correctChoiceId' in enPayload).toBe(false);
    expect('correctChoiceId' in arPayload).toBe(false);
  });

  it('serves N5, N4, and N3 grammar questions via GrammarDeck without leaking correctChoiceId', () => {
    for (const level of ['N5', 'N4', 'N3'] as const) {
      const deck = new GrammarDeck(level, new SeededRandom(5), { matchId: `g_${level}` });
      const inst = deck.next();
      expect(inst.level).toBe(level);
      expect(inst.format).toBe('grammar_text');
      expect(inst.choices).toHaveLength(4);
      expect(inst.explanation).toBeTruthy();

      const payload = buildClientQuestionPayload(inst, 'en');
      expect(payload.format).toBe('grammar_text');
      expect(payload.promptLang).toBe('ja');
      expect(payload.promptText).toBe(inst.grammarPrompt);
      expect('correctChoiceId' in payload).toBe(false);
    }
  });
});
