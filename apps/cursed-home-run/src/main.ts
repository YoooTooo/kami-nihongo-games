import '../../../asset/js/shared-result/game-results';
import motionData from '../../../asset/charactor/motions.json';
import { airPose, skyEffects, stageAt, stages, type SkyKind } from './sky.js';
import { readingQuestions } from './readings.js';
import { StudyLog, bindLanguage, labels, languagePicker, playSe, runnerHref, tr } from '../../learning-ui/learning.js';
const study = new StudyLog();
import './style.css';
import { SeededRandom, safeStorage } from '@kami-nihongo/game-core';
import { QuestionDeck, type Question } from '@kami-nihongo/quiz-engine';
import { HomeRunEngine } from './engine.js';
import { HOME_RUN_CONFIG as C } from './config.js';

type MotionFrame = { x: number; y: number; w: number; h: number; originX: number; originY: number };
type MotionClip = { image: string; frames: MotionFrame[] };
type CannonClipId = 'cannon-standby' | 'cannon-loaded' | 'cannon-teacher-launch' | 'cannon-teacher-misfire';
type CannonVisual = { id: CannonClipId; clip: MotionClip; frameIndex: number; compositeTeacher: boolean; worldX: number | null };
type TargetKind = 'cannon' | 'zora' | 'jelrinne';
type QuestionLevel = 'N5' | 'N4' | 'N3';
type MotionAsset = { clip: MotionClip; image: HTMLImageElement };
type WorldCharacter = { character: string; motion: string; clip: MotionClip; image: HTMLImageElement; worldX: number; worldY: number; startedAt: number; frameMs: number; loop?: boolean; landing?: MotionAsset; hit?: MotionAsset; roll1?: MotionAsset; roll2?: MotionAsset; seated?: MotionAsset; landingStartedAt?: number; wasGrounded?: boolean };

// Keep the frame definitions in the JS bundle. Only images are fetched at play time.
const motionClips = motionData.characters as Record<string,Record<string,MotionClip>>;
const cannonImageUrls: Record<string, string> = {
  'cannon-standby': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-standby.webp', import.meta.url).href,
  'cannon-loaded': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-loaded.webp', import.meta.url).href,
  'cannon-teacher-launch': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-launch.webp', import.meta.url).href,
  'cannon-teacher-misfire': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-misfire.webp', import.meta.url).href,
};
const gameMotionImageUrls: Record<string, string> = {
  'amaterasu/battle-ready': new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
  'amaterasu/uppercut': new URL('../../../asset/charactor/amaterasu/motions/uppercut.webp', import.meta.url).href,
  'toyo-sensei/cursed-standby': new URL('../../../asset/charactor/toyo-sensei/motions/cursed-standby.webp', import.meta.url).href,
  'toyo-sensei/clean-flight': new URL('../../../asset/charactor/toyo-sensei/motions/clean-flight.webp', import.meta.url).href,
  'toyo-sensei/cursed-doll': new URL('../../../asset/charactor/toyo-sensei/motions/cursed-doll.webp', import.meta.url).href,
  'toyo-sensei/roll-and-land': new URL('../../../asset/charactor/toyo-sensei/motions/roll-and-land.webp', import.meta.url).href,
  'toyo-sensei/hit': new URL('../../../asset/charactor/toyo-sensei/motions/hit.webp', import.meta.url).href,
  'toyo-sensei/ground-roll-1': new URL('../../../asset/charactor/toyo-sensei/motions/ground-roll-1.webp', import.meta.url).href,
  'toyo-sensei/ground-roll-2': new URL('../../../asset/charactor/toyo-sensei/motions/ground-roll-2.webp', import.meta.url).href,
  'toyo-sensei/seated': new URL('../../../asset/charactor/toyo-sensei/motions/seated.webp', import.meta.url).href,
  'toyo-sensei/finish-1': new URL('../../../asset/charactor/toyo-sensei/motions/finish-1.webp', import.meta.url).href,
  'toyo-sensei/finish-2': new URL('../../../asset/charactor/toyo-sensei/motions/finish-2.webp', import.meta.url).href,
  'toyo-sensei/finish-3': new URL('../../../asset/charactor/toyo-sensei/motions/finish-3.webp', import.meta.url).href,
  'zora/battle-ready': new URL('../../../asset/charactor/zora/motions/battle-ready.webp', import.meta.url).href,
  'zora/scooter-attack': new URL('../../../asset/charactor/zora/motions/scooter-attack.webp', import.meta.url).href,
  'jelrinne/stand-right': new URL('../../../asset/charactor/jelrinne/motions/stand-right.webp', import.meta.url).href,
  'jelrinne/dark-impact': new URL('../../../asset/charactor/jelrinne/motions/dark-impact.webp', import.meta.url).href,
};

const root = document.querySelector<HTMLDivElement>('#app')!;
const storage = safeStorage();
let deck = new QuestionDeck(readingQuestions('N5'));
let engine: HomeRunEngine | null = null;
let phase = 'MENU';
let selectedLevel: QuestionLevel = 'N5';
let launchAngle: number = C.angleDeg;
let launchSeed = 1;
let chargeEnd = 0;
let chargePausedRemainingMs = 0;
let bonusEnd = 0;
let current: Question | null = null;
let answered = false;
let correct = 0;
let total = 0;
let combo = 0;
let maxCombo = 0;
let bonusCorrect = 0;
let bonusTotal = 0;
let lastBonusCorrect = false;
let lastAirHitTime = -1;
let lastBounceAt = 0;
let lastPowerUpAt = 0;
let encounterWorldX: number | null = null;
let last = 0;
let accumulator = 0;
let raf = 0;
let feedback = '';
let selectedChoiceId: string | null = null;
let contactedTargetKind: TargetKind | null = null;
let cannonVisual: CannonVisual | null = null;
let cannonTeacher: WorldCharacter | null = null;
let cannonClips: Record<string, MotionClip> | null = null;
let cannonLoad: Promise<Record<string, MotionClip>> | null = null;
const cannonImages = new Map<string, HTMLImageElement>();
let cannonApproachLoading = false;
let cannonApproachFailed = false;
let cannonApproachTarget = Infinity;
let worldPixelsPerMeter = 25;
const motionImages = new Map<string, HTMLImageElement>();
let worldCharacters: WorldCharacter[] = [];
let teacherFlight: WorldCharacter | null = null;
let cursedDollAsset: MotionAsset | null = null;
let displayCurse: number = C.curseStart;
let lastObservedCurse: number = C.curseStart;
let purifyBurstAt = -Infinity;
let purifiedDissolveAt = -Infinity;
let displayPitch = 0;
let flightAnimPhase = 0;
let lastVisualTickAt = 0;
let dollLagX = 0;
let dollLagY = 0;
let groundCharacter: WorldCharacter | null = null;
let groundApproachLoading = false;
let groundApproachFailedTarget = Infinity;
let groundApproachTarget = Infinity;
let groundEncounterType: 'zora' | 'jelrinne' = 'zora';
let paused = false;
let pauseStarted = 0;
let totalPausedMs = 0;
let resumeWaiters: Array<() => void> = [];
const activeTimers = new Set<{ id: number; fn: () => void; due: number; remaining: number }>();

function gameNow() {
  return (paused ? pauseStarted : performance.now()) - totalPausedMs;
}

function waitForResume() {
  return paused ? new Promise<void>(resolve => resumeWaiters.push(resolve)) : Promise.resolve();
}

function scheduleTimer(task: { id: number; fn: () => void; due: number; remaining: number }) {
  task.due = gameNow() + task.remaining;
  task.id = window.setTimeout(() => {
    activeTimers.delete(task);
    task.fn();
  }, task.remaining);
}

function later(fn: () => void, ms: number) {
  const task = { id: 0, fn, due: gameNow() + ms, remaining: ms };
  activeTimers.add(task);
  if (!paused) scheduleTimer(task);
  return task.id;
}

function clearTimers() {
  for (const task of activeTimers) clearTimeout(task.id);
  activeTimers.clear();
  cancelAnimationFrame(raf);
  if (paused) {
    totalPausedMs += performance.now() - pauseStarted;
    paused = false;
    root.classList.remove('game-paused');
    const waiters = resumeWaiters.splice(0);
    waiters.forEach(resolve => resolve());
  }
}

function pauseGame() {
  if (paused || phase === 'MENU' || phase === 'RESULT') return;
  playSe('click');
  paused = true;
  pauseStarted = performance.now();
  const now = gameNow();
  for (const task of activeTimers) {
    clearTimeout(task.id);
    task.remaining = Math.max(0, task.due - now);
  }
  cancelAnimationFrame(raf);
  root.classList.add('game-paused');
  const overlay = document.createElement('div');
  overlay.id = 'pause-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:#080711dd';
  overlay.innerHTML = `<section class="pause-card" role="dialog" aria-modal="true" aria-label="${tr('Paused','一時停止','Pausa','暂停','일시정지')}" style="padding:24px;background:#171526;border:3px solid #fff4cd;text-align:center"><h2>${tr('Paused','一時停止','Pausa','暂停','일시정지')}</h2><button class="btn" id="resume-game">${tr('Resume','再開','Continuar','继续','계속하기')}</button> <button class="btn" id="retire-game">${tr('Retire','リタイア','Retirarse','退出','그만두기')}</button></section>`;
  root.append(overlay);
  overlay.querySelector<HTMLButtonElement>('#resume-game')!.onclick = resumeGame;
  overlay.querySelector<HTMLButtonElement>('#retire-game')!.onclick = () => {
    if (window.confirm(tr('Retire and return to the title?','リタイアしてタイトルに戻りますか？','¿Retirarse y volver al título?','退出并返回标题画面吗？','그만두고 타이틀로 돌아갈까요?'))) menu();
  };
  overlay.querySelector<HTMLButtonElement>('#resume-game')!.focus();
}

function resumeGame() {
  if (!paused) return;
  totalPausedMs += performance.now() - pauseStarted;
  paused = false;
  root.classList.remove('game-paused');
  root.querySelector('#pause-overlay')?.remove();
  for (const task of activeTimers) scheduleTimer(task);
  if (phase === 'FLYING') { last = gameNow(); raf = requestAnimationFrame(flightLoop); }
  else if (['COUNTDOWN', 'CHARGING', 'AIMING', 'LAUNCH_ANIMATION'].includes(phase)) animateStandby();
  const waiters = resumeWaiters.splice(0);
  waiters.forEach(resolve => resolve());
}

function feedbackReadDurationMs() {
  return selectedLevel === 'N3' ? 3600 : selectedLevel === 'N4' ? 3000 : 2200;
}

function bonusResumeDelayMs(wasCorrect: boolean) {
  return wasCorrect ? 750 : feedbackReadDurationMs();
}

const launchPosition = 12;
const launcherFrameMs = 90;
const groundRatio = 0.9;
const groundBottomPct = Math.round((1 - groundRatio) * 100);
const stageBackgroundLoops = 3;
const groundBgAspect = 1200 / 628;
const skyFadeStartY = 18;
const skyFadeRangeY = 16;

function cameraForFlight(x: number) {
  return x;
}

const reduceMovement = matchMedia('(prefers-reduced-motion: reduce)');

function homeName() {
  return tr('Cursed Home Run','呪いホームラン','Jonrón maldito','诅咒全垒打','저주의 홈런');
}

function menu() {
  clearTimers();
  phase = 'MENU';
  engine = new HomeRunEngine(Date.now());
  cannonVisual = null;
  worldCharacters = [];
  teacherFlight = null;
  groundCharacter = null;
  cannonTeacher = null;
  renderWorld(`<div class="title-controls"><h1 class="title">${homeName()}</h1><p>${tr('Pick the reading. Each hit adds distance!','読みを選ぼう。正解するほど遠くへ！','Elige la lectura. ¡Cada acierto suma distancia!','选出读音。答对越多，飞得越远！','읽는 법을 고르세요. 맞힐수록 멀리 날아요!')}</p><div class="level-picker" role="group" aria-label="${labels.level()}">${(['N5','N4','N3'] as const).map(level => `<button class="level-button ${selectedLevel === level ? 'selected' : ''}" data-level="${level}" aria-pressed="${selectedLevel === level}">${level}</button>`).join('')}</div><button class="btn" id="start">${tr("Start","はじめる","Empezar","开始","시작")}</button><p class="instruction">${selectedLevel} · ${tr('Kanji reading','漢字の読み','Lectura de kanji','汉字读音','한자 읽기')} · ${chargeDurationMs()/1000}s</p><details><summary>${tr("How to play","遊び方","Cómo jugar","玩法","게임 방법")}</summary><p>${tr("1) Answer fast to charge launch power. 2) Set your angle to hit the 60m cannon or fly further. 3) Land on allies for bonus quizzes that boost you and purify the Curse (100% → 0%). Sky objects speed up, lift, or slow you down!","①制限時間内に多く正解してパワーをためよう。②角度を決めて打ち上げ！60mの大砲や地上の仲間に当たるとボーナス問題が発生し、正解で加速＆呪い浄化（100%→0%）。空のアイテムは加速・上昇・減速の効果があるよ！","1) Responde rápido para cargar fuerza. 2) Ajusta el ángulo hacia el cañón de 60 m o más allá. 3) Los aliados dan preguntas extra para acelerar y purificar la Maldición (100% → 0%).","①限时内多答对来蓄力。②调整角度发射！命中60米大炮或地面同伴可触发奖励题，答对可加速并净化诅咒（100%→0%）。空中道具会加速、上升或减速！","①제한 시간 안에 많이 맞혀 파워를 모으세요. ②각도를 정해 발사! 60m 대포나 지상 동료에게 닿으면 보너스 퀴즈로 가속하고 저주(100%→0%)를 정화합니다.")}</p></details><a href="${runnerHref()}">${labels.runner()}</a> · <a href="https://kamixnihongo.com/">${tr("Home","ホーム","Inicio","首页","홈")}</a></div>`);
  bindTitleControls();
  const loading = document.createElement('span');
  loading.className = 'stage-loading';
  loading.setAttribute('role','status');
  loading.textContent = tr('Loading characters…','キャラを読み込み中…','Cargando personajes…','角色加载中…','캐릭터 불러오는 중…');
  root.querySelector('.world')?.append(loading);
  void loadMenuArt();
}

