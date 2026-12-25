import { N4_QUESTIONS, N3_QUESTIONS } from './levels.js';
import {SeededRandom} from '@kami-nihongo/game-core';
export type QuestionCategory='grammar'|'kanji'|'vocabulary'|'kana';
export type Question={id:string;category:QuestionCategory;level:'N5'|'N4'|'N3';prompt:string;choices:{id:string;text:string}[];correctChoiceId:string;explanation?:string};

const q=(id:string,category:QuestionCategory,prompt:string,correct:string,wrong:string[],explanation:string):Question=>({id,category,level:'N5',prompt,choices:[correct,...wrong].map((text,i)=>({id:`${id}-${i}`,text})),correctChoiceId:`${id}-0`,explanation});
export const N5_QUESTIONS:Question[]=[
 q('g01','grammar','わたし_____がくせいです。','は',['を','に','で'],'「は」は話題を示します。'),
 q('g02','grammar','まいあさ 7じ_____おきます。','に',['を','で','へ'],'時刻には「に」を使います。'),
 q('g03','grammar','パン_____たべます。','を',['が','へ','と'],'対象には「を」を使います。'),
 q('g04','grammar','でんしゃ_____がっこうへ いきます。','で',['に','を','が'],'交通手段には「で」を使います。'),
 q('g05','grammar','ともだち_____えいがを みました。','と',['へ','を','まで'],'一緒にする相手には「と」を使います。'),
 q('g06','grammar','つくえの うえ_____ほんが あります。','に',['で','を','へ'],'存在する場所には「に」を使います。'),
 q('g07','grammar','きょうは きのう_____あついです。','より',['まで','しか','など'],'比較の基準には「より」を使います。'),
 q('g08','grammar','ここ_____しゃしんを とらないでください。','で',['を','が','へ'],'動作の場所には「で」を使います。'),
 q('g09','grammar','これは だれ_____かさですか。','の',['に','と','へ'],'所有者には「の」を使います。'),
 q('g10','grammar','あした とうきょう_____いきます。','へ',['を','で','が'],'移動の方向には「へ」を使います。'),
 q('g11','grammar','どちらか 一つ、みず_____おちゃを ください。','か',['で','へ','しか'],'選択には「か」を使います。'),
 q('g12','grammar','わたしは ねこ_____すきです。','が',['を','へ','で'],'「好き」の対象には「が」を使います。'),
 q('g13','grammar','この りんごは 3こ_____500えんです。','で',['に','を','が'],'数量のまとまりには「で」を使います。'),
 q('g14','grammar','しゅくだいは きのう ぜんぶ_____。','しました',['します','しています','して'],'完了した動作は過去形です。'),
 q('g15','grammar','きのうは あめが_____。','ふりました',['ふります','ふりません','ふる'],'「きのう」なので過去形です。'),
 q('g16','grammar','ここで たばこを_____ください。','すわないで',['すわない','すわなく','すった'],'禁止の依頼は「ないでください」です。'),
 q('g17','grammar','にほんごを_____ことが できます。','はなす',['はなして','はなした','はなしますか'],'能力表現の前は辞書形です。'),
 q('g18','grammar','ごはんを_____から、べんきょうします。','たべて',['たべる','たべた','たべます'],'順序を示す「てから」です。'),
 q('g19','grammar','まどを_____も いいですか。','あけて',['あける','あけた','あけない'],'許可は「て形＋もいい」です。'),
 q('g20','grammar','あした ひま_____、いっしょに いきませんか。','なら',['でも','しか','まで'],'条件には「なら」が使えます。'),
 q('k01','kanji','「学校」の よみは？','がっこう',['がくこう','がっこ','がこう'],'学校は「がっこう」です。'),
 q('k02','kanji','「先生」の よみは？','せんせい',['せんせ','せいせん','せんぜい'],'先生は「せんせい」です。'),
 q('k03','kanji','「日本語」の「本」の よみは？','ほん',['ぼん','もと','ほんじ'],'「日本語」では「本」を「ほん」と読みます。'),
 q('k04','kanji','「電車」の よみは？','でんしゃ',['てんしゃ','でんじゃ','でしゃ'],'電車は「でんしゃ」です。'),
 q('k05','kanji','「時間」の よみは？','じかん',['じけん','しかん','じっかん'],'時間は「じかん」です。'),
 q('k06','kanji','「友達」の よみは？','ともだち',['ゆうたつ','ともたち','ゆうだち'],'友達は「ともだち」です。'),
 q('k07','kanji','「毎日」の よみは？','まいにち',['まいじつ','まにち','めいにち'],'毎日は「まいにち」です。'),
 q('k08','kanji','「大丈夫」の よみは？','だいじょうぶ',['だいじょぶ','たいしょうぶ','おおじょうぶ'],'大丈夫は「だいじょうぶ」です。'),
 q('k09','kanji','「入口」の よみは？','いりぐち',['はいりぐち','いりくち','でぐち'],'入口は「いりぐち」です。'),
 q('k10','kanji','「今日」は 月よう日です。今日の よみは？','きょう',['きょうう','きょ','きのう'],'月よう日のように、いまの日を言うときは「きょう」です。')
];

export const QUESTIONS_BY_LEVEL = {N5:N5_QUESTIONS, N4:N4_QUESTIONS, N3:N3_QUESTIONS};

// Allow for reading before the speed contest. Defense still uses the
// actual interval between answers.
export function readingBonusMs(question:Question):number {
  const length = question.prompt.replace(/[\s_]/g,'').length;
  return 1200 + Math.min(3000, Math.max(0, length - 10) * 150);
}

export class QuestionDeck{
 private queue:Question[]=[]; private previous:string|null=null;
 constructor(private readonly source:readonly Question[],private readonly random=new SeededRandom(1)){if(!source.length)throw new Error('Question source is empty')}
 next():Question{if(!this.queue.length){this.queue=this.random.shuffle(this.source);if(this.queue.length>1&&this.queue[0]?.id===this.previous)this.queue.push(this.queue.shift()!)}const value=this.queue.shift()!;this.previous=value.id;return {...value,choices:this.random.shuffle(value.choices)};}
}
export const isCorrect=(question:Question,choiceId:string)=>question.correctChoiceId===choiceId;
