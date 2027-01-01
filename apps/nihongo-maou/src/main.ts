import '../../../asset/js/shared-result/game-results';
import './style.css';
import { BattleAudio } from './audio.js';
import { BattleEngine } from './battleEngine.js';
import { DEFAULT_BATTLE_CONFIG, MAX_DELTA_CLAMP_MS } from './data/battleConfig.js';
import { CHARACTER_DEFINITIONS, getFormDefinition } from './data/characters.js';
import { QUESTIONS_BY_LEVEL } from './data/questions.js';
import {
  commitBattleResult,
  loadPersonalBest,
  loadUserPreferences,
  saveUserPreferences,
  type PersonalBestCommitOutcome,
  type UserPreferences,
} from './persistence.js';
import { getQuestionEpPreview, validateQuestionPool } from './questionAdapter.js';
import { BattlefieldRenderer } from './renderer.js';
import {
  SUPPORTED_TUTORIAL_LANGS,
  TUTORIAL_COPY,
  TUTORIAL_LANG_LABELS,
  detectInitialTutorialLang,
  hasSeenGuidedTutorial,
  markGuidedTutorialSeen,
  saveTutorialLang,
  type TutorialLang,
  type TutorialTargetKey,
} from './tutorial.js';
import type {
  AllyUnitState,
  AnswerLogEntry,
  BattlePhase,
  BattleSnapshot,
  ReadingLevel,
} from './types.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatSecOneDecimal(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}秒`;
}

function canUseFullscreen(): boolean {
  return (
    typeof document !== 'undefined' &&
    Boolean(document.fullscreenEnabled) &&
    typeof document.documentElement?.requestFullscreen === 'function'
  );
}

async function toggleLandscapeFullscreen(): Promise<boolean> {
  if (!canUseFullscreen()) return false;
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return true;
    }
    await document.documentElement.requestFullscreen();
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape').catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

function runnerBackHref(): string {
  if (typeof location !== 'undefined' && location.pathname.includes('/dist/')) {
    return '../../../index.html';
  }
  return '../../index.html';
}

class NihongoMaouApp {
  private readonly root: HTMLElement;
  private readonly engine: BattleEngine;
  private readonly audio: BattleAudio;
  private prefs: UserPreferences;

  private selectedLevel: ReadingLevel = 'N5';
  private setupError: string | null = null;
  private tutorialOpen = false;
  private tutorialStep = 0;
  private tutorialLang: TutorialLang = detectInitialTutorialLang();
  private tutorialPausedBattle = false;
  private showPostQuestionSkillCoach = false;
  private showRetireConfirm = false;
  private portraitTipDismissed = false;
  private reviewFilter: 'wrong_first' | 'all' = 'wrong_first';
  private retryDrill: {
    entries: AnswerLogEntry[];
    index: number;
    selectedChoiceId: string | null;
    correctCount: number;
    finished: boolean;
  } | null = null;
  private lastCommitOutcome: PersonalBestCommitOutcome | null = null;
  private returnToResultDetails = false;

  private canvas: HTMLCanvasElement | null = null;
  private renderer: BattlefieldRenderer | null = null;
  private rafId: number | null = null;
  private lastFrameMs = 0;

  private lastRenderedSignature = '';
  private lastPlayedBgmKey = '';
  private lastSeenResolutionActionId = -1;
  private lastSeenFeedbackId = '';
  private lastObservedEp = -1;
  private epFlashUntilMs = 0;
  private storyBannerText = '';
  private storyBannerUntilMs = 0;
  private lastWaveAnnounced = -1;
  private lastCommittedSessionId = -1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.prefs = loadUserPreferences();
    this.audio = new BattleAudio({
      bgmMuted: this.prefs.bgmMuted,
      seMuted: this.prefs.seMuted,
    });
    this.engine = new BattleEngine({ level: this.selectedLevel });

