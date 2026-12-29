import {
  ClockSynchronizer,
  SignalingClient,
  WebRtcTransport,
  type PlayerRole,
  type RoomCredentials,
  type Transport,
} from '@kami-nihongo/multiplayer';
import type { Question } from '@kami-nihongo/quiz-engine';
import type { Answer, BattleResult, MatchState, PlayerId } from './engine.js';

export const DEFAULT_SIGNALING_URL = 'https://kami-nihongo-signaling.kamixnihongo.workers.dev';
export const ROOM_CODE_PATTERN = /^[A-Z2-9]{8}$/;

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

export function sanitizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 8);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}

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

export function parseInviteRoomCode(search?: string): string {
  const query = search ?? (typeof location !== 'undefined' ? location.search : '');
  try {
    const raw = new URLSearchParams(query).get('room') ?? '';
    const cleaned = sanitizeRoomCode(raw);
    return isValidRoomCode(cleaned) ? cleaned : '';
  } catch {
    return '';
  }
}

export function buildInviteUrl(roomCode: string, href?: string): string {
  const base = href ?? (typeof location !== 'undefined' ? location.href : '');
  if (!base) return '';
  try {
    const url = new URL(base);
    url.searchParams.set('room', sanitizeRoomCode(roomCode));
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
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
  #abortWait: (() => void) | null = null;
  #closed = false;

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
    this.#closed = false;
    const signaling = new SignalingClient({ baseUrl: this.#signalingUrl });
    this.#signaling = signaling;
    const credentials = await signaling.createRoom();
    if (this.#closed) throw new Error('Cancelled');
    this.#credentials = credentials;
    onCreated?.(credentials);
    await signaling.connect(credentials);
    if (this.#closed) throw new Error('Cancelled');
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('Timed out waiting for opponent'));
      }, 10 * 60_000);
      const stopSignal = signaling.onSignal((signal) => {
        if (signal.type === 'peer-ready') {
          cleanup();
          resolve();
        }
      });
      const onSocketClose = () => {
        cleanup();
        reject(new Error('Room closed while waiting'));
      };
      signaling.addEventListener('close', onSocketClose, { once: true });
      const cleanup = () => {
        window.clearTimeout(timeout);
        stopSignal();
        signaling.removeEventListener('close', onSocketClose);
        this.#abortWait = null;
      };
      this.#abortWait = () => {
        cleanup();
        reject(new Error('Cancelled'));
      };
    });
    return this.openTransport(credentials, new WebRtcTransport({ role: credentials.role, signaling }), signaling);
  }

  async joinRoom(roomCode: string): Promise<DuelConnectionDetails> {
    const cleaned = sanitizeRoomCode(roomCode);
    if (!isValidRoomCode(cleaned)) throw new Error('Invalid room code');
    this.close(false);
    this.#closed = false;
    const signaling = new SignalingClient({ baseUrl: this.#signalingUrl });
    this.#signaling = signaling;
    const credentials = await signaling.joinRoom(cleaned);
    if (this.#closed) throw new Error('Cancelled');
    this.#credentials = credentials;
    await signaling.connect(credentials);
    if (this.#closed) throw new Error('Cancelled');
    return this.openTransport(credentials, new WebRtcTransport({ role: credentials.role, signaling }), signaling);
  }

  /**
   * Attach an already-configured Transport (e.g. InMemoryTransport in unit tests).
   */
  async attachTransportForTest(credentials: RoomCredentials, transport: Transport): Promise<DuelConnectionDetails> {
    this.close(false);
    this.#closed = false;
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
    this.#closed = true;
    const sentLeave = notifyPeer && this.trySend({ type: 'leave', payload: { reason } });
    this.clearPingTimers();
    this.#abortWait?.();
    this.#abortWait = null;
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
