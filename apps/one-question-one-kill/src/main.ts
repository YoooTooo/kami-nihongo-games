import '../../../asset/js/shared-result/game-results';
import { playSe as rawPlaySe, runnerHref } from '../../learning-ui/learning.js';
import type { SeKind } from '../../learning-ui/learning.js';
import './style.css';
import { SeededRandom } from '@kami-nihongo/game-core';
import {
  CPU_PROFILES,
  DEFAULT_CPU_DIFFICULTY,
  GAME_CONFIG as C,
  type CpuDifficulty,
  type VocabLevel,
} from './config.js';
import {
  MatchEngine,
  otherPlayer,
  resolveCombat,
  type CombatOutcome,
  type CombatResult,
  type DuelPhase,
  type MatchState,
  type PlayerId,
  type VerifiedAnswer,
} from './engine.js';
import {
  APP_LANGUAGES,
  bindDuelLanguage,
  duelLabels,
  duelLanguagePicker,
  getAppLanguage,
  isRtlLanguage,
  setAppLanguage,
  t,
  type AppLanguage,
} from './i18n.js';
import {
  clashImpactMs,
  drawBeamEffect,
  drawFighterMotion,
  impactMs,
  preloadDuelAssets,
  prepareDuel,
  type FighterMotion,
} from './motions.js';
import {
  buildInviteUrl,
  cloneMatchState,
  cloneStatsRecord,
  computeArrivalGraceMs,
  DuelOnlineClient,
  formatRoomCode,
  isValidRoomCode,
  parseInviteRoomCode,
  renderQrSvg,
  resolveSignalingUrl,
  sanitizeRoomCode,
  validateSubmittedAnswer,
  type AnswerAnomaly,
  type AnswerSubmission,
  type DuelRole,
  type DuelWireMessage,
  type StatsSnapshot,
} from './online.js';
import {
  buildClientQuestionPayload,
  loadVocabImage,
  N5_VOCAB_ENTRIES,
  renderVocabImageToCanvas,
  VocabDeck,
  type ClientQuestionPayload,
  type PartOfSpeech,
  type PreparedQuestionInstance,
  type PromptFormat,
  type PublicQuestionChoice,
} from './vocab.js';

type Stats = StatsSnapshot;

type ReviewItem = {
  questionInstanceId: string;
  format: PromptFormat;
  promptText?: string;
  promptLang?: AppLanguage;
  imageAssetId?: string;
  partOfSpeech: PartOfSpeech;
  choices: PublicQuestionChoice[];
  correctChoiceId: string;
  correctJa: string;
  pickedChoiceId: string | null;
  correct: boolean;
  responseTimeMs?: number;
};

type BalanceTelemetry = {
  matchId: string;
  mode: 'cpu' | 'online';
  languages: Record<PlayerId, AppLanguage>;
  questionsPerRound: number[];
  outcomes: Record<CombatOutcome, number>;
  invalidations: number;
  anomalies: Array<{ playerId: PlayerId; questionInstanceId: string; anomalies: AnswerAnomaly[] }>;
  openDriftsMs: number[];
  rttMs: number;
};

const emptyStats = (): Stats => ({
  correct: 0,
  wrong: 0,
  unanswered: 0,
  times: [],
  attacks: 0,
  guards: 0,
  clashes: 0,
  criticals: 0,
});

const root = document.querySelector<HTMLDivElement>('#app')!;
const match = new MatchEngine();

let mode: 'cpu' | 'online' = 'cpu';
let selectedLevel: VocabLevel = C.level;
let cpuDifficulty: CpuDifficulty = DEFAULT_CPU_DIFFICULTY;
let soundMuted = false;

// Locked per-match settings (§7.1: language locked at match start)
let activeMatchId = '';
let matchLanguages: Record<PlayerId, AppLanguage> = { player: getAppLanguage(), cpu: getAppLanguage() };
let matchImagesEnabled = true;

let rng = new SeededRandom(Date.now());
let deck: VocabDeck | null = null;
let failedImageAssetIds = new Set<string>();

let phase: DuelPhase = 'TITLE';
let roundRemainingMs: number = C.roundTimeMs;
let lastClockTickAt = 0;
let roundExpired = false;
let suddenDeath = false;
let clashStreak = 0;
let afterClashFaceOff = false;
let consecutiveInvalidations = 0;

// Active question state
let hostPrepared: PreparedQuestionInstance | null = null;
let activeClientQuestion: ClientQuestionPayload | null = null;
let scheduledOpenHostMs = 0;
let questionRescheduleCount = 0;
let localAssetReady = false;
let localAssetFailed = false;
let guestQuestionReady = false;
let guestAssetFailed = false;
let questionShownAtPerfMs = 0;
let questionOpenDriftMs = 0;
let questionInputReady = false;
let hiddenDuringQuestion = false;
let localSubmittedChoiceId: string | null = null;
let questionDeadlinePerfMs = 0;
let openFlashActive = false;

// Verified answers on host (or revealed on guest at RESOLVE)
let verifiedAnswers: Partial<Record<PlayerId, VerifiedAnswer>> = {};
let pendingQuestionInvalidationReason: string | null = null;
let resolvedCorrectChoiceId: string | null = null;
let lastResult: CombatResult | null = null;
let battleStartedAt = 0;
let battleImpactVisible = false;
let battleHitstopMs = 0;
let battleShakeKind: 'none' | 'light' | 'heavy' = 'none';
let message = '';
let stats: Record<PlayerId, Stats> = { player: emptyStats(), cpu: emptyStats() };
let reviewLog: ReviewItem[] = [];
let telemetry: BalanceTelemetry = createTelemetry('init');

// CPU pre-planned answer (decided BEFORE player answers — §10)
let cpuPlan: { willAnswer: boolean; choiceId: string; responseTimeMs: number } | null = null;
let cpuPaused = false;
let pausedRemainingTimerMs = 0;
let pausedStageKind: 'face_off' | 'question' | null = null;

// Timers & animation handles
let phaseTimer = 0;
let openTimer = 0;
let prepareCheckTimer = 0;
let cpuAnswerTimer = 0;
let deadlineTimer = 0;
let impactTimer = 0;
let flashTimer = 0;
let exitArmTimer = 0;
let previewTimer = 0;
let roundRaf = 0;
let battleRaf = 0;
let openRaf = 0;

// Input anti-false-start / anti-hold-to-answer state (§4.2)
const keysHeldBeforeOpen = new Set<string>();
let pointerDownBeforeOpen = false;
let exitArmed = false;

// Online 2P duel state
type LobbyView = 'choose' | 'host-wait' | 'join-code' | 'invite-landing' | 'ready';
let onlineClient: DuelOnlineClient | null = null;
let onlineRole: DuelRole | null = null;
let onlineRoomCode = '';
let lobbyOpen = false;
let lobbyView: LobbyView = 'choose';
let lobbyBusy = false;
let lobbyStatus = '';
let lobbyStatusError = false;
let lobbyCopyNote = '';
let lobbyInputCode = '';
let lobbyLocalReady = false;
let lobbyPeerReady = false;
let peerLanguage: AppLanguage = 'en';
let peerImagesEnabled = true;
let guestPreloadDone = false;
let disconnectMessage = '';
let rematchLocalReady = false;
let rematchPeerReady = false;
let peerLeftResult = false;
const guestAppliedResultIds = new Set<string>();

function createTelemetry(matchId: string): BalanceTelemetry {
  const obj: BalanceTelemetry = {
    matchId,
    mode,
    languages: { ...matchLanguages },
    questionsPerRound: [],
    outcomes: { CLASH: 0, GUARD: 0, ATTACK: 0, CRITICAL: 0, NO_HIT: 0 },
    invalidations: 0,
    anomalies: [],
    openDriftsMs: [],
    rttMs: 0,
  };
  if (typeof window !== 'undefined') {
    (window as Window & { __ICHIMON_TELEMETRY__?: BalanceTelemetry }).__ICHIMON_TELEMETRY__ = obj;
  }
  return obj;
}

function playDuelSe(kind: SeKind): void {
  if (soundMuted) return;
  rawPlaySe(kind);
}

function activeUiLang(): AppLanguage {
  if (phase === 'TITLE' || phase === 'RESULT') return getAppLanguage();
  return matchLanguages[localSlot()];
}

function tl(en: string, ja: string, es: string, zh: string, ko: string, ar: string): string {
  return t(en, ja, es, zh, ko, ar, activeUiLang());
}

const fighterNames = {
  get player() { return tl('Amaterasu', 'アマテラス', 'Amaterasu', '天照', '아마테라스', 'أماتيراسو'); },
  get cpu() { return tl('Zora', 'ゾラ', 'Zora', '佐拉', '조라', 'زورا'); },
};

function localSlot(): PlayerId {
  return mode === 'online' && onlineRole === 'guest' ? 'cpu' : 'player';
}

function isOnlineHost(): boolean {
  return mode === 'online' && onlineRole === 'host';
}

function isOnlineGuest(): boolean {
  return mode === 'online' && onlineRole === 'guest';
}

function isAuthoritative(): boolean {
  return mode === 'cpu' || onlineRole === 'host';
}

function hostNow(): number {
  if (mode === 'online' && onlineClient) {
    return onlineClient.hostNow();
  }
  return Date.now();
}

function isLocalInputLocked(): boolean {
  if (cpuPaused) return true;
  if (phase !== 'QUESTION_OPEN' || !activeClientQuestion || !questionInputReady) return true;
  if (localSubmittedChoiceId !== null) return true;
  return false;
}

function clearMatchAsync(): void {
  clearTimeout(phaseTimer);
  clearTimeout(openTimer);
  clearTimeout(prepareCheckTimer);
  clearTimeout(cpuAnswerTimer);
  clearTimeout(deadlineTimer);
  clearTimeout(impactTimer);
  clearTimeout(flashTimer);
  clearTimeout(exitArmTimer);
  cancelAnimationFrame(roundRaf);
  cancelAnimationFrame(battleRaf);
  cancelAnimationFrame(openRaf);
  exitArmed = false;
  openFlashActive = false;
  battleShakeKind = 'none';
  battleHitstopMs = 0;
  questionInputReady = false;
}

function clearAllAsync(): void {
  clearMatchAsync();
  clearTimeout(previewTimer);
}

function closeOnlineSession(notifyPeer = false, reason: 'exit' | 'title' = 'title'): void {
  const client = onlineClient;
  onlineClient = null;
  onlineRole = null;
  onlineRoomCode = '';
  lobbyLocalReady = false;
  lobbyPeerReady = false;
  guestPreloadDone = false;
  rematchLocalReady = false;
  rematchPeerReady = false;
  peerLeftResult = false;
  disconnectMessage = '';
  if (client) client.close(notifyPeer, reason);
}

function clearInviteQueryParam(): void {
  try {
    const url = new URL(location.href);
    if (!url.searchParams.has('room')) return;
    url.searchParams.delete('room');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    // Ignore history restrictions
  }
}

function sendOnline(msg: DuelWireMessage): void {
  if (mode !== 'online' || !onlineClient?.connected) return;
  onlineClient.trySend(msg);
}

function previewAppliedState(state: MatchState, result: CombatResult): MatchState {
  const temp = new MatchEngine();
  temp.state = cloneMatchState(state);
  temp.apply(result);
  return cloneMatchState(temp.state);
}

function roundLabel(round: number): string {
  if (round === 3) return tl('Final round', '最終戦', 'Ronda final', '决胜局', '결승전', 'الجولة الأخيرة');
  return tl(`Round ${round}`, `第${round}回戦`, `Ronda ${round}`, `第${round}回合`, `라운드 ${round}`, `الجولة ${round}`);
}

function posLabel(pos: PartOfSpeech): string {
  switch (pos) {
    case 'noun': return tl('Noun', '名詞', 'Sustantivo', '名词', '명사', 'اسم');
    case 'verb': return tl('Verb', '動詞', 'Verbo', '动词', '동사', 'فعل');
    case 'adjective': return tl('Adjective', '形容詞', 'Adjetivo', '形容词', '형용사', 'صفة');
    case 'adverb': return tl('Adverb', '副詞', 'Adverbio', '副词', '부사', 'ظرف');
  }
}

function cpuDifficultyLabel(diff: CpuDifficulty): string {
  switch (diff) {
    case 'easy': return tl('Easy', '初級', 'Fácil', '简单', '초급', 'سهل');
    case 'normal': return tl('Normal', '中級', 'Normal', '普通', '중급', 'متوسط');
    case 'hard': return tl('Hard', '上級', 'Difícil', '困难', '상급', 'صعب');
  }
}

function generateMatchId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Match Lifecycle ----------

async function startCpuMatch(): Promise<void> {
  playDuelSe('click');
  closeOnlineSession(false);
  mode = 'cpu';
  lobbyOpen = false;
  cpuPaused = false;
  clearAllAsync();
  activeMatchId = generateMatchId();
  const lang = getAppLanguage();
  matchLanguages = { player: lang, cpu: lang };
  matchImagesEnabled = true;
  failedImageAssetIds.clear();
  guestAppliedResultIds.clear();

  match.reset();
  stats = { player: emptyStats(), cpu: emptyStats() };
  reviewLog = [];
  telemetry = createTelemetry(activeMatchId);
  rng = new SeededRandom(Date.now());
  deck = new VocabDeck(N5_VOCAB_ENTRIES, [lang], rng, {
    level: selectedLevel,
    allowImages: matchImagesEnabled,
    imageRatio: C.imageQuestionRatio,
    matchId: activeMatchId,
  });

  lastResult = null;
  suddenDeath = false;
  clashStreak = 0;
  afterClashFaceOff = false;
  consecutiveInvalidations = 0;
  phase = 'PRELOAD';
  message = tl('Preparing duel…', '対戦準備中…', 'Preparando duelo…', '准备对战中…', '대전 준비 중…', 'جاري تجهيز المبارزة…');
  render();
  await preloadDuelAssets();
  if (phase !== 'PRELOAD' || mode !== 'cpu') return;
  startRound();
}

async function startOnlineMatch(): Promise<void> {
  if (!isOnlineHost() || !onlineClient?.connected) return;
  clearAllAsync();
  cpuPaused = false;
  activeMatchId = generateMatchId();
  matchLanguages = { player: getAppLanguage(), cpu: peerLanguage };
  matchImagesEnabled = Boolean(peerImagesEnabled);
  failedImageAssetIds.clear();
  guestAppliedResultIds.clear();
  guestPreloadDone = false;

  match.reset();
  stats = { player: emptyStats(), cpu: emptyStats() };
  reviewLog = [];
  telemetry = createTelemetry(activeMatchId);
  rng = new SeededRandom(Date.now());
  deck = new VocabDeck(N5_VOCAB_ENTRIES, [matchLanguages.player, matchLanguages.cpu], rng, {
    level: selectedLevel,
    allowImages: matchImagesEnabled,
    imageRatio: C.imageQuestionRatio,
    matchId: activeMatchId,
  });

  lastResult = null;
  suddenDeath = false;
  clashStreak = 0;
  afterClashFaceOff = false;
  consecutiveInvalidations = 0;
  disconnectMessage = '';
  rematchLocalReady = false;
  rematchPeerReady = false;
  peerLeftResult = false;
  lobbyOpen = false;
  lobbyBusy = false;

  phase = 'PRELOAD';
  message = tl('Syncing clocks & assets…', '時刻・素材を同期中…', 'Sincronizando…', '正在同步时钟与素材…', '동기화 중…', 'جاري مزامنة الوقت والملفات…');
  sendOnline({
    type: 'match_start',
    payload: {
      matchId: activeMatchId,
      level: selectedLevel,
      languages: { ...matchLanguages },
      imagesEnabled: matchImagesEnabled,
      matchState: cloneMatchState(match.state),
      stats: cloneStatsRecord(stats),
    },
  });
  render();

  const [syncResult] = await Promise.all([
    onlineClient.ensureClockSync(C.online.minClockSyncSamples, C.online.clockSyncTimeoutMs),
    preloadDuelAssets(),
  ]);
  telemetry.rttMs = syncResult.rttMs;

  if (phase !== 'PRELOAD' || !isOnlineHost() || disconnectMessage) return;

  // Give guest a short moment to complete preload if not yet reported
  if (!guestPreloadDone) {
    await new Promise<void>((resolve) => {
      const waitLimit = window.setTimeout(resolve, 900);
      const check = () => {
        if (guestPreloadDone || disconnectMessage || phase !== 'PRELOAD') {
          clearTimeout(waitLimit);
          resolve();
        } else {
          window.setTimeout(check, 50);
        }
      };
      check();
    });
  }
  if (phase !== 'PRELOAD' || !isOnlineHost() || disconnectMessage) return;
  startRound();
}

