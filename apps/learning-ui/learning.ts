import type {Question} from '@kami-nihongo/quiz-engine';
import './learning.css';

const languages = { en:'EN', ja:'日本語', es:'ES', zh:'中文', ko:'한국어' };
type Language = keyof typeof languages;
const pref = 'amaterasu-language-v2';
let lang:Language = 'en';
try {
  const value = localStorage.getItem(pref) || navigator.language.slice(0,2);
  if (Object.hasOwn(languages,value)) lang = value as Language;
} catch { /* Storage may be disabled in a private tab. */ }
document.documentElement.lang = lang;

export function tr(en:string,ja:string,es:string,zh:string,ko:string) {
  return {en,ja,es,zh,ko}[lang];
}

export function languagePicker() {
  return `<nav class="study-languages" aria-label="Language">${Object.entries(languages).map(([key,name]) =>
    `<button type="button" lang="${key}" data-locale="${key}" aria-pressed="${key === lang}">${name}</button>`
  ).join('')}</nav>`;
}

export function bindLanguage(render:()=>void) {
  document.querySelectorAll<HTMLButtonElement>('[data-locale]').forEach(button=>{
    button.onclick = () => {
      lang = button.dataset.locale as Language;
      document.documentElement.lang = lang;
      try { localStorage.setItem(pref,lang); } catch { /* The session still works. */ }
      render();
    };
  });
}

export const labels = {
  correct:()=>tr('Correct','正解','Correcto','正确','정답'),
  accuracy:()=>tr('Accuracy','正答率','Precisión','正确率','정답률'),
  picked:()=>tr('Your answer','あなたの回答','Tu respuesta','你的答案','내 답'),
  skipped:()=>tr('No answer','未回答','Sin respuesta','未作答','미응답'),
  tip:()=>tr('Why','ポイント','Explicación','解析','해설'),
  menu:()=>tr('Title','タイトルへ','Menú','主菜单','타이틀'),
  again:()=>tr('Play again','もう一度','Otra partida','再玩一次','다시 하기'),
  runner:()=>tr('Amaterasu Runner','アマテラスランナーへ','Amaterasu Runner','天照跑酷','아마테라스 러너'),
  level:()=>tr('Practice level','学習レベル','Nivel','练习等级','학습 레벨'),
  share:()=>tr('Share my result','結果をシェア','Compartir resultado','分享成绩','결과 공유'),
  copy:()=>tr('Copy','コピー','Copiar','复制','복사'),
  wrong:()=>tr('Incorrect','不正解','Incorrecto','错误','오답'),
  timeUp:()=>tr('Time up','時間切れ','Se acabó el tiempo','时间到','시간 종료'),
  confirmExit:()=>tr('Exit?','終了？','¿Salir?','退出？','종료?'),
};

export function runnerHref():string {
  if (typeof location !== 'undefined' && location.pathname.includes('/dist/')) {
    return '../../../index.html';
  }
  return '../../index.html';
}

export type SeKind = 'click' | 'correct' | 'hit' | 'jump' | 'land';
const seUrls: Record<SeKind, string> = {
  click: new URL('../../asset/audio/SE/click.mp3', import.meta.url).href,
  correct: new URL('../../asset/audio/SE/correct_answer.mp3', import.meta.url).href,
  hit: new URL('../../asset/audio/SE/kurai.mp3', import.meta.url).href,
  jump: new URL('../../asset/audio/SE/jump.mp3', import.meta.url).href,
  land: new URL('../../asset/audio/SE/landing.mp3', import.meta.url).href,
};
const seVolumes: Record<SeKind, number> = {
  click: 0.45,
  correct: 0.55,
  hit: 0.55,
  jump: 0.45,
  land: 0.5,
};
const seCache = new Map<SeKind, HTMLAudioElement>();

export function playSe(kind: SeKind): void {
  if (typeof Audio === 'undefined') return;
  try {
    let audio = seCache.get(kind);
    if (!audio) {
      audio = new Audio(seUrls[kind]);
      audio.preload = 'none';
      audio.volume = seVolumes[kind];
      seCache.set(kind, audio);
    }
    audio.currentTime = 0;
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') promise.catch(() => {});
  } catch { /* Ignore audio playback failures in restricted environments. */ }
}

type Attempt = {question:Question; choiceId:string|null};
export class StudyLog {
  private attempts:Attempt[] = [];
  reset() { this.attempts = []; }

  private missed() {
    return this.attempts.filter(item => item.choiceId !== item.question.correctChoiceId);
  }
  private solved() {
    return this.attempts.filter(item => item.choiceId === item.question.correctChoiceId);
  }
  add(question:Question,choiceId?:string|null) {
    this.attempts.push({question,choiceId:choiceId || null});
  }