function bindTitleControls() {
  bindLanguage(menu);
  document.querySelector<HTMLButtonElement>('#start')!.onclick = () => { playSe('click'); countdown(); };
  root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button => {
    button.onclick = () => {
      playSe('click');
      selectedLevel = button.dataset.level as QuestionLevel;
      menu();
    };
  });
}

async function loadMenuArt() {
  try {
    const [amaterasu, teacher, doll] = await Promise.all([
      loadWorldMotion('amaterasu', 'battle-ready'),
      loadWorldMotion('toyo-sensei', 'cursed-standby'),
      loadWorldMotion('toyo-sensei', 'cursed-doll').catch(() => null),
    ]);
    if (phase !== 'MENU') return;
    if (doll) cursedDollAsset = doll;
    displayCurse = C.curseStart;
    lastObservedCurse = C.curseStart;
    purifyBurstAt = -Infinity;
    purifiedDissolveAt = -Infinity;
    worldCharacters = [
      makeWorldCharacter('amaterasu', 'battle-ready', amaterasu, 4, 0, 160),
      makeWorldCharacter('toyo-sensei', 'cursed-standby', teacher, launchPosition, 0, 220),
    ];
    root.querySelector('.stage-loading')?.remove();
    animateStandby();
  } catch (error) {
    console.error(error);
    if (phase==='MENU') {
      root.querySelector('.stage-loading')?.remove();
      const retry=document.createElement('button');
      retry.className='btn';
      retry.textContent=tr('Reload characters','キャラを再読み込み','Recargar personajes','重新加载角色','캐릭터 다시 불러오기');
      retry.onclick=()=>menu();
      root.querySelector('.title-controls')?.append(retry);
    }
  }
}

// Smooth eerie cadence for the separated Cursed Japanese Doll (0=stare, 1=sinister grin, 2=laugh).
function cursedDollExpression(now: number, mode: 'standby' | 'flight' | 'ground', curseRatio: number) {
  if (reduceMovement.matches) return mode === 'standby' ? 1 : curseRatio >= 0.5 ? 1 : 0;
  if (mode === 'standby') {
    if (phase === 'LAUNCH_ANIMATION' || phase === 'AIMING') {
      return Math.sin(now * 0.008) > -0.15 ? 2 : 1;
    }
    if (phase === 'CHARGING' && now - lastPowerUpAt < 1100) {
      return 2;
    }
    const cycle = (now % 7600) / 7600;
    if (cycle < 0.42) return 0;
    if (cycle < 0.78) return 1;
    return phase === 'MENU' ? (cycle < 0.90 ? 2 : 1) : 2;
  }
  if (curseRatio >= 0.65) {
    const cycle = (now % 2600) / 2600;
    return cycle < 0.58 ? 1 : 2;
  }
  if (curseRatio >= 0.30) {
    const cycle = (now % 3200) / 3200;
    return cycle < 0.55 ? 0 : 1;
  }
  return 0;
}

// Separated standby expression for Toyo Sensei (0=drained, 1=glowing cursed eyes, 2=clutching head in agony).
function isStandbyAgony(now: number) {
  if (reduceMovement.matches) return false;
  if (phase === 'AIMING' || phase === 'LAUNCH_ANIMATION' || phase === 'CANNON_SETUP') return true;
  if (phase === 'CHARGING') {
    if (now - lastPowerUpAt < 900) return true;
    // Briefly clutch head when the doll breaks into its maniacal laugh.
    const cycle = (now % 7600) / 7600;
    if (cycle >= 0.78 && correct >= 3) return true;
  }
  return false;
}

function animateStandby() {
  if (paused || !['MENU', 'COUNTDOWN', 'CHARGING', 'AIMING', 'LAUNCH_ANIMATION'].includes(phase)) return;
  drawWorldSprites(0);
  raf = requestAnimationFrame(animateStandby);
}

function countdown() {
  clearTimers();
  phase = 'COUNTDOWN';
  let count = 3;
  const draw = () => {
    if (phase !== 'COUNTDOWN') return;
    if (engine) renderWorld(`<div class="countdown-card"><b>${count || tr('Go!','打て！','¡Ya!','开始！','시작!')}</b></div>`);
    if (count--) later(draw, 700);
    else later(startCharge, 500);
  };
  draw();
  animateStandby();
}

function startCharge() {
  clearTimers();
  study.reset();
  phase = 'CHARGING';
  void loadWorldMotion('toyo-sensei', 'clean-flight').catch(()=>{ /* Retried at launch. */ });
  void loadWorldMotion('toyo-sensei', 'cursed-doll').then(d => { cursedDollAsset = d; }).catch(()=>{});
  void loadCannonClips().catch(()=>{ cannonLoad = null; });
  launchAngle = C.angleDeg;
  launchSeed = Date.now();
  engine = new HomeRunEngine(launchSeed);
  deck = new QuestionDeck(readingQuestions(selectedLevel), new SeededRandom(launchSeed + 17));
  chargeEnd = gameNow() + chargeDurationMs();
  chargePausedRemainingMs = 0;
  correct = total = combo = maxCombo = bonusCorrect = bonusTotal = 0;
  lastBonusCorrect = false;
  lastAirHitTime = -1;
  lastBounceAt = 0;
  lastPowerUpAt = 0;
  displayCurse = C.curseStart;
  lastObservedCurse = C.curseStart;
  purifyBurstAt = -Infinity;
  purifiedDissolveAt = -Infinity;
  displayPitch = 0;
  flightAnimPhase = 0;
  dollLagX = 0;
  dollLagY = 0;
  encounterWorldX = null;
  cannonApproachLoading = false;
  cannonApproachFailed = false;
  cannonApproachTarget = Infinity;
  groundApproachLoading = false;
  groundApproachFailedTarget = Infinity;
  groundApproachTarget = Infinity;
  groundCharacter = null;
  cannonTeacher = null;
  teacherFlight = null;
  cannonVisual = null;
  worldCharacters = [];
  nextCharge();
  void loadChargeArt();
  tickCharge();
}

function chargeDurationMs() {
  return C.chargeMs;
}

function bonusDurationMs() {
  return C.bonusMs + (selectedLevel === 'N4' ? 2000 : selectedLevel === 'N3' ? 4000 : 0);
}

function chargeRemainingMs() {
  return answered && phase === 'CHARGING' ? chargePausedRemainingMs : Math.max(0, chargeEnd - gameNow());
}

async function loadChargeArt() {
  try {
    const [amaterasu, teacher, doll] = await Promise.all([
      loadWorldMotion('amaterasu', 'battle-ready'),
      loadWorldMotion('toyo-sensei', 'cursed-standby'),
      loadWorldMotion('toyo-sensei', 'cursed-doll').catch(() => null),
    ]);
    await waitForResume();
    if (phase !== 'CHARGING' && phase !== 'AIMING') return;
    if (doll) cursedDollAsset = doll;
    worldCharacters = [
      makeWorldCharacter('amaterasu', 'battle-ready', amaterasu, 4, 0, 160),
      makeWorldCharacter('toyo-sensei', 'cursed-standby', teacher, launchPosition, 0, 220),
    ];
    cancelAnimationFrame(raf);
    animateStandby();
  } catch (error) { console.error(error); }
}

function nextCharge() {
  current = deck.next();
  answered = false;
  chargePausedRemainingMs = 0;
  selectedChoiceId = null;
  feedback = '';
  renderCharge();
}

function renderCharge() {
  if (!current) return;
  renderWorld(`<section class="question-card">${quizTimerStrip(chargeRemainingMs(), chargeDurationMs(), 10)}<h2 lang="ja">${current.prompt}</h2><div class="choices">${current.choices.map(choice => `<button lang="ja" class="choice ${answerChoiceClass(choice.id)}" data-id="${choice.id}" ${answered ? 'disabled' : ''}>${choice.text}</button>`).join('')}</div>${answered && current.explanation ? `<p class="answer-explanation" lang="ja">${current.explanation}</p>` : ''}<p class="feedback">${feedback}</p></section>`);
  root.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(button => {
    button.onclick = () => chargeAnswer(button.dataset.id!);
  });
}

function chargeAnswer(id: string) {
  if (phase !== 'CHARGING' || answered || gameNow() > chargeEnd || !current) return;
  answered = true;
  selectedChoiceId = id;
  chargePausedRemainingMs = Math.max(0, chargeEnd - gameNow());
  study.add(current,id);
  total++;
  let reviewMs: number;
  if (id === current.correctChoiceId) {
    playSe('correct');
    correct++;
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    lastPowerUpAt = gameNow();
    feedback = `${labels.correct()} · ${answerText()} · +1`;
    reviewMs = 800;
  } else {
    playSe('hit');
    combo = 0;
    feedback = `${labels.wrong()} · ${labels.correct()}: ${answerText()}`;
    reviewMs = feedbackReadDurationMs();
  }
  chargeEnd += reviewMs;
  renderCharge();
  later(() => {
    if (phase !== 'CHARGING') return;
    if (chargePausedRemainingMs <= 120) enterAiming();
    else nextCharge();
  }, reviewMs);
}

function enterAiming() {
  if (phase !== 'CHARGING') return;
  phase = 'AIMING';
  // Offer an angle that actually reaches the pair when possible, using the
  // same seed as the real launch so the preview always matches flight.
  if (correct > 0 && HomeRunEngine.previewFirstTarget(correct, launchAngle, launchSeed) !== 'hit') {
    for (let angle: number = C.angleDeg - 1; angle >= C.minAngleDeg; angle--) {
      if (HomeRunEngine.previewFirstTarget(correct, angle, launchSeed) === 'hit') {
        launchAngle = angle;
        break;
      }
    }
  }
  renderLaunchAim();
}

function powerTier(count: number) {
  if (count <= 0) return tr('Standby', '待機', 'Listo', '待机', '대기');
  if (count < 5) return tr('Lv.1', '弱', 'Nv.1', '弱', '약');
  if (count < 10) return tr('Lv.2', '強', 'Nv.2', '强', '강');
  if (count < 14) return tr('Lv.3', '超', 'Nv.3', '超', '초');
  if (count < 22) return tr('MAX', 'MAX', 'MAX', '满格', 'MAX');
  return tr('MAX+', '限界突破!', '¡MÁX+!', '突破极限!', '초월!');
}

function powerFillPercent(count: number) {
  if (count <= 0) return 0;
  const speed = HomeRunEngine.launchSpeed(count);
  return Math.max(6, Math.min(100, ((speed - 12) / (C.maxSpeed - 12)) * 100));
}

function quizTimerStrip(remMs: number, totalMs: number, urgentSec: number) {
  const sec = Math.max(0, Math.ceil(remMs / 1000));
  const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
  return `<div class="quiz-timer-strip ${sec <= urgentSec ? 'urgent' : ''} ${answered ? 'paused' : ''}" id="quiz-timer-strip" aria-live="off"><span class="quiz-meter-tag">${tr('TIME','時間','TIEMPO','时间','시간')}</span><div class="quiz-timer-track"><i id="quiz-time-bar" style="width:${pct.toFixed(1)}%"></i></div><strong id="quiz-time">${sec}s</strong></div>`;
}

function stageOverlayHud() {
  if (phase === 'CHARGING') {
    const sec = Math.max(0, Math.ceil(chargeRemainingMs() / 1000));
    const showFinal = sec >= 1 && sec <= 5;
    return `<div class="stage-final-count ${showFinal ? 'pop' : ''}" id="stage-final-count" data-sec="${showFinal ? sec : ''}" ${showFinal ? '' : 'hidden'} aria-live="polite">${showFinal ? sec : ''}</div>`;
  }
  return '';
}

function updateStageClock(remMs: number, totalMs: number, urgentSec: number) {
  const sec = Math.max(0, Math.ceil(remMs / 1000));
  const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
  const timeEl = root.querySelector<HTMLElement>('#quiz-time');
  if (timeEl) timeEl.textContent = `${sec}s`;
  const barEl = root.querySelector<HTMLElement>('#quiz-time-bar');
  if (barEl) barEl.style.width = `${pct.toFixed(1)}%`;
  const stripEl = root.querySelector<HTMLElement>('#quiz-timer-strip');
  if (stripEl) {
    stripEl.classList.toggle('urgent', sec <= urgentSec);
    stripEl.classList.toggle('paused', answered);
  }
  if (phase === 'CHARGING') {
    const countEl = root.querySelector<HTMLElement>('#stage-final-count');
    if (countEl) {
      if (sec >= 1 && sec <= 5) {
        const next = String(sec);
        if (countEl.dataset.sec !== next || countEl.hidden) {
          countEl.dataset.sec = next;
          countEl.textContent = next;
          countEl.hidden = false;
          countEl.classList.remove('pop');
          void countEl.offsetWidth;
          countEl.classList.add('pop');
        }
      } else if (!countEl.hidden) {
        countEl.hidden = true;
        countEl.dataset.sec = '';
        countEl.textContent = '';
      }
    }
  }
}

function tickCharge() {
  if (phase !== 'CHARGING') return;
  if (!answered && gameNow() >= chargeEnd) {
    enterAiming();
    return;
  }
  const remMs = chargeRemainingMs();
  const clock = root.querySelector<HTMLElement>('#charge-time');
  if (clock) clock.textContent = `${tr("Time","残り","Tiempo","时间","시간")} ${Math.max(0, Math.ceil(remMs / 1000))}s`;
  updateStageClock(remMs, chargeDurationMs(), 10);
  drawWorldSprites(0);
  later(tickCharge, 100);
}