function startRound(): void {
  if (!isAuthoritative()) return;
  clearMatchAsync();
  phase = 'INTRO';
  roundRemainingMs = C.roundTimeMs;
  roundExpired = false;
  suddenDeath = false;
  clashStreak = 0;
  afterClashFaceOff = false;
  telemetry.questionsPerRound.push(0);
  message = roundLabel(match.state.round);
  if (isOnlineHost()) {
    sendOnline({
      type: 'round_intro',
      payload: {
        matchId: activeMatchId,
        round: match.state.round,
        matchState: cloneMatchState(match.state),
        roundRemainingMs,
        suddenDeath: false,
        reason: 'round',
      },
    });
  }
  render();
  phaseTimer = window.setTimeout(() => {
    enterFaceOff(false);
  }, C.animationMs.betweenRounds);
}

// ---------- Round Clock (runs during FACE_OFF, QUESTION_OPEN, RESOLVE) ----------

function startRoundClock(): void {
  cancelAnimationFrame(roundRaf);
  lastClockTickAt = performance.now();
  const loop = () => {
    if (cpuPaused || (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN' && phase !== 'RESOLVE')) {
      return;
    }
    const now = performance.now();
    if (!suddenDeath) {
      const dt = Math.min(100, Math.max(0, now - lastClockTickAt));
      roundRemainingMs = Math.max(0, roundRemainingMs - dt);
      if (roundRemainingMs <= 0 && isAuthoritative()) {
        roundExpired = true;
        // If we are still in FACE_OFF (question hasn't opened yet), end round immediately.
        // If a question is already open, let it finish before comparing HP (§6).
        if (phase === 'FACE_OFF') {
          finishRoundByTime();
          return;
        }
      }
    }
    lastClockTickAt = now;
    renderLiveTimers(now);
    roundRaf = requestAnimationFrame(loop);
  };
  roundRaf = requestAnimationFrame(loop);
}

// ---------- FACE_OFF → Prepare → QUESTION_OPEN ----------

function computeFaceOffWaitMs(afterClash: boolean): number {
  const baseMin = afterClash ? C.clashFaceOffMinMs : C.faceOffMinMs;
  const baseMax = afterClash ? C.clashFaceOffMaxMs : C.faceOffMaxMs;
  let wait = Math.round(baseMin + rng.next() * (baseMax - baseMin));
  if (mode === 'online') {
    const rtt = onlineClient?.roundTripMs ?? 0;
    const minLead = (afterClash ? C.online.clashPrepareLeadMs : C.online.minPrepareLeadMs) + Math.round(rtt);
    wait = Math.max(wait, minLead);
  }
  return wait;
}

function enterFaceOff(afterClash: boolean): void {
  if (!isAuthoritative()) return;
  if (match.state.finished) {
    showResult();
    return;
  }
  // §6: Do not start a new question if remaining round time is insufficient
  if (!suddenDeath && (roundExpired || roundRemainingMs < C.minRoundTimeForQuestionMs)) {
    finishRoundByTime();
    return;
  }

  clearMatchAsync();
  phase = 'FACE_OFF';
  afterClashFaceOff = afterClash;
  hostPrepared = null;
  activeClientQuestion = null;
  verifiedAnswers = {};
  pendingQuestionInvalidationReason = null;
  resolvedCorrectChoiceId = null;
  localSubmittedChoiceId = null;
  questionInputReady = false;
  hiddenDuringQuestion = false;
  cpuPlan = null;
  localAssetReady = false;
  localAssetFailed = false;
  guestQuestionReady = false;
  guestAssetFailed = false;
  questionRescheduleCount = 0;

  message = afterClash
    ? tl('CLASH! Next strike incoming!', '鍔迫り合い！次の一閃に備えろ！', '¡Choque! ¡Prepárate!', '拼刀！准备下一击！', '칼날 격돌! 다음 일격!', 'اشتباك! استعد للضربة التالية!')
    : tl('Hold your breath…', '静寂……構え', 'Mantén la guardia…', '屏息对峙……', '숨을 죽이고 대치…', 'احبس أنفاسك…');

  if (isOnlineHost()) {
    sendOnline({
      type: 'face_off',
      payload: {
        matchId: activeMatchId,
        round: match.state.round,
        matchState: cloneMatchState(match.state),
        roundRemainingMs,
        suddenDeath,
        afterClash,
        clashStreak,
      },
    });
  }

  render();
  startRoundClock();
  prepareNextQuestion(afterClash);
}

function prepareNextQuestion(afterClash: boolean): void {
  if (!isAuthoritative() || !deck) return;
  const waitMs = computeFaceOffWaitMs(afterClash);
  const prepared = deck.next({ excludeAssetIds: failedImageAssetIds });
  hostPrepared = prepared;
  scheduledOpenHostMs = hostNow() + waitMs;
  questionRescheduleCount = 0;

  const hostPayload = buildClientQuestionPayload(prepared, matchLanguages.player);
  activeClientQuestion = hostPayload;

  // Preload & decode image locally if image format
  if (prepared.format === 'image' && prepared.imageAssetId) {
    localAssetReady = false;
    localAssetFailed = false;
    const targetId = prepared.questionInstanceId;
    const assetId = prepared.imageAssetId;
    void loadVocabImage(assetId).then(
      () => {
        if (hostPrepared?.questionInstanceId !== targetId) return;
        localAssetReady = true;
      },
      () => {
        if (hostPrepared?.questionInstanceId !== targetId) return;
        localAssetFailed = true;
        failedImageAssetIds.add(assetId);
        handlePreparedAssetFallback();
      },
    );
  } else {
    localAssetReady = true;
    localAssetFailed = false;
  }

  if (isOnlineHost()) {
    const guestPayload = buildClientQuestionPayload(prepared, matchLanguages.cpu);
    guestQuestionReady = false;
    guestAssetFailed = false;
    sendOnline({
      type: 'question_prepare',
      payload: {
        matchId: activeMatchId,
        roundId: match.state.round,
        questionInstanceId: prepared.questionInstanceId,
        question: guestPayload,
        scheduledOpenHostMs,
        answerLimitMs: C.answerLimitMs,
        roundRemainingMs,
        suddenDeath,
        afterClash,
        rescheduleCount: 0,
      },
    });
    scheduleOnlineOpenCheck();
  } else {
    scheduleLocalOpenAt(scheduledOpenHostMs);
  }
}

function handlePreparedAssetFallback(): void {
  if (!isAuthoritative() || phase !== 'FACE_OFF' || !hostPrepared || !deck) return;
  if (hostPrepared.format !== 'image') return;

  // Switch BOTH players synchronously to localized_text of the same concept
  const textPromptHost = hostPrepared.translations[matchLanguages.player];
  const textPromptGuest = hostPrepared.translations[matchLanguages.cpu];
  if (textPromptHost && textPromptGuest) {
    const { imageAssetId: _droppedAsset, ...restPrepared } = hostPrepared;
    const fallbackPrepared: PreparedQuestionInstance = { ...restPrepared, format: 'localized_text' };
    hostPrepared = fallbackPrepared;
    activeClientQuestion = buildClientQuestionPayload(fallbackPrepared, matchLanguages.player);
    localAssetReady = true;
    localAssetFailed = false;
    guestAssetFailed = false;
    if (isOnlineHost()) {
      questionRescheduleCount += 1;
      scheduledOpenHostMs = Math.max(scheduledOpenHostMs, hostNow() + C.online.minPrepareLeadMs);
      guestQuestionReady = true;
      sendOnline({
        type: 'question_reschedule',
        payload: {
          matchId: activeMatchId,
          roundId: match.state.round,
          questionInstanceId: fallbackPrepared.questionInstanceId,
          scheduledOpenHostMs,
          rescheduleCount: questionRescheduleCount,
          fallbackFormat: 'localized_text',
          fallbackPromptText: textPromptGuest,
          fallbackPromptLang: matchLanguages.cpu,
        },
      });
      scheduleOnlineOpenCheck();
    }
  }
}

function scheduleOnlineOpenCheck(): void {
  clearTimeout(prepareCheckTimer);
  clearTimeout(openTimer);
  if (!isOnlineHost() || phase !== 'FACE_OFF' || !hostPrepared) return;

  const remaining = scheduledOpenHostMs - hostNow();
  const checkDelay = Math.max(0, remaining - C.online.rescheduleSafetyMarginMs);

  prepareCheckTimer = window.setTimeout(() => {
    if (!isOnlineHost() || phase !== 'FACE_OFF' || !hostPrepared) return;
    if (localAssetFailed || guestAssetFailed) {
      handlePreparedAssetFallback();
      return;
    }
    const bothReady = localAssetReady && guestQuestionReady;
    if (!bothReady && questionRescheduleCount < C.online.maxReschedulesPerQuestion) {
      questionRescheduleCount += 1;
      scheduledOpenHostMs = hostNow() + C.online.rescheduleAddMs;
      sendOnline({
        type: 'question_reschedule',
        payload: {
          matchId: activeMatchId,
          roundId: match.state.round,
          questionInstanceId: hostPrepared.questionInstanceId,
          scheduledOpenHostMs,
          rescheduleCount: questionRescheduleCount,
        },
      });
      scheduleOnlineOpenCheck();
      return;
    }
    scheduleLocalOpenAt(scheduledOpenHostMs);
  }, checkDelay);
}

function scheduleLocalOpenAt(targetHostMs: number): void {
  clearTimeout(openTimer);
  const delayMs = Math.max(0, targetHostMs - hostNow());
  pausedStageKind = 'face_off';
  openTimer = window.setTimeout(() => {
    if (cpuPaused || phase !== 'FACE_OFF' || !activeClientQuestion) return;
    openQuestionNow();
  }, delayMs);
}

function openQuestionNow(): void {
  if (phase !== 'FACE_OFF' || !activeClientQuestion) return;
  if (!suddenDeath && isAuthoritative() && (roundExpired || roundRemainingMs < C.minRoundTimeForQuestionMs)) {
    finishRoundByTime();
    return;
  }

  phase = 'QUESTION_OPEN';
  pausedStageKind = 'question';
  localSubmittedChoiceId = null;
  questionInputReady = false;
  hiddenDuringQuestion = typeof document !== 'undefined' && document.visibilityState !== 'visible';
  openFlashActive = true;

  if (isAuthoritative() && telemetry.questionsPerRound.length > 0) {
    const lastIdx = telemetry.questionsPerRound.length - 1;
    telemetry.questionsPerRound[lastIdx] = (telemetry.questionsPerRound[lastIdx] ?? 0) + 1;
  }

  message = suddenDeath
    ? tl('Sudden Death — Strike first!', 'サドンデス — 一撃で決めろ！', '¡Muerte súbita — Ataca!', '加赛 — 一击决胜！', '서든데스 — 일격으로 결정!', 'موت مفاجئ — اضرب أولاً!')
    : tl('STRIKE!', '一閃！', '¡CORTA!', '一闪！', '일섬!', 'اضرب!');

  playDuelSe('jump');
  render();

  // Draw pre-decoded image immediately into the prompt canvas
  if (activeClientQuestion.format === 'image' && activeClientQuestion.imageAssetId) {
    const canvas = document.querySelector<HTMLCanvasElement>('#prompt-image-canvas');
    if (canvas) {
      void renderVocabImageToCanvas(canvas, activeClientQuestion.imageAssetId);
    }
  }

  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    openFlashActive = false;
    document.querySelector('.battle-panel')?.classList.remove('flash-open');
  }, C.animationMs.openFlash);

  // §8.2: Measure reaction time from the exact reveal animation frame
  const instanceId = activeClientQuestion.questionInstanceId;
  cancelAnimationFrame(openRaf);
  openRaf = requestAnimationFrame(() => {
    if (phase !== 'QUESTION_OPEN' || activeClientQuestion?.questionInstanceId !== instanceId) return;
    questionShownAtPerfMs = performance.now();
    questionOpenDriftMs = Math.round(hostNow() - scheduledOpenHostMs);
    telemetry.openDriftsMs.push(questionOpenDriftMs);
    questionDeadlinePerfMs = questionShownAtPerfMs + C.answerLimitMs;
    questionInputReady = true;

    // Enable choice buttons right as the frame commits
    document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
      if (localSubmittedChoiceId === null) btn.disabled = false;
    });

    if (mode === 'cpu') {
      planAndScheduleCpuAnswer(instanceId);
    }
    scheduleQuestionDeadline(instanceId);
  });
}

function scheduleQuestionDeadline(instanceId: string): void {
  clearTimeout(deadlineTimer);
  if (isOnlineGuest()) {
    // Guest only disables local input at deadline; host resolves authoritatively
    deadlineTimer = window.setTimeout(() => {
      if (phase !== 'QUESTION_OPEN' || activeClientQuestion?.questionInstanceId !== instanceId) return;
      questionInputReady = false;
      render();
    }, C.answerLimitMs);
    return;
  }

  const graceMs = isOnlineHost() ? computeArrivalGraceMs(onlineClient?.roundTripMs ?? 0) : 0;
  deadlineTimer = window.setTimeout(() => {
    if (phase !== 'QUESTION_OPEN' || hostPrepared?.questionInstanceId !== instanceId) return;
    resolveCurrentQuestion();
  }, C.answerLimitMs + graceMs);
}

// ---------- CPU Pre-planned Answer (§10) ----------

