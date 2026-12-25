import { StudyLog, bindLanguage, labels, languagePicker, levelHint, tr } from '../../learning-ui/learning.js';
const study = new StudyLog();
import './style.css';
import {SeededRandom} from '@kami-nihongo/game-core';
import {QUESTIONS_BY_LEVEL,QuestionDeck,readingBonusMs,type Question} from '@kami-nihongo/quiz-engine';
import {CPU_CONFIG,GAME_CONFIG as C} from './config.js';
import {MatchEngine,resolveBattle,type Answer,type BattleResult,type PlayerId} from './engine.js';
import {drawBeamEffect,drawFighterMotion,prepareDuel,impactMs,type FighterMotion} from './motions.js';

type Stats={correct:number;wrong:number;unanswered:number;times:number[];attacks:number;guards:number;dodges:number;specials:number;counters:number};
const emptyStats=():Stats=>({correct:0,wrong:0,unanswered:0,times:[],attacks:0,guards:0,dodges:0,specials:0,counters:0});
const root=document.querySelector<HTMLDivElement>('#app')!;
const match=new MatchEngine();
type Level='N5'|'N4'|'N3';
let selectedLevel:Level='N5';
  let rng=new SeededRandom(Date.now()),deck=new QuestionDeck(QUESTIONS_BY_LEVEL[selectedLevel],rng),question:Question|null=null,answers:Partial<Record<PlayerId,Answer>>={};
let phase:'TITLE'|'INTRO'|'WAIT'|'QUESTION'|'BATTLE'|'ROUND_END'|'RESULT'='TITLE';
let questionStarted=0,questionDeadline=0,resolveDeadline=0,roundDeadline=0,roundExpired=false,suddenDeath=false,token=0;
let timer=0,cpuTimer=0,raf=0,battleRaf=0,battleImpactTimer=0,battleStartedAt=0,battleImpactVisible=false,lastBattle:BattleResult|null=null,message='',stats={player:emptyStats(),cpu:emptyStats()};
const fighterNames={
  get player(){return tr('Amaterasu','アマテラス','Amaterasu','天照','아마테라스')},
  get cpu(){return tr('Zora','ゾラ','Zora','佐拉','조라')},
};

function clearAsync(){clearTimeout(timer);clearTimeout(cpuTimer);clearTimeout(battleImpactTimer);cancelAnimationFrame(raf);cancelAnimationFrame(battleRaf)}
function startMatch(){study.reset();clearAsync();prepareDuel();match.reset();stats={player:emptyStats(),cpu:emptyStats()};rng=new SeededRandom(Date.now());deck=new QuestionDeck(QUESTIONS_BY_LEVEL[selectedLevel],rng);lastBattle=null;suddenDeath=false;startRound()}
function startRound(){phase='INTRO';roundExpired=false;suddenDeath=false;message=match.state.round===3?tr('Final round','最終戦','Ronda final','决胜局','결승전'):tr('Round','第','Ronda','第','라운드')+' '+match.state.round;render();timer=window.setTimeout(()=>{roundDeadline=performance.now()+C.roundTimeMs;queueQuestion()},C.animationMs.betweenRounds)}
function queueQuestion(){if(match.state.finished)return showResult();if(roundExpired)return finishRoundByTime();phase='WAIT';question=null;answers={};message=tr("Ready…","見合い…","Prepárate…","准备…","준비…");render();const wait=C.preQuestionMinMs+rng.next()*(C.preQuestionMaxMs-C.preQuestionMinMs);timer=window.setTimeout(beginQuestion,wait)}
function beginQuestion(){if(!suddenDeath&&performance.now()>=roundDeadline){roundExpired=true;finishRoundByTime();return}token++;phase='QUESTION';question=deck.next();answers={};message=suddenDeath?tr("First correct wins!","先に正解で★","¡Gana el primero en acertar!","先答对者获胜！","먼저 맞히면 승리!"):tr("Answer first to attack!","先に正解して攻撃！","¡Acierta primero para atacar!","先答对，先攻击！","먼저 맞혀 공격하세요!");questionStarted=performance.now();questionDeadline=questionStarted+C.firstAnswerMs+readingBonusMs(question);resolveDeadline=questionDeadline;planCpu(token);render();tick()}
function planCpu(currentToken:number){const roll=rng.next();if(roll<CPU_CONFIG.noAnswerRate)return;const correct=roll<CPU_CONFIG.noAnswerRate+CPU_CONFIG.accuracy;const delay=CPU_CONFIG.minAnswerMs+rng.next()*(CPU_CONFIG.maxAnswerMs-CPU_CONFIG.minAnswerMs)+readingBonusMs(question!);const id=correct?question!.correctChoiceId:question!.choices.find(c=>c.id!==question!.correctChoiceId)!.id;cpuTimer=window.setTimeout(()=>currentToken===token&&submitAnswer('cpu',id),delay)}
function submitAnswer(playerId:PlayerId,choiceId:string){if(phase!=='QUESTION'||!question||answers[playerId])return;const now=performance.now();if(now>resolveDeadline)return;const correct=choiceId===question.correctChoiceId;if(playerId==='player')study.add(question,choiceId);answers[playerId]={playerId,atMs:now,correct,choiceId};const s=stats[playerId];if(correct){s.correct++;s.times.push(now-questionStarted)}else s.wrong++;
  if(suddenDeath&&correct){clearAsync();match.winSuddenDeath(playerId);message=`${fighterNames[playerId]} ★`;phase='ROUND_END';render();timer=window.setTimeout(()=>match.state.finished?showResult():startRound(),C.animationMs.betweenRounds);return}
  if(correct&&resolveDeadline===questionDeadline)resolveDeadline=Math.min(questionDeadline,now+C.defenseWindowMs);
  if((answers.player&&answers.cpu)||(correct&&answers[other(playerId)]&&!answers[other(playerId)]!.correct))finishQuestion();else render()}