function renderLaunchAim() {
  if (phase !== 'AIMING') return;
  renderWorld(`<section class="aim-controls"><h2>${tr("Set your angle","角度を決めよう","Elige el ángulo","选择角度","각도를 정하세요")}</h2><p>${tr("Power","パワー","Fuerza","力量","파워")} ${correct} · ${powerTier(correct)} · <span id="aim-preview"></span></p><label class="angle-control" for="launch-angle"><b>${tr("Launch angle","発射角度","Ángulo de tiro","发射角度","발사 각도")}</b><output id="angle-output">${launchAngle}°</output><input id="launch-angle" type="range" min="${C.minAngleDeg}" max="${C.maxAngleDeg}" value="${launchAngle}"></label><button class="btn" id="launch">${tr("Launch!","打ち上げる！","¡Lanzar!","发射！","발사!")}</button></section>`, true);
  const slider = document.querySelector<HTMLInputElement>('#launch-angle')!;
  const update = () => {
    launchAngle = Number(slider.value);
    document.querySelector<HTMLOutputElement>('#angle-output')!.value = `${launchAngle}°`;
    const preview = HomeRunEngine.previewFirstTarget(correct, launchAngle, launchSeed);
    document.querySelector<HTMLElement>('#aim-preview')!.textContent = correct <= 0 ? tr("Short hop","パワー0でも少し飛びます","Vuelo corto","轻轻飞起","짧은 비행") : preview === 'hit' ? tr(`${C.firstCannon}m: In range`,`${C.firstCannon}mの大砲に届く！`,`${C.firstCannon} m: al alcance`,`${C.firstCannon}米：可命中`,`${C.firstCannon}m 명중 가능`) : preview === 'over' ? tr("Flies over","大砲を飛び越える","Pasa por encima","飞过大炮","대포를 넘어갑니다") : tr("Falls short","大砲まで届かない","No llega","距离不足","거리가 부족해요");
    const line = document.querySelector<HTMLElement>('.aim-trajectory');
    if (line) line.style.transform = `rotate(${-launchAngle}deg)`;
  };
  update();
  slider.oninput = update;
  document.querySelector<HTMLButtonElement>('#launch')!.onclick = () => { playSe('click'); void launch(launchAngle); };
}

async function launch(angleDeg = launchAngle) {
  if (phase !== 'AIMING') return;
  phase = 'LAUNCH_ANIMATION';
  loadAirArt();
  launchAngle = angleDeg;
  engine = new HomeRunEngine(launchSeed);
  try {
    // A missing effect must never turn the launched teacher invisible.
    const [amaterasu, standby, flight, doll] = await Promise.all([
      loadWorldMotion('amaterasu', 'uppercut'),
      loadWorldMotion('toyo-sensei', 'cursed-standby'),
      loadWorldMotion('toyo-sensei', 'clean-flight'),
      loadWorldMotion('toyo-sensei', 'cursed-doll').catch(() => null),
    ]);
    await waitForResume();
    if (phase !== 'LAUNCH_ANIMATION') return;
    if (doll) cursedDollAsset = doll;
    const launcher = makeWorldCharacter('amaterasu', 'uppercut', amaterasu, 4, 0, launcherFrameMs, false);
    const teacher = makeWorldCharacter('toyo-sensei', 'cursed-standby', standby, launchPosition, 0, 90);
    teacherFlight = makeWorldCharacter('toyo-sensei', 'clean-flight', flight, 0, 0, 95);
    void attachFlightEffects(teacherFlight);
    worldCharacters = [launcher, teacher];
    renderWorld();
    cancelAnimationFrame(raf);
    animateStandby();
    playLaunchFrames(launcher, 0);
  } catch (error) {
    await waitForResume();
    if (phase !== 'LAUNCH_ANIMATION') return;
    console.error(error);
    phase = 'AIMING';
    renderLaunchAim();
    document.querySelector<HTMLElement>('#aim-preview')!.textContent = tr(
      'Sprite unavailable. Tap launch to retry.','画像を読み込めません。もう一度打ち上げてください。',
      'Error de imagen. Vuelve a lanzar.','图片加载失败，请重新发射。','이미지 오류. 다시 발사하세요.');
  }
}

async function attachFlightEffects(flight:WorldCharacter) {
  const [landing, hit, roll1, roll2, seated] = await Promise.all([
    loadWorldMotion('toyo-sensei', 'roll-and-land').catch(()=>null),
    loadWorldMotion('toyo-sensei', 'hit').catch(()=>null),
    loadWorldMotion('toyo-sensei', 'ground-roll-1').catch(()=>null),
    loadWorldMotion('toyo-sensei', 'ground-roll-2').catch(()=>null),
    loadWorldMotion('toyo-sensei', 'seated').catch(()=>null),
  ]);
  if (teacherFlight !== flight) return;
  if (landing) flight.landing = landing;
  if (hit) flight.hit = hit;
  if (roll1) flight.roll1 = roll1;
  if (roll2) flight.roll2 = roll2;
  if (seated) flight.seated = seated;
}

// The fist reaches the target on the eighth cel of the uppercut.
const contactFrame = 7;
function playLaunchFrames(launcher: WorldCharacter, frameIndex: number) {
  if (phase !== 'LAUNCH_ANIMATION') return;
  launcher.startedAt = gameNow() - frameIndex * launcher.frameMs;
  if (frameIndex === contactFrame) {
    playSe('jump');
    startFlight(launcher);
    return;
  }
  renderWorld();
  later(() => playLaunchFrames(launcher, frameIndex + 1), launcher.frameMs);
}

