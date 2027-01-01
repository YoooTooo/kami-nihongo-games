import '../../../asset/js/shared-result/game-results';
import { playSe as rawPlaySe, runnerHref } from '../../learning-ui/learning.js';
import type { SeKind } from '../../learning-ui/learning.js';
import './style.css';
import { SeededRandom } from '@kami-nihongo/game-core';
import {
  CPU_PROFILE_BY_LEVEL,
  GAME_CONFIG as C,
  type QuizLevel,
  type QuizMode,
} from './config.js';
import {
  MatchEngine,
  otherPlayer,
  resolveBattle,
  type BattleResult,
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
  GrammarDeck,
  loadVocabImage,
  renderRubyHtml,
  renderVocabImageToCanvas,
  VOCAB_ENTRIES_BY_LEVEL,
  VocabDeck,
  type ClientQuestionPayload,
  type DuelQuestionDeck,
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
  correctJaRuby?: string;
  explanation?: string;
  pickedChoiceId: string | null;
  correct: boolean;
  responseTimeMs?: number;
};

type BalanceTelemetry = {
  matchId: string;
  mode: 'cpu' | 'online';
  quizMode: QuizMode;
  level: QuizLevel;
  languages: Record<PlayerId, AppLanguage>;
  questionsPerRound: number[];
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
  dodges: 0,
  specials: 0,
  counters: 0,
});

const root = document.querySelector<HTMLDivElement>('#app')!;
const match = new MatchEngine();

let mode: 'cpu' | 'online' = 'cpu';
let selectedQuizMode: QuizMode = C.defaultMode;
let selectedLevel: QuizLevel = C.defaultLevel;
let soundMuted = false;

// Locked per-match settings
let activeMatchId = '';
let activeQuizMode: QuizMode = C.defaultMode;
let activeLevel: QuizLevel = C.defaultLevel;
let matchLanguages: Record<PlayerId, AppLanguage> = { player: getAppLanguage(), cpu: getAppLanguage() };
let matchImagesEnabled = true;

let rng = new SeededRandom(Date.now());
let deck: DuelQuestionDeck | null = null;
let failedImageAssetIds = new Set<string>();

let phase: DuelPhase = 'TITLE';
let roundRemainingMs: number = C.roundTimeMs;
let lastClockTickAt = 0;
let roundExpired = false;
let suddenDeath = false;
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
let defenseDeadlinePerfMs = 0;
let firstCorrectBy: PlayerId | null = null;
let firstCorrectElapsedMs = 0;
let currentMaxAnswerMs: number = C.vocabFirstAnswerMs;
let openFlashActive = false;

// Verified answers on host (or revealed on guest at RESOLVE)
let verifiedAnswers: Partial<Record<PlayerId, VerifiedAnswer>> = {};
let pendingQuestionInvalidationReason: string | null = null;
let resolvedCorrectChoiceId: string | null = null;
let lastResult: BattleResult | null = null;
let battleStartedAt = 0;
let battleImpactVisible = false;
let battleHitstopMs = 0;
let battleShakeKind: 'none' | 'light' | 'heavy' = 'none';
let message = '';
let preloadPercent = 0;
let stats: Record<PlayerId, Stats> = { player: emptyStats(), cpu: emptyStats() };
let reviewLog: ReviewItem[] = [];
let telemetry: BalanceTelemetry = createTelemetry('init');

// CPU pre-planned answer
let cpuPlan: { willAnswer: boolean; choiceId: string; responseTimeMs: number } | null = null;
let cpuPaused = false;
let onlinePauseMenuOpen = false;
let peerSupportsPause = false;
let sharedPaused = false;
let pauseRequested = false;
let pausedHostMs = 0;
let pendingGuestAnswer: AnswerSubmission | null = null;
let pausedRemainingTimerMs = 0;
let cpuPausedAt = 0;
let pausedStageKind: 'face_off' | 'question' | null = null;

// Timers & animation handles
let phaseTimer = 0;
let openTimer = 0;
let prepareCheckTimer = 0;
let cpuAnswerTimer = 0;
let deadlineTimer = 0;
let impactTimer = 0;
let flashTimer = 0;
let previewTimer = 0;
let roundRaf = 0;
let battleRaf = 0;
let openRaf = 0;

// Anti-false-start / anti-hold-to-answer state
const keysHeldBeforeOpen = new Set<string>();
let pointerDownBeforeOpen = false;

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
    quizMode: activeQuizMode,
    level: activeLevel,
    languages: { ...matchLanguages },
    questionsPerRound: [],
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
  if (cpuPaused || sharedPaused || onlinePauseMenuOpen) return true;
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
  cancelAnimationFrame(roundRaf);
  cancelAnimationFrame(battleRaf);
  cancelAnimationFrame(openRaf);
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
  peerSupportsPause = false;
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

function previewAppliedState(state: MatchState, result: BattleResult): MatchState {
  const temp = new MatchEngine();
  temp.state = cloneMatchState(state);
  temp.apply(result);
  return cloneMatchState(temp.state);
}

function roundLabel(round: number): string {
  if (round === 3) return tl('Final round', '最終戦', 'Ronda final', '决胜局', '결승전', 'الجولة الأخيرة');
  return tl(`Round ${round}`, `第${round}回戦`, `Ronda ${round}`, `第${round}回合`, `라운드 ${round}`, `الجولة ${round}`);
}

function quizModeLabel(qm: QuizMode, lang: AppLanguage = activeUiLang()): string {
  return qm === 'vocab'
    ? t('Vocab', '語彙', 'Vocabulario', '词汇', '어휘', 'مفردات', lang)
    : t('Grammar', '文法', 'Gramática', '语法', '문법', 'قواعد', lang);
}

function posLabel(pos: PartOfSpeech): string {
  switch (pos) {
    case 'noun': return tl('Noun', '名詞', 'Sustantivo', '名词', '명사', 'اسم');
    case 'verb': return tl('Verb', '動詞', 'Verbo', '动词', '동사', 'فعل');
    case 'adjective': return tl('Adjective', '形容詞', 'Adjetivo', '形容词', '형용사', 'صفة');
    case 'adverb': return tl('Adverb', '副詞', 'Adverbio', '副词', '부사', 'ظرف');
    case 'kanji': return tl('Kanji', '漢字', 'Kanji', '汉字', '한자', 'كانجي');
    case 'grammar': return tl('Grammar', '文法', 'Gramática', '语法', '문법', 'قواعد');
  }
}

function defenseLabel(rank: string): string {
  switch (rank) {
    case 'DODGE': return tl('Dodge', '完全回避', 'Esquiva', '闪避', '완전 회피', 'تفادي');
    case 'JUST': return tl('Just Guard', 'ジャストガード', 'Bloqueo perfecto', '完美防御', '저스트 가드', 'دفاع مثالي');
    case 'STRONG': return tl('Strong Guard', '強ガード', 'Bloqueo fuerte', '强防御', '강한 방어', 'دفاع قوي');
    case 'NORMAL': return tl('Guard', '通常ガード', 'Bloqueo', '普通防御', '일반 방어', 'دفاع');
    case 'FAILED': return tl('No Guard', 'ガード失敗', 'Sin defensa', '防御失败', '방어 실패', 'بلا دفاع');
    case 'BREAK': return tl('Guard Break', 'ガードブレイク', 'Guardia rota', '破防', '가드 브레이크', 'كسر الدفاع');
    default: return rank;
  }
}

function generateMatchId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildDeck(qm: QuizMode, level: QuizLevel, langs: AppLanguage[]): DuelQuestionDeck {
  if (qm === 'grammar') {
    return new GrammarDeck(level, rng, { matchId: activeMatchId });
  }
  return new VocabDeck(VOCAB_ENTRIES_BY_LEVEL[level], langs, rng, {
    level,
    allowImages: matchImagesEnabled,
    imageRatio: C.imageQuestionRatio,
    matchId: activeMatchId,
  });
}

function updatePreloadBar(percent: number, nextMessage?: string): void {
  preloadPercent = Math.max(0, Math.min(100, Math.round(percent)));
  if (nextMessage !== undefined) message = nextMessage;
  if (phase !== 'PRELOAD') return;
  const fill = document.querySelector<HTMLElement>('#preload-fill');
  const pct = document.querySelector<HTMLElement>('#preload-percent');
  const label = document.querySelector<HTMLElement>('#preload-label');
  const bar = document.querySelector<HTMLElement>('#preload-track');
  if (fill) fill.style.width = `${preloadPercent}%`;
  if (pct) pct.textContent = `${preloadPercent}%`;
  if (label && nextMessage !== undefined) label.textContent = nextMessage;
  if (bar) bar.setAttribute('aria-valuenow', String(preloadPercent));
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
  activeQuizMode = selectedQuizMode;
  activeLevel = selectedLevel;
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
  deck = buildDeck(activeQuizMode, activeLevel, [lang]);

  lastResult = null;
  suddenDeath = false;
  consecutiveInvalidations = 0;
  phase = 'PRELOAD';
  preloadPercent = 5;
  message = tl('Loading battle assets…', '対戦素材を読み込み中…', 'Cargando recursos…', '正在加载对战素材…', '대전 에셋 불러오는 중…', 'جاري تحميل ملفات المبارزة…');
  render();
  await preloadDuelAssets((loaded, total) => {
    const pct = total > 0 ? Math.max(5, Math.round((loaded / total) * 100)) : 100;
    updatePreloadBar(pct);
  });
  if (phase !== 'PRELOAD' || mode !== 'cpu') return;
  updatePreloadBar(100);
  startRound();
}