function other(id:PlayerId):PlayerId{return id==='player'?'cpu':'player'}
function tick(){if(phase!=='QUESTION')return;const now=performance.now();if(now>=roundDeadline)roundExpired=true;if(now>=resolveDeadline){finishQuestion();return}renderTimer(now);raf=requestAnimationFrame(tick)}
function finishQuestion(){if(phase!=='QUESTION'||!question)return;if(!answers.player)study.add(question);clearTimeout(cpuTimer);cancelAnimationFrame(raf);for(const id of ['player','cpu'] as const)if(!answers[id])stats[id].unanswered++;
  if(suddenDeath){lastBattle=null;message=tr("Try again!","仕切り直し！","¡Otra vez!","再来一次！","다시 도전!");phase='BATTLE';render();timer=window.setTimeout(queueQuestion,C.animationMs.questionResult);return}
  const result=resolveBattle(match.state.fighters,answers,questionStarted+readingBonusMs(question));lastBattle=result;recordBattle(result);phase='BATTLE';battleStartedAt=performance.now();battleImpactVisible=false;message=result.attackerId?`${fighterNames[result.attackerId]} · ⚔` : battleMessage(result);if(!result.attackerId){match.apply(result);battleImpactVisible=true}render();if(result.attackerId)battleImpactTimer=window.setTimeout(()=>{if(phase!=='BATTLE'||lastBattle!==result)return;match.apply(result);battleImpactVisible=true;message=battleMessage(result);render()},impactMs);const delay=result.isKnockout?C.animationMs.ko:C.animationMs.battle+C.animationMs.questionResult;
  const reviewTime = answers.player?.correct ? 0 : 2500 + readingBonusMs(question)/2;
  timer=window.setTimeout(()=>{if(result.isKnockout){phase='ROUND_END';message=`${fighterNames[result.hpAfter.player===0?'cpu':'player']} ★`;render();timer=window.setTimeout(()=>match.state.finished?showResult():startRound(),C.animationMs.betweenRounds)}else queueQuestion()},Math.max(delay,reviewTime))}
