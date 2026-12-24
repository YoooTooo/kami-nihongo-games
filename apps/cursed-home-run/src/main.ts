import './style.css';
import { SeededRandom, safeStorage } from '@kami-nihongo/game-core';
import { N5_QUESTIONS, QuestionDeck, type Question } from '@kami-nihongo/quiz-engine';
import { HomeRunEngine } from './engine.js';
import { HOME_RUN_CONFIG as C } from './config.js';

type MotionFrame = { x: number; y: number; w: number; h: number; originX: number; originY: number };
type MotionClip = { image: string; frames: MotionFrame[] };
type CannonVisual = { clip: MotionClip; frameIndex: number; compositeTeacher: boolean; worldX: number | null };
type WorldCharacter = { character: string; motion: string; clip: MotionClip; image: HTMLImageElement; worldX: number; worldY: number; startedAt: number; frameMs: number; landing?: { clip: MotionClip; image: HTMLImageElement }; landingStartedAt?: number; wasGrounded?: boolean; curseFlights?: { large: { clip: MotionClip; image: HTMLImageElement }; medium: { clip: MotionClip; image: HTMLImageElement }; small: { clip: MotionClip; image: HTMLImageElement } } };

const motionCatalogUrl = new URL('../../../asset/charactor/motions.json', import.meta.url).href;
const cannonImageUrls: Record<string, string> = {
  'cannon-standby': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-standby.webp', import.meta.url).href,
  'cannon-loaded': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-loaded.webp', import.meta.url).href,
  'cannon-teacher-launch': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-launch.webp', import.meta.url).href,
  'cannon-teacher-misfire': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-misfire.webp', import.meta.url).href,
};
const gameMotionImageUrls: Record<string, string> = {
  'amaterasu/uppercut': new URL('../../../asset/charactor/amaterasu/motions/uppercut.webp', import.meta.url).href,
  'toyo-sensei/standby': new URL('../../../asset/charactor/toyo-sensei/motions/standby.webp', import.meta.url).href,
  'toyo-sensei/flight': new URL('../../../asset/charactor/toyo-sensei/motions/flight.webp', import.meta.url).href,
  'toyo-sensei/cursed-flight-large': new URL('../../../asset/charactor/toyo-sensei/motions/cursed-flight-large.webp', import.meta.url).href,
  'toyo-sensei/cursed-flight-medium': new URL('../../../asset/charactor/toyo-sensei/motions/cursed-flight-medium.webp', import.meta.url).href,
  'toyo-sensei/cursed-flight-small': new URL('../../../asset/charactor/toyo-sensei/motions/cursed-flight-small.webp', import.meta.url).href,
  'toyo-sensei/roll-and-land': new URL('../../../asset/charactor/toyo-sensei/motions/roll-and-land.webp', import.meta.url).href,
  'toyo-sensei/finish-1': new URL('../../../asset/charactor/toyo-sensei/motions/finish-1.webp', import.meta.url).href,
  'zora/battle-ready': new URL('../../../asset/charactor/zora/motions/battle-ready.webp', import.meta.url).href,
  'zora/scooter-attack': new URL('../../../asset/charactor/zora/motions/scooter-attack.webp', import.meta.url).href,
  'jelrinne/stand-right': new URL('../../../asset/charactor/jelrinne/motions/stand-right.webp', import.meta.url).href,
  'jelrinne/walk-right': new URL('../../../asset/charactor/jelrinne/motions/walk-right.webp', import.meta.url).href,
  'jelrinne/dark-impact': new URL('../../../asset/charactor/jelrinne/motions/dark-impact.webp', import.meta.url).href,
};

