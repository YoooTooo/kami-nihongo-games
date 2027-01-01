import { SeededRandom } from '@kami-nihongo/game-core';
import { QUESTIONS_BY_LEVEL, QuestionDeck, readingBonusMs, type Question } from '@kami-nihongo/quiz-engine';
import { GAME_CONFIG, type QuizLevel } from './config.js';
import type { AppLanguage } from './i18n.js';
import { N4_VOCAB_ENTRIES, N3_VOCAB_ENTRIES } from './vocab-levels.js';

export type PartOfSpeech = 'noun' | 'verb' | 'adjective' | 'adverb' | 'grammar' | 'kanji';
export type PromptFormat = 'localized_text' | 'image' | 'grammar_text';

export type VocabEntry = {
  questionId: string;
  conceptId: string;
  level: QuizLevel;
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb';
  concrete?: boolean;
  translations: Partial<Record<AppLanguage, string>>;
  imageAssetId?: string;
  // Uses `{漢字|ふりがな}` inline ruby notation, e.g. `{犬|いぬ}`, `{食|た}べる`, `りんご`
  answerJa: string;
  distractorsJa: readonly [string, string, string];
};

export type PublicQuestionChoice = {
  id: string;
  ja: string;
  jaRuby?: string;
};

export type PreparedQuestionInstance = {
  questionInstanceId: string;
  questionId: string;
  conceptId: string;
  level: QuizLevel;
  partOfSpeech: PartOfSpeech;
  format: PromptFormat;
  imageAssetId?: string;
  choices: PublicQuestionChoice[];
  correctChoiceId: string;
  translations: Partial<Record<AppLanguage, string>>;
  grammarPrompt?: string;
  explanation?: string;
  firstAnswerMs: number;
  rankGraceMs: number;
};

export type ClientQuestionPayload = {
  questionInstanceId: string;
  level: QuizLevel;
  partOfSpeech: PartOfSpeech;
  format: PromptFormat;
  promptText?: string;
  promptLang?: AppLanguage;
  imageAssetId?: string;
  choices: PublicQuestionChoice[];
  firstAnswerMs: number;
  rankGraceMs: number;
};

export type ImageAssetDescriptor = {
  assetId: string;
  url: string;
  frameCount: number;
  frameIndex: number;
  frameWidth: number;
  frameHeight: number;
};

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Strip `{漢字|ふりがな}` ruby syntax to plain Japanese (`漢字`).
 */
export function stripRubyToPlain(rubyText: string): string {
  return rubyText.replace(/\{([^|{}]+)\|([^|{}]+)\}/g, '$1');
}

/**
 * Strip `{漢字|ふりがな}` ruby syntax to reading-only hiragana (`ふりがな`).
 */
export function stripRubyToReading(rubyText: string): string {
  return rubyText.replace(/\{([^|{}]+)\|([^|{}]+)\}/g, '$2');
}

/**
 * Safely render `{漢字|ふりがな}` inline markup to HTML `<ruby>漢字<rt>ふりがな</rt></ruby>`.
 */
export function renderRubyHtml(rubyText: string): string {
  let out = '';
  const regex = /\{([^|{}]+)\|([^|{}]+)\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rubyText)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(rubyText.slice(lastIndex, match.index));
    }
    const base = escapeHtml(match[1]!);
    const reading = escapeHtml(match[2]!);
    out += `<ruby translate="no" class="notranslate">${base}<rp>(</rp><rt>${reading}</rt><rp>)</rp></ruby>`;
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < rubyText.length) {
    out += escapeHtml(rubyText.slice(lastIndex));
  }
  return out;
}