function recordBattle(r:BattleResult){if(!r.attackerId||!r.defenderId)return;stats[r.attackerId].attacks++;if(r.defenseRank&&['DODGE','JUST','STRONG','NORMAL'].includes(r.defenseRank))stats[r.defenderId].guards++;if(r.defenseRank==='DODGE')stats[r.defenderId].dodges++;if(r.isSpecialAttack)stats[r.attackerId].specials++;if(r.isSpecialCounter)stats[r.defenderId].counters++}
function battleMessage(r:BattleResult){
  if(r.tie)return tr('Draw','引き分け','Empate','平局','무승부');
  if(!r.attackerId)return tr('No hit','仕切り直し','Sin ataque','无人命中','공격 없음');
  if(r.isSpecialCounter)return fighterNames[r.defenderId!]+' · '+tr('Counter','必殺カウンター','Contraataque','反击','반격')+' −'+r.counterDamage;
  const attack=r.isSpecialAttack?tr('Special','必殺技','Especial','必杀技','필살기'):r.attackRank+' ⚔';
  return [fighterNames[r.attackerId],attack,r.defenseRank?defenseLabel(r.defenseRank):'', '−'+r.finalDamage].filter(Boolean).join(' · ');
}
function defenseLabel(rank:string){
  const names:Record<string,string>={
    JUST:tr('Perfect guard','ジャストガード','Bloqueo perfecto','完美防御','저스트 가드'),
    STRONG:tr('Strong guard','強ガード','Bloqueo fuerte','强防御','강한 방어'),
    NORMAL:tr('Guard','通常ガード','Bloqueo','防御','일반 방어'),
    DODGE:tr('Dodge','完全回避','Esquiva','闪避','회피'),
    FAILED:tr('Missed guard','ガード失敗','Sin defensa','防御失败','방어 실패'),
    BREAK:tr('Guard break','ガードブレイク','Guardia rota','破防','가드 브레이크'),
  };
  return names[rank]??rank;
}
function finishRoundByTime(){const winner=match.timeUp();if(!winner){suddenDeath=true;roundExpired=false;message=tr('Sudden death','サドンデス','Desempate','加赛','연장전');phase='INTRO';render();timer=window.setTimeout(queueQuestion,C.animationMs.betweenRounds);return}message=`${labels.timeUp()} · ${fighterNames[winner]} ★`;phase='ROUND_END';render();timer=window.setTimeout(()=>match.state.finished?showResult():startRound(),C.animationMs.betweenRounds)}
function showResult(){clearAsync();phase='RESULT';render()}