const root = document.querySelector<HTMLDivElement>('#app')!;
const storage = safeStorage();
let deck = new QuestionDeck(N5_QUESTIONS);
let engine: HomeRunEngine | null = null;
let phase = 'MENU';
let launchAngle: number = C.angleDeg;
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
let motionCatalog: { characters: Record<string, Record<string, MotionClip>> } | null = null;
let motionCatalogLoad: Promise<{ characters: Record<string, Record<string, MotionClip>> }> | null = null;
const motionImages = new Map<string, HTMLImageElement>();
let worldCharacters: WorldCharacter[] = [];
let teacherFlight: WorldCharacter | null = null;
let groundCharacter: WorldCharacter | null = null;
let groundApproachLoading = false;
let groundEncounterType: 'zora' | 'jelrinne' = 'zora';

function menu() {
  cancelAnimationFrame(raf);
  phase = 'MENU';
  cannonVisual = null;
  root.innerHTML = `<main class="screen"><section class="panel"><h1 class="title">CURSED HOME RUN</h1><p>Use Japanese knowledge to rescue and purify the cursed teacher.</p><button class="btn" id="start">START RESCUE</button><details><summary>HOW TO PLAY</summary><p>Answer for 12 seconds to charge power, choose a launch angle, then launch. During flight, answer bonus questions to boost and remove the curse.</p></details><p><a href="../../index.html" style="color:#ffcf4d">AMATERASU RUNNER</a></p></section></main>`;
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
  launchAngle = C.angleDeg;
  deck = new QuestionDeck(N5_QUESTIONS, new SeededRandom(Date.now()));
  chargeEnd = performance.now() + C.chargeMs;
  correct = total = combo = maxCombo = bonusCorrect = bonusTotal = 0;
  cannonApproachLoading = false;
  cannonApproachFailed = false;
  groundApproachLoading = false;
  groundCharacter = null;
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
    phase = 'AIMING';
    renderLaunchAim();
    return;
  }
  renderCharge();
  setTimeout(tickCharge, 250);
}

function renderLaunchAim() {
  if (phase !== 'AIMING') return;
  root.innerHTML = `<main class="screen"><section class="panel aim-panel"><h1 class="title">SET YOUR ANGLE</h1><p>Charge power: <b>${correct}</b> correct answers</p><p>Choose the launch angle, then fire when ready.</p><div class="angle-meter" aria-hidden="true"><span class="angle-line" id="angle-line"></span><span class="angle-base"></span></div><label class="angle-control" for="launch-angle"><b>ANGLE</b><output id="angle-output">${launchAngle}°</output><input id="launch-angle" type="range" min="${C.minAngleDeg}" max="${C.maxAngleDeg}" value="${launchAngle}"></label><button class="btn" id="launch">LAUNCH!</button></section></main>`;
  const slider = document.querySelector<HTMLInputElement>('#launch-angle')!;
  const update = () => {
    launchAngle = Number(slider.value);
    document.querySelector<HTMLOutputElement>('#angle-output')!.value = `${launchAngle}°`;
    document.querySelector<HTMLElement>('#angle-line')!.style.transform = `rotate(${90 - launchAngle}deg)`;
  };
  update();
  slider.oninput = update;
  document.querySelector<HTMLButtonElement>('#launch')!.onclick = () => launch(launchAngle);
}

async function launch(angleDeg = launchAngle) {
  if (phase !== 'AIMING') return;
  phase = 'LAUNCH_ANIMATION';
  launchAngle = angleDeg;
  engine = new HomeRunEngine(Date.now());
  try {
    const [amaterasu, standby, flight, large, medium, small, landing] = await Promise.all([
      loadWorldMotion('amaterasu', 'uppercut'),
      loadWorldMotion('toyo-sensei', 'standby'),
      loadWorldMotion('toyo-sensei', 'flight'),
      loadWorldMotion('toyo-sensei', 'cursed-flight-large'),
      loadWorldMotion('toyo-sensei', 'cursed-flight-medium'),
      loadWorldMotion('toyo-sensei', 'cursed-flight-small'),
      loadWorldMotion('toyo-sensei', 'roll-and-land'),
    ]);
    if (phase !== 'LAUNCH_ANIMATION') return;
    const launcher = makeWorldCharacter('amaterasu', 'uppercut', amaterasu, 2, 0, 100);
    const teacher = makeWorldCharacter('toyo-sensei', 'standby', standby, 6, 0, 180);
    teacherFlight = makeWorldCharacter('toyo-sensei', 'flight', flight, 0, 0, 105);
    teacherFlight.landing = landing;
    teacherFlight.curseFlights = { large, medium, small };
    worldCharacters = [launcher, teacher];
    renderWorld();
    playLaunchFrames(launcher, 0);
  } catch {
    startFlight();
  }
}

