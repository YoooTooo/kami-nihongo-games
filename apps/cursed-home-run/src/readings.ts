import type { Question } from '@kami-nihongo/quiz-engine';

// Within each level, distractors are real readings of the other words.
const words = {
  N5: [
    '山 やま','川 かわ','空 そら','海 うみ','水 みず','火 ひ','花 はな','雨 あめ',
    '犬 いぬ','猫 ねこ','魚 さかな','鳥 とり','右 みぎ','左 ひだり','上 うえ','下 した',
    '駅 えき','車 くるま','電車 でんしゃ','学校 がっこう','先生 せんせい','友達 ともだち',
    '本 ほん','名前 なまえ','手 て','耳 みみ','目 め','口 くち','足 あし','朝 あさ',
  ],
  N4: [
    '朝食 ちょうしょく','夕飯 ゆうはん','食堂 しょくどう','料理 りょうり','野菜 やさい',
    '旅館 りょかん','旅行 りょこう','住所 じゅうしょ','地図 ちず','空港 くうこう',
    '特急 とっきゅう','交通 こうつう','運転 うんてん','出発 しゅっぱつ','帰国 きこく',
    '試験 しけん','勉強 べんきょう','練習 れんしゅう','教室 きょうしつ','質問 しつもん',
    '時計 とけい','写真 しゃしん','手紙 てがみ','映画 えいが','音楽 おんがく',
    '病院 びょういん','家族 かぞく','天気 てんき','季節 きせつ','公園 こうえん',
  ],
  N3: [
    '環境 かんきょう','関係 かんけい','感情 かんじょう','観光 かんこう','関心 かんしん',
    '経験 けいけん','経済 けいざい','計画 けいかく','結果 けっか','結論 けつろん',
    '条件 じょうけん','状態 じょうたい','情報 じょうほう','状況 じょうきょう','常識 じょうしき',
    '必要 ひつよう','費用 ひよう','理由 りゆう','利用 りよう','内容 ないよう',
    '発表 はっぴょう','発見 はっけん','発達 はったつ','発明 はつめい','発音 はつおん',
    '確認 かくにん','解決 かいけつ','改善 かいぜん','解説 かいせつ','会議 かいぎ',
  ],
};

export function readingQuestions(level: Question['level']): Question[] {
  const list = words[level];
  return list.map((entry,index) => {
    const [word,reading] = entry.split(' ') as [string,string];
    const id = 'home-' + level + '-' + index;
    const offsets = level === 'N3' ? [0,1,2,3] : [0,3,8,13];
    const choices = offsets.map((offset,i) => ({
      id: id+'-'+i,
      text: list[(index+offset)%list.length]!.split(' ')[1]!,
    }));
    return {
      id, level, category:'kanji', prompt:word, choices,
      correctChoiceId:id+'-0', explanation:word+' → '+reading,
    };
  });
}