function shields(id:PlayerId){const count=match.state.fighters[id].shield;return`<div class="shields" aria-label="盾 ${count}/${C.maxShield}">${Array.from({length:C.maxShield},(_,i)=>`<i class="${i<count?'on':''}">◆</i>`).join('')}</div>`}
function firstCorrectAnswer(){return Object.values(answers).filter((answer):answer is Answer=>Boolean(answer?.correct)).sort((a,b)=>a.atMs-b.atMs)[0]??null}
function questionMessage(){
  const first=firstCorrectAnswer();
  if(!first)return message;
  return first.playerId==='player'
    ? tr('First hit! Waiting for guard…','先制！ 相手の防御待ち','¡Atacas! Espera la defensa…','先攻！等待防御…','선제공격! 방어 대기 중')
    : tr('Answer now to block!','今すぐ正解してガード！','¡Responde para bloquear!','马上答对来防御！','지금 맞혀서 방어하세요!');
}
function fighterMotion(id:PlayerId):FighterMotion {
  if(phase!=='BATTLE'||!lastBattle?.attackerId)return 'battle-ready';
  const result=lastBattle;
  if(result.isSpecialCounter)return id===result.defenderId?'special':'battle-ready';
  if(id===result.attackerId)return result.isSpecialAttack?'special':'attack';
  if(result.defenseRank==='DODGE')return 'dodge';
  if(result.defenseRank&&result.defenseRank!=='FAILED'&&result.defenseRank!=='BREAK')return 'guard';
  return 'battle-ready';
}
function impactFeedback(id:PlayerId){
  if(phase!=='BATTLE'||!battleImpactVisible||!lastBattle)return '';
  const r=lastBattle;
  if(r.isSpecialCounter)return id===r.attackerId?'−'+r.counterDamage:tr('Counter!','必殺カウンター！','¡Contraataque!','反击！','반격!');
  if(id!==r.defenderId)return '';
  const guard=r.defenseRank?defenseLabel(r.defenseRank):'';
  return [guard,r.finalDamage?'−'+r.finalDamage:''].filter(Boolean).join(' · ');
}
function guardEffect(id:PlayerId) {
  if (phase !== 'BATTLE' || !battleImpactVisible || lastBattle?.defenderId !== id) return '';
  const rank = lastBattle.defenseRank;
  if (!rank || rank === 'FAILED' || rank === 'DODGE') return '';
  return rank === 'BREAK' ? 'shield-break' : 'shield-block';
}
function fighter(id:PlayerId){const f=match.state.fighters[id],hpTone=f.hp<=25?'danger':f.hp<=50?'tired':'',counterHit=phase==='BATTLE'&&battleImpactVisible&&lastBattle?.isSpecialCounter&&lastBattle.attackerId===id,normalHit=phase==='BATTLE'&&battleImpactVisible&&lastBattle?.defenderId===id&&!lastBattle?.isSpecialCounter&&lastBattle.finalDamage>0,initiating=phase==='QUESTION'&&firstCorrectAnswer()?.playerId===id;return`<section class="fighter ${id} ${guardEffect(id)} ${['attack','special'].includes(fighterMotion(id))?'striking':''} ${hpTone} ${counterHit||normalHit?'hit':''} ${initiating?'initiating':''}"><div class="name"><b>${fighterNames[id]}</b><span>${'●'.repeat(f.roundWins)}${'○'.repeat(C.roundsToWin-f.roundWins)}</span></div><div class="hp"><i style="width:${f.hp}%"></i><span>${f.hp}</span></div>${shields(id)}<canvas class="sprite" width="448" height="448" data-character="${id==='player'?'amaterasu':'zora'}" data-motion="${fighterMotion(id)}" aria-label="${fighterNames[id]}"></canvas>${impactFeedback(id)?`<b class="impact-feedback" aria-live="polite">${impactFeedback(id)}</b>`:''}</section>`}
function specialSource(){return (['player','cpu'] as const).find(id=>fighterMotion(id)==='special')}
function difficultySelector(){return`<div class="difficulty-select" role="group" aria-label="${labels.level()}">${(['N5','N4','N3'] as const).map(level=>`<button type="button" class="difficulty-option ${selectedLevel===level?'active':''}" data-level="${level}" aria-pressed="${selectedLevel===level}">${level}</button>`).join('')}</div>`}
function bindDifficulty(){root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button=>button.onclick=()=>{selectedLevel=button.dataset.level as Level;render()})}
function render(){if(phase==='TITLE'){clearAsync();root.innerHTML=`<main class="screen title-screen"><div class="title-sun" aria-hidden="true"></div><section class="title-card">${languagePicker()}<p class="eyebrow">KAMI × NIHONGO · ${selectedLevel}</p><h1>${tr("Quiz Duel","一問一殺","Duelo de japonés","一问一杀","일문일살")}</h1><p class="title-rule">${tr("Answer first to strike. Win two rounds.","先に正解して攻撃。二本先取で勝利！","Acierta primero para atacar. Gana dos rondas.","先答对就能进攻。先赢两局获胜！","먼저 맞히면 공격! 두 판을 이기세요.")}</p>${difficultySelector()}<p class="level-hint">${levelHint(selectedLevel)}</p><div class="title-roster"><figure><canvas class="title-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.player}</figcaption></figure><b class="title-vs">VS</b><figure><canvas class="title-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.cpu}</figcaption></figure></div><button class="primary" id="start">${tr("Start duel","対戦をはじめる","Empezar duelo","开始对战","대전 시작")}</button><details><summary>${tr("How to play","遊び方","Cómo jugar","玩法","게임 방법")}</summary><p>${tr("Answer within 2 seconds of your rival to guard. After 4 guards your next correct answer triggers a special attack.","相手の正解から2秒以内に正解するとガード。4回守ると次の正解で必殺技！","Responde en 2 segundos tras tu rival para bloquear. Tras 4 defensas, tu próximo acierto activa un ataque especial.","对手答对后2秒内答对即可防御。成功防御4次后，下次答对即可发动必杀技。","상대가 맞힌 뒤 2초 안에 맞히면 방어합니다. 4번 방어하면 다음 정답으로 필살기를 씁니다.")}</p></details><a class="runner-link" href="../../index.html">${labels.runner()}</a></section></main>`;bindLanguage(render);bindDifficulty();document.querySelector<HTMLButtonElement>('#start')!.onclick=startMatch;animatePreview();return}
  if(phase==='RESULT'){renderResult();return}
  root.innerHTML=`<main class="screen battle-screen"><section class="battle-panel"><header class="battle-hud"><span class="hud-chip"><small>${tr('Round','ラウンド','Ronda','回合','라운드')}</small><b>${match.state.round} / ${C.roundsToWin+1}</b></span><strong class="hud-clock">${suddenDeath?tr('Sudden death','延長','Desempate','加赛','연장전'):formatTime()}</strong><button class="sound" id="home" aria-label="${labels.menu()}">×</button></header><div class="arena">${fighter('player')}<div class="versus">VS</div>${fighter('cpu')}${specialSource()?`<canvas class="beam-effect" data-source="${specialSource()}" aria-hidden="true"></canvas>`:''}</div><div class="announcement ${phase==='QUESTION'&&firstCorrectAnswer()?.playerId==='cpu'?'initiative-status defense-prompt':phase==='QUESTION'&&firstCorrectAnswer()?'initiative-status':''}" aria-live="polite">${phase==='QUESTION'?questionMessage():message}</div>${questionPanel()}</section></main>`;
  document.querySelector<HTMLButtonElement>('#home')!.onclick=()=>{clearAsync();phase='TITLE';render()};bindChoices();cancelAnimationFrame(battleRaf);animateBattle()}