function playLaunchFrames(launcher: WorldCharacter, frameIndex: number) {
  if (phase !== 'LAUNCH_ANIMATION') return;
  if (frameIndex >= launcher.clip.frames.length) {
    startFlight();
    return;
  }
  launcher.startedAt = performance.now() - frameIndex * launcher.frameMs;
  renderWorld();
  setTimeout(() => playLaunchFrames(launcher, frameIndex + 1), launcher.frameMs);
}

function startFlight() {
  if (!engine || phase !== 'LAUNCH_ANIMATION') return;
  engine.launch(correct, launchAngle);
  if (engine.state.finished) {
    result();
    return;
  }
  phase = 'FLYING';
  worldCharacters = teacherFlight ? [teacherFlight] : [];
  last = performance.now();
  accumulator = 0;
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function makeWorldCharacter(character: string, motion: string, asset: { clip: MotionClip; image: HTMLImageElement }, worldX: number, worldY: number, frameMs: number): WorldCharacter {
  return { character, motion, clip: asset.clip, image: asset.image, worldX, worldY, startedAt: performance.now(), frameMs };
}

async function loadWorldMotionCatalog() {
  if (motionCatalog) return motionCatalog;
  if (!motionCatalogLoad) {
    motionCatalogLoad = fetch(motionCatalogUrl).then(async response => {
      if (!response.ok) throw new Error(`Motion catalog request failed (${response.status})`);
      return await response.json() as { characters: Record<string, Record<string, MotionClip>> };
    });
  }
  motionCatalog = await motionCatalogLoad;
  return motionCatalog;
}

async function loadWorldMotion(character: string, motion: string) {
  const catalog = await loadWorldMotionCatalog();
  const clip = catalog.characters[character]?.[motion];
  const key = `${character}/${motion}`;
  const url = gameMotionImageUrls[key];
  if (!clip || !url) throw new Error(`Motion is unavailable: ${key}`);
  let image = motionImages.get(clip.image);
  if (!image) {
    image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const loaded = new Image();
      loaded.onload = () => resolve(loaded);
      loaded.onerror = () => reject(new Error(`Could not load motion image: ${key}`));
      loaded.src = url;
    });
    motionImages.set(clip.image, image);
  }
  return { clip, image };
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
  if (!contact) {
    prepareCannonApproach();
    prepareGroundApproach();
  }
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
  if (teacherFlight && phase !== 'LAUNCH_ANIMATION') {
    teacherFlight.worldX = state.x;
    teacherFlight.worldY = state.y;
    if (state.grounded && !teacherFlight.wasGrounded) teacherFlight.landingStartedAt = performance.now();
    teacherFlight.wasGrounded = state.grounded;
  }
  const twins = cannonVisual
    ? `<canvas class="pair-scene" id="pair-scene" aria-label="Yuri and Momoka cannon scene"></canvas>`
    : '';
  root.innerHTML = `<main class="screen"><div class="world"><div class="hud"><b>${state.distance.toFixed(1)}m</b> · CURSE ${state.curse}%<div class="meter"><i style="width:${state.curse}%"></i></div></div><div class="ground"></div><canvas class="world-sprites" id="world-sprites" aria-label="Home Run character animations"></canvas>${twins}</div></main>`;
  drawWorldSprites(camera, x, y);
  if (cannonVisual) drawCannonFrame(cannonVisual);
}

