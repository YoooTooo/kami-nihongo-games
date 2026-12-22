import './style.css';
import { SeededRandom, safeStorage } from '@kami-nihongo/game-core';
import { N5_QUESTIONS, QuestionDeck, type Question } from '@kami-nihongo/quiz-engine';
import { HomeRunEngine } from './engine.js';
import { HOME_RUN_CONFIG as C } from './config.js';

type MotionFrame = { x: number; y: number; w: number; h: number; originX: number; originY: number };
type MotionClip = { image: string; frames: MotionFrame[] };
type CannonVisual = { clip: MotionClip; frameIndex: number; compositeTeacher: boolean; worldX: number | null };

const motionCatalogUrl = new URL('../../../asset/charactor/motions.json', import.meta.url).href;
const cannonImageUrls: Record<string, string> = {
  'cannon-standby': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-standby.webp', import.meta.url).href,
  'cannon-loaded': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-loaded.webp', import.meta.url).href,
  'cannon-teacher-launch': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-launch.webp', import.meta.url).href,
  'cannon-teacher-misfire': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-misfire.webp', import.meta.url).href,
};

const root = document.querySelector<HTMLDivElement>('#app')!;
const storage = safeStorage();
let deck = new QuestionDeck(N5_QUESTIONS);
let engine: HomeRunEngine | null = null;
let phase = 'MENU';
let chargeEnd = 0;
let bonusEnd = 0;
let current: Question | null = null;
let answered = false;
let correct = 0;
let total = 0;
let combo = 0;
let maxCombo = 0;
let bonusCorrect = 0;
let bonusTotal = 0;
let last = 0;
let accumulator = 0;
let raf = 0;
let feedback = '';
let cannonVisual: CannonVisual | null = null;
let cannonClips: Record<string, MotionClip> | null = null;
let cannonLoad: Promise<Record<string, MotionClip>> | null = null;
const cannonImages = new Map<string, HTMLImageElement>();
let cannonApproachLoading = false;
let cannonApproachFailed = false;
let worldPixelsPerMeter = 25;

function menu() {
  cancelAnimationFrame(raf);
  phase = 'MENU';
  cannonVisual = null;
  root.innerHTML = `<main class="screen"><section class="panel"><h1 class="title">CURSED HOME RUN</h1><p>Use Japanese knowledge to rescue and purify the cursed teacher.</p><button class="btn" id="start">START RESCUE</button><details><summary>HOW TO PLAY</summary><p>Answer for 60 seconds to charge power. During flight, answer Zora's and Yuri and Momoka's bonus questions to boost and remove the curse.</p></details><p><a href="../../index.html" style="color:#ffcf4d">AMATERASU RUNNER</a></p></section></main>`;
  document.querySelector<HTMLButtonElement>('#start')!.onclick = countdown;
}

function countdown() {
  phase = 'COUNTDOWN';
  let count = 3;
  const draw = () => {
    root.innerHTML = `<main class="screen"><section class="panel"><h1 class="title">${count || 'PURIFY!'}</h1></section></main>`;
    if (count--) setTimeout(draw, 700);
    else setTimeout(startCharge, 500);
  };
  draw();
}

function startCharge() {
  phase = 'CHARGING';
  deck = new QuestionDeck(N5_QUESTIONS, new SeededRandom(Date.now()));
  chargeEnd = performance.now() + C.chargeMs;
  correct = total = combo = maxCombo = bonusCorrect = bonusTotal = 0;
  cannonApproachLoading = false;
  cannonApproachFailed = false;
  cannonVisual = null;
  nextCharge();
  tickCharge();
}

function nextCharge() {
  current = deck.next();
  answered = false;
  feedback = '';
  renderCharge();
}

function renderCharge() {
  if (!current) return;
  const remaining = Math.max(0, Math.ceil((chargeEnd - performance.now()) / 1000));
  root.innerHTML = `<main class="screen"><section class="panel"><div class="stats"><b>TIME ${remaining}</b><b>ENERGY ${correct}</b><b>COMBO ${combo}</b></div><h2>${current.prompt}</h2><div class="choices">${current.choices.map(choice => `<button class="choice" data-id="${choice.id}" ${answered ? 'disabled' : ''}>${choice.text}</button>`).join('')}</div><p class="feedback">${feedback}</p></section></main>`;
  root.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(button => {
    button.onclick = () => chargeAnswer(button.dataset.id!);
  });
}

