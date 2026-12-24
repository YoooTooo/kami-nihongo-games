import './style.css';
import { SeededRandom, safeStorage } from '@kami-nihongo/game-core';
import { N5_QUESTIONS, QuestionDeck, type Question } from '@kami-nihongo/quiz-engine';
import { HomeRunEngine } from './engine.js';
import { HOME_RUN_CONFIG as C } from './config.js';

type MotionFrame = { x: number; y: number; w: number; h: number; originX: number; originY: number };
type MotionClip = { image: string; frames: MotionFrame[] };
type CannonVisual = { clip: MotionClip; frameIndex: number; compositeTeacher: boolean; worldX: number | null };
type TargetKind = 'cannon' | 'zora' | 'jelrinne';
type WorldCharacter = { character: string; motion: string; clip: MotionClip; image: HTMLImageElement; worldX: number; worldY: number; startedAt: number; frameMs: number; loop?: boolean; landing?: { clip: MotionClip; image: HTMLImageElement }; landingStartedAt?: number; wasGrounded?: boolean; curseFlights?: { large: { clip: MotionClip; image: HTMLImageElement }; medium: { clip: MotionClip; image: HTMLImageElement }; small: { clip: MotionClip; image: HTMLImageElement } } };

const motionCatalogUrl = new URL('../../../asset/charactor/motions.json', import.meta.url).href;
const cannonImageUrls: Record<string, string> = {
  'cannon-standby': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-standby.webp', import.meta.url).href,
  'cannon-loaded': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-loaded.webp', import.meta.url).href,
  'cannon-teacher-launch': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-launch.webp', import.meta.url).href,
  'cannon-teacher-misfire': new URL('../../../asset/charactor/yuri-momoka/motions/cannon-teacher-misfire.webp', import.meta.url).href,
};
const gameMotionImageUrls: Record<string, string> = {
  'amaterasu/battle-ready': new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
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
let contactedTargetKind: TargetKind | null = null;
let cannonVisual: CannonVisual | null = null;
let cannonClips: Record<string, MotionClip> | null = null;
let cannonLoad: Promise<Record<string, MotionClip>> | null = null;
const cannonImages = new Map<string, HTMLImageElement>();
let cannonApproachLoading = false;
let cannonApproachFailed = false;
let cannonApproachTarget = Infinity;
let worldPixelsPerMeter = 25;
let motionCatalog: { characters: Record<string, Record<string, MotionClip>> } | null = null;
let motionCatalogLoad: Promise<{ characters: Record<string, Record<string, MotionClip>> }> | null = null;
const motionImages = new Map<string, HTMLImageElement>();
let worldCharacters: WorldCharacter[] = [];
let teacherFlight: WorldCharacter | null = null;
let groundCharacter: WorldCharacter | null = null;
let groundApproachLoading = false;
let groundApproachFailedTarget = Infinity;
let groundApproachTarget = Infinity;
let groundEncounterType: 'zora' | 'jelrinne' = 'zora';

const launchPosition = 12;

function cameraForFlight(x: number) {
  return Math.max(-launchPosition, x - 18);
}

function menu() {
  cancelAnimationFrame(raf);
  phase = 'MENU';
  engine = new HomeRunEngine(Date.now());
  cannonVisual = null;
  worldCharacters = [];
  teacherFlight = null;
  groundCharacter = null;
  renderWorld(`<div class="title-controls"><h1 class="title">CURSED HOME RUN</h1><p>Charge your swing, pick an angle, and help Toyo Sensei fly as far as you can.</p><button class="btn" id="start">START RUN</button><p class="instruction">Answer quickly · Set your angle · Tap the bonus answers</p><a href="../../index.html">AMATERASU RUNNER</a></div>`);
  document.querySelector<HTMLButtonElement>('#start')!.onclick = countdown;
  void loadMenuArt();
}

async function loadMenuArt() {
  try {
    const [amaterasu, teacher] = await Promise.all([loadWorldMotion('amaterasu', 'battle-ready'), loadWorldMotion('toyo-sensei', 'standby')]);
    if (phase !== 'MENU') return;
    worldCharacters = [makeWorldCharacter('amaterasu', 'battle-ready', amaterasu, 4, 0, 160), makeWorldCharacter('toyo-sensei', 'standby', teacher, launchPosition, 0, 220)];
    renderWorld(document.querySelector<HTMLElement>('.title-controls')?.outerHTML ?? '');
    document.querySelector<HTMLButtonElement>('#start')!.onclick = countdown;
    animateStandby();
  } catch { /* Title art is optional if assets are unavailable. */ }
}

function animateStandby() {
  if (!['MENU', 'COUNTDOWN', 'CHARGING', 'AIMING'].includes(phase)) return;
  drawWorldSprites(0);
  raf = requestAnimationFrame(animateStandby);
}

function countdown() {
  phase = 'COUNTDOWN';
  let count = 3;
  const draw = () => {
    if (engine) renderWorld(`<div class="countdown-card"><b>${count || 'PURIFY!'}</b></div>`);
    if (count--) setTimeout(draw, 700);
    else setTimeout(startCharge, 500);
  };
  draw();
}

function startCharge() {
  phase = 'CHARGING';
  launchAngle = C.angleDeg;
  engine = new HomeRunEngine(Date.now());
  deck = new QuestionDeck(N5_QUESTIONS, new SeededRandom(Date.now()));
  chargeEnd = performance.now() + C.chargeMs;
  correct = total = combo = maxCombo = bonusCorrect = bonusTotal = 0;
  cannonApproachLoading = false;
  cannonApproachFailed = false;
  cannonApproachTarget = Infinity;
  groundApproachLoading = false;
  groundApproachFailedTarget = Infinity;
  groundApproachTarget = Infinity;
  groundCharacter = null;
  teacherFlight = null;
  cannonVisual = null;
  worldCharacters = [];
  nextCharge();
  void loadChargeArt();
  tickCharge();
}

async function loadChargeArt() {
  try {
    const [amaterasu, teacher] = await Promise.all([loadWorldMotion('amaterasu', 'battle-ready'), loadWorldMotion('toyo-sensei', 'standby')]);
    if (phase !== 'CHARGING' && phase !== 'AIMING') return;
    worldCharacters = [makeWorldCharacter('amaterasu', 'battle-ready', amaterasu, 4, 0, 160), makeWorldCharacter('toyo-sensei', 'standby', teacher, launchPosition, 0, 220)];
    cancelAnimationFrame(raf);
    animateStandby();
  } catch { /* Keep the quiz playable when decorative stage art fails to load. */ }
}

function nextCharge() {
  current = deck.next();
  answered = false;
  feedback = '';
  renderCharge();
}

function renderCharge() {
  if (!current) return;
  renderWorld(`<section class="question-card"><h2>${current.prompt}</h2><div class="choices">${current.choices.map(choice => `<button class="choice" data-id="${choice.id}" ${answered ? 'disabled' : ''}>${choice.text}</button>`).join('')}</div><p class="feedback">${feedback}</p></section>`);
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
  const clock = root.querySelector<HTMLElement>('#charge-time');
  if (clock) clock.textContent = `TIME ${Math.max(0, Math.ceil((chargeEnd - performance.now()) / 1000))}s`;
  drawWorldSprites(0);
  setTimeout(tickCharge, 250);
}

function renderLaunchAim() {
  if (phase !== 'AIMING') return;
  renderWorld(`<section class="aim-controls"><h2>SET YOUR ANGLE</h2><p>POWER ${correct} · <span id="aim-preview"></span></p><label class="angle-control" for="launch-angle"><b>LAUNCH ANGLE</b><output id="angle-output">${launchAngle}°</output><input id="launch-angle" type="range" min="${C.minAngleDeg}" max="${C.maxAngleDeg}" value="${launchAngle}"></label><button class="btn" id="launch">LAUNCH!</button></section>`, true);
  const slider = document.querySelector<HTMLInputElement>('#launch-angle')!;
  const update = () => {
    launchAngle = Number(slider.value);
    document.querySelector<HTMLOutputElement>('#angle-output')!.value = `${launchAngle}°`;
    const preview = HomeRunEngine.previewFirstTarget(correct, launchAngle);
    document.querySelector<HTMLElement>('#aim-preview')!.textContent = correct <= 0 ? 'NO LAUNCH POWER' : preview === 'hit' ? '20m: IN RANGE' : preview === 'over' ? 'FLIES OVER' : 'FALLS SHORT';
    const line = document.querySelector<HTMLElement>('.aim-trajectory');
    if (line) line.style.transform = `rotate(${-launchAngle}deg)`;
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
    const launcher = makeWorldCharacter('amaterasu', 'uppercut', amaterasu, 4, 0, 90, false);
    const teacher = makeWorldCharacter('toyo-sensei', 'standby', standby, launchPosition, 0, 180);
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

// The fist reaches the target on the eighth cel of the uppercut.
const contactFrame = 7;
function playLaunchFrames(launcher: WorldCharacter, frameIndex: number) {
  if (phase !== 'LAUNCH_ANIMATION') return;
  launcher.startedAt = performance.now() - frameIndex * launcher.frameMs;
  if (frameIndex === contactFrame) {
    startFlight(launcher);
    return;
  }
  renderWorld();
  setTimeout(() => playLaunchFrames(launcher, frameIndex + 1), launcher.frameMs);
}

function startFlight(launcher?: WorldCharacter) {
  if (!engine || phase !== 'LAUNCH_ANIMATION') return;
  engine.launch(correct, launchAngle);
  if (engine.state.finished) {
    result();
    return;
  }
  phase = 'FLYING';
  if (teacherFlight) {
    teacherFlight.startedAt = performance.now();
    teacherFlight.wasGrounded = false;
    delete teacherFlight.landingStartedAt;
  }
  worldCharacters = launcher ? [launcher] : [];
  last = performance.now();
  accumulator = 0;
  renderWorld();
  raf = requestAnimationFrame(flightLoop);
}

function makeWorldCharacter(character: string, motion: string, asset: { clip: MotionClip; image: HTMLImageElement }, worldX: number, worldY: number, frameMs: number, loop = true): WorldCharacter {
  return { character, motion, clip: asset.clip, image: asset.image, worldX, worldY, startedAt: performance.now(), frameMs, loop };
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
  const launcher = worldCharacters[0];
  if (launcher && now - launcher.startedAt >= launcher.clip.frames.length * launcher.frameMs) worldCharacters = [];
  accumulator += Math.min(0.1, (now - last) / 1000);
  last = now;
  let contact = false;
  let contactKind: TargetKind | null = null;
  while (accumulator >= C.fixedStep) {
    const targetKind = engine.nextTargetKind();
    contact = engine.step(C.fixedStep);
    accumulator -= C.fixedStep;
    if (contact) {
      contactKind = targetKind;
      accumulator = 0;
      break;
    }
  }
  if (contactKind) contactedTargetKind = contactKind;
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
  worldPixelsPerMeter = Math.min(25, Math.max(1, (Math.min(root.clientWidth, 960) - 48) / 24));
  if (teacherFlight && phase !== 'LAUNCH_ANIMATION') {
    teacherFlight.worldX = state.x;
    teacherFlight.worldY = state.y;
    if (state.grounded && !teacherFlight.wasGrounded) teacherFlight.landingStartedAt = performance.now();
    teacherFlight.wasGrounded = state.grounded;
  }
  const twins = cannonVisual
    ? `<canvas class="pair-scene" id="pair-scene" aria-label="Yuri and Momoka cannon scene"></canvas>`
    : '';
  const aimLine = showAimLine ? `<div class="aim-trajectory" style="transform:rotate(${-launchAngle}deg)" aria-label="Launch direction"></div>` : '';
  const controls = bottomContent || (phase === 'MENU' ? '' : `<p class="flight-status">${phase === 'LAUNCH_ANIMATION' || phase === 'CANNON_SETUP' || phase === 'CANNON_RESULT' ? 'LAUNCHING…' : 'IN FLIGHT · WATCH FOR THE NEXT BONUS'}</p>`);
  const hud = phase === 'CHARGING'
    ? `<b id="charge-time">TIME ${Math.max(0, Math.ceil((chargeEnd - performance.now()) / 1000))}s</b><b>POWER ${correct}</b><b>COMBO ${combo}</b>`
    : phase === 'AIMING' ? '<b>FIRST CANNON · 20m</b>'
    : `<b id="distance">DISTANCE ${state.distance.toFixed(1)}m</b><b>CURSE ${state.curse}%</b><div class="meter"><i style="width:${state.curse}%"></i></div>`;
  const existing = root.querySelector<HTMLElement>('.world');
  if (phase === 'FLYING' && existing?.dataset.phase === phase && Boolean(existing.querySelector('#pair-scene')) === Boolean(cannonVisual)) {
    root.querySelector<HTMLElement>('#distance')!.textContent = `DISTANCE ${state.distance.toFixed(1)}m`;
  } else {
    root.innerHTML = `<main class="game-shell"><header class="runner-hud"><div class="runner-brand">${phase === 'MENU' ? 'KAMI × NIHONGO' : 'CURSED HOME RUN'}</div><div class="hud-stats">${phase === 'MENU' ? '' : hud}</div></header><section class="world" data-phase="${phase}" aria-label="Home Run stage">${aimLine}<canvas class="world-sprites" id="world-sprites" aria-label="Character animations"></canvas>${twins}</section><section class="play-controls" id="play-controls">${controls}</section></main>`;
  }
  drawWorldSprites(camera);
  if (cannonVisual) drawCannonFrame(cannonVisual);
}

function drawWorldSprites(camera: number) {
  const canvas = document.querySelector<HTMLCanvasElement>('#world-sprites');
  const world = canvas?.parentElement;
  if (!canvas || !world) return;
  const width = world.clientWidth;
  const height = world.clientHeight;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  world.style.backgroundPositionX = `calc(50% - ${camera * worldPixelsPerMeter * 0.45}px)`;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, width, height);
  const baseline = height * 0.72;
  const line = world.querySelector<HTMLElement>('.aim-trajectory');
  if (line) {
    const originX = launchPosition * worldPixelsPerMeter;
    const originY = baseline - Math.min(88, height * 0.18);
    line.style.left = `${originX}px`;
    line.style.top = `${originY}px`;
    line.style.width = `${Math.max(0, Math.min(width - originX - 18, originY - 16, 300))}px`;
  }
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
    const animationFrame = Math.floor(elapsed / character.frameMs);
    const index = useLanding ? Math.min(clip.frames.length - 1, Math.floor(landingElapsed / 320)) : character.loop === false ? Math.min(clip.frames.length - 1, animationFrame) : animationFrame % clip.frames.length;
    const frame = clip.frames[index];
    if (!frame) return;
    // Match the standing figure's height, excluding the uppercut trail.
    const scale = worldSpriteScale(world) * (character.motion === 'uppercut' ? 238 / 205 : 1);
    let px = (character.worldX - camera) * worldPixelsPerMeter;
    if (character.motion === 'uppercut' && !character.loop) {
      const progress = Math.min(1, animationFrame / contactFrame);
      const step = Math.max(0, (launchPosition - character.worldX) * worldPixelsPerMeter - 86 * scale);
      px += step * progress * progress * (3 - 2 * progress);
    }
    const rawPy = baseline - character.worldY * 12;
    const py = character === teacherFlight ? Math.max(frame.originY * scale + 4, Math.min(baseline, rawPy)) : rawPy;
    context.drawImage(image, frame.x, frame.y, frame.w, frame.h, px - (character.motion === 'battle-ready' ? 100 : frame.originX) * scale, py - frame.originY * scale, frame.w * scale, frame.h * scale);
  });
}

