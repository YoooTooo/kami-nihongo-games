import {
  buildInviteUrl,
  ClockSynchronizer,
  formatRoomCode,
  isValidRoomCode,
  parseInviteRoomCode,
  renderQrSvg,
  sanitizeRoomCode,
  SignalingClient,
  WebRtcTransport,
  type PlayerRole,
  type RoomCredentials,
  type Transport,
} from '@kami-nihongo/multiplayer';
import { GAME_CONFIG as C, type VocabLevel } from './config.js';
import type { CombatResult, MatchState, PlayerId, VerifiedAnswer } from './engine.js';
import type { AppLanguage } from './i18n.js';
import type { ClientQuestionPayload } from './vocab.js';

export { buildInviteUrl, formatRoomCode, isValidRoomCode, parseInviteRoomCode, renderQrSvg, sanitizeRoomCode };

export const DEFAULT_SIGNALING_URL = 'https://kami-nihongo-signaling.kamixnihongo.workers.dev';

export type DuelRole = PlayerRole;

export type StatsSnapshot = {
  correct: number;
  wrong: number;
  unanswered: number;
  times: number[];
  attacks: number;
  guards: number;
  clashes: number;
  criticals: number;
};

export interface DuelConnectionDetails {
  roomCode: string;
  role: DuelRole;
  localSlot: PlayerId;
}

export type AnswerDiagnostics = {
  openDriftMs: number;
  hiddenDuringQuestion: boolean;
  inputType: 'pointer' | 'keyboard';
};

export type AnswerAnomaly = 'backdated' | 'suspicious_fast' | 'high_open_drift' | 'tab_hidden';

export type AnswerSubmission = {
  matchId: string;
  roundId: number;
  questionInstanceId: string;
  choiceId: string;
  responseTimeMs: number;
  diagnostics: AnswerDiagnostics;
};

export type AnswerValidationContext = {
  matchId: string;
  roundId: number;
  questionInstanceId: string;
  phase: string;
  validChoiceIds: readonly string[];
  correctChoiceId: string;
  alreadyAnswered: boolean;
  scheduledOpenHostMs: number;
  serverReceivedHostMs: number;
  answerLimitMs: number;
  arrivalGraceMs: number;
  rttMs: number;
};

export type AnswerValidationOutcome =
  | { ok: false; reason: 'wrong_match' | 'wrong_round' | 'wrong_question' | 'not_open' | 'duplicate' | 'invalid_choice' | 'invalid_time' | 'past_deadline' | 'false_start' }
  | {
      ok: true;
      verified: VerifiedAnswer;
      anomalies: AnswerAnomaly[];
      shouldInvalidateQuestion: boolean;
    };

