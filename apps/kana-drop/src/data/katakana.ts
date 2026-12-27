import type { DropQuestion } from './types.js';

/**
 * All 46 basic katakana with visually-similar confusables
 * (e.g. シ/ツ/ソ/ン, ク/ケ/タ/ヌ, コ/ユ/ヨ, ア/マ).
 */
export const KATAKANA_QUESTIONS: readonly DropQuestion[] = [
  { id: 'k-a', prompt: 'A', answer: 'ア', confusables: ['マ', 'ヤ', 'ナ', 'テ'] },
  { id: 'k-i', prompt: 'I', answer: 'イ', confusables: ['ト', 'テ', 'ナ', 'ヒ'] },
  { id: 'k-u', prompt: 'U', answer: 'ウ', confusables: ['ワ', 'フ', 'ラ', 'ク'] },
  { id: 'k-e', prompt: 'E', answer: 'エ', confusables: ['ユ', 'コ', 'ニ', 'ヨ'] },
  { id: 'k-o', prompt: 'O', answer: 'オ', confusables: ['ホ', 'ナ', 'チ', 'キ'] },

  { id: 'k-ka', prompt: 'KA', answer: 'カ', confusables: ['ク', 'ヤ', 'ケ', 'タ'] },
  { id: 'k-ki', prompt: 'KI', answer: 'キ', confusables: ['チ', 'テ', 'モ', 'オ'] },
  { id: 'k-ku', prompt: 'KU', answer: 'ク', confusables: ['ケ', 'タ', 'ワ', 'フ'] },
  { id: 'k-ke', prompt: 'KE', answer: 'ケ', confusables: ['ク', 'タ', 'ナ', 'チ'] },
  { id: 'k-ko', prompt: 'KO', answer: 'コ', confusables: ['ユ', 'ヨ', 'ロ', 'エ'] },

  { id: 'k-sa', prompt: 'SA', answer: 'サ', confusables: ['セ', 'ナ', 'キ', 'ケ'] },
  { id: 'k-shi', prompt: 'SHI', answer: 'シ', confusables: ['ツ', 'ソ', 'ン', 'ミ'] },
  { id: 'k-su', prompt: 'SU', answer: 'ス', confusables: ['ヌ', 'マ', 'フ', 'ク'] },
  { id: 'k-se', prompt: 'SE', answer: 'セ', confusables: ['サ', 'ヒ', 'ヤ', 'モ'] },
  { id: 'k-so', prompt: 'SO', answer: 'ソ', confusables: ['ン', 'シ', 'ツ', 'ノ'] },

  { id: 'k-ta', prompt: 'TA', answer: 'タ', confusables: ['ク', 'ヌ', 'ケ', 'カ'] },
  { id: 'k-chi', prompt: 'CHI', answer: 'チ', confusables: ['テ', 'キ', 'ナ', 'オ'] },
  { id: 'k-tsu', prompt: 'TSU', answer: 'ツ', confusables: ['シ', 'ソ', 'ン', 'ミ'] },
  { id: 'k-te', prompt: 'TE', answer: 'テ', confusables: ['チ', 'ラ', 'ナ', 'ニ'] },
  { id: 'k-to', prompt: 'TO', answer: 'ト', confusables: ['イ', 'ヒ', 'レ', 'ノ'] },

  { id: 'k-na', prompt: 'NA', answer: 'ナ', confusables: ['メ', 'チ', 'サ', 'オ'] },
  { id: 'k-ni', prompt: 'NI', answer: 'ニ', confusables: ['ミ', 'エ', 'コ', 'ユ'] },
  { id: 'k-nu', prompt: 'NU', answer: 'ヌ', confusables: ['ス', 'タ', 'メ', 'ク'] },
  { id: 'k-ne', prompt: 'NE', answer: 'ネ', confusables: ['ホ', 'オ', 'ヌ', 'ス'] },
  { id: 'k-no', prompt: 'NO', answer: 'ノ', confusables: ['ソ', 'ン', 'メ', 'ヘ'] },

  { id: 'k-ha', prompt: 'HA', answer: 'ハ', confusables: ['ヘ', 'ル', 'ソ', 'ノ'] },
  { id: 'k-hi', prompt: 'HI', answer: 'ヒ', confusables: ['セ', 'レ', 'ト', 'イ'] },
  { id: 'k-fu', prompt: 'FU', answer: 'フ', confusables: ['ワ', 'ウ', 'ラ', 'ク'] },
  { id: 'k-he', prompt: 'HE', answer: 'ヘ', confusables: ['ハ', 'ノ', 'フ', 'レ'] },
  { id: 'k-ho', prompt: 'HO', answer: 'ホ', confusables: ['オ', 'ネ', 'モ', 'キ'] },

  { id: 'k-ma', prompt: 'MA', answer: 'マ', confusables: ['ア', 'ム', 'ス', 'ヤ'] },
  { id: 'k-mi', prompt: 'MI', answer: 'ミ', confusables: ['ニ', 'シ', 'ツ', 'ヨ'] },
  { id: 'k-mu', prompt: 'MU', answer: 'ム', confusables: ['マ', 'ス', 'ヌ', 'レ'] },
  { id: 'k-me', prompt: 'ME', answer: 'メ', confusables: ['ナ', 'ヌ', 'ノ', 'タ'] },
  { id: 'k-mo', prompt: 'MO', answer: 'モ', confusables: ['キ', 'ヨ', 'セ', 'チ'] },

  { id: 'k-ya', prompt: 'YA', answer: 'ヤ', confusables: ['カ', 'ア', 'マ', 'セ'] },
  { id: 'k-yu', prompt: 'YU', answer: 'ユ', confusables: ['コ', 'ヨ', 'エ', 'ロ'] },
  { id: 'k-yo', prompt: 'YO', answer: 'ヨ', confusables: ['コ', 'ユ', 'エ', 'ロ'] },

  { id: 'k-ra', prompt: 'RA', answer: 'ラ', confusables: ['フ', 'ヲ', 'テ', 'ウ'] },
  { id: 'k-ri', prompt: 'RI', answer: 'リ', confusables: ['ル', 'レ', 'イ', 'ソ'] },
  { id: 'k-ru', prompt: 'RU', answer: 'ル', confusables: ['レ', 'リ', 'ハ', 'ム'] },
  { id: 'k-re', prompt: 'RE', answer: 'レ', confusables: ['ル', 'リ', 'ヒ', 'ム'] },
  { id: 'k-ro', prompt: 'RO', answer: 'ロ', confusables: ['コ', 'ヨ', 'ユ', 'エ'] },

  { id: 'k-wa', prompt: 'WA', answer: 'ワ', confusables: ['ウ', 'フ', 'ク', 'ラ'] },
  { id: 'k-wo', prompt: 'WO', answer: 'ヲ', confusables: ['ラ', 'フ', 'テ', 'ワ'] },
  { id: 'k-n', prompt: 'N', answer: 'ン', confusables: ['ソ', 'シ', 'ツ', 'ノ'] },
];