async function startOnlineMatch(): Promise<void> {
  if (!isOnlineHost() || !onlineClient?.connected) return;
  clearAllAsync();
  cpuPaused = false;
  activeMatchId = generateMatchId();
  activeQuizMode = selectedQuizMode;
  activeLevel = selectedLevel;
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
  deck = buildDeck(activeQuizMode, activeLevel, [matchLanguages.player, matchLanguages.cpu]);

  lastResult = null;
  suddenDeath = false;
  consecutiveInvalidations = 0;
  disconnectMessage = '';
  rematchLocalReady = false;
  rematchPeerReady = false;
  peerLeftResult = false;
  lobbyOpen = false;
  lobbyBusy = false;

  phase = 'PRELOAD';
  preloadPercent = 5;
  message = tl('Syncing clocks & assets…', '時刻・素材を同期中…', 'Sincronizando…', '正在同步时钟与素材…', '동기화 중…', 'جاري مزامنة الوقت والملفات…');
  sendOnline({
    type: 'match_start',
    payload: {
      matchId: activeMatchId,
      quizMode: activeQuizMode,
      level: activeLevel,
      languages: { ...matchLanguages },
      imagesEnabled: matchImagesEnabled,
      matchState: cloneMatchState(match.state),
      stats: cloneStatsRecord(stats),
    },
  });
  render();

  let assetPct = 0;
  let syncDone = false;
  const refreshHostProgress = () => {
    const base = Math.round(assetPct * 0.75) + (syncDone ? 15 : 0) + (guestPreloadDone ? 10 : 0);
    updatePreloadBar(Math.max(5, Math.min(99, base)));
  };

  const [syncResult] = await Promise.all([
    onlineClient.ensureClockSync(C.online.minClockSyncSamples, C.online.clockSyncTimeoutMs).then((res) => {
      syncDone = true;
      refreshHostProgress();
      return res;
    }),
    preloadDuelAssets((loaded, total) => {
      assetPct = total > 0 ? Math.round((loaded / total) * 100) : 100;
      refreshHostProgress();
    }),
  ]);
  telemetry.rttMs = syncResult.rttMs;

  if (phase !== 'PRELOAD' || !isOnlineHost() || disconnectMessage) return;

  if (!guestPreloadDone) {
    updatePreloadBar(90, tl('Waiting for rival to finish loading…', '相手の読み込み完了を待っています…', 'Esperando al rival…', '等待对手加载完成…', '상대 로딩 완료 대기 중…', 'بانتظار اكتمال تحميل الخصم…'));
    await new Promise<void>((resolve) => {
      const waitLimit = window.setTimeout(resolve, 1_400);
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
  updatePreloadBar(100);
  startRound();
}

function startRound(): void {
  if (!isAuthoritative()) return;
  clearMatchAsync();
  phase = 'INTRO';
  roundRemainingMs = C.roundTimeMs;
  roundExpired = false;
  suddenDeath = false;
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
    enterFaceOff();
  }, C.animationMs.betweenRounds);
}

// ---------- Round Clock ----------

function startRoundClock(): void {
  cancelAnimationFrame(roundRaf);
  lastClockTickAt = performance.now();
  const loop = () => {
    if (cpuPaused || sharedPaused || (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN' && phase !== 'RESOLVE')) {
      return;
    }
    const now = performance.now();
    if (!suddenDeath) {
      const dt = Math.min(100, Math.max(0, now - lastClockTickAt));
      roundRemainingMs = Math.max(0, roundRemainingMs - dt);
      if (roundRemainingMs <= 0 && isAuthoritative()) {
        roundExpired = true;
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

function computeFaceOffWaitMs(): number {
  let wait = Math.round(C.faceOffMinMs + rng.next() * (C.faceOffMaxMs - C.faceOffMinMs));
  if (mode === 'online') {
    const rtt = onlineClient?.roundTripMs ?? 0;
    wait = Math.max(wait, C.online.minPrepareLeadMs + Math.round(rtt));
  }
  return wait;
}

function enterFaceOff(): void {
  if (!isAuthoritative()) return;
  if (match.state.finished) {
    showResult();
    return;
  }
  if (!suddenDeath && (roundExpired || roundRemainingMs < C.minRoundTimeForQuestionMs)) {
    finishRoundByTime();
    return;
  }

  clearMatchAsync();
  phase = 'FACE_OFF';
  hostPrepared = null;
  activeClientQuestion = null;
  verifiedAnswers = {};
  pendingQuestionInvalidationReason = null;
  resolvedCorrectChoiceId = null;
  localSubmittedChoiceId = null;
  firstCorrectBy = null;
  firstCorrectElapsedMs = 0;
  defenseDeadlinePerfMs = 0;
  questionInputReady = false;
  hiddenDuringQuestion = false;
  cpuPlan = null;
  localAssetReady = false;
  localAssetFailed = false;
  guestQuestionReady = false;
  guestAssetFailed = false;
  questionRescheduleCount = 0;

  message = tl('Hold your breath…', '静寂……構え', 'Mantén la guardia…', '屏息对峙……', '숨을 죽이고 대치…', 'احبس أنفاسك…');

  if (isOnlineHost()) {
    sendOnline({
      type: 'face_off',
      payload: {
        matchId: activeMatchId,
        round: match.state.round,
        matchState: cloneMatchState(match.state),
        roundRemainingMs,
        suddenDeath,
      },
    });
  }

  render();
  startRoundClock();
  prepareNextQuestion();
}

function prepareNextQuestion(): void {
  if (!isAuthoritative() || !deck) return;
  const waitMs = computeFaceOffWaitMs();
  const prepared = deck.next({ excludeAssetIds: failedImageAssetIds });
  hostPrepared = prepared;
  scheduledOpenHostMs = hostNow() + waitMs;
  questionRescheduleCount = 0;

  const hostPayload = buildClientQuestionPayload(prepared, matchLanguages.player);
  activeClientQuestion = hostPayload;
  currentMaxAnswerMs = prepared.firstAnswerMs;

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
        roundRemainingMs,
        suddenDeath,
        rescheduleCount: 0,
      },
    });
    scheduleOnlineOpenCheck();
    if (pauseRequested) setHostPause(true);
  } else {
    scheduleLocalOpenAt(scheduledOpenHostMs);
  }
}

function handlePreparedAssetFallback(): void {
  if (!isAuthoritative() || phase !== 'FACE_OFF' || !hostPrepared) return;
  if (hostPrepared.format !== 'image') return;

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
  if (sharedPaused || !isOnlineHost() || phase !== 'FACE_OFF' || !hostPrepared) return;

  const remaining = scheduledOpenHostMs - hostNow();
  const checkDelay = Math.max(0, remaining - C.online.rescheduleSafetyMarginMs);

  prepareCheckTimer = window.setTimeout(() => {
    if (sharedPaused || !isOnlineHost() || phase !== 'FACE_OFF' || !hostPrepared) return;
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
  if (sharedPaused) return;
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
  firstCorrectBy = null;
  firstCorrectElapsedMs = 0;
  defenseDeadlinePerfMs = 0;
  currentMaxAnswerMs = activeClientQuestion.firstAnswerMs;
  questionInputReady = false;
  hiddenDuringQuestion = typeof document !== 'undefined' && document.visibilityState !== 'visible';
  openFlashActive = true;

  if (isAuthoritative() && telemetry.questionsPerRound.length > 0) {
    const lastIdx = telemetry.questionsPerRound.length - 1;
    telemetry.questionsPerRound[lastIdx] = (telemetry.questionsPerRound[lastIdx] ?? 0) + 1;
  }

  message = suddenDeath
    ? tl('Sudden Death — First strike wins!', 'サドンデス — 先に決めた方が勝利！', '¡Muerte súbita — Ataca!', '加赛 — 一击决胜！', '서든데스 — 선제 일격 승리!', 'موت مفاجئ — الضربة الأولى تفوز!')
    : tl('Answer first to strike!', '先に正解して攻撃！', '¡Acierta primero para atacar!', '先答对，先攻击！', '먼저 맞혀서 공격!', 'أجب أولاً للهجوم!');

  playDuelSe('jump');
  render();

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

  const instanceId = activeClientQuestion.questionInstanceId;
  const firstLimitMs = activeClientQuestion.firstAnswerMs;
  cancelAnimationFrame(openRaf);
  openRaf = requestAnimationFrame(() => {
    if (phase !== 'QUESTION_OPEN' || activeClientQuestion?.questionInstanceId !== instanceId) return;
    questionShownAtPerfMs = performance.now();
    questionOpenDriftMs = Math.round(hostNow() - scheduledOpenHostMs);
    telemetry.openDriftsMs.push(questionOpenDriftMs);
    questionDeadlinePerfMs = questionShownAtPerfMs + firstLimitMs;
    questionInputReady = true;

    document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
      if (localSubmittedChoiceId === null) btn.disabled = false;
    });

    if (mode === 'cpu') {
      planAndScheduleCpuAnswer(instanceId);
    }
    scheduleDeadlineTimer(instanceId, firstLimitMs);
    if (isOnlineHost() && pauseRequested) setHostPause(true);
  });
}

function scheduleDeadlineTimer(instanceId: string, durationMs: number): void {
  clearTimeout(deadlineTimer);
  if (isOnlineGuest()) {
    deadlineTimer = window.setTimeout(() => {
      if (phase !== 'QUESTION_OPEN' || activeClientQuestion?.questionInstanceId !== instanceId) return;
      questionInputReady = false;
      render();
    }, Math.max(0, durationMs));
    return;
  }

  const graceMs = isOnlineHost() ? computeArrivalGraceMs(onlineClient?.roundTripMs ?? 0) : 0;
  deadlineTimer = window.setTimeout(() => {
    if (phase !== 'QUESTION_OPEN' || hostPrepared?.questionInstanceId !== instanceId) return;
    resolveCurrentQuestion();
  }, Math.max(0, durationMs) + graceMs);
}

// ---------- CPU Pre-planned Answer ----------

function planAndScheduleCpuAnswer(instanceId: string): void {
  if (mode !== 'cpu' || !hostPrepared) return;
  const profile = CPU_PROFILE_BY_LEVEL[activeLevel];
  const roll = rng.next();
  if (roll < profile.noAnswerRate) {
    cpuPlan = { willAnswer: false, choiceId: '', responseTimeMs: hostPrepared.firstAnswerMs };
    return;
  }
  const willBeCorrect = roll < profile.noAnswerRate + profile.accuracy;
  const extraGrammar = activeQuizMode === 'grammar' ? hostPrepared.rankGraceMs : 0;
  const maxAllowed = Math.max(profile.minAnswerMs + 200, Math.min(profile.maxAnswerMs + extraGrammar, hostPrepared.firstAnswerMs - 200));
  const responseTimeMs = Math.round(profile.minAnswerMs + rng.next() * (maxAllowed - profile.minAnswerMs));
  const wrongChoices = hostPrepared.choices.filter((c) => c.id !== hostPrepared!.correctChoiceId);
  const pickedWrong = wrongChoices[Math.floor(rng.next() * wrongChoices.length)]!;
  const choiceId = willBeCorrect ? hostPrepared.correctChoiceId : pickedWrong.id;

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

// ---------- Unified Local Answer Input ----------

function submitLocalChoice(choiceId: string, inputType: 'pointer' | 'keyboard'): void {
  if (isLocalInputLocked() || !activeClientQuestion) return;
  const nowPerf = performance.now();
  if (nowPerf > questionDeadlinePerfMs + 40) return;
  const responseTimeMs = Math.max(0, Math.round(nowPerf - questionShownAtPerfMs));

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

  acceptHostAnswer('player', submission, hostNow());
}

function acceptHostAnswer(
  playerId: PlayerId,
  submission: AnswerSubmission,
  serverReceivedHostMs: number,
): void {
  if (!isAuthoritative() || !hostPrepared) return;
  const rttMs = mode === 'online' ? (onlineClient?.roundTripMs ?? 0) : 0;
  const arrivalGraceMs = mode === 'online' ? computeArrivalGraceMs(rttMs) : 60;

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
    maxAnswerMs: currentMaxAnswerMs,
    arrivalGraceMs,
    rttMs,
  });

  if (!outcome.ok) return;

  verifiedAnswers[playerId] = outcome.verified;

  if (playerId === localSlot()) {
    playDuelSe(outcome.verified.correct ? 'correct' : 'hit');
  }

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

  const rivalAnswer = verifiedAnswers[otherPlayer(playerId)];
  const willResolveNow = Boolean(
    (verifiedAnswers.player && verifiedAnswers.cpu)
    || (outcome.verified.correct && rivalAnswer && !rivalAnswer.correct),
  );

  // Strictly finite defense window (1.2s) opens on the first correct answer!
  if (!willResolveNow && outcome.verified.correct && firstCorrectBy === null) {
    firstCorrectBy = playerId;
    firstCorrectElapsedMs = outcome.verified.responseTimeMs;
    currentMaxAnswerMs = Math.max(hostPrepared.firstAnswerMs, firstCorrectElapsedMs + C.defenseWindowMs);
    defenseDeadlinePerfMs = performance.now() + C.defenseWindowMs;
    questionDeadlinePerfMs = defenseDeadlinePerfMs;

    scheduleDeadlineTimer(hostPrepared.questionInstanceId, C.defenseWindowMs);

    if (isOnlineHost()) {
      sendOnline({
        type: 'defense_open',
        payload: {
          matchId: activeMatchId,
          roundId: match.state.round,
          questionInstanceId: hostPrepared.questionInstanceId,
          firstCorrectBy: playerId,
          defenseDeadlineHostMs: hostNow() + C.defenseWindowMs,
          defenseWindowMs: C.defenseWindowMs,
          roundRemainingMs,
        },
      });
    }
  }

  // In CPU mode, if player answered wrong first and CPU hasn't answered yet, shorten wait smoothly
  if (mode === 'cpu' && playerId === 'player' && !outcome.verified.correct && !verifiedAnswers.cpu) {
    const instanceId = hostPrepared.questionInstanceId;
    clearTimeout(cpuAnswerTimer);
    if (cpuPlan?.willAnswer) {
      const choiceId = cpuPlan.choiceId;
      const responseTimeMs = Math.min(hostPrepared.firstAnswerMs, Math.round(performance.now() - questionShownAtPerfMs) + 450);
      cpuPlan.responseTimeMs = responseTimeMs;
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
      }, 450);
    } else {
      scheduleDeadlineTimer(instanceId, 450);
    }
  }

  if (willResolveNow) {
    resolveCurrentQuestion();
  } else {
    render();
  }
}