function worldSpriteScale(world: HTMLElement) {
  return Math.min(0.78, (world.clientHeight * 0.45) / 256, (world.clientWidth * 0.9) / 774);
}

function prepareCannonApproach() {
  if (!engine || phase !== 'FLYING') return;
  const target = engine.nextTarget();
  if (cannonVisual && (engine.nextTargetKind() !== 'cannon' || cannonVisual.worldX !== target)) cannonVisual = null;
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
    cannonVisual = { clip: clips['cannon-standby']!, frameIndex: 0, compositeTeacher: false, worldX: target };
    renderWorld();
  }).catch(() => {
    cannonApproachLoading = false;
    cannonApproachFailed = true;
  });
}

function prepareGroundApproach() {
  if (!engine || phase !== 'FLYING') return;
  const target = engine.nextTarget();
  const targetKind = engine.nextTargetKind();
  if (groundCharacter && (groundCharacter.worldX !== target || targetKind !== groundEncounterType)) groundCharacter = null;
  if (target !== groundApproachTarget) {
    groundApproachTarget = target;
    groundApproachFailedTarget = Infinity;
  }
  if ((targetKind !== 'zora' && targetKind !== 'jelrinne') || groundCharacter || groundApproachLoading || groundApproachFailedTarget === target || target - engine.state.x > 30) return;
  groundApproachLoading = true;
  groundEncounterType = targetKind;
  const character = groundEncounterType === 'zora' ? 'zora' : 'jelrinne';
  const motion = groundEncounterType === 'zora' ? 'battle-ready' : 'walk-right';
  void loadWorldMotion(character, motion).then(asset => {
    groundApproachLoading = false;
    if (phase !== 'FLYING' || !engine || engine.nextTargetKind() !== targetKind || engine.nextTarget() !== target) return;
    groundCharacter = makeWorldCharacter(character, motion, asset, target, 0, 140);
    renderWorld();
  }).catch(() => { groundApproachLoading = false; groundApproachFailedTarget = target; });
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
  const scale = worldSpriteScale(world);
  canvas.width = frame.w;
  canvas.height = frame.h;
  canvas.style.width = `${frame.w * scale}px`;
  canvas.style.height = `${frame.h * scale}px`;
  const camera = engine ? cameraForFlight(engine.state.x) : 0;
  const anchorWorldX = visual.worldX ?? engine?.state.x ?? 0;
  const anchorX = (anchorWorldX - camera) * worldPixelsPerMeter;
  canvas.style.left = `${anchorX - frame.originX * scale}px`;
  canvas.style.bottom = `calc(28% - ${(frame.h - frame.originY) * scale}px)`;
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
  feedback = '';
  if (targetKind === 'cannon') {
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
      groundEncounterType = 'zora';
      openZoraBonus('TWINS BONUS');
    }
    return;
  }
  bonusEnd = performance.now() + C.bonusMs;
  groundEncounterType = targetKind === 'jelrinne' ? 'jelrinne' : 'zora';
  openZoraBonus(groundEncounterType === 'zora' ? 'ZORA BONUS' : 'JELRINNE BONUS');
}