export type DuelWireMessage =
  | { type: 'ping'; payload: { id: string; clientSentAt: number } }
  | { type: 'pong'; payload: { id: string; clientSentAt: number; hostReceivedAt: number; hostSentAt: number } }
  | { type: 'lobby-ready'; payload: { ready: boolean; level?: VocabLevel; language?: AppLanguage; imagesEnabled?: boolean } }
  | { type: 'client_ready'; payload: { matchId: string; ready: boolean; language: AppLanguage; imagesEnabled: boolean } }
  | {
      type: 'match_start';
      payload: {
        matchId: string;
        level: VocabLevel;
        languages: Record<PlayerId, AppLanguage>;
        imagesEnabled: boolean;
        matchState: MatchState;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | {
      type: 'round_intro';
      payload: {
        matchId: string;
        round: number;
        matchState: MatchState;
        roundRemainingMs: number;
        suddenDeath: boolean;
        reason: 'round' | 'sudden-death';
      };
    }
  | {
      type: 'face_off';
      payload: {
        matchId: string;
        round: number;
        matchState: MatchState;
        roundRemainingMs: number;
        suddenDeath: boolean;
        afterClash: boolean;
        clashStreak: number;
      };
    }
  | {
      type: 'question_prepare';
      payload: {
        matchId: string;
        roundId: number;
        questionInstanceId: string;
        question: ClientQuestionPayload;
        scheduledOpenHostMs: number;
        answerLimitMs: number;
        roundRemainingMs: number;
        suddenDeath: boolean;
        afterClash: boolean;
        rescheduleCount: number;
      };
    }
  | {
      type: 'question_reschedule';
      payload: {
        matchId: string;
        roundId: number;
        questionInstanceId: string;
        scheduledOpenHostMs: number;
        rescheduleCount: number;
        fallbackPromptText?: string;
        fallbackPromptLang?: AppLanguage;
        fallbackFormat?: 'localized_text';
      };
    }
  | {
      type: 'question_ready';
      payload: {
        matchId: string;
        roundId: number;
        questionInstanceId: string;
        ready: boolean;
        assetFailed?: boolean;
        decodeMs?: number;
      };
    }
  | {
      type: 'answer_submit';
      payload: AnswerSubmission;
    }
  | {
      type: 'question_result';
      payload: {
        matchId: string;
        roundId: number;
        resultId: string;
        questionInstanceId: string;
        correctChoiceId: string;
        correctJa: string;
        result: CombatResult;
        answers: Partial<Record<PlayerId, VerifiedAnswer>>;
        matchStateBefore: MatchState;
        matchStateAfter: MatchState;
        roundRemainingMs: number;
        suddenDeath: boolean;
        clashStreak: number;
        stats: Record<PlayerId, StatsSnapshot>;
        invalidated?: boolean;
        invalidationReason?: string;
      };
    }
  | {
      type: 'round_end';
      payload: {
        matchId: string;
        winner: PlayerId;
        reason: 'ko' | 'time-up' | 'sudden-death';
        matchState: MatchState;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | {
      type: 'match_end';
      payload: {
        matchId: string;
        matchState: MatchState;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | { type: 'rematch-ready'; payload: { ready: boolean } }
  | { type: 'leave'; payload: { reason: 'exit' | 'title' } };

const VALID_TYPES = new Set<DuelWireMessage['type']>([
  'ping',
  'pong',
  'lobby-ready',
  'client_ready',
  'match_start',
  'round_intro',
  'face_off',
  'question_prepare',
  'question_reschedule',
  'question_ready',
  'answer_submit',
  'question_result',
  'round_end',
  'match_end',
  'rematch-ready',
  'leave',
]);

export function resolveSignalingUrl(options?: {
  search?: string;
  configuredUrl?: string;
}): string {
  const search = options?.search ?? (typeof location !== 'undefined' ? location.search : '');
  try {
    const params = new URLSearchParams(search);
    const override = params.get('signaling')?.trim();
    if (override && /^https?:\/\//i.test(override)) {
      return override.replace(/\/$/, '');
    }
  } catch {
    // Ignore malformed query string
  }
  const configured = options?.configuredUrl
    ?? (typeof window !== 'undefined' ? (window as Window & { KAMI_SIGNALING_URL?: string }).KAMI_SIGNALING_URL : undefined);
  if (configured && /^https?:\/\//i.test(configured.trim())) {
    return configured.trim().replace(/\/$/, '');
  }
  return DEFAULT_SIGNALING_URL;
}

/**
 * Bounded network arrival grace after server answer deadline.
 * Never grants extra thinking time—only covers in-flight packet delivery.
 */
export function computeArrivalGraceMs(rttMs: number): number {
  const safeRtt = Number.isFinite(rttMs) && rttMs > 0 ? rttMs : 0;
  const estimatedOneWay = Math.round(safeRtt * 0.75) + 80;
  return Math.max(C.online.minArrivalGraceMs, Math.min(C.online.maxArrivalGraceMs, estimatedOneWay));
}

/**
 * Server-authoritative validation for a player's submitted answer (v0.2 spec §8.4).
 *
 * - Rejects stale/future questions, wrong match/round, duplicate answers, invalid choices,
 *   false starts, and non-finite / negative / over-limit reaction times.
 * - Cross-checks reported reaction time against server receive time & RTT/clock tolerance
 *   without penalizing normal network transit delay.
 * - Flags anomalies for diagnostics without auto-banning on a single fast answer.
 */
export function validateSubmittedAnswer(
  playerId: PlayerId,
  submission: AnswerSubmission,
  ctx: AnswerValidationContext,
): AnswerValidationOutcome {
  if (submission.matchId !== ctx.matchId) {
    return { ok: false, reason: 'wrong_match' };
  }
  if (submission.roundId !== ctx.roundId) {
    return { ok: false, reason: 'wrong_round' };
  }
  if (submission.questionInstanceId !== ctx.questionInstanceId) {
    return { ok: false, reason: 'wrong_question' };
  }
  if (ctx.phase !== 'QUESTION_OPEN') {
    return { ok: false, reason: 'not_open' };
  }
  if (ctx.alreadyAnswered) {
    return { ok: false, reason: 'duplicate' };
  }
  if (!ctx.validChoiceIds.includes(submission.choiceId)) {
    return { ok: false, reason: 'invalid_choice' };
  }
  const reported = submission.responseTimeMs;
  if (!Number.isFinite(reported) || reported < 0 || reported > ctx.answerLimitMs) {
    return { ok: false, reason: 'invalid_time' };
  }

  const serverElapsedMs = ctx.serverReceivedHostMs - ctx.scheduledOpenHostMs;
  if (serverElapsedMs < -C.online.clockToleranceMs) {
    return { ok: false, reason: 'false_start' };
  }
  if (serverElapsedMs > ctx.answerLimitMs + ctx.arrivalGraceMs) {
    return { ok: false, reason: 'past_deadline' };
  }

  const anomalies: AnswerAnomaly[] = [];
  const safeRtt = Number.isFinite(ctx.rttMs) && ctx.rttMs > 0 ? ctx.rttMs : 0;
  // Because one-way delay cannot be known exactly from RTT, allow up to full RTT + clockTolerance
  // between client's measured reaction time and server receive time.
  const maxTransitDelta = Math.min(C.online.maxArrivalGraceMs + 150, Math.round(safeRtt) + C.online.clockToleranceMs);
  const clampedServerElapsed = Math.max(0, Math.min(ctx.answerLimitMs, Math.round(serverElapsedMs)));
  const minPlausible = Math.max(0, clampedServerElapsed - maxTransitDelta);
  const maxPlausible = Math.min(ctx.answerLimitMs, clampedServerElapsed + C.online.clockToleranceMs);

  let verifiedMs = Math.round(reported);
  if (verifiedMs < minPlausible) {
    anomalies.push('backdated');
    verifiedMs = minPlausible;
  } else if (verifiedMs > maxPlausible) {
    verifiedMs = maxPlausible;
  }

  if (verifiedMs < C.online.suspiciousFastThresholdMs) {
    anomalies.push('suspicious_fast');
  }

  let shouldInvalidateQuestion = false;
  const openDrift = submission.diagnostics?.openDriftMs;
  if (Number.isFinite(openDrift) && Math.abs(openDrift) > C.online.maxAllowedOpenDriftMs) {
    anomalies.push('high_open_drift');
    shouldInvalidateQuestion = true;
  }
  if (submission.diagnostics?.hiddenDuringQuestion) {
    anomalies.push('tab_hidden');
    shouldInvalidateQuestion = true;
  }

  return {
    ok: true,
    verified: {
      playerId,
      choiceId: submission.choiceId,
      correct: submission.choiceId === ctx.correctChoiceId,
      responseTimeMs: verifiedMs,
    },
    anomalies,
    shouldInvalidateQuestion,
  };
}

export function parseDuelWireMessage(raw: string): DuelWireMessage | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as { type?: unknown; payload?: unknown };
    if (typeof candidate.type !== 'string' || !VALID_TYPES.has(candidate.type as DuelWireMessage['type'])) {
      return null;
    }
    if (candidate.payload === undefined) return null;
    return candidate as DuelWireMessage;
  } catch {
    return null;
  }
}

export function cloneMatchState(state: MatchState): MatchState {
  return {
    fighters: {
      player: { ...state.fighters.player },
      cpu: { ...state.fighters.cpu },
    },
    round: state.round,
    finished: state.finished,
    winner: state.winner,
  };
}

export function cloneStatsRecord(stats: Record<PlayerId, StatsSnapshot>): Record<PlayerId, StatsSnapshot> {
  return {
    player: { ...stats.player, times: [...stats.player.times] },
    cpu: { ...stats.cpu, times: [...stats.cpu.times] },
  };
}

export class DuelOnlineClient extends EventTarget {
  readonly #signalingUrl: string;
  readonly #clock = new ClockSynchronizer(8);
  #signaling: SignalingClient | null = null;
  #transport: Transport | null = null;
  #credentials: RoomCredentials | null = null;
  #pingTimers: number[] = [];
  #waitAbort: AbortController | null = null;
  #syncSampleCount = 0;

  constructor(signalingUrl = resolveSignalingUrl()) {
    super();
    this.#signalingUrl = signalingUrl.replace(/\/$/, '');
  }

  get connected(): boolean {
    return this.#transport?.status === 'open';
  }

  get details(): DuelConnectionDetails | null {
    if (!this.#credentials) return null;
    return {
      roomCode: this.#credentials.roomCode,
      role: this.#credentials.role,
      localSlot: this.#credentials.role === 'host' ? 'player' : 'cpu',
    };
  }

  get roundTripMs(): number {
    return this.#clock.roundTripMs;
  }

  get clockOffsetMs(): number {
    return this.#clock.offsetMs;
  }

  get syncSampleCount(): number {
    return this.#syncSampleCount;
  }

  /**
   * Current timestamp in the Host's wall clock.
   * On the Host returns local Date.now(); on the Guest applies the synced clock offset.
   */
  hostNow(localNow = Date.now()): number {
    if (this.#credentials?.role === 'host') return localNow;
    return this.#clock.hostNow(localNow);
  }

  /**
   * Collect multiple RTT/clock-offset samples before starting a synchronized match.
   */
  async ensureClockSync(
    minSamples: number = C.online.minClockSyncSamples,
    timeoutMs: number = C.online.clockSyncTimeoutMs,
  ): Promise<{ samples: number; rttMs: number; offsetMs: number }> {
    if (!this.connected) {
      return { samples: this.#syncSampleCount, rttMs: this.roundTripMs, offsetMs: this.clockOffsetMs };
    }
    if (this.#syncSampleCount >= minSamples) {
      return { samples: this.#syncSampleCount, rttMs: this.roundTripMs, offsetMs: this.clockOffsetMs };
    }

    const sendPing = () => {
      if (!this.connected) return;
      this.trySend({
        type: 'ping',
        payload: { id: String(Math.random()).slice(2, 10), clientSentAt: Date.now() },
      });
    };

    const setTimer = typeof window !== 'undefined' ? window.setTimeout.bind(window) : setTimeout;
    const clearTimer = typeof window !== 'undefined' ? window.clearTimeout.bind(window) : clearTimeout;

    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimer(timeoutId);
        this.removeEventListener('sync-sample', onSample);
        resolve({ samples: this.#syncSampleCount, rttMs: this.roundTripMs, offsetMs: this.clockOffsetMs });
      };

      const onSample = () => {
        if (this.#syncSampleCount >= minSamples) {
          finish();
        } else {
          setTimer(sendPing, 60);
        }
      };

      const timeoutId = setTimer(finish, timeoutMs);
      this.addEventListener('sync-sample', onSample);
      sendPing();
    });
  }

  async createRoom(onCreated?: (credentials: RoomCredentials) => void): Promise<DuelConnectionDetails> {
    this.close(false);
    const signaling = new SignalingClient({ baseUrl: this.#signalingUrl });
    this.#signaling = signaling;
    const abort = new AbortController();
    this.#waitAbort = abort;
    const credentials = await signaling.createRoom();
    if (abort.signal.aborted) throw new Error('Cancelled');
    this.#credentials = credentials;
    onCreated?.(credentials);
    await signaling.waitForPeer(credentials, { signal: abort.signal });
    return this.openTransport(credentials, new WebRtcTransport({ role: credentials.role, signaling }), signaling);
  }

  async joinRoom(roomCode: string, onJoined?: (credentials: RoomCredentials) => void): Promise<DuelConnectionDetails> {
    const cleaned = sanitizeRoomCode(roomCode);
    if (!isValidRoomCode(cleaned)) throw new Error('Invalid room code');
    this.close(false);
    const signaling = new SignalingClient({ baseUrl: this.#signalingUrl });
    this.#signaling = signaling;
    const abort = new AbortController();
    this.#waitAbort = abort;
    const credentials = await signaling.joinRoom(cleaned);
    if (abort.signal.aborted) throw new Error('Cancelled');
    this.#credentials = credentials;
    onJoined?.(credentials);
    await signaling.waitForPeer(credentials, { signal: abort.signal });
    return this.openTransport(credentials, new WebRtcTransport({ role: credentials.role, signaling }), signaling);
  }

  /**
   * Attach an already-configured Transport (e.g. InMemoryTransport in unit tests).
   */
  async attachTransportForTest(credentials: RoomCredentials, transport: Transport): Promise<DuelConnectionDetails> {
    this.close(false);
    this.#credentials = credentials;
    return this.openTransport(credentials, transport, null);
  }

  send(message: DuelWireMessage): void {
    if (!this.#transport || this.#transport.status !== 'open') {
      throw new Error('Online duel connection is not open');
    }
    this.#transport.send(JSON.stringify(message));
  }

  trySend(message: DuelWireMessage): boolean {
    if (!this.#transport || this.#transport.status !== 'open') return false;
    try {
      this.#transport.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  onMessage(listener: (message: DuelWireMessage) => void): () => void {
    const wrapped = (event: Event) => listener((event as CustomEvent<DuelWireMessage>).detail);
    this.addEventListener('message', wrapped);
    return () => this.removeEventListener('message', wrapped);
  }

  onClose(listener: (reason: string) => void): () => void {
    const wrapped = (event: Event) => listener((event as CustomEvent<string>).detail);
    this.addEventListener('close', wrapped);
    return () => this.removeEventListener('close', wrapped);
  }

  close(notifyPeer = false, reason: 'exit' | 'title' = 'title'): void {
    const sentLeave = notifyPeer && this.trySend({ type: 'leave', payload: { reason } });
    this.clearPingTimers();
    this.#waitAbort?.abort();
    this.#waitAbort = null;
    const transport = this.#transport;
    this.#transport = null;
    if (transport) {
      if (sentLeave) {
        const schedule = typeof window !== 'undefined' ? window.setTimeout.bind(window) : setTimeout;
        schedule(() => transport.close(1000, reason), 40);
      } else {
        transport.close(1000, reason);
      }
    }
    this.#signaling?.close();
    this.#signaling = null;
    this.#credentials = null;
    this.#syncSampleCount = 0;
  }

  private async openTransport(
    credentials: RoomCredentials,
    transport: Transport,
    signaling: SignalingClient | null,
  ): Promise<DuelConnectionDetails> {
    this.#transport = transport;
    this.#syncSampleCount = 0;
    transport.onMessage((data) => {
      const message = parseDuelWireMessage(data);
      if (!message) return;
      if (message.type === 'ping') {
        const now = Date.now();
        this.trySend({
          type: 'pong',
          payload: {
            id: message.payload.id,
            clientSentAt: message.payload.clientSentAt,
            hostReceivedAt: now,
            hostSentAt: Date.now(),
          },
        });
        return;
      }
      if (message.type === 'pong') {
        this.#clock.addSample(
          message.payload.clientSentAt,
          message.payload.hostReceivedAt,
          message.payload.hostSentAt,
          Date.now(),
        );
        this.#syncSampleCount += 1;
        this.dispatchEvent(new CustomEvent('sync-sample'));
        return;
      }
      this.dispatchEvent(new CustomEvent<DuelWireMessage>('message', { detail: message }));
    });
    transport.onClose((event) => {
      this.clearPingTimers();
      if (this.#transport === transport) {
        this.#transport = null;
        this.dispatchEvent(new CustomEvent<string>('close', { detail: event.reason || 'disconnected' }));
      }
    });
    await transport.connect();
    signaling?.close();
    if (this.#signaling === signaling) this.#signaling = null;
    const details = this.details;
    if (!details) throw new Error('Missing connection details');
    this.startClockSync();
    return details;
  }

  private startClockSync(): void {
    this.clearPingTimers();
    const sendPing = () => {
      if (!this.connected) return;
      this.trySend({
        type: 'ping',
        payload: { id: String(Math.random()).slice(2, 10), clientSentAt: Date.now() },
      });
    };
    sendPing();
    const setTimer = typeof window !== 'undefined' ? window.setTimeout.bind(window) : setTimeout;
    const setLoop = typeof window !== 'undefined' ? window.setInterval.bind(window) : setInterval;
    this.#pingTimers.push(
      Number(setTimer(sendPing, 90)),
      Number(setTimer(sendPing, 200)),
      Number(setTimer(sendPing, 350)),
      Number(setLoop(sendPing, 2_500)),
    );
  }

  private clearPingTimers(): void {
    const clear = typeof window !== 'undefined' ? window.clearInterval.bind(window) : clearInterval;
    for (const id of this.#pingTimers.splice(0)) {
      clear(id);
    }
  }
}