    this.bindGlobalListeners();
    this.renderFull();
    this.startLoop();
  }

  private bindGlobalListeners(): void {
    document.addEventListener('visibilitychange', () => {
      const hidden = document.hidden;
      this.audio.setHidden(hidden);
      if (hidden) {
        const phase = this.engine.getPhase();
        if (
          phase !== 'SETUP' &&
          phase !== 'RESULT' &&
          phase !== 'REVIEW' &&
          !this.engine.isPaused()
        ) {
          this.engine.pause();
          this.renderBattleDom(this.engine.getSnapshot());
        }
      }
      this.lastFrameMs = performance.now();
    });

    window.addEventListener('pagehide', () => {
      this.stopLoop();
      this.audio.stopBgm();
    });

    // Unlock Web Audio on first user interaction
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });

    window.addEventListener('keydown', (ev) => {
      if (!this.tutorialOpen) return;
      const stepsLen = TUTORIAL_COPY[this.tutorialLang].steps.length;
      if (ev.code === 'ArrowRight' || ev.code === 'Enter' || ev.code === 'Space') {
        ev.preventDefault();
        this.audio.playSe('click');
        if (this.tutorialStep < stepsLen - 1) {
          this.tutorialStep += 1;
          this.refreshTutorialView();
        } else {
          this.closeTutorial();
        }
      } else if (ev.code === 'ArrowLeft') {
        if (this.tutorialStep > 0) {
          ev.preventDefault();
          this.audio.playSe('click');
          this.tutorialStep -= 1;
          this.refreshTutorialView();
        }
      } else if (ev.code === 'Escape') {
        ev.preventDefault();
        this.audio.playSe('click');
        this.closeTutorial();
      }
    });
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastFrameMs = performance.now();

    const frame = (now: number) => {
      const rawDelta = Math.max(0, now - this.lastFrameMs);
      this.lastFrameMs = now;
      const clampedDelta = Math.min(rawDelta, MAX_DELTA_CLAMP_MS);

      const prevPhase = this.engine.getPhase();
      const snapshot = this.engine.step(clampedDelta);
      this.handleEngineSideEffects(prevPhase, snapshot, now);

      if (snapshot.phase !== 'SETUP' && snapshot.phase !== 'RESULT' && snapshot.phase !== 'REVIEW') {
        if (this.renderer) {
          this.renderer.render(snapshot, this.prefs.enemyOnLeft, now);
        }
        this.updateLiveHudAndDom(snapshot, now);
      }

      this.rafId = requestAnimationFrame(frame);
    };

    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private handleEngineSideEffects(
    prevPhase: BattlePhase,
    snapshot: BattleSnapshot,
    now: number,
  ): void {
    // BGM management (lazy)
    const desiredBgm =
      snapshot.phase === 'SETUP' || snapshot.phase === 'RESULT' || snapshot.phase === 'REVIEW'
        ? 'title'
        : snapshot.bgmKey;
    if (desiredBgm !== this.lastPlayedBgmKey) {
      this.lastPlayedBgmKey = desiredBgm;
      this.audio.playBgm(desiredBgm);
    }

    // Story banter toast on Wave 1 & Wave 3 (wait until tutorial/pause ends so it isn't missed)
    if (
      snapshot.phase === 'RUNNING' &&
      !snapshot.paused &&
      snapshot.waveIndex !== this.lastWaveAnnounced
    ) {
      this.lastWaveAnnounced = snapshot.waveIndex;
      if (snapshot.waveIndex === 0) {
        this.storyBannerText =
          'ジェリンネ「私以外の魔王なんて認めません！みなさん、さっさと片づけますよ！」';
        this.storyBannerUntilMs = now + 4500;
      } else if (snapshot.waveIndex === 1) {
        this.storyBannerText = '大鬼が立ちはだかる！ ゾラ「全体攻撃に気をつけて！」';
        this.storyBannerUntilMs = now + 4200;
      } else if (snapshot.waveIndex === 2) {
        this.storyBannerText =
          '六臂言魔「言葉を知らぬ者よ、我が曼荼羅を砕けるか！」 ジェリンネ「いきますよ！」';
        this.storyBannerUntilMs = now + 5000;
      }
    }

    // Play SE on new resolution
    if (
      snapshot.activeResolution &&
      snapshot.activeResolution.actionId !== this.lastSeenResolutionActionId
    ) {
      this.lastSeenResolutionActionId = snapshot.activeResolution.actionId;
      const evs = snapshot.activeResolution.events;
      if (evs.some((e) => e.kind === 'transform')) {
        this.audio.playSe('transform');
      } else if (evs.some((e) => e.kind === 'shadow_clone')) {
        this.audio.playSe('guard');
      } else if (evs.some((e) => e.kind === 'damage')) {
        this.audio.playSe('hit');
      } else {
        this.audio.playSe('skill');
      }
    }

    // Play SE on question feedback
    if (
      snapshot.activeFeedback &&
      snapshot.activeFeedback.encounterId !== this.lastSeenFeedbackId
    ) {
      this.lastSeenFeedbackId = snapshot.activeFeedback.encounterId;
      this.audio.playSe(snapshot.activeFeedback.isCorrect ? 'correct' : 'hit');
    }

    // Transition to RESULT -> commit personal best once per sessionId & re-render full view
    if (
      snapshot.phase === 'RESULT' &&
      snapshot.result &&
      this.lastCommittedSessionId !== snapshot.sessionId
    ) {
      this.lastCommittedSessionId = snapshot.sessionId;
      this.lastCommitOutcome = commitBattleResult(snapshot.result);
      this.reviewFilter = snapshot.result.wrongCount > 0 ? 'wrong_first' : 'all';
      if (snapshot.result.outcome === 'victory') {
        this.audio.playSe('victory');
      }
      this.renderFull();
      return;
    }

    if (prevPhase !== snapshot.phase && (snapshot.phase === 'RESULT' || snapshot.phase === 'REVIEW' || snapshot.phase === 'SETUP')) {
      this.renderFull();
    }
  }

  private startNewBattle(level: ReadingLevel): void {
    const validation = validateQuestionPool(QUESTIONS_BY_LEVEL[level], level);
    if (!validation.valid) {
      this.setupError = validation.errors.join(' / ');
      this.renderFull();
      return;
    }

    this.setupError = null;
    this.showRetireConfirm = false;
    this.tutorialOpen = false;
    this.tutorialStep = 0;
    this.tutorialPausedBattle = false;
    this.showPostQuestionSkillCoach = false;
    this.retryDrill = null;
    this.lastWaveAnnounced = -1;
    this.lastSeenResolutionActionId = -1;
    this.lastSeenFeedbackId = '';
    this.lastCommitOutcome = null;
    this.audio.unlock();
    this.audio.playSe('click');

    this.engine.startBattle(level);
    // Open the guided battle tutorial immediately before any ATB fills on first play.
    if (!hasSeenGuidedTutorial()) {
      this.engine.pause();
      this.tutorialOpen = true;
      this.tutorialStep = 0;
      this.tutorialPausedBattle = true;
    }
    this.renderFull();
  }

  private renderFull(): void {
    const snapshot = this.engine.getSnapshot();
    this.canvas = null;
    this.renderer = null;
    this.lastRenderedSignature = '';

    if (snapshot.phase === 'SETUP') {
      this.renderSetupScreen();
    } else if (snapshot.phase === 'RESULT') {
      this.renderResult1Screen(snapshot);
    } else if (snapshot.phase === 'REVIEW') {
      this.renderResult2Screen(snapshot);
    } else {
      this.mountBattleShell(snapshot);
    }
  }

  private renderSetupScreen(): void {
    const cfg = this.engine.config;
    const bestN5 = loadPersonalBest('N5', cfg.rulesVersion, cfg.questionSetVersion);
    const bestN4 = loadPersonalBest('N4', cfg.rulesVersion, cfg.questionSetVersion);

    const formatBest = (rec: ReturnType<typeof loadPersonalBest>) =>
      rec
        ? `自己ベスト：${rec.defeatTurns}ターン（正答${rec.correctCount}・生存${rec.survivorsCount}・${formatDuration(rec.battleElapsedMs)}）`
        : '自己ベスト：未記録';

    this.root.innerHTML = `
      ${this.portraitTipHtml()}
      <main class="setup-screen">
        <section class="setup-card">
          <div class="title-header">
            <a class="site-home" href="https://kamixnihongo.com/">⌂ ホームへ</a>
            <span class="title-kicker">Kami × Nihongo 和風リアルタイムバトル</span>
            <h1>日本語魔王</h1>
            <p class="title-sub">1プレイ約3〜5分（目安5〜8問）— 読解で技ポイントを貯めて必殺技で爽快討伐！</p>
          </div>

          <div class="story-box">
            <strong>【ものがたり】</strong><br>
            ヘッポコ魔王<strong>ジェリンネ</strong>は自分以外の魔王を認められず、<strong>日本語魔王「六臂言魔」</strong>に挑むが自力では勝てない。<br>
            アマテラス・ゾラ・海成を連れて、3つの波を突破する討伐バトルが始まる！
          </div>

          <div class="level-grid" role="radiogroup" aria-label="読解レベル選択">
            <button type="button" class="level-btn ${this.selectedLevel === 'N5' ? 'selected' : ''}" data-select-level="N5">
              <div class="level-btn-top">
                <span>JLPT N5 モード</span>
                <span class="level-tag">短文・日常会話</span>
              </div>
              <div class="level-desc">40〜100文字のやさしい読解（基準30秒で高ポイント）</div>
              <div class="level-best">${escapeHtml(formatBest(bestN5))}</div>
            </button>
            <button type="button" class="level-btn ${this.selectedLevel === 'N4' ? 'selected' : ''}" data-select-level="N4">
              <div class="level-btn-top">
                <span>JLPT N4 モード</span>
                <span class="level-tag">会話・案内文</span>
              </div>
              <div class="level-desc">80〜200文字のしっかり読解（基準45秒で高ポイント）</div>
              <div class="level-best">${escapeHtml(formatBest(bestN4))}</div>
            </button>
          </div>

          <div class="setup-options">
            <div class="option-group">
              <button type="button" class="chip-btn ${this.prefs.enemyOnLeft ? 'active' : ''}" data-layout="left">敵：左 / 味方：右</button>
              <button type="button" class="chip-btn ${!this.prefs.enemyOnLeft ? 'active' : ''}" data-layout="right">味方：左 / 敵：右</button>
            </div>
            <div class="option-group">
              <button type="button" class="chip-btn ${!this.prefs.bgmMuted ? 'active' : ''}" id="setup-bgm-btn">
                ${this.prefs.bgmMuted ? '🔇 BGM OFF' : '🔊 BGM ON'}
              </button>
              <button type="button" class="chip-btn" id="setup-tutorial-btn">📖 遊び方</button>
            </div>
          </div>

          <div class="setup-actions">
            <button type="button" class="btn-primary" id="start-battle-btn">⚔ 討伐を開始する（${this.selectedLevel}）</button>
            <a class="btn-link" href="${runnerBackHref()}">← ゲーム一覧へ</a>
          </div>

          ${this.setupError ? `<div class="error-banner">${escapeHtml(this.setupError)}</div>` : ''}

          <div class="party-preview">
            ${CHARACTER_DEFINITIONS.map((c) => {
              const f = getFormDefinition(c.initialFormId);
              return `
                <div class="party-preview-card">
                  <strong style="color:${f.accentColor}">${escapeHtml(f.displayName)}</strong>
                  <div>${escapeHtml(f.roleLabel)}</div>
                  <div style="color:var(--text-sub)">HP ${f.maxHp} / ATK ${f.atk} / SPD ${f.spd}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </main>
      ${this.tutorialOpen ? this.tutorialOverlayHtml(false) : ''}
    `;

    this.bindPortraitTip();

    this.root.querySelectorAll<HTMLButtonElement>('[data-select-level]').forEach((btn) => {
      btn.onclick = () => {
        this.audio.unlock();
        this.audio.playSe('click');
        this.selectedLevel = btn.dataset.selectLevel as ReadingLevel;
        this.setupError = null;
        this.renderSetupScreen();
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-layout]').forEach((btn) => {
      btn.onclick = () => {
        this.audio.playSe('click');
        const enemyOnLeft = btn.dataset.layout === 'left';
        this.prefs = saveUserPreferences({ enemyOnLeft });
        this.renderSetupScreen();
      };
    });

    const bgmBtn = this.root.querySelector<HTMLButtonElement>('#setup-bgm-btn');
    if (bgmBtn) {
      bgmBtn.onclick = () => {
        this.audio.unlock();
        const nextMuted = !this.prefs.bgmMuted;
        this.prefs = saveUserPreferences({ bgmMuted: nextMuted });
        this.audio.setBgmMuted(nextMuted);
        this.audio.playSe('click');
        this.renderSetupScreen();
      };
    }

    const tutBtn = this.root.querySelector<HTMLButtonElement>('#setup-tutorial-btn');
    if (tutBtn) {
      tutBtn.onclick = () => {
        this.audio.playSe('click');
        this.openTutorial(false);
      };
    }

    const startBtn = this.root.querySelector<HTMLButtonElement>('#start-battle-btn');
    if (startBtn) {
      startBtn.onclick = () => this.startNewBattle(this.selectedLevel);
    }

    if (this.tutorialOpen) {
      this.bindTutorialControls(this.root);
    }
  }

  private mountBattleShell(snapshot: BattleSnapshot): void {
    this.root.innerHTML = `
      ${this.portraitTipHtml()}
      <div class="battle-shell">
        <header class="battle-topbar">
          <div class="topbar-left">
            <span class="hud-pill wave" id="hud-wave"></span>
            <span class="hud-pill" id="hud-turns"></span>
          </div>
          <div class="topbar-right">
            ${canUseFullscreen() ? `<button type="button" class="icon-btn" id="btn-fullscreen" aria-label="横画面フルスクリーン">${document.fullscreenElement ? '✕' : '⛶'}</button>` : ''}
            <button type="button" class="icon-btn" id="btn-help" aria-label="遊び方">?</button>
            <button type="button" class="icon-btn" id="btn-bgm">${this.prefs.bgmMuted ? '🔇' : '🔊'}</button>
            <button type="button" class="icon-btn" id="btn-pause">⏸</button>
            <button type="button" class="icon-btn danger" id="btn-retire">⚑ リタイア</button>
          </div>
        </header>

        <section class="stage-wrap">
          <canvas class="stage-canvas" id="battle-canvas" width="960" height="440"></canvas>
          <div class="story-toast" id="story-toast" hidden></div>
        </section>

        <section class="ep-banner" id="ep-banner" aria-label="パーティ共有 技ポイント">
          <div class="ep-banner-label">
            <span class="ep-banner-title">⚡ 技ポイント</span>
            <span class="ep-banner-value" id="hud-ep-num"></span>
            <span class="ep-banner-max" id="hud-ep-max"></span>
          </div>
          <div class="ep-bar-track"><div class="ep-bar-fill" id="hud-ep-fill"></div></div>
        </section>

        <section class="battle-dock">
          <div class="party-grid" id="party-grid"></div>
          <div class="command-panel" id="command-panel"></div>
        </section>

        <div id="battle-overlays"></div>
      </div>
    `;

    this.bindPortraitTip();
    this.canvas = this.root.querySelector<HTMLCanvasElement>('#battle-canvas');
    if (this.canvas) {
      this.renderer = new BattlefieldRenderer(this.canvas);
      this.canvas.addEventListener('pointerdown', (ev) => {
        this.audio.unlock();
        this.handleCanvasTap(ev.clientX, ev.clientY);
      });
    }

    const fsBtn = this.root.querySelector<HTMLButtonElement>('#btn-fullscreen');
    if (fsBtn) {
      fsBtn.onclick = async () => {
        this.audio.playSe('click');
        await toggleLandscapeFullscreen();
        fsBtn.textContent = document.fullscreenElement ? '✕' : '⛶';
      };
    }

    this.root.querySelector<HTMLButtonElement>('#btn-help')!.onclick = () => {
      this.audio.unlock();
      this.audio.playSe('click');
      this.openTutorial(true);
    };

    this.root.querySelector<HTMLButtonElement>('#btn-bgm')!.onclick = () => {
      this.audio.unlock();
      const nextMuted = !this.prefs.bgmMuted;
      this.prefs = saveUserPreferences({ bgmMuted: nextMuted });
      this.audio.setBgmMuted(nextMuted);
      this.audio.playSe('click');
      const btn = this.root.querySelector<HTMLButtonElement>('#btn-bgm');
      if (btn) btn.textContent = nextMuted ? '🔇' : '🔊';
    };

    this.root.querySelector<HTMLButtonElement>('#btn-pause')!.onclick = () => {
      this.audio.playSe('click');
      if (this.engine.isPaused()) {
        this.engine.resume();
      } else {
        this.engine.pause();
      }
      this.renderBattleDom(this.engine.getSnapshot());
    };

    this.root.querySelector<HTMLButtonElement>('#btn-retire')!.onclick = () => {
      this.audio.playSe('click');
      if (!this.engine.isPaused()) {
        this.engine.pause();
      }
      this.showRetireConfirm = true;
      this.renderBattleDom(this.engine.getSnapshot());
    };

    this.renderBattleDom(snapshot);
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.renderer) return;
    const hit = this.renderer.hitTest(clientX, clientY);
    if (!hit) return;

    const snap = this.engine.getSnapshot();
    if (snap.paused) return;

    if (snap.phase === 'COMMAND' && hit.side === 'enemy') {
      // 通常攻撃は敵を直接タップして選べる
      if (this.engine.chooseNormalAttack(hit.id)) {
        this.audio.playSe('click');
        this.renderBattleDom(this.engine.getSnapshot());
      }
      return;
    }

    if (snap.phase === 'TARGET') {
      if (this.engine.confirmTarget(hit.id)) {
        this.audio.playSe('click');
        this.renderBattleDom(this.engine.getSnapshot());
      }
    }
  }

  private updateLiveHudAndDom(snapshot: BattleSnapshot, now: number): void {
    const waveEl = this.root.querySelector('#hud-wave');
    const turnsEl = this.root.querySelector('#hud-turns');
    const epNumEl = this.root.querySelector('#hud-ep-num');
    const epMaxEl = this.root.querySelector('#hud-ep-max');
    const epFillEl = this.root.querySelector<HTMLElement>('#hud-ep-fill');
    const epBannerEl = this.root.querySelector<HTMLElement>('#ep-banner');

    if (this.lastObservedEp >= 0 && snapshot.ep > this.lastObservedEp) {
      this.epFlashUntilMs = now + 700;
    }
    this.lastObservedEp = snapshot.ep;

    if (waveEl) waveEl.textContent = `Wave ${snapshot.waveIndex + 1}/${snapshot.totalWaves} · ${snapshot.level}`;
    if (turnsEl) turnsEl.textContent = `出題 ${snapshot.defeatTurns}問`;
    if (epNumEl) epNumEl.textContent = `${snapshot.ep}`;
    if (epMaxEl) epMaxEl.textContent = `/ ${snapshot.maxEp}`;
    if (epFillEl) epFillEl.style.width = `${(snapshot.ep / Math.max(1, snapshot.maxEp)) * 100}%`;
    if (epBannerEl) epBannerEl.classList.toggle('gain-flash', now < this.epFlashUntilMs);

    const toastEl = this.root.querySelector<HTMLElement>('#story-toast');
    if (toastEl) {
      const visible =
        now < this.storyBannerUntilMs &&
        snapshot.phase !== 'QUESTION' &&
        snapshot.phase !== 'FEEDBACK' &&
        !snapshot.paused;
      toastEl.hidden = !visible;
      if (visible) toastEl.textContent = this.storyBannerText;
    }

    // Update live answer EP preview while question is open (always showing exact actualEPGain + countdown)
    if (snapshot.phase === 'QUESTION' && snapshot.activeQuestion && !snapshot.paused) {
      const bonusEl = this.root.querySelector<HTMLElement>('#question-ep-preview');
      if (bonusEl) {
        const { text, soon } = this.formatEpPreview(snapshot);
        bonusEl.textContent = text;
        bonusEl.classList.toggle('soon', soon);
      }
    }

    // Update ally ATB bar fills smoothly in-place
    for (const ally of snapshot.allies) {
      const fill = this.root.querySelector<HTMLElement>(`[data-atb-fill="${ally.instanceId}"]`);
      if (fill) {
        fill.style.width = `${Math.min(100, Math.max(0, ally.atb))}%`;
        fill.classList.toggle('full', ally.atb >= 100);
      }
    }

    // Re-render structural dock/overlays only when meaningful battle state changes
    const signature = this.computeDomSignature(snapshot);
    if (signature !== this.lastRenderedSignature) {
      this.renderBattleDom(snapshot);
    }
  }

  private computeDomSignature(s: BattleSnapshot): string {
    const allySig = s.allies
      .map(
        (a) =>
          `${a.instanceId}:${a.formId}:${a.hp}:${a.alive}:${a.readyState}:${a.shadowClone}:${JSON.stringify(a.skillCooldowns)}:${a.statuses.map((st) => `${st.kind}${st.remainingActions}`).join(',')}`,
      )
      .join('|');
    const enemySig = s.enemies
      .map((e) => `${e.instanceId}:${e.hp}:${e.alive}:${e.tauntedByAllyId ?? ''}:${e.phase}`)
      .join('|');
    return [
      s.phase,
      s.paused,
      this.showRetireConfirm,
      this.tutorialOpen,
      this.tutorialStep,
      this.tutorialLang,
      this.showPostQuestionSkillCoach,
      s.waveIndex,
      s.ep,
      s.defeatTurns,
      s.activeActorId ?? '',
      s.commandDraft?.kind ?? '',
      s.commandDraft?.skillId ?? '',
      s.activeQuestion?.encounterId ?? '',
      s.activeFeedback?.encounterId ?? '',
      s.recentLog.length,
      allySig,
      enemySig,
    ].join('#');
  }

  private renderBattleDom(snapshot: BattleSnapshot): void {
    this.lastRenderedSignature = this.computeDomSignature(snapshot);
    this.renderPartyCards(snapshot);
    this.renderCommandPanel(snapshot);
    this.renderBattleOverlays(snapshot);
  }

  private renderPartyCards(snapshot: BattleSnapshot): void {
    const grid = this.root.querySelector('#party-grid');
    if (!grid) return;

    grid.innerHTML = snapshot.allies
      .map((ally) => {
        const form = getFormDefinition(ally.formId);
        const isActive = snapshot.activeActorId === ally.instanceId;
        const isTargetable =
          snapshot.phase === 'TARGET' &&
          Boolean(snapshot.commandDraft?.validTargetIds.includes(ally.instanceId));
        const hpRatio = ally.hp / Math.max(1, ally.maxHp);

        const icons: string[] = [];
        if (!ally.alive) {
          icons.push('<span class="st-pill ko">KO</span>');
        } else {
          if (ally.shadowClone) icons.push('<span class="st-pill clone">分身</span>');
          if (ally.statuses.some((st) => st.kind === 'slow')) {
            icons.push('<span class="st-pill slow">遅</span>');
          }
        }

        const classes = [
          'ally-card',
          isActive ? 'active' : '',
          isTargetable ? 'targetable' : '',
          !ally.alive ? 'dead' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return `
          <button type="button" class="${classes}" data-ally-card="${ally.instanceId}">
            <div class="ally-card-head">
              <span style="color:${form.accentColor}">${escapeHtml(form.shortName)}</span>
              <span class="ally-icons">${icons.join('')}</span>
            </div>
            <div class="bar-row">
              <div class="mini-track"><div class="mini-fill-hp ${hpRatio <= 0.3 ? 'low' : ''}" style="width:${hpRatio * 100}%"></div></div>
              <span>${ally.hp}/${ally.maxHp}</span>
            </div>
            <div class="bar-row">
              <div class="mini-track"><div class="mini-fill-atb ${ally.atb >= 100 ? 'full' : ''}" data-atb-fill="${ally.instanceId}" style="width:${ally.atb}%"></div></div>
              <span style="font-size:10px;color:var(--text-sub);white-space:nowrap">行動(Act)</span>
            </div>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-ally-card]').forEach((btn) => {
      btn.onclick = () => {
        const allyId = btn.dataset.allyCard!;
        const snap = this.engine.getSnapshot();
        if (snap.paused) return;

        if (snap.phase === 'TARGET') {
          if (this.engine.confirmTarget(allyId)) {
            this.audio.playSe('click');
            this.renderBattleDom(this.engine.getSnapshot());
          }
        }
      };
    });
  }

  private renderCommandPanel(snapshot: BattleSnapshot): void {
    const panel = this.root.querySelector('#command-panel');
    if (!panel) return;

    const activeAlly: AllyUnitState | undefined = snapshot.allies.find(
      (a) => a.instanceId === snapshot.activeActorId,
    );

    if (snapshot.phase === 'TARGET' && activeAlly && snapshot.commandDraft) {
      const form = getFormDefinition(activeAlly.formId);
      const draft = snapshot.commandDraft;
      const actionLabel =
        draft.kind === 'normal'
          ? '通常攻撃'
          : this.engine
              .getAllySkillUsability(activeAlly.instanceId)
              .find((u) => u.skill.skillId === draft.skillId)?.skill.name ?? '特殊技';

      const targetButtons = draft.validTargetIds
        .map((id) => {
          const enemy = snapshot.enemies.find((e) => e.instanceId === id);
          if (enemy) {
            const hostMark = snapshot.questionHostEnemyId === enemy.instanceId ? '📜 ' : '';
            return `<button type="button" class="target-pick-btn" data-pick-target="${enemy.instanceId}">${hostMark}${escapeHtml(enemy.name)} (HP ${enemy.hp}/${enemy.maxHp})</button>`;
          }
          const ally = snapshot.allies.find((a) => a.instanceId === id);
          if (ally) {
            const af = getFormDefinition(ally.formId);
            return `<button type="button" class="target-pick-btn" data-pick-target="${ally.instanceId}">${escapeHtml(af.displayName)} (HP ${ally.hp}/${ally.maxHp})</button>`;
          }
          return '';
        })
        .join('');

      panel.innerHTML = `
        <div class="cmd-header">
          <span class="cmd-actor-name">${escapeHtml(form.displayName)} — 対象選択</span>
          <button type="button" class="chip-btn" id="cmd-cancel-target">← 戻る（消費なし）</button>
        </div>
        <div class="target-box">
          <div class="target-prompt">「${escapeHtml(actionLabel)}」の対象をタップ（画面上のキャラでも選択可）</div>
          <div class="target-btn-grid">${targetButtons}</div>
        </div>
      `;

      panel.querySelector<HTMLButtonElement>('#cmd-cancel-target')!.onclick = () => {
        this.audio.playSe('click');
        this.engine.cancelTarget();
        this.renderBattleDom(this.engine.getSnapshot());
      };

      panel.querySelectorAll<HTMLButtonElement>('[data-pick-target]').forEach((btn) => {
        btn.onclick = () => {
          this.audio.playSe('click');
          this.engine.confirmTarget(btn.dataset.pickTarget!);
          this.renderBattleDom(this.engine.getSnapshot());
        };
      });
      return;
    }

    if (snapshot.phase === 'COMMAND' && activeAlly) {
      const form = getFormDefinition(activeAlly.formId);
      const skills = this.engine.getAllySkillUsability(activeAlly.instanceId);

      const showCoach = this.showPostQuestionSkillCoach && snapshot.defeatTurns >= 1;
      panel.innerHTML = `
        ${showCoach ? '<div class="coach-hint">✨ 技ポイントがたまった！下の特殊技をタップして大技を使ってみよう！</div>' : ''}
        <div class="cmd-header">
          <span class="cmd-actor-name">▶ ${escapeHtml(form.displayName)}</span>
          <button type="button" class="cmd-btn attack" id="cmd-normal">⚔ 通常攻撃（消費 0）</button>
        </div>
        <div class="skill-list">
          ${skills
            .map(
              (u) => `
              <button type="button" class="skill-btn" data-skill-id="${u.skill.skillId}" ${u.usable ? '' : 'disabled'}>
                <div class="skill-top">
                  <span>${escapeHtml(u.skill.name)}</span>
                  <span class="skill-ep ${u.skill.epCost === 0 ? 'free' : ''}">${u.skill.epCost === 0 ? '消費 0' : `消費 ${u.skill.epCost}`}</span>
                </div>
                <div class="skill-desc">${escapeHtml(u.skill.description)}${
                  !u.usable && u.reason ? ` · <span class="skill-reason">${escapeHtml(u.reason)}</span>` : ''
                }</div>
              </button>
            `,
            )
            .join('')}
        </div>
      `;

      panel.querySelector<HTMLButtonElement>('#cmd-normal')!.onclick = () => {
        this.audio.playSe('click');
        this.engine.chooseNormalAttack();
        this.renderBattleDom(this.engine.getSnapshot());
      };
      panel.querySelectorAll<HTMLButtonElement>('[data-skill-id]').forEach((btn) => {
        btn.onclick = () => {
          this.audio.playSe('click');
          this.showPostQuestionSkillCoach = false;
          this.engine.chooseSkill(btn.dataset.skillId!);
          this.renderBattleDom(this.engine.getSnapshot());
        };
      });
      return;
    }

    // RUNNING / RESOLVING / WAVE_TRANSITION clean single-line status
    const latest = snapshot.recentLog.at(-1) ?? snapshot.waveTitle;
    panel.innerHTML = `
      <div class="cmd-header">
        <span class="cmd-actor-name">${escapeHtml(snapshot.waveTitle)}</span>
      </div>
      <div class="idle-ticker">
        <div class="log-line">${escapeHtml(latest)}</div>
      </div>
    `;
  }

  private renderBattleOverlays(snapshot: BattleSnapshot): void {
    const container = this.root.querySelector('#battle-overlays');
    if (!container) return;

    // 1. Retire confirmation dialog
    if (this.showRetireConfirm) {
      this.clearTutorialFocus();
      container.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card modal-narrow">
            <h3>戦闘をリタイアしますか？</h3>
            <p>これまで回答した読解問題はリザルト・復習画面で確認できます。自己ベストは更新されません。</p>
            <div class="modal-actions">
              <button type="button" class="btn-primary" id="confirm-retire-yes">リタイアする</button>
              <button type="button" class="btn-secondary" id="confirm-retire-no">戦闘に戻る</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector<HTMLButtonElement>('#confirm-retire-yes')!.onclick = () => {
        this.audio.playSe('click');
        this.showRetireConfirm = false;
        this.engine.retire();
        this.renderFull();
      };
      container.querySelector<HTMLButtonElement>('#confirm-retire-no')!.onclick = () => {
        this.audio.playSe('click');
        this.showRetireConfirm = false;
        this.engine.resume();
        this.renderBattleDom(this.engine.getSnapshot());
      };
      return;
    }

    // 1.5 Guided battle tutorial (opens before ATB fills on first play, or anytime via '?')
    if (this.tutorialOpen) {
      container.innerHTML = this.tutorialOverlayHtml(true, snapshot);
      this.applyTutorialFocus(TUTORIAL_COPY[this.tutorialLang].steps[this.tutorialStep]?.target ?? null);
      this.bindTutorialControls(container);
      return;
    }
    this.clearTutorialFocus();

    // 2. Pause overlay (hides reading passage while paused!)
    if (snapshot.paused) {
      container.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card modal-narrow">
            <h3>⏸ 一時停止中</h3>
            <p>行動ゲージと回答時間は停止しています（停止中は問題文を非表示にしています）。</p>
            <div class="modal-actions">
              <button type="button" class="btn-primary" id="resume-battle-btn">▶ 再開する</button>
              <button type="button" class="btn-secondary" id="pause-retire-btn">⚑ リタイア</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector<HTMLButtonElement>('#resume-battle-btn')!.onclick = () => {
        this.audio.playSe('click');
        this.engine.resume();
        this.renderBattleDom(this.engine.getSnapshot());
      };
      container.querySelector<HTMLButtonElement>('#pause-retire-btn')!.onclick = () => {
        this.audio.playSe('click');
        this.showRetireConfirm = true;
        this.renderBattleDom(this.engine.getSnapshot());
      };
      return;
    }

    // 3. Reading Question / Feedback overlay
    if ((snapshot.phase === 'QUESTION' || snapshot.phase === 'FEEDBACK') && snapshot.activeQuestion) {
      const q = snapshot.activeQuestion;
      const fb = snapshot.activeFeedback;
      const epPreview = this.formatEpPreview(snapshot);

      container.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card" role="dialog" aria-modal="true" aria-label="日本語読解問題">
            <div class="question-header">
              <div class="question-meta">
                <span class="hud-pill wave">${snapshot.level} 読解</span>
                <span>📜 ${escapeHtml(q.enemyName)} の「${escapeHtml(q.intendedActionName)}」直前！</span>
                ${
                  fb
                    ? ''
                    : `<span id="question-ep-preview" class="ep-preview-pill ${epPreview.soon ? 'soon' : ''}">${escapeHtml(epPreview.text)}</span>`
                }
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="icon-btn" id="q-pause-btn">⏸ 停止</button>
                <button type="button" class="icon-btn danger" id="q-retire-btn">⚑ リタイア</button>
              </div>
            </div>

            <div class="question-passage">${escapeHtml(q.question.passage)}</div>
            <div class="question-prompt">Q. ${escapeHtml(q.question.prompt)}</div>

            <div class="choice-grid">
              ${q.displayedChoices
                .map((choice, idx) => {
                  let cls = 'choice-btn';
                  if (fb) {
                    if (choice.id === fb.correctChoiceId) cls += ' correct';
                    else if (choice.id === fb.selectedChoiceId && !fb.isCorrect) cls += ' wrong';
                  }
                  return `
                    <button type="button" class="${cls}" data-choice-id="${choice.id}" ${fb ? 'disabled' : ''}>
                      ${idx + 1}. ${escapeHtml(choice.text)}
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              fb
                ? `
                  <div class="feedback-strip ${fb.isCorrect ? 'ok' : 'ng'}">
                    <div>
                      <strong>${fb.isCorrect ? '⭕ 正解！' : '✕ 不正解…'}</strong>
                      技ポイント +${fb.actualEPGain}${
                        fb.actualEPGain < fb.rawEPReward
                          ? `（理論 +${fb.rawEPReward}・上限到達）`
                          : ''
                      }
                      <div style="font-size:12px;font-weight:500;margin-top:3px;">${escapeHtml(fb.explanation)}</div>
                    </div>
                    <button type="button" class="btn-secondary" id="fb-next-btn">次へ ▶</button>
                  </div>
                `
                : ''
            }
          </div>
        </div>
      `;

      container.querySelector<HTMLButtonElement>('#q-pause-btn')!.onclick = () => {
        this.audio.playSe('click');
        this.engine.pause();
        this.renderBattleDom(this.engine.getSnapshot());
      };
      container.querySelector<HTMLButtonElement>('#q-retire-btn')!.onclick = () => {
        this.audio.playSe('click');
        this.engine.pause();
        this.showRetireConfirm = true;
        this.renderBattleDom(this.engine.getSnapshot());
      };

      if (!fb) {
        container.querySelectorAll<HTMLButtonElement>('[data-choice-id]').forEach((btn) => {
          btn.onclick = () => {
            const choiceId = btn.dataset.choiceId!;
            this.engine.submitAnswer(q.encounterId, choiceId);
            this.renderBattleDom(this.engine.getSnapshot());
          };
        });
      } else {
        const nextBtn = container.querySelector<HTMLButtonElement>('#fb-next-btn');
        if (nextBtn) {
          nextBtn.onclick = () => {
            this.audio.playSe('click');
            this.engine.advanceFeedbackNow();
            this.renderBattleDom(this.engine.getSnapshot());
          };
        }
      }
      return;
    }

    container.innerHTML = '';
  }

  private renderResult1Screen(snapshot: BattleSnapshot): void {
    const res = snapshot.result;
    if (!res) return;

    const outcomeTitle =
      res.outcome === 'victory'
        ? '🏆 勝利！ 日本語魔王・六臂言魔を討伐！'
        : res.outcome === 'defeat'
          ? '💀 敗北… パーティは力尽きた'
          : '⚑ リタイア — 戦闘を中断しました';

    const banter =
      res.outcome === 'victory'
        ? 'ジェリンネ「ふふっ、やはり魔王はこの私だけで十分です！（みなさん、ありがとうございます！）」'
        : res.outcome === 'defeat'
          ? 'ゾラ「大丈夫！復習してからもう一回挑戦しよう！」'
          : '回答済みの読解問題は下の「復習へ」から振り返れます。';

    const accuracyText =
      res.accuracyPercent === null ? '—（未回答）' : `${res.accuracyPercent}%`;

    const bestOutcome = this.lastCommitOutcome;
    const best = bestOutcome?.best ?? loadPersonalBest(res.level, res.rulesVersion, res.questionSetVersion);

    let bestHtml = '自己ベスト：未記録（勝利時に1問以上回答で記録）';
    if (bestOutcome?.excludedZeroQuestionVictory) {
      bestHtml = `0問クリアのため学習込みの自己ベストには登録されません。${
        best ? `<br>現在の自己ベスト：${best.defeatTurns}ターン（正答${best.correctCount}）` : ''
      }`;
    } else if (best) {
      bestHtml = `${bestOutcome?.updated ? '<span class="new-best-pill">NEW BEST!</span>' : ''}自己ベスト（${res.level}）：<strong>${best.defeatTurns}ターン</strong> / 正答 ${best.correctCount} / 生存 ${best.survivorsCount} / 論理時間 ${formatDuration(best.battleElapsedMs)}`;
    }

    this.root.innerHTML = `
      <main class="result-screen">
        <section class="result-card">
          <div class="result-banner ${res.outcome}">
            <h2>${escapeHtml(outcomeTitle)}</h2>
            <p style="margin:4px 0 0;font-size:13px;color:var(--text-sub);">${escapeHtml(banter)}</p>
          </div>

          <div class="metrics-grid">
            <div class="metric-box">
              <div class="metric-label">討伐ターン（解いた読解問題数）</div>
              <div class="metric-value" style="color:var(--accent-gold);">${res.defeatTurns}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">到達Wave / レベル</div>
              <div class="metric-value">Wave ${res.reachedWave}/${res.totalWaves} (${res.level})</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">正答数・正答率</div>
              <div class="metric-value">${res.correctCount}/${res.answerLogs.length} · ${accuracyText}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">クリア時間</div>
              <div class="metric-value">${formatDuration(res.realElapsedMs)}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">生存人数</div>
              <div class="metric-value">${res.survivorsCount} / ${res.partySize}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">戦闘内バトル時間</div>
              <div class="metric-value">${formatDuration(res.battleElapsedMs)}</div>
            </div>
          </div>

          <div class="best-box">${bestHtml}</div>

          <div class="modal-actions">
            <button type="button" class="btn-primary" id="to-review-btn">📖 復習へ（${res.answerLogs.length}問）</button>
            <button type="button" class="btn-secondary" id="retry-btn">⚔ 再挑戦（${res.level}）</button>
            <button type="button" class="btn-secondary" id="to-title-btn">タイトルへ</button>
            <a class="btn-link" href="${runnerBackHref()}">ゲーム一覧</a>
          </div>
        </section>
      </main>
    `;

    this.root.querySelector<HTMLButtonElement>('#to-review-btn')!.onclick = () => {
      this.audio.playSe('click');
      this.engine.openReview();
      this.renderFull();
    };

    this.root.querySelector<HTMLButtonElement>('#retry-btn')!.onclick = () => {
      this.startNewBattle(res.level);
    };

    this.root.querySelector<HTMLButtonElement>('#to-title-btn')!.onclick = () => {
      this.audio.playSe('click');
      this.engine.resetToSetup();
      this.renderFull();
    };


    const detailsElement = this.root.querySelector<HTMLElement>('.result-screen')!;
    window.KamiGameResults?.mount(detailsElement, {
      gameName: '日本語魔王',
      language: 'ja',
      backgroundAsset: new URL('../../../asset/background/7.webp', import.meta.url).href,
      characterAsset: [
        { src: new URL('../../../asset/charactor/jelrinne/motions/battle-ready.webp', import.meta.url).href, frameWidth: 256, frameHeight: 256, stripWhiteBg: false },
        { src: new URL('../../../asset/charactor/rinne/motions/battle-ready.webp', import.meta.url).href, frameWidth: 256, frameHeight: 256, stripWhiteBg: false },
      ],
      primaryMetric: { label: '正解', value: res.correctCount },
      secondaryMetrics: [
        { label: '正答率', value: accuracyText },
        { label: '到達Wave', value: `${res.reachedWave}/${res.totalWaves}` },
        { label: 'レベル', value: res.level },
      ],
      achievementMessage: outcomeTitle,
      retryButton: this.root.querySelector<HTMLButtonElement>('#retry-btn')!,
      titleButton: this.root.querySelector<HTMLButtonElement>('#to-title-btn')!,
      showDetails: this.returnToResultDetails,
    });
    this.returnToResultDetails = false;
  }

  private formatEpPreview(snapshot: BattleSnapshot): { text: string; soon: boolean } {
    if (!snapshot.activeQuestion) return { text: '', soon: false };
    const p = getQuestionEpPreview(
      snapshot.level,
      snapshot.activeQuestion.elapsedAnswerMs,
      snapshot.ep,
      snapshot.maxEp,
      this.engine.config.questionReward,
    );
    if (p.actualEPGain === 0) {
      return { text: '技ポイント上限（50/50）', soon: false };
    }
    if (p.actualEPGain < p.rawEPReward) {
      return { text: `正解で 技ポイント +${p.actualEPGain}（上限到達）`, soon: false };
    }
    if (p.msUntilNextDrop !== null && p.nextActualEPGain !== null) {
      const secLeft = Math.max(1, Math.ceil(p.msUntilNextDrop / 1000));
      return {
        text: `正解で 技ポイント +${p.actualEPGain}（あと${secLeft}秒で+${p.nextActualEPGain}）`,
        soon: p.msUntilNextDrop <= 2000,
      };
    }
    return { text: `正解で 技ポイント +${p.actualEPGain}（時間制限なし）`, soon: false };
  }

  private renderResult2Screen(snapshot: BattleSnapshot): void {
    const res = snapshot.result;
    if (!res) return;

    const logs = res.answerLogs;
    const wrongLogs = logs.filter((l) => !l.isCorrect);

    if (this.retryDrill) {
      this.renderWrongRetryDrill(snapshot, res.level);
      return;
    }

    const orderedLogs: readonly AnswerLogEntry[] =
      this.reviewFilter === 'wrong_first'
        ? [...wrongLogs, ...logs.filter((l) => l.isCorrect)]
        : logs;

    const emptyMessage =
      logs.length === 0
        ? '<p style="text-align:center;color:var(--text-sub);padding:20px 0;">この戦闘では読解問題に回答していません。</p>'
        : wrongLogs.length === 0
          ? '<p style="text-align:center;color:var(--accent-green);font-weight:700;margin:8px 0;">🎉 全問正解！すばらしい読解力です！</p>'
          : '';

    this.root.innerHTML = `
      <main class="result-screen">
        <section class="result-card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
            <h2 style="margin:0;">📖 読解復習（Result 2）</h2>
            <span style="font-size:12px;color:var(--text-sub);">※ゲーム上のスコアはJLPT合否の判定ではありません</span>
          </div>

          <div class="review-tabs">
            <button type="button" class="chip-btn ${this.reviewFilter === 'wrong_first' ? 'active' : ''}" data-filter="wrong_first">
              誤答優先（誤答 ${wrongLogs.length}）
            </button>
            <button type="button" class="chip-btn ${this.reviewFilter === 'all' ? 'active' : ''}" data-filter="all">
              出題順で全問表示（${logs.length}問）
            </button>
            ${
              wrongLogs.length > 0
                ? `<button type="button" class="btn-primary" style="padding:6px 14px;font-size:13px;" id="start-wrong-retry-btn">🔁 間違えた問題だけ解き直す（${wrongLogs.length}問）</button>`
                : ''
            }
          </div>

          ${emptyMessage}

          <div>
            ${orderedLogs
              .map((entry) => {
                const snap = entry.questionSnapshot;
                const orderedChoices = entry.displayedChoiceIds
                  .map((cid) => snap.choices.find((c) => c.id === cid))
                  .filter((c): c is NonNullable<typeof c> => Boolean(c));

                return `
                  <article class="review-item ${entry.isCorrect ? 'correct' : 'wrong'}">
                    <div class="review-head">
                      <span><strong>${entry.isCorrect ? '⭕ 正解' : '✕ 不正解'}</strong> · ターン${entry.questionTurn}（Wave ${entry.waveIndex + 1}）</span>
                      <span>回答時間 ${formatSecOneDecimal(entry.answerMs)} · 技ポイント +${entry.actualEPGain}${
                        entry.actualEPGain < entry.rawEPReward ? ` (理論+${entry.rawEPReward})` : ''
                      }</span>
                    </div>
                    <div class="review-passage">${escapeHtml(snap.passage)}</div>
                    <div style="font-weight:700;color:var(--accent-gold);margin-bottom:4px;">Q. ${escapeHtml(snap.prompt)}</div>
                    <ul class="review-choices">
                      ${orderedChoices
                        .map((c) => {
                          const isCorr = c.id === entry.correctChoiceId;
                          const isPick = c.id === entry.selectedChoiceId;
                          const cls = isCorr ? 'is-correct' : isPick ? 'is-wrong-pick' : '';
                          const badge = isCorr && isPick
                            ? ' 【正答・あなたの回答】'
                            : isCorr
                              ? ' 【正答】'
                              : isPick
                                ? ' 【あなたの回答】'
                                : '';
                          return `<li class="${cls}">${escapeHtml(c.text)}<strong>${badge}</strong></li>`;
                        })
                        .join('')}
                    </ul>
                    <div class="review-exp">💡 解説：${escapeHtml(snap.explanation)}</div>
                    ${
                      snap.optionalTranslation
                        ? `<div class="review-trans">EN: ${escapeHtml(snap.optionalTranslation)}</div>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('')}
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-secondary" id="back-result1-btn">← 結果へ戻る</button>
            <button type="button" class="btn-primary" id="review-retry-btn">⚔ 再挑戦（${res.level}）</button>
            <button type="button" class="btn-secondary" id="review-title-btn">タイトルへ</button>
            <a class="btn-link" href="${runnerBackHref()}">ゲーム一覧</a>
          </div>
        </section>
      </main>
    `;

    const wrongRetryBtn = this.root.querySelector<HTMLButtonElement>('#start-wrong-retry-btn');
    if (wrongRetryBtn) {
      wrongRetryBtn.onclick = () => {
        this.audio.playSe('click');
        this.retryDrill = {
          entries: [...wrongLogs],
          index: 0,
          selectedChoiceId: null,
          correctCount: 0,
          finished: false,
        };
        this.renderResult2Screen(snapshot);
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      btn.onclick = () => {
        this.audio.playSe('click');
        this.reviewFilter = btn.dataset.filter as 'wrong_first' | 'all';
        this.renderResult2Screen(snapshot);
      };
    });

    this.root.querySelector<HTMLButtonElement>('#back-result1-btn')!.onclick = () => {
      this.audio.playSe('click');
      this.retryDrill = null;
      this.engine.closeReview();
      this.returnToResultDetails = true;
      this.renderFull();
    };
    this.root.querySelector<HTMLButtonElement>('#review-retry-btn')!.onclick = () => {
      this.startNewBattle(res.level);
    };
    this.root.querySelector<HTMLButtonElement>('#review-title-btn')!.onclick = () => {
      this.audio.playSe('click');
      this.retryDrill = null;
      this.engine.resetToSetup();
      this.renderFull();
    };
  }

  private renderWrongRetryDrill(snapshot: BattleSnapshot, level: ReadingLevel): void {
    const drill = this.retryDrill;
    if (!drill) return;

    if (drill.finished) {
      const total = drill.entries.length;
      const allCleared = drill.correctCount === total;
      this.root.innerHTML = `
        <main class="result-screen">
          <section class="result-card">
            <div class="result-banner ${allCleared ? 'victory' : 'retire'}">
              <h2>${allCleared ? '🎉 間違えた問題をすべて克服！' : '📖 解き直し完了！'}</h2>
              <p style="margin:6px 0 0;font-size:15px;">正解数：<strong>${drill.correctCount} / ${total} 問</strong></p>
            </div>
            <div class="modal-actions">
              ${
                !allCleared
                  ? '<button type="button" class="btn-primary" id="drill-again-btn">🔁 もう一度解き直す</button>'
                  : ''
              }
              <button type="button" class="btn-secondary" id="drill-back-list-btn">📖 復習一覧へ戻る</button>
              <button type="button" class="btn-secondary" id="drill-new-battle-btn">⚔ 再挑戦（${level}）</button>
            </div>
          </section>
        </main>
      `;
      const againBtn = this.root.querySelector<HTMLButtonElement>('#drill-again-btn');
      if (againBtn) {
        againBtn.onclick = () => {
          this.audio.playSe('click');
          this.retryDrill = {
            entries: [...drill.entries],
            index: 0,
            selectedChoiceId: null,
            correctCount: 0,
            finished: false,
          };
          this.renderResult2Screen(snapshot);
        };
      }
      this.root.querySelector<HTMLButtonElement>('#drill-back-list-btn')!.onclick = () => {
        this.audio.playSe('click');
        this.retryDrill = null;
        this.renderResult2Screen(snapshot);
      };
      this.root.querySelector<HTMLButtonElement>('#drill-new-battle-btn')!.onclick = () => {
        this.startNewBattle(level);
      };
      return;
    }

    const entry = drill.entries[drill.index]!;
    const snap = entry.questionSnapshot;
    const answered = drill.selectedChoiceId !== null;
    const isCorrect = drill.selectedChoiceId === snap.correctChoiceId;
    const orderedChoices = entry.displayedChoiceIds
      .map((cid) => snap.choices.find((c) => c.id === cid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    this.root.innerHTML = `
      <main class="result-screen">
        <section class="result-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 style="margin:0;">🔁 誤答の解き直し（${drill.index + 1} / ${drill.entries.length}）</h2>
            <button type="button" class="chip-btn" id="drill-exit-btn">復習一覧へ戻る</button>
          </div>

          <div class="retry-drill-card">
            <div class="question-passage" style="margin-top:0;">${escapeHtml(snap.passage)}</div>
            <div class="question-prompt">Q. ${escapeHtml(snap.prompt)}</div>
            <div class="choice-grid">
              ${orderedChoices
                .map((c, idx) => {
                  let cls = 'choice-btn';
                  if (answered) {
                    if (c.id === snap.correctChoiceId) cls += ' correct';
                    else if (c.id === drill.selectedChoiceId) cls += ' wrong';
                  }
                  return `<button type="button" class="${cls}" data-drill-choice="${c.id}" ${answered ? 'disabled' : ''}>${idx + 1}. ${escapeHtml(c.text)}</button>`;
                })
                .join('')}
            </div>

            ${
              answered
                ? `
                  <div class="feedback-strip ${isCorrect ? 'ok' : 'ng'}">
                    <div>
                      <strong>${isCorrect ? '⭕ 正解！バッチリ覚えました！' : '✕ 惜しい！解説を確認しよう'}</strong>
                      <div style="font-size:12.5px;font-weight:500;margin-top:4px;">💡 ${escapeHtml(snap.explanation)}</div>
                      ${
                        snap.optionalTranslation
                          ? `<div style="font-size:11.5px;font-weight:400;opacity:0.85;margin-top:3px;">EN: ${escapeHtml(snap.optionalTranslation)}</div>`
                          : ''
                      }
                    </div>
                    <button type="button" class="btn-primary" style="padding:8px 16px;font-size:13px;" id="drill-next-btn">
                      ${drill.index + 1 < drill.entries.length ? '次の問題 ▶' : '結果を見る ▶'}
                    </button>
                  </div>
                `
                : ''
            }
          </div>
        </section>
      </main>
    `;

    this.root.querySelector<HTMLButtonElement>('#drill-exit-btn')!.onclick = () => {
      this.audio.playSe('click');
      this.retryDrill = null;
      this.renderResult2Screen(snapshot);
    };

    if (!answered) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-drill-choice]').forEach((btn) => {
        btn.onclick = () => {
          const picked = btn.dataset.drillChoice!;
          const ok = picked === snap.correctChoiceId;
          this.audio.playSe(ok ? 'correct' : 'hit');
          drill.selectedChoiceId = picked;
          if (ok) drill.correctCount += 1;
          this.renderWrongRetryDrill(snapshot, level);
        };
      });
    } else {
      this.root.querySelector<HTMLButtonElement>('#drill-next-btn')!.onclick = () => {
        this.audio.playSe('click');
        if (drill.index + 1 < drill.entries.length) {
          drill.index += 1;
          drill.selectedChoiceId = null;
        } else {
          drill.finished = true;
        }
        this.renderWrongRetryDrill(snapshot, level);
      };
    }
  }

  private portraitTipHtml(): string {
    return `
      <div class="portrait-tip ${this.portraitTipDismissed ? 'dismissed' : ''}" id="portrait-tip">
        <span>📱 横画面でのプレイがおすすめです</span>
        <div class="portrait-tip-actions">
          ${canUseFullscreen() ? '<button type="button" class="portrait-landscape-btn" id="portrait-landscape-btn">横画面にする</button>' : ''}
          <button type="button" id="dismiss-portrait-tip">閉じる</button>
        </div>
      </div>
    `;
  }

  private bindPortraitTip(): void {
    const landBtn = this.root.querySelector<HTMLButtonElement>('#portrait-landscape-btn');
    if (landBtn) {
      landBtn.onclick = async () => {
        this.audio.unlock();
        this.audio.playSe('click');
        const ok = await toggleLandscapeFullscreen();
        if (!ok) {
          landBtn.textContent = '端末を横向きに';
        }
      };
    }
    const btn = this.root.querySelector<HTMLButtonElement>('#dismiss-portrait-tip');
    if (btn) {
      btn.onclick = () => {
        this.portraitTipDismissed = true;
        const bar = this.root.querySelector('#portrait-tip');
        bar?.classList.add('dismissed');
      };
    }
  }

  private openTutorial(inBattle: boolean): void {
    this.tutorialOpen = true;
    this.tutorialStep = 0;
    if (inBattle) {
      if (!this.engine.isPaused()) {
        this.engine.pause();
        this.tutorialPausedBattle = true;
      } else {
        this.tutorialPausedBattle = false;
      }
      this.renderBattleDom(this.engine.getSnapshot());
    } else {
      this.tutorialPausedBattle = false;
      this.renderSetupScreen();
    }
  }

  private closeTutorial(): void {
    if (!this.tutorialOpen) return;
    this.tutorialOpen = false;
    this.clearTutorialFocus();
    markGuidedTutorialSeen();
    this.prefs = saveUserPreferences({ tutorialSeen: true });

    if (this.engine.getPhase() === 'SETUP') {
      this.renderSetupScreen();
      return;
    }

    if (this.tutorialPausedBattle) {
      this.tutorialPausedBattle = false;
      if (this.engine.getSnapshot().defeatTurns === 0) {
        this.showPostQuestionSkillCoach = true;
      }
      this.engine.resume();
    }
    this.renderBattleDom(this.engine.getSnapshot());
  }

  private refreshTutorialView(): void {
    if (this.engine.getPhase() === 'SETUP') {
      this.renderSetupScreen();
    } else {
      this.renderBattleDom(this.engine.getSnapshot());
    }
  }

  private clearTutorialFocus(): void {
    const shell = this.root.querySelector('.battle-shell');
    shell?.classList.remove('tutorial-open');
    this.root.querySelectorAll('.tutorial-focus').forEach((el) => {
      el.classList.remove('tutorial-focus');
    });
  }

  private applyTutorialFocus(target: TutorialTargetKey | null): void {
    this.clearTutorialFocus();
    const shell = this.root.querySelector('.battle-shell');
    if (!shell) return;
    shell.classList.add('tutorial-open');
    if (!target) return;

    const selectorMap: Record<TutorialTargetKey, string> = {
      party: '#party-grid',
      ep: '#ep-banner',
      command: '#command-panel',
      stage: '.stage-wrap',
    };
    const targetEl = shell.querySelector(selectorMap[target]);
    if (targetEl) {
      targetEl.classList.add('tutorial-focus');
    }
  }

  private tutorialOverlayHtml(inBattle: boolean, snapshot?: BattleSnapshot): string {
    const pack = TUTORIAL_COPY[this.tutorialLang];
    const step = pack.steps[this.tutorialStep] ?? pack.steps[0]!;
    const isFirst = this.tutorialStep === 0;
    const isLast = this.tutorialStep === pack.steps.length - 1;
    const isOpeningBattle =
      inBattle && Boolean(snapshot && snapshot.battleElapsedMs === 0 && snapshot.defeatTurns === 0);

    const doneLabel = isOpeningBattle
      ? pack.done
      : this.tutorialLang === 'ja'
        ? 'わかった！'
        : this.tutorialLang === 'es'
          ? '¡ENTENDIDO!'
          : this.tutorialLang === 'zh'
            ? '知道了！'
            : this.tutorialLang === 'ko'
              ? '알겠어요!'
              : 'GOT IT!';

    const posClass = inBattle ? `pos-${step.panelPosition}` : 'pos-center';

    return `
      <div class="tutorial-scrim" aria-hidden="true"></div>
      <div class="tutorial-layer ${posClass}" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
        <div class="tutorial-panel">
          <div class="tutorial-top-row">
            <div class="tutorial-lang-row" role="group" aria-label="Tutorial language">
              ${SUPPORTED_TUTORIAL_LANGS.map(
                (lang) => `
                  <button
                    type="button"
                    class="tutorial-lang-btn ${lang === this.tutorialLang ? 'active' : ''}"
                    data-tutorial-lang="${lang}"
                    aria-pressed="${lang === this.tutorialLang ? 'true' : 'false'}"
                  >${TUTORIAL_LANG_LABELS[lang]}</button>
                `,
              ).join('')}
            </div>
            <button type="button" class="tutorial-skip-btn" id="tutorial-skip-btn">${escapeHtml(pack.skip)}</button>
          </div>

          <div class="tutorial-badge">${escapeHtml(step.badge)}</div>
          <h3 class="tutorial-title" id="tutorial-title">${escapeHtml(step.title)}</h3>
          <p class="tutorial-body">${escapeHtml(step.body)}</p>

          <div class="tutorial-dots" aria-hidden="true">
            ${pack.steps
              .map(
                (_, idx) =>
                  `<span class="tutorial-dot ${idx === this.tutorialStep ? 'active' : idx < this.tutorialStep ? 'done' : ''}"></span>`,
              )
              .join('')}
          </div>

          <div class="tutorial-footer">
            <button type="button" class="btn-secondary tutorial-nav-btn" id="tutorial-back-btn" ${isFirst ? 'disabled' : ''}>
              ${escapeHtml(pack.back)}
            </button>
            <span class="tutorial-progress">${this.tutorialStep + 1} / ${pack.steps.length}</span>
            <button type="button" class="btn-primary tutorial-nav-btn" id="tutorial-next-btn">
              ${escapeHtml(isLast ? doneLabel : pack.next)}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private bindTutorialControls(scope: ParentNode): void {
    const stepsLen = TUTORIAL_COPY[this.tutorialLang].steps.length;

    scope.querySelectorAll<HTMLButtonElement>('[data-tutorial-lang]').forEach((btn) => {
      btn.onclick = () => {
        this.audio.playSe('click');
        const nextLang = btn.dataset.tutorialLang as TutorialLang;
        this.tutorialLang = nextLang;
        saveTutorialLang(nextLang);
        this.refreshTutorialView();
      };
    });

    const skipBtn = scope.querySelector<HTMLButtonElement>('#tutorial-skip-btn');
    if (skipBtn) {
      skipBtn.onclick = () => {
        this.audio.playSe('click');
        this.closeTutorial();
      };
    }

    const backBtn = scope.querySelector<HTMLButtonElement>('#tutorial-back-btn');
    if (backBtn) {
      backBtn.onclick = () => {
        if (this.tutorialStep <= 0) return;
        this.audio.playSe('click');
        this.tutorialStep -= 1;
        this.refreshTutorialView();
      };
    }

    const nextBtn = scope.querySelector<HTMLButtonElement>('#tutorial-next-btn');
    if (nextBtn) {
      nextBtn.onclick = () => {
        this.audio.playSe('click');
        if (this.tutorialStep < stepsLen - 1) {
          this.tutorialStep += 1;
          this.refreshTutorialView();
        } else {
          this.closeTutorial();
        }
      };
      nextBtn.focus();
    }
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new NihongoMaouApp(appRoot);
}

export { DEFAULT_BATTLE_CONFIG };
