import '../../../asset/js/shared-result/game-results';
import './style.css';
import {
  createResultPng,
  downloadPng,
  formatShareText,
  shareResult,
  type ShareResultData,
} from '../../../packages/share-engine/src/index.js';
import { AudioManager } from './audio.js';
import { GAME_CONFIG as C } from './config.js';
import { MODES, MODE_ORDER, type GameModeId } from './data/index.js';
import { KanaDropEngine, type EngineEvent, type EngineSnapshot } from './engine.js';
import {
  GameRenderer,
  drawAmaterasuFrame,
  ensureAmaterasuSprite,
  ensureModeBackground,
  ensureTextbookFontsLoaded,
} from './renderer.js';
import {
  commitRunResult,
  loadSaveData,
  saveAudioSettings,
  type GameRunResult,
  type SaveCommitOutcome,
} from './storage.js';

type ScreenName = 'TITLE' | 'PLAY' | 'RESULT';

const root = document.querySelector<HTMLDivElement>('#app')!;
let saveData = loadSaveData();
const audio = new AudioManager(saveData.audio);
const renderer = new GameRenderer();

let currentScreen: ScreenName = 'TITLE';
let selectedMode: GameModeId = 'hiragana';
let engine: KanaDropEngine | null = null;
let lastResult: GameRunResult | null = null;
let lastCommit: SaveCommitOutcome | null = null;

// Active loop & listener lifecycle management
let rafId = 0;
let lastFrameTime = 0;
let previewRafId = 0;
let screenAbort: AbortController | null = null;
let playResizeObserver: ResizeObserver | null = null;

// Input state (keyboard + touch pointers)
const keyInput = { left: false, right: false };
const pointerInput = { left: false, right: false };
const activeLeftPointers = new Set<number>();
const activeRightPointers = new Set<number>();

// Cached play DOM nodes for zero-allocation HUD updates during 60fps loop
interface PlayHudRefs {
  canvas: HTMLCanvasElement;
  score: HTMLElement;
  hearts: HTMLElement;
  time: HTMLElement;
  prompt: HTMLElement;
  comboPill: HTMLElement;
  comboValue: HTMLElement;
  pauseOverlay: HTMLElement;
  bgmBtn: HTMLButtonElement;
  pauseBgmBtn: HTMLButtonElement;
  pauseSeBtn: HTMLButtonElement;
  leftBtn: HTMLButtonElement;
  rightBtn: HTMLButtonElement;
}

let playHud: PlayHudRefs | null = null;
let lastHudScore = -1;
let lastHudLives = -1;
let lastHudTime = -1;
let lastHudPrompt = '';
let lastHudCombo = -1;
let lastHudMult = -1;

function resetInputState(): void {
  keyInput.left = false;
  keyInput.right = false;
  pointerInput.left = false;
  pointerInput.right = false;
  activeLeftPointers.clear();
  activeRightPointers.clear();
  playHud?.leftBtn.classList.remove('pressed');
  playHud?.rightBtn.classList.remove('pressed');
}

function cleanupScreen(): void {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (previewRafId) {
    cancelAnimationFrame(previewRafId);
    previewRafId = 0;
  }
  if (playResizeObserver) {
    playResizeObserver.disconnect();
    playResizeObserver = null;
  }
  if (screenAbort) {
    screenAbort.abort();
    screenAbort = null;
  }
  playHud = null;
  audio.stopCountdownSound();
  resetInputState();
  document.body.classList.remove('playing-lock');
}

function toggleBgmMute(): void {
  audio.unlock();
  const nextMuted = !audio.getSettings().bgmMuted;
  audio.updateSettings({ bgmMuted: nextMuted });
  saveData = saveAudioSettings({ bgmMuted: nextMuted });
  audio.playSe('click');
  syncAudioButtons();
}

function toggleSeMute(): void {
  audio.unlock();
  const nextMuted = !audio.getSettings().seMuted;
  audio.updateSettings({ seMuted: nextMuted });
  saveData = saveAudioSettings({ seMuted: nextMuted });
  if (!nextMuted) audio.playSe('click');
  syncAudioButtons();
}