function updateFighterSprites(now:number){const elapsed=phase==='BATTLE'?now-battleStartedAt:now;for(const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-character]')){const character=canvas.dataset.character as 'amaterasu'|'zora';const motion=canvas.dataset.motion as FighterMotion;void drawFighterMotion(canvas,character,motion,elapsed)}const beam=root.querySelector<HTMLCanvasElement>('.beam-effect');if(beam)void drawBeamEffect(beam,elapsed)}
function animatePreview(){
  clearTimeout(timer);
  if(phase!=='TITLE'&&phase!=='RESULT')return;
  updateFighterSprites(performance.now());
  timer=window.setTimeout(animatePreview,150);
}
function animateBattle(){if(phase==='TITLE'||phase==='RESULT')return;updateFighterSprites(performance.now());battleRaf=requestAnimationFrame(animateBattle)}
function answerReview(){if(phase!=='BATTLE'||!question)return'';const current=question,selected=answers.player,selectedChoice=selected?current.choices.find(choice=>choice.id===selected.choiceId):null,correctChoice=current.choices.find(choice=>choice.id===current.correctChoiceId)!;return`<aside class="answer-review ${selected?.correct?'success':selected?'error':''}" aria-live="polite"><b class="review-title">${tr("Review","答え合わせ","Repaso","核对答案","정답 확인")}</b><p><span>${labels.picked()}</span><strong>${selectedChoice?.text??labels.skipped()}</strong></p><p><span>${labels.correct()}</span><strong>${correctChoice.text}</strong></p>${current.explanation?`<p class="explanation"><span>${labels.tip()}</span>${current.explanation}</p>`:''}</aside>`}
function questionPanel(){if(phase==='INTRO'||phase==='ROUND_END')return`<section class="round-banner"><b>${message}</b></section>`;if(phase==='WAIT')return`<section class="question-card waiting"><div class="cross">⚔</div><b>${tr("Ready","構え","Listos","准备","준비")}</b></section>`;if(!question)return'';const locked=Boolean(answers.player)||phase!=='QUESTION',first=phase==='QUESTION'?firstCorrectAnswer():null,reviewing=phase==='BATTLE'&&!answers.player?.correct;return`<section class="question-card ${reviewing?'review-mode':''}"><div class="timer ${first?'defense-window':''}"><i id="question-timer"></i></div><p class="category">${({grammar:tr('Grammar','文法','Gramática','语法','문법'),kanji:tr('Kanji','漢字','Kanji','汉字','한자'),vocabulary:tr('Words','語彙','Vocabulario','词汇','어휘'),kana:tr('Kana','かな','Kana','假名','가나')})[question.category]} · ${question.level}</p><h2 lang="ja">${question.prompt}</h2>${reviewing?answerReview():`<div class="choices">${question.choices.map((choice,i)=>{const correct=phase==='BATTLE'&&choice.id===question!.correctChoiceId;return`<button lang="ja" data-choice="${choice.id}" ${locked?'disabled':''} class="${correct?'correct':''}"><span>${i+1}</span>${choice.text}</button>`}).join('')}</div>`}${phase==='QUESTION'&&answers.player&&!first?`<p class="locked">${tr("Waiting for your rival…","相手の回答を待っています","Esperando al rival…","等待对手…","상대 답변 대기 중")}</p>`:''}</section>`}
function bindChoices(){document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach(button=>button.onclick=()=>submitAnswer('player',button.dataset.choice!))}
function renderTimer(now=performance.now()){const bar=document.querySelector<HTMLElement>('#question-timer'),first=phase==='QUESTION'?firstCorrectAnswer():null,timerStart=first?.atMs??questionStarted;if(bar)bar.style.width=`${Math.max(0,(resolveDeadline-now)/(resolveDeadline-timerStart)*100)}%`;const clock=document.querySelector<HTMLElement>('header strong');if(clock)clock.textContent=formatTime()}
function formatTime(){if(suddenDeath)return'∞';return String(Math.max(0,Math.ceil((roundDeadline-performance.now())/1000))).padStart(2,'0')}
function metric(label:string,value:string|number){return`<div><span>${label}</span><b>${value}</b></div>`}
function renderResult(){clearAsync();const s=stats.player,total=s.correct+s.wrong+s.unanswered,accuracy=total?Math.round(s.correct/total*100):0,average=s.times.length?(s.times.reduce((a,b)=>a+b,0)/s.times.length/1000).toFixed(2)+'s':'—',fastest=s.times.length?(Math.min(...s.times)/1000).toFixed(2)+'s':'—',won=match.state.winner==='player';root.innerHTML=`<main class="screen result-screen"><section class="result-card">${languagePicker()}<div class="result-top"><div><p class="eyebrow">KAMI × NIHONGO · ${selectedLevel}</p><h1 class="${won?'win':'lose'}">${won?tr("Victory!","勝利！","¡Victoria!","胜利！","승리!"):tr("Try again","次は勝とう","Otra oportunidad","再接再厉","다시 도전")}</h1><p class="result-sub">${labels.accuracy()} · ${accuracy}%</p><p class="result-score">${match.state.fighters.player.roundWins}<span> — </span>${match.state.fighters.cpu.roundWins}</p></div><div class="result-roster"><canvas class="result-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-label="${fighterNames.player}"></canvas><canvas class="result-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-label="${fighterNames.cpu}"></canvas></div></div><h2 class="learning-heading">${tr("Match stats","対戦と学習の記録","Estadísticas","对战记录","대전 기록")}</h2><div class="metrics">${metric(tr("Correct","正解","Aciertos","正确","정답"),s.correct)}${metric(tr("Answered","回答数","Respuestas","已答","응답"),total-s.unanswered)}${metric(tr("Accuracy","正答率","Precisión","正确率","정답률"),accuracy+'%')}${metric(tr("Avg. time","平均正解時間","Promedio","平均用时","평균 시간"),average)}${metric(tr("Fastest","最速正解時間","Más rápido","最快","최단 시간"),fastest)}${metric(tr("Blocks","防御成功","Bloqueos","防御成功","방어"),s.guards)}${metric(tr("Dodges","完全回避","Esquivas","闪避","회피"),s.dodges)}${metric(tr("Specials","必殺技","Especiales","必杀技","필살기"),s.specials)}${metric(tr("Counters","必殺カウンター","Contras","反击","반격"),s.counters)}</div>${study.resultTools()}<div class="study-actions"><button id="retry">${labels.again()}</button><button id="title">${labels.menu()}</button></div></section></main>`;animatePreview();document.querySelector<HTMLButtonElement>('#retry')!.onclick=startMatch;document.querySelector<HTMLButtonElement>('#title')!.onclick=()=>{phase='TITLE';render()};bindLanguage(renderResult);study.bindResult(`${tr('Quiz Duel','一問一殺','Duelo de japonés','一问一杀','일문일살')} · ${selectedLevel}\n${match.state.fighters.player.roundWins} – ${match.state.fighters.cpu.roundWins} · ${labels.accuracy()} ${accuracy}% · ${fastest}`)}

window.addEventListener('keydown',event=>{if(event.repeat||phase!=='QUESTION'||answers.player||!question)return;const index=['1','2','3','4'].indexOf(event.key);if(index>=0)submitAnswer('player',question.choices[index]!.id)});
render();