function openZoraBonus(title: string) {
  cannonVisual = null;
  phase = 'ZORA_BONUS';
  renderQuestionOverlay(title, bonusAnswer, tickZoraBonus);
}

function renderTwinBonus() {
  const status = phase === 'CANNON_SETUP'
    ? 'CANNON READY'
    : `TIME ${Math.max(0, Math.ceil((bonusEnd - performance.now()) / 1000))}`;
  renderWorld(bonusQuestionMarkup('YURI & MOMOKA', status, phase !== 'BONUS' || answered, 'pair-question', true));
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
  renderWorld(bonusQuestionMarkup(title, feedback || `TIME ${Math.max(0, Math.ceil((bonusEnd - performance.now()) / 1000))}`, answered));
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
  if (visual) drawCannonFrame(visual);
  refreshBonusScene();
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

function refreshBonusScene() {
  const clock = root.querySelector<HTMLElement>('.feedback');
  if (clock) clock.textContent = `TIME ${Math.max(0, Math.ceil((bonusEnd - performance.now()) / 1000))}`;
  if (engine) drawWorldSprites(cameraForFlight(engine.state.x));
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
    refreshBonusScene();
    requestAnimationFrame(tickZoraBonus);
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
    const attackX = engine!.state.x + 1.2;
    const frameMs = 90;
    groundCharacter = makeWorldCharacter(character, motion, asset, attackX, 0, frameMs, false);
    const status = `<p class="attack-feedback">${groundEncounterType === 'zora' ? 'ZORA ATTACK' : 'JELRINNE ATTACK'} · BONUS BOOST!</p>`;
    const animate = () => {
      if (phase !== 'ZORA_BONUS' || !groundCharacter) return;
      const frame = Math.floor((performance.now() - groundCharacter.startedAt) / frameMs);
      renderWorld(status);
      if (frame < asset.clip.frames.length - 1) setTimeout(animate, Math.min(50, frameMs));
      else setTimeout(resumeFlight, Math.max(C.bonusResultMs, frameMs));
    };
    animate();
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
  root.innerHTML = `<main class="result-screen"><section class="result-card"><canvas id="result-character" class="result-character" aria-label="Toyo Sensei safely landed"></canvas><p class="result-kicker">${state.fullyPurified ? 'PURIFICATION COMPLETE!' : 'FLIGHT COMPLETE!'}</p><div class="distance-result"><span>HOME RUN</span><strong>${state.distance.toFixed(1)}<small>m</small></strong></div><div class="result-stats"><b>BEST ${best.toFixed(1)}m</b><b>PURIFIED ${100 - state.curse}%</b><b>ANGLE ${launchAngle}°</b></div><p class="result-detail">Charge ${correct}/${total} · Bonus ${bonusCorrect}/${bonusTotal} · Max combo ${maxCombo}</p><p class="result-detail">${state.finishReason}</p><button class="btn primary-btn" id="again">PLAY AGAIN</button><button class="btn menu-btn" id="back">MENU</button></section></main>`;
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