function syncAudioButtons(): void {
  const s = audio.getSettings();
  const titleBgm = root.querySelector<HTMLButtonElement>('#titleBgmBtn');
  const titleSe = root.querySelector<HTMLButtonElement>('#titleSeBtn');
  if (titleBgm) {
    titleBgm.textContent = s.bgmMuted ? 'BGM: OFF' : 'BGM: ON';
    titleBgm.classList.toggle('muted', s.bgmMuted);
    titleBgm.setAttribute('aria-pressed', String(!s.bgmMuted));
  }
  if (titleSe) {
    titleSe.textContent = s.seMuted ? 'SE: OFF' : 'SE: ON';
    titleSe.classList.toggle('muted', s.seMuted);
    titleSe.setAttribute('aria-pressed', String(!s.seMuted));
  }
  if (playHud) {
    playHud.bgmBtn.textContent = s.bgmMuted ? '🔇' : '🔊';
    playHud.bgmBtn.classList.toggle('muted', s.bgmMuted);
    playHud.bgmBtn.setAttribute('aria-label', s.bgmMuted ? 'Unmute BGM' : 'Mute BGM');

    playHud.pauseBgmBtn.textContent = s.bgmMuted ? 'BGM: OFF' : 'BGM: ON';
    playHud.pauseBgmBtn.classList.toggle('muted', s.bgmMuted);

    playHud.pauseSeBtn.textContent = s.seMuted ? 'SE: OFF' : 'SE: ON';
    playHud.pauseSeBtn.classList.toggle('muted', s.seMuted);
  }
}

/* ==================== TITLE SCREEN ==================== */