// ---------- Authoritative Battle Resolution ----------

function resolveCurrentQuestion(): void {
  if (!isAuthoritative() || phase !== 'QUESTION_OPEN' || !hostPrepared) return;

  clearTimeout(cpuAnswerTimer);
  clearTimeout(deadlineTimer);
  questionInputReady = false;

  const prepared = hostPrepared;
  const resultId = `res_${prepared.questionInstanceId}`;
  const correctChoice = prepared.choices.find((c) => c.id === prepared.correctChoiceId)!;

  if (mode === 'online' && pendingQuestionInvalidationReason) {
    consecutiveInvalidations += 1;
    telemetry.invalidations += 1;
    const voidResult = resolveBattle(match.state.fighters, {}, { resultId, suddenDeath });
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
        ...(correctChoice.jaRuby !== undefined ? { correctJaRuby: correctChoice.jaRuby } : {}),
        ...(prepared.explanation !== undefined ? { explanation: prepared.explanation } : {}),
        result: voidResult,
        answers: {},
        matchStateBefore: snap,
        matchStateAfter: snap,
        roundRemainingMs,
        suddenDeath,
        stats: cloneStatsRecord(stats),
        invalidated: true,
        invalidationReason: pendingQuestionInvalidationReason,
      },
    });
    render();
    phaseTimer = window.setTimeout(() => enterFaceOff(), C.animationMs.noHit);
    return;
  }

  consecutiveInvalidations = 0;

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

  const result = resolveBattle(match.state.fighters, verifiedAnswers, {
    resultId,
    rankGraceMs: prepared.rankGraceMs,
    defenseWindowMs: C.defenseWindowMs,
    suddenDeath,
  });

  recordBattleStats(result);

  const stateBefore = cloneMatchState(match.state);
  const stateAfter = previewAppliedState(match.state, result);

  const localAns = verifiedAnswers[localSlot()];
  recordLocalReviewItem(
    activeClientQuestion!,
    prepared.correctChoiceId,
    correctChoice.ja,
    correctChoice.jaRuby,
    prepared.explanation,
    localAns,
  );

  phase = 'RESOLVE';
  resolvedCorrectChoiceId = prepared.correctChoiceId;
  lastResult = result;
  battleStartedAt = performance.now();
  battleImpactVisible = false;
  battleHitstopMs = (result.isSpecialAttack || result.isSpecialCounter || result.defenseRank === 'BREAK')
    ? C.animationMs.hitstopSpecial
    : result.attackerId
      ? C.animationMs.hitstopAttack
      : 0;
  battleShakeKind = 'none';
  message = result.attackerId ? `${fighterNames[result.attackerId]} · ⚔` : battleMessage(result);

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
        ...(correctChoice.jaRuby !== undefined ? { correctJaRuby: correctChoice.jaRuby } : {}),
        ...(prepared.explanation !== undefined ? { explanation: prepared.explanation } : {}),
        result,
        answers: { ...verifiedAnswers },
        matchStateBefore: stateBefore,
        matchStateAfter: stateAfter,
        roundRemainingMs,
        suddenDeath,
        stats: cloneStatsRecord(stats),
      },
    });
  }

  if (!result.attackerId) {
    match.apply(result);
    battleImpactVisible = true;
    message = battleMessage(result);
    render();
  } else {
    render();
    impactTimer = window.setTimeout(() => {
      if (phase !== 'RESOLVE' || lastResult?.resultId !== result.resultId) return;
      match.apply(result);
      battleImpactVisible = true;
      battleShakeKind = (result.isSpecialAttack || result.isSpecialCounter || result.defenseRank === 'BREAK')
        ? 'heavy'
        : result.finalDamage > 0
          ? 'light'
          : 'none';
      message = battleMessage(result);
      playImpactSe(result);
      render();
    }, impactMs);
  }

  const animDelay = (result.isKnockout || result.suddenDeathWin)
    ? C.animationMs.ko
    : !result.attackerId
      ? C.animationMs.noHit
      : C.animationMs.battle + C.animationMs.questionResult;

  phaseTimer = window.setTimeout(() => {
    if (phase !== 'RESOLVE' || lastResult?.resultId !== result.resultId) return;
    if (result.suddenDeathWin) {
      const winner: PlayerId = result.isSpecialCounter ? result.defenderId! : result.attackerId!;
      announceRoundEnd(winner, 'sudden-death');
    } else if (result.isKnockout) {
      const winner: PlayerId = result.hpAfter.player === 0 ? 'cpu' : 'player';
      announceRoundEnd(winner, 'ko');
    } else if (!suddenDeath && roundExpired) {
      finishRoundByTime();
    } else {
      enterFaceOff();
    }
  }, animDelay);
}