function startFlight(launcher: WorldCharacter) {
  if (!engine || phase !== 'LAUNCH_ANIMATION') return;
  engine.launch(correct, launchAngle);
  if (engine.state.finished) {
    result();
    return;
  }
  phase = 'FLYING';
  lastBounceAt = 0;
  if (teacherFlight) {
    teacherFlight.startedAt = gameNow();
    teacherFlight.wasGrounded = false;
    delete teacherFlight.landingStartedAt;
  }
  worldCharacters = [launcher];
  last = gameNow();
  accumulator = 0;
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function makeWorldCharacter(character: string, motion: string, asset: { clip: MotionClip; image: HTMLImageElement }, worldX: number, worldY: number, frameMs: number, loop = true): WorldCharacter {
  return { character, motion, clip: asset.clip, image: asset.image, worldX, worldY, startedAt: gameNow(), frameMs, loop };
}

const pendingArt = new Map<string,Promise<HTMLImageElement>>();

async function loadWorldMotion(character: string, motion: string) {
  const clip = motionClips[character]?.[motion];
  const key = `${character}/${motion}`;
  const url = gameMotionImageUrls[key];
  if (!clip || !url) throw new Error(`Motion is unavailable: ${key}`);
  let image = motionImages.get(clip.image);
  if (!image) {
    let request = pendingArt.get(key);
    if (!request) {
      request = new Promise<HTMLImageElement>((resolve,reject)=>{
        const loaded = new Image();
        loaded.onload = () => resolve(loaded);
        loaded.onerror = () => reject(new Error('Could not load: '+key));
        loaded.src = url;
      }).finally(()=>pendingArt.delete(key));
      pendingArt.set(key,request);
    }
    image = await request;
    motionImages.set(clip.image,image);
  }
  return { clip, image };
}

function flightLoop(_timestamp: number) {
  const now = gameNow();
  if (paused || phase !== 'FLYING' || !engine) return;
  const launcher = worldCharacters[0];
  if (launcher && now - launcher.startedAt >= launcher.clip.frames.length * launcher.frameMs) worldCharacters = [];
  accumulator += Math.min(0.1, (now - last) / 1000);
  last = now;
  let contact = false;
  let contactKind: TargetKind | null = null;
  let contactTarget = Infinity;
  while (accumulator >= C.fixedStep) {
    const targetKind = engine.nextTargetKind();
    const nextX = engine.nextTarget();
    const beforeY = engine.state.y;
    contact = engine.step(C.fixedStep);
    if (beforeY > 0.25 && engine.state.y <= 0.01 && !engine.state.grounded) {
      lastBounceAt = gameNow();
      playSe('land');
    }
    accumulator -= C.fixedStep;
    if (contact) {
      contactKind = targetKind;
      contactTarget = nextX;
      accumulator = 0;
      break;
    }
  }
  if (contactKind) {
    contactedTargetKind = contactKind;
    encounterWorldX = Number.isFinite(contactTarget) ? launchPosition + contactTarget : launchPosition + engine.state.x;
  }
  if (!contact) {
    prepareCannonApproach();
    prepareGroundApproach();
  }
  renderWorld();
  if (engine.state.finished) result();
  else if (contact) openEncounter(contactKind);
  else raf = requestAnimationFrame(flightLoop);
}

function renderWorld(bottomContent = '', showAimLine = false) {
  if (!engine) return;
  const state = engine.state;
  const camera = teacherFlight && phase !== 'LAUNCH_ANIMATION' ? cameraForFlight(state.x) : 0;
  if (teacherFlight && phase !== 'LAUNCH_ANIMATION') {
    teacherFlight.worldX = launchPosition + state.x;
    teacherFlight.worldY = state.y;
    if (state.grounded && !teacherFlight.wasGrounded) {
      teacherFlight.landingStartedAt = gameNow();
      playSe('land');
    }
    teacherFlight.wasGrounded = state.grounded;
  }
  if (engine.lastAirHit && engine.lastAirHit.time !== lastAirHitTime) {
    lastAirHitTime = engine.lastAirHit.time;
    playSe(skyEffects[engine.lastAirHit.kind] === 'slow' ? 'hit' : 'jump');
  }
  const twins = cannonVisual
    ? `<canvas class="pair-scene" id="pair-scene" aria-label="${tr('Cannon','大砲','Cañón','大炮','대포')}"></canvas>`
    : '';
  const aimLine = showAimLine ? `<div class="aim-trajectory" style="transform:rotate(${-launchAngle}deg)" aria-label="Launch direction"></div>` : '';
  const controls = bottomContent || (phase === 'MENU' ? '' : `<p class="flight-status">${phase === 'LAUNCH_ANIMATION' || phase === 'CANNON_SETUP' || phase === 'CANNON_RESULT' ? tr("Launching…","発射中…","Lanzando…","发射中…","발사 중…") : tr('In flight · Watch for the next bonus','飛行中 · 次のボーナスに注目！','En vuelo · Busca el siguiente extra','飞行中 · 留意奖励','비행 중 · 다음 보너스를 노리세요')}</p>`);
  const launchInfo = phase === 'FLYING' || phase === 'LAUNCH_ANIMATION' ? `
    <div class="launch-data">
      <div><small>${tr('Angle','発射角度','Ángulo','角度','각도')}</small><b>${launchAngle}°</b></div>
      <div><small>${tr('Alt','高度','Alt.','高度','고도')}</small><b id="altitude">${Math.round(state.y)}m</b></div>
      <div><small>${tr('Bonuses','追加正解','Extras','奖励','보너스')}</small><b>${bonusCorrect}/${bonusTotal}</b></div>
    </div>` : '';
  const hud = phase === 'CHARGING'
    ? `<b id="charge-time">${tr("Time","残り","Tiempo","时间","시간")} ${Math.max(0, Math.ceil(chargeRemainingMs() / 1000))}s</b><b>${tr("Power","パワー","Fuerza","力量","파워")} ${correct}</b><b>${tr("Combo","コンボ","Combo","连击","콤보")} ${combo}</b>`
    : phase === 'AIMING' ? `<b>${tr("First cannon","最初の大砲","Primer cañón","第一门大炮","첫 대포")} · ${C.firstCannon}m</b>`
    : `<b id="distance">${tr("Distance","飛距離","Distancia","距离","비거리")} ${state.distance.toFixed(1)}m</b><b>${tr("Curse","呪い","Maldición","诅咒","저주")} ${state.curse}%</b><div class="meter"><i style="width:${state.curse}%"></i></div>`;
  const existing = root.querySelector<HTMLElement>('.world');
  if (phase === 'FLYING' && existing?.dataset.phase === phase && Boolean(existing.querySelector('#pair-scene')) === Boolean(cannonVisual)) {
    root.querySelector<HTMLElement>('#distance')!.textContent = `${tr("Distance","飛距離","Distancia","距离","비거리")} ${state.distance.toFixed(1)}m`;
    const altEl = root.querySelector<HTMLElement>('#altitude');
    if (altEl) altEl.textContent = `${Math.round(state.y)}m`;
  } else {
    const headerBrand = phase === 'MENU'
      ? `<div class="runner-brand">${languagePicker()}</div>`
      : `<div class="runner-hud-row"><div class="runner-brand">${homeName()}</div><button type="button" class="hud-exit" id="hud-exit" aria-label="${tr("Pause","一時停止","Pausa","暂停","일시정지")}">${tr("Pause","一時停止","Pausa","暂停","일시정지")}</button></div>`;
    root.innerHTML = `<main class="game-shell" data-scene="${phase}"><header class="runner-hud">${headerBrand}<div class="hud-stats">${phase === 'MENU' ? '' : hud}</div></header><section class="world" data-phase="${phase}" aria-label="${homeName()}"><div class="sky-backdrop" id="sky-backdrop" aria-hidden="true"></div>${stageOverlayHud()}${aimLine}<canvas class="world-sprites" id="world-sprites" aria-hidden="true"></canvas>${twins}</section><section class="play-controls" id="play-controls">${controls}${launchInfo}</section></main>`;
    const exitBtn = root.querySelector<HTMLButtonElement>('#hud-exit');
    if (exitBtn) exitBtn.onclick = pauseGame;
  }
  drawWorldSprites(camera);
  if (cannonVisual) drawCannonFrame(cannonVisual);
}

// Runner aerial strips use square cels. Keep these out of the title load.
const airArt = {
  plane: {url:new URL('../../../asset/object/optimized/animate/paper-plane.webp',import.meta.url).href, fps:0},
  cloud: {url:new URL('../../../asset/object/optimized/animate/kasa-cloud.webp',import.meta.url).href, fps:0},
  balloon: {url:new URL('../../../asset/object/optimized/animate/balloon.webp',import.meta.url).href, fps:0},
  ufo: {url:new URL('../../../asset/object/optimized/animate/ufo.webp',import.meta.url).href, fps:0},
  drone: {url:new URL('../../../asset/object/optimized/animate/drone.webp',import.meta.url).href, fps:0},

  lantern: {url:new URL('../../../asset/object/optimized/animate/choochin.webp',import.meta.url).href, fps:5},
  blossom: {url:new URL('../../../asset/object/optimized/depth/sakura.webp',import.meta.url).href, fps:0},
  bird: {url:new URL('../../../asset/object/optimized/animate/tori.webp',import.meta.url).href, fps:7},
  kite: {url:new URL('../../../asset/object/optimized/animate/tako.webp',import.meta.url).href, fps:4},
  ghost: {url:new URL('../../../asset/object/optimized/animate/hitodama.webp',import.meta.url).href, fps:5},
  tanuki: {url:new URL('../../../asset/object/optimized/animate/tanuki_kintoun.webp',import.meta.url).href, fps:4},
  dragon: {url:new URL('../../../asset/object/optimized/animate/ryuu.webp',import.meta.url).href, fps:4},

  fox: {url:new URL('../../../asset/object/optimized/animate/kitsune_kintoun.webp',import.meta.url).href, fps:4},
  tengu: {url:new URL('../../../asset/object/optimized/animate/tengu.webp',import.meta.url).href, fps:4},
  crow: {url:new URL('../../../asset/object/optimized/animate/karasu.webp',import.meta.url).href, fps:8},
};
const airImages = new Map<SkyKind,HTMLImageElement>();
function loadAirArt() {
  for(const kind of Object.keys(airArt) as SkyKind[]) {
    if(airImages.has(kind)) continue;
    const image = new Image();
    image.src=airArt[kind].url;
    airImages.set(kind,image);
  }
}

const daytime = new URL('../../../asset/background/cursed-home-run/starry-clouds.webp',import.meta.url).href;
const sunset = new URL('../../../asset/background/cursed-home-run/sunset.webp',import.meta.url).href;
const yomi = new URL('../../../asset/background/cursed-home-run/yomi-moon.webp',import.meta.url).href;
const immortals = new URL('../../../asset/background/cursed-home-run/immortal-sky.webp',import.meta.url).href;
const stageSkies = [daytime,daytime,daytime,daytime,sunset,sunset,yomi,immortals];

const stageBackdrops = [
  new URL('../../../asset/background/1.webp',import.meta.url).href,
  new URL('../../../asset/background/2.webp',import.meta.url).href,
  new URL('../../../asset/background/3.webp',import.meta.url).href,
  new URL('../../../asset/background/4-01.webp',import.meta.url).href,
  new URL('../../../asset/background/5-00.webp',import.meta.url).href,
  new URL('../../../asset/background/6.webp',import.meta.url).href,
  new URL('../../../asset/background/7.webp',import.meta.url).href,
  new URL('../../../asset/background/8.webp',import.meta.url).href,
];
const airNames = {
  plane:()=>tr('Paper plane','紙飛行機','Avión de papel','纸飞机','종이비행기'),
  cloud:()=>tr('Cap cloud','笠雲','Nube lenticular','笠云','삿갓구름'),
  balloon:()=>tr('Balloon','気球','Globo','热气球','열기구'),
  ufo:()=>tr('UFO','UFO','OVNI','飞碟','UFO'),
  drone:()=>tr('Drone','ドローン','Dron','无人机','드론'),
  lantern:()=>tr('Lantern','提灯','Farol','灯笼','등불'),
  blossom:()=>tr('Cherry blossom','桜','Cerezo','樱花','벚꽃'),
  bird:()=>tr('Bird','小鳥','Pájaro','小鸟','새'),
  kite:()=>tr('Kite','凧','Cometa','风筝','연'),
  ghost:()=>tr('Spirit','人魂','Espíritu','鬼火','도깨비불'),
  tanuki:()=>tr('Tanuki','タヌキ','Tanuki','狸猫','너구리'),
  dragon:()=>tr('Dragon','龍','Dragón','龙','용'),
};

function skyLabel(kind:SkyKind) {
  if(kind in airNames){
    const name=airNames[kind as keyof typeof airNames]();
    const effect=skyEffects[kind];
    return name+' · '+(effect==='speed' ? tr('Speed up','加速','Acelera','加速','가속')
      : effect==='slow' ? tr('Slowdown','減速','Freno','减速','감속')
      : tr('Updraft','上昇','Ascenso','上升','상승'));
  }
  if(kind==='fox')return tr('Fox · Speed up','キツネ · 加速','Zorro · Acelera','狐狸 · 加速','여우 · 가속');
  if(kind==='tengu')return tr('Tengu · Updraft','天狗 · 上昇','Tengu · Ascenso','天狗 · 上升','텐구 · 상승');
  return tr('Crow · Slowdown','カラス · 減速','Cuervo · Freno','乌鸦 · 减速','까마귀 · 감속');
}

const skySizes: Record<SkyKind, number> = {
  cloud: 178, balloon: 170, dragon: 178, ufo: 168,
  plane: 138, kite: 138, fox: 142, tengu: 146, tanuki: 142, drone: 126,
  bird: 102, crow: 108, lantern: 108, ghost: 102, blossom: 96,
};

function verticalPixelsPerMeter(height: number) {
  return Math.min(7.5, Math.max(3.8, (height * 0.68) / 24));
}

function drawAmaterasuPowerGauge(context: CanvasRenderingContext2D, px: number, nameTop: number, width: number, baseScale: number, now: number) {
  const barW = Math.min(138, Math.max(94, Math.round(255 * baseScale)));
  const barH = 10;
  const x = Math.max(8, Math.min(width - barW - 8, Math.round(px - barW / 2)));
  const barY = Math.max(22, nameTop - 25);
  const fillRatio = powerFillPercent(correct) / 100;
  const maxed = correct >= 14;
  context.save();
  // Label above bar
  const label = `${tr('POWER','パワー','FUERZA','力量','파워')} ${correct} · ${powerTier(correct)}`;
  context.font = '900 11px system-ui';
  context.textAlign = 'center';
  context.lineWidth = 3.5;
  context.strokeStyle = '#171526';
  context.fillStyle = maxed ? '#ffe46b' : '#fff4cd';
  context.strokeText(label, x + barW / 2, barY - 5);
  context.fillText(label, x + barW / 2, barY - 5);
  // Gauge track
  if (maxed) {
    context.shadowColor = '#ffbe3d';
    context.shadowBlur = 10;
  }
  context.fillStyle = '#171526';
  context.fillRect(x - 2, barY - 2, barW + 4, barH + 4);
  context.shadowBlur = 0;
  context.fillStyle = '#2d2240';
  context.fillRect(x, barY, barW, barH);
  // Gauge fill
  const fillW = Math.round(barW * fillRatio);
  if (fillW > 0) {
    const grad = context.createLinearGradient(x, 0, x + barW, 0);
    grad.addColorStop(0, '#52d7f0');
    grad.addColorStop(0.55, '#ffc94a');
    grad.addColorStop(1, '#ff5638');
    context.fillStyle = grad;
    context.fillRect(x, barY, fillW, barH);
    context.fillStyle = 'rgba(255,255,255,0.32)';
    context.fillRect(x, barY, fillW, 3);
  }
  // Crisp outer pixel border
  context.strokeStyle = maxed ? '#ffd659' : '#fff4cd';
  context.lineWidth = 1.5;
  context.strokeRect(x - 1, barY - 1, barW + 2, barH + 2);
  // +1 POWER pop animation
  if (now - lastPowerUpAt < 750) {
    const pop = (now - lastPowerUpAt) / 750;
    context.globalAlpha = Math.max(0, 1 - pop);
    context.font = '900 14px system-ui';
    context.lineWidth = 4;
    context.strokeStyle = '#171526';
    context.fillStyle = '#ffe15c';
    const popY = Math.max(14, barY - 18 - pop * 18);
    context.strokeText(`+1 ${tr('POWER!','パワー!','¡FUERZA!','力量!','파워!')}`, x + barW / 2, popY);
    context.fillText(`+1 ${tr('POWER!','パワー!','¡FUERZA!','力量!','파워!')}`, x + barW / 2, popY);
  }
  context.restore();
}

function drawPowerAura(context: CanvasRenderingContext2D, px: number, baseline: number, unit: number, now: number) {
  if (correct <= 0 || (phase !== 'CHARGING' && phase !== 'AIMING' && phase !== 'LAUNCH_ANIMATION')) return;
  const level = Math.min(1, correct / 14);
  const overdrive = correct >= 14;
  const pulse = reduceMovement.matches ? 1 : 0.92 + 0.08 * Math.sin(now / (overdrive ? 95 : 160));
  const cy = baseline - 95 * unit;
  const rx = (58 + level * 52) * unit * pulse;
  const ry = (85 + level * 62) * unit * pulse;
  context.save();
  const grad = context.createRadialGradient(px, cy, rx * 0.15, px, cy, Math.max(rx, ry));
  grad.addColorStop(0, overdrive ? 'rgba(255, 245, 160, 0.72)' : `rgba(255, 224, 110, ${(0.28 + level * 0.34).toFixed(2)})`);
  grad.addColorStop(0.55, overdrive ? 'rgba(255, 148, 45, 0.44)' : `rgba(255, 174, 58, ${(0.12 + level * 0.22).toFixed(2)})`);
  grad.addColorStop(1, 'rgba(255, 120, 40, 0)');
  context.fillStyle = grad;
  context.beginPath();
  context.ellipse(px, cy, rx, ry, 0, 0, Math.PI * 2);
  context.fill();
  if (!reduceMovement.matches && correct >= 3) {
    const count = Math.min(12, 3 + Math.floor(correct / 2));
    for (let i = 0; i < count; i++) {
      const cycle = ((now * (0.0011 + level * 0.001) + i / count) % 1);
      const angle = (i * 2.39996) + now * 0.0015;
      const sx = px + Math.cos(angle) * rx * 0.65;
      const sy = baseline - (15 + cycle * 195) * unit;
      context.fillStyle = overdrive && i % 2 === 0 ? `rgba(255, 255, 220, ${(1 - cycle).toFixed(2)})` : `rgba(255, 210, 90, ${((1 - cycle) * 0.9).toFixed(2)})`;
      context.beginPath();
      context.arc(sx, sy, (2.2 + level * 2.2) * unit * 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

function drawWindStreaks(context: CanvasRenderingContext2D, width: number, height: number, opacity: number) {
  if (!engine || reduceMovement.matches || opacity <= 0.1 || engine.state.vx <= 4) return;
  const t = engine.state.flightTime;
  const speed = Math.min(900, engine.state.vx * 14);
  context.save();
  context.strokeStyle = `rgba(255, 250, 224, ${(0.24 * opacity).toFixed(3)})`;
  context.lineWidth = 2;
  context.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const len = 34 + (i % 3) * 22;
    const span = width + len + 60;
    const x = width - (((t * speed * (0.75 + (i % 4) * 0.16)) + i * 137) % span);
    const y = 18 + ((i * 37) % Math.max(40, height - 48));
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + len, y);
    context.stroke();
  }
  context.restore();
}

function drawSky(context:CanvasRenderingContext2D,camera:number,baseline:number,unit:number) {
  if(!engine)return;
  const target=engine.nextAirTarget();
  const image=airImages.get(target.kind);
  const size=unit*skySizes[target.kind];
  const x=(launchPosition+target.x-camera)*worldPixelsPerMeter;
  const y=baseline-128*unit-target.y*verticalPixelsPerMeter(context.canvas.height);
  const {flightTime}=engine.state;
  if(stageAt(target.x)===stageAt(engine.state.distance) && image?.naturalHeight && x-size/2<context.canvas.width && x+size/2>0 && y+size/2>0 && y-size/2<baseline-24) {
    const cell=image.naturalHeight;
    const count=Math.round(image.naturalWidth/cell);
    const {index,dy} = airPose(target.kind,flightTime,count,airArt[target.kind].fps,reduceMovement.matches);
    context.save();
    context.shadowColor='#fff6cb';
    context.shadowBlur=5;
    context.drawImage(image,index*cell,0,cell,cell,x-size/2,y-size/2+dy,size,size);
    context.restore();
  }
  const hit=engine.lastAirHit;
  const age=hit ? flightTime-hit.time : Infinity;
  if(!hit || age>1)return;
  context.save();
  context.globalAlpha=Math.min(1,(1-age)*4);
  context.font='bold 16px system-ui';
  context.textAlign='center';
  context.lineWidth=4;
  context.strokeStyle='#181427';
  context.fillStyle=skyEffects[hit.kind]==='slow'?'#ffad99':'#fff483';
  const label=skyLabel(hit.kind);
  const labelX=context.canvas.width/2;
  context.strokeText(label,labelX,38);
  context.fillText(label,labelX,38);
  context.restore();
}

function stageName(index:number) {
  const stage=stages[index]!;
  const names=[
    tr('Shrine','神社','Santuario','神社','신사'),
    tr('Cherry avenue','桜並木','Cerezos','樱花大道','벚꽃길'),
    tr('Hokusai waves','北斎の波','Olas de Hokusai','北斋之浪','호쿠사이의 파도'),
    tr('Mt. Fuji','富士山','Monte Fuji','富士山','후지산'),
    tr('Haunted village','田舎のホラー','Pueblo embrujado','恐怖乡村','공포의 마을'),
    tr('Kyoto','京都','Kioto','京都','교토'),
    tr('Underworld','黄泉の国','Inframundo','黄泉之国','황천'),
    tr('Immortal village','仙人の里','Aldea de sabios','仙人之乡','신선 마을'),
  ];
  return 'STAGE '+(index+1)+' · '+names[index]+' · '+stage.at+'m';
}

function drawWaveStageBridge(context: CanvasRenderingContext2D, ground: number, width: number, height: number, scrollPx: number, alpha: number) {
  if (alpha <= 0.02) return;
  const plankW = 46;
  const offset = ((scrollPx % plankW) + plankW) % plankW;
  const deckDepth = Math.max(16, height - ground);
  const beamY = Math.min(height - 7, ground + Math.max(14, Math.round(deckDepth * 0.68)));
  const rivetY = ground + Math.min(18, Math.max(9, Math.round(deckDepth * 0.42)));
  context.save();
  context.globalAlpha = alpha;
  // Ported from Amaterasu Learning Runner's Hokusai wave stage wooden bridge.
  context.fillStyle = '#241711';
  context.fillRect(0, ground - 5, width, height - ground + 5);
  context.fillStyle = '#ad7746';
  context.fillRect(0, ground - 4, width, 6);
  for (let x = -offset - plankW; x < width + plankW; x += plankW) {
    const alternate = Math.floor((x + offset) / plankW) % 2 === 0;
    context.fillStyle = alternate ? '#704525' : '#80512c';
    context.fillRect(x, ground + 2, plankW - 2, height - ground - 2);
    context.strokeStyle = 'rgba(36,19,12,.48)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x + plankW - 2, ground + 2);
    context.lineTo(x + plankW - 2, height);
    context.stroke();
    context.fillStyle = 'rgba(230,181,105,.22)';
    context.fillRect(x + 5, ground + 8, plankW - 13, 2);
  }
  context.fillStyle = '#3b2418';
  context.fillRect(0, beamY, width, 7);
  context.fillStyle = '#bb8150';
  context.fillRect(0, beamY, width, 2);
  const rivetOffset = ((scrollPx % 92) + 92) % 92;
  for (let x = -rivetOffset; x < width + 92; x += 92) {
    context.fillStyle = '#d2a16b';
    context.beginPath();
    context.arc(x + 23, rivetY, 2.2, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawSageCloudPath(context: CanvasRenderingContext2D, ground: number, width: number, scrollPx: number, alpha: number) {
  if (alpha <= 0.02) return;
  const spacing = 36;
  const offset = (((scrollPx * 0.35) % spacing) + spacing) % spacing;
  context.save();
  context.globalAlpha = alpha;
  context.shadowColor = 'rgba(205,239,255,.7)';
  context.shadowBlur = 12;
  context.fillStyle = 'rgba(246,252,255,.88)';
  context.fillRect(0, ground - 3, width, 18);
  for (let x = -offset - spacing; x < width + spacing; x += spacing) {
    context.beginPath();
    context.arc(x, ground + 3, 14, 0, Math.PI * 2);
    context.arc(x + 14, ground - 1, 11, 0, Math.PI * 2);
    context.arc(x + 27, ground + 5, 13, 0, Math.PI * 2);
    context.fill();
  }
  context.shadowBlur = 0;
  context.fillStyle = 'rgba(157,217,239,.72)';
  context.fillRect(0, ground + 14, width, 3);
  context.restore();
}

function updateCurseVisualState(now: number) {
  const dt = lastVisualTickAt > 0 ? Math.min(0.05, Math.max(0, (now - lastVisualTickAt) / 1000)) : 1 / 60;
  lastVisualTickAt = now;
  const targetCurse = engine ? engine.state.curse : C.curseStart;
  if (targetCurse < lastObservedCurse) {
    purifyBurstAt = now;
    if (targetCurse <= 0 && lastObservedCurse > 0) {
      purifiedDissolveAt = now;
    }
    lastObservedCurse = targetCurse;
  } else if (targetCurse > lastObservedCurse) {
    lastObservedCurse = targetCurse;
    displayCurse = targetCurse;
  }
  const lerpRate = Math.min(1, dt * 6);
  displayCurse += (targetCurse - displayCurse) * lerpRate;
  if (Math.abs(displayCurse - targetCurse) < 0.15) displayCurse = targetCurse;

  if (engine && phase === 'FLYING' && !engine.state.grounded) {
    const speed = Math.hypot(engine.state.vx, engine.state.vy);
    const targetPitch = Math.max(-0.28, Math.min(0.24, -Math.atan2(engine.state.vy, Math.max(12, engine.state.vx)) * 0.42));
    displayPitch += (targetPitch - displayPitch) * Math.min(1, dt * 9);
    // Smooth speed-adaptive flailing cadence (~8.5 to 12.5 steps/sec) without frame jumps.
    const cadence = reduceMovement.matches ? 0 : 8.2 + Math.min(4.8, speed * 0.055);
    flightAnimPhase += dt * cadence;
    const targetLagX = -Math.min(28, Math.max(8, engine.state.vx * 0.32));
    const targetLagY = Math.max(-18, Math.min(18, engine.state.vy * 0.45));
    dollLagX += (targetLagX - dollLagX) * Math.min(1, dt * 4.5);
    dollLagY += (targetLagY - dollLagY) * Math.min(1, dt * 4.5);
  } else {
    displayPitch += (0 - displayPitch) * Math.min(1, dt * 10);
    dollLagX += (0 - dollLagX) * Math.min(1, dt * 5);
    dollLagY += (0 - dollLagY) * Math.min(1, dt * 5);
  }
}

function drawCursedAuraBack(
  context: CanvasRenderingContext2D,
  px: number,
  py: number,
  scale: number,
  now: number,
  curseRatio: number,
  mode: 'standby' | 'flight' | 'ground',
  vx: number,
  vy: number,
) {
  if (curseRatio <= 0.01) return;
  const reduced = reduceMovement.matches;
  const intensity = Math.min(1.15, 0.28 + curseRatio * 0.85);
  const pulse = reduced ? 1 : 0.92 + 0.08 * Math.sin(now * 0.0052);
  const launchFlare = phase === 'LAUNCH_ANIMATION' ? 1.22 : phase === 'AIMING' ? 1.12 : 1;
  context.save();

  if (mode === 'standby' || mode === 'ground') {
    const centerY = py - (mode === 'standby' ? 112 : 68) * scale;
    // Ominous dark-indigo ground miasma pool under Toyo Sensei's feet.
    const poolRx = (72 + 26 * curseRatio) * scale * pulse;
    const poolRy = 16 * scale;
    const poolGrad = context.createRadialGradient(px, py - 2 * scale, poolRx * 0.1, px, py - 2 * scale, poolRx);
    poolGrad.addColorStop(0, `rgba(28, 6, 52, ${(0.56 * intensity).toFixed(3)})`);
    poolGrad.addColorStop(0.55, `rgba(116, 30, 198, ${(0.34 * intensity).toFixed(3)})`);
    poolGrad.addColorStop(1, 'rgba(65, 16, 130, 0)');
    context.fillStyle = poolGrad;
    context.beginPath();
    context.ellipse(px, py - 2 * scale, poolRx, poolRy, 0, 0, Math.PI * 2);
    context.fill();

    // Looming purple-cyan spectral aura behind the doll and Toyo Sensei.
    const rx = (88 + 38 * curseRatio) * scale * pulse * launchFlare;
    const ry = (132 + 44 * curseRatio) * scale * pulse * launchFlare;
    const aura = context.createRadialGradient(px, centerY - 26 * scale, rx * 0.12, px, centerY - 12 * scale, Math.max(rx, ry));
    aura.addColorStop(0, `rgba(68, 16, 130, ${(0.52 * intensity).toFixed(3)})`);
    aura.addColorStop(0.42, `rgba(146, 46, 232, ${(0.34 * intensity).toFixed(3)})`);
    aura.addColorStop(0.75, `rgba(54, 184, 245, ${(0.16 * intensity).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(40, 12, 84, 0)');
    context.fillStyle = aura;
    context.beginPath();
    context.ellipse(px, centerY - 16 * scale, rx, ry, 0, 0, Math.PI * 2);
    context.fill();

    // Continuous 60fps rising cursed flame tongues & ghostly spirit wisps.
    const count = reduced ? 6 : Math.round(7 + curseRatio * 7);
    for (let i = 0; i < count; i++) {
      const speed = 0.00055 + (i % 3) * 0.00018;
      const life = reduced ? (i / count) : ((now * speed + i * 0.37) % 1);
      const spread = ((i % 2 === 0 ? 1 : -1) * (20 + ((i * 29) % 62))) * scale;
      const sway = reduced ? 0 : Math.sin(now * 0.0038 + i * 1.9 + life * 5.2) * 16 * scale;
      const wx = px + spread * (1 - life * 0.32) + sway;
      const wy = py - (14 + life * (215 + 45 * curseRatio)) * scale;
      const rad = (11 + (1 - life) * 18) * scale * (0.65 + 0.35 * curseRatio);
      const alpha = Math.sin(life * Math.PI) * 0.56 * intensity;
      const isCyan = i % 3 === 0;
      const grad = context.createRadialGradient(wx, wy, rad * 0.1, wx, wy, rad);
      if (isCyan) {
        grad.addColorStop(0, `rgba(116, 232, 255, ${(alpha * 0.85).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(124, 52, 224, ${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(60, 12, 120, 0)');
      } else {
        grad.addColorStop(0, `rgba(38, 8, 72, ${(alpha * 0.92).toFixed(3)})`);
        grad.addColorStop(0.52, `rgba(162, 54, 244, ${(alpha * 0.72).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(92, 18, 170, 0)');
      }
      context.fillStyle = grad;
      context.beginPath();
      context.ellipse(wx, wy, rad * 0.78, rad * 1.28, sway * 0.015, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    // Flight mode: streaming dark-violet & ghostly-cyan cursed miasma wake behind Toyo Sensei.
    const speed = Math.max(8, Math.hypot(vx, vy));
    const dirX = vx / speed;
    const dirY = -vy / speed;
    const glowR = (76 + 44 * curseRatio) * scale * pulse;
    const glow = context.createRadialGradient(px - dirX * 14 * scale, py - 12 * scale, glowR * 0.12, px - dirX * 16 * scale, py - 10 * scale, glowR);
    glow.addColorStop(0, `rgba(54, 12, 108, ${(0.48 * intensity).toFixed(3)})`);
    glow.addColorStop(0.48, `rgba(148, 46, 238, ${(0.32 * intensity).toFixed(3)})`);
    glow.addColorStop(0.8, `rgba(62, 198, 255, ${(0.14 * intensity).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(40, 10, 88, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(px - dirX * 16 * scale, py - 10 * scale, glowR, 0, Math.PI * 2);
    context.fill();

    // Flowing dark-curse flame trail blowing smoothly opposite flight direction.
    const trails = reduced ? 5 : Math.round(5 + curseRatio * 9);
    const trailLen = (95 + 115 * curseRatio) * scale;
    for (let i = 0; i < trails; i++) {
      const life = reduced ? (i / trails) : ((now * (0.0014 + (i % 3) * 0.0003) + i / trails) % 1);
      const perp = ((i % 2 === 0 ? 1 : -1) * (10 + ((i * 19) % 34))) * scale;
      const wave = reduced ? 0 : Math.sin(now * 0.008 + i * 2.1 + life * 6.5) * 14 * scale;
      const tx = px - dirX * (16 * scale + life * trailLen) + (-dirY) * (perp * (0.55 + life * 0.5) + wave);
      const ty = py - 8 * scale - dirY * (16 * scale + life * trailLen) + dirX * (perp * (0.55 + life * 0.5) + wave);
      const rad = (10 + (1 - life) * 20) * scale * (0.55 + 0.45 * curseRatio);
      const alpha = (1 - life) * Math.min(1, life * 4.5) * 0.62 * intensity;
      const grad = context.createRadialGradient(tx, ty, rad * 0.1, tx, ty, rad);
      if (i % 3 === 0) {
        grad.addColorStop(0, `rgba(110, 230, 255, ${(alpha * 0.8).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(128, 48, 228, ${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(54, 12, 114, 0)');
      } else {
        grad.addColorStop(0, `rgba(34, 6, 66, ${(alpha * 0.92).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(166, 56, 246, ${(alpha * 0.7).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(84, 16, 158, 0)');
      }
      context.fillStyle = grad;
      context.beginPath();
      context.ellipse(tx, ty, rad * 1.35, rad * 0.78, Math.atan2(dirY, dirX), 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

function drawCursedDoll(
  context: CanvasRenderingContext2D,
  px: number,
  py: number,
  scale: number,
  now: number,
  curseRatio: number,
  mode: 'standby' | 'flight' | 'ground',
  vx: number,
  vy: number,
) {
  if (!cursedDollAsset) return;
  const dissolveAge = now - purifiedDissolveAt;
  const dissolving = curseRatio <= 0.01 && dissolveAge >= 0 && dissolveAge < 780;
  if (curseRatio <= 0.01 && !dissolving) return;

  const { clip, image } = cursedDollAsset;
  const frameIndex = Math.min(clip.frames.length - 1, cursedDollExpression(now, mode, curseRatio));
  const frame = clip.frames[frameIndex];
  if (!frame) return;

  const reduced = reduceMovement.matches;
  let dollX = px;
  let dollY = py;
  let dollScale = scale;
  let dollAlpha = 0.88;
  let dollRot = 0;

  if (mode === 'standby') {
    const sway = reduced ? 0 : Math.sin(now * 0.0021) * 6 * scale;
    const bob = reduced ? 0 : Math.sin(now * 0.0033) * 7 * scale;
    const surge = phase === 'LAUNCH_ANIMATION' ? 1.08 : phase === 'AIMING' ? 1.04 : 1;
    dollX = px + 4 * scale + sway;
    dollY = py - 154 * scale + bob;
    dollScale = scale * (0.96 + 0.08 * curseRatio) * surge;
    dollAlpha = Math.min(0.92, 0.78 + 0.14 * curseRatio);
    dollRot = reduced ? 0 : Math.sin(now * 0.0017) * 0.045;
  } else if (mode === 'ground') {
    const sway = reduced ? 0 : Math.sin(now * 0.0026) * 5 * scale;
    const bob = reduced ? 0 : Math.sin(now * 0.0039) * 6 * scale;
    dollX = px - 6 * scale + sway;
    dollY = py - 148 * scale + bob;
    dollScale = scale * (0.64 + 0.36 * curseRatio);
    dollAlpha = Math.min(0.88, 0.24 + 0.64 * Math.pow(curseRatio, 0.72));
    dollRot = reduced ? 0 : Math.sin(now * 0.0022) * 0.05;
  } else {
    // Airborne flight: doll floats & clings just behind and above Toyo Sensei with smooth velocity lag!
    const speed = Math.max(8, Math.hypot(vx, vy));
    const dirX = vx / speed;
    const dirY = -vy / speed;
    const clingDist = (26 + (1 - curseRatio) * 28) * scale;
    const bob = reduced ? 0 : Math.sin(now * 0.0056) * 7 * scale;
    const sway = reduced ? 0 : Math.cos(now * 0.0039) * 4 * scale;
    dollX = px - dirX * clingDist + dollLagX * scale * 0.55 + sway;
    dollY = py - 46 * scale - dirY * clingDist * 0.45 + dollLagY * scale * 0.45 + bob;
    dollScale = scale * (0.58 + 0.46 * curseRatio);
    dollAlpha = Math.min(0.90, 0.22 + 0.68 * Math.pow(curseRatio, 0.68));
    // Subtle flicker when curse is nearly broken (< 30%) so the player feels it losing its hold.
    if (!reduced && curseRatio < 0.3) {
      dollAlpha *= 0.72 + 0.28 * Math.sin(now * 0.022);
    }
    dollRot = Math.max(-0.18, Math.min(0.22, displayPitch * 0.42 + (reduced ? 0 : Math.sin(now * 0.004) * 0.04)));
  }

  if (dissolving) {
    const t = Math.min(1, dissolveAge / 780);
    dollY -= t * 95 * scale;
    dollScale = scale * (0.68 + t * 0.22);
    dollAlpha = (1 - t) * (1 - t) * 0.75;
    dollRot += t * 0.14;
  } else {
    // Keep the doll's crown inside the top viewport edge even at peak altitude.
    dollY = Math.max(frame.originY * dollScale + 4, dollY);
  }

  context.save();
  context.translate(dollX, dollY);
  if (dollRot) context.rotate(dollRot);
  context.globalAlpha = Math.max(0, Math.min(1, dollAlpha));
  context.shadowColor = dissolving ? 'rgba(255, 224, 150, 0.8)' : 'rgba(132, 42, 232, 0.72)';
  context.shadowBlur = (dissolving ? 22 : 12 + 10 * curseRatio) * Math.max(0.5, scale);
  context.drawImage(
    image,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    -frame.originX * dollScale,
    -frame.originY * dollScale,
    frame.w * dollScale,
    frame.h * dollScale,
  );
  context.restore();
}

function drawCursedAuraFront(
  context: CanvasRenderingContext2D,
  px: number,
  py: number,
  scale: number,
  now: number,
  curseRatio: number,
  mode: 'standby' | 'flight' | 'ground',
  vx: number,
  vy: number,
) {
  const reduced = reduceMovement.matches;
  context.save();

  // Subtle translucent curse wisps curling in front of Toyo Sensei so he sits inside the curse.
  if (curseRatio > 0.05) {
    const count = mode === 'flight' ? (curseRatio >= 0.6 ? 4 : 2) : 3;
    const baseY = mode === 'standby' ? py - 76 * scale : mode === 'ground' ? py - 42 * scale : py + 4 * scale;
    const speed = Math.max(8, Math.hypot(vx, vy));
    const dirX = mode === 'flight' ? vx / speed : 0;
    for (let i = 0; i < count; i++) {
      const life = reduced ? (i / count) : ((now * (mode === 'flight' ? 0.0018 : 0.00075) + i * 0.41) % 1);
      const side = i % 2 === 0 ? 1 : -1;
      const wx = px + (mode === 'flight'
        ? -dirX * (life * 64 - 18) * scale + Math.sin(now * 0.007 + i * 2.4) * 10 * scale
        : side * (26 + Math.sin(now * 0.003 + i * 2.2) * 14) * scale);
      const wy = baseY + (mode === 'flight'
        ? side * (16 + Math.cos(now * 0.006 + i * 1.7) * 14) * scale
        : (28 - life * 115) * scale);
      const rad = (7 + (1 - life) * 9) * scale * (0.6 + 0.4 * curseRatio);
      const alpha = Math.sin(life * Math.PI) * 0.36 * curseRatio;
      const grad = context.createRadialGradient(wx, wy, 0, wx, wy, rad);
      grad.addColorStop(0, i % 2 === 0 ? `rgba(190, 96, 255, ${alpha.toFixed(3)})` : `rgba(104, 224, 255, ${(alpha * 0.85).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(92, 24, 172, 0)');
      context.fillStyle = grad;
      context.beginPath();
      context.arc(wx, wy, rad, 0, Math.PI * 2);
      context.fill();
    }
  }

  // Purification sparkle burst whenever a bonus quiz reduces the curse (and extra bright at 0%).
  const burstAge = now - purifyBurstAt;
  if (burstAge >= 0 && burstAge < 700) {
    const t = burstAge / 700;
    const isFinal = displayCurse <= 1;
    const ringR = (26 + t * (isFinal ? 135 : 85)) * scale;
    const centerY = mode === 'flight' ? py - 6 * scale : py - 70 * scale;
    context.strokeStyle = isFinal
      ? `rgba(255, 236, 148, ${((1 - t) * 0.85).toFixed(3)})`
      : `rgba(255, 198, 242, ${((1 - t) * 0.72).toFixed(3)})`;
    context.lineWidth = (isFinal ? 5 : 3) * (1 - t * 0.6);
    context.beginPath();
    context.arc(px, centerY, ringR, 0, Math.PI * 2);
    context.stroke();

    const sparks = isFinal ? 12 : 7;
    for (let i = 0; i < sparks; i++) {
      const ang = (i / sparks) * Math.PI * 2 + t * 1.4;
      const sx = px + Math.cos(ang) * ringR * 0.95;
      const sy = centerY + Math.sin(ang) * ringR * 0.95;
      context.fillStyle = i % 2 === 0
        ? `rgba(255, 244, 170, ${(1 - t).toFixed(3)})`
        : `rgba(255, 186, 224, ${(1 - t).toFixed(3)})`;
      context.beginPath();
      context.arc(sx, sy, (isFinal ? 4.5 : 3.2) * scale * (1 - t * 0.4), 0, Math.PI * 2);
      context.fill();
    }
  }

  // Clean golden wind glints when flying completely purified (curse === 0%).
  if (mode === 'flight' && curseRatio <= 0.01 && !reduced && vx > 4) {
    for (let i = 0; i < 4; i++) {
      const life = ((now * 0.0016 + i * 0.25) % 1);
      const sx = px - (22 + life * 92) * scale;
      const sy = py + (((i % 2 === 0 ? -1 : 1) * (14 + i * 8)) + Math.sin(now * 0.008 + i) * 6) * scale;
      context.fillStyle = `rgba(255, 244, 178, ${(Math.sin(life * Math.PI) * 0.72).toFixed(3)})`;
      context.beginPath();
      context.arc(sx, sy, (2.2 + (1 - life) * 2.4) * scale, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

const cleanFlightLoop = [0, 1, 2, 3, 4, 3, 2, 1];

function drawWorldSprites(camera: number) {
  const canvas = document.querySelector<HTMLCanvasElement>('#world-sprites');
  const world = canvas?.parentElement;
  if (!canvas || !world) return;
  const width = world.clientWidth;
  const height = world.clientHeight;
  // The game column is capped at 520px even on wide phones and tablets.
  // Project the camera, fighters, aim line and encounters in canvas pixels.
  worldPixelsPerMeter = width / (2 * launchPosition);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const yAlt = phase === 'FLYING' ? (engine?.state.y ?? 0) : 0;
  const skyOpacity = Math.max(0, Math.min(1, (yAlt - skyFadeStartY) / skyFadeRangeY));
  const highAltitude = skyOpacity >= 0.7;
  const stage=stageAt(engine?.state.distance ?? 0);
  if (world.dataset.stage!==String(stage)) {
    world.dataset.stage=String(stage);
    world.style.setProperty('--sky-art','url("'+stageSkies[stage]+'")');
    world.style.setProperty('--ground-art','url("'+stageBackdrops[stage]+'")');
    const status = root.querySelector<HTMLElement>('.flight-status');
    if (phase==='FLYING' && status) status.textContent=stageName(stage);
  }
  world.classList.toggle('high-altitude', highAltitude);
  world.classList.toggle('cannon-behind', Boolean(cannonVisual && (phase === 'CANNON_SETUP' || phase === 'BONUS' || (phase === 'CANNON_RESULT' && cannonVisual.compositeTeacher))));
  // Scroll each stage's ground backdrop through exactly 3 full tile loops across its distance span.
  const tileWidth = height * 1.05 * groundBgAspect;
  const stageStart = stages[stage]!.at;
  const stageSpan = stage + 1 < stages.length ? stages[stage + 1]!.at - stageStart : 150;
  const stageScrollPx = Math.max(0, (camera - stageStart) / stageSpan) * stageBackgroundLoops * tileWidth;
  world.style.backgroundPositionX = `calc(50% - ${width * 0.28 + stageScrollPx}px)`;
  const skyBackdrop = world.querySelector<HTMLElement>('#sky-backdrop');
  if (skyBackdrop) {
    skyBackdrop.style.opacity = skyOpacity.toFixed(3);
    const panY = Math.max(0, Math.min(100, 100 - ((yAlt - skyFadeStartY) / 65) * 100));
    skyBackdrop.style.backgroundPositionY = `${panY.toFixed(1)}%`;
  }
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, width, height);
  const baseline = height * groundRatio;
  const unit = worldSpriteScale(world);
  if (skyOpacity > 0.1) drawWindStreaks(context, width, height, skyOpacity);
  if (phase === 'FLYING') drawSky(context, camera, baseline, unit);
  if (stage === 2) drawWaveStageBridge(context, baseline, width, height, camera * worldPixelsPerMeter, 1 - skyOpacity);
  else if (stage === 7) drawSageCloudPath(context, baseline, width, camera * worldPixelsPerMeter, 1 - skyOpacity);
  const line = world.querySelector<HTMLElement>('.aim-trajectory');
  if (line) {
    const originX = launchPosition * worldPixelsPerMeter;
    const originY = baseline - 113 * unit;
    line.style.left = `${originX}px`;
    line.style.top = `${originY}px`;
    line.style.width = `${Math.max(0, Math.min(width - originX - 18, originY - 16, 300))}px`;
  }
  const showFlightTeacher = Boolean(teacherFlight && phase !== 'LAUNCH_ANIMATION' && (!cannonVisual || phase === 'FLYING'));
  const sprites = [...worldCharacters].filter(sprite => sprite !== teacherFlight || showFlightTeacher);
  if (teacherFlight && showFlightTeacher && !sprites.includes(teacherFlight)) sprites.push(teacherFlight);
  if (cannonTeacher && phase === 'CANNON_SETUP') sprites.push(cannonTeacher);
  if (groundCharacter && !cannonVisual && skyOpacity < 0.75) sprites.push(groundCharacter);
  const now = gameNow();
  updateCurseVisualState(now);
  const curseRatio = Math.max(0, Math.min(1, displayCurse / C.curseStart));
  const vx = engine?.state.vx ?? 0;
  const vy = engine?.state.vy ?? 0;

  sprites.forEach(character => {
    const isTeacherFlight = character === teacherFlight;
    const isTeacherStandby = character.character === 'toyo-sensei' && character.motion === 'cursed-standby';
    const elapsed = Math.max(0, now - character.startedAt);
    const landingElapsed = Math.max(0, now - (character.landingStartedAt ?? now));
    const grounded = Boolean(isTeacherFlight && engine?.state.grounded);
    const justHitLaunch = Boolean(isTeacherFlight && phase === 'FLYING' && elapsed < 160 && character.hit);
    const justBounced = Boolean(isTeacherFlight && phase === 'FLYING' && !grounded && now - lastBounceAt < 170 && character.landing);
    let activeAsset: MotionAsset = { clip: character.clip, image: character.image };
    let isGroundPose = !isTeacherFlight || grounded || justHitLaunch || justBounced;
    if (isTeacherFlight) {
      if (grounded) {
        if ((engine?.state.vx ?? 0) > 1.5 && character.roll1 && character.roll2) {
          activeAsset = Math.floor(landingElapsed / 130) % 2 === 0 ? character.roll1 : character.roll2;
        } else if (character.seated) {
          activeAsset = character.seated;
        } else if (character.landing) {
          activeAsset = character.landing;
        }
      } else if (justHitLaunch && character.hit) {
        activeAsset = character.hit;
      } else if (justBounced && character.landing) {
        activeAsset = character.landing;
      }
    }
    const { clip, image } = activeAsset;
    const animationFrame = Math.floor(elapsed / character.frameMs);
    const ready = character.character === 'amaterasu' && character.motion === 'battle-ready';
    const standbyAgony = isTeacherStandby && isStandbyAgony(now);
    let index: number;
    if (ready) {
      index = reduceMovement.matches ? 0 : [0,1,2,1][Math.floor(now/320)%4]!;
    } else if (isTeacherStandby) {
      index = standbyAgony ? Math.min(2, clip.frames.length - 1) : 0;
    } else if (justBounced) {
      index = Math.min(clip.frames.length - 1, 1);
    } else if (grounded) {
      index = Math.min(clip.frames.length - 1, Math.floor(landingElapsed / 320));
    } else if (isTeacherFlight && !isGroundPose) {
      index = reduceMovement.matches ? 2 : cleanFlightLoop[Math.floor(flightAnimPhase) % cleanFlightLoop.length]!;
    } else if (character.loop === false) {
      index = Math.min(clip.frames.length - 1, animationFrame);
    } else {
      index = animationFrame % clip.frames.length;
    }
    const frame = clip.frames[index];
    if (!frame) return;
    // Match the standing figure's height across standby, uppercut, and flight.
    const baseScale = unit;
    const scale = baseScale * (character.motion === 'uppercut' ? 238 / 205
      : isTeacherStandby ? 225 / 185
      : isTeacherFlight && !isGroundPose ? 1.12
      : 1);
    let px = (character.worldX - camera) * worldPixelsPerMeter;
    if (character.motion === 'battle-ready' || character.motion === 'uppercut') {
      // Match the ready pose to the launch stance on narrow screens.
      px = Math.max(px, 112 * baseScale - camera * worldPixelsPerMeter);
    }
    if (character.motion === 'uppercut' && !character.loop) {
      const progress = Math.min(1, elapsed / (contactFrame * character.frameMs));
      const step = Math.max(0, launchPosition * worldPixelsPerMeter - Math.max(character.worldX * worldPixelsPerMeter,112 * baseScale) - 86 * scale);
      px += step * progress * progress * (3 - 2 * progress);
    }
    // Keep the feet pinned while the torso breathes and shivers nervously under the curse.
    const breathing = isTeacherStandby && !reduceMovement.matches;
    const breathAmp = standbyAgony ? 0.015 : 0.011;
    const verticalScale = breathing ? scale * (1 + breathAmp * Math.sin(now * Math.PI / (standbyAgony ? 1100 : 1850))) : scale;
    let shiverX = 0;
    if (isTeacherStandby && !reduceMovement.matches) {
      const dollExpr = cursedDollExpression(now, 'standby', curseRatio);
      const tremorStrength = phase === 'LAUNCH_ANIMATION' ? 3.2 : standbyAgony ? 2.1 : dollExpr === 2 ? 1.8 : dollExpr === 1 ? 0.9 : 0.35;
      shiverX = Math.sin(now * 0.052) * tremorStrength * scale;
    }
    const rawPy = baseline - character.worldY * verticalPixelsPerMeter(height);
    // Correct known transparent foot padding so feet/wheels sit firmly on the road.
    const footPadPx = character.character === 'zora' && character.motion === 'scooter-attack' ? 18
      : character.character === 'zora' && character.motion === 'battle-ready' ? 10
      : character.character === 'amaterasu' && character.motion === 'uppercut' ? 3 : 0;
    const rollBob = grounded && (engine?.state.vx ?? 0) > 1.5 && !reduceMovement.matches
      ? Math.abs(Math.sin(landingElapsed * 0.015)) * 5 * scale
      : 0;
    // Project altitude from the feet. Flight origins are at the centre of
    // the artwork, while the roll and the idle pose are anchored at the feet.
    const topHeadroom = (frame.originY + (curseRatio > 0.05 ? 48 : 6)) * scale + 4;
    const py = isTeacherFlight && !isGroundPose
      ? Math.max(topHeadroom, rawPy - (frame.h - frame.originY) * scale)
      : rawPy + footPadPx * scale - rollBob;
    if (character.character === 'amaterasu') {
      drawPowerAura(context, px, baseline, baseScale, now);
    }

    // Separated Curse Layer (back aura + standalone Cursed Japanese Doll) behind Toyo Sensei.
    const teacherCurseMode: 'standby' | 'flight' | 'ground' | null = isTeacherStandby
      ? 'standby'
      : isTeacherFlight
        ? (isGroundPose ? 'ground' : 'flight')
        : null;
    if (teacherCurseMode) {
      drawCursedAuraBack(context, px, py, scale, now, curseRatio, teacherCurseMode, vx, vy);
      drawCursedDoll(context, px, py, scale, now, curseRatio, teacherCurseMode, vx, vy);
    }

    if (character === groundCharacter && skyOpacity > 0.15) {
      context.globalAlpha = Math.max(0, 1 - skyOpacity * 1.4);
    }

    const drawX = px + shiverX;
    if (isTeacherFlight && !isGroundPose && Math.abs(displayPitch) > 0.005) {
      context.save();
      context.translate(drawX, py);
      context.rotate(displayPitch);
      context.drawImage(image, frame.x, frame.y, frame.w, frame.h, -frame.originX * scale, -frame.originY * scale, frame.w * scale, frame.h * scale);
      context.restore();
    } else {
      context.drawImage(image, frame.x, frame.y, frame.w, frame.h, drawX - (character.motion === 'battle-ready' ? 100 : frame.originX) * scale, py - frame.originY * verticalScale, frame.w * scale, frame.h * verticalScale);
      // Smoothly pulse glowing violet cursed eyes over the drained standby pose with zero pose jump.
      if (isTeacherStandby && !standbyAgony && clip.frames[1] && curseRatio > 0.05) {
        const glowFrame = clip.frames[1];
        const eyePulse = reduceMovement.matches ? 0.65 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.0036));
        context.save();
        context.globalAlpha = eyePulse * Math.min(1, curseRatio + 0.15);
        context.drawImage(image, glowFrame.x, glowFrame.y, glowFrame.w, glowFrame.h, drawX - glowFrame.originX * scale, py - glowFrame.originY * verticalScale, glowFrame.w * scale, glowFrame.h * verticalScale);
        context.restore();
      }
    }
    context.globalAlpha = 1;

    if (teacherCurseMode) {
      drawCursedAuraFront(context, px, py, scale, now, curseRatio, teacherCurseMode, vx, vy);
    }

    if (phase === 'CHARGING' || phase === 'AIMING') {
      const name = ready
        ? tr('Amaterasu','アマテラス','Amaterasu','天照','아마테라스')
        : tr('Toyo Sensei','トヨ先生','Profe Toyo','老师','토요 선생님');
      context.save();
      context.font = 'bold 12px system-ui';
      context.textAlign = 'center';
      context.lineWidth = 4;
      context.strokeStyle = '#21162d';
      context.fillStyle = '#fff4cd';
      const top = ready
        ? Math.max(48, baseline - 248 * baseScale - 7)
        : Math.max(22, baseline - 332 * baseScale - 7);
      context.strokeText(name,px,top);
      context.fillText(name,px,top);
      context.restore();
      if (ready) {
        drawAmaterasuPowerGauge(context, px, top, width, baseScale, now);
      }
    }
  });
}

function worldSpriteScale(world: HTMLElement) {
  return Math.min(0.54, (world.clientHeight * 0.38) / 256, (world.clientWidth * 0.68) / 660);
}

function prepareCannonApproach() {
  if (!engine || phase !== 'FLYING') return;
  const target = engine.nextTarget();
  const targetWorldX = launchPosition + target;
  if (cannonVisual && (engine.nextTargetKind() !== 'cannon' || cannonVisual.worldX !== targetWorldX)) cannonVisual = null;
  if (target !== cannonApproachTarget) {
    cannonApproachTarget = target;
    cannonApproachFailed = false;
  }
  if (engine.nextTargetKind() !== 'cannon' || cannonVisual || cannonApproachLoading || cannonApproachFailed) return;
  if (target - engine.state.x > 30) return;
  cannonApproachLoading = true;
  void loadCannonClips().then(clips => {
    cannonApproachLoading = false;
    if (phase !== 'FLYING' || !engine || engine.nextTargetKind() !== 'cannon' || engine.nextTarget() !== target) return;
    cannonVisual = { id: 'cannon-standby', clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: targetWorldX };
    renderWorld();
  }).catch(() => {
    cannonApproachLoading = false;
    cannonApproachFailed = true;
  });
}

function prepareGroundApproach() {
  if (!engine || phase !== 'FLYING') return;
  const target = engine.nextTarget();
  const targetWorldX = launchPosition + target;
  const targetKind = engine.nextTargetKind();
  if (groundCharacter && (groundCharacter.worldX !== targetWorldX || targetKind !== groundEncounterType)) groundCharacter = null;
  if (target !== groundApproachTarget) {
    groundApproachTarget = target;
    groundApproachFailedTarget = Infinity;
  }
  if ((targetKind !== 'zora' && targetKind !== 'jelrinne') || groundCharacter || groundApproachLoading || groundApproachFailedTarget === target || target - engine.state.x > 30) return;
  groundApproachLoading = true;
  groundEncounterType = targetKind;
  const character = groundEncounterType === 'zora' ? 'zora' : 'jelrinne';
  const motion = groundEncounterType === 'zora' ? 'battle-ready' : 'stand-right';
  void loadWorldMotion(character, motion).then(asset => {
    groundApproachLoading = false;
    if (phase !== 'FLYING' || !engine || engine.nextTargetKind() !== targetKind || engine.nextTarget() !== target) return;
    groundCharacter = makeWorldCharacter(character, motion, asset, targetWorldX, 0, 140);
    renderWorld();
  }).catch(() => { groundApproachLoading = false; groundApproachFailedTarget = target; });
}

async function loadCannonClips() {
  if (cannonClips) return cannonClips;
  if (!cannonLoad) {
    cannonLoad = (async () => {
      const catalogClips = motionClips['yuri-momoka'];
      const ids = ['cannon-standby', 'cannon-loaded', 'cannon-teacher-launch', 'cannon-teacher-misfire'];
      if (!catalogClips || ids.some(id => !catalogClips[id])) {
        throw new Error('Yuri and Momoka cannon motions are missing from the catalog');
      }
      const clips = Object.fromEntries(ids.map(id => [id, catalogClips[id]!])) as Record<string, MotionClip>;
      await Promise.all(ids.map(id => new Promise<void>((resolve, reject) => {
        const clip = clips[id]!;
        const image = new Image();
        image.onload = () => {
          cannonImages.set(clip.image, image);
          resolve();
        };
        image.onerror = () => reject(new Error(`Could not load cannon motion: ${clip.image}`));
        image.src = cannonImageUrls[id]!;
      })));
      cannonClips = clips;
      return clips;
    })();
  }
  return cannonLoad;
}

function drawCannonFrame(visual: CannonVisual) {
  const canvas = document.querySelector<HTMLCanvasElement>('#pair-scene');
  const frame = visual.clip.frames[visual.frameIndex];
  if (!canvas || !frame) return;
  const world = canvas.parentElement!;
  const baseScale = worldSpriteScale(world);
  // Normalize cannon-teacher-misfire (445x444, body width 429) to match standby/loaded (body width 378).
  const scale = visual.id === 'cannon-teacher-misfire' ? baseScale * (378 / 429) : baseScale;
  const footShiftPx = visual.id === 'cannon-teacher-launch'
    ? (visual.frameIndex >= 4 ? 24 : 0)
    : visual.id === 'cannon-teacher-misfire'
    ? (visual.frameIndex <= 3 ? 10 : visual.frameIndex === 4 ? 4 : -3)
    : 0;
  canvas.width = frame.w;
  canvas.height = frame.h;
  canvas.style.width = `${frame.w * scale}px`;
  canvas.style.height = `${frame.h * scale}px`;
  const camera = engine ? cameraForFlight(engine.state.x) : 0;
  const anchorWorldX = visual.worldX ?? (launchPosition + (engine?.state.x ?? 0));
  const anchorX = (anchorWorldX - camera) * worldPixelsPerMeter;
  canvas.style.left = `${anchorX - frame.originX * scale}px`;
  canvas.style.bottom = `calc(${groundBottomPct}% - ${(frame.h - frame.originY + footShiftPx) * scale}px)`;
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = cannonImages.get(visual.clip.image);
  if (!image) return;
  context.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
}

async function openEncounter(targetKind: TargetKind | null = contactedTargetKind) {
  cancelAnimationFrame(raf);
  phase = 'BONUS';
  contactedTargetKind = null;
  current = deck.next();
  answered = false;
  selectedChoiceId = null;
  feedback = '';
  // End the swing when the camera reaches the first encounter.
  worldCharacters = [];
  if (targetKind === 'cannon') {
    phase = 'CANNON_SETUP';
    answered = true;
    try {
      const [clips, teacher] = await Promise.all([
        loadCannonClips(),
        loadWorldMotion('toyo-sensei', 'cursed-standby'),
      ]);
      await waitForResume();
      if (phase !== 'CANNON_SETUP') return;
      const anchorX = encounterWorldX ?? (launchPosition + engine!.state.x);
      cannonTeacher = makeWorldCharacter('toyo-sensei', 'cursed-standby', teacher, anchorX, 1.2, 180);
      cannonVisual = { id: 'cannon-standby', clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: anchorX };
      renderWorld();
      tickCannonStandby(clips['cannon-standby']!);
      later(() => {
        if (phase !== 'CANNON_SETUP') return;
        phase = 'BONUS';
        // The loaded cannon strip already includes the teacher.
        cannonTeacher = null;
        answered = false;
        bonusEnd = gameNow() + bonusDurationMs();
        cannonVisual = { id: 'cannon-loaded', clip: clips['cannon-loaded']!, frameIndex: 0, compositeTeacher: true, worldX: anchorX };
        renderTwinBonus();
        later(tickTwinBonus, 250);
      }, 900);
    } catch {
      await waitForResume();
      if (phase !== 'CANNON_SETUP') return;
      cannonLoad = null;
      cannonTeacher = null;
      answered = false;
      bonusEnd = gameNow() + bonusDurationMs();
      groundEncounterType = 'zora';
      openZoraBonus(tr('Twins bonus','双子ボーナス','Extra de las gemelas','双子奖励','쌍둥이 보너스'));
    }
    return;
  }
  bonusEnd = gameNow() + bonusDurationMs();
  groundEncounterType = targetKind === 'jelrinne' ? 'jelrinne' : 'zora';
  openZoraBonus(groundEncounterType === 'zora' ? tr("Zora bonus","ゾラのボーナス","Extra de Zora","佐拉奖励","조라 보너스") : tr("Jelrinne bonus","ジェリンネのボーナス","Extra de Jelrinne","杰琳奈奖励","제린네 보너스"));
}

function openZoraBonus(title: string) {
  cannonVisual = null;
  cannonTeacher = null;
  phase = 'ZORA_BONUS';
  renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
}

function renderTwinBonus() {
  const status = phase === 'CANNON_SETUP'
    ? tr("Cannon ready","大砲準備中","Cañón listo","大炮就绪","대포 준비")
    : `${tr("Time","残り","Tiempo","时间","시간")} ${Math.max(0, Math.ceil((bonusEnd - gameNow()) / 1000))}`;
  renderWorld(bonusQuestionMarkup(tr("Yuri & Momoka","優里と桃花","Yuri y Momoka","优里和桃花","유리와 모모카"), status, phase !== 'BONUS' || answered, 'pair-question', true));
  bindBonusAnswers(answerTwinQuestion);
}

function tickCannonStandby(clip: MotionClip) {
  if (phase !== 'CANNON_SETUP' || cannonVisual?.clip !== clip) return;
  later(() => {
    if (phase !== 'CANNON_SETUP' || cannonVisual?.clip !== clip) return;
    cannonVisual.frameIndex = (cannonVisual.frameIndex + 1) % clip.frames.length;
    renderWorld();
    tickCannonStandby(clip);
  }, 200);
}

function renderQuestionOverlay(title: string, answer: (id: string) => void, tick: () => void) {
  renderWorld(bonusQuestionMarkup(title, feedback || `${tr("Time","残り","Tiempo","时间","시간")} ${Math.max(0, Math.ceil((bonusEnd - gameNow()) / 1000))}`, answered));
  bindBonusAnswers(answer);
  if (!answered) later(tick, 200);
}

function bonusQuestionMarkup(title: string, status: string, disabled: boolean, className = 'overlay', statusBeforeChoices = false) {
  const timerMarkup = (phase === 'BONUS' || phase === 'ZORA_BONUS') && !answered
    ? quizTimerStrip(Math.max(0, bonusEnd - gameNow()), bonusDurationMs(), 3)
    : '';
  const statusMarkup = `<p class="feedback">${feedback || status}</p>`;
  const choicesMarkup = `<div class="choices">${current!.choices.map(choice => `<button lang="ja" class="choice ${answerChoiceClass(choice.id)}" data-id="${choice.id}" ${disabled ? 'disabled' : ''}>${choice.text}</button>`).join('')}</div>`;
  const explanation = answered && current!.explanation ? `<p class="answer-explanation" lang="ja">${current!.explanation}</p>` : '';
  return `<section class="${className}">${timerMarkup}<h2>${title}</h2><p class="question-prompt" lang="ja">${current!.prompt}</p>${statusBeforeChoices ? statusMarkup : ''}${choicesMarkup}${statusBeforeChoices ? '' : statusMarkup}${explanation}</section>`;
}

function answerChoiceClass(choiceId: string) {
  if (!answered) return '';
  if (choiceId === current?.correctChoiceId) return 'answer-correct';
  return choiceId === selectedChoiceId ? 'answer-wrong' : '';
}

function bindBonusAnswers(answer: (id: string) => void) {
  document.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(button => {
    button.onclick = () => answer(button.dataset.id!);
  });
}

function answerText() {
  return current!.choices.find(choice => choice.id === current!.correctChoiceId)!.text;
}

function tickTwinBonus() {
  if (phase !== 'BONUS' || answered) return;
  if (gameNow() >= bonusEnd) {
    answerTwinQuestion('');
    return;
  }
  const visual = cannonVisual;
  if (visual && visual.clip === cannonClips?.['cannon-loaded']) {
    visual.frameIndex = (visual.frameIndex + 1) % visual.clip.frames.length;
  }
  if (visual) drawCannonFrame(visual);
  refreshBonusScene();
  later(tickTwinBonus, 250);
}

function answerTwinQuestion(id: string) {
  if (phase !== 'BONUS' || answered) return;
  if (gameNow() >= bonusEnd) id = '';
  answered = true;
  selectedChoiceId = id || null;
  study.add(current!,id);
  bonusTotal++;
  const right = id === current!.correctChoiceId;
  lastBonusCorrect = right;
  if (right) {
    playSe('correct');
    bonusCorrect++;
    engine!.boost(true);
    feedback = `${labels.correct()} · ${answerText()} · ${tr("Cannon launch!","大砲発射！","¡Disparo!","发射！","대포 발사!")}`;
  } else {
    playSe('hit');
    engine!.misfire();
    feedback = `${id ? labels.wrong() : labels.timeUp()} · ${labels.correct()}: ${answerText()} · ${tr("Misfire","不発","Fallo","哑火","불발")}`;
  }
  playCannonResult(right ? 'cannon-teacher-launch' : 'cannon-teacher-misfire');
}

async function playCannonResult(id: 'cannon-teacher-launch' | 'cannon-teacher-misfire') {
  const clips = await loadCannonClips();
  await waitForResume();
  if (phase !== 'BONUS') return;
  const clip = clips[id]!;
  const anchorX = encounterWorldX ?? (launchPosition + engine!.state.x);
  cannonTeacher = null;
  cannonVisual = { id, clip, frameIndex: 0, compositeTeacher: true, worldX: anchorX };
  phase = 'CANNON_RESULT';
  if (lastBonusCorrect) playSe('jump');
  renderWorld();
  const frameMs = 100;
  const animate = (frameIndex: number) => {
    if (phase !== 'CANNON_RESULT') return;
    if (frameIndex >= clip.frames.length) {
      renderWorld(bonusQuestionMarkup(tr("Yuri & Momoka","優里と桃花","Yuri y Momoka","优里和桃花","유리와 모모카"), feedback, true, 'pair-question', true));
      later(resumeFlight, bonusResumeDelayMs(lastBonusCorrect));
      return;
    }
    cannonVisual = { id, clip, frameIndex, compositeTeacher: true, worldX: anchorX };
    renderWorld();
    later(() => animate(frameIndex + 1), frameMs);
  };
  animate(0);
}

function refreshBonusScene() {
  const remMs = Math.max(0, bonusEnd - gameNow());
  const clock = root.querySelector<HTMLElement>('.feedback');
  const nextText = `${tr("Time","残り","Tiempo","时间","시간")} ${Math.max(0, Math.ceil(remMs / 1000))}`;
  if (clock && clock.textContent !== nextText) clock.textContent = nextText;
  updateStageClock(remMs, bonusDurationMs(), 3);
  if (engine) drawWorldSprites(cameraForFlight(engine.state.x));
}

function tickZoraBonus() {
  if (phase !== 'ZORA_BONUS' || answered) return;
  const title = groundEncounterType === 'zora' ? tr("Zora bonus","ゾラのボーナス","Extra de Zora","佐拉奖励","조라 보너스") : tr("Jelrinne bonus","ジェリンネのボーナス","Extra de Jelrinne","杰琳奈奖励","제린네 보너스");
  if (gameNow() >= bonusEnd) {
    playSe('hit');
    study.add(current!);
    bonusTotal++;
    lastBonusCorrect = false;
    answered = true;
    selectedChoiceId = null;
    feedback = `${labels.timeUp()} · ${labels.correct()}: ${answerText()}`;
    renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
    later(resumeFlight, feedbackReadDurationMs());
  } else {
    refreshBonusScene();
    later(tickZoraBonus, 200);
  }
}

function bonusAnswer(id: string) {
  if (phase !== 'ZORA_BONUS' || answered || gameNow() > bonusEnd) return;
  answered = true;
  selectedChoiceId = id;
  study.add(current!,id);
  bonusTotal++;
  const right = id === current!.correctChoiceId;
  lastBonusCorrect = right;
  if (right) {
    playSe('correct');
    bonusCorrect++;
    engine!.boost();
    feedback = `${labels.correct()} · ${answerText()} · ${tr("Bonus boost!","追加ブースト！","¡Impulso extra!","额外加速！","추가 가속!")}`;
  } else {
    playSe('hit');
    feedback = `${labels.wrong()} · ${labels.correct()}: ${answerText()} · ${tr("Boost failed","加速失敗","Sin impulso","加速失败","가속 실패")}`;
  }
  const title = groundEncounterType === 'zora' ? tr("Zora bonus","ゾラのボーナス","Extra de Zora","佐拉奖励","조라 보너스") : tr("Jelrinne bonus","ジェリンネのボーナス","Extra de Jelrinne","杰琳奈奖励","제린네 보너스");
  renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
  if (right) void playGroundAttack();
  else later(resumeFlight, feedbackReadDurationMs());
}

async function playGroundAttack() {
  const character = groundEncounterType === 'zora' ? 'zora' : 'jelrinne';
  const motion = groundEncounterType === 'zora' ? 'scooter-attack' : 'dark-impact';
  try {
    const asset = await loadWorldMotion(character, motion);
    await waitForResume();
    if (phase !== 'ZORA_BONUS') return;
    playSe('jump');
    // Position the attacker on Toyo Sensei's left so right-facing attacks strike him rightward.
    const attackX = launchPosition + engine!.state.x - 1.8;
    const frameMs = 90;
    groundCharacter = makeWorldCharacter(character, motion, asset, attackX, 0, frameMs, false);
    const title = groundEncounterType === 'zora' ? tr("Zora bonus","ゾラのボーナス","Extra de Zora","佐拉奖励","조라 보너스") : tr("Jelrinne bonus","ジェリンネのボーナス","Extra de Jelrinne","杰琳奈奖励","제린네 보너스");
    const status = `${bonusQuestionMarkup(title, feedback, true)}<p class="attack-feedback">${groundEncounterType === 'zora' ? 'Zora' : 'Jelrinne'} · ${tr('Bonus boost!','追加加速！','¡Impulso extra!','额外加速！','추가 가속!')}</p>`;
    const animate = () => {
      if (phase !== 'ZORA_BONUS' || !groundCharacter) return;
      const frame = Math.floor((gameNow() - groundCharacter.startedAt) / frameMs);
      renderWorld(status);
      if (frame < asset.clip.frames.length - 1) later(animate, Math.min(50, frameMs));
      else later(resumeFlight, bonusResumeDelayMs(true));
    };
    animate();
  } catch {
    await waitForResume();
    if (phase !== 'ZORA_BONUS') return;
    later(resumeFlight, C.bonusResultMs);
  }
}

function resumeFlight() {
  if (!engine || phase === 'MENU' || phase === 'RESULT') return;
  cannonVisual = null;
  cannonTeacher = null;
  groundCharacter = null;
  phase = 'FLYING';
  last = gameNow();
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function result(showDetails = false) {
  clearTimers();
  playSe('land');
  phase = 'RESULT';
  const state = engine!.state;
  const bestKey = 'kami.cursed-home-run.v1.best.' + selectedLevel;
  const stored = storage.get(bestKey) ?? (selectedLevel === 'N5' ? storage.get('kami.cursed-home-run.v1.best') : null);
  const best = Math.max(Number(stored || 0), state.distance);
  storage.set(bestKey, String(best));
  root.innerHTML = `<main class="result-screen"><section class="result-card">${languagePicker()}<canvas id="result-character" class="result-character" aria-label="${homeName()}"></canvas><p class="result-kicker">${state.fullyPurified ? tr("Curse lifted!","浄化成功！","¡Maldición rota!","净化成功！","정화 성공!") : tr("Flight complete!","飛行終了！","¡Vuelo terminado!","飞行结束！","비행 종료!")}</p><div class="distance-result"><span>${selectedLevel} · ${tr("Distance","飛距離","Distancia","距离","비거리")}</span><strong>${state.distance.toFixed(1)}<small>m</small></strong></div><div class="result-stats"><b>${tr("Best","自己ベスト","Récord","最佳","최고")} (${selectedLevel}) ${best.toFixed(1)}m</b><b>${tr("Purified","浄化率","Purificado","净化率","정화율")} ${100 - state.curse}%</b><b>${tr("Angle","角度","Ángulo","角度","각도")} ${launchAngle}°</b></div><p class="result-detail">${tr("Charge","チャージ","Carga","蓄力","충전")} ${correct}/${total} · ${tr("Bonus","ボーナス","Extra","奖励","보너스")} ${bonusCorrect}/${bonusTotal} · ${tr("Max combo","最大コンボ","Combo máximo","最高连击","최대 콤보")} ${maxCombo}</p>${study.resultTools()}<div class="study-actions"><button id="again">${labels.again()}</button><button id="back">${labels.menu()}</button></div></section></main>`;
  document.querySelector<HTMLButtonElement>('#again')!.onclick = () => { playSe('click'); countdown(); };
  document.querySelector<HTMLButtonElement>('#back')!.onclick = () => { playSe('click'); menu(); };
  let languageChangedFromCard = false;
  bindLanguage(() => result(!languageChangedFromCard));
  study.bindResult(`${homeName()} · ${selectedLevel}\n${state.distance.toFixed(1)}m · ${labels.accuracy()} ${Math.round((correct+bonusCorrect)*100/Math.max(1,total+bonusTotal))}%`);
  void drawResultCharacter();
  root.querySelectorAll<HTMLElement>('.share-achievement, .share-links, #share-status').forEach(element => { element.remove(); });
  window.KamiGameResults?.mount(root.querySelector<HTMLElement>('.result-screen')!, {
    gameId: 'cursed-home-run',
    gameName: homeName(),
    backgroundAsset: daytime,
    gameUrl: location.href.split(/[?#]/)[0]!,
    language: document.documentElement.lang,
    characterAsset: [
      { src: new URL('../../../asset/charactor/toyo-sensei/motions/cursed-standby.webp', import.meta.url).href, frameWidth: 200, frameHeight: 256, stripWhiteBg: false },
    ],
    primaryMetric: { label: tr('Distance', '飛距離', 'Distancia', '距离', '비거리'), value: `${state.distance.toFixed(1)}m` },
    secondaryMetrics: [
      { label: tr('Purified', '浄化率', 'Purificado', '净化率', '정화율'), value: `${100 - state.curse}%` },
      { label: tr('Max combo', '最大コンボ', 'Combo máximo', '最高连击', '최대 콤보'), value: maxCombo },
      { label: tr('Best', '自己ベスト', 'Récord', '最佳', '최고'), value: `${best.toFixed(1)}m` },
    ],
    achievementMessage: state.fullyPurified
      ? tr('Curse lifted!', '浄化成功！', '¡Maldición rota!', '净化成功！', '정화 성공!')
      : tr('Flight complete!', '飛行終了！', '¡Vuelo terminado!', '飞行结束！', '비행 종료!'),
    retryButton: root.querySelector<HTMLButtonElement>('#again')!,
    titleButton: root.querySelector<HTMLButtonElement>('#back')!,
    showDetails,
    onLanguageChange: (code: string) => {
      languageChangedFromCard = true;
      root.querySelector<HTMLButtonElement>(`[data-locale="${code}"]`)?.click();
    },
  });
}

async function drawResultCharacter() {
  try {
    const state = engine?.state;
    const motion = state?.fullyPurified ? 'finish-3' : (state?.curse ?? 100) <= 50 ? 'finish-2' : 'finish-1';
    const { clip, image } = await loadWorldMotion('toyo-sensei', motion);
    if (phase !== 'RESULT') return;
    const canvas = document.querySelector<HTMLCanvasElement>('#result-character');
    const frame = clip.frames[0];
    const context = canvas?.getContext('2d');
    if (!canvas || !frame || !context) return;
    canvas.width = frame.w;
    canvas.height = frame.h;
    context.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
  } catch {
    // The result summary remains usable when an optional portrait asset fails to load.
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'FLYING') cancelAnimationFrame(raf);
  else if (!document.hidden && phase === 'FLYING' && !paused) {
    last = gameNow();
    raf = requestAnimationFrame(flightLoop);
  }
});

window.addEventListener('keydown', event => {
  if (event.repeat || paused) return;
  if (!answered && current && (phase === 'CHARGING' || phase === 'BONUS' || phase === 'ZORA_BONUS')) {
    const index = ['1', '2', '3', '4'].indexOf(event.key);
    const choice = index >= 0 ? current.choices[index] : null;
    if (choice) {
      if (phase === 'CHARGING') chargeAnswer(choice.id);
      else if (phase === 'BONUS') answerTwinQuestion(choice.id);
      else bonusAnswer(choice.id);
      return;
    }
  }
  if (phase === 'AIMING') {
    const slider = document.querySelector<HTMLInputElement>('#launch-angle');
    if (slider && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      const step = event.shiftKey ? 5 : 1;
      const next = Math.max(C.minAngleDeg, Math.min(C.maxAngleDeg, launchAngle + (event.key === 'ArrowRight' ? step : -step)));
      slider.value = String(next);
      slider.dispatchEvent(new Event('input'));
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && document.activeElement !== document.querySelector('#hud-exit')) {
      event.preventDefault();
      playSe('click');
      void launch(launchAngle);
      return;
    }
  }
  if ((event.key === 'Enter' || event.key === ' ') && document.activeElement === document.body) {
    if (phase === 'MENU' || phase === 'RESULT') {
      event.preventDefault();
      playSe('click');
      countdown();
    }
  }
});

menu();
