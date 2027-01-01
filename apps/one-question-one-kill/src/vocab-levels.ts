import type { QuizLevel } from './config.js';
import type { AppLanguage } from './i18n.js';
import type { VocabEntry } from './vocab.js';

function entry(
  level: QuizLevel,
  questionId: string,
  conceptId: string,
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb',
  answerJa: string,
  distractorsJa: readonly [string, string, string],
  translations: Record<AppLanguage, string>,
  options?: { concrete?: boolean; imageAssetId?: string },
): VocabEntry {
  return {
    questionId,
    conceptId,
    level,
    partOfSpeech,
    ...(options?.concrete !== undefined ? { concrete: options.concrete } : {}),
    ...(options?.imageAssetId !== undefined ? { imageAssetId: options.imageAssetId } : {}),
    answerJa,
    distractorsJa,
    translations,
  };
}

/**
 * Curated JLPT N4 vocabulary pool (32 entries, kanji + furigana, 6 languages).
 * Ready for N4 illustration batch registration via `imageAssetId`.
 */
export const N4_VOCAB_ENTRIES: readonly VocabEntry[] = [
  // Concrete & everyday N4 nouns
  entry('N4', 'n4_airport_001', 'airport', 'noun', '{空港|くうこう}', ['{港|みなと}', '{神社|じんじゃ}', '{工場|こうじょう}'], {
    en: 'Airport', ja: '飛行機が飛び立つ施設', es: 'Aeropuerto', zh: '机场', ko: '공항', ar: 'مطار',
  }, { concrete: true }),
  entry('N4', 'n4_bridge_001', 'bridge', 'noun', '{橋|はし}', ['{道|みち}', '{坂|さか}', '{島|しま}'], {
    en: 'Bridge', ja: '川や谷を渡る構造物', es: 'Puente', zh: '桥', ko: '다리 (교량)', ar: 'جسر',
  }, { concrete: true }),
  entry('N4', 'n4_island_001', 'island', 'noun', '{島|しま}', ['{港|みなと}', '{林|はやし}', '{湖|みずうみ}'], {
    en: 'Island', ja: 'まわりを海や水に囲まれた陸地', es: 'Isla', zh: '岛', ko: '섬', ar: 'جزيرة',
  }, { concrete: true }),
  entry('N4', 'n4_mirror_001', 'mirror', 'noun', '{鏡|かがみ}', ['{棚|たな}', '{布団|ふとん}', '{人形|にんぎょう}'], {
    en: 'Mirror', ja: '姿や顔を映す道具', es: 'Espejo', zh: '镜子', ko: '거울', ar: 'مرآة',
  }, { concrete: true }),
  entry('N4', 'n4_gift_001', 'gift', 'noun', '{贈|おく}り{物|もの}', ['{荷物|にもつ}', '{道具|どうぐ}', '{指輪|ゆびわ}'], {
    en: 'Gift', ja: '相手に感謝やお祝いで渡す品', es: 'Regalo', zh: '礼物', ko: '선물', ar: 'هدية',
  }, { concrete: true }),
  entry('N4', 'n4_luggage_001', 'luggage', 'noun', '{荷物|にもつ}', ['{切符|きっぷ}', '{住所|じゅうしょ}', '{地図|ちず}'], {
    en: 'Luggage', ja: '旅行や移動で運ぶかばん類', es: 'Equipaje', zh: '行李', ko: '짐', ar: 'أمتعة',
  }, { concrete: true }),
  entry('N4', 'n4_map_001', 'map', 'noun', '{地図|ちず}', ['{日記|にっき}', '{辞書|じしょ}', '{新聞|しんぶん}'], {
    en: 'Map', ja: '場所や道順が描かれた図', es: 'Mapa', zh: '地图', ko: '지도', ar: 'خريطة',
  }, { concrete: true }),
  entry('N4', 'n4_star_lantern_001', 'shrine', 'noun', '{神社|じんじゃ}', ['お{寺|てら}', '{美術館|びじゅつかん}', '{体育館|たいいくかん}'], {
    en: 'Shrine', ja: '鳥居があり神様をまつる場所', es: 'Santuario', zh: '神社', ko: '신사', ar: 'ضريح',
  }, { concrete: true }),
  entry('N4', 'n4_typhoon_001', 'typhoon', 'noun', '{台風|たいふう}', ['{地震|じしん}', '{雷|かみなり}', '{霧|きり}'], {
    en: 'Typhoon', ja: '強い風と大雨をもたらす渦', es: 'Tifón', zh: '台风', ko: '태풍', ar: 'إعصار',
  }, { concrete: true }),
  entry('N4', 'n4_earthquake_001', 'earthquake', 'noun', '{地震|じしん}', ['{台風|たいふう}', '{火事|かじ}', '{事故|じこ}'], {
    en: 'Earthquake', ja: '地面が大きく揺れる現象', es: 'Terremoto', zh: '地震', ko: '지진', ar: 'زلزال',
  }),
  entry('N4', 'n4_promise_001', 'promise', 'noun', '{約束|やくそく}', ['{予定|よてい}', '{準備|じゅんび}', '{経験|けいけん}'], {
    en: 'Promise', ja: '必ず守ると決めること', es: 'Promesa', zh: '约定', ko: '약속', ar: 'وعد',
  }),
  entry('N4', 'n4_preparation_001', 'preparation', 'noun', '{準備|じゅんび}', ['{約束|やくそく}', '{片付|かたづ}け', '{復習|ふくしゅう}'], {
    en: 'Preparation', ja: '始まる前に整えておくこと', es: 'Preparación', zh: '准备', ko: '준비', ar: 'تحضير',
  }),
  entry('N4', 'n4_experience_001', 'experience', 'noun', '{経験|けいけん}', ['{習慣|しゅうかん}', '{理由|りゆう}', '{意見|いけん}'], {
    en: 'Experience', ja: '実際にやってみて得たこと', es: 'Experiencia', zh: '经验', ko: '경험', ar: 'خبرة',
  }),
  entry('N4', 'n4_reason_001', 'reason', 'noun', '{理由|りゆう}', ['{意見|いけん}', '{趣味|しゅみ}', '{気分|きぶん}'], {
    en: 'Reason', ja: 'そうなったわけ・根拠', es: 'Razón', zh: '理由', ko: '이유', ar: 'سبب',
  }),
  entry('N4', 'n4_hobby_001', 'hobby', 'noun', '{趣味|しゅみ}', ['{習慣|しゅうかん}', '{仕事|しごと}', '{将来|しょうらい}'], {
    en: 'Hobby', ja: '楽しみとして続けていること', es: 'Pasatiempo', zh: '兴趣爱好', ko: '취미', ar: 'هواية',
  }),
  entry('N4', 'n4_future_001', 'future', 'noun', '{将来|しょうらい}', ['{過去|かこ}', '{最近|さいきん}', '{季節|きせつ}'], {
    en: 'Future', ja: 'これから先の未来', es: 'Futuro', zh: '将来', ko: '장래', ar: 'مستقبل',
  }),

  // N4 Verbs
  entry('N4', 'n4_decide_001', 'decide', 'verb', '{決|き}める', ['{調|しら}べる', '{集|あつ}める', '{比|くら}べる'], {
    en: 'To decide', ja: 'どれにするか確定する', es: 'Decidir', zh: '决定', ko: '결정하다', ar: 'يقرر',
  }),
  entry('N4', 'n4_investigate_001', 'research', 'verb', '{調|しら}べる', ['{届|とど}ける', '{育|そだ}てる', '{投|な}げる'], {
    en: 'To look up / check', ja: '分からないことを探して確かめる', es: 'Investigar', zh: '调查', ko: '조사하다', ar: 'يبحث',
  }),
  entry('N4', 'n4_collect_001', 'collect', 'verb', '{集|あつ}める', ['{捨|す}てる', '{分|わ}ける', '{運|はこ}ぶ'], {
    en: 'To collect', ja: 'あちこちから一つにまとめる', es: 'Coleccionar', zh: '收集', ko: '모으다', ar: 'يجمع',
  }),
  entry('N4', 'n4_carry_001', 'carry', 'verb', '{運|はこ}ぶ', ['{選|えら}ぶ', '{結|むす}ぶ', '{包|つつ}む'], {
    en: 'To carry', ja: '物を別の場所へ持って移す', es: 'Llevar', zh: '搬运', ko: '운반하다', ar: 'يحمل',
  }),
  entry('N4', 'n4_choose_001', 'choose', 'verb', '{選|えら}ぶ', ['{並|なら}ぶ', '{呼|よ}ぶ', '{遊|あそ}ぶ'], {
    en: 'To choose', ja: 'いくつかの中から一つ取る', es: 'Elegir', zh: '选择', ko: '고르다', ar: 'يختار',
  }),
  entry('N4', 'n4_deliver_001', 'deliver', 'verb', '{届|とど}ける', ['{預|あず}ける', '{片付|かたづ}ける', '{続|つづ}ける'], {
    en: 'To deliver', ja: '相手の元まで品物を渡す', es: 'Entregar', zh: '送达', ko: '배달하다', ar: 'يُوصل',
  }),
  entry('N4', 'n4_continue_001', 'continue', 'verb', '{続|つづ}ける', ['{止|と}める', '{変|か}える', '{忘|わす}れる'], {
    en: 'To continue', ja: '途中でやめずにやり通す', es: 'Continuar', zh: '继续', ko: '계속하다', ar: 'يستمر',
  }),
  entry('N4', 'n4_celebrate_001', 'celebrate', 'verb', '{祝|いわ}う', ['{謝|あやま}る', '{怒|おこ}る', '{笑|わら}う'], {
    en: 'To celebrate', ja: 'めでたい出来事を喜ぶ', es: 'Celebrar', zh: '庆祝', ko: '축하하다', ar: 'يحتفل',
  }),

  // N4 Adjectives
  entry('N4', 'n4_dangerous_001', 'dangerous', 'adjective', '{危険|きけん}', ['{安全|あんぜん}', '{便利|べんり}', '{丁寧|ていねい}'], {
    en: 'Dangerous', ja: 'けがや事故が起きそうな状態', es: 'Peligroso', zh: '危险', ko: '위험하다', ar: 'خطير',
  }),
  entry('N4', 'n4_safe_001', 'safe', 'adjective', '{安全|あんぜん}', ['{危険|きけん}', '{複雑|ふくざつ}', '{不便|ふべん}'], {
    en: 'Safe', ja: '危険がなく安心な状態', es: 'Seguro', zh: '安全', ko: '안전하다', ar: 'آمن',
  }),
  entry('N4', 'n4_polite_001', 'polite', 'adjective', '{丁寧|ていねい}', ['{簡単|かんたん}', '{特別|とくべつ}', '{自由|じゆう}'], {
    en: 'Polite', ja: '礼儀正しく心がこもっている', es: 'Educado', zh: '礼貌', ko: '정중하다', ar: 'مهذب',
  }),
  entry('N4', 'n4_strict_001', 'strict', 'adjective', '{厳|きび}しい', ['{優|やさ}しい', '{珍|めずら}しい', '{寂|さび}しい'], {
    en: 'Strict', ja: 'ルールや基準がとても手ごわい', es: 'Estricto', zh: '严格', ko: '엄격하다', ar: 'صارم',
  }),
  entry('N4', 'n4_rare_001', 'rare', 'adjective', '{珍|めずら}しい', ['{詳|くわ}しい', '{恥|は}ずかしい', '{嬉|うれ}しい'], {
    en: 'Rare / Unusual', ja: 'めったに見られない様子', es: 'Raro', zh: '稀奇', ko: '드물다', ar: 'نادر',
  }),

  // N4 Adverbs
  entry('N4', 'n4_definitely_001', 'definitely', 'adverb', '{必|かなら}ず', ['たぶん', 'めったに', 'ほとんど'], {
    en: 'Definitely / Always', ja: '例外なく間違いなく', es: 'Sin falta', zh: '一定', ko: '반드시', ar: 'بالتأكيد',
  }),
  entry('N4', 'n4_finally_001', 'finally', 'adverb', 'やっと', ['もうすぐ', 'さっき', 'どんどん'], {
    en: 'Finally (at last)', ja: '苦労の末にようやく', es: 'Por fin', zh: '终于', ko: '겨우', ar: 'أخيرًا',
  }),
  entry('N4', 'n4_gradually_001', 'gradually', 'adverb', 'だんだん', ['いきなり', 'すっきり', 'うっかり'], {
    en: 'Gradually', ja: '少しずつ順番に変化する様子', es: 'Poco a poco', zh: '渐渐地', ko: '점점', ar: 'تدريجيًا',
  }),
];

