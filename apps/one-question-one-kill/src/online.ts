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
import type { Question } from '@kami-nihongo/quiz-engine';
import type { Answer, BattleResult, MatchState, PlayerId } from './engine.js';

export { buildInviteUrl, formatRoomCode, isValidRoomCode, parseInviteRoomCode, renderQrSvg, sanitizeRoomCode };

export const DEFAULT_SIGNALING_URL = 'https://kami-nihongo-signaling.kamixnihongo.workers.dev';

export type Level = 'N5' | 'N4' | 'N3';
export type DuelRole = PlayerRole;
export type StatsSnapshot = {
  correct: number;
  wrong: number;
  unanswered: number;
  times: number[];
  attacks: number;
  guards: number;
  dodges: number;
  specials: number;
  counters: number;
};

export interface DuelConnectionDetails {
  roomCode: string;
  role: DuelRole;
  localSlot: PlayerId;
}

export type DuelWireMessage =
  | { type: 'ping'; payload: { id: string; clientSentAt: number } }
  | { type: 'pong'; payload: { id: string; clientSentAt: number; hostReceivedAt: number; hostSentAt: number } }
  | { type: 'lobby-ready'; payload: { ready: boolean; level?: Level } }
  | { type: 'match-start'; payload: { level: Level; matchState: MatchState; stats: Record<PlayerId, StatsSnapshot> } }
  | { type: 'round-intro'; payload: { round: number; matchState: MatchState; roundRemainingMs: number; suddenDeath: boolean; reason: 'round' | 'sudden-death' } }
  | { type: 'wait'; payload: { matchState: MatchState; roundRemainingMs: number; suddenDeath: boolean } }
  | {
      type: 'question';
      payload: {
        token: number;
        question: Question;
        roundRemainingMs: number;
        suddenDeath: boolean;
        firstAnswerMs: number;
        readingBonusMs: number;
        rankGraceMs: number;
      };
    }
  | {
      type: 'rival-status';
      payload: {
        token: number;
        firstCorrectBy: PlayerId;
        defenseRemainingMs: number;
        roundRemainingMs: number;
      };
    }
  | {
      type: 'battle';
      payload: {
        token: number;
        result: BattleResult;
        answers: Partial<Record<PlayerId, Answer>>;
        matchStateBefore: MatchState;
        matchStateAfter: MatchState;
        roundRemainingMs: number;
        suddenDeath: boolean;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | {
      type: 'sudden-death-miss';
      payload: {
        token: number;
        answers: Partial<Record<PlayerId, Answer>>;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | {
      type: 'round-end';
      payload: {
        winner: PlayerId;
        reason: 'ko' | 'time-up' | 'sudden-death';
        matchState: MatchState;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | {
      type: 'match-end';
      payload: {
        matchState: MatchState;
        stats: Record<PlayerId, StatsSnapshot>;
      };
    }
  | { type: 'answer'; payload: { token: number; choiceId: string; elapsedMs: number } }
  | { type: 'rematch-ready'; payload: { ready: boolean } }
  | { type: 'leave'; payload: { reason: 'exit' | 'title' } };

const VALID_TYPES = new Set<DuelWireMessage['type']>([
  'ping',
  'pong',
  'lobby-ready',
  'match-start',
  'round-intro',
  'wait',
  'question',
  'rival-status',
  'battle',
  'sudden-death-miss',
  'round-end',
  'match-end',
  'answer',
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
 * Clamp a guest's self-reported reaction time against the host's observed elapsed time
 * and measured round-trip latency so network transit delay does not penalize the guest,
 * while preventing arbitrarily backdated timestamps.
 */
export function clampGuestElapsedMs(
  reportedElapsedMs: number,
  hostElapsedMs: number,
  roundTripMs: number,
  maxWindowMs: number,
): number {
  const safeMax = Math.max(0, Math.round(maxWindowMs));
  const safeHost = Math.max(0, Math.min(safeMax, Math.round(Number.isFinite(hostElapsedMs) ? hostElapsedMs : safeMax)));
  if (!Number.isFinite(reportedElapsedMs) || reportedElapsedMs < 0) {
    return safeHost;
  }
  const safeRtt = Number.isFinite(roundTripMs) && roundTripMs > 0 ? roundTripMs : 0;
  const maxCompensation = Math.min(450, Math.max(120, Math.round(safeRtt) + 80));
  const minAllowed = Math.max(0, safeHost - maxCompensation);
  const maxAllowed = Math.min(safeMax, safeHost + 60);
  return Math.round(Math.min(maxAllowed, Math.max(minAllowed, reportedElapsedMs)));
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
  }

  private async openTransport(
    credentials: RoomCredentials,
    transport: Transport,
    signaling: SignalingClient | null,
  ): Promise<DuelConnectionDetails> {
    this.#transport = transport;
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
      Number(setTimer(sendPing, 120)),
      Number(setTimer(sendPing, 300)),
      Number(setLoop(sendPing, 3_000)),
    );
  }

  private clearPingTimers(): void {
    const clear = typeof window !== 'undefined' ? window.clearInterval.bind(window) : clearInterval;
    for (const id of this.#pingTimers.splice(0)) {
      clear(id);
    }
  }
}