function recordBattleStats(r: BattleResult): void {
  if (!r.attackerId || !r.defenderId) return;
  stats[r.attackerId].attacks += 1;
  if (r.defenseRank && ['DODGE', 'JUST', 'STRONG', 'NORMAL'].includes(r.defenseRank)) {
    stats[r.defenderId].guards += 1;
  }
  if (r.defenseRank === 'DODGE') stats[r.defenderId].dodges += 1;
  if (r.isSpecialAttack) stats[r.attackerId].specials += 1;
  if (r.isSpecialCounter) stats[r.defenderId].counters += 1;
}

function recordLocalReviewItem(
  q: ClientQuestionPayload,
  correctChoiceId: string,
  correctJa: string,
  correctJaRuby?: string,
  explanation?: string,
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
    ...(correctJaRuby !== undefined ? { correctJaRuby } : {}),
    ...(explanation !== undefined ? { explanation } : {}),
    pickedChoiceId: localAnswer?.choiceId ?? null,
    correct: Boolean(localAnswer?.correct),
    ...(localAnswer?.responseTimeMs !== undefined ? { responseTimeMs: localAnswer.responseTimeMs } : {}),
  });
}

function playImpactSe(r: BattleResult): void {
  if (r.isKnockout || r.suddenDeathWin) {
    playDuelSe('land');
    return;
  }
  if (r.isSpecialCounter || (r.defenseRank && ['DODGE', 'JUST', 'STRONG', 'NORMAL'].includes(r.defenseRank))) {
    playDuelSe('jump');
    if (r.finalDamage > 0) playDuelSe('hit');
    return;
  }
  if (r.finalDamage > 0) {
    playDuelSe('hit');
    if (r.isSpecialAttack || r.defenseRank === 'BREAK') playDuelSe('land');
  }
}

function battleMessage(r: BattleResult): string {
  if (r.tie) return tl('Draw!', '引き分け！', '¡Empate!', '平局！', '무승부!', 'تعادل!');
  if (!r.attackerId) return tl('No hit — Reset stance', '不発 — 構え直し', 'Sin impacto', '未命中 — 重新对峙', '빗나감 — 다시 대치', 'لا إصابة');
  if (r.isSpecialCounter) {
    return `${fighterNames[r.defenderId!]} · ${tl('Special Counter!', '必殺カウンター！', '¡Contraataque!', '必杀反击！', '필살 반격!', 'رد حاسم!')} −${r.counterDamage}`;
  }
  const atk = r.isSpecialAttack
    ? tl('Special!', '必殺技！', '¡Especial!', '必杀技！', '필살기!', 'ضربة خاصة!')
    : `${r.attackRank} ⚔`;
  const def = r.defenseRank ? defenseLabel(r.defenseRank) : '';
  return [fighterNames[r.attackerId], atk, def, `−${r.finalDamage}`].filter(Boolean).join(' · ');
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
    phaseTimer = window.setTimeout(() => enterFaceOff(), C.animationMs.betweenRounds);
    return;
  }
  announceRoundEnd(winner, 'time-up');
}