function drawWorldSprites(camera: number, teacherX: number, teacherY: number) {
  const canvas = document.querySelector<HTMLCanvasElement>('#world-sprites');
  const world = canvas?.parentElement;
  if (!canvas || !world) return;
  const width = world.clientWidth;
  const height = world.clientHeight;
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const context = canvas.getContext('2d');
  if (!context) return;
  const baseline = height * 0.72;
  const sprites = [...worldCharacters].filter(sprite => sprite !== teacherFlight || !cannonVisual?.compositeTeacher);
  if (teacherFlight && phase !== 'LAUNCH_ANIMATION' && !cannonVisual?.compositeTeacher && !sprites.includes(teacherFlight)) sprites.push(teacherFlight);
  if (groundCharacter && !cannonVisual) sprites.push(groundCharacter);
  sprites.forEach(character => {
    const useLanding = character === teacherFlight && engine?.state.grounded && character.landing;
    const intensity = character === teacherFlight && character.curseFlights
      ? engine!.state.curse >= 70 ? character.curseFlights.large : engine!.state.curse >= 40 ? character.curseFlights.medium : engine!.state.curse > 0 ? character.curseFlights.small : null
      : null;
    const clip = useLanding ? character.landing!.clip : intensity?.clip ?? character.clip;
    const image = useLanding ? character.landing!.image : intensity?.image ?? character.image;
    const elapsed = Math.max(0, performance.now() - character.startedAt);
    const landingElapsed = Math.max(0, performance.now() - (character.landingStartedAt ?? performance.now()));
    const index = useLanding ? Math.min(clip.frames.length - 1, Math.floor(landingElapsed / 320)) : Math.floor(elapsed / character.frameMs) % clip.frames.length;
    const frame = clip.frames[index];
    if (!frame) return;
    const scale = Math.min(0.78, (height * 0.45) / frame.h);
    const px = (character.worldX - camera) * worldPixelsPerMeter;
    const rawPy = baseline - character.worldY * 12;
    const py = character === teacherFlight ? Math.max(height * 0.28, Math.min(baseline, rawPy)) : rawPy;
    context.drawImage(image, frame.x, frame.y, frame.w, frame.h, px - frame.originX * scale, py - frame.originY * scale, frame.w * scale, frame.h * scale);
  });
}

function prepareCannonApproach() {
  const nextEncounter = (engine?.state.encounters ?? 0) + 1;
  if (!engine || phase !== 'FLYING' || nextEncounter % 3 !== 1 || cannonVisual || cannonApproachLoading || cannonApproachFailed) return;
  const target = engine.nextTarget();
  if (target - engine.state.x > 30) return;
  cannonApproachLoading = true;
  void loadCannonClips().then(clips => {
    cannonApproachLoading = false;
    if (phase !== 'FLYING' || !engine || (engine.state.encounters + 1) % 3 !== 1) return;
    cannonVisual = { clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: target };
    renderWorld();
  }).catch(() => {
    cannonApproachLoading = false;
    cannonApproachFailed = true;
  });
}