// Registered original Kami × Nihongo illustrations mapped to opaque asset IDs
// so filenames never reveal the Japanese answer over the wire or in DOM attributes.
export const IMAGE_ASSET_REGISTRY: Record<string, ImageAssetDescriptor> = {
  asset_v01: {
    assetId: 'asset_v01',
    url: new URL('../../../asset/object/optimized/stable/jitensha.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v02: {
    assetId: 'asset_v02',
    url: new URL('../../../asset/object/optimized/stable/kibako.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v03: {
    assetId: 'asset_v03',
    url: new URL('../../../asset/object/optimized/animate/tori.webp', import.meta.url).href,
    frameCount: 2,
    frameIndex: 1,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v04: {
    assetId: 'asset_v04',
    url: new URL('../../../asset/object/optimized/animate/koi.webp', import.meta.url).href,
    frameCount: 2,
    frameIndex: 1,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v05: {
    assetId: 'asset_v05',
    url: new URL('../../../asset/object/optimized/depth/sakura.webp', import.meta.url).href,
    frameCount: 2,
    frameIndex: 1,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v06: {
    assetId: 'asset_v06',
    url: new URL('../../../asset/vocab/optimized/apple.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v07: {
    assetId: 'asset_v07',
    url: new URL('../../../asset/vocab/optimized/cat.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v08: {
    assetId: 'asset_v08',
    url: new URL('../../../asset/vocab/optimized/dog.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v09: {
    assetId: 'asset_v09',
    url: new URL('../../../asset/vocab/optimized/umbrella.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v10: {
    assetId: 'asset_v10',
    url: new URL('../../../asset/vocab/optimized/clock.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v11: {
    assetId: 'asset_v11',
    url: new URL('../../../asset/vocab/optimized/book.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v12: {
    assetId: 'asset_v12',
    url: new URL('../../../asset/vocab/optimized/eat.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v13: {
    assetId: 'asset_v13',
    url: new URL('../../../asset/vocab/optimized/sleep.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v14: {
    assetId: 'asset_v14',
    url: new URL('../../../asset/vocab/optimized/water.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v15: {
    assetId: 'asset_v15',
    url: new URL('../../../asset/vocab/optimized/bread.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v16: {
    assetId: 'asset_v16',
    url: new URL('../../../asset/vocab/optimized/mountain.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v17: {
    assetId: 'asset_v17',
    url: new URL('../../../asset/vocab/optimized/rain.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v18: {
    assetId: 'asset_v18',
    url: new URL('../../../asset/vocab/optimized/train.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v19: {
    assetId: 'asset_v19',
    url: new URL('../../../asset/vocab/optimized/moon.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v20: {
    assetId: 'asset_v20',
    url: new URL('../../../asset/vocab/optimized/key.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v21: {
    assetId: 'asset_v21',
    url: new URL('../../../asset/vocab/optimized/car.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v22: {
    assetId: 'asset_v22',
    url: new URL('../../../asset/vocab/optimized/tea.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v23: {
    assetId: 'asset_v23',
    url: new URL('../../../asset/vocab/optimized/star.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v24: {
    assetId: 'asset_v24',
    url: new URL('../../../asset/vocab/optimized/drink.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v25: {
    assetId: 'asset_v25',
    url: new URL('../../../asset/vocab/optimized/run.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v26: {
    assetId: 'asset_v26',
    url: new URL('../../../asset/vocab/optimized/swim.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v27: {
    assetId: 'asset_v27',
    url: new URL('../../../asset/vocab/optimized/read.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v28: {
    assetId: 'asset_v28',
    url: new URL('../../../asset/vocab/optimized/write.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
  asset_v29: {
    assetId: 'asset_v29',
    url: new URL('../../../asset/vocab/optimized/house.webp', import.meta.url).href,
    frameCount: 1,
    frameIndex: 0,
    frameWidth: 384,
    frameHeight: 384,
  },
};

const decodedImageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadVocabImage(assetId: string): Promise<HTMLImageElement> {
  const descriptor = IMAGE_ASSET_REGISTRY[assetId];
  if (!descriptor) {
    return Promise.reject(new Error(`Unknown image asset: ${assetId}`));
  }
  const existing = decodedImageCache.get(assetId);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Image API unavailable'));
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img), () => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => {
      decodedImageCache.delete(assetId);
      reject(new Error(`Failed to load image asset ${assetId}`));
    };
    img.src = descriptor.url;
  });

  decodedImageCache.set(assetId, promise);
  return promise;
}

export async function renderVocabImageToCanvas(canvas: HTMLCanvasElement, assetId: string): Promise<boolean> {
  const descriptor = IMAGE_ASSET_REGISTRY[assetId];
  if (!descriptor) return false;
  try {
    const img = await loadVocabImage(assetId);
    if (!canvas.isConnected) return true;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const sw = Math.floor(img.naturalWidth / descriptor.frameCount) || descriptor.frameWidth;
    const sh = img.naturalHeight || descriptor.frameHeight;
    const sx = sw * descriptor.frameIndex;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pad = 10;
    const maxW = canvas.width - pad * 2;
    const maxH = canvas.height - pad * 2;
    const scale = Math.min(maxW / sw, maxH / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (canvas.width - dw) / 2;
    const dy = (canvas.height - dh) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, sx, 0, sw, sh, dx, dy, dw, dh);
    return true;
  } catch {
    return false;
  }
}

export function clearVocabImageCache(): void {
  decodedImageCache.clear();
}

function v(
  questionId: string,
  conceptId: string,
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb',
  answerJa: string,
  distractorsJa: readonly [string, string, string],
  translations: Record<AppLanguage, string>,
  options?: { concrete?: boolean; imageAssetId?: string; level?: QuizLevel },
): VocabEntry {
  return {
    questionId,
    conceptId,
    level: options?.level ?? 'N5',
    partOfSpeech,
    ...(options?.concrete !== undefined ? { concrete: options.concrete } : {}),
    ...(options?.imageAssetId !== undefined ? { imageAssetId: options.imageAssetId } : {}),
    answerJa,
    distractorsJa,
    translations,
  };
}

/**
 * Curated JLPT N5 vocabulary pool with natural Japanese Kanji + Furigana ruby (`{犬|いぬ}`).
 */
export const N5_VOCAB_ENTRIES: readonly VocabEntry[] = [
  // Concrete nouns with registered original illustrations
  v('vocab_bicycle_001', 'bicycle', 'noun', '{自転車|じてんしゃ}', ['{電車|でんしゃ}', '{車|くるま}', 'バス'], {
    en: 'Bicycle', ja: 'ペダルをこぐ乗り物', es: 'Bicicleta', zh: '自行车', ko: '자전거', ar: 'دراجة',
  }, { concrete: true, imageAssetId: 'asset_v01' }),
  v('vocab_box_001', 'wooden_box', 'noun', '{箱|はこ}', ['{机|つくえ}', '{椅子|いす}', 'かばん'], {
    en: 'Box', ja: '物を入れる四角い入れ物', es: 'Caja', zh: '箱子', ko: '상자', ar: 'صندوق',
  }, { concrete: true, imageAssetId: 'asset_v02' }),
  v('vocab_bird_001', 'bird', 'noun', '{鳥|とり}', ['{猫|ねこ}', '{犬|いぬ}', '{魚|さかな}'], {
    en: 'Bird', ja: 'つばさで空を飛ぶ動物', es: 'Pájaro', zh: '鸟', ko: '새', ar: 'طائر',
  }, { concrete: true, imageAssetId: 'asset_v03' }),
  v('vocab_fish_001', 'fish', 'noun', '{魚|さかな}', ['{鳥|とり}', '{犬|いぬ}', '{猫|ねこ}'], {
    en: 'Fish', ja: '水の中を泳ぐ生き物', es: 'Pez', zh: '鱼', ko: '물고기', ar: 'سمكة',
  }, { concrete: true, imageAssetId: 'asset_v04' }),
  v('vocab_sakura_001', 'cherry_blossom', 'noun', '{桜|さくら}', ['{竹|たけ}', '{草|くさ}', '{森|もり}'], {
    en: 'Cherry blossom', ja: '春に咲くピンクの花', es: 'Flor de cerezo', zh: '樱花', ko: '벚꽃', ar: 'زهر الكرز',
  }, { concrete: true, imageAssetId: 'asset_v05' }),

  // Food & Drink
  v('vocab_apple_001', 'apple_fruit', 'noun', 'りんご', ['みかん', 'ぶどう', '{桃|もも}'], {
    en: 'Apple', ja: '赤くて丸い果物', es: 'Manzana', zh: '苹果', ko: '사과', ar: 'تفاحة',
  }, { concrete: true, imageAssetId: 'asset_v06' }),
  v('vocab_water_001', 'water', 'noun', '{水|みず}', ['お{茶|ちゃ}', '{牛乳|ぎゅうにゅう}', 'コーヒー'], {
    en: 'Water', ja: '透明な飲み物', es: 'Agua', zh: '水', ko: '물', ar: 'ماء',
  }, { concrete: true, imageAssetId: 'asset_v14' }),
  v('vocab_tea_001', 'tea', 'noun', 'お{茶|ちゃ}', ['{水|みず}', 'ジュース', 'コーヒー'], {
    en: 'Tea', ja: '葉からお湯でいれる飲み物', es: 'Té', zh: '茶', ko: '차', ar: 'شاي',
  }, { concrete: true, imageAssetId: 'asset_v22' }),
  v('vocab_bread_001', 'bread', 'noun', 'パン', ['ご{飯|はん}', '{肉|にく}', '{卵|たまご}'], {
    en: 'Bread', ja: '小麦を焼いた主食', es: 'Pan', zh: '面包', ko: '빵', ar: 'خبز',
  }, { concrete: true, imageAssetId: 'asset_v15' }),
  v('vocab_egg_001', 'egg', 'noun', '{卵|たまご}', ['パン', '{肉|にく}', '{野菜|やさい}'], {
    en: 'Egg', ja: '白いからに包まれた食材', es: 'Huevo', zh: '鸡蛋', ko: '달걀', ar: 'بيضة',
  }, { concrete: true }),
  v('vocab_meat_001', 'meat', 'noun', '{肉|にく}', ['{魚|さかな}', '{野菜|やさい}', '{卵|たまご}'], {
    en: 'Meat', ja: '牛や豚などの食材', es: 'Carne', zh: '肉', ko: '고기', ar: 'لحم',
  }, { concrete: true }),
  v('vocab_vegetable_001', 'vegetable', 'noun', '{野菜|やさい}', ['{果物|くだもの}', '{肉|にく}', '{魚|さかな}'], {
    en: 'Vegetable', ja: '畑で育つ食べ物', es: 'Verdura', zh: '蔬菜', ko: '채소', ar: 'خضار',
  }, { concrete: true }),

  // Animals
  v('vocab_cat_001', 'cat', 'noun', '{猫|ねこ}', ['{犬|いぬ}', '{鳥|とり}', '{馬|うま}'], {
    en: 'Cat', ja: 'ニャーと鳴く動物', es: 'Gato', zh: '猫', ko: '고양이', ar: 'قطة',
  }, { concrete: true, imageAssetId: 'asset_v07' }),
  v('vocab_dog_001', 'dog', 'noun', '{犬|いぬ}', ['{猫|ねこ}', '{牛|うし}', '{鳥|とり}'], {
    en: 'Dog', ja: 'ワンと鳴く動物', es: 'Perro', zh: '狗', ko: '개', ar: 'كلب',
  }, { concrete: true, imageAssetId: 'asset_v08' }),
  v('vocab_horse_001', 'horse', 'noun', '{馬|うま}', ['{牛|うし}', '{犬|いぬ}', '{猫|ねこ}'], {
    en: 'Horse', ja: '人が乗って走れる動物', es: 'Caballo', zh: '马', ko: '말', ar: 'حصان',
  }, { concrete: true }),
  v('vocab_cow_001', 'cow', 'noun', '{牛|うし}', ['{馬|うま}', '{猫|ねこ}', '{鳥|とり}'], {
    en: 'Cow', ja: '牛乳を出す動物', es: 'Vaca', zh: '牛', ko: '소', ar: 'بقرة',
  }, { concrete: true }),

  // Nature & Weather
  v('vocab_mountain_001', 'mountain', 'noun', '{山|やま}', ['{川|かわ}', '{海|うみ}', '{空|そら}'], {
    en: 'Mountain', ja: '高くそびえる自然の地形', es: 'Montaña', zh: '山', ko: '산', ar: 'جبل',
  }, { concrete: true, imageAssetId: 'asset_v16' }),
  v('vocab_river_001', 'river', 'noun', '{川|かわ}', ['{山|やま}', '{海|うみ}', '{池|いけ}'], {
    en: 'River', ja: '山から海へ流れる水', es: 'Río', zh: '河', ko: '강', ar: 'نهر',
  }, { concrete: true }),
  v('vocab_sea_001', 'sea', 'noun', '{海|うみ}', ['{川|かわ}', '{山|やま}', '{空|そら}'], {
    en: 'Sea', ja: '塩水が広がる大きな水面', es: 'Mar', zh: '海', ko: '바다', ar: 'بحر',
  }, { concrete: true }),
  v('vocab_sky_001', 'sky', 'noun', '{空|そら}', ['{海|うみ}', '{山|やま}', '{雲|くも}'], {
    en: 'Sky', ja: '見上げると青く広がる空間', es: 'Cielo', zh: '天空', ko: '하늘', ar: 'سماء',
  }, { concrete: true }),
  v('vocab_rain_001', 'rain', 'noun', '{雨|あめ}', ['{雪|ゆき}', '{風|かぜ}', '{雲|くも}'], {
    en: 'Rain', ja: '雲から降る水滴', es: 'Lluvia', zh: '雨', ko: '비', ar: 'مطر',
  }, { concrete: true, imageAssetId: 'asset_v17' }),
  v('vocab_snow_001', 'snow', 'noun', '{雪|ゆき}', ['{雨|あめ}', '{風|かぜ}', '{雲|くも}'], {
    en: 'Snow', ja: '冬に降る白い結晶', es: 'Nieve', zh: '雪', ko: '눈', ar: 'ثلج',
  }, { concrete: true }),
  v('vocab_wind_001', 'wind', 'noun', '{風|かぜ}', ['{雨|あめ}', '{雪|ゆき}', '{雲|くも}'], {
    en: 'Wind', ja: '木々をゆらす空気の流れ', es: 'Viento', zh: '风', ko: '바람', ar: 'رياح',
  }),
  v('vocab_moon_001', 'moon', 'noun', '{月|つき}', ['{星|ほし}', '{太陽|たいよう}', '{雲|くも}'], {
    en: 'Moon', ja: '夜空で白く光る天体', es: 'Luna', zh: '月亮', ko: '달', ar: 'قمر',
  }, { concrete: true, imageAssetId: 'asset_v19' }),
  v('vocab_star_001', 'star', 'noun', '{星|ほし}', ['{月|つき}', '{太陽|たいよう}', '{空|そら}'], {
    en: 'Star', ja: '夜空に小さくきらめく光', es: 'Estrella', zh: '星星', ko: '별', ar: 'نجمة',
  }, { concrete: true, imageAssetId: 'asset_v23' }),
  v('vocab_tree_001', 'tree', 'noun', '{木|き}', ['{花|はな}', '{草|くさ}', '{石|いし}'], {
    en: 'Tree', ja: '幹と枝と葉がある植物', es: 'Árbol', zh: '树', ko: '나무', ar: 'شجرة',
  }, { concrete: true }),
  v('vocab_fire_001', 'fire', 'noun', '{火|ひ}', ['{水|みず}', '{風|かぜ}', '{土|つち}'], {
    en: 'Fire', ja: '赤く燃えて熱い炎', es: 'Fuego', zh: '火', ko: '불', ar: 'نار',
  }, { concrete: true }),

  // Everyday Objects & Transport
  v('vocab_book_001', 'book', 'noun', '{本|ほん}', ['{紙|かみ}', 'ペン', 'ノート'], {
    en: 'Book', ja: 'ページをめくって読むもの', es: 'Libro', zh: '书', ko: '책', ar: 'كتاب',
  }, { concrete: true, imageAssetId: 'asset_v11' }),
  v('vocab_umbrella_001', 'umbrella', 'noun', '{傘|かさ}', ['{靴|くつ}', '{帽子|ぼうし}', 'かばん'], {
    en: 'Umbrella', ja: '雨の日にさす道具', es: 'Paraguas', zh: '雨伞', ko: '우산', ar: 'مظلة',
  }, { concrete: true, imageAssetId: 'asset_v09' }),
  v('vocab_clock_001', 'clock', 'noun', '{時計|とけい}', ['{鏡|かがみ}', 'めがね', '{鍵|かぎ}'], {
    en: 'Clock', ja: '今の時刻を示す道具', es: 'Reloj', zh: '时钟', ko: '시계', ar: 'ساعة',
  }, { concrete: true, imageAssetId: 'asset_v10' }),
  v('vocab_key_001', 'key', 'noun', '{鍵|かぎ}', ['{時計|とけい}', '{傘|かさ}', 'かばん'], {
    en: 'Key', ja: 'ドアを開け閉めする道具', es: 'Llave', zh: '钥匙', ko: '열쇠', ar: 'مفتاح',
  }, { concrete: true, imageAssetId: 'asset_v20' }),
  v('vocab_bag_001', 'bag', 'noun', 'かばん', ['{靴|くつ}', '{帽子|ぼうし}', '{財布|さいふ}'], {
    en: 'Bag', ja: '荷物を入れて持ち運ぶもの', es: 'Bolso', zh: '包', ko: '가방', ar: 'حقيبة',
  }, { concrete: true }),
  v('vocab_train_001', 'train', 'noun', '{電車|でんしゃ}', ['{車|くるま}', 'バス', '{船|ふね}'], {
    en: 'Train', ja: '線路の上を走る乗り物', es: 'Tren', zh: '电车', ko: '전철', ar: 'قطار',
  }, { concrete: true, imageAssetId: 'asset_v18' }),
  v('vocab_car_001', 'car', 'noun', '{車|くるま}', ['{電車|でんしゃ}', '{飛行機|ひこうき}', '{船|ふね}'], {
    en: 'Car', ja: '四つのタイヤで道を走る乗り物', es: 'Coche', zh: '汽车', ko: '자동차', ar: 'سيارة',
  }, { concrete: true, imageAssetId: 'asset_v21' }),
  v('vocab_desk_001', 'desk', 'noun', '{机|つくえ}', ['{椅子|いす}', '{窓|まど}', 'ドア'], {
    en: 'Desk', ja: '勉強や仕事に使う台', es: 'Escritorio', zh: '书桌', ko: '책상', ar: 'مكتب',
  }, { concrete: true }),
  v('vocab_chair_001', 'chair', 'noun', '{椅子|いす}', ['{机|つくえ}', 'ベッド', '{棚|たな}'], {
    en: 'Chair', ja: '腰をかけて座る家具', es: 'Silla', zh: '椅子', ko: '의자', ar: 'كرسي',
  }, { concrete: true }),

  // Places, People & Time
  v('vocab_school_001', 'school', 'noun', '{学校|がっこう}', ['{病院|びょういん}', '{銀行|ぎんこう}', '{駅|えき}'], {
    en: 'School', ja: '生徒が学ぶ場所', es: 'Escuela', zh: '学校', ko: '학교', ar: 'مدرسة',
  }),
  v('vocab_station_001', 'station', 'noun', '{駅|えき}', ['{学校|がっこう}', '{銀行|ぎんこう}', '{公園|こうえん}'], {
    en: 'Station', ja: '電車に乗り降りする場所', es: 'Estación', zh: '车站', ko: '역', ar: 'محطة',
  }),
  v('vocab_hospital_001', 'hospital', 'noun', '{病院|びょういん}', ['{学校|がっこう}', '{図書館|としょかん}', '{駅|えき}'], {
    en: 'Hospital', ja: '病気やけがを治す場所', es: 'Hospital', zh: '医院', ko: '병원', ar: 'مستشفى',
  }),
  v('vocab_house_001', 'house', 'noun', '{家|いえ}', ['{部屋|へや}', '{道|みち}', '{庭|にわ}'], {
    en: 'House', ja: '人が暮らす建物', es: 'Casa', zh: '房子', ko: '집', ar: 'منزل',
  }, { concrete: true, imageAssetId: 'asset_v29' }),
  v('vocab_friend_001', 'friend', 'noun', '{友達|ともだち}', ['{先生|せんせい}', '{家族|かぞく}', '{子供|こども}'], {
    en: 'Friend', ja: '仲のよい相手', es: 'Amigo', zh: '朋友', ko: '친구', ar: 'صديق',
  }),
  v('vocab_teacher_001', 'teacher', 'noun', '{先生|せんせい}', ['{学生|がくせい}', '{友達|ともだち}', '{医者|いしゃ}'], {
    en: 'Teacher', ja: '勉強を教える人', es: 'Profesor', zh: '老师', ko: '선생님', ar: 'معلم',
  }),
  v('vocab_morning_001', 'morning', 'noun', '{朝|あさ}', ['{昼|ひる}', '{夜|よる}', '{昨日|きのう}'], {
    en: 'Morning', ja: '日が昇る一日の始まり', es: 'Mañana', zh: '早上', ko: '아침', ar: 'صباح',
  }),
  v('vocab_night_001', 'night', 'noun', '{夜|よる}', ['{朝|あさ}', '{昼|ひる}', '{明日|あした}'], {
    en: 'Night', ja: '日が沈んで暗い時間', es: 'Noche', zh: '夜晚', ko: '밤', ar: 'ليل',
  }),
  v('vocab_tomorrow_001', 'tomorrow', 'noun', '{明日|あした}', ['{昨日|きのう}', '{今日|きょう}', '{来週|らいしゅう}'], {
    en: 'Tomorrow', ja: '今日の次の日', es: 'Mañana (día)', zh: '明天', ko: '내일', ar: 'غدًا',
  }),
  v('vocab_yesterday_001', 'yesterday', 'noun', '{昨日|きのう}', ['{今日|きょう}', '{明日|あした}', '{先週|せんしゅう}'], {
    en: 'Yesterday', ja: '今日の前の日', es: 'Ayer', zh: '昨天', ko: '어제', ar: 'أمس',
  }),
  v('vocab_time_001', 'time', 'noun', '{時間|じかん}', ['{名前|なまえ}', '{言葉|ことば}', '{天気|てんき}'], {
    en: 'Time', ja: '時が流れる長さや時刻', es: 'Tiempo', zh: '时间', ko: '시간', ar: 'وقت',
  }),
  v('vocab_name_001', 'name', 'noun', '{名前|なまえ}', ['{時間|じかん}', '{電話|でんわ}', '{天気|てんき}'], {
    en: 'Name', ja: '人や物を呼ぶための語', es: 'Nombre', zh: '名字', ko: '이름', ar: 'اسم',
  }),

  // Body Parts
  v('vocab_eye_001', 'eye', 'noun', '{目|め}', ['{耳|みみ}', '{口|くち}', '{手|て}'], {
    en: 'Eye', ja: '物を見る顔の器官', es: 'Ojo', zh: '眼睛', ko: '눈 (신체)', ar: 'عين',
  }, { concrete: true }),
  v('vocab_ear_001', 'ear', 'noun', '{耳|みみ}', ['{目|め}', '{口|くち}', '{足|あし}'], {
    en: 'Ear', ja: '音を聞く器官', es: 'Oreja', zh: '耳朵', ko: '귀', ar: 'أذن',
  }, { concrete: true }),
  v('vocab_hand_001', 'hand', 'noun', '{手|て}', ['{足|あし}', '{目|め}', '{口|くち}'], {
    en: 'Hand', ja: '物をつかむ腕の先', es: 'Mano', zh: '手', ko: '손', ar: 'يد',
  }, { concrete: true }),

  // Verbs
  v('vocab_eat_001', 'eat', 'verb', '{食|た}べる', ['{飲|の}む', '{見|み}る', '{寝|ね}る'], {
    en: 'To eat', ja: '料理を口に入れて味わう', es: 'Comer', zh: '吃', ko: '먹다', ar: 'يأكل',
  }, { imageAssetId: 'asset_v12' }),
  v('vocab_drink_001', 'drink', 'verb', '{飲|の}む', ['{食|た}べる', '{書|か}く', '{読|よ}む'], {
    en: 'To drink', ja: '水分を口から取り入れる', es: 'Beber', zh: '喝', ko: '마시다', ar: 'يشرب',
  }, { imageAssetId: 'asset_v24' }),
  v('vocab_read_001', 'read', 'verb', '{読|よ}む', ['{書|か}く', '{聞|き}く', '{話|はな}す'], {
    en: 'To read', ja: '文字を目で追って理解する', es: 'Leer', zh: '读', ko: '읽다', ar: 'يقرأ',
  }, { imageAssetId: 'asset_v27' }),
  v('vocab_write_001', 'write', 'verb', '{書|か}く', ['{読|よ}む', '{見|み}る', '{買|か}う'], {
    en: 'To write', ja: 'ペンで文字や絵をしるす', es: 'Escribir', zh: '写', ko: '쓰다', ar: 'يكتب',
  }, { imageAssetId: 'asset_v28' }),
  v('vocab_run_001', 'run', 'verb', '{走|はし}る', ['{泳|およ}ぐ', '{寝|ね}る', '{座|すわ}る'], {
    en: 'To run', ja: '速く足を動かして進む', es: 'Correr', zh: '跑', ko: '달리다', ar: 'يركض',
  }, { imageAssetId: 'asset_v25' }),
  v('vocab_swim_001', 'swim', 'verb', '{泳|およ}ぐ', ['{走|はし}る', '{飛|と}ぶ', '{歩|ある}く'], {
    en: 'To swim', ja: '水の中を手足で進む', es: 'Nadar', zh: '游泳', ko: '수영하다', ar: 'يسبح',
  }, { imageAssetId: 'asset_v26' }),
  v('vocab_sleep_001', 'sleep', 'verb', '{寝|ね}る', ['{起|お}きる', '{立|た}つ', '{歩|ある}く'], {
    en: 'To sleep', ja: '目を閉じて体を休める', es: 'Dormir', zh: '睡觉', ko: '자다', ar: 'ينام',
  }, { imageAssetId: 'asset_v13' }),
  v('vocab_buy_001', 'buy', 'verb', '{買|か}う', ['{売|う}る', '{作|つく}る', '{待|ま}つ'], {
    en: 'To buy', ja: 'お金を払って手に入れる', es: 'Comprar', zh: '买', ko: '사다', ar: 'يشتري',
  }),
  v('vocab_speak_001', 'speak', 'verb', '{話|はな}す', ['{聞|き}く', '{見|み}る', '{読|よ}む'], {
    en: 'To speak', ja: '声に出して相手に伝える', es: 'Hablar', zh: '说', ko: '말하다', ar: 'يتكلم',
  }),
  v('vocab_listen_001', 'listen', 'verb', '{聞|き}く', ['{話|はな}す', '{書|か}く', '{見|み}る'], {
    en: 'To listen', ja: '音や声を耳で受け取る', es: 'Escuchar', zh: '听', ko: '듣다', ar: 'يستمع',
  }),

  // Adjectives
  v('vocab_big_001', 'big', 'adjective', '{大|おお}きい', ['{小|ちい}さい', '{高|たか}い', '{長|なが}い'], {
    en: 'Big', ja: 'サイズがとても広い・大きい', es: 'Grande', zh: '大', ko: '크다', ar: 'كبير',
  }),
  v('vocab_small_001', 'small', 'adjective', '{小|ちい}さい', ['{大|おお}きい', '{広|ひろ}い', '{重|おも}い'], {
    en: 'Small', ja: 'サイズがこじんまりしている', es: 'Pequeño', zh: '小', ko: '작다', ar: 'صغير',
  }),
  v('vocab_new_001', 'new', 'adjective', '{新|あたら}しい', ['{古|ふる}い', '{安|やす}い', '{遠|とお}い'], {
    en: 'New', ja: 'できて間もない状態', es: 'Nuevo', zh: '新', ko: '새롭다', ar: 'جديد',
  }),
  v('vocab_old_001', 'old_thing', 'adjective', '{古|ふる}い', ['{新|あたら}しい', '{速|はや}い', '{若|わか}い'], {
    en: 'Old (thing)', ja: '長い年月がたった状態', es: 'Viejo', zh: '旧', ko: '오래되다', ar: 'قديم',
  }),
  v('vocab_fast_001', 'fast', 'adjective', '{速|はや}い', ['{遅|おそ}い', '{重|おも}い', '{寒|さむ}い'], {
    en: 'Fast', ja: 'スピードがとても速い', es: 'Rápido', zh: '快', ko: '빠르다', ar: 'سريع',
  }),
  v('vocab_cold_weather_001', 'cold_weather', 'adjective', '{寒|さむ}い', ['{暑|あつ}い', '{暖|あたた}かい', '{涼|すず}しい'], {
    en: 'Cold (weather)', ja: '冬の空気のように冷え込む', es: 'Frío', zh: '冷', ko: '춥다', ar: 'بارد',
  }),
  v('vocab_delicious_001', 'delicious', 'adjective', 'おいしい', ['{辛|から}い', '{甘|あま}い', 'まずい'], {
    en: 'Delicious', ja: '味がとてもよい', es: 'Delicioso', zh: '好吃', ko: '맛있다', ar: 'لذيذ',
  }),
  v('vocab_expensive_001', 'expensive', 'adjective', '{高|たか}い', ['{安|やす}い', '{低|ひく}い', '{近|ちか}い'], {
    en: 'Expensive / High', ja: '値段や位置が上にある', es: 'Caro / Alto', zh: '贵 / 高', ko: '비싸다 / 높다', ar: 'غالٍ / عالٍ',
  }),

  // Adverbs
  v('vocab_always_001', 'always', 'adverb', 'いつも', ['{時々|ときどき}', 'すぐ', 'まだ'], {
    en: 'Always', ja: '例外なく毎回', es: 'Siempre', zh: '总是', ko: '항상', ar: 'دائمًا',
  }),
  v('vocab_sometimes_001', 'sometimes', 'adverb', '{時々|ときどき}', ['いつも', '{全部|ぜんぶ}', 'ゆっくり'], {
    en: 'Sometimes', ja: 'たまにある様子', es: 'A veces', zh: '有时', ko: '가끔', ar: 'أحيانًا',
  }),
  v('vocab_slowly_001', 'slowly', 'adverb', 'ゆっくり', ['すぐ', 'とても', 'たくさん'], {
    en: 'Slowly', ja: '急がず落ち着いた速さで', es: 'Despacio', zh: '慢慢地', ko: '천천히', ar: 'ببطء',
  }),
  v('vocab_very_001', 'very', 'adverb', 'とても', ['{少|すこ}し', 'まだ', 'もう'], {
    en: 'Very', ja: '程度がひじょうに大きい', es: 'Muy', zh: '非常', ko: '매우', ar: 'جدًا',
  }),
  v('vocab_a_lot_001', 'a_lot', 'adverb', 'たくさん', ['{少|すこ}し', 'ゆっくり', 'すぐ'], {
    en: 'A lot', ja: '数や量がひじょうに多い', es: 'Mucho', zh: '很多', ko: '많이', ar: 'كثيرًا',
  }),
];

export const VOCAB_ENTRIES_BY_LEVEL: Record<QuizLevel, readonly VocabEntry[]> = {
  N5: N5_VOCAB_ENTRIES,
  N4: N4_VOCAB_ENTRIES,
  N3: N3_VOCAB_ENTRIES,
};

export { N4_VOCAB_ENTRIES, N3_VOCAB_ENTRIES };

export type DatasetValidationError = {
  questionId: string;
  reason: string;
};

export function validateVocabDataset(entries: readonly VocabEntry[]): DatasetValidationError[] {
  const errors: DatasetValidationError[] = [];
  const seenQuestionIds = new Set<string>();
  const seenConceptIds = new Set<string>();

  for (const entry of entries) {
    if (seenQuestionIds.has(entry.questionId)) {
      errors.push({ questionId: entry.questionId, reason: 'Duplicate questionId' });
    }
    seenQuestionIds.add(entry.questionId);

    if (seenConceptIds.has(entry.conceptId)) {
      errors.push({ questionId: entry.questionId, reason: 'Duplicate conceptId' });
    }
    seenConceptIds.add(entry.conceptId);

    const rawChoices = [entry.answerJa, ...entry.distractorsJa].map((s) => s.trim());
    const plainChoices = rawChoices.map((s) => stripRubyToPlain(s));
    if (plainChoices.length !== GAME_CONFIG.choiceCount) {
      errors.push({ questionId: entry.questionId, reason: 'Must have exactly 4 choices' });
    }
    if (plainChoices.some((c) => !c)) {
      errors.push({ questionId: entry.questionId, reason: 'Empty Japanese choice' });
    }
    if (new Set(plainChoices).size !== plainChoices.length) {
      errors.push({ questionId: entry.questionId, reason: 'Duplicate Japanese choice text' });
    }
    if (entry.imageAssetId && !Object.hasOwn(IMAGE_ASSET_REGISTRY, entry.imageAssetId)) {
      errors.push({ questionId: entry.questionId, reason: `Unregistered imageAssetId ${entry.imageAssetId}` });
    }
    for (const [lang, text] of Object.entries(entry.translations)) {
      if (text !== undefined && (!text.trim() || text.includes('_____'))) {
        errors.push({ questionId: entry.questionId, reason: `Invalid translation for ${lang}` });
      }
    }
  }
  return errors;
}

export function hasTranslationsForAll(entry: VocabEntry, requiredLanguages: readonly AppLanguage[]): boolean {
  for (const lang of requiredLanguages) {
    const value = entry.translations[lang];
    if (!value || !value.trim()) return false;
  }
  return true;
}

export function hasRegisteredImage(entry: VocabEntry): boolean {
  return Boolean(entry.imageAssetId && Object.hasOwn(IMAGE_ASSET_REGISTRY, entry.imageAssetId));
}

export function selectPlayableVocabPool(
  entries: readonly VocabEntry[],
  requiredLanguages: readonly AppLanguage[],
  options?: { level?: QuizLevel; allowImages?: boolean },
): { textPool: VocabEntry[]; imagePool: VocabEntry[] } {
  const level = options?.level;
  const allowImages = options?.allowImages ?? true;
  const filtered = level ? entries.filter((e) => e.level === level) : [...entries];

  const textPool = filtered.filter((e) => hasTranslationsForAll(e, requiredLanguages));
  const imagePool = allowImages
    ? filtered.filter((e) => hasRegisteredImage(e) && hasTranslationsForAll(e, requiredLanguages))
    : [];

  return { textPool, imagePool };
}

export interface DuelQuestionDeck {
  next(options?: { forceFormat?: PromptFormat; excludeAssetIds?: ReadonlySet<string> }): PreparedQuestionInstance;
}

export class VocabDeck implements DuelQuestionDeck {
  private readonly textSource: VocabEntry[];
  private readonly imageSource: VocabEntry[];
  private textQueue: VocabEntry[] = [];
  private imageQueue: VocabEntry[] = [];
  private usedInMatch = new Set<string>();
  private lastQuestionId: string | null = null;
  private instanceSeq = 0;
  private readonly imageRatio: number;
  private readonly allowImages: boolean;
  private readonly matchPrefix: string;

  constructor(
    entries: readonly VocabEntry[],
    requiredLanguages: readonly AppLanguage[],
    private readonly random: SeededRandom = new SeededRandom(1),
    options?: {
      level?: QuizLevel;
      allowImages?: boolean;
      imageRatio?: number;
      matchId?: string;
    },
  ) {
    this.allowImages = options?.allowImages ?? true;
    this.imageRatio = options?.imageRatio ?? GAME_CONFIG.imageQuestionRatio;
    const { textPool, imagePool } = selectPlayableVocabPool(entries, requiredLanguages, {
      ...(options?.level !== undefined ? { level: options.level } : {}),
      allowImages: this.allowImages,
    });
    if (!textPool.length && !imagePool.length) {
      throw new Error(`No playable vocabulary entries for languages: ${requiredLanguages.join(', ')}`);
    }
    this.textSource = textPool;
    this.imageSource = imagePool;
    this.matchPrefix = options?.matchId ?? 'm';
  }

  get playableCount(): number {
    return this.textSource.length;
  }

  get imagePlayableCount(): number {
    return this.imageSource.length;
  }

  next(options?: { forceFormat?: PromptFormat; excludeAssetIds?: ReadonlySet<string> }): PreparedQuestionInstance {
    const excluded = options?.excludeAssetIds;
    const availableImages = this.allowImages
      ? this.imageSource.filter((e) => !excluded?.has(e.imageAssetId!))
      : [];

    const wantImage = options?.forceFormat === 'image'
      ? availableImages.length > 0
      : options?.forceFormat === 'localized_text'
        ? false
        : availableImages.length > 0 && this.random.next() < this.imageRatio;

    let format: PromptFormat = wantImage ? 'image' : 'localized_text';
    let entry: VocabEntry | undefined;

    if (format === 'image') {
      entry = this.drawFromQueue('image', availableImages);
      if (!entry) format = 'localized_text';
    }
    if (!entry) {
      entry = this.drawFromQueue('text', this.textSource);
    }
    if (!entry) {
      entry = this.imageSource[0]!;
      format = 'image';
    }

    this.usedInMatch.add(entry.questionId);
    this.lastQuestionId = entry.questionId;
    this.instanceSeq += 1;

    return this.buildInstance(entry, format, `${this.matchPrefix}_q${this.instanceSeq}`);
  }

  private drawFromQueue(kind: 'text' | 'image', pool: readonly VocabEntry[]): VocabEntry | undefined {
    if (!pool.length) return undefined;
    const queue = kind === 'image' ? this.imageQueue : this.textQueue;

    const refill = () => {
      const unused = pool.filter((e) => !this.usedInMatch.has(e.questionId));
      const base = unused.length > 0 ? unused : [...pool];
      const shuffled = this.random.shuffle(base);
      if (shuffled.length > 1 && shuffled[0]?.questionId === this.lastQuestionId) {
        shuffled.push(shuffled.shift()!);
      }
      queue.push(...shuffled);
    };

    if (!queue.length) refill();

    const poolIds = new Set(pool.map((e) => e.questionId));
    while (queue.length) {
      const candidate = queue.shift()!;
      if (poolIds.has(candidate.questionId)) {
        if (this.usedInMatch.has(candidate.questionId) && pool.some((e) => !this.usedInMatch.has(e.questionId))) {
          continue;
        }
        return candidate;
      }
    }

    refill();
    return queue.shift();
  }

  private buildInstance(
    entry: VocabEntry,
    format: PromptFormat,
    questionInstanceId: string,
  ): PreparedQuestionInstance {
    const rawChoices = [
      { jaRuby: entry.answerJa, isCorrect: true },
      ...entry.distractorsJa.map((jaRuby) => ({ jaRuby, isCorrect: false })),
    ];
    const shuffled = this.random.shuffle(rawChoices);
    const choices: PublicQuestionChoice[] = shuffled.map((item, idx) => ({
      id: `c${idx + 1}`,
      ja: stripRubyToPlain(item.jaRuby),
      jaRuby: item.jaRuby,
    }));
    const correctIndex = shuffled.findIndex((item) => item.isCorrect);
    const correctChoiceId = choices[correctIndex]!.id;

    return {
      questionInstanceId,
      questionId: entry.questionId,
      conceptId: entry.conceptId,
      level: entry.level,
      partOfSpeech: entry.partOfSpeech,
      format,
      ...(format === 'image' && entry.imageAssetId ? { imageAssetId: entry.imageAssetId } : {}),
      choices,
      correctChoiceId,
      translations: { ...entry.translations },
      firstAnswerMs: GAME_CONFIG.vocabFirstAnswerMs,
      rankGraceMs: 0,
    };
  }
}

/**
 * Grammar mode adapter wrapping the existing @kami-nihongo/quiz-engine N5 / N4 / N3 pools.
 */
export class GrammarDeck implements DuelQuestionDeck {
  private readonly inner: QuestionDeck;
  private instanceSeq = 0;
  private readonly matchPrefix: string;

  constructor(
    level: QuizLevel,
    random: SeededRandom = new SeededRandom(1),
    options?: { matchId?: string },
  ) {
    this.inner = new QuestionDeck(QUESTIONS_BY_LEVEL[level], random);
    this.matchPrefix = options?.matchId ?? 'g';
  }

  next(): PreparedQuestionInstance {
    const q: Question = this.inner.next();
    this.instanceSeq += 1;
    const choices: PublicQuestionChoice[] = q.choices.map((c, idx) => ({
      id: `c${idx + 1}`,
      ja: c.text,
    }));
    const correctIndex = q.choices.findIndex((c) => c.id === q.correctChoiceId);
    const correctChoiceId = choices[Math.max(0, correctIndex)]!.id;
    const bonus = readingBonusMs(q);
    const rankGrace = Math.min(900, Math.round(bonus * 0.45));

    return {
      questionInstanceId: `${this.matchPrefix}_q${this.instanceSeq}`,
      questionId: q.id,
      conceptId: q.id,
      level: q.level,
      partOfSpeech: q.category === 'kanji' ? 'kanji' : 'grammar',
      format: 'grammar_text',
      choices,
      correctChoiceId,
      translations: {},
      grammarPrompt: q.prompt,
      ...(q.explanation !== undefined ? { explanation: q.explanation } : {}),
      firstAnswerMs: GAME_CONFIG.grammarFirstAnswerMs + bonus,
      rankGraceMs: rankGrace,
    };
  }
}

/**
 * Build the sanitized client-facing question payload for a specific player's locked language.
 * NEVER includes correctChoiceId, questionId, or conceptId.
 */
export function buildClientQuestionPayload(
  instance: PreparedQuestionInstance,
  playerLanguage: AppLanguage,
): ClientQuestionPayload {
  if (instance.format === 'grammar_text') {
    return {
      questionInstanceId: instance.questionInstanceId,
      level: instance.level,
      partOfSpeech: instance.partOfSpeech,
      format: 'grammar_text',
      promptText: instance.grammarPrompt ?? '',
      promptLang: 'ja',
      choices: instance.choices.map((c) => ({ ...c })),
      firstAnswerMs: instance.firstAnswerMs,
      rankGraceMs: instance.rankGraceMs,
    };
  }

  if (instance.format === 'image' && instance.imageAssetId) {
    return {
      questionInstanceId: instance.questionInstanceId,
      level: instance.level,
      partOfSpeech: instance.partOfSpeech,
      format: 'image',
      imageAssetId: instance.imageAssetId,
      choices: instance.choices.map((c) => ({ ...c })),
      firstAnswerMs: instance.firstAnswerMs,
      rankGraceMs: instance.rankGraceMs,
    };
  }

  const promptText = instance.translations[playerLanguage];
  if (!promptText) {
    throw new Error(`Missing translation for ${instance.questionId} in ${playerLanguage}`);
  }
  return {
    questionInstanceId: instance.questionInstanceId,
    level: instance.level,
    partOfSpeech: instance.partOfSpeech,
    format: 'localized_text',
    promptText,
    promptLang: playerLanguage,
    choices: instance.choices.map((c) => ({ ...c })),
    firstAnswerMs: instance.firstAnswerMs,
    rankGraceMs: instance.rankGraceMs,
  };
}