/**
 * Curated JLPT N3 vocabulary pool (32 entries, kanji + furigana, 6 languages).
 */
export const N3_VOCAB_ENTRIES: readonly VocabEntry[] = [
  // N3 Nouns
  entry('N3', 'n3_effort_001', 'effort', 'noun', '{努力|どりょく}', ['{結果|けっか}', '{影響|えいきょう}', '{条件|じょうけん}'], {
    en: 'Effort', ja: '目標に向かって力を尽くすこと', es: 'Esfuerzo', zh: '努力', ko: '노력', ar: 'جهد',
  }),
  entry('N3', 'n3_result_001', 'result', 'noun', '{結果|けっか}', ['{原因|げんいん}', '{目的|もくてき}', '{方法|ほうほう}'], {
    en: 'Result', ja: '行動のあとに出た結論や成果', es: 'Resultado', zh: '结果', ko: '결과', ar: 'نتيجة',
  }),
  entry('N3', 'n3_cause_001', 'cause', 'noun', '{原因|げんいん}', ['{結果|けっか}', '{現象|げんしょう}', '{解決|かいけつ}'], {
    en: 'Cause', ja: '出来事を引き起こしたもと', es: 'Causa', zh: '原因', ko: '원인', ar: 'سبب رئيسي',
  }),
  entry('N3', 'n3_purpose_001', 'purpose', 'noun', '{目的|もくてき}', ['{方法|ほうほう}', '{責任|せきにん}', '{状況|じょうきょう}'], {
    en: 'Purpose / Goal', ja: '達成しようと目指すねらい', es: 'Propósito', zh: '目的', ko: '목적', ar: 'هدف',
  }),
  entry('N3', 'n3_responsibility_001', 'responsibility', 'noun', '{責任|せきにん}', ['{信頼|しんらい}', '{権利|けんり}', '{規則|きそく}'], {
    en: 'Responsibility', ja: '自分が引き受けて果たすべき義務', es: 'Responsabilidad', zh: '责任', ko: '책임', ar: 'مسؤولية',
  }),
  entry('N3', 'n3_influence_001', 'influence', 'noun', '{影響|えいきょう}', ['{印象|いんしょう}', '{環境|かんきょう}', '{情報|じょうほう}'], {
    en: 'Influence', ja: '他に変化や作用を与える働き', es: 'Influencia', zh: '影响', ko: '영향', ar: 'تأثير',
  }),
  entry('N3', 'n3_environment_001', 'environment', 'noun', '{環境|かんきょう}', ['{地域|ちいき}', '{社会|しゃかい}', '{自然|しぜん}'], {
    en: 'Environment', ja: '人や生き物を取り巻く周囲の状態', es: 'Entorno', zh: '环境', ko: '환경', ar: 'بيئة',
  }),
  entry('N3', 'n3_information_001', 'information', 'noun', '{情報|じょうほう}', ['{知識|ちしき}', '{記憶|きおく}', '{資料|しりょう}'], {
    en: 'Information', ja: '判断に役立つ知らせやデータ', es: 'Información', zh: '信息', ko: '정보', ar: 'معلومات',
  }),
  entry('N3', 'n3_opportunity_001', 'opportunity', 'noun', '{機会|きかい}', ['{限界|げんかい}', '{段階|だんかい}', '{話題|わだい}'], {
    en: 'Opportunity', ja: '物事を行うのにちょうどよい折', es: 'Oportunidad', zh: '机会', ko: '기회', ar: 'فرصة',
  }),
  entry('N3', 'n3_trust_001', 'trust', 'noun', '{信頼|しんらい}', ['{感謝|かんしゃ}', '{尊敬|そんけい}', '{期待|きたい}'], {
    en: 'Trust', ja: '相手を信じて任せられる気持ち', es: 'Confianza', zh: '信赖', ko: '신뢰', ar: 'ثقة',
  }),
  entry('N3', 'n3_solution_001', 'solution', 'noun', '{解決|かいけつ}', ['{決定|けってい}', '{確認|かくにん}', '{発見|はっけん}'], {
    en: 'Solution', ja: '問題や悩みをうまく片付けること', es: 'Solución', zh: '解决', ko: '해결', ar: 'حل',
  }),
  entry('N3', 'n3_discovery_001', 'discovery', 'noun', '{発見|はっけん}', ['{発明|はつめい}', '{発表|はっぴょう}', '{発達|はったつ}'], {
    en: 'Discovery', ja: '知られていなかった物を見出すこと', es: 'Descubrimiento', zh: '发现', ko: '발견', ar: 'اكتشاف',
  }),
  entry('N3', 'n3_atmosphere_001', 'atmosphere', 'noun', '{雰囲気|ふんいき}', ['{景色|けしき}', '{表情|ひょうじょう}', '{性格|せいかく}'], {
    en: 'Atmosphere / Vibe', ja: 'その場や人が醸し出す空気感', es: 'Ambiente', zh: '氛围', ko: '분위기', ar: 'أجواء',
  }),
  entry('N3', 'n3_condition_001', 'condition', 'noun', '{条件|じょうけん}', ['{基準|きじゅん}', '{計画|けいかく}', '{内容|ないよう}'], {
    en: 'Condition / Term', ja: '成立するために必要な前提', es: 'Condición', zh: '条件', ko: '조건', ar: 'شرط',
  }),
  entry('N3', 'n3_cooperation_001', 'cooperation', 'noun', '{協力|きょうりょく}', ['{競争|きょうそう}', '{参加|さんか}', '{相談|そうだん}'], {
    en: 'Cooperation', ja: '力を合わせて一緒に取り組むこと', es: 'Cooperación', zh: '合作', ko: '협력', ar: 'تعاون',
  }),
  entry('N3', 'n3_secret_001', 'secret', 'noun', '{秘密|ひみつ}', ['{事実|じじつ}', '{誤解|ごかい}', '{話題|わだい}'], {
    en: 'Secret', ja: '他の人に知らせず隠しておくこと', es: 'Secreto', zh: '秘密', ko: '비밀', ar: 'سر',
  }),

  // N3 Verbs
  entry('N3', 'n3_realize_001', 'realize', 'verb', '{気|き}づく', ['{近|ちか}づく', '{追|お}いつく', '{落|お}ち{着|つ}く'], {
    en: 'To notice / realize', ja: '今まで見えなかったことに思い当たる', es: 'Darse cuenta', zh: '察觉', ko: '알아차리다', ar: 'يدرك',
  }),
  entry('N3', 'n3_compare_001', 'compare', 'verb', '{比|くら}べる', ['{数|かぞ}える', '{加|くわ}える', '{支|ささ}える'], {
    en: 'To compare', ja: '二つ以上を並べて違いを見る', es: 'Comparar', zh: '比较', ko: '비교하다', ar: 'يقارن',
  }),
  entry('N3', 'n3_support_001', 'support', 'verb', '{支|ささ}える', ['{抑|おさ}える', '{伝|つた}える', '{抱|かか}える'], {
    en: 'To support', ja: '倒れないよう下から保つ・助ける', es: 'Apoyar', zh: '支撑', ko: '지탱하다', ar: 'يدعم',
  }),
  entry('N3', 'n3_convey_001', 'convey', 'verb', '{伝|つた}える', ['{与|あた}える', '{抱|かか}える', '{備|そな}える'], {
    en: 'To convey / tell', ja: '言葉や思いを相手へ届ける', es: 'Transmitir', zh: '传达', ko: '전하다', ar: 'ينقل',
  }),
  entry('N3', 'n3_protect_001', 'protect', 'verb', '{守|まも}る', ['{測|はか}る', '{配|くば}る', '{握|にぎ}る'], {
    en: 'To protect', ja: '危険やルールを崩さず保つ', es: 'Proteger', zh: '守护', ko: '지키다', ar: 'يحمي',
  }),
  entry('N3', 'n3_forgive_001', 'forgive', 'verb', '{許|ゆる}す', ['{試|ため}す', '{戻|もど}す', '{隠|かく}す'], {
    en: 'To forgive / allow', ja: '過ちをとがめず受け入れる', es: 'Perdonar', zh: '原谅', ko: '용서하다', ar: 'يسامح',
  }),
  entry('N3', 'n3_hide_001', 'hide', 'verb', '{隠|かく}す', ['{探|さが}す', '{壊|こわ}す', '{残|のこ}す'], {
    en: 'To hide', ja: '人目につかないように覆う', es: 'Esconder', zh: '隐藏', ko: '숨기다', ar: 'يخفي',
  }),
  entry('N3', 'n3_give_up_001', 'give_up', 'verb', 'あきらめる', ['まとめる', 'すすめる', 'たしかめる'], {
    en: 'To give up', ja: '無理だと判断して思い切る', es: 'Rendirse', zh: '放弃', ko: '포기하다', ar: 'يستسلم',
  }),

  // N3 Adjectives
  entry('N3', 'n3_accurate_001', 'accurate', 'adjective', '{正確|せいかく}', ['{明確|めいかく}', '{豊富|ほうふ}', '{積極的|せっきょくてき}'], {
    en: 'Accurate', ja: '間違いやズレがまったくない', es: 'Preciso', zh: '准确', ko: '정확하다', ar: 'دقيق',
  }),
  entry('N3', 'n3_abundant_001', 'abundant', 'adjective', '{豊富|ほうふ}', ['{単純|たんじゅん}', '{退屈|たいくつ}', '{深刻|しんこく}'], {
    en: 'Abundant / Rich', ja: '種類や量がたっぷりある', es: 'Abundante', zh: '丰富', ko: '풍부하다', ar: 'وفير',
  }),
  entry('N3', 'n3_serious_001', 'serious_issue', 'adjective', '{深刻|しんこく}', ['{気軽|きがる}', '{快適|かいてき}', '{平和|へいわ}'], {
    en: 'Serious / Grave', ja: '問題が重く放っておけない状態', es: 'Grave', zh: '严峻', ko: '심각하다', ar: 'خطير جدًا',
  }),
  entry('N3', 'n3_comfortable_001', 'comfortable', 'adjective', '{快適|かいてき}', ['{面倒|めんどう}', '{不安|ふあん}', '{無駄|むだ}'], {
    en: 'Comfortable', ja: '心地よく過ごしやすい様子', es: 'Cómodo', zh: '舒适', ko: '쾌적하다', ar: 'مريح',
  }),
  entry('N3', 'n3_sharp_001', 'sharp', 'adjective', '{鋭|するど}い', ['{鈍|にぶ}い', '{浅|あさ}い', '{濃|こ}い'], {
    en: 'Sharp / Keen', ja: '刃先や感覚がとても研ぎ澄まされている', es: 'Agudo', zh: '敏锐', ko: '날카롭다', ar: 'حاد',
  }),

  // N3 Adverbs
  entry('N3', 'n3_unexpectedly_001', 'unexpectedly', 'adverb', '{意外|いがい}に', ['{当然|とうぜん}', '{特|とく}に', '{別|べつ}に'], {
    en: 'Unexpectedly', ja: '予想していたのと違って', es: 'Inesperadamente', zh: '出乎意料地', ko: '의외로', ar: 'على نحو غير متوقع',
  }),
  entry('N3', 'n3_suddenly_001', 'suddenly', 'adverb', '{突然|とつぜん}', ['{次第|しだい}に', '{常|つね}に', '{滅多|めった}に'], {
    en: 'Suddenly', ja: '前触れなく急に起きる様子', es: 'De repente', zh: '突然', ko: '갑자기', ar: 'فجأة',
  }),
  entry('N3', 'n3_actually_001', 'actually', 'adverb', '{実|じつ}は', ['やはり', 'もっとも', 'むしろ'], {
    en: 'Actually / In fact', ja: '本当のところを打ち明けると', es: 'En realidad', zh: '其实', ko: '사실은', ar: 'في الحقيقة',
  }),
];