function showTitleScreen(): void {
  cleanupScreen();
  currentScreen = 'TITLE';
  engine = null;
  saveData = loadSaveData();
  ensureAmaterasuSprite('normal');
  ensureModeBackground(selectedMode);
  ensureTextbookFontsLoaded();
  audio.playTitleBgm();

  const abort = new AbortController();
  screenAbort = abort;
  const { signal } = abort;
  const modeDef = MODES[selectedMode];
  const s = audio.getSettings();
  const runnerHref = location.pathname.includes('/dist/') ? '../../../index.html' : C.runnerUrl;

  root.innerHTML = `
    <main class="screen title-screen">
      <div class="title-top-bar">
        <a class="btn-secondary" href="${C.gamesHubUrl}">← HOME</a>
        <div class="audio-pill-group">
          <button id="titleBgmBtn" class="audio-pill ${s.bgmMuted ? 'muted' : ''}" type="button" aria-pressed="${!s.bgmMuted}">
            ${s.bgmMuted ? 'BGM: OFF' : 'BGM: ON'}
          </button>
          <button id="titleSeBtn" class="audio-pill ${s.seMuted ? 'muted' : ''}" type="button" aria-pressed="${!s.seMuted}">
            ${s.seMuted ? 'SE: OFF' : 'SE: ON'}
          </button>
        </div>
      </div>

      <section class="pixel-card">
        <p class="eyebrow">${C.brandName}</p>
        <h1 class="game-title">${C.gameTitle}</h1>
        <p class="tagline" id="modeTagline">${modeDef.subtitle}</p>

        <div class="title-preview-wrap" aria-hidden="true">
          <canvas id="titlePreview" class="title-preview-canvas" width="128" height="128"></canvas>
        </div>

        <div class="mode-grid" role="group" aria-label="Game Mode">
          ${MODE_ORDER.map((id) => {
            const m = MODES[id];
            const best = saveData.bestByMode[id];
            return `
              <button
                type="button"
                class="mode-card ${id === selectedMode ? 'active' : ''}"
                data-mode="${id}"
                aria-pressed="${id === selectedMode}"
              >
                <span class="mode-card-title">${m.title}</span>
                <span class="mode-card-example" lang="ja">${m.samplePrompt} → ${m.sampleAnswer}</span>
                <span class="mode-card-best">BEST ${best}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="best-strip" aria-live="polite">
          <span>BEST<strong id="selectedBest">${saveData.bestByMode[selectedMode]}</strong></span>
          <span>MAX COMBO<strong id="selectedCombo">${saveData.maxComboByMode[selectedMode]}</strong></span>
          <span>PLAYS<strong>${saveData.playCount}</strong></span>
        </div>

        <button id="playBtn" class="btn-primary" type="button">PLAY</button>

        <p class="controls-note">PC: ← / → or A / D · Mobile: Hold ◀ / ▶ buttons</p>

        <div class="title-footer-links">
          <a class="btn-secondary" href="${C.gamesHubUrl}" target="_blank" rel="noopener noreferrer">KAMI × NIHONGO</a>
          <a class="btn-secondary" href="${runnerHref}">AMATERASU RUNNER</a>
        </div>
      </section>
    </main>
  `;

  root.querySelector<HTMLButtonElement>('#titleBgmBtn')!.addEventListener('click', toggleBgmMute, { signal });
  root.querySelector<HTMLButtonElement>('#titleSeBtn')!.addEventListener('click', toggleSeMute, { signal });

  root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        audio.unlock();
        audio.playSe('click');
        selectedMode = btn.dataset.mode as GameModeId;
        ensureModeBackground(selectedMode);
        root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((other) => {
          const active = other.dataset.mode === selectedMode;
          other.classList.toggle('active', active);
          other.setAttribute('aria-pressed', String(active));
        });
        root.querySelector<HTMLElement>('#modeTagline')!.textContent = MODES[selectedMode].subtitle;
        root.querySelector<HTMLElement>('#selectedBest')!.textContent = String(
          saveData.bestByMode[selectedMode],
        );
        root.querySelector<HTMLElement>('#selectedCombo')!.textContent = String(
          saveData.maxComboByMode[selectedMode],
        );
      },
      { signal },
    );
  });

  root.querySelector<HTMLButtonElement>('#playBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      startPlayScreen(selectedMode);
    },
    { signal },
  );

  // Animate Amaterasu preview on title
  const previewCanvas = root.querySelector<HTMLCanvasElement>('#titlePreview')!;
  const walkFrames = [1, 2, 3, 4] as const;
  const renderPreview = (now: number) => {
    if (currentScreen !== 'TITLE') return;
    const ctx = previewCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      const step = Math.floor(now / 150) % walkFrames.length;
      const bounce = -Math.abs(Math.sin(now / 150)) * 3;
      drawAmaterasuFrame(ctx, {
        form: 'normal',
        frameIndex: walkFrames[step]!,
        x: previewCanvas.width / 2,
        y: previewCanvas.height * 0.54,
        size: 102,
        facing: 1,
        bounceY: bounce,
      });
    }
    previewRafId = requestAnimationFrame(renderPreview);
  };
  previewRafId = requestAnimationFrame(renderPreview);
}

/* ==================== PLAY SCREEN ==================== */

function startPlayScreen(mode: GameModeId): void {
  cleanupScreen();
  currentScreen = 'PLAY';
  document.body.classList.add('playing-lock');

  ensureAmaterasuSprite('normal');
  ensureModeBackground(mode);
  ensureTextbookFontsLoaded();
  renderer.resetEffects();
  engine = new KanaDropEngine(mode, Date.now());
  audio.playModeBgm(mode);
  audio.playCountdownSound();

  lastHudScore = -1;
  lastHudLives = -1;
  lastHudTime = -1;
  lastHudPrompt = '';
  lastHudCombo = -1;
  lastHudMult = -1;

  const abort = new AbortController();
  screenAbort = abort;
  const { signal } = abort;
  const modeDef = MODES[mode];
  const s = audio.getSettings();

  root.innerHTML = `
    <main class="play-screen">
      <header class="hud-bar">
        <div class="hud-group">
          <span class="hud-label">SCORE</span>
          <strong id="hudScore" class="hud-value">0</strong>
        </div>

        <div id="hudHearts" class="hud-hearts" aria-label="Lives">♥ ♥ ♥</div>

        <div class="hud-group right">
          <span class="hud-label">TIME</span>
          <strong id="hudTime" class="hud-time">60</strong>
        </div>

        <div class="hud-actions">
          <button id="hudBgmBtn" class="hud-icon-btn ${s.bgmMuted ? 'muted' : ''}" type="button" aria-label="${s.bgmMuted ? 'Unmute BGM' : 'Mute BGM'}">${s.bgmMuted ? '🔇' : '🔊'}</button>
          <button id="hudPauseBtn" class="hud-icon-btn" type="button" aria-label="Pause">Ⅱ</button>
        </div>
      </header>

      <section class="prompt-bar" aria-live="polite">
        <span class="prompt-mode-tag">${modeDef.title}</span>
        <div id="promptText" class="prompt-text" lang="ja">—</div>
        <div id="comboPill" class="combo-pill">
          <small>COMBO</small>
          <strong id="comboValue">0</strong>
        </div>
      </section>

      <div class="playfield-wrap">
        <canvas id="playCanvas" class="playfield-canvas" aria-label="Kana Drop playfield"></canvas>

        <div id="pauseOverlay" class="pause-overlay" role="dialog" aria-modal="true" aria-labelledby="pauseHeading" hidden>
          <div class="pause-card">
            <h2 id="pauseHeading">PAUSED</h2>
            <button id="resumeBtn" class="btn-primary" type="button">RESUME</button>
            <div class="pause-audio-row">
              <button id="pauseBgmBtn" class="btn-secondary ${s.bgmMuted ? 'muted' : ''}" type="button">${s.bgmMuted ? 'BGM: OFF' : 'BGM: ON'}</button>
              <button id="pauseSeBtn" class="btn-secondary ${s.seMuted ? 'muted' : ''}" type="button">${s.seMuted ? 'SE: OFF' : 'SE: ON'}</button>
            </div>
            <button id="pauseRetryBtn" class="btn-gold" type="button">RETRY</button>
            <button id="pauseTitleBtn" class="btn-secondary" type="button">RETIRE</button>
          </div>
        </div>
      </div>

      <div class="control-deck" role="group" aria-label="Movement Controls">
        <button id="moveLeftBtn" class="move-btn" type="button" aria-label="Move Left">◀ LEFT</button>
        <button id="moveRightBtn" class="move-btn" type="button" aria-label="Move Right">RIGHT ▶</button>
      </div>
    </main>
  `;

  playHud = {
    canvas: root.querySelector<HTMLCanvasElement>('#playCanvas')!,
    score: root.querySelector<HTMLElement>('#hudScore')!,
    hearts: root.querySelector<HTMLElement>('#hudHearts')!,
    time: root.querySelector<HTMLElement>('#hudTime')!,
    prompt: root.querySelector<HTMLElement>('#promptText')!,
    comboPill: root.querySelector<HTMLElement>('#comboPill')!,
    comboValue: root.querySelector<HTMLElement>('#comboValue')!,
    pauseOverlay: root.querySelector<HTMLElement>('#pauseOverlay')!,
    bgmBtn: root.querySelector<HTMLButtonElement>('#hudBgmBtn')!,
    pauseBgmBtn: root.querySelector<HTMLButtonElement>('#pauseBgmBtn')!,
    pauseSeBtn: root.querySelector<HTMLButtonElement>('#pauseSeBtn')!,
    leftBtn: root.querySelector<HTMLButtonElement>('#moveLeftBtn')!,
    rightBtn: root.querySelector<HTMLButtonElement>('#moveRightBtn')!,
  };

  // Prevent accidental context menu / drag on mobile hold
  root.querySelector<HTMLElement>('.play-screen')!.addEventListener(
    'contextmenu',
    (e) => e.preventDefault(),
    { signal },
  );

  // HUD & Pause buttons
  playHud.bgmBtn.addEventListener('click', toggleBgmMute, { signal });
  playHud.pauseBgmBtn.addEventListener('click', toggleBgmMute, { signal });
  playHud.pauseSeBtn.addEventListener('click', toggleSeMute, { signal });

  root.querySelector<HTMLButtonElement>('#hudPauseBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      togglePause();
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#resumeBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      resumePlay();
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#pauseRetryBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      startPlayScreen(selectedMode);
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#pauseTitleBtn')!.addEventListener(
    'click',
    () => {
      if (!window.confirm('Retire and return to the title screen?')) return;
      audio.unlock();
      audio.playSe('click');
      showTitleScreen();
    },
    { signal },
  );

  // Low-latency hold-to-move pointer handlers with pointer capture
  bindHoldButton(playHud.leftBtn, 'left', activeLeftPointers, signal);
  bindHoldButton(playHud.rightBtn, 'right', activeRightPointers, signal);

  // Keyboard controls
  window.addEventListener(
    'keydown',
    (e) => {
      if (currentScreen !== 'PLAY') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        audio.unlock();
        keyInput.left = true;
        playHud?.leftBtn.classList.add('pressed');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        audio.unlock();
        keyInput.right = true;
        playHud?.rightBtn.classList.add('pressed');
      } else if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && !e.repeat) {
        e.preventDefault();
        togglePause();
      }
    },
    { signal },
  );

  window.addEventListener(
    'keyup',
    (e) => {
      if (currentScreen !== 'PLAY') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        keyInput.left = false;
        if (!pointerInput.left) playHud?.leftBtn.classList.remove('pressed');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        keyInput.right = false;
        if (!pointerInput.right) playHud?.rightBtn.classList.remove('pressed');
      }
    },
    { signal },
  );

  // Resize observer keeps canvas crisp immediately when viewport changes
  if (typeof ResizeObserver !== 'undefined') {
    playResizeObserver = new ResizeObserver(() => {
      if (currentScreen === 'PLAY' && engine && playHud) {
        renderer.render(playHud.canvas, engine.getSnapshot());
      }
    });
    playResizeObserver.observe(playHud.canvas);
  }

  // Initial draw & start main loop
  const initialSnap = engine.getSnapshot();
  updatePlayHud(initialSnap);
  renderer.render(playHud.canvas, initialSnap);

  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(gameLoop);
}

function bindHoldButton(
  button: HTMLButtonElement,
  side: 'left' | 'right',
  pointerSet: Set<number>,
  signal: AbortSignal,
): void {
  const release = (e: PointerEvent) => {
    if (!pointerSet.has(e.pointerId)) return;
    pointerSet.delete(e.pointerId);
    pointerInput[side] = pointerSet.size > 0;
    if (!pointerInput[side] && !keyInput[side]) {
      button.classList.remove('pressed');
    }
  };

  button.addEventListener(
    'pointerdown',
    (e) => {
      e.preventDefault();
      audio.unlock();
      pointerSet.add(e.pointerId);
      pointerInput[side] = true;
      button.classList.add('pressed');
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    },
    { signal },
  );

  button.addEventListener('pointerup', release, { signal });
  button.addEventListener('pointercancel', release, { signal });
  button.addEventListener('lostpointercapture', release, { signal });
}

function pausePlay(): void {
  if (!engine || currentScreen !== 'PLAY') return;
  if (engine.pause()) {
    audio.stopCountdownSound();
    resetInputState();
    if (playHud) playHud.pauseOverlay.hidden = false;
  }
}

function resumePlay(): void {
  if (!engine || currentScreen !== 'PLAY') return;
  if (engine.resume()) {
    if (playHud) playHud.pauseOverlay.hidden = true;
    lastFrameTime = performance.now();
  }
}

function togglePause(): void {
  if (!engine || currentScreen !== 'PLAY') return;
  const snap = engine.getSnapshot();
  if (snap.phase === 'PAUSED') {
    resumePlay();
  } else {
    pausePlay();
  }
}

function gameLoop(now: number): void {
  if (currentScreen !== 'PLAY' || !engine || !playHud) return;

  const dt = Math.min(C.maxDeltaSec, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  const snapBefore = engine.getSnapshot();
  if (snapBefore.phase !== 'PAUSED' && snapBefore.phase !== 'FINISHED') {
    const events = engine.step(dt, {
      left: keyInput.left || pointerInput.left,
      right: keyInput.right || pointerInput.right,
    });
    handleEngineAudio(events);
    renderer.handleEvents(events);
    renderer.updateEffects(dt);
  }

  const snap = engine.getSnapshot();
  updatePlayHud(snap);
  renderer.render(playHud.canvas, snap);

  if (snap.phase === 'FINISHED') {
    const result = engine.getRunResult();
    if (result) {
      lastResult = result;
      lastCommit = commitRunResult(result);
      saveData = lastCommit.save;
      // Short dramatic beat so the player sees the final catch/KO frame
      const delayMs = result.endReason === 'game_over' ? 520 : 320;
      const doneTimer = window.setTimeout(() => {
        if (currentScreen === 'PLAY') {
          showResultScreen();
        }
      }, delayMs);
      screenAbort?.signal.addEventListener('abort', () => clearTimeout(doneTimer), { once: true });
      return;
    }
  }

  rafId = requestAnimationFrame(gameLoop);
}

function handleEngineAudio(events: readonly EngineEvent[]): void {
  for (const ev of events) {
    switch (ev.type) {
      case 'game_start':
        audio.stopCountdownSound();
        break;
      case 'catch_correct':
        audio.playSe('correct');
        break;
      case 'combo_milestone':
        if (ev.milestone.tier === 'special') audio.playSe('combo20');
        else if (ev.milestone.tier === 'flashy') audio.playSe('combo10');
        else if (ev.milestone.tier === 'multiplier') audio.playSe('combo5');
        else audio.playSe('combo3');
        break;
      case 'catch_wrong':
        audio.playSe('wrong');
        break;
      case 'miss_correct':
        audio.playSe('miss');
        break;
      default:
        break;
    }
  }
}

function updatePlayHud(snap: EngineSnapshot): void {
  if (!playHud) return;

  if (snap.score !== lastHudScore) {
    lastHudScore = snap.score;
    playHud.score.textContent = String(snap.score);
  }

  if (snap.lives !== lastHudLives) {
    lastHudLives = snap.lives;
    const filled = '♥'.repeat(snap.lives);
    const empty = '♥'.repeat(Math.max(0, snap.maxLives - snap.lives));
    playHud.hearts.innerHTML = `${filled}${empty ? `<span class="lost">${empty}</span>` : ''}`;
    playHud.hearts.setAttribute('aria-label', `Lives ${snap.lives} of ${snap.maxLives}`);
  }

  const timeInt = Math.ceil(snap.timeLeftSec);
  if (timeInt !== lastHudTime) {
    lastHudTime = timeInt;
    playHud.time.textContent = String(timeInt);
    playHud.time.classList.toggle('low', timeInt <= 10 && snap.phase === 'PLAYING');
  }

  const promptText = snap.currentQuestion?.prompt ?? '—';
  if (promptText !== lastHudPrompt) {
    lastHudPrompt = promptText;
    playHud.prompt.textContent = promptText;
  }

  if (snap.combo !== lastHudCombo || snap.multiplier !== lastHudMult) {
    lastHudCombo = snap.combo;
    lastHudMult = snap.multiplier;
    const multTag = snap.multiplier > 1 ? ` · x${snap.multiplier}` : '';
    playHud.comboValue.textContent = `${snap.combo}${multTag}`;
    playHud.comboPill.classList.toggle('fever', snap.combo >= 10);
  }
}

/* ==================== RESULT SCREEN ==================== */

function showResultScreen(): void {
  cleanupScreen();
  currentScreen = 'RESULT';

  const result = lastResult;
  const commit = lastCommit;
  if (!result || !commit) {
    showTitleScreen();
    return;
  }

  const abort = new AbortController();
  screenAbort = abort;
  const { signal } = abort;
  const modeDef = MODES[result.mode];
  const totalCatches = result.correctCount + result.wrongCount;
  const accuracy = totalCatches > 0 ? Math.round((result.correctCount / totalCatches) * 100) : 0;
  const isTimeUp = result.endReason === 'time_up';
  const modeBest = commit.save.bestByMode[result.mode];

  root.innerHTML = `
    <main class="screen result-screen">
      <section class="pixel-card result-card">
        <p class="eyebrow">${C.brandName} · ${modeDef.title}</p>

        <div class="result-header">
          <canvas id="resultChar" class="result-char-canvas" width="128" height="128" aria-hidden="true"></canvas>
          <div class="result-heading">
            <h1>${isTimeUp ? 'TIME UP!' : 'GAME OVER'}</h1>
            ${commit.isNewBest ? '<span class="new-best-badge">★ NEW BEST! ★</span>' : ''}
          </div>
        </div>

        <div class="final-score-box">
          <small>FINAL SCORE</small>
          <strong>${result.score}</strong>
        </div>

        <div class="result-stats-grid">
          <div class="stat-tile">
            <span>CORRECT</span>
            <b>${result.correctCount}</b>
          </div>
          <div class="stat-tile">
            <span>MAX COMBO</span>
            <b>${result.maxCombo}</b>
          </div>
          <div class="stat-tile">
            <span>BEST</span>
            <b>${modeBest}</b>
          </div>
        </div>

        <p class="result-subline">
          Catch accuracy ${totalCatches ? accuracy + '%' : '—'} (${result.correctCount}/${totalCatches})
          · Missed ${result.missedCorrectCount} · Wrong ${result.wrongCount}
        </p>

        <div class="result-actions">
          <button id="retryBtn" class="btn-primary" type="button">RETRY</button>
          <button id="modeSelectBtn" class="btn-secondary" type="button">MODES</button>
        </div>

        ${result.mistakes.length ? `
          <table class="review">
            <caption>Recent mistakes · newest first</caption>
            <thead><tr><th>Prompt</th><th>Caught</th><th>Correct</th></tr></thead>
            <tbody>${result.mistakes.slice(0, 3).map(mistake => `
              <tr><td>${mistake.prompt}</td><td>${mistake.caught}</td><td>${mistake.answer}</td></tr>
            `).join('')}</tbody>
          </table>
        ` : ''}

        <div class="share-panel">
          <button id="shareBtn" class="btn-gold" type="button">↗ SHARE RESULT</button>
          <div class="share-links-row">
            <button id="savePngBtn" class="btn-secondary" type="button">PNG</button>
            <button id="copyShareBtn" class="btn-secondary" type="button">COPY</button>
            <a id="shareXLink" class="btn-secondary" target="_blank" rel="noopener noreferrer">X</a>
            <a id="shareLineLink" class="btn-secondary" target="_blank" rel="noopener noreferrer">LINE</a>
          </div>
          <div id="shareStatus" class="share-status" role="status" aria-live="polite"></div>
        </div>
      </section>
    </main>
  `;

  // Draw character expression on result card
  const resultChar = root.querySelector<HTMLCanvasElement>('#resultChar')!;
  const charFrame = result.endReason === 'game_over' ? 13 : result.maxCombo >= 10 ? 10 : 5;
  const charForm: 'normal' | 'super' = result.maxCombo >= 20 ? 'super' : 'normal';
  const drawResultPose = () => {
    if (currentScreen !== 'RESULT') return;
    const ctx = resultChar.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, resultChar.width, resultChar.height);
      drawAmaterasuFrame(ctx, {
        form: charForm,
        frameIndex: charFrame,
        x: resultChar.width / 2,
        y: resultChar.height * 0.54,
        size: 108,
        facing: 1,
      });
    }
    previewRafId = requestAnimationFrame(drawResultPose);
  };
  previewRafId = requestAnimationFrame(drawResultPose);

  // Actions
  root.querySelector<HTMLButtonElement>('#retryBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      startPlayScreen(selectedMode);
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#modeSelectBtn')!.addEventListener(
    'click',
    () => {
      audio.unlock();
      audio.playSe('click');
      showTitleScreen();
    },
    { signal },
  );

  // Share wiring via @kami-nihongo/share-engine
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const gameUrl = isLocal ? C.gamesHubUrl : location.href.split(/[?#]/)[0]!;
  const shareData: ShareResultData = {
    gameName: `${C.gameTitle} (${modeDef.title})`,
    brandName: C.brandName,
    gameUrl,
    title: commit.isNewBest ? `NEW BEST! ${result.score}` : `SCORE ${result.score}`,
    stats: [
      { label: 'Mode', value: modeDef.title },
      { label: 'Score', value: result.score },
      { label: 'Correct', value: result.correctCount },
      { label: 'Max Combo', value: result.maxCombo },
    ],
    accent: modeDef.accentColor,
  };

  const shareText = `${formatShareText(shareData)}\n${gameUrl}`;
  const shareStatus = root.querySelector<HTMLElement>('#shareStatus')!;

  root.querySelector<HTMLAnchorElement>('#shareXLink')!.href =
    `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
  root.querySelector<HTMLAnchorElement>('#shareLineLink')!.href =
    `https://line.me/R/msg/text/?${encodeURIComponent(shareText)}`;

  root.querySelector<HTMLButtonElement>('#shareBtn')!.addEventListener(
    'click',
    async () => {
      audio.playSe('click');
      try {
        const png = await createResultPng(shareData).catch(() => undefined);
        const outcome = await shareResult(shareData, png);
        shareStatus.textContent = outcome === 'shared' ? 'Shared!' : 'Copied result to clipboard!';
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          shareStatus.textContent = 'Could not share automatically. Try Copy or X/LINE.';
        }
      }
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#savePngBtn')!.addEventListener(
    'click',
    async () => {
      audio.playSe('click');
      try {
        const png = await createResultPng(shareData);
        downloadPng(png, `kana-drop-${result.mode}-${result.score}.png`);
        shareStatus.textContent = 'Result PNG downloaded!';
      } catch {
        shareStatus.textContent = 'Could not create PNG image.';
      }
    },
    { signal },
  );

  root.querySelector<HTMLButtonElement>('#copyShareBtn')!.addEventListener(
    'click',
    async () => {
      audio.playSe('click');
      try {
        await navigator.clipboard.writeText(shareText);
        shareStatus.textContent = 'Copied to clipboard!';
      } catch {
        shareStatus.textContent = shareText;
      }
    },
    { signal },
  );
  root.querySelector<HTMLElement>('.share-panel')!.remove();
  window.KamiGameResults?.mount(root.querySelector<HTMLElement>('.result-screen')!, {
    gameId: 'kana-drop',
    gameName: C.gameTitle,
    gameUrl,
    language: document.documentElement.lang || 'en',
    backgroundAsset: new URL('../../../asset/background/6.webp', import.meta.url).href,
    characterAsset: [
      { src: charForm === 'super' ? new URL('../../../asset/charactor/amaterasu/super.png', import.meta.url).href : new URL('../../../asset/charactor/amaterasu/nomal.png', import.meta.url).href, frameWidth: 256, frameHeight: 256, frameIndex: charFrame, stripWhiteBg: false },
    ],
    primaryMetric: { label: 'SCORE', value: result.score },
    secondaryMetrics: [
      { label: 'CORRECT', value: result.correctCount },
      { label: 'MAX COMBO', value: result.maxCombo },
      { label: 'ACCURACY', value: totalCatches ? `${accuracy}%` : '—' },
    ],
    achievementMessage: commit.isNewBest ? 'NEW BEST!' : isTimeUp ? 'TIME UP!' : 'GAME OVER',
    retryButton: root.querySelector<HTMLButtonElement>('#retryBtn')!,
    titleButton: root.querySelector<HTMLButtonElement>('#modeSelectBtn')!,
  });

}

/* ==================== GLOBAL LIFECYCLE ==================== */

// Pause automatically & clear inputs when tab moves to background
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetInputState();
    audio.pauseBgmForBackground();
    if (currentScreen === 'PLAY') {
      pausePlay();
    }
  } else {
    audio.resumeBgmFromBackground();
  }
});

window.addEventListener('blur', () => {
  resetInputState();
  if (currentScreen === 'PLAY') {
    pausePlay();
  }
});

// Boot title screen
showTitleScreen();
