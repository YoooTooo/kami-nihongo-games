import type { DropQuestion } from './types.js';

/**
 * All 46 basic hiragana with curated visually-similar confusables
 * so difficulty scaling introduces genuine visual recognition challenges.
 */
export const HIRAGANA_QUESTIONS: readonly DropQuestion[] = [
  { id: 'h-a', prompt: 'A', answer: 'あ', confusables: ['お', 'ぬ', 'め', 'の'] },
  { id: 'h-i', prompt: 'I', answer: 'い', confusables: ['り', 'こ', 'け', 'に'] },
  { id: 'h-u', prompt: 'U', answer: 'う', confusables: ['つ', 'ら', 'ち', 'え'] },
  { id: 'h-e', prompt: 'E', answer: 'え', confusables: ['ん', 'そ', 'う', 'ら'] },
  { id: 'h-o', prompt: 'O', answer: 'お', confusables: ['あ', 'す', 'む', 'な'] },

  { id: 'h-ka', prompt: 'KA', answer: 'か', confusables: ['や', 'が', 'り', 'せ'] },
  { id: 'h-ki', prompt: 'KI', answer: 'き', confusables: ['さ', 'ち', 'も', 'ま'] },
  { id: 'h-ku', prompt: 'KU', answer: 'く', confusables: ['へ', 'し', 'て', 'つ'] },
  { id: 'h-ke', prompt: 'KE', answer: 'け', confusables: ['は', 'に', 'い', 'ほ'] },
  { id: 'h-ko', prompt: 'KO', answer: 'こ', confusables: ['に', 'た', 'い', 'て'] },

  { id: 'h-sa', prompt: 'SA', answer: 'さ', confusables: ['き', 'ち', 'ら', 'せ'] },
  { id: 'h-shi', prompt: 'SHI', answer: 'し', confusables: ['つ', 'く', 'も', 'て'] },
  { id: 'h-su', prompt: 'SU', answer: 'す', confusables: ['む', 'お', 'ま', 'ぬ'] },
  { id: 'h-se', prompt: 'SE', answer: 'せ', confusables: ['さ', 'も', 'か', 'き'] },
  { id: 'h-so', prompt: 'SO', answer: 'そ', confusables: ['て', 'ろ', 'る', 'え'] },

  { id: 'h-ta', prompt: 'TA', answer: 'た', confusables: ['な', 'に', 'こ', 'ち'] },
  { id: 'h-chi', prompt: 'CHI', answer: 'ち', confusables: ['ら', 'さ', 'き', 'う'] },
  { id: 'h-tsu', prompt: 'TSU', answer: 'つ', confusables: ['う', 'し', 'て', 'く'] },
  { id: 'h-te', prompt: 'TE', answer: 'て', confusables: ['そ', 'と', 'つ', 'く'] },
  { id: 'h-to', prompt: 'TO', answer: 'と', confusables: ['て', 'こ', 'そ', 'し'] },

  { id: 'h-na', prompt: 'NA', answer: 'な', confusables: ['た', 'は', 'ほ', 'お'] },
  { id: 'h-ni', prompt: 'NI', answer: 'に', confusables: ['こ', 'た', 'け', 'は'] },
  { id: 'h-nu', prompt: 'NU', answer: 'ぬ', confusables: ['め', 'ね', 'わ', 'れ'] },
  { id: 'h-ne', prompt: 'NE', answer: 'ね', confusables: ['れ', 'わ', 'ぬ', 'め'] },
  { id: 'h-no', prompt: 'NO', answer: 'の', confusables: ['め', 'ぬ', 'あ', 'つ'] },

  { id: 'h-ha', prompt: 'HA', answer: 'は', confusables: ['ほ', 'ま', 'け', 'な'] },
  { id: 'h-hi', prompt: 'HI', answer: 'ひ', confusables: ['し', 'て', 'く', 'ぴ'] },
  { id: 'h-fu', prompt: 'FU', answer: 'ふ', confusables: ['う', 'ら', 'ぶ', 'お'] },
  { id: 'h-he', prompt: 'HE', answer: 'へ', confusables: ['く', 'て', 'つ', 'し'] },
  { id: 'h-ho', prompt: 'HO', answer: 'ほ', confusables: ['は', 'ま', 'な', 'け'] },

  { id: 'h-ma', prompt: 'MA', answer: 'ま', confusables: ['ほ', 'は', 'も', 'き'] },
  { id: 'h-mi', prompt: 'MI', answer: 'み', confusables: ['む', 'す', 'ぬ', 'め'] },
  { id: 'h-mu', prompt: 'MU', answer: 'む', confusables: ['す', 'お', 'み', 'な'] },
  { id: 'h-me', prompt: 'ME', answer: 'め', confusables: ['ぬ', 'の', 'あ', 'わ'] },
  { id: 'h-mo', prompt: 'MO', answer: 'も', confusables: ['ま', 'し', 'き', 'せ'] },

  { id: 'h-ya', prompt: 'YA', answer: 'や', confusables: ['か', 'ゆ', 'よ', 'せ'] },
  { id: 'h-yu', prompt: 'YU', answer: 'ゆ', confusables: ['や', 'め', 'ぬ', 'の'] },
  { id: 'h-yo', prompt: 'YO', answer: 'よ', confusables: ['ま', 'ほ', 'は', 'な'] },

  { id: 'h-ra', prompt: 'RA', answer: 'ら', confusables: ['ち', 'う', 'さ', 'え'] },
  { id: 'h-ri', prompt: 'RI', answer: 'り', confusables: ['い', 'け', 'に', 'し'] },
  { id: 'h-ru', prompt: 'RU', answer: 'る', confusables: ['ろ', 'そ', 'ら', 'ち'] },
  { id: 'h-re', prompt: 'RE', answer: 'れ', confusables: ['わ', 'ね', 'ぬ', 'め'] },
  { id: 'h-ro', prompt: 'RO', answer: 'ろ', confusables: ['る', 'そ', 'て', 'ち'] },

  { id: 'h-wa', prompt: 'WA', answer: 'わ', confusables: ['れ', 'ね', 'ぬ', 'め'] },
  { id: 'h-wo', prompt: 'WO', answer: 'を', confusables: ['ち', 'お', 'さ', 'え'] },
  { id: 'h-n', prompt: 'N', answer: 'ん', confusables: ['え', 'そ', 'し', 'て'] },
];