function planAndScheduleCpuAnswer(instanceId: string): void {
  if (mode !== 'cpu' || !hostPrepared) return;
  const profile = CPU_PROFILES[cpuDifficulty];
  const roll = rng.next();
  if (roll < profile.noAnswerRate) {
    cpuPlan = { willAnswer: false, choiceId: '', responseTimeMs: C.answerLimitMs };
    return;
  }
  const willBeCorrect = roll < profile.noAnswerRate + profile.accuracy;
  const responseTimeMs = Math.round(
    profile.minAnswerMs + rng.next() * (profile.maxAnswerMs - profile.minAnswerMs),
  );
  const wrongChoices = hostPrepared.choices.filter((c) => c.id !== hostPrepared!.correctChoiceId);
  const pickedWrong = wrongChoices[Math.floor(rng.next() * wrongChoices.length)]!;
  const choiceId = willBeCorrect ? hostPrepared.correctChoiceId : pickedWrong.id;

  // CPU locks its choice & speed BEFORE player responds; never adjusts reactively!
  cpuPlan = { willAnswer: true, choiceId, responseTimeMs };
  clearTimeout(cpuAnswerTimer);
  cpuAnswerTimer = window.setTimeout(() => {
    if (cpuPaused || phase !== 'QUESTION_OPEN' || hostPrepared?.questionInstanceId !== instanceId) return;
    acceptHostAnswer('cpu', {
      matchId: activeMatchId,
      roundId: match.state.round,
      questionInstanceId: instanceId,
      choiceId,
      responseTimeMs,
      diagnostics: { openDriftMs: 0, hiddenDuringQuestion: false, inputType: 'pointer' },
    }, scheduledOpenHostMs + responseTimeMs);
  }, responseTimeMs);
}

// ---------- Unified Local Answer Input (§8.2) ----------

function submitLocalChoice(choiceId: string, inputType: 'pointer' | 'keyboard'): void {
  if (isLocalInputLocked() || !activeClientQuestion) return;
  const responseTimeMs = Math.max(0, Math.round(performance.now() - questionShownAtPerfMs));
  if (responseTimeMs > C.answerLimitMs) return;

  localSubmittedChoiceId = choiceId;
  questionInputReady = false;
  playDuelSe('click');

  const submission: AnswerSubmission = {
    matchId: activeMatchId,
    roundId: match.state.round,
    questionInstanceId: activeClientQuestion.questionInstanceId,
    choiceId,
    responseTimeMs,
    diagnostics: {
      openDriftMs: questionOpenDriftMs,
      hiddenDuringQuestion,
      inputType,
    },
  };

  if (isOnlineGuest()) {
    sendOnline({ type: 'answer_submit', payload: submission });
    render();
    return;
  }

  // Host or CPU local player validates through the exact same authoritative function
  acceptHostAnswer('player', submission, hostNow());
}

function acceptHostAnswer(
  playerId: PlayerId,
  submission: AnswerSubmission,
  serverReceivedHostMs: number,
): void {
  if (!isAuthoritative() || !hostPrepared) return;
  const rttMs = mode === 'online' ? (onlineClient?.roundTripMs ?? 0) : 0;
  const arrivalGraceMs = mode === 'online' ? computeArrivalGraceMs(rttMs) : 50;

  const outcome = validateSubmittedAnswer(playerId, submission, {
    matchId: activeMatchId,
    roundId: match.state.round,
    questionInstanceId: hostPrepared.questionInstanceId,
    phase,
    validChoiceIds: hostPrepared.choices.map((c) => c.id),
    correctChoiceId: hostPrepared.correctChoiceId,
    alreadyAnswered: Boolean(verifiedAnswers[playerId]),
    scheduledOpenHostMs,
    serverReceivedHostMs,
    answerLimitMs: C.answerLimitMs,
    arrivalGraceMs,
    rttMs,
  });

  if (!outcome.ok) return;

  verifiedAnswers[playerId] = outcome.verified;

  if (outcome.anomalies.length > 0) {
    telemetry.anomalies.push({
      playerId,
      questionInstanceId: hostPrepared.questionInstanceId,
      anomalies: outcome.anomalies,
    });
  }

  if (
    mode === 'online'
    && outcome.shouldInvalidateQuestion
    && consecutiveInvalidations < C.online.maxInvalidationsInRow
    && !pendingQuestionInvalidationReason
  ) {
    pendingQuestionInvalidationReason = outcome.anomalies.includes('tab_hidden') ? 'tab_hidden' : 'open_drift';
  }

  // Resolve as soon as BOTH players have submitted their answers!
  if (verifiedAnswers.player && verifiedAnswers.cpu) {
    resolveCurrentQuestion();
  } else {
    // Only render subtle own-locked state; never leak opponent status (§4.3)
    render();
  }
}

// ---------- Authoritative Combat Resolution ----------

function resolveCurrentQuestion(): void {
  if (!isAuthoritative() || phase !== 'QUESTION_OPEN' || !hostPrepared) return;

  clearTimeout(cpuAnswerTimer);
  clearTimeout(deadlineTimer);
  questionInputReady = false;

  const prepared = hostPrepared;
  const resultId = `res_${prepared.questionInstanceId}`;
  const correctChoice = prepared.choices.find((c) => c.id === prepared.correctChoiceId)!;

  // Handle fairness invalidation (severe drift / tab hidden in online mode, bounded retries)
  if (mode === 'online' && pendingQuestionInvalidationReason) {
    consecutiveInvalidations += 1;
    telemetry.invalidations += 1;
    const voidResult = resolveCombat(match.state.fighters, {}, { resultId, suddenDeath });
    const snap = cloneMatchState(match.state);
    phase = 'RESOLVE';
    resolvedCorrectChoiceId = prepared.correctChoiceId;
    lastResult = voidResult;
    battleStartedAt = performance.now();
    battleImpactVisible = true;
    message = tl(
      'Sync mismatch — re-dealing…',
      '同期ズレのため無効問・再出題…',
      'Desincronización — repitiendo…',
      '同步偏差，重新出题…',
      '동기화 오차 — 재출제…',
      'عدم تزامن — إعادة السؤال…',
    );
    sendOnline({
      type: 'question_result',
      payload: {
        matchId: activeMatchId,
        roundId: match.state.round,
        resultId,
        questionInstanceId: prepared.questionInstanceId,
        correctChoiceId: prepared.correctChoiceId,
        correctJa: correctChoice.ja,
        result: voidResult,
        answers: {},
        matchStateBefore: snap,
        matchStateAfter: snap,
        roundRemainingMs,
        suddenDeath,
        clashStreak,
        stats: cloneStatsRecord(stats),
        invalidated: true,
        invalidationReason: pendingQuestionInvalidationReason,
      },
    });
    render();
    phaseTimer = window.setTimeout(() => enterFaceOff(false), C.animationMs.noHit);
    return;
  }

  consecutiveInvalidations = 0;

  // Update per-player answer statistics
  for (const id of ['player', 'cpu'] as const) {
    const ans = verifiedAnswers[id];
    if (!ans) {
      stats[id].unanswered += 1;
    } else if (ans.correct) {
      stats[id].correct += 1;
      stats[id].times.push(ans.responseTimeMs);
    } else {
      stats[id].wrong += 1;
    }
  }

  const result = resolveCombat(match.state.fighters, verifiedAnswers, {
    resultId,
    suddenDeath,
  });

  recordCombatStats(result);
  telemetry.outcomes[result.outcome] += 1;
  if (result.outcome === 'CLASH') {
    clashStreak += 1;
  } else {
    clashStreak = 0;
  }

  const stateBefore = cloneMatchState(match.state);
  const stateAfter = previewAppliedState(match.state, result);

  // Record local player's vocabulary review entry
  const localAns = verifiedAnswers[localSlot()];
  recordLocalReviewItem(activeClientQuestion!, prepared.correctChoiceId, correctChoice.ja, localAns);

  phase = 'RESOLVE';
  resolvedCorrectChoiceId = prepared.correctChoiceId;
  lastResult = result;
  battleStartedAt = performance.now();
  battleImpactVisible = false;
  battleHitstopMs = result.outcome === 'CRITICAL'
    ? C.animationMs.hitstopCritical
    : result.outcome === 'ATTACK'
      ? C.animationMs.hitstopAttack
      : 0;
  battleShakeKind = 'none';
  message = preImpactMessage(result);

  if (isOnlineHost()) {
    sendOnline({
      type: 'question_result',
      payload: {
        matchId: activeMatchId,
        roundId: match.state.round,
        resultId,
        questionInstanceId: prepared.questionInstanceId,
        correctChoiceId: prepared.correctChoiceId,
        correctJa: correctChoice.ja,
        result,
        answers: { ...verifiedAnswers },
        matchStateBefore: stateBefore,
        matchStateAfter: stateAfter,
        roundRemainingMs,
        suddenDeath,
        clashStreak,
        stats: cloneStatsRecord(stats),
      },
    });
  }

  if (result.outcome === 'NO_HIT') {
    match.apply(result);
    battleImpactVisible = true;
    message = outcomeMessage(result);
    render();
  } else {
    render();
    const hitTime = result.outcome === 'CLASH' ? clashImpactMs : impactMs;
    impactTimer = window.setTimeout(() => {
      if (phase !== 'RESOLVE' || lastResult?.resultId !== result.resultId) return;
      match.apply(result);
      battleImpactVisible = true;
      battleShakeKind = result.outcome === 'CRITICAL' ? 'heavy' : (result.outcome === 'ATTACK' || result.outcome === 'CLASH') ? 'light' : 'none';
      message = outcomeMessage(result);
      playOutcomeSe(result);
      render();
    }, hitTime);
  }

  const animDelay = result.isKnockout || result.suddenDeathWin
    ? C.animationMs.ko
    : result.outcome === 'CLASH'
      ? C.animationMs.clash
      : result.outcome === 'NO_HIT'
        ? C.animationMs.noHit
        : C.animationMs.battle + C.animationMs.questionResult;

  phaseTimer = window.setTimeout(() => {
    if (phase !== 'RESOLVE' || lastResult?.resultId !== result.resultId) return;
    if (result.suddenDeathWin && result.attackerId) {
      announceRoundEnd(result.attackerId, 'sudden-death');
    } else if (result.isKnockout) {
      const winner: PlayerId = result.hpAfter.player === 0 ? 'cpu' : 'player';
      announceRoundEnd(winner, 'ko');
    } else if (!suddenDeath && roundExpired) {
      finishRoundByTime();
    } else {
      enterFaceOff(result.outcome === 'CLASH');
    }
  }, animDelay);
}

function recordCombatStats(r: CombatResult): void {
  if (r.outcome === 'CLASH') {
    stats.player.clashes += 1;
    stats.cpu.clashes += 1;
    return;
  }
  if (!r.attackerId || !r.defenderId) return;
  if (r.outcome === 'ATTACK') {
    stats[r.attackerId].attacks += 1;
  } else if (r.outcome === 'GUARD') {
    stats[r.attackerId].attacks += 1;
    stats[r.defenderId].guards += 1;
  } else if (r.outcome === 'CRITICAL') {
    stats[r.attackerId].criticals += 1;
  }
}

function recordLocalReviewItem(
  q: ClientQuestionPayload,
  correctChoiceId: string,
  correctJa: string,
  localAnswer?: VerifiedAnswer,
): void {
  reviewLog.push({
    questionInstanceId: q.questionInstanceId,
    format: q.format,
    ...(q.promptText !== undefined ? { promptText: q.promptText } : {}),
    ...(q.promptLang !== undefined ? { promptLang: q.promptLang } : {}),
    ...(q.imageAssetId !== undefined ? { imageAssetId: q.imageAssetId } : {}),
    partOfSpeech: q.partOfSpeech,
    choices: q.choices.map((c) => ({ ...c })),
    correctChoiceId,
    correctJa,
    pickedChoiceId: localAnswer?.choiceId ?? null,
    correct: Boolean(localAnswer?.correct),
    ...(localAnswer?.responseTimeMs !== undefined ? { responseTimeMs: localAnswer.responseTimeMs } : {}),
  });
}

function playOutcomeSe(r: CombatResult): void {
  if (r.isKnockout || r.suddenDeathWin) {
    playDuelSe('land');
    return;
  }
  switch (r.outcome) {
    case 'CLASH':
      playDuelSe('land');
      break;
    case 'GUARD':
      playDuelSe('jump');
      break;
    case 'CRITICAL':
      playDuelSe('hit');
      playDuelSe('land');
      break;
    case 'ATTACK':
      playDuelSe('hit');
      break;
    case 'NO_HIT':
      break;
  }
}

function preImpactMessage(r: CombatResult): string {
  if (r.outcome === 'CLASH') {
    return tl('CLASH!', '鍔迫り合い！', '¡CHOQUE!', '拼刀！', '칼날 격돌!', 'اشتباك!');
  }
  if (r.attackerId) {
    return `${fighterNames[r.attackerId]} · ⚔`;
  }
  return outcomeMessage(r);
}

function outcomeMessage(r: CombatResult): string {
  switch (r.outcome) {
    case 'CLASH': {
      const streak = clashStreak > 1 ? ` ×${clashStreak}` : '';
      const delta = r.deltaMs !== null ? ` (${r.deltaMs}ms)` : '';
      return `${tl('CLASH!', '鍔迫り合い！', '¡CHOQUE!', '拼刀！', '칼날 격돌!', 'اشتباك!')}${streak}${delta}`;
    }
    case 'GUARD': {
      const delta = r.deltaMs !== null ? ` +${r.deltaMs}ms` : '';
      return `${fighterNames[r.defenderId!]} · ${tl('Auto Guard', '自動防御', 'Bloqueo', '自动防御', '자동 방어', 'دفاع تلقائي')}${delta} · −${r.damage}`;
    }
    case 'ATTACK': {
      const delta = r.deltaMs !== null ? ` +${r.deltaMs}ms` : '';
      return `${fighterNames[r.attackerId!]} · ${tl('Strike!', '通常攻撃！', '¡Ataque!', '命中！', '일반 공격!', 'هجوم!')}${delta} · −${r.damage}`;
    }
    case 'CRITICAL':
      return `${fighterNames[r.attackerId!]} · ${tl('CRITICAL!', '会心の一撃！', '¡CRÍTICO!', '会心一击！', '회심의 일격!', 'ضربة حاسمة!')} · −${r.damage}`;
    case 'NO_HIT':
      return tl('No hit — Reset stance', '不発 — 構え直し', 'Sin impacto', '未命中 — 重新对峙', '빗나감 — 다시 대치', 'لا إصابة — إعادة الاستعداد');
  }
}

function announceRoundEnd(winner: PlayerId, reason: 'ko' | 'time-up' | 'sudden-death'): void {
  clearMatchAsync();
  phase = 'ROUND_END';
  message = reason === 'time-up'
    ? `${duelLabels.timeUp(activeUiLang())} · ${fighterNames[winner]} ★`
    : `${fighterNames[winner]} ★`;
  if (isOnlineHost()) {
    sendOnline({
      type: 'round_end',
      payload: {
        matchId: activeMatchId,
        winner,
        reason,
        matchState: cloneMatchState(match.state),
        stats: cloneStatsRecord(stats),
      },
    });
  }
  render();
  phaseTimer = window.setTimeout(() => {
    if (match.state.finished) showResult();
    else startRound();
  }, C.animationMs.betweenRounds);
}

function finishRoundByTime(): void {
  if (!isAuthoritative()) return;
  clearMatchAsync();
  const winner = match.timeUp();
  if (!winner) {
    suddenDeath = true;
    roundExpired = false;
    clashStreak = 0;
    phase = 'INTRO';
    message = tl('Sudden Death!', 'サドンデス！', '¡Muerte súbita!', '加赛！', '서든데스!', 'موت مفاجئ!');
    if (isOnlineHost()) {
      sendOnline({
        type: 'round_intro',
        payload: {
          matchId: activeMatchId,
          round: match.state.round,
          matchState: cloneMatchState(match.state),
          roundRemainingMs: 0,
          suddenDeath: true,
          reason: 'sudden-death',
        },
      });
    }
    render();
    phaseTimer = window.setTimeout(() => enterFaceOff(false), C.animationMs.betweenRounds);
    return;
  }
  announceRoundEnd(winner, 'time-up');
}