function showResult(): void {
  resetOnlinePause();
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

// ---------- CPU Pause Toggle (solo only) ----------

function toggleCpuPause(): void {
  if (mode !== 'cpu') return;
  if (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN') return;
  playDuelSe('click');

  if (!cpuPaused) {
    if (phase === 'QUESTION_OPEN' && !questionInputReady && !localSubmittedChoiceId) return;
    cpuPaused = true;
    cpuPausedAt = performance.now();
    cancelAnimationFrame(roundRaf);
    clearTimeout(openTimer);
    clearTimeout(cpuAnswerTimer);
    clearTimeout(deadlineTimer);
    if (phase === 'FACE_OFF') {
      pausedStageKind = 'face_off';
      pausedRemainingTimerMs = Math.max(0, scheduledOpenHostMs - hostNow());
    } else if (phase === 'QUESTION_OPEN') {
      pausedStageKind = 'question';
      pausedRemainingTimerMs = Math.max(0, questionDeadlinePerfMs - cpuPausedAt);
    }
    render();
    return;
  }

  cpuPaused = false;
  if (phase === 'FACE_OFF' && pausedStageKind === 'face_off') {
    scheduledOpenHostMs = hostNow() + pausedRemainingTimerMs;
    render();
    startRoundClock();
    scheduleLocalOpenAt(scheduledOpenHostMs);
  } else if (phase === 'QUESTION_OPEN' && pausedStageKind === 'question' && hostPrepared && activeClientQuestion) {
    const pauseMs = performance.now() - cpuPausedAt;
    questionShownAtPerfMs += pauseMs;
    scheduledOpenHostMs += pauseMs;
    questionDeadlinePerfMs += pauseMs;
    if (firstCorrectBy) defenseDeadlinePerfMs += pauseMs;
    questionInputReady = localSubmittedChoiceId === null;
    render();
    if (activeClientQuestion.format === 'image' && activeClientQuestion.imageAssetId) {
      const canvas = document.querySelector<HTMLCanvasElement>('#prompt-image-canvas');
      if (canvas) void renderVocabImageToCanvas(canvas, activeClientQuestion.imageAssetId);
    }
    startRoundClock();
    const instanceId = hostPrepared.questionInstanceId;
    if (cpuPlan?.willAnswer && !verifiedAnswers.cpu) {
      const cpuElapsed = Math.max(0, performance.now() - questionShownAtPerfMs);
      const cpuRemaining = Math.max(60, cpuPlan.responseTimeMs - cpuElapsed);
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
    scheduleDeadlineTimer(instanceId, pausedRemainingTimerMs);
  }
}

// ---------- Online Wire Message Handler ----------

function handleOnlineMessage(msg: DuelWireMessage): void {
  if (mode !== 'online') return;

  if (msg.type === 'pause_request' && isOnlineHost() && peerSupportsPause && msg.payload) {
    if (msg.payload.matchId === activeMatchId && typeof msg.payload.paused === 'boolean') {
      setHostPause(msg.payload.paused);
    }
    return;
  }
  if (msg.type === 'pause_state' && isOnlineGuest() && peerSupportsPause && msg.payload) {
    const p = msg.payload;
    if (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN') return;
    if (!activeClientQuestion || p.matchId !== activeMatchId || p.questionInstanceId !== activeClientQuestion.questionInstanceId) return;
    if (p.stage !== 'FACE_OFF' && p.stage !== 'QUESTION_OPEN') return;
    if (![p.atHostMs, p.remainingMs, p.scheduledOpenHostMs, p.roundRemainingMs].every(Number.isFinite) || p.remainingMs < 0) return;
    if (typeof p.paused === 'boolean' && sharedPaused !== p.paused) applySharedPause(p);
    return;
  }
  if (msg.type === 'leave') {
    handlePeerDisconnected(true);
    return;
  }

  if (msg.type === 'lobby-ready') {
    peerSupportsPause = msg.payload.supportsPause === true;
    if (msg.payload.language) peerLanguage = msg.payload.language;
    if (typeof msg.payload.imagesEnabled === 'boolean') peerImagesEnabled = msg.payload.imagesEnabled;
    if (isOnlineGuest()) {
      if (msg.payload.quizMode) selectedQuizMode = msg.payload.quizMode;
      if (msg.payload.level) selectedLevel = msg.payload.level;
    }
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
      // A guest can submit before the host's pause reaches it.
      if (sharedPaused) {
        if (phase === 'QUESTION_OPEN' && msg.payload.questionInstanceId === hostPrepared?.questionInstanceId) {
          pendingGuestAnswer ??= msg.payload;
        }
        return;
      }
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
      activeQuizMode = msg.payload.quizMode;
      activeLevel = msg.payload.level;
      selectedQuizMode = msg.payload.quizMode;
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
      disconnectMessage = '';
      rematchLocalReady = false;
      rematchPeerReady = false;
      peerLeftResult = false;
      lobbyOpen = false;
      lobbyBusy = false;
      phase = 'PRELOAD';
      preloadPercent = 5;
      message = tl('Loading battle assets…', '対戦素材を読み込み中…', 'Cargando recursos…', '正在加载对战素材…', '대전 에셋 불러오는 중…', 'جاري تحميل ملفات المبارزة…');
      render();
      void preloadDuelAssets((loaded, total) => {
        const pct = total > 0 ? Math.max(5, Math.round((loaded / total) * 90)) : 90;
        updatePreloadBar(pct);
      }).then(() => {
        updatePreloadBar(100, tl('Ready! Starting match…', '準備完了！まもなく開始…', '¡Listo! Iniciando…', '准备完成！即将开始…', '준비 완료! 곧 시작…', 'جاهز! تبدأ المباراة…'));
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
      activeClientQuestion = null;
      verifiedAnswers = {};
      resolvedCorrectChoiceId = null;
      localSubmittedChoiceId = null;
      firstCorrectBy = null;
      defenseDeadlinePerfMs = 0;
      questionInputReady = false;
      phase = 'FACE_OFF';
      message = tl('Hold your breath…', '静寂……構え', 'Mantén la guardia…', '屏息对峙……', '숨을 죽이고 대치…', 'احبس أنفاسك…');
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
      firstCorrectBy = null;
      defenseDeadlinePerfMs = 0;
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

    case 'defense_open': {
      if (msg.payload.matchId !== activeMatchId || phase !== 'QUESTION_OPEN') return;
      if (!activeClientQuestion || msg.payload.questionInstanceId !== activeClientQuestion.questionInstanceId) return;
      firstCorrectBy = msg.payload.firstCorrectBy;
      roundRemainingMs = msg.payload.roundRemainingMs;
      const remaining = Math.max(0, Math.min(msg.payload.defenseWindowMs, msg.payload.defenseDeadlineHostMs - hostNow()));
      defenseDeadlinePerfMs = performance.now() + remaining;
      questionDeadlinePerfMs = defenseDeadlinePerfMs;
      scheduleDeadlineTimer(activeClientQuestion.questionInstanceId, remaining);
      render();
      break;
    }

    case 'question_result': {
      if (msg.payload.matchId !== activeMatchId) return;
      const p = msg.payload;
      if (guestAppliedResultIds.has(p.resultId)) return;
      guestAppliedResultIds.add(p.resultId);

      clearMatchAsync();
      verifiedAnswers = { ...p.answers };
      stats = cloneStatsRecord(p.stats);
      roundRemainingMs = p.roundRemainingMs;
      suddenDeath = p.suddenDeath;
      resolvedCorrectChoiceId = p.correctChoiceId;
      lastResult = p.result;

      if (!p.invalidated && activeClientQuestion) {
        recordLocalReviewItem(
          activeClientQuestion,
          p.correctChoiceId,
          p.correctJa,
          p.correctJaRuby,
          p.explanation,
          p.answers.cpu,
        );
      }

      match.state = cloneMatchState(p.matchStateBefore);
      phase = 'RESOLVE';
      battleStartedAt = performance.now();
      battleImpactVisible = false;
      battleHitstopMs = (p.result.isSpecialAttack || p.result.isSpecialCounter || p.result.defenseRank === 'BREAK')
        ? C.animationMs.hitstopSpecial
        : p.result.attackerId
          ? C.animationMs.hitstopAttack
          : 0;
      battleShakeKind = 'none';

      if (p.invalidated || !p.result.attackerId) {
        match.state = cloneMatchState(p.matchStateAfter);
        battleImpactVisible = true;
        message = p.invalidated
          ? tl('Sync mismatch — re-dealing…', '同期ズレのため無効問・再出題…', 'Desincronización — repitiendo…', '同步偏差，重新出题…', '동기화 오차 — 재출제…', 'عدم تزامن — إعادة السؤال…')
          : battleMessage(p.result);
        render();
        startRoundClock();
        return;
      }

      message = `${fighterNames[p.result.attackerId]} · ⚔`;
      render();
      startRoundClock();

      const stateAfter = cloneMatchState(p.matchStateAfter);
      impactTimer = window.setTimeout(() => {
        if (phase !== 'RESOLVE' || lastResult?.resultId !== p.resultId) return;
        match.state = stateAfter;
        battleImpactVisible = true;
        battleShakeKind = (p.result.isSpecialAttack || p.result.isSpecialCounter || p.result.defenseRank === 'BREAK')
          ? 'heavy'
          : p.result.finalDamage > 0
            ? 'light'
            : 'none';
        message = battleMessage(p.result);
        playImpactSe(p.result);
        render();
      }, impactMs);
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
      resetOnlinePause();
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

// ---------- Online Lobby ----------

function handlePeerDisconnected(gracefulLeave: boolean): void {
  if (mode !== 'online') return;
  resetOnlinePause();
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
      supportsPause: true,
      ready: false,
      quizMode: selectedQuizMode,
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
      supportsPause: true,
      ready: lobbyLocalReady,
      quizMode: selectedQuizMode,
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
  const modeTag = `${quizModeLabel(selectedQuizMode)} ${selectedLevel}`;
  const shareText = tl(
    `Let's duel in One Question, One Kill! (${modeTag}) Room: ${formatted}`,
    `「一問一殺」で対戦しよう！（${modeTag}）番号：${formatted}`,
    `¡Duelo de japonés conmigo! (${modeTag}) Código: ${formatted}`,
    `来玩《一问一杀》双人对战！（${modeTag}）房间号：${formatted}`,
    `일문일살 2인 대전 같이 해요! (${modeTag}) 방 번호: ${formatted}`,
    `لنتبارز في لعبة اليابانية! (${modeTag}) الغرفة: ${formatted}`,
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

function shieldsMarkup(id: PlayerId): string {
  const count = match.state.fighters[id].shield;
  const full = count >= C.maxShield;
  return `<div class="shields ${full ? 'full' : ''}" aria-label="盾 ${count}/${C.maxShield}">${Array.from({ length: C.maxShield }, (_, i) => `<i class="${i < count ? 'on' : ''}">◆</i>`).join('')}${full ? `<em class="shield-ready">${tl('MAX!', '必殺!', '¡MAX!', '满!', 'MAX!', 'قوى!')}</em>` : ''}</div>`;
}

function fighterMotion(id: PlayerId): FighterMotion {
  if (phase !== 'RESOLVE' || !lastResult?.attackerId) return 'battle-ready';
  const r = lastResult;
  if (r.isSpecialCounter) return id === r.defenderId ? 'special' : 'battle-ready';
  if (id === r.attackerId) return r.isSpecialAttack ? 'special' : 'attack';
  if (r.defenseRank === 'DODGE') return 'dodge';
  if (r.defenseRank && r.defenseRank !== 'FAILED' && r.defenseRank !== 'BREAK') return 'guard';
  return 'battle-ready';
}

function specialSource(): PlayerId | undefined {
  return (['player', 'cpu'] as const).find((id) => fighterMotion(id) === 'special');
}

function guardEffectClass(id: PlayerId): string {
  if (phase !== 'RESOLVE' || !battleImpactVisible || lastResult?.defenderId !== id) return '';
  const rank = lastResult.defenseRank;
  if (!rank || rank === 'FAILED' || rank === 'DODGE') return '';
  return rank === 'BREAK' ? 'shield-break' : 'shield-block';
}

function impactFeedback(id: PlayerId): string {
  if (phase !== 'RESOLVE' || !battleImpactVisible || !lastResult) return '';
  const r = lastResult;
  if (r.isSpecialCounter) {
    return id === r.attackerId ? `−${r.counterDamage}` : tl('Counter!', '必殺カウンター！', '¡Contraataque!', '反击！', '반격!', 'رد حاسم!');
  }
  if (id !== r.defenderId) return '';
  const guard = r.defenseRank ? defenseLabel(r.defenseRank) : '';
  return [guard, r.finalDamage ? `−${r.finalDamage}` : ''].filter(Boolean).join(' · ');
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
  const isStriking = motion === 'attack' || motion === 'special';
  const counterHit = phase === 'RESOLVE' && battleImpactVisible && lastResult?.isSpecialCounter && lastResult.attackerId === id;
  const normalHit = phase === 'RESOLVE' && battleImpactVisible && lastResult?.defenderId === id && !lastResult?.isSpecialCounter && lastResult.finalDamage > 0;
  const heavyHit = (counterHit || normalHit) && Boolean(lastResult?.isSpecialAttack || lastResult?.isSpecialCounter || lastResult?.defenseRank === 'BREAK');
  const initiating = phase === 'QUESTION_OPEN' && firstCorrectBy === id;
  const localClass = mode === 'online' && id === localSlot() ? 'is-local' : '';

  return `<section class="fighter ${id} ${localClass} ${guardEffectClass(id)} ${isStriking ? 'striking' : ''} ${hpTone} ${knockedOut ? 'ko' : ''} ${(counterHit || normalHit) && !heavyHit ? 'hit' : ''} ${heavyHit ? 'critical-hit' : ''} ${initiating ? 'initiating' : ''}">
    <div class="name"><b>${fighterDisplayName(id)}</b><span>${'●'.repeat(f.roundWins)}${'○'.repeat(C.roundsToWin - f.roundWins)}</span></div>
    <div class="hp"><i style="width:${f.hp}%"></i><span>${f.hp}</span></div>
    ${shieldsMarkup(id)}
    <canvas class="sprite" width="448" height="448" data-character="${id === 'player' ? 'amaterasu' : 'zora'}" data-motion="${motion}" aria-label="${fighterNames[id]}"></canvas>
    ${impactFeedback(id) ? `<b class="impact-feedback" aria-live="polite">${impactFeedback(id)}</b>` : ''}
  </section>`;
}

function questionAnnouncement(): string {
  if (phase !== 'QUESTION_OPEN') return message;
  if (firstCorrectBy === null) return message;
  const sec = (C.defenseWindowMs / 1000).toFixed(1);
  return firstCorrectBy === localSlot()
    ? tl('First hit! Waiting for guard…', '先制！相手の防御待ち…', '¡Atacas! Espera la defensa…', '先攻！等待对手防御…', '선제공격! 상대 방어 대기…', 'ضربة أولى! بانتظار الدفاع…')
    : tl(`Answer within ${sec}s to GUARD!`, `今すぐ正解してガード！（${sec}秒）`, `¡Acierta en ${sec}s para bloquear!`, `${sec}秒内答对即可防御！`, `${sec}초 안에 맞혀서 방어!`, `أجب خلال ${sec}ث للدفاع!`);
}

function returnToTitle(notifyPeer = true): void {
  clearAllAsync();
  closeOnlineSession(notifyPeer, 'title');
  resetOnlinePause();
  mode = 'cpu';
  cpuPaused = false;
  lobbyOpen = false;
  phase = 'TITLE';
  render();
}

function resetOnlinePause(): void {
  sharedPaused = false;
  pauseRequested = false;
  onlinePauseMenuOpen = false;
  pendingGuestAnswer = null;
}

type PauseState = Extract<DuelWireMessage, { type: 'pause_state' }>['payload'];

function applySharedPause(state: PauseState): void {
  sharedPaused = state.paused;
  onlinePauseMenuOpen = state.paused;
  roundRemainingMs = state.roundRemainingMs;
  cancelAnimationFrame(roundRaf);
  clearTimeout(prepareCheckTimer);
  clearTimeout(openTimer);
  clearTimeout(deadlineTimer);
  cancelAnimationFrame(openRaf);
  scheduledOpenHostMs = state.scheduledOpenHostMs;
  if (state.stage === 'FACE_OFF') {
    phase = 'FACE_OFF';
    questionInputReady = false;
    localSubmittedChoiceId = null;
  } else {
    // Both peers shift the question start by the same pause duration.
    phase = 'QUESTION_OPEN';
    const now = performance.now();
    questionShownAtPerfMs = now - Math.max(0, hostNow() - scheduledOpenHostMs);
    const remaining = Math.max(0, state.remainingMs - (state.paused ? 0 : hostNow() - state.atHostMs));
    questionDeadlinePerfMs = now + remaining;
    if (firstCorrectBy) defenseDeadlinePerfMs = questionDeadlinePerfMs;
    questionInputReady = !sharedPaused && localSubmittedChoiceId === null && remaining > 0;
  }
  render();
  if (sharedPaused) return;
  startRoundClock();
  if (phase === 'FACE_OFF') {
    if (isOnlineHost()) scheduleOnlineOpenCheck();
    else scheduleLocalOpenAt(scheduledOpenHostMs);
  } else {
    scheduleDeadlineTimer(state.questionInstanceId, Math.max(0, questionDeadlinePerfMs - performance.now()));
  }
}

function setHostPause(paused: boolean): void {
  if (!isOnlineHost() || !peerSupportsPause || !activeMatchId) return;
  pauseRequested = paused;
  if (sharedPaused === paused || !hostPrepared || !activeClientQuestion) return;
  if (phase !== 'FACE_OFF' && phase !== 'QUESTION_OPEN') return;
  // Allow both clients to finish opening a question before freezing its answer window.
  if (paused && phase === 'FACE_OFF' && scheduledOpenHostMs - hostNow() < C.online.rescheduleSafetyMarginMs) return;
  if (paused && phase === 'QUESTION_OPEN' && !questionInputReady && localSubmittedChoiceId === null) return;
  const now = hostNow();
  if (paused) {
    pausedRemainingTimerMs = Math.max(0, phase === 'FACE_OFF'
      ? scheduledOpenHostMs - now
      : questionDeadlinePerfMs - performance.now());
    pausedHostMs = now;
  } else {
    scheduledOpenHostMs += now - pausedHostMs;
  }
  const payload: PauseState = {
    matchId: activeMatchId, questionInstanceId: hostPrepared.questionInstanceId,
    stage: phase, paused, atHostMs: now, scheduledOpenHostMs, roundRemainingMs,
    remainingMs: pausedRemainingTimerMs,
  };
  sendOnline({ type: 'pause_state', payload });
  applySharedPause(payload);
  if (!paused && pendingGuestAnswer) {
    const answer = pendingGuestAnswer;
    pendingGuestAnswer = null;
    acceptHostAnswer('cpu', answer, now);
  }
}

function togglePauseMenu(): void {
  if (mode === 'cpu') {
    toggleCpuPause();
    return;
  }
  playDuelSe('click');
  onlinePauseMenuOpen = !(sharedPaused || onlinePauseMenuOpen);
  if (peerSupportsPause) {
    if (isOnlineHost()) setHostPause(onlinePauseMenuOpen);
    else sendOnline({ type: 'pause_request', payload: { matchId: activeMatchId, paused: onlinePauseMenuOpen } });
  }
  render();
}

function onlineLobbyMarkup(): string {
  if (!lobbyOpen) return '';
  const modeSummary = `${quizModeLabel(selectedQuizMode)} · ${selectedLevel}`;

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
        <p class="eyebrow">${tl('INVITE A FRIEND', '友達を誘う', 'INVITAR A UN AMIGO', '邀请好友', '친구 초대', 'ادعُ صديقًا')} · ${modeSummary}</p>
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
        <p class="eyebrow">${tl('CONNECTED!', 'つながりました！', '¡CONECTADO!', '已连接！', '연결 완료!', 'تم الاتصال!')} · ${modeSummary}</p>
        <h2 id="lobby-title">${tl('Ready to duel?', '準備ができたらスタート！', '¿Listos para el duelo?', '准备好开始了吗？', '대전 준비 되셨나요?', 'هل أنتما جاهزان؟')}</h2>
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
          <span>${tl(`Create room (${modeSummary}) · link or QR`, `部屋を作る（${modeSummary}）・リンクやQRで共有`, `Crear sala (${modeSummary}) · enlace o QR`, `创建房间（${modeSummary}）· 链接或二维码`, `방 만들기 (${modeSummary}) · 링크/QR 공유`, `إنشاء غرفة (${modeSummary}) · رابط أو QR`)}</span>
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

function questionSlotMarkup(): string {
  if (phase === 'PRELOAD') {
    return `<section class="question-slot notranslate" translate="no">
      <div class="preload-card" role="status" aria-live="polite">
        <p class="preload-label" id="preload-label">${message}</p>
        <div class="preload-track" id="preload-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${preloadPercent}">
          <span class="preload-fill" id="preload-fill" style="width:${preloadPercent}%"></span>
        </div>
        <span class="preload-percent" id="preload-percent">${preloadPercent}%</span>
      </div>
    </section>`;
  }
  if (phase === 'INTRO' || phase === 'ROUND_END') {
    return `<section class="question-slot"><div class="round-banner"><b>${message}</b></div></section>`;
  }
  if (phase === 'FACE_OFF' || !activeClientQuestion) {
    return `<section class="question-slot">
      <div class="standoff-curtain" aria-hidden="true">
        <div class="standoff-mark">⚔</div>
        <b>${tl('FACE OFF', '対峙', 'FRENTE A FRENTE', '对峙', '대치', 'المواجهة')}</b>
        <small>${tl('Wait for the flash…', '出題の瞬間を待て…', 'Espera la señal…', '等待出题瞬间…', '출제 순간을 기다리세요…', 'انتظر لحظة السؤال…')}</small>
      </div>
    </section>`;
  }

  const q = activeClientQuestion;
  const locked = isLocalInputLocked();
  const isResolve = phase === 'RESOLVE';
  const myChoiceId = localSubmittedChoiceId;
  const isDefenseOpen = phase === 'QUESTION_OPEN' && firstCorrectBy !== null;
  const isDefending = isDefenseOpen && firstCorrectBy !== localSlot();

  let promptMarkup: string;
  if (q.format === 'image' && q.imageAssetId) {
    promptMarkup = `<div class="prompt-image-box" role="img" aria-label="${tl('Vocabulary illustration', '語彙イラスト', 'Ilustración', '词汇插图', '어휘 일러스트', 'صورة المفردة')}"><canvas id="prompt-image-canvas" class="prompt-image-canvas" width="168" height="140"></canvas></div>`;
  } else if (q.format === 'grammar_text') {
    promptMarkup = `<h2 class="prompt-text grammar-prompt" lang="ja" dir="ltr">${q.promptText ?? ''}</h2>`;
  } else {
    const pLang = q.promptLang ?? activeUiLang();
    promptMarkup = `<h2 class="prompt-text" lang="${pLang}" dir="${isRtlLanguage(pLang) ? 'rtl' : 'ltr'}">${q.promptText ?? ''}</h2>`;
  }

  const rightPill = isDefenseOpen
    ? `<span class="defense-countdown-pill" id="defense-countdown">🛡 ${(Math.max(0, defenseDeadlinePerfMs - performance.now()) / 1000).toFixed(1)}s</span>`
    : (phase === 'QUESTION_OPEN' && myChoiceId !== null)
      ? `<span class="locked-pill">${tl('Locked', '回答済み', 'Enviado', '已锁定', '선택 완료', 'تم الإرسال')}</span>`
      : '';

  return `<section class="question-slot notranslate" translate="no">
    <section class="question-card notranslate ${openFlashActive ? 'just-opened' : ''} ${isDefending ? 'defense-alert' : ''}" translate="no">
      <div class="timer ${isDefenseOpen ? 'defense-window' : ''}"><i id="question-timer"></i></div>
      <div class="question-meta">
        <p class="category">${q.level} · ${posLabel(q.partOfSpeech)}${q.format === 'image' ? ` · ${tl('Image', 'イラスト', 'Imagen', '看图', '그림', 'صورة')}` : ''}</p>
        ${rightPill}
      </div>
      <div class="prompt-stage">${promptMarkup}</div>
      <div class="choices notranslate" dir="ltr" translate="no">
        ${q.choices.map((choice, idx) => {
          const picked = myChoiceId === choice.id;
          const isCorrect = isResolve && resolvedCorrectChoiceId === choice.id;
          const isWrongPicked = isResolve && picked && resolvedCorrectChoiceId !== null && choice.id !== resolvedCorrectChoiceId;
          const cls = [
            'notranslate',
            picked && !isResolve ? 'selected' : '',
            isCorrect ? 'correct' : '',
            isWrongPicked ? 'incorrect' : '',
          ].filter(Boolean).join(' ');
          const labelHtml = choice.jaRuby ? renderRubyHtml(choice.jaRuby) : choice.ja;
          return `<button type="button" lang="ja" dir="ltr" translate="no" data-choice="${choice.id}" ${locked ? 'disabled' : ''} class="${cls}"><span>${idx + 1}</span><b class="choice-label notranslate" translate="no">${labelHtml}</b></button>`;
        }).join('')}
      </div>
    </section>
  </section>`;
}

function render(): void {
  if (phase === 'TITLE') {
    clearMatchAsync();
    const lang = getAppLanguage();
    const sec = (C.defenseWindowMs / 1000).toFixed(1);
    const levelRow = `<div class="difficulty-select" role="group" aria-label="JLPT Level">${(['N5', 'N4', 'N3'] as const).map((lvl) =>
      `<button type="button" class="difficulty-option ${selectedLevel === lvl ? 'active' : ''}" data-level="${lvl}" aria-pressed="${selectedLevel === lvl}">${lvl}</button>`,
    ).join('')}</div>`;

    const modeHint = selectedQuizMode === 'vocab'
      ? (selectedLevel === 'N5'
        ? tl('N5 Vocab · Kanji + Furigana & 29 Pixel Illustrations', 'N5 語彙 · 漢字＋ふりがな＆イラスト29種', 'Vocabulario N5 · Kanji con furigana y 29 ilustraciones', 'N5 词汇 · 汉字注音＆29张插图', 'N5 어휘 · 한자+후리가나＆일러스트 29종', 'مفردات N5 · كانجي مع فوريغانا و29 صورة')
        : tl(`${selectedLevel} Vocab · Kanji + Furigana 4-Choice`, `${selectedLevel} 語彙 · 漢字＋ふりがな4択`, `Vocabulario ${selectedLevel} · Kanji con furigana`, `${selectedLevel} 词汇 · 汉字注音4选1`, `${selectedLevel} 어휘 · 한자+후리가나 4지선다`, `مفردات ${selectedLevel} · كانجي مع فوريغانا`))
      : tl(`Grammar & Kanji (${selectedLevel}) · Classic Mode`, `文法・漢字読み（${selectedLevel}）· 従来モード`, `Gramática y Kanji (${selectedLevel}) · Modo clásico`, `语法与汉字读音（${selectedLevel}）· 经典模式`, `문법·한자 읽기 (${selectedLevel}) · 클래식 모드`, `قواعد وكانجي (${selectedLevel}) · الوضع الكلاسيكي`);

    root.innerHTML = `<main class="screen title-screen" dir="${isRtlLanguage(lang) ? 'rtl' : 'ltr'}">
      <div class="title-sun" aria-hidden="true"></div>
      <section class="title-card">
        ${duelLanguagePicker(lang)}
        <p class="eyebrow">KAMI × NIHONGO · ${quizModeLabel(selectedQuizMode, lang)} · ${selectedLevel}</p>
        <h1>${tl('One Question, One Kill', '一問一殺', 'Una Pregunta, Un Golpe', '一问一杀', '일문일살', 'سؤال واحد، ضربة واحدة')}</h1>
        <p class="title-rule">${tl('Answer first to strike. Guard in time to charge shields!', '先に正解して一閃！時間内ガードで盾をためて必殺技！', 'Acierta primero para atacar. ¡Bloquea a tiempo para cargar escudos!', '先答对进攻！限时内答对防御并积攒护盾释放必杀技！', '먼저 맞혀 공격! 제한 시간 내 방어로 방패를 모아 필살기!', 'أجب أولاً للهجوم ودافع في الوقت المحدد لشحن الدروع!')}</p>
        <div class="mode-select" role="group" aria-label="${tl('Quiz Mode', '出題モード', 'Modo', '模式', '모드', 'الوضع')}">
          <button type="button" class="mode-option ${selectedQuizMode === 'vocab' ? 'active' : ''}" data-quiz-mode="vocab" aria-pressed="${selectedQuizMode === 'vocab'}">${tl('Vocab (Kanji+Ruby)', '語彙モード（漢字＋ふりがな）', 'Vocabulario', '词汇模式', '어휘 모드', 'وضع المفردات')}</button>
          <button type="button" class="mode-option ${selectedQuizMode === 'grammar' ? 'active' : ''}" data-quiz-mode="grammar" aria-pressed="${selectedQuizMode === 'grammar'}">${tl('Grammar', '文法モード', 'Gramática', '语法模式', '문법 모드', 'وضع القواعد')}</button>
        </div>
        ${levelRow}
        <p class="level-hint">${modeHint}</p>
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
            `Choose Vocab or Grammar and pick your JLPT level (N5 / N4 / N3). Faster answers deal higher damage (S–D). When your rival strikes first, you have a strict ${sec}s window to answer correctly and GUARD (+1 shield, carried across rounds). At 4 shields, unleash a Special (60 dmg) or Special Counter (30 dmg)! Best of 3 rounds (60s each).`,
            `「語彙」または「文法」とレベル（N5 / N4 / N3）を選択！早く正解するほど高威力（S〜D）。相手が先に正解したら、${sec}秒の有限ガード枠内に正解で防御＆盾＋1（盾は次ラウンドへ引き継ぎ）。盾4つで必殺技（60）または必殺カウンター（30）発動！60秒・二本先取。`,
            `Elige Vocabulario o Gramática y tu nivel (N5 / N4 / N3). Responder rápido hace más daño (S–D). Tras el acierto rival tienes ${sec} s para bloquear y ganar escudo (se conserva entre rondas). ¡Con 4 escudos lanzas Especial o Contraataque!`,
            `选择词汇或语法模式及等级（N5 / N4 / N3）。答得越快伤害越高（S–D）。对手先答对后，在${sec}秒有限防御窗口内答对可防御并+1护盾（跨回合保留）。集满4盾触发必杀技或必杀反击！`,
            `어휘 또는 문법 모드와 레벨(N5 / N4 / N3) 선택! 빠를수록 높은 피해(S–D). 상대가 먼저 맞히면 ${sec}초 제한 방어 시간 내에 맞혀 방어＆방패 +1(라운드 유지). 방패 4개로 필살기·필살 반격 발동!`,
            `اختر المفردات أو القواعد ومستوى JLPT (N5 / N4 / N3). الإجابة الأسرع تسبب ضررًا أكبر (S–D). عند إصابة الخصم أولاً لديك ${sec} ثانية فقط للدفاع وكسب درع. عند 4 دروع أطلق ضربة خاصة أو ردًا حاسمًا!`,
          )}</p>
        </details>
        <a class="runner-link" href="https://kamixnihongo.com/">${tl('← Home', '← ホームへ', '← Inicio', '← 首页', '← 홈', '← الرئيسية')}</a>
        <a class="runner-link" href="${runnerHref()}">${duelLabels.runner(lang)}</a>
      </section>
      ${onlineLobbyMarkup()}
    </main>`;

    bindDuelLanguage(() => render());
    root.querySelectorAll<HTMLButtonElement>('[data-quiz-mode]').forEach((btn) => {
      btn.onclick = () => {
        playDuelSe('click');
        selectedQuizMode = btn.dataset.quizMode as QuizMode;
        render();
      };
    });
    root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((btn) => {
      btn.onclick = () => {
        playDuelSe('click');
        selectedLevel = btn.dataset.level as QuizLevel;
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
  const canPause = mode === 'online' || phase === 'FACE_OFF' || phase === 'QUESTION_OPEN';
  const isDefensePrompt = phase === 'QUESTION_OPEN' && firstCorrectBy !== null && firstCorrectBy !== localSlot();
  const isInitiative = phase === 'QUESTION_OPEN' && firstCorrectBy !== null;
  const beamSource = specialSource();

  root.innerHTML = `<main class="screen battle-screen">
    <section class="battle-panel ${shakeCls} ${openFlashActive ? 'flash-open' : ''}">
      <header class="battle-hud">
        <span class="hud-chip"><small>${tl('Round', 'ラウンド', 'Ronda', '回合', '라운드', 'جولة')}</small><b>${match.state.round} / ${C.roundsToWin + 1}</b>${modeBadge}</span>
        <strong class="hud-clock ${urgentClock ? 'urgent' : ''}" id="round-clock">${formatTime()}</strong>
        <div class="hud-controls">
          ${canPause ? `<button type="button" class="sound" id="pause-btn" aria-label="${tl('Pause', '一時停止', 'Pausa', '暂停', '일시정지', 'إيقاف مؤقت')}">⏸</button>` : ''}
          <button type="button" class="sound ${soundMuted ? 'muted' : ''}" id="mute-btn" aria-pressed="${soundMuted}" aria-label="${tl('Toggle sound', '効果音切替', 'Sonido', '音效开关', '효과음', 'الصوت')}">${soundMuted ? '🔇' : '🔊'}</button>
        </div>
      </header>
      <div class="arena ${phase === 'FACE_OFF' ? 'face-off' : ''}">
        ${fighterMarkup('player')}
        <div class="versus">VS</div>
        ${fighterMarkup('cpu')}
        ${beamSource ? `<canvas class="beam-effect" data-source="${beamSource}" aria-hidden="true"></canvas>` : ''}
      </div>
      <div class="announcement ${isInitiative ? 'initiative-status' : ''} ${isDefensePrompt ? 'defense-prompt' : ''}" dir="${isRtlLanguage(activeUiLang()) ? 'rtl' : 'ltr'}" aria-live="polite">${questionAnnouncement()}</div>
      ${questionSlotMarkup()}
      ${cpuPaused || sharedPaused || onlinePauseMenuOpen ? `<div class="pause-overlay" role="dialog" aria-modal="true">
        <section class="pause-card">
          <h2>${mode === 'online' && !sharedPaused ? tl('Menu', 'メニュー', 'Menú', '菜单', '메뉴', 'القائمة') : tl('Paused', '一時停止中', 'En pausa', '已暂停', '일시정지', 'متوقف مؤقتًا')}</h2>
          <p>${mode === 'online' && !sharedPaused ? tl('The online duel continues while this menu is open.', 'オンライン対戦はメニュー表示中も進行します。', 'El duelo en línea continúa con este menú abierto.', '菜单打开时在线对战仍会继续。', '메뉴가 열려 있어도 온라인 대전은 계속됩니다.', 'تستمر المبارزة عبر الإنترنت أثناء فتح القائمة.') : tl('Take a breath. The duel resumes where you left off.', 'ひと息ついたら再開できます。', 'Toma un respiro y reanuda el duelo.', '休息一下，随时继续对决。', '잠시 숨을 고르고 다시 시작하세요.', 'خذ نفسًا واستأنف المبارزة.')}</p>
          <button type="button" class="primary" id="resume-btn">${tl('Resume', '再開する', 'Reanudar', '继续', '재개', 'استئناف')}</button>
          <button type="button" class="lobby-back" id="pause-to-title">${tl('Retire', 'リタイア', 'Retirarse', '退出对战', '기권', 'انسحاب')}</button>
        </section>
      </div>` : ''}
    </section>
    ${disconnectMessage ? `<div class="disconnect-overlay" role="alertdialog" aria-modal="true"><section class="disconnect-card"><h2>${tl('Duel ended', '対戦終了', 'Duelo terminado', '对战结束', '대전 종료', 'انتهت المبارزة')}</h2><p>${disconnectMessage}</p><button type="button" class="primary" id="disconnect-title">${duelLabels.menu(activeUiLang())}</button></section></div>` : ''}
  </main>`;

  document.querySelector<HTMLButtonElement>('#mute-btn')!.onclick = () => {
    soundMuted = !soundMuted;
    if (!soundMuted) rawPlaySe('click');
    render();
  };
  const pauseBtn = document.querySelector<HTMLButtonElement>('#pause-btn');
  if (pauseBtn) pauseBtn.onclick = togglePauseMenu;
  const resumeBtn = document.querySelector<HTMLButtonElement>('#resume-btn');
  if (resumeBtn) resumeBtn.onclick = togglePauseMenu;
  const pauseTitleBtn = document.querySelector<HTMLButtonElement>('#pause-to-title');
  if (pauseTitleBtn) pauseTitleBtn.onclick = () => {
    if (!window.confirm(tl('Retire and return to the title screen?', 'リタイアしてタイトルに戻りますか？', '¿Retirarse y volver al título?', '退出对战并返回标题画面吗？', '기권하고 타이틀로 돌아갈까요?', 'هل تنسحب وتعود إلى شاشة البداية؟'))) return;
    playDuelSe('click');
    returnToTitle(true);
  };
  const disconnectBtn = document.querySelector<HTMLButtonElement>('#disconnect-title');
  if (disconnectBtn) disconnectBtn.onclick = () => { playDuelSe('click'); returnToTitle(false); };

  bindChoiceButtons();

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
  if (cpuPaused || sharedPaused || phase === 'TITLE' || phase === 'RESULT') return;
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
  const defBadge = document.querySelector<HTMLElement>('#defense-countdown');
  if (phase === 'QUESTION_OPEN' && activeClientQuestion) {
    if (firstCorrectBy !== null) {
      const rem = Math.max(0, defenseDeadlinePerfMs - now);
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, (rem / C.defenseWindowMs) * 100))}%`;
      if (defBadge) defBadge.textContent = `🛡 ${(rem / 1000).toFixed(1)}s`;
    } else if (questionShownAtPerfMs > 0) {
      const ratio = Math.max(0, Math.min(1, (questionDeadlinePerfMs - now) / activeClientQuestion.firstAnswerMs));
      if (bar) bar.style.width = `${ratio * 100}%`;
    }
  } else if (bar && phase === 'RESOLVE') {
    bar.style.width = '0%';
  }
}

function formatTime(): string {
  if (suddenDeath) return '∞';
  return String(Math.max(0, Math.ceil(roundRemainingMs / 1000))).padStart(2, '0');
}

// ---------- Result & Review ----------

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

function renderReviewSection(): string {
  const lang = getAppLanguage();
  const missed = reviewLog.filter((item) => !item.correct);
  const solved = reviewLog.filter((item) => item.correct);
  const reviewMissedLabel = t('Review mistakes', 'まちがえた問題を復習', 'Repasar errores', '复习错题', '오답 복습', 'مراجعة الأخطاء', lang);
  const reviewSolvedLabel = t('Review correct answers', '正解した問題を復習', 'Repasar aciertos', '复习答对的题', '맞힌 문제 복습', 'مراجعة الإجابات الصحيحة', lang);

  const renderCard = (item: ReviewItem, idx: number, isMissed: boolean) => {
    const pickedChoice = item.choices.find((c) => c.id === item.pickedChoiceId);
    const canvasId = `rev-img-${isMissed ? 'm' : 's'}-${idx}`;
    const promptDir = item.format === 'grammar_text' ? 'ltr' : (isRtlLanguage(item.promptLang ?? lang) ? 'rtl' : 'ltr');
    const correctHtml = item.correctJaRuby ? renderRubyHtml(item.correctJaRuby) : item.correctJa;
    const pickedHtml = pickedChoice
      ? (pickedChoice.jaRuby ? renderRubyHtml(pickedChoice.jaRuby) : pickedChoice.ja)
      : duelLabels.skipped(lang);

    const head = item.format === 'image' && item.imageAssetId
      ? `<div class="vocab-review-head">
          <div class="vocab-review-thumb"><canvas id="${canvasId}" data-review-asset="${item.imageAssetId}" width="104" height="92"></canvas></div>
          <div>
            <p class="vocab-review-prompt" lang="ja">${correctHtml}</p>
            <p class="vocab-review-sub">${tl('Illustration', 'イラスト問題', 'Ilustración', '看图题', '그림 문제', 'سؤال صورة')} · ${posLabel(item.partOfSpeech)}</p>
          </div>
        </div>`
      : `<div class="vocab-review-head">
          <div>
            <p class="vocab-review-prompt" dir="${promptDir}" lang="${item.format === 'grammar_text' ? 'ja' : (item.promptLang ?? lang)}">${item.promptText ?? ''}</p>
            <p class="vocab-review-sub">${posLabel(item.partOfSpeech)}</p>
          </div>
        </div>`;

    const timeNote = item.responseTimeMs !== undefined ? ` (${(item.responseTimeMs / 1000).toFixed(2)}s)` : '';
    const expHtml = item.explanation ? `<p class="vocab-review-exp" lang="ja">${item.explanation}</p>` : '';

    return `<article class="notranslate" translate="no">
      ${head}
      <p class="vocab-review-line">${duelLabels.correct(lang)}: <b class="correct-text notranslate" lang="ja" translate="no">${correctHtml}</b></p>
      <p class="vocab-review-line">${duelLabels.picked(lang)}: <b class="${isMissed ? 'miss-text' : 'correct-text'} notranslate" lang="ja" translate="no">${pickedHtml}</b>${timeNote}</p>
      ${expHtml}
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
  const modeEyebrow = `KAMI × NIHONGO · ${quizModeLabel(activeQuizMode, lang)} ${activeLevel}${mode === 'online' ? ' · 2P' : ''}`;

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
      <h2 class="learning-heading">${t('Match stats', '対戦と学習の記録', 'Estadísticas', '对战记录', '대전 기록', 'إحصاءات المبارزة', lang)}</h2>
      <div class="metrics">
        ${metric(t('Correct', '正解数', 'Aciertos', '正确数', '정답 수', 'صحيح', lang), s.correct)}
        ${metric(t('Accuracy', '正答率', 'Precisión', '正确率', '정답률', 'الدقة', lang), `${accuracy}%`)}
        ${metric(t('Avg. time', '平均正解時間', 'Promedio', '平均用时', '평균 시간', 'متوسط الوقت', lang), average)}
        ${metric(t('Fastest', '最速正解', 'Más rápido', '最快', '최단 시간', 'الأسرع', lang), fastest)}
        ${metric(t('Guards', '防御成功', 'Bloqueos', '防御成功', '방어 성공', 'دفاع', lang), s.guards)}
        ${metric(t('Dodges', '完全回避', 'Esquivas', '完全闪避', '완전 회피', 'تفادي', lang), s.dodges)}
        ${metric(t('Specials', '必殺技', 'Especiales', '必杀技', '필살기', 'خاصة', lang), s.specials)}
        ${metric(t('Counters', '必殺カウンター', 'Contras', '反击', '반격', 'رد حاسم', lang), s.counters)}
        ${metric(t('Rounds', '取得ラウンド', 'Rondas', '胜局', '승리 라운드', 'الجولات', lang), `${match.state.fighters[me].roundWins} / ${C.roundsToWin}`)}
      </div>
      ${renderReviewSection()}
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

  root.querySelectorAll<HTMLCanvasElement>('[data-review-asset]').forEach((canvas) => {
    const assetId = canvas.dataset.reviewAsset!;
    void renderVocabImageToCanvas(canvas, assetId);
  });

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
      { label: t('Fastest', '最速', 'Más rápido', '最快', '최단', 'الأسرع', lang), value: fastest },
      { label: t('Guards', '防御', 'Bloqueos', '防御', '방어', 'دفاع', lang), value: s.guards },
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

// ---------- Global Listeners ----------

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
    if (phase === 'FACE_OFF' || phase === 'QUESTION_OPEN') {
      togglePauseMenu();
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

prepareDuel();
const initialInviteCode = parseInviteRoomCode();
if (initialInviteCode) {
  mode = 'online';
  lobbyOpen = true;
  lobbyView = 'invite-landing';
  lobbyInputCode = initialInviteCode;
}
render();
