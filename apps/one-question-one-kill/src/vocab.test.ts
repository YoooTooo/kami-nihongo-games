import { describe, expect, it } from 'vitest';
import { SeededRandom } from '@kami-nihongo/game-core';
import { ALL_APP_LANGUAGES, isRtlLanguage } from './i18n.js';
import {
  buildClientQuestionPayload,
  IMAGE_ASSET_REGISTRY,
  N5_VOCAB_ENTRIES,
  selectPlayableVocabPool,
  validateVocabDataset,
  VocabDeck,
  type VocabEntry,
} from './vocab.js';

describe('N5 vocabulary dataset quality', () => {
  it('passes all dataset integrity checks with zero errors', () => {
    expect(validateVocabDataset(N5_VOCAB_ENTRIES)).toEqual([]);
    expect(N5_VOCAB_ENTRIES.length).toBeGreaterThanOrEqual(50);
  });

  it('contains only pure N5 vocabulary (no grammar fill-in-the-blank or long passages)', () => {
    for (const entry of N5_VOCAB_ENTRIES) {
      expect(entry.level).toBe('N5');
      expect(['noun', 'verb', 'adjective', 'adverb']).toContain(entry.partOfSpeech);
      expect(entry.distractorsJa).toHaveLength(3);
      for (const lang of ALL_APP_LANGUAGES) {
        const text = entry.translations[lang];
        expect(text, `Missing ${lang} translation for ${entry.questionId}`).toBeTruthy();
        expect(text!).not.toContain('_____');
        expect(text!.length).toBeLessThanOrEqual(40);
      }
    }
  });

  it('registers valid opaque imageAssetIds without leaking answer text in IDs', () => {
    const withImages = N5_VOCAB_ENTRIES.filter((e) => e.imageAssetId);
    expect(withImages.length).toBeGreaterThanOrEqual(5);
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

describe('multilingual pool selection and VocabDeck', () => {
  it('excludes entries missing a translation in either player language (no silent English fallback)', () => {
    const customPool: VocabEntry[] = [
      {
        questionId: 'q_both',
        conceptId: 'apple',
        level: 'N5',
        partOfSpeech: 'noun',
        answerJa: 'りんご',
        distractorsJa: ['みかん', 'ぶどう', 'もも'],
        translations: { en: 'Apple', ar: 'تفاحة' },
      },
      {
        questionId: 'q_missing_ar',
        conceptId: 'pear',
        level: 'N5',
        partOfSpeech: 'noun',
        answerJa: 'なし',
        distractorsJa: ['りんご', 'ぶどう', 'もも'],
        translations: { en: 'Pear' },
      },
    ];

    const { textPool } = selectPlayableVocabPool(customPool, ['en', 'ar']);
    expect(textPool.map((e) => e.questionId)).toEqual(['q_both']);

    const deck = new VocabDeck(customPool, ['en', 'ar'], new SeededRandom(7), { allowImages: false });
    for (let i = 0; i < 6; i++) {
      const inst = deck.next();
      expect(inst.questionId).toBe('q_both');
    }
  });

  it('delivers the same concept and identical choice order to EN and AR players without leaking correctChoiceId', () => {
    const deck = new VocabDeck(N5_VOCAB_ENTRIES, ['en', 'ar'], new SeededRandom(42), { allowImages: false });
    const instance = deck.next({ forceFormat: 'localized_text' });

    const enPayload = buildClientQuestionPayload(instance, 'en');
    const arPayload = buildClientQuestionPayload(instance, 'ar');

    expect(enPayload.questionInstanceId).toBe(arPayload.questionInstanceId);
    expect(enPayload.choices).toEqual(arPayload.choices);
    expect(enPayload.choices.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(enPayload.promptText).not.toBe(arPayload.promptText);
    expect(enPayload.promptLang).toBe('en');
    expect(arPayload.promptLang).toBe('ar');

    // Verify no secret answer metadata leaks into client payloads
    expect('correctChoiceId' in enPayload).toBe(false);
    expect('questionId' in enPayload).toBe(false);
    expect('conceptId' in enPayload).toBe(false);
    expect('correctChoiceId' in arPayload).toBe(false);
  });

  it('mixes text and image questions when enabled and falls back cleanly when disabled', () => {
    const mixedDeck = new VocabDeck(N5_VOCAB_ENTRIES, ['en', 'ja'], new SeededRandom(123), {
      allowImages: true,
      imageRatio: 0.3,
    });
    let imageCount = 0;
    let textCount = 0;
    for (let i = 0; i < 40; i++) {
      const inst = mixedDeck.next();
      if (inst.format === 'image') imageCount++;
      else textCount++;
    }
    expect(imageCount).toBeGreaterThan(0);
    expect(textCount).toBeGreaterThan(0);

    const textOnlyDeck = new VocabDeck(N5_VOCAB_ENTRIES, ['en', 'ja'], new SeededRandom(123), {
      allowImages: false,
      imageRatio: 0.3,
    });
    for (let i = 0; i < 20; i++) {
      expect(textOnlyDeck.next().format).toBe('localized_text');
    }
  });

  it('avoids duplicate questions within a match until pool exhaustion', () => {
    const deck = new VocabDeck(N5_VOCAB_ENTRIES, ['en'], new SeededRandom(99), { allowImages: false });
    const seen = new Set<string>();
    const count = Math.min(30, deck.playableCount);
    for (let i = 0; i < count; i++) {
      const q = deck.next();
      expect(seen.has(q.questionId)).toBe(false);
      seen.add(q.questionId);
    }
  });
});