function prepareGroundApproach() {
  if (!engine || phase !== 'FLYING' || groundCharacter || groundApproachLoading || cannonVisual) return;
  const encounter = engine.state.encounters + 1;
  if (encounter % 3 === 1 || engine.nextTarget() - engine.state.x > 30) return;
  groundApproachLoading = true;
  groundEncounterType = encounter % 3 === 2 ? 'zora' : 'jelrinne';
  const character = groundEncounterType === 'zora' ? 'zora' : 'jelrinne';
  const motion = groundEncounterType === 'zora' ? 'battle-ready' : 'walk-right';
  void loadWorldMotion(character, motion).then(asset => {
    groundApproachLoading = false;
    if (phase !== 'FLYING' || !engine || (engine.state.encounters + 1) % 3 !== encounter % 3) return;
    groundCharacter = makeWorldCharacter(character, motion, asset, engine.nextTarget(), 0, 140);
    renderWorld();
  }).catch(() => { groundApproachLoading = false; });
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
  const encounterNumber = engine?.state.encounters ?? 0;
  if (encounterNumber % 3 === 1) {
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
  groundEncounterType = encounterNumber % 3 === 2 ? 'zora' : 'jelrinne';
  openZoraBonus(groundEncounterType === 'zora' ? 'ZORA BONUS' : 'JELRINNE BONUS');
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
  const title = groundEncounterType === 'zora' ? 'ZORA BONUS' : 'JELRINNE BONUS';
  if (performance.now() >= bonusEnd) {
    bonusTotal++;
    answered = true;
    feedback = `TIME UP · ${answerText()}`;
    renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
    setTimeout(resumeFlight, C.bonusResultMs);
  } else {
    renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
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
  const title = groundEncounterType === 'zora' ? 'ZORA BONUS' : 'JELRINNE BONUS';
  renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
  if (id === current!.correctChoiceId) void playGroundAttack();
  else setTimeout(resumeFlight, C.bonusResultMs);
}

async function playGroundAttack() {
  const character = groundEncounterType === 'zora' ? 'zora' : 'jelrinne';
  const motion = groundEncounterType === 'zora' ? 'scooter-attack' : 'dark-impact';
  try {
    const asset = await loadWorldMotion(character, motion);
    if (phase !== 'ZORA_BONUS') return;
    const world = document.querySelector<HTMLElement>('.world');
    const camera = Math.max(0, engine!.state.x - 18);
    const centeredX = camera + (world?.clientWidth ?? 360) / (2 * worldPixelsPerMeter);
    groundCharacter = makeWorldCharacter(character, motion, asset, centeredX, 0, 90);
    renderWorld();
    const worldAfterRender = document.querySelector<HTMLElement>('.world');
    worldAfterRender?.insertAdjacentHTML('beforeend', `<div class="attack-feedback">${groundEncounterType === 'zora' ? 'ZORA ATTACK' : 'JELRINNE ATTACK'} · BONUS BOOST!</div>`);
    const duration = asset.clip.frames.length * groundCharacter.frameMs;
    setTimeout(() => phase === 'ZORA_BONUS' && resumeFlight(), Math.max(C.bonusResultMs, duration));
  } catch {
    setTimeout(resumeFlight, C.bonusResultMs);
  }
}

function resumeFlight() {
  if (!engine) return;
  cannonVisual = null;
  groundCharacter = null;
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
  root.innerHTML = `<main class="screen"><section class="panel"><canvas id="result-character" class="result-character" aria-label="Toyo Sensei safely landed"></canvas><h1 class="title">${state.fullyPurified ? 'PURIFICATION COMPLETE!' : 'FLIGHT COMPLETE!'}</h1><div class="stats"><b>DISTANCE ${state.distance.toFixed(1)}m</b><b>BEST ${best.toFixed(1)}m</b><b>PURIFIED ${100 - state.curse}%</b><b>ANGLE ${launchAngle}°</b></div><p>Charge ${correct}/${total} · Bonus ${bonusCorrect}/${bonusTotal} · Max combo ${maxCombo}</p><p>Finish: ${state.finishReason}</p><button class="btn" id="again">PLAY AGAIN</button> <button class="btn" id="back">MENU</button></section></main>`;
  document.querySelector<HTMLButtonElement>('#again')!.onclick = countdown;
  document.querySelector<HTMLButtonElement>('#back')!.onclick = menu;
  void drawResultCharacter();
}

async function drawResultCharacter() {
  try {
    const { clip, image } = await loadWorldMotion('toyo-sensei', 'finish-1');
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
  else if (!document.hidden && phase === 'FLYING') {
    last = performance.now();
    raf = requestAnimationFrame(flightLoop);
  }
});

menu();
