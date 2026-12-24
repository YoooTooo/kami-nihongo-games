import {describe,expect,it} from 'vitest'; import {QUESTIONS_BY_LEVEL,readingBonusMs,N5_QUESTIONS,QuestionDeck,isCorrect} from './index.js'; import {SeededRandom} from '@kami-nihongo/game-core';
describe('quiz engine',()=>{
 it('contains the specified prototype pool',()=>{expect(N5_QUESTIONS.filter(q=>q.category==='grammar')).toHaveLength(20);expect(N5_QUESTIONS.filter(q=>q.category==='kanji')).toHaveLength(10)});
 it('is deterministic and avoids repeats until exhausted',()=>{const a=new QuestionDeck(N5_QUESTIONS,new SeededRandom(8)),b=new QuestionDeck(N5_QUESTIONS,new SeededRandom(8));const aa=Array.from({length:30},()=>a.next().id),bb=Array.from({length:30},()=>b.next().id);expect(aa).toEqual(bb);expect(new Set(aa)).toHaveLength(30)});
 it('keeps the correct id after shuffling',()=>{const item=new QuestionDeck(N5_QUESTIONS).next();expect(isCorrect(item,item.correctChoiceId)).toBe(true)});
});

describe('learning levels', () => {
  it('keeps questions and answer keys distinct in every deck', () => {
    const ids = new Set<string>();
    for (const [level, items] of Object.entries(QUESTIONS_BY_LEVEL)) {
      expect(items).toHaveLength(30);
      const deck = new QuestionDeck(items);
      for (let i = 0; i < items.length; i++) {
        const item = deck.next();
        expect(item.level).toBe(level);
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        expect(new Set(item.choices.map(c => c.text))).toHaveLength(4);
        expect(item.choices.filter(c => isCorrect(item,c.id))).toHaveLength(1);
        expect(item.explanation).toBeTruthy();
      }
    }
  });

  it('gives longer prompts more reading time without rewarding longer blanks', () => {
    const item = N5_QUESTIONS[0]!;
    const bonus = (prompt:string) => readingBonusMs({...item,prompt});
    expect(bonus('パン_____たべます。')).toBe(bonus('パン たべます。'));
    expect(bonus('旅行の計画を立てる_____で、予算の確認は欠かせない。')).toBeGreaterThan(bonus('パン_____たべます。'));
  });
});
