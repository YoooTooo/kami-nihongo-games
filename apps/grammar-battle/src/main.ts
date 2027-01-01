import '../../../asset/js/shared-result/game-results';
import './style.css';import {SeededRandom} from '@kami-nihongo/game-core';import {N5_QUESTIONS,QuestionDeck,type Question} from '@kami-nihongo/quiz-engine';import {BattleEngine,type PlayerId} from './engine.js';import {BATTLE_CONFIG,CPU_CONFIG} from './config.js';
const root=document.querySelector<HTMLDivElement>('#app')!;const engine=new BattleEngine();let mode:'cpu'|'local'='cpu',deck=new QuestionDeck(N5_QUESTIONS),timer=0,cpuTimer=0,stats={p1:{correct:0,total:0,time:0},p2:{correct:0,total:0,time:0}},lastResult='';
const names={p1:'AMATERASU',p2:'ZORA'};const art={p1:'/asset/charactor/amaterasu/nomal.png',p2:'/asset/charactor/zora/uniform_walk.png'};
function menu(){clearTimeout(timer);clearTimeout(cpuTimer);engine.phase='MENU';root.innerHTML=`<main class="shell"><section class="panel"><h1 class="title">GRAMMAR BATTLE</h1><p>Answer first. Strike with Japanese knowledge!</p><div class="menu"><button class="btn" data-mode="cpu">CPU BATTLE</button><button class="btn alt" data-mode="local">LOCAL BATTLE</button></div><details><summary>HOW TO PLAY</summary><p>Choose the correct answer before your opponent. P1: Q/W/A/S. P2: U/I/J/K.</p></details><p><a href="../../index.html" style="color:#ffd34d">AMATERASU RUNNER</a></p><p><a href="https://kamixnihongo.com/" style="color:#ffd34d">HOME</a></p></section></main>`;root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>start(b.dataset.mode as typeof mode));}
function start(selected:typeof mode){mode=selected;deck=new QuestionDeck(N5_QUESTIONS,new SeededRandom(Date.now()));stats={p1:{correct:0,total:0,time:0},p2:{correct:0,total:0,time:0}};engine.reset();countdown(3)}
function retire(){if(window.confirm('Retire and return to the title?'))menu()}
function countdown(n:number){root.innerHTML=`<main class="shell"><section class="panel"><h1 class="title">${n||'FIGHT!'}</h1><button class="btn alt" id="retire">RETIRE</button></section></main>`;root.querySelector<HTMLButtonElement>('#retire')!.onclick=retire;timer=window.setTimeout(()=>n?countdown(n-1):nextQuestion(),n?700:400)}
function nextQuestion(){engine.beginQuestion(deck.next(),performance.now());lastResult='';renderBattle();scheduleCpu();tick()}
function scheduleCpu(){if(mode!=='cpu'||!engine.question)return;const c=CPU_CONFIG.normal,r=new SeededRandom(engine.round*937+17),delay=c.minMs+r.next()*(c.maxMs-c.minMs),correct=r.next()<c.accuracy,q=engine.question;cpuTimer=window.setTimeout(()=>answer('p2',correct?q.correctChoiceId:q.choices.find(x=>x.id!==q.correctChoiceId)!.id),delay)}
function answer(player:PlayerId,choiceId:string){const q=engine.question,now=performance.now();if(!q||!engine.answer(player,engine.round,choiceId,now))return;stats[player].total++;if(choiceId===q.correctChoiceId){stats[player].correct++;stats[player].time+=now-engine.questionStarted}renderBattle();if(engine.shouldResolve(now))finishRound()}
function tick(){if(engine.phase!=='QUESTION_ACTIVE')return;renderTimer();if(engine.shouldResolve(performance.now()))finishRound();else requestAnimationFrame(tick)}
function finishRound(){if(engine.phase!=='QUESTION_ACTIVE')return;clearTimeout(cpuTimer);const r=engine.resolve(),correct=engine.question!.choices.find(c=>c.id===r.correctChoiceId)!.text;lastResult=r.winner?`${names[r.winner]} ATTACK! -${r.damage} · Correct: ${correct}`:`DRAW · Correct: ${correct}`;renderBattle();timer=window.setTimeout(()=>engine.finishAnimation()?result():nextQuestion(),BATTLE_CONFIG.resultMs+BATTLE_CONFIG.nextMs)}
function choices(q:Question,player:PlayerId){return `<div class="choices">${q.choices.map((c,i)=>`<button class="choice" data-player="${player}" data-choice="${c.id}" ${engine.answers[player]?'disabled':''}>${i+1}. ${c.text}</button>`).join('')}</div>`}
function renderBattle(){const q=engine.question!;root.innerHTML=`<main class="shell"><section class="panel"><div class="hud"><div><b>${names.p1}</b><div class="hp"><i style="width:${engine.hp.p1}%"></i></div></div><b>ROUND ${engine.round}/${BATTLE_CONFIG.maxRounds}</b><div><b>${names.p2}</b><div class="hp"><i style="width:${engine.hp.p2}%"></i></div></div></div><div class="timer"><i id="timebar"></i></div><div class="arena"><div class="fighter"><img src="${art.p1}"></div><div class="question"><h2>${q.prompt}</h2><div class="feedback">${lastResult}</div></div><div class="fighter"><img src="${art.p2}"></div></div><div class="answers ${mode==='local'?'local':''}"><div class="player-pad"><b>P1</b>${choices(q,'p1')}</div>${mode==='local'?`<div class="player-pad"><b>P2</b>${choices(q,'p2')}</div>`:''}</div><p><button class="btn alt" id="retire">RETIRE</button></p></section></main>`;root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach(b=>b.onclick=()=>answer(b.dataset.player as PlayerId,b.dataset.choice!));root.querySelector<HTMLButtonElement>('#retire')!.onclick=retire;renderTimer()}
function renderTimer(){const bar=document.querySelector<HTMLElement>('#timebar');if(bar)bar.style.width=`${Math.max(0,100-(performance.now()-engine.questionStarted)/BATTLE_CONFIG.questionMs*100)}%`}
function result(){const winner=engine.winner(),avg=(p:PlayerId)=>stats[p].correct?`${Math.round(stats[p].time/stats[p].correct)}ms`:'—';root.innerHTML=`<main class="shell"><section class="panel"><h1 class="title">${winner?names[winner]+' WINS!':'DRAW!'}</h1><p>P1 ${stats.p1.correct}/${stats.p1.total} · AVG ${avg('p1')} · HP ${engine.hp.p1}</p><p>P2 ${stats.p2.correct}/${stats.p2.total} · AVG ${avg('p2')} · HP ${engine.hp.p2}</p><div class="menu"><button class="btn" id="again">REMATCH</button><button class="btn alt" id="back">MENU</button></div></section></main>`;document.querySelector<HTMLButtonElement>('#again')!.onclick=()=>start(mode);document.querySelector<HTMLButtonElement>('#back')!.onclick=menu
  window.KamiGameResults.mount(root.querySelector<HTMLElement>('.shell')!, {
    gameName: 'Grammar Battle',
    language: 'en',
    backgroundAsset: new URL('../../../asset/background/2.webp', import.meta.url).href,
    characterAsset: [
      { src: new URL('../../../asset/charactor/amaterasu/nomal.png', import.meta.url).href, frameWidth: 256, frameHeight: 256, stripWhiteBg: false },
      { src: new URL('../../../asset/charactor/zora/uniform_walk.png', import.meta.url).href, frameWidth: 256, frameHeight: 256, stripWhiteBg: false },
    ],
    primaryMetric: { label: 'HP', value: engine.hp.p1 + ' : ' + engine.hp.p2 },
    secondaryMetrics: [
      { label: 'P1 Correct', value: stats.p1.correct + '/' + stats.p1.total },
      { label: 'P2 Correct', value: stats.p2.correct + '/' + stats.p2.total },
      { label: 'P1 AVG', value: avg('p1') },
      { label: 'P2 AVG', value: avg('p2') },
    ],
    achievementMessage: winner ? names[winner] + ' WINS!' : 'DRAW!',
    retryButton: document.getElementById('again')!,
    titleButton: document.getElementById('back')!,
  })
}
window.addEventListener('keydown',e=>{if(e.repeat)return;const p1=['q','w','a','s'],p2=['u','i','j','k'],key=e.key.toLowerCase(),list=p1.includes(key)?p1:p2.includes(key)?p2:null;if(list&&engine.question)answer(list===p1?'p1':'p2',engine.question.choices[list.indexOf(key)]!.id)});document.addEventListener('visibilitychange',()=>{if(document.hidden&&engine.phase==='QUESTION_ACTIVE'){clearTimeout(cpuTimer);lastResult='PAUSED — return to resume';renderBattle()}});menu();