function showResult(): void {
  clearMatchAsync();
  cpuPaused = false;
  phase = 'RESULT';
  rematchLocalReady = false;
  rematchPeerReady = false;
  if (isOnlineHost()) {
    sendOnline({
      type: 'match_end',
      payload: {
        matchId: activeMatchId,
        matchState: cloneMatchState(match.state),
        stats: cloneStatsRecord(stats),
      },
    });
  }
  render();
}

// ---------- CPU Pause Toggle (§10: solo only) ----------

function toggleCpuPause(): void {
  if (mode !== 'cpu') return;
  if (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN') return;
  playDuelSe('click');

  if (!cpuPaused) {
    cpuPaused = true;
    cancelAnimationFrame(roundRaf);
    clearTimeout(openTimer);
    clearTimeout(cpuAnswerTimer);
    clearTimeout(deadlineTimer);
    if (phase === 'FACE_OFF') {
      pausedStageKind = 'face_off';
      pausedRemainingTimerMs = Math.max(250, scheduledOpenHostMs - hostNow());
    } else if (phase === 'QUESTION_OPEN') {
      pausedStageKind = 'question';
      pausedRemainingTimerMs = Math.max(200, questionDeadlinePerfMs - performance.now());
    }
    render();
    return;
  }

  // Resume
  cpuPaused = false;
  if (phase === 'FACE_OFF' && pausedStageKind === 'face_off') {
    scheduledOpenHostMs = hostNow() + pausedRemainingTimerMs;
    render();
    startRoundClock();
    scheduleLocalOpenAt(scheduledOpenHostMs);
  } else if (phase === 'QUESTION_OPEN' && pausedStageKind === 'question' && hostPrepared) {
    const elapsedBeforePause = Math.max(0, C.answerLimitMs - pausedRemainingTimerMs);
    questionShownAtPerfMs = performance.now() - elapsedBeforePause;
    questionDeadlinePerfMs = performance.now() + pausedRemainingTimerMs;
    questionInputReady = localSubmittedChoiceId === null;
    render();
    if (activeClientQuestion?.format === 'image' && activeClientQuestion.imageAssetId) {
      const canvas = document.querySelector<HTMLCanvasElement>('#prompt-image-canvas');
      if (canvas) void renderVocabImageToCanvas(canvas, activeClientQuestion.imageAssetId);
    }
    startRoundClock();
    const instanceId = hostPrepared.questionInstanceId;
    if (cpuPlan?.willAnswer && !verifiedAnswers.cpu) {
      const cpuRemaining = Math.max(60, cpuPlan.responseTimeMs - elapsedBeforePause);
      const choiceId = cpuPlan.choiceId;
      const responseTimeMs = cpuPlan.responseTimeMs;
      cpuAnswerTimer = window.setTimeout(() => {
        if (cpuPaused || phase !== 'QUESTION_OPEN' || hostPrepared?.questionInstanceId !== instanceId) return;
        acceptHostAnswer('cpu', {
          matchId: activeMatchId,
          roundId: match.state.round,
          questionInstanceId: instanceId,
          choiceId,
          responseTimeMs,
          diagnostics: { openDriftMs: 0, hiddenDuringQuestion: false, inputType: 'pointer' },
        }, scheduledOpenHostMs + responseTimeMs);
      }, cpuRemaining);
    }
    deadlineTimer = window.setTimeout(() => {
      if (phase === 'QUESTION_OPEN' && hostPrepared?.questionInstanceId === instanceId) {
        resolveCurrentQuestion();
      }
    }, pausedRemainingTimerMs);
  }
}

// ---------- Online Wire Message Handler ----------

function handleOnlineMessage(msg: DuelWireMessage): void {
  if (mode !== 'online') return;

  if (msg.type === 'leave') {
    handlePeerDisconnected(true);
    return;
  }

  if (msg.type === 'lobby-ready') {
    if (msg.payload.language) peerLanguage = msg.payload.language;
    if (typeof msg.payload.imagesEnabled === 'boolean') peerImagesEnabled = msg.payload.imagesEnabled;
    if (msg.payload.level && isOnlineGuest()) selectedLevel = msg.payload.level;
    lobbyPeerReady = Boolean(msg.payload.ready);
    if (phase === 'TITLE' && lobbyOpen && lobbyView === 'ready') {
      if (lobbyLocalReady && lobbyPeerReady && isOnlineHost()) {
        void startOnlineMatch();
        return;
      }
      render();
    }
    return;
  }

  if (msg.type === 'rematch-ready') {
    rematchPeerReady = Boolean(msg.payload.ready);
    if (phase === 'RESULT') {
      if (rematchLocalReady && rematchPeerReady && isOnlineHost()) {
        void startOnlineMatch();
        return;
      }
      renderResult();
    }
    return;
  }

  if (isOnlineHost()) {
    if (msg.type === 'client_ready' && msg.payload.matchId === activeMatchId) {
      guestPreloadDone = Boolean(msg.payload.ready);
      return;
    }
    if (msg.type === 'question_ready' && hostPrepared && msg.payload.questionInstanceId === hostPrepared.questionInstanceId) {
      guestQuestionReady = Boolean(msg.payload.ready);
      guestAssetFailed = Boolean(msg.payload.assetFailed);
      if (guestAssetFailed) {
        if (hostPrepared.imageAssetId) failedImageAssetIds.add(hostPrepared.imageAssetId);
        handlePreparedAssetFallback();
      }
      return;
    }
    if (msg.type === 'answer_submit') {
      acceptHostAnswer('cpu', msg.payload, hostNow());
      return;
    }
    return;
  }

  if (!isOnlineGuest()) return;

  switch (msg.type) {
    case 'match_start': {
      clearAllAsync();
      activeMatchId = msg.payload.matchId;
      selectedLevel = msg.payload.level;
      matchLanguages = { ...msg.payload.languages };
      matchImagesEnabled = msg.payload.imagesEnabled;
      guestAppliedResultIds.clear();
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      reviewLog = [];
      telemetry = createTelemetry(activeMatchId);
      lastResult = null;
      suddenDeath = false;
      clashStreak = 0;
      disconnectMessage = '';
      rematchLocalReady = false;
      rematchPeerReady = false;
      peerLeftResult = false;
      lobbyOpen = false;
      lobbyBusy = false;
      phase = 'PRELOAD';
      message = tl('Preparing duel…', '対戦準備中…', 'Preparando duelo…', '准备对战中…', '대전 준비 중…', 'جاري تجهيز المبارزة…');
      render();
      void preloadDuelAssets().then(() => {
        sendOnline({
          type: 'client_ready',
          payload: {
            matchId: activeMatchId,
            ready: true,
            language: matchLanguages.cpu,
            imagesEnabled: matchImagesEnabled,
          },
        });
      });
      break;
    }

    case 'round_intro': {
      if (msg.payload.matchId !== activeMatchId) return;
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      phase = 'INTRO';
      message = msg.payload.reason === 'sudden-death'
        ? tl('Sudden Death!', 'サドンデス！', '¡Muerte súbita!', '加赛！', '서든데스!', 'موت مفاجئ!')
        : roundLabel(msg.payload.round);
      render();
      break;
    }

    case 'face_off': {
      if (msg.payload.matchId !== activeMatchId) return;
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      afterClashFaceOff = msg.payload.afterClash;
      clashStreak = msg.payload.clashStreak;
      activeClientQuestion = null;
      verifiedAnswers = {};
      resolvedCorrectChoiceId = null;
      localSubmittedChoiceId = null;
      questionInputReady = false;
      phase = 'FACE_OFF';
      message = msg.payload.afterClash
        ? tl('CLASH! Next strike incoming!', '鍔迫り合い！次の一閃に備えろ！', '¡Choque! ¡Prepárate!', '拼刀！准备下一击！', '칼날 격돌! 다음 일격!', 'اشتباك! استعد للضربة التالية!')
        : tl('Hold your breath…', '静寂……構え', 'Mantén la guardia…', '屏息对峙……', '숨을 죽이고 대치…', 'احبس أنفاسك…');
      render();
      startRoundClock();
      break;
    }

    case 'question_prepare': {
      if (msg.payload.matchId !== activeMatchId) return;
      const p = msg.payload;
      activeClientQuestion = p.question;
      scheduledOpenHostMs = p.scheduledOpenHostMs;
      questionRescheduleCount = p.rescheduleCount;
      roundRemainingMs = p.roundRemainingMs;
      suddenDeath = p.suddenDeath;
      localSubmittedChoiceId = null;
      verifiedAnswers = {};
      resolvedCorrectChoiceId = null;

      if (phase !== 'FACE_OFF') {
        phase = 'FACE_OFF';
        render();
        startRoundClock();
      }

      const instanceId = p.questionInstanceId;
      const t0 = performance.now();
      if (p.question.format === 'image' && p.question.imageAssetId) {
        void loadVocabImage(p.question.imageAssetId).then(
          () => {
            if (activeClientQuestion?.questionInstanceId !== instanceId) return;
            sendOnline({
              type: 'question_ready',
              payload: {
                matchId: activeMatchId,
                roundId: p.roundId,
                questionInstanceId: instanceId,
                ready: true,
                decodeMs: Math.round(performance.now() - t0),
              },
            });
          },
          () => {
            if (activeClientQuestion?.questionInstanceId !== instanceId) return;
            sendOnline({
              type: 'question_ready',
              payload: {
                matchId: activeMatchId,
                roundId: p.roundId,
                questionInstanceId: instanceId,
                ready: false,
                assetFailed: true,
              },
            });
          },
        );
      } else {
        sendOnline({
          type: 'question_ready',
          payload: {
            matchId: activeMatchId,
            roundId: p.roundId,
            questionInstanceId: instanceId,
            ready: true,
            decodeMs: 0,
          },
        });
      }
      scheduleLocalOpenAt(scheduledOpenHostMs);
      break;
    }

    case 'question_reschedule': {
      if (msg.payload.matchId !== activeMatchId) return;
      if (!activeClientQuestion || msg.payload.questionInstanceId !== activeClientQuestion.questionInstanceId) return;
      if (msg.payload.rescheduleCount < questionRescheduleCount) return;
      questionRescheduleCount = msg.payload.rescheduleCount;
      scheduledOpenHostMs = msg.payload.scheduledOpenHostMs;
      if (msg.payload.fallbackFormat === 'localized_text' && msg.payload.fallbackPromptText) {
        const { imageAssetId: _droppedImg, ...restClientQ } = activeClientQuestion;
        activeClientQuestion = {
          ...restClientQ,
          format: 'localized_text',
          promptText: msg.payload.fallbackPromptText,
          promptLang: msg.payload.fallbackPromptLang ?? matchLanguages.cpu,
        };
      }
      if (phase === 'FACE_OFF') {
        scheduleLocalOpenAt(scheduledOpenHostMs);
      }
      break;
    }

    case 'question_result': {
      if (msg.payload.matchId !== activeMatchId) return;
      const p = msg.payload;
      // §8.4: Idempotent resultId check prevents double-applying damage
      if (guestAppliedResultIds.has(p.resultId)) return;
      guestAppliedResultIds.add(p.resultId);

      clearMatchAsync();
      verifiedAnswers = { ...p.answers };
      stats = cloneStatsRecord(p.stats);
      roundRemainingMs = p.roundRemainingMs;
      suddenDeath = p.suddenDeath;
      clashStreak = p.clashStreak;
      resolvedCorrectChoiceId = p.correctChoiceId;
      lastResult = p.result;

      if (!p.invalidated && activeClientQuestion) {
        recordLocalReviewItem(activeClientQuestion, p.correctChoiceId, p.correctJa, p.answers.cpu);
      }

      match.state = cloneMatchState(p.matchStateBefore);
      phase = 'RESOLVE';
      battleStartedAt = performance.now();
      battleImpactVisible = false;
      battleHitstopMs = p.result.outcome === 'CRITICAL'
        ? C.animationMs.hitstopCritical
        : p.result.outcome === 'ATTACK'
          ? C.animationMs.hitstopAttack
          : 0;
      battleShakeKind = 'none';

      if (p.invalidated || p.result.outcome === 'NO_HIT') {
        match.state = cloneMatchState(p.matchStateAfter);
        battleImpactVisible = true;
        message = p.invalidated
          ? tl('Sync mismatch — re-dealing…', '同期ズレのため無効問・再出題…', 'Desincronización — repitiendo…', '同步偏差，重新出题…', '동기화 오차 — 재출제…', 'عدم تزامن — إعادة السؤال…')
          : outcomeMessage(p.result);
        render();
        startRoundClock();
        return;
      }

      message = preImpactMessage(p.result);
      render();
      startRoundClock();

      const stateAfter = cloneMatchState(p.matchStateAfter);
      const hitTime = p.result.outcome === 'CLASH' ? clashImpactMs : impactMs;
      impactTimer = window.setTimeout(() => {
        if (phase !== 'RESOLVE' || lastResult?.resultId !== p.resultId) return;
        match.state = stateAfter;
        battleImpactVisible = true;
        battleShakeKind = p.result.outcome === 'CRITICAL' ? 'heavy' : (p.result.outcome === 'ATTACK' || p.result.outcome === 'CLASH') ? 'light' : 'none';
        message = outcomeMessage(p.result);
        playOutcomeSe(p.result);
        render();
      }, hitTime);
      break;
    }

    case 'round_end': {
      if (msg.payload.matchId !== activeMatchId) return;
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      phase = 'ROUND_END';
      if (msg.payload.reason === 'sudden-death') playDuelSe('land');
      message = msg.payload.reason === 'time-up'
        ? `${duelLabels.timeUp(activeUiLang())} · ${fighterNames[msg.payload.winner]} ★`
        : `${fighterNames[msg.payload.winner]} ★`;
      render();
      break;
    }

    case 'match_end': {
      if (msg.payload.matchId !== activeMatchId) return;
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      phase = 'RESULT';
      rematchLocalReady = false;
      rematchPeerReady = false;
      render();
      break;
    }
  }
}

// ---------- Online Lobby & Connection Management ----------

function handlePeerDisconnected(gracefulLeave: boolean): void {
  if (mode !== 'online') return;
  if (phase === 'RESULT') {
    peerLeftResult = true;
    rematchPeerReady = false;
    rematchLocalReady = false;
    onlineClient?.close(false);
    onlineClient = null;
    renderResult();
    return;
  }
  if (phase === 'TITLE') {
    if (lobbyOpen && (lobbyBusy || lobbyView === 'ready')) {
      lobbyBusy = false;
      lobbyLocalReady = false;
      lobbyPeerReady = false;
      lobbyView = 'choose';
      lobbyStatusError = true;
      lobbyStatus = gracefulLeave
        ? tl('Your friend left the room.', '友達が部屋を閉じました。', 'Tu amigo cerró la sala.', '朋友关闭了房间。', '친구가 방을 나갔습니다.', 'غادر صديقك الغرفة.')
        : tl('Connection lost. Please try again.', '接続が切れました。もう一度お試しください。', 'Se perdió la conexión. Inténtalo de nuevo.', '连接已断开，请重试。', '연결이 끊겼습니다. 다시 시도해 주세요.', 'انقطع الاتصال. حاول مجددًا.');
      onlineClient?.close(false);
      onlineClient = null;
      onlineRole = null;
      onlineRoomCode = '';
      render();
    }
    return;
  }
  clearMatchAsync();
  onlineClient?.close(false);
  onlineClient = null;
  disconnectMessage = gracefulLeave
    ? tl('Your rival left the match.', '相手が対戦を終了しました。', 'Tu rival abandonó el duelo.', '对手退出了对战。', '상대가 대전을 종료했습니다.', 'غادر خصمك المباراة.')
    : tl('Connection to your rival was lost.', '相手との通信が切断されました。', 'Se perdió la conexión con tu rival.', '与对手的连接已断开。', '상대와의 연결이 끊겼습니다.', 'انقطع الاتصال بخصمك.');
  render();
}

function openOnlineLobby(prefillCode = ''): void {
  playDuelSe('click');
  closeOnlineSession(false);
  mode = 'online';
  lobbyOpen = true;
  lobbyBusy = false;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = '';
  if (prefillCode) {
    lobbyInputCode = sanitizeRoomCode(prefillCode);
    lobbyView = 'invite-landing';
  } else {
    lobbyInputCode = '';
    lobbyView = 'choose';
  }
  render();
}

function closeOnlineLobby(): void {
  playDuelSe('click');
  const shouldNotify = Boolean(onlineClient?.connected);
  closeOnlineSession(shouldNotify, 'title');
  clearInviteQueryParam();
  mode = 'cpu';
  lobbyOpen = false;
  lobbyView = 'choose';
  lobbyBusy = false;
  lobbyStatus = '';
  lobbyStatusError = false;
  lobbyCopyNote = '';
  render();
}

function setupOnlineClient(): DuelOnlineClient {
  closeOnlineSession(false);
  const client = new DuelOnlineClient(resolveSignalingUrl());
  onlineClient = client;
  client.onMessage(handleOnlineMessage);
  client.onClose(() => {
    if (onlineClient === client) {
      handlePeerDisconnected(false);
    }
  });
  return client;
}

function localizeOnlineError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/cancelled/i.test(raw)) return '';
  if (/invalid room code/i.test(raw)) {
    return tl('Enter the room number from your friend.', '友達からもらった番号を入力してください。', 'Introduce el código de tu amigo.', '请输入朋友发来的房间号。', '친구에게 받은 방 번호를 입력하세요.', 'أدخل رقم الغرفة من صديقك.');
  }
  if (/404|not found|expired/i.test(raw)) {
    return tl('Room not found or expired. Ask for a new invite.', '部屋が見つからないか期限切れです。もう一度招待してもらってください。', 'Sala no encontrada o expirada. Pide una nueva invitación.', '房间不存在或已过期，请让朋友重新邀请。', '방을 찾을 수 없거나 만료되었습니다. 다시 초대받아 주세요.', 'الغرفة غير موجودة أو منتهية الصلاحية.');
  }
  if (/full|409/i.test(raw)) {
    return tl('This room is already full.', 'この部屋はすでに満員です。', 'Esta sala ya está llena.', '该房间已满。', '이 방은 이미 가득 찼습니다.', 'هذه الغرفة ممتلئة بالفعل.');
  }
  if (/timed out/i.test(raw)) {
    return tl('Connection timed out. Please try again.', '接続がタイムアウトしました。もう一度お試しください。', 'Tiempo de espera agotado. Inténtalo otra vez.', '连接超时，请重试。', '연결 시간이 초과되었습니다. 다시 시도해 주세요.', 'انتهت مهلة الاتصال. حاول مجددًا.');
  }
  return tl('Could not connect. Please try again.', '接続できませんでした。もう一度お試しください。', 'No se pudo conectar. Inténtalo de nuevo.', '无法连接，请重试。', '연결할 수 없습니다. 다시 시도해 주세요.', 'تعذر الاتصال. حاول مجددًا.');
}