function chargeAnswer(id: string) {
  if (phase !== 'CHARGING' || answered || performance.now() > chargeEnd || !current) return;
  answered = true;
  total++;
  if (id === current.correctChoiceId) {
    correct++;
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    feedback = 'CORRECT! +1 ENERGY';
  } else {
    combo = 0;
    feedback = `MISS · ${current.choices.find(choice => choice.id === current!.correctChoiceId)!.text}`;
  }
  renderCharge();
  setTimeout(() => phase === 'CHARGING' && nextCharge(), C.feedbackMs);
}

function tickCharge() {
  if (phase !== 'CHARGING') return;
  if (performance.now() >= chargeEnd) {
    launch();
    return;
  }
  renderCharge();
  setTimeout(tickCharge, 250);
}

function launch() {
  phase = 'FLYING';
  engine = new HomeRunEngine(Date.now());
  engine.launch(correct);
  if (engine.state.finished) {
    result();
    return;
  }
  last = performance.now();
  accumulator = 0;
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function flightLoop(now: number) {
  if (phase !== 'FLYING' || !engine) return;
  accumulator += Math.min(0.1, (now - last) / 1000);
  last = now;
  let contact = false;
  while (accumulator >= C.fixedStep) {
    contact = engine.step(C.fixedStep);
    accumulator -= C.fixedStep;
    if (contact) {
      accumulator = 0;
      break;
    }
  }
  if (!contact) prepareCannonApproach();
  renderWorld();
  if (engine.state.finished) result();
  else if (contact) openEncounter();
  else raf = requestAnimationFrame(flightLoop);
}

function renderWorld() {
  if (!engine) return;
  const state = engine.state;
  const camera = Math.max(0, state.x - 18);
  worldPixelsPerMeter = Math.min(25, Math.max(1, (Math.min(root.clientWidth, 960) - 48) / 24));
  const x = (state.x - camera) * worldPixelsPerMeter;
  const y = state.y * 12;
  const teacher = cannonVisual?.compositeTeacher
    ? ''
    : `<div class="teacher" style="left:${x}px;bottom:calc(28% + ${y}px);transform:rotate(${state.x * 12}deg)">🧑‍🏫</div>`;
  const twins = cannonVisual
    ? `<canvas class="pair-scene" id="pair-scene" aria-label="Yuri and Momoka cannon scene"></canvas>`
    : '';
  const zora = !cannonVisual && state.encounters % 2 === 1
    ? `<div class="zora" style="left:${(engine.nextTarget() - camera) * worldPixelsPerMeter}px">🏃‍♀️</div>`
    : '';
  root.innerHTML = `<main class="screen"><div class="world"><div class="hud"><b>${state.distance.toFixed(1)}m</b> · CURSE ${state.curse}%<div class="meter"><i style="width:${state.curse}%"></i></div></div><div class="ground"></div>${teacher}${zora}${twins}</div></main>`;
  if (cannonVisual) drawCannonFrame(cannonVisual);
}

function prepareCannonApproach() {
  if (!engine || phase !== 'FLYING' || engine.state.encounters % 2 !== 0 || cannonVisual || cannonApproachLoading || cannonApproachFailed) return;
  const target = engine.nextTarget();
  if (target - engine.state.x > 30) return;
  cannonApproachLoading = true;
  void loadCannonClips().then(clips => {
    cannonApproachLoading = false;
    if (phase !== 'FLYING' || !engine || engine.state.encounters % 2 !== 0) return;
    cannonVisual = { clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: target };
    renderWorld();
  }).catch(() => {
    cannonApproachLoading = false;
    cannonApproachFailed = true;
  });
}

async function loadCannonClips() {
  if (cannonClips) return cannonClips;
  if (!cannonLoad) {
    cannonLoad = (async () => {
      const response = await fetch(motionCatalogUrl);
      if (!response.ok) throw new Error(`Motion catalog request failed (${response.status})`);
      const catalog = await response.json() as {
        characters?: { 'yuri-momoka'?: Record<string, MotionClip> };
      };
      const catalogClips = catalog.characters?.['yuri-momoka'];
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
  const scale = Math.min(0.82, (world.clientWidth * 0.82) / 774, (world.clientHeight * 0.9) / 444);
  canvas.width = frame.w;
  canvas.height = frame.h;
  canvas.style.width = `${frame.w * scale}px`;
  canvas.style.height = `${frame.h * scale}px`;
  const camera = engine ? Math.max(0, engine.state.x - 18) : 0;
  const anchorX = visual.worldX === null || !engine ? world.clientWidth / 2 : (visual.worldX - camera) * worldPixelsPerMeter;
  canvas.style.left = `${anchorX - frame.originX * scale}px`;
  canvas.style.bottom = `calc(28% - ${(frame.h - frame.originY) * scale}px)`;
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = cannonImages.get(visual.clip.image);
  if (!image) return;
  context.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
}

async function openEncounter() {
  cancelAnimationFrame(raf);
  phase = 'BONUS';
  current = deck.next();
  answered = false;
  feedback = '';
  if ((engine?.state.encounters ?? 0) % 2 === 1) {
    phase = 'CANNON_SETUP';
    answered = true;
    try {
      const clips = await loadCannonClips();
      if (phase !== 'CANNON_SETUP') return;
      cannonVisual = { clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: null };
      renderWorld();
      tickCannonStandby(clips['cannon-standby']!);
      setTimeout(() => {
        if (phase !== 'CANNON_SETUP') return;
        phase = 'BONUS';
        answered = false;
        bonusEnd = performance.now() + C.bonusMs;
        cannonVisual = { clip: clips['cannon-loaded']!, frameIndex: 0, compositeTeacher: true, worldX: null };
        renderTwinBonus();
        setTimeout(tickTwinBonus, 250);
      }, 900);
    } catch {
      cannonLoad = null;
      answered = false;
      bonusEnd = performance.now() + C.bonusMs;
      openZoraBonus('TWINS BONUS');
    }
    return;
  }
  bonusEnd = performance.now() + C.bonusMs;
  openZoraBonus('ZORA BONUS');
}

function openZoraBonus(title: string) {
  cannonVisual = null;
  phase = 'ZORA_BONUS';
  renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
}

function renderTwinBonus() {
  renderWorld();
  const screen = document.querySelector('.screen')!;
  const status = phase === 'CANNON_SETUP'
    ? 'CANNON READY'
    : `TIME ${Math.max(0, Math.ceil((bonusEnd - performance.now()) / 1000))}`;
  screen.insertAdjacentHTML('beforeend', bonusQuestionMarkup('YURI & MOMOKA', status, phase !== 'BONUS' || answered, 'pair-question', true));
  bindBonusAnswers(answerTwinQuestion);
}

function tickCannonStandby(clip: MotionClip) {
  if (phase !== 'CANNON_SETUP' || cannonVisual?.clip !== clip) return;
  setTimeout(() => {
    if (phase !== 'CANNON_SETUP' || cannonVisual?.clip !== clip) return;
    cannonVisual.frameIndex = (cannonVisual.frameIndex + 1) % clip.frames.length;
    renderWorld();
    tickCannonStandby(clip);
  }, 200);
}

function renderQuestionOverlay(title: string, answer: (id: string) => void, tick: () => void) {
  renderWorld();
  const world = document.querySelector('.world')!;
  world.insertAdjacentHTML('beforeend', bonusQuestionMarkup(title, feedback || `TIME ${Math.max(0, Math.ceil((bonusEnd - performance.now()) / 1000))}`, answered));
  bindBonusAnswers(answer);
  requestAnimationFrame(tick);
}

function bonusQuestionMarkup(title: string, status: string, disabled: boolean, className = 'overlay', statusBeforeChoices = false) {
  const statusMarkup = `<p class="feedback">${feedback || status}</p>`;
  const choicesMarkup = `<div class="choices">${current!.choices.map(choice => `<button class="choice" data-id="${choice.id}" ${disabled ? 'disabled' : ''}>${choice.text}</button>`).join('')}</div>`;
  return `<section class="${className}"><h2>${title}</h2><p>${current!.prompt}</p>${statusBeforeChoices ? statusMarkup : ''}${choicesMarkup}${statusBeforeChoices ? '' : statusMarkup}</section>`;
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
  if (performance.now() >= bonusEnd) {
    answerTwinQuestion('');
    return;
  }
  const visual = cannonVisual;
  if (visual && visual.clip === cannonClips?.['cannon-loaded']) {
    visual.frameIndex = (visual.frameIndex + 1) % visual.clip.frames.length;
  }
  renderTwinBonus();
  setTimeout(tickTwinBonus, 250);
}

function answerTwinQuestion(id: string) {
  if (phase !== 'BONUS' || answered) return;
  if (performance.now() >= bonusEnd) id = '';
  answered = true;
  bonusTotal++;
  const right = id === current!.correctChoiceId;
  if (right) {
    bonusCorrect++;
    engine!.boost(true);
    feedback = `CANNON LAUNCH! · ${answerText()}`;
  } else {
    engine!.misfire();
    feedback = id ? `MISFIRE · ${answerText()}` : `TIME UP · ${answerText()}`;
  }
  playCannonResult(right ? 'cannon-teacher-launch' : 'cannon-teacher-misfire');
}

async function playCannonResult(id: string) {
  const clips = await loadCannonClips();
  if (phase !== 'BONUS') return;
  const clip = clips[id]!;
  cannonVisual = { clip, frameIndex: 0, compositeTeacher: true, worldX: null };
  phase = 'CANNON_RESULT';
  renderWorld();
  const frameMs = 100;
  const animate = (frameIndex: number) => {
    if (phase !== 'CANNON_RESULT') return;
    if (frameIndex >= clip.frames.length) {
      resumeFlight();
      return;
    }
    cannonVisual = { clip, frameIndex, compositeTeacher: frameIndex < 3, worldX: null };
    renderWorld();
    setTimeout(() => animate(frameIndex + 1), frameMs);
  };
  animate(0);
}

function tickZoraBonus() {
  if (phase !== 'ZORA_BONUS' || answered) return;
  if (performance.now() >= bonusEnd) {
    bonusTotal++;
    answered = true;
    feedback = `TIME UP · ${answerText()}`;
    renderQuestionOverlay('ZORA BONUS', bonusAnswer, tickZoraBonus);
    setTimeout(resumeFlight, C.bonusResultMs);
  } else {
    renderQuestionOverlay('ZORA BONUS', bonusAnswer, tickZoraBonus);
  }
}

function bonusAnswer(id: string) {
  if (phase !== 'ZORA_BONUS' || answered || performance.now() > bonusEnd) return;
  answered = true;
  bonusTotal++;
  if (id === current!.correctChoiceId) {
    bonusCorrect++;
    engine!.boost();
    feedback = `BONUS BOOST! · ${answerText()}`;
  } else feedback = `BOOST FAILED · ${answerText()}`;
  renderQuestionOverlay('ZORA BONUS', bonusAnswer, tickZoraBonus);
  setTimeout(resumeFlight, C.bonusResultMs);
}

function resumeFlight() {
  if (!engine) return;
  cannonVisual = null;
  phase = 'FLYING';
  last = performance.now();
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function result() {
  cancelAnimationFrame(raf);
  phase = 'RESULT';
  const state = engine!.state;
  const best = Math.max(Number(storage.get('kami.cursed-home-run.v1.best') || 0), state.distance);
  storage.set('kami.cursed-home-run.v1.best', String(best));
  root.innerHTML = `<main class="screen"><section class="panel"><h1 class="title">${state.fullyPurified ? 'PURIFICATION COMPLETE!' : 'RESCUE COMPLETE'}</h1><div class="stats"><b>DISTANCE ${state.distance.toFixed(1)}m</b><b>BEST ${best.toFixed(1)}m</b><b>PURIFIED ${100 - state.curse}%</b></div><p>Charge ${correct}/${total} · Bonus ${bonusCorrect}/${bonusTotal} · Max combo ${maxCombo}</p><p>Finish: ${state.finishReason}</p><button class="btn" id="again">PLAY AGAIN</button> <button class="btn" id="back">MENU</button></section></main>`;
  document.querySelector<HTMLButtonElement>('#again')!.onclick = countdown;
  document.querySelector<HTMLButtonElement>('#back')!.onclick = menu;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'FLYING') cancelAnimationFrame(raf);
  else if (!document.hidden && phase === 'FLYING') {
    last = performance.now();
    raf = requestAnimationFrame(flightLoop);
  }
});

menu();