  // Only scores go into the share sheet. Answers stay on this device.
  resultTools() {
    const missed = this.missed();
    const solved = this.solved();
    const reviewMissed = tr('Review mistakes','まちがえた問題を復習','Repasar errores','复习错题','오답 복습');
    const reviewSolved = tr('Review correct answers','正解の問題を復習','Repasar aciertos','复习答对的题','맞힌 문제 복습');
    return `<section class="study-tools">
      <button class="share-achievement" id="share" type="button">↗ ${labels.share()}</button>
      <div class="share-links"><button id="copy-score">${labels.copy()}</button><a id="share-x" target="_blank" rel="noopener noreferrer">X</a><a id="share-line" target="_blank" rel="noopener noreferrer">LINE</a></div>
      <div id="share-status" role="status"></div>
      ${missed.length ? `<details class="missed"><summary>× ${reviewMissed} · ${missed.length}</summary>
        ${missed.map(({question,choiceId},i)=>{
          const answer = question.choices.find(c=>c.id === question.correctChoiceId)!;
          const picked = question.choices.find(c=>c.id === choiceId);
          return `<article><h3 lang="ja">${question.prompt}</h3>
            <p>${labels.picked()} · <b class="miss-text">${picked?.text ?? labels.skipped()}</b></p>
            <div class="study-options">${question.choices.map(c=>`<button lang="ja" data-review="${i}" data-answer="${c.id}">${c.text}</button>`).join('')}</div>
            <div class="study-key" hidden aria-live="polite"><p>${labels.correct()} · <b lang="ja">${answer.text}</b></p>
            <p lang="ja">${question.explanation ?? ''}</p></div></article>`;
        }).join('')}</details>` : this.attempts.length ? `<p class="all-clear">★ ${tr('All correct!','全問正解！','¡Todo correcto!','全部答对！','모두 정답!')}</p><div class="missed-empty">× ${reviewMissed} · 0</div>` : ''}
      ${solved.length ? `<details class="correct-review"><summary>✓ ${reviewSolved} · ${solved.length}</summary>
        ${solved.map(({question})=>{
          const answer = question.choices.find(c=>c.id === question.correctChoiceId)!;
          return `<article><h3 lang="ja">${question.prompt}</h3>
            <p class="correct-answer-line">✓ ${labels.correct()} · <b class="correct-text" lang="ja">${answer.text}</b></p>
            ${question.explanation ? `<p class="correct-explanation" lang="ja">${question.explanation}</p>` : ''}</article>`;
        }).join('')}</details>` : ''}
    </section>`;
  }

  bindResult(score:string) {
    const missed = this.missed();
    const tools = document.querySelector<HTMLElement>('.study-tools')!;
    tools.querySelectorAll<HTMLButtonElement>('[data-review]').forEach(button=>{
      button.onclick = () => {
        const item = missed[Number(button.dataset.review)]!;
        const article = button.closest('article')!;
        const key = article.querySelector<HTMLElement>('.study-key')!;
        key.hidden=false;
        for(const option of article.querySelectorAll<HTMLButtonElement>('[data-answer]')) {
          option.setAttribute('aria-pressed',String(option === button));
        }
        key.querySelector('p')!.textContent = (button.dataset.answer === item.question.correctChoiceId ? '✓ '+labels.correct() : '× '+labels.wrong()+' · '+labels.correct())+' · '+item.question.choices.find(c=>c.id===item.question.correctChoiceId)!.text;
        for(const option of article.querySelectorAll<HTMLButtonElement>('button')) {
          option.classList.toggle('solved',option.dataset.answer === item.question.correctChoiceId);
          option.classList.toggle('missed-option',option === button && option.dataset.answer !== item.question.correctChoiceId);
        }
      };
    });
    const url = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      ? '' : location.href.split(/[?#]/)[0]!;
    const post = [score,url].filter(Boolean).join('\n');
    tools.querySelector<HTMLAnchorElement>('#share-x')!.href='https://twitter.com/intent/tweet?text='+encodeURIComponent(post);
    tools.querySelector<HTMLAnchorElement>('#share-line')!.href='https://line.me/R/msg/text/?'+encodeURIComponent(post);
    const status = tools.querySelector<HTMLElement>('#share-status')!;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(post);
        status.textContent=tr('Copied!','コピーしました','¡Copiado!','已复制','복사했습니다');
      } catch {
        const field = document.createElement('textarea');
        field.readOnly=true;
        field.value=post;
        field.setAttribute('aria-label',labels.copy());
        status.replaceChildren(field);
        field.select();
      }
    };
    tools.querySelector<HTMLButtonElement>('#copy-score')!.onclick=copy;
    tools.querySelector<HTMLButtonElement>('#share')!.onclick=async()=>{
      if(!navigator.share) return copy();
      try { await navigator.share({title:document.title,text:score,...(url ? {url} : {})}); }
      catch(e) { if (!(e instanceof DOMException && e.name==='AbortError')) await copy(); }
    };
    tools.querySelectorAll('details').forEach(details => {
      details.ontoggle = () => { if (details.open) details.scrollIntoView({block:'start'}); };
    });
  }
}


export function levelHint(level:Question['level']) {
  if (level==='N3') return tr('Read the context','前後の文から判断','Lee el contexto','结合上下文判断','문맥으로 판단하기');
  if (level==='N4') return tr('Everyday grammar','日常の文型','Gramática cotidiana','日常句型','일상 문형');
  return tr('Particles & kanji','助詞・漢字の読み','Partículas y kanji','助词和汉字读音','조사와 한자 읽기');
}