function enterReadyScreen(details: { role: DuelRole; roomCode: string }): void {
  onlineRole = details.role;
  onlineRoomCode = details.roomCode;
  lobbyBusy = false;
  lobbyView = 'ready';
  lobbyLocalReady = false;
  lobbyPeerReady = false;
  peerLanguage = 'en';
  peerImagesEnabled = true;
  lobbyStatus = '';
  lobbyStatusError = false;
  clearInviteQueryParam();
  sendOnline({
    type: 'lobby-ready',
    payload: {
      ready: false,
      level: selectedLevel,
      language: getAppLanguage(),
      imagesEnabled: true,
    },
  });
  render();
}

function toggleLobbyReady(): void {
  if (mode !== 'online' || !onlineClient?.connected || lobbyView !== 'ready') return;
  playDuelSe('click');
  lobbyLocalReady = !lobbyLocalReady;
  sendOnline({
    type: 'lobby-ready',
    payload: {
      ready: lobbyLocalReady,
      level: selectedLevel,
      language: getAppLanguage(),
      imagesEnabled: true,
    },
  });
  if (lobbyLocalReady && lobbyPeerReady && isOnlineHost()) {
    void startOnlineMatch();
    return;
  }
  render();
}

async function createOnlineRoom(): Promise<void> {
  if (lobbyBusy) return;
  playDuelSe('click');
  const client = setupOnlineClient();
  mode = 'online';
  onlineRole = 'host';
  lobbyView = 'host-wait';
  lobbyBusy = true;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = tl('Creating room…', '部屋を用意しています…', 'Creando sala…', '正在准备房间…', '방 만드는 중…', 'جاري إنشاء الغرفة…');
  render();
  try {
    const details = await client.createRoom((credentials) => {
      if (onlineClient !== client) return;
      onlineRoomCode = credentials.roomCode;
      lobbyStatus = tl('Waiting for your friend to join…', '友達の参加を待っています…', 'Esperando a tu amigo…', '正在等待朋友加入…', '친구의 참가를 기다리는 중…', 'في انتظار انضمام صديقك…');
      render();
    });
    if (onlineClient !== client) return;
    enterReadyScreen(details);
  } catch (error) {
    if (onlineClient !== client) return;
    const text = localizeOnlineError(error);
    closeOnlineSession(false);
    mode = 'online';
    lobbyBusy = false;
    lobbyView = 'choose';
    if (text) {
      lobbyStatusError = true;
      lobbyStatus = text;
    }
    render();
  }
}

async function joinOnlineRoom(): Promise<void> {
  if (lobbyBusy) return;
  const code = sanitizeRoomCode(lobbyInputCode);
  lobbyInputCode = code;
  if (!isValidRoomCode(code)) {
    playDuelSe('hit');
    lobbyStatusError = true;
    lobbyStatus = tl('Enter the room number from your friend.', '友達からもらった番号を入力してください。', 'Introduce el código de tu amigo.', '请输入朋友发来的房间号。', '친구에게 받은 방 번호를 입력하세요.', 'أدخل رقم الغرفة من صديقك.');
    render();
    return;
  }
  playDuelSe('click');
  const returnView: LobbyView = lobbyView === 'invite-landing' ? 'invite-landing' : 'join-code';
  const client = setupOnlineClient();
  mode = 'online';
  onlineRole = 'guest';
  lobbyBusy = true;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = tl('Connecting to your friend…', '友達の部屋に接続しています…', 'Conectando con tu amigo…', '正在连接朋友的房间…', '친구의 방에 연결하는 중…', 'جاري الاتصال بصديقك…');
  render();
  try {
    const details = await client.joinRoom(code, () => {
      if (onlineClient !== client) return;
      lobbyStatus = tl('Room found! Waiting for your friend…', '部屋が見つかりました！友達を待っています…', '¡Sala encontrada! Esperando a tu amigo…', '已找到房间！正在等待朋友…', '방을 찾았습니다! 친구를 기다리는 중…', 'تم العثور على الغرفة! في انتظار صديقك…');
      render();
    });
    if (onlineClient !== client) return;
    enterReadyScreen(details);
  } catch (error) {
    if (onlineClient !== client) return;
    const text = localizeOnlineError(error);
    closeOnlineSession(false);
    mode = 'online';
    lobbyBusy = false;
    lobbyView = returnView;
    if (text) {
      lobbyStatusError = true;
      lobbyStatus = text;
    }
    render();
  }
}

async function copyTextWithFeedback(text: string, successLabel: string): Promise<void> {
  playDuelSe('click');
  try {
    await navigator.clipboard.writeText(text);
    lobbyCopyNote = successLabel;
  } catch {
    lobbyCopyNote = text;
  }
  const note = document.querySelector<HTMLElement>('#lobby-copy-note');
  if (note) note.textContent = lobbyCopyNote;
}

async function shareInviteLink(): Promise<void> {
  const url = buildInviteUrl(onlineRoomCode);
  if (!url) return;
  const formatted = formatRoomCode(onlineRoomCode);
  const shareText = tl(
    `Let's duel in One Question, One Kill! (${selectedLevel}) Room: ${formatted}`,
    `「一問一殺」で対戦しよう！（${selectedLevel} 語彙）番号：${formatted}`,
    `¡Duelo de vocabulario japonés conmigo! (${selectedLevel}) Código: ${formatted}`,
    `来玩《一问一杀》日语词汇双人对战！（${selectedLevel}）房间号：${formatted}`,
    `일문일살 일본어 어휘 대전 같이 해요! (${selectedLevel}) 방 번호: ${formatted}`,
    `لنتبارز في لعبة مفردات اليابانية! (${selectedLevel}) الغرفة: ${formatted}`,
  );
  if (navigator.share) {
    playDuelSe('click');
    try {
      await navigator.share({ title: document.title, text: shareText, url });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  await copyTextWithFeedback(
    url,
    tl('Invite link copied! Send it to your friend.', '招待リンクをコピーしました！友達に送ってください。', '¡Enlace copiado! Envíalo a tu amigo.', '邀请链接已复制！发给朋友吧。', '초대 링크가 복사되었습니다! 친구에게 보내세요.', 'تم نسخ رابط الدعوة! أرسله لصديقك.'),
  );
}

function toggleRematchReady(): void {
  if (mode !== 'online' || peerLeftResult || !onlineClient?.connected) return;
  playDuelSe('click');
  rematchLocalReady = !rematchLocalReady;
  sendOnline({ type: 'rematch-ready', payload: { ready: rematchLocalReady } });
  if (rematchLocalReady && rematchPeerReady && isOnlineHost()) {
    void startOnlineMatch();
    return;
  }
  renderResult();
}

// ---------- Rendering Helpers ----------

function fighterMotion(id: PlayerId): FighterMotion {
  if (phase !== 'RESOLVE' || !lastResult) return 'battle-ready';
  if (lastResult.outcome === 'CLASH') return 'clash';
  if (lastResult.outcome === 'NO_HIT') return 'battle-ready';
  if (id === lastResult.attackerId) {
    return lastResult.outcome === 'CRITICAL' ? 'critical' : 'attack';
  }
  if (id === lastResult.defenderId && lastResult.outcome === 'GUARD') {
    return 'guard';
  }
  return 'battle-ready';
}

function impactFeedback(id: PlayerId): string {
  if (phase !== 'RESOLVE' || !battleImpactVisible || !lastResult) return '';
  if (lastResult.outcome === 'CLASH' || lastResult.outcome === 'NO_HIT') return '';
  if (id !== lastResult.defenderId) return '';
  if (lastResult.outcome === 'CRITICAL') {
    return `${tl('CRITICAL!', '会心！', '¡CRÍTICO!', '会心！', '회심!', 'حاسمة!')} −${lastResult.damage}`;
  }
  if (lastResult.outcome === 'GUARD') {
    return `${tl('GUARD', '防御', 'BLOQUEO', '防御', '방어', 'دفاع')} −${lastResult.damage}`;
  }
  return `−${lastResult.damage}`;
}

function fighterDisplayName(id: PlayerId): string {
  if (mode !== 'online') return fighterNames[id];
  const tag = id === 'player' ? 'P1' : 'P2';
  const you = id === localSlot()
    ? `<em class="you-badge">${tl('YOU', 'あなた', 'TÚ', '你', '나', 'أنت')}</em>`
    : '';
  return `${tag} ${fighterNames[id]}${you}`;
}

function fighterMarkup(id: PlayerId): string {
  const f = match.state.fighters[id];
  const hpTone = f.hp <= 25 ? 'danger' : f.hp <= 50 ? 'tired' : '';
  const knockedOut = f.hp <= 0;
  const motion = fighterMotion(id);
  const isStriking = motion === 'attack' || motion === 'critical' || motion === 'clash';
  const tookNormalHit = phase === 'RESOLVE' && battleImpactVisible && lastResult?.defenderId === id && (lastResult.outcome === 'ATTACK' || lastResult.outcome === 'GUARD');
  const tookCritical = phase === 'RESOLVE' && battleImpactVisible && lastResult?.defenderId === id && lastResult.outcome === 'CRITICAL';
  const guardSpark = phase === 'RESOLVE' && battleImpactVisible && lastResult?.defenderId === id && lastResult.outcome === 'GUARD';
  const ownLocked = phase === 'QUESTION_OPEN' && id === localSlot() && localSubmittedChoiceId !== null;
  const localClass = mode === 'online' && id === localSlot() ? 'is-local' : '';
  const legacyShields = C.enableLegacyShieldsAndSpecials
    ? `<div class="shields">${Array.from({ length: C.maxShield }, (_, i) => `<i class="${i < f.shield ? 'on' : ''}">◆</i>`).join('')}</div>`
    : '';

  return `<section class="fighter ${id} ${localClass} ${guardSpark ? 'guard-spark' : ''} ${isStriking ? 'striking' : ''} ${hpTone} ${knockedOut ? 'ko' : ''} ${tookNormalHit ? 'hit' : ''} ${tookCritical ? 'critical-hit' : ''} ${ownLocked ? 'locked-stance' : ''}">
    <div class="name"><b>${fighterDisplayName(id)}</b><span>${'●'.repeat(f.roundWins)}${'○'.repeat(C.roundsToWin - f.roundWins)}</span></div>
    <div class="hp"><i style="width:${f.hp}%"></i><span>${f.hp}</span></div>
    ${legacyShields}
    <canvas class="sprite" width="448" height="448" data-character="${id === 'player' ? 'amaterasu' : 'zora'}" data-motion="${motion}" aria-label="${fighterNames[id]}"></canvas>
    ${impactFeedback(id) ? `<b class="impact-feedback" aria-live="polite">${impactFeedback(id)}</b>` : ''}
  </section>`;
}

function centerArenaEffectMarkup(): string {
  if (phase !== 'RESOLVE' || !battleImpactVisible || !lastResult) return '';
  if (lastResult.outcome === 'CLASH') {
    const label = clashStreak > 1
      ? `${tl('CLASH', '鍔迫り合い', 'CHOQUE', '拼刀', '격돌', 'اشتباك')} ×${clashStreak}`
      : tl('CLASH!', '鍔迫り合い！', '¡CHOQUE!', '拼刀！', '격돌!', 'اشتباك!');
    return `<div class="clash-burst" aria-hidden="true"><span class="clash-badge">${label}</span></div>`;
  }
  if (lastResult.outcome === 'CRITICAL') {
    return `<div class="critical-slash" aria-hidden="true"></div>`;
  }
  return '';
}

function returnToTitle(notifyPeer = true): void {
  clearAllAsync();
  closeOnlineSession(notifyPeer, 'title');
  mode = 'cpu';
  cpuPaused = false;
  lobbyOpen = false;
  phase = 'TITLE';
  render();
}

function handleExitClick(): void {
  if (exitArmed) {
    playDuelSe('click');
    returnToTitle(true);
    return;
  }
  playDuelSe('click');
  exitArmed = true;
  const btn = document.querySelector<HTMLButtonElement>('#home');
  if (btn) {
    btn.classList.add('armed');
    btn.textContent = duelLabels.confirmExit(activeUiLang());
  }
  clearTimeout(exitArmTimer);
  exitArmTimer = window.setTimeout(() => {
    exitArmed = false;
    const b = document.querySelector<HTMLButtonElement>('#home');
    if (b) {
      b.classList.remove('armed');
      b.textContent = '×';
    }
  }, 2800);
}

function onlineLobbyMarkup(): string {
  if (!lobbyOpen) return '';

  if (lobbyView === 'invite-landing') {
    const formatted = formatRoomCode(lobbyInputCode);
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tl('FRIEND INVITE', '友達からの招待', 'INVITACIÓN', '好友邀请', '친구 초대', 'دعوة صديق')}</p>
        <h2 id="lobby-title">${tl('Join the duel?', '対戦に参加しますか？', '¿Unirte al duelo?', '加入好友对战？', '대전에 참가할까요?', 'هل تنضم للمبارزة؟')}</h2>
        <div class="invite-pill"><span>${tl('Room', '部屋番号', 'Sala', '房间号', '방 번호', 'الغرفة')}</span><strong>${formatted}</strong></div>
        <button type="button" class="primary" id="join-room" ${lobbyBusy ? 'disabled' : ''}>${lobbyBusy ? tl('Connecting…', '接続中…', 'Conectando…', '连接中…', '연결 중…', 'جاري الاتصال…') : tl('Join duel', '対戦に参加する', 'Unirse al duelo', '加入对战', '대전 참가하기', 'انضم للمبارزة')}</button>
        ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
        <button type="button" class="lobby-back" id="close-lobby">${tl('Back to title', 'タイトルへ', 'Volver al menú', '返回主菜单', '타이틀로', 'العودة للقائمة')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'host-wait') {
    const inviteUrl = onlineRoomCode ? buildInviteUrl(onlineRoomCode) : '';
    const qrSvg = inviteUrl ? renderQrSvg(inviteUrl, { label: tl('Invite QR code', '招待QRコード', 'Código QR de invitación', '邀请二维码', '초대 QR 코드', 'رمز QR للدعوة') }) : '';
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tl('INVITE A FRIEND', '友達を誘う', 'INVITAR A UN AMIGO', '邀请好友', '친구 초대', 'ادعُ صديقًا')} · ${selectedLevel}</p>
        <h2 id="lobby-title">${tl('Send this invite', '友達に招待を送ろう', 'Envía esta invitación', '发送邀请给朋友', '친구에게 초대 보내기', 'أرسل هذه الدعوة')}</h2>
        ${onlineRoomCode ? `
          <button type="button" class="primary share-primary" id="share-room-link">↗ ${tl('Send invite link', '招待リンクを送る', 'Enviar enlace', '发送邀请链接', '초대 링크 보내기', 'إرسال رابط الدعوة')}</button>
          <p class="lobby-copy-note" id="lobby-copy-note" role="status">${lobbyCopyNote}</p>
          <div class="qr-box">
            <div class="qr-frame">${qrSvg}</div>
            <p class="qr-caption">${tl('Or scan with camera', '隣にいる友達はカメラで読み取り', 'O escanea con la cámara', '面对面可直接扫码加入', '옆에 있는 친구는 카메라로 스캔', 'أو امسح بالكاميرا')}</p>
          </div>
          <div class="code-strip">
            <span>${tl('Room #', '番号', 'Código', '房间号', '번호', 'رقم')}</span>
            <strong class="room-code-inline">${formatRoomCode(onlineRoomCode)}</strong>
            <button type="button" class="lobby-mini-btn" id="copy-room-code">${duelLabels.copy(activeUiLang())}</button>
          </div>
        ` : ''}
        <p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>
        <button type="button" class="lobby-back" id="close-lobby">${tl('Cancel', 'キャンセル', 'Cancelar', '取消', '취소', 'إلغاء')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'join-code') {
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tl('JOIN WITH CODE', 'コードで参加', 'UNIRSE CON CÓDIGO', '输入房间号加入', '코드로 참가', 'انضم بالرمز')}</p>
        <h2 id="lobby-title">${tl('Enter room number', '部屋番号を入力', 'Introduce el código', '输入房间号', '방 번호 입력', 'أدخل رقم الغرفة')}</h2>
        <p class="lobby-hint">${tl('Type the code or paste the invite link.', '友達の画面の番号を入力（招待リンク貼り付けもOK）', 'Escribe el código o pega el enlace.', '输入朋友屏幕上的号码（也可粘贴邀请链接）', '친구의 방 번호를 입력하세요', 'اكتب الرمز أو الصق رابط الدعوة.')}</p>
        <input id="room-code-input" class="code-big-input" type="text" maxlength="120" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="482 910" value="${lobbyInputCode}" ${lobbyBusy ? 'disabled' : ''}>
        <button type="button" class="primary" id="join-room" ${lobbyBusy ? 'disabled' : ''}>${lobbyBusy ? tl('Connecting…', '接続中…', 'Conectando…', '连接中…', '연결 중…', 'جاري الاتصال…') : tl('Join', '参加する', 'Unirse', '加入', '참가하기', 'انضم')}</button>
        ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
        <button type="button" class="lobby-back" id="lobby-to-choose" ${lobbyBusy ? 'disabled' : ''}>${tl('Back', 'もどる', 'Volver', '返回', '뒤로', 'رجوع')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'ready') {
    const me = localSlot();
    const p1Ready = me === 'player' ? lobbyLocalReady : lobbyPeerReady;
    const p2Ready = me === 'cpu' ? lobbyLocalReady : lobbyPeerReady;
    const p1Lang = me === 'player' ? getAppLanguage() : peerLanguage;
    const p2Lang = me === 'cpu' ? getAppLanguage() : peerLanguage;
    const readyText = (ok: boolean) => ok
      ? tl('Ready ✓', '準備OK ✓', 'Listo ✓', '已准备 ✓', '준비 완료 ✓', 'جاهز ✓')
      : tl('Waiting…', '待機中…', 'Esperando…', '等待中…', '대기 중…', 'بانتظار…');
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tl('CONNECTED!', 'つながりました！', '¡CONECTADO!', '已连接！', '연결 완료!', 'تم الاتصال!')} · ${selectedLevel}</p>
        <h2 id="lobby-title">${tl('Ready to duel?', '準備ができたらスタート！', '¿Listos para el duelo?', '准备好开始了吗？', '대전 준비 되셨나요?', 'هل أنتما جاهزان؟')}</h2>
        <p class="lobby-hint">${tl('Each player sees prompts in their own language!', 'お互いの設定言語で同じ語彙が出題されます！', '¡Cada jugador ve las preguntas en su idioma!', '双方各自以所选语言作答同一词汇！', '각자 설정한 언어로 같은 어휘가 출제됩니다!', 'يرى كل لاعب الأسئلة بلغته الخاصة!')}</p>
        <div class="ready-roster">
          <div class="ready-slot ${me === 'player' ? 'me' : ''} ${p1Ready ? 'is-ready' : ''}">
            <strong>${fighterNames.player}${me === 'player' ? `<em class="you-badge">${tl('YOU', 'あなた', 'TÚ', '你', '나', 'أنت')}</em>` : ''}</strong>
            <span>${APP_LANGUAGES[p1Lang]} · ${readyText(p1Ready)}</span>
          </div>
          <div class="ready-slot ${me === 'cpu' ? 'me' : ''} ${p2Ready ? 'is-ready' : ''}">
            <strong>${fighterNames.cpu}${me === 'cpu' ? `<em class="you-badge">${tl('YOU', 'あなた', 'TÚ', '你', '나', 'أنت')}</em>` : ''}</strong>
            <span>${APP_LANGUAGES[p2Lang]} · ${readyText(p2Ready)}</span>
          </div>
        </div>
        <button type="button" class="primary ${lobbyLocalReady ? 'ready-armed' : ''}" id="lobby-ready-btn">${lobbyLocalReady ? tl('Waiting for friend… (Cancel)', '相手を待っています…（取消）', 'Esperando… (Cancelar)', '等待朋友…（取消）', '친구를 기다리는 중… (취소)', 'بانتظار الصديق… (إلغاء)') : tl('Ready!', '準備OK！', '¡Listo!', '准备好了！', '준비 완료!', 'جاهز!')}</button>
        <button type="button" class="lobby-back" id="close-lobby">${tl('Leave room', '部屋を出る', 'Salir de la sala', '离开房间', '방 나가기', 'مغادرة الغرفة')}</button>
      </section>
    </div>`;
  }

  return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
    <section class="lobby-card">
      <p class="eyebrow">${tl('PLAY WITH A FRIEND', '友達と2人対戦', 'JUGAR CON UN AMIGO', '好友双人对战', '친구와 2인 대전', 'العب مع صديق')}</p>
      <h2 id="lobby-title">${tl('How do you want to play?', 'どうやって遊びますか？', '¿Cómo quieres jugar?', '选择加入方式', '어떻게 시작할까요?', 'كيف تريد اللعب؟')}</h2>
      <div class="lobby-choice-stack">
        <button type="button" class="lobby-choice primary-choice" id="create-room">
          <strong>${tl('Invite a friend', '友達を誘う', 'Invitar a un amigo', '邀请朋友', '친구 초대하기', 'دعوة صديق')}</strong>
          <span>${tl(`Create room (${selectedLevel} Vocab) · link or QR`, `部屋を作る（${selectedLevel} 語彙）・リンクやQRで共有`, `Crear sala (${selectedLevel} Vocab) · enlace o QR`, `创建房间（${selectedLevel} 词汇）· 链接或二维码`, `방 만들기 (${selectedLevel} 어휘) · 링크/QR 공유`, `إنشاء غرفة (${selectedLevel}) · رابط أو QR`)}</span>
        </button>
        <button type="button" class="lobby-choice" id="open-join-code">
          <strong>${tl('Join with code', 'コードで参加する', 'Unirse con código', '输入房间号加入', '코드로 참가하기', 'انضم بالرمز')}</strong>
          <span>${tl('Enter the number from your friend', '友達からもらった番号を入力', 'Introduce el número de tu amigo', '输入朋友给的房间号', '친구에게 받은 방 번호 입력', 'أدخل الرقم من صديقك')}</span>
        </button>
      </div>
      ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
      <button type="button" class="lobby-back" id="close-lobby">${tl('Back', 'もどる', 'Volver', '返回', '뒤로', 'رجوع')}</button>
    </section>
  </div>`;
}

function bindLobby(): void {
  if (!lobbyOpen) return;
  const createBtn = document.querySelector<HTMLButtonElement>('#create-room');
  if (createBtn) createBtn.onclick = () => { void createOnlineRoom(); };
  const openJoinBtn = document.querySelector<HTMLButtonElement>('#open-join-code');
  if (openJoinBtn) {
    openJoinBtn.onclick = () => {
      playDuelSe('click');
      lobbyView = 'join-code';
      lobbyStatus = '';
      lobbyStatusError = false;
      render();
      document.querySelector<HTMLInputElement>('#room-code-input')?.focus();
    };
  }
  const backToChooseBtn = document.querySelector<HTMLButtonElement>('#lobby-to-choose');
  if (backToChooseBtn) {
    backToChooseBtn.onclick = () => {
      playDuelSe('click');
      lobbyView = 'choose';
      lobbyStatus = '';
      lobbyStatusError = false;
      render();
    };
  }
  const joinBtn = document.querySelector<HTMLButtonElement>('#join-room');
  if (joinBtn) joinBtn.onclick = () => { void joinOnlineRoom(); };
  const readyBtn = document.querySelector<HTMLButtonElement>('#lobby-ready-btn');
  if (readyBtn) readyBtn.onclick = toggleLobbyReady;
  const input = document.querySelector<HTMLInputElement>('#room-code-input');
  if (input) {
    input.oninput = () => {
      const cleaned = sanitizeRoomCode(input.value);
      input.value = cleaned;
      lobbyInputCode = cleaned;
    };
    input.onkeydown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void joinOnlineRoom();
      }
    };
  }
  const copyCodeBtn = document.querySelector<HTMLButtonElement>('#copy-room-code');
  if (copyCodeBtn) {
    copyCodeBtn.onclick = () => {
      void copyTextWithFeedback(
        onlineRoomCode,
        tl('Room number copied!', '番号をコピーしました！', '¡Código copiado!', '房间号已复制！', '방 번호를 복사했습니다!', 'تم نسخ رقم الغرفة!'),
      );
    };
  }
  const shareLinkBtn = document.querySelector<HTMLButtonElement>('#share-room-link');
  if (shareLinkBtn) shareLinkBtn.onclick = () => { void shareInviteLink(); };
  const closeBtn = document.querySelector<HTMLButtonElement>('#close-lobby');
  if (closeBtn) closeBtn.onclick = closeOnlineLobby;
}

function cpuDifficultySelectorMarkup(): string {
  return `<div class="difficulty-select" role="group" aria-label="${tl('CPU Difficulty', 'CPU難易度', 'Dificultad CPU', 'CPU难度', 'CPU 난이도', 'صعوبة الحاسوب')}">${(['easy', 'normal', 'hard'] as const).map((diff) =>
    `<button type="button" class="difficulty-option ${cpuDifficulty === diff ? 'active' : ''}" data-cpu-diff="${diff}" aria-pressed="${cpuDifficulty === diff}">${cpuDifficultyLabel(diff)}</button>`,
  ).join('')}</div>`;
}

function questionSlotMarkup(): string {
  if (phase === 'PRELOAD' || phase === 'INTRO' || phase === 'ROUND_END') {
    return `<section class="question-slot"><div class="round-banner"><b>${message}</b></div></section>`;
  }
  if (phase === 'FACE_OFF' || !activeClientQuestion) {
    return `<section class="question-slot">
      <div class="standoff-curtain ${afterClashFaceOff ? 'after-clash' : ''}" aria-hidden="true">
        <div class="standoff-mark">⚔</div>
        <b>${afterClashFaceOff
          ? tl('CLASH — READY!', '鍔迫り合い — 構え！', '¡CHOQUE — LISTOS!', '拼刀 — 准备！', '격돌 — 준비!', 'اشتباك — استعد!')
          : tl('FACE OFF', '対峙', 'FRENTE A FRENTE', '对峙', '대치', 'المواجهة')}</b>
        <small>${tl('Wait for the flash…', '出題の瞬間を待て…', 'Espera la señal…', '等待出题瞬间…', '출제 순간을 기다리세요…', 'انتظر لحظة السؤال…')}</small>
      </div>
    </section>`;
  }

  const q = activeClientQuestion;
  const locked = isLocalInputLocked();
  const isResolve = phase === 'RESOLVE';
  const myChoiceId = localSubmittedChoiceId;
  const promptMarkup = q.format === 'image' && q.imageAssetId
    ? `<div class="prompt-image-box" role="img" aria-label="${tl('Vocabulary illustration', '語彙イラスト', 'Ilustración', '词汇插图', '어휘 일러스트', 'صورة المفردة')}"><canvas id="prompt-image-canvas" class="prompt-image-canvas" width="168" height="144"></canvas></div>`
    : `<h2 class="prompt-text" lang="${q.promptLang ?? activeUiLang()}" dir="${isRtlLanguage(q.promptLang ?? activeUiLang()) ? 'rtl' : 'ltr'}">${q.promptText ?? ''}</h2>`;

  const statusPill = phase === 'QUESTION_OPEN' && myChoiceId !== null
    ? `<span class="locked-pill">${tl('Locked', '回答済み', 'Enviado', '已锁定', '선택 완료', 'تم الإرسال')}</span>`
    : '';

  return `<section class="question-slot">
    <section class="question-card ${openFlashActive ? 'just-opened' : ''}">
      <div class="timer"><i id="question-timer"></i></div>
      <div class="question-meta">
        <p class="category">${q.level} · ${posLabel(q.partOfSpeech)}${q.format === 'image' ? ` · ${tl('Image', 'イラスト', 'Imagen', '看图', '그림', 'صورة')}` : ''}</p>
        ${statusPill}
      </div>
      <div class="prompt-stage">${promptMarkup}</div>
      <div class="choices" dir="ltr">
        ${q.choices.map((choice, idx) => {
          const picked = myChoiceId === choice.id;
          const isCorrect = isResolve && resolvedCorrectChoiceId === choice.id;
          const isWrongPicked = isResolve && picked && resolvedCorrectChoiceId !== null && choice.id !== resolvedCorrectChoiceId;
          const cls = [
            picked && !isResolve ? 'selected' : '',
            isCorrect ? 'correct' : '',
            isWrongPicked ? 'incorrect' : '',
          ].filter(Boolean).join(' ');
          return `<button type="button" lang="ja" dir="ltr" data-choice="${choice.id}" ${locked ? 'disabled' : ''} class="${cls}"><span>${idx + 1}</span>${choice.ja}</button>`;
        }).join('')}
      </div>
    </section>
  </section>`;
}

function outcomeAnnouncementClass(): string {
  if (phase !== 'RESOLVE' || !battleImpactVisible || !lastResult) return '';
  switch (lastResult.outcome) {
    case 'CLASH': return 'outcome-clash';
    case 'GUARD': return 'outcome-guard';
    case 'CRITICAL': return 'outcome-critical';
    case 'NO_HIT': return 'outcome-nohit';
    default: return '';
  }
}

function render(): void {
  if (phase === 'TITLE') {
    clearMatchAsync();
    const lang = getAppLanguage();
    root.innerHTML = `<main class="screen title-screen" dir="${isRtlLanguage(lang) ? 'rtl' : 'ltr'}">
      <div class="title-sun" aria-hidden="true"></div>
      <section class="title-card">
        ${duelLanguagePicker(lang)}
        <p class="eyebrow">KAMI × NIHONGO · ${selectedLevel} ${tl('VOCAB DUEL', '語彙対戦', 'DUELO VOCAB', '词汇对战', '어휘 대전', 'مبارزة المفردات')}</p>
        <h1>${tl('One Question, One Kill', '一問一殺', 'Una Pregunta, Un Golpe', '一问一杀', '일문일살', 'سؤال واحد، ضربة واحدة')}</h1>
        <p class="title-rule">${tl('Silence. Flash. Strike. Instant Japanese vocabulary duel!', '静寂 → 出題 → 一閃。語彙力と瞬発力の真剣勝負！', 'Silencio, destello y corte. ¡Duelo instantáneo de vocabulario japonés!', '静寂 → 出题 → 一闪。日语词汇与瞬发力的对决！', '정적 → 출제 → 일섬. 일본어 어휘 순발력 승부!', 'صمت ثم سؤال ثم ضربة! مبارزة فورية لمفردات اليابانية!')}</p>
        ${cpuDifficultySelectorMarkup()}
        <p class="level-hint">${tl('N5 Core Vocabulary · Text & Illustrations · Auto-Guard & Clash', 'N5 語彙4択（翻訳＆イラスト）· 速度差で自動防御＆鍔迫り合い', 'Vocabulario N5 · Texto e ilustraciones · Bloqueo automático y choque', 'N5 词汇4选1（翻译＆插图）· 速度差自动防御与拼刀', 'N5 어휘 4지선다 (번역＆그림) · 속도차 자동방어＆칼날격돌', 'مفردات N5 · نصوص وصور · دفاع تلقائي واشتباك')}</p>
        <div class="title-roster" dir="ltr">
          <figure><canvas class="title-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.player}</figcaption></figure>
          <b class="title-vs">VS</b>
          <figure><canvas class="title-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.cpu}</figcaption></figure>
        </div>
        <div class="title-actions">
          <button type="button" class="primary" id="start">${tl('Play vs CPU', '1人で対戦（CPU）', '1J vs CPU', '单人对战 CPU', '혼자 하기 (CPU)', 'العب ضد الحاسوب')}</button>
          <button type="button" class="secondary-action online-btn" id="open-online">${tl('Play with a friend (2P)', '友達と対戦（2人）', 'Jugar con amigo (2J)', '好友双人对战', '친구와 대전 (2인)', 'العب مع صديق (لاعبان)')}</button>
        </div>
        <details>
          <summary>${tl('How to play', '遊び方', 'Cómo jugar', '玩法说明', '게임 방법', 'طريقة اللعب')}</summary>
          <p>${tl(
            'Wait through the quiet face-off, then pick the matching Japanese word within 3 seconds. Both correct within 100ms = CLASH (0 dmg, rapid rematch)! Within 300ms = Auto-Guard (0.5× dmg). Over 300ms = Strike (1× dmg). Only one correct = CRITICAL (1.5× dmg). Best of 3 rounds (60s each, Sudden Death on tie).',
            '対峙の静寂のあと、突如現れる語彙を3秒以内に4択から選ぼう！両者正解で差が100ms以内なら「鍔迫り合い（0ダメージ＆即再出題）」、300ms以内なら「自動防御（半減）」、300ms超なら「通常攻撃」。片方だけ正解なら「会心（1.5倍）」。60秒・二本先取（同HPならサドンデス）！',
            'Espera el cara a cara y elige la palabra japonesa en 3 s. Ambos aciertan ≤100 ms: Choque (0 daño). ≤300 ms: Bloqueo (0.5×). >300 ms: Ataque (1×). Solo uno acierta: Crítico (1.5×). Al mejor de 3 rondas de 60 s.',
            '静寂对峙后，3秒内选出对应的日语单词！双方答对且相差≤100ms触发拼刀（0伤且极速再出题）；≤300ms自动防御（0.5倍）；>300ms普通攻击；仅一方答对触发会心（1.5倍）。每回合60秒，三局两胜！',
            '고요한 대치 후 3초 안에 맞는 일본어 단어를 고르세요! 둘 다 정답에 100ms 이하 차이 = 칼날 격돌(0피해, 즉시 재출제), 300ms 이하 = 자동 방어(0.5배), 300ms 초과 = 일반 공격, 한쪽만 정답 = 회심(1.5배). 60초 2선승제!',
            'انتظر لحظة المواجهة ثم اختر الكلمة اليابانية خلال 3 ثوانٍ. إجابة صحيحة للطرفين بفارق ≤100ms = اشتباك (0 ضرر). ≤300ms = دفاع تلقائي (نصف الضرر). >300ms = هجوم عادي. إجابة صحيحة لطرف واحد = ضربة حاسمة (1.5×). الأفضل من 3 جولات (60 ثانية).',
          )}</p>
        </details>
        <a class="runner-link" href="${runnerHref()}">${duelLabels.runner(lang)}</a>
      </section>
      ${onlineLobbyMarkup()}
    </main>`;

    bindDuelLanguage(() => render());
    root.querySelectorAll<HTMLButtonElement>('[data-cpu-diff]').forEach((btn) => {
      btn.onclick = () => {
        playDuelSe('click');
        cpuDifficulty = btn.dataset.cpuDiff as CpuDifficulty;
        render();
      };
    });
    document.querySelector<HTMLButtonElement>('#start')!.onclick = () => { void startCpuMatch(); };
    document.querySelector<HTMLButtonElement>('#open-online')!.onclick = () => openOnlineLobby();
    bindLobby();
    animatePreview();
    return;
  }

  if (phase === 'RESULT') {
    renderResult();
    return;
  }

  const modeBadge = mode === 'online'
    ? `<span class="hud-mode-badge">2P · ${localSlot() === 'player' ? 'P1' : 'P2'}</span>`
    : '';
  const urgentClock = !suddenDeath && roundRemainingMs <= 10_000;
  const shakeCls = battleShakeKind === 'heavy' ? 'shake-heavy' : battleShakeKind === 'light' ? 'shake-light' : '';
  const canPause = mode === 'cpu' && (phase === 'FACE_OFF' || phase === 'QUESTION_OPEN');

  root.innerHTML = `<main class="screen battle-screen">
    <section class="battle-panel ${shakeCls} ${openFlashActive ? 'flash-open' : ''}">
      <header class="battle-hud">
        <span class="hud-chip"><small>${tl('Round', 'ラウンド', 'Ronda', '回合', '라운드', 'جولة')}</small><b>${match.state.round} / ${C.roundsToWin + 1}</b>${modeBadge}</span>
        <strong class="hud-clock ${urgentClock ? 'urgent' : ''}" id="round-clock">${formatTime()}</strong>
        <div class="hud-controls">
          ${canPause ? `<button type="button" class="sound" id="pause-btn" aria-label="${tl('Pause', '一時停止', 'Pausa', '暂停', '일시정지', 'إيقاف مؤقت')}">${cpuPaused ? '▶' : '⏸'}</button>` : ''}
          <button type="button" class="sound ${soundMuted ? 'muted' : ''}" id="mute-btn" aria-pressed="${soundMuted}" aria-label="${tl('Toggle sound', '効果音切替', 'Sonido', '音效开关', '효과음', 'الصوت')}">${soundMuted ? '🔇' : '🔊'}</button>
          <button type="button" class="sound ${exitArmed ? 'armed' : ''}" id="home" aria-label="${duelLabels.menu(activeUiLang())}">${exitArmed ? duelLabels.confirmExit(activeUiLang()) : '×'}</button>
        </div>
      </header>
      <div class="arena ${phase === 'FACE_OFF' ? 'face-off' : ''}">
        ${fighterMarkup('player')}
        <div class="versus">VS</div>
        ${fighterMarkup('cpu')}
        ${centerArenaEffectMarkup()}
      </div>
      <div class="announcement ${outcomeAnnouncementClass()}" dir="${isRtlLanguage(activeUiLang()) ? 'rtl' : 'ltr'}" aria-live="polite">${message}</div>
      ${questionSlotMarkup()}
      ${cpuPaused ? `<div class="pause-overlay" role="dialog" aria-modal="true">
        <section class="pause-card">
          <h2>${tl('Paused', '一時停止中', 'En pausa', '已暂停', '일시정지', 'متوقف مؤقتًا')}</h2>
          <p>${tl('Take a breath. The duel resumes where you left off.', 'ひと息ついたら再開できます。', 'Toma un respiro y reanuda el duelo.', '休息一下，随时继续对决。', '잠시 숨을 고르고 다시 시작하세요.', 'خذ نفسًا واستأنف المبارزة.')}</p>
          <button type="button" class="primary" id="resume-btn">${tl('Resume', '再開する', 'Reanudar', '继续', '재개', 'استئناف')}</button>
          <button type="button" class="lobby-back" id="pause-to-title">${duelLabels.menu(activeUiLang())}</button>
        </section>
      </div>` : ''}
    </section>
    ${disconnectMessage ? `<div class="disconnect-overlay" role="alertdialog" aria-modal="true"><section class="disconnect-card"><h2>${tl('Duel ended', '対戦終了', 'Duelo terminado', '对战结束', '대전 종료', 'انتهت المبارزة')}</h2><p>${disconnectMessage}</p><button type="button" class="primary" id="disconnect-title">${duelLabels.menu(activeUiLang())}</button></section></div>` : ''}
  </main>`;

  document.querySelector<HTMLButtonElement>('#home')!.onclick = handleExitClick;
  document.querySelector<HTMLButtonElement>('#mute-btn')!.onclick = () => {
    soundMuted = !soundMuted;
    if (!soundMuted) rawPlaySe('click');
    render();
  };
  const pauseBtn = document.querySelector<HTMLButtonElement>('#pause-btn');
  if (pauseBtn) pauseBtn.onclick = toggleCpuPause;
  const resumeBtn = document.querySelector<HTMLButtonElement>('#resume-btn');
  if (resumeBtn) resumeBtn.onclick = toggleCpuPause;
  const pauseTitleBtn = document.querySelector<HTMLButtonElement>('#pause-to-title');
  if (pauseTitleBtn) pauseTitleBtn.onclick = () => { playDuelSe('click'); returnToTitle(false); };
  const disconnectBtn = document.querySelector<HTMLButtonElement>('#disconnect-title');
  if (disconnectBtn) disconnectBtn.onclick = () => { playDuelSe('click'); returnToTitle(false); };

  bindChoiceButtons();

  // Re-draw image canvas if currently visible on screen
  if ((phase === 'QUESTION_OPEN' || phase === 'RESOLVE') && activeClientQuestion?.format === 'image' && activeClientQuestion.imageAssetId) {
    const canvas = document.querySelector<HTMLCanvasElement>('#prompt-image-canvas');
    if (canvas) void renderVocabImageToCanvas(canvas, activeClientQuestion.imageAssetId);
  }

  cancelAnimationFrame(battleRaf);
  animateBattle();
}

function bindChoiceButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button) => {
    const choiceId = button.dataset.choice!;
    button.onpointerdown = (event) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      if (pointerDownBeforeOpen) return;
      submitLocalChoice(choiceId, 'pointer');
    };
    button.onclick = () => {
      // Supports keyboard Enter/Space focus activation and fallback click
      if (pointerDownBeforeOpen) return;
      submitLocalChoice(choiceId, 'pointer');
    };
  });
}

function updateFighterSprites(now: number): void {
  const elapsed = phase === 'RESOLVE' ? now - battleStartedAt : now;
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-character]')) {
    const character = canvas.dataset.character as 'amaterasu' | 'zora';
    const motion = canvas.dataset.motion as FighterMotion;
    void drawFighterMotion(canvas, character, motion, elapsed, { hitstopMs: battleHitstopMs });
  }
  const beam = root.querySelector<HTMLCanvasElement>('.beam-effect');
  if (beam) void drawBeamEffect(beam, elapsed);
}

function animatePreview(): void {
  clearTimeout(previewTimer);
  if (phase !== 'TITLE' && phase !== 'RESULT') return;
  updateFighterSprites(performance.now());
  previewTimer = window.setTimeout(animatePreview, 150);
}

function animateBattle(): void {
  if (phase === 'TITLE' || phase === 'RESULT') return;
  updateFighterSprites(performance.now());
  battleRaf = requestAnimationFrame(animateBattle);
}

function renderLiveTimers(now = performance.now()): void {
  const clock = document.querySelector<HTMLElement>('#round-clock');
  if (clock) {
    clock.textContent = formatTime();
    clock.classList.toggle('urgent', !suddenDeath && roundRemainingMs <= 10_000);
  }
  const bar = document.querySelector<HTMLElement>('#question-timer');
  if (bar && phase === 'QUESTION_OPEN' && questionShownAtPerfMs > 0) {
    const ratio = Math.max(0, Math.min(1, (questionDeadlinePerfMs - now) / C.answerLimitMs));
    bar.style.width = `${ratio * 100}%`;
  } else if (bar && phase === 'RESOLVE') {
    bar.style.width = '0%';
  }
}

function formatTime(): string {
  if (suddenDeath) return '∞';
  return String(Math.max(0, Math.ceil(roundRemainingMs / 1000))).padStart(2, '0');
}

// ---------- Result & Vocabulary Review (§9.3) ----------

function metric(label: string, value: string | number): string {
  return `<div><span>${label}</span><b>${value}</b></div>`;
}

function rematchStatusBanner(): string {
  if (mode !== 'online') return '';
  if (peerLeftResult || !onlineClient?.connected) {
    return `<p class="rematch-banner ended">${tl('Your rival left the room.', '相手がルームを退出しました。', 'Tu rival salió de la sala.', '对手已离开房间。', '상대가 방을 나갔습니다.', 'غادر خصمك الغرفة.')}</p>`;
  }
  if (rematchPeerReady && !rematchLocalReady) {
    return `<p class="rematch-banner ready">${tl('Your rival wants a rematch!', '相手が再戦を希望しています！', '¡Tu rival quiere revancha!', '对手请求再战！', '상대가 재대결을 원합니다!', 'يريد خصمك جولة إعادة!')}</p>`;
  }
  if (rematchLocalReady && !rematchPeerReady) {
    return `<p class="rematch-banner waiting">${tl('Waiting for your rival to accept…', '相手の再戦待ち…', 'Esperando confirmación…', '等待对手同意再战…', '상대의 재대결 수락 대기 중…', 'بانتظار موافقة خصمك…')}</p>`;
  }
  return '';
}

function renderVocabReviewSection(): string {
  const lang = getAppLanguage();
  const missed = reviewLog.filter((item) => !item.correct);
  const solved = reviewLog.filter((item) => item.correct);
  const reviewMissedLabel = t('Review mistakes', 'まちがえた単語を復習', 'Repasar errores', '复习错词', '오답 어휘 복습', 'مراجعة الأخطاء', lang);
  const reviewSolvedLabel = t('Review correct words', '正解した単語を復習', 'Repasar aciertos', '复习答对的词', '맞힌 어휘 복습', 'مراجعة الإجابات الصحيحة', lang);

  const renderCard = (item: ReviewItem, idx: number, isMissed: boolean) => {
    const pickedChoice = item.choices.find((c) => c.id === item.pickedChoiceId);
    const canvasId = `rev-img-${isMissed ? 'm' : 's'}-${idx}`;
    const promptDir = isRtlLanguage(item.promptLang ?? lang) ? 'rtl' : 'ltr';
    const head = item.format === 'image' && item.imageAssetId
      ? `<div class="vocab-review-head">
          <div class="vocab-review-thumb"><canvas id="${canvasId}" data-review-asset="${item.imageAssetId}" width="104" height="92"></canvas></div>
          <div>
            <p class="vocab-review-prompt" lang="ja">${item.correctJa}</p>
            <p class="vocab-review-sub">${tl('Illustration', 'イラスト問題', 'Ilustración', '看图题', '그림 문제', 'سؤال صورة')} · ${posLabel(item.partOfSpeech)}</p>
          </div>
        </div>`
      : `<div class="vocab-review-head">
          <div>
            <p class="vocab-review-prompt" dir="${promptDir}" lang="${item.promptLang ?? lang}">${item.promptText ?? ''}</p>
            <p class="vocab-review-sub">${posLabel(item.partOfSpeech)}</p>
          </div>
        </div>`;

    const timeNote = item.responseTimeMs !== undefined ? ` (${(item.responseTimeMs / 1000).toFixed(2)}s)` : '';
    return `<article>
      ${head}
      <p class="vocab-review-line">${duelLabels.correct(lang)}: <b class="correct-text" lang="ja">${item.correctJa}</b></p>
      <p class="vocab-review-line">${duelLabels.picked(lang)}: <b class="${isMissed ? 'miss-text' : 'correct-text'}" lang="ja">${pickedChoice?.ja ?? duelLabels.skipped(lang)}</b>${timeNote}</p>
    </article>`;
  };

  return `<section class="study-tools">
    ${missed.length
      ? `<details class="missed"><summary>× ${reviewMissedLabel} · ${missed.length}</summary>${missed.map((it, i) => renderCard(it, i, true)).join('')}</details>`
      : reviewLog.length
        ? `<p class="all-clear">★ ${t('All correct!', '全問正解！', '¡Todo correcto!', '全部答对！', '모두 정답!', 'كل الإجابات صحيحة!', lang)}</p><div class="missed-empty">× ${reviewMissedLabel} · 0</div>`
        : ''}
    ${solved.length
      ? `<details class="correct-review"><summary>✓ ${reviewSolvedLabel} · ${solved.length}</summary>${solved.map((it, i) => renderCard(it, i, false)).join('')}</details>`
      : ''}
  </section>`;
}

function renderResult(): void {
  clearMatchAsync();
  const lang = getAppLanguage();
  const me = localSlot();
  const rival = otherPlayer(me);
  const s = stats[me];
  const rs = stats[rival];
  const total = s.correct + s.wrong + s.unanswered;
  const accuracy = total ? Math.round((s.correct / total) * 100) : 0;
  // §9.3: Average reaction time only over correct answers; empty ('—') if 0 correct
  const average = s.times.length ? `${(s.times.reduce((a, b) => a + b, 0) / s.times.length / 1000).toFixed(2)}s` : '—';
  const fastest = s.times.length ? `${(Math.min(...s.times) / 1000).toFixed(2)}s` : '—';
  const rivalTotal = rs.correct + rs.wrong + rs.unanswered;
  const rivalAccuracy = rivalTotal ? Math.round((rs.correct / rivalTotal) * 100) : 0;
  const rivalAvg = rs.times.length ? `${(rs.times.reduce((a, b) => a + b, 0) / rs.times.length / 1000).toFixed(2)}s` : '—';
  const won = match.state.winner === me;

  const retryLabel = mode === 'online'
    ? (rematchLocalReady
      ? t('Waiting… (Cancel)', '待機中…（取消）', 'Esperando… (Cancelar)', '等待中…（取消）', '대기 중… (취소)', 'بانتظار… (إلغاء)', lang)
      : rematchPeerReady
        ? t('Accept rematch!', '再戦を受ける！', '¡Aceptar revancha!', '接受再战！', '재대결 수락!', 'قبول الإعادة!', lang)
        : t('Rematch', '再戦する', 'Revancha', '再来一局', '재대결', 'مباراة إعادة', lang))
    : duelLabels.again(lang);

  const retryDisabled = mode === 'online' && (peerLeftResult || !onlineClient?.connected);
  const modeEyebrow = mode === 'online'
    ? `KAMI × NIHONGO · 2P ONLINE · ${selectedLevel}`
    : `KAMI × NIHONGO · ${selectedLevel} · ${cpuDifficultyLabel(cpuDifficulty)}`;

  const rivalSummary = mode === 'online'
    ? `<div class="rival-summary"><span>${t('Rival', '相手', 'Rival', '对手', '상대', 'الخصم', lang)} (${fighterNames[rival]})</span><b>${duelLabels.accuracy(lang)} ${rivalAccuracy}% · ${t('Avg', '平均', 'Prom.', '均时', '평균', 'متوسط', lang)} ${rivalAvg}</b></div>`
    : '';

  root.innerHTML = `<main class="screen result-screen" dir="${isRtlLanguage(lang) ? 'rtl' : 'ltr'}">
    <section class="result-card">
      ${duelLanguagePicker(lang)}
      <div class="result-top">
        <div>
          <p class="eyebrow">${modeEyebrow}</p>
          <h1 class="${won ? 'win' : 'lose'}">${won ? t('Victory!', '勝利！', '¡Victoria!', '胜利！', '승리!', 'انتصار!', lang) : t('Try again', '次は勝とう', 'Otra oportunidad', '再接再厉', '다시 도전', 'حاول مجددًا', lang)}</h1>
          <p class="result-sub">${mode === 'online' ? `${fighterNames[me]} (${me === 'player' ? 'P1' : 'P2'}) · ` : ''}${duelLabels.accuracy(lang)} ${accuracy}% · ${t('Avg', '平均', 'Prom.', '均时', '평균', 'متوسط', lang)} ${average}</p>
          <p class="result-score" dir="ltr">${match.state.fighters.player.roundWins}<span> — </span>${match.state.fighters.cpu.roundWins}</p>
        </div>
        <div class="result-roster" dir="ltr">
          <canvas class="result-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-label="${fighterNames.player}"></canvas>
          <canvas class="result-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-label="${fighterNames.cpu}"></canvas>
        </div>
      </div>
      ${rivalSummary}
      ${rematchStatusBanner()}
      <h2 class="learning-heading">${t('Match stats', '対戦と語彙の記録', 'Estadísticas', '对战与词汇记录', '대전 및 어휘 기록', 'إحصاءات المبارزة', lang)}</h2>
      <div class="metrics">
        ${metric(t('Correct', '正解数', 'Aciertos', '正确数', '정답 수', 'صحيح', lang), s.correct)}
        ${metric(t('Accuracy', '正答率', 'Precisión', '正确率', '정답률', 'الدقة', lang), `${accuracy}%`)}
        ${metric(t('Avg. time', '平均正解時間', 'Promedio', '平均用时', '평균 시간', 'متوسط الوقت', lang), average)}
        ${metric(t('Fastest', '最速正解', 'Más rápido', '最快', '최단 시간', 'الأسرع', lang), fastest)}
        ${metric(t('Attacks', '攻撃', 'Ataques', '攻击', '공격', 'هجمات', lang), s.attacks)}
        ${metric(t('Guards', '自動防御', 'Bloqueos', '自动防御', '자동 방어', 'دفاع', lang), s.guards)}
        ${metric(t('Clashes', '鍔迫り合い', 'Choques', '拼刀', '칼날 격돌', 'اشتباك', lang), s.clashes)}
        ${metric(t('Criticals', '会心', 'Críticos', '会心', '회심', 'حاسمة', lang), s.criticals)}
        ${metric(t('Rounds', '取得ラウンド', 'Rondas', '胜局', '승리 라운드', 'الجولات', lang), `${match.state.fighters[me].roundWins} / ${C.roundsToWin}`)}
      </div>
      ${renderVocabReviewSection()}
      <div class="study-actions">
        <button type="button" id="retry" class="${rematchPeerReady && !rematchLocalReady ? 'rematch-highlight' : ''}" ${retryDisabled ? 'disabled' : ''}>${retryLabel}</button>
        <button type="button" id="title">${duelLabels.menu(lang)}</button>
      </div>
    </section>
  </main>`;

  animatePreview();
  document.querySelector<HTMLButtonElement>('#retry')!.onclick = mode === 'online' ? toggleRematchReady : () => { void startCpuMatch(); };
  document.querySelector<HTMLButtonElement>('#title')!.onclick = () => {
    playDuelSe('click');
    returnToTitle(true);
  };
  bindDuelLanguage(() => renderResult());

  // Render any illustration thumbnails in the vocabulary review
  root.querySelectorAll<HTMLCanvasElement>('[data-review-asset]').forEach((canvas) => {
    const assetId = canvas.dataset.reviewAsset!;
    void renderVocabImageToCanvas(canvas, assetId);
  });

  // Preserve shared KamiGameResults card & social share integration
  window.KamiGameResults?.mount(root.querySelector<HTMLElement>('.result-screen')!, {
    gameName: t('One Question, One Kill', '一問一殺', 'Una Pregunta, Un Golpe', '一问一杀', '일문일살', 'سؤال واحد، ضربة واحدة', lang),
    language: lang === 'ar' ? 'en' : lang,
    backgroundAsset: new URL('../../../asset/background/3.webp', import.meta.url).href,
    characterAsset: [
      { src: new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href, frameWidth: 201, frameHeight: 256, stripWhiteBg: false },
    ],
    primaryMetric: { label: duelLabels.correct(lang), value: s.correct },
    secondaryMetrics: [
      { label: duelLabels.accuracy(lang), value: `${accuracy}%` },
      { label: t('Avg. time', '平均時間', 'Promedio', '均时', '평균', 'متوسط', lang), value: average },
      { label: t('Clashes', '鍔迫り合い', 'Choques', '拼刀', '격돌', 'اشتباك', lang), value: s.clashes },
    ],
    achievementMessage: won
      ? t('Victory!', '勝利！', '¡Victoria!', '胜利！', '승리!', 'انتصار!', lang)
      : t('Try again', '次は勝とう', 'Otra oportunidad', '再接再厉', '다시 도전', 'حاول مجددًا', lang),
    retryButton: root.querySelector<HTMLButtonElement>('#retry')!,
    titleButton: root.querySelector<HTMLButtonElement>('#title')!,
    onLanguageChange: (language: string) => {
      if (Object.hasOwn(APP_LANGUAGES, language)) {
        setAppLanguage(language as AppLanguage);
        renderResult();
      }
    },
  });
}

// ---------- Global Event Listeners (Input Lock, Visibility, Pagehide) ----------

window.addEventListener('pointerdown', () => {
  if (phase !== 'QUESTION_OPEN' || !questionInputReady) {
    pointerDownBeforeOpen = true;
  }
}, { capture: true });

window.addEventListener('pointerup', () => {
  pointerDownBeforeOpen = false;
}, { capture: true });

window.addEventListener('pointercancel', () => {
  pointerDownBeforeOpen = false;
}, { capture: true });

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

  if (phase !== 'QUESTION_OPEN' || !questionInputReady) {
    keysHeldBeforeOpen.add(event.key);
  }

  if (event.key === 'Escape') {
    if (phase === 'TITLE' && lobbyOpen && !lobbyBusy) {
      closeOnlineLobby();
      return;
    }
    if (mode === 'cpu' && (phase === 'FACE_OFF' || phase === 'QUESTION_OPEN')) {
      toggleCpuPause();
      return;
    }
  }

  if (phase === 'QUESTION_OPEN' && !isLocalInputLocked() && activeClientQuestion) {
    if (keysHeldBeforeOpen.has(event.key)) return;
    const index = ['1', '2', '3', '4'].indexOf(event.key);
    if (index >= 0 && activeClientQuestion.choices[index]) {
      submitLocalChoice(activeClientQuestion.choices[index]!.id, 'keyboard');
    }
    return;
  }

  if ((event.key === 'Enter' || event.key === ' ') && document.activeElement === document.body) {
    if (phase === 'TITLE' && !lobbyOpen) {
      event.preventDefault();
      void startCpuMatch();
    } else if (phase === 'RESULT') {
      event.preventDefault();
      if (mode === 'online') toggleRematchReady();
      else void startCpuMatch();
    }
  }
});

window.addEventListener('keyup', (event) => {
  keysHeldBeforeOpen.delete(event.key);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' && (phase === 'FACE_OFF' || phase === 'QUESTION_OPEN')) {
    hiddenDuringQuestion = true;
  }
});

window.addEventListener('pagehide', () => {
  if (onlineClient?.connected) {
    onlineClient.close(true, 'exit');
  }
});

// Boot
prepareDuel();
const initialInviteCode = parseInviteRoomCode();
if (initialInviteCode) {
  mode = 'online';
  lobbyOpen = true;
  lobbyView = 'invite-landing';
  lobbyInputCode = initialInviteCode;
}
render();
