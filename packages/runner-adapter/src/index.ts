import {
  buildInviteUrl,
  formatRoomCode,
  isValidRoomCode,
  parseInviteRoomCode,
  renderQrSvg,
  sanitizeRoomCode,
  SignalingClient,
  WebRtcTransport,
  type PlayerRole,
  type RoomCredentials,
} from "@kami-nihongo/multiplayer";

export interface RunnerConnectionDetails {
  roomCode: string;
  role: PlayerRole;
  localPlayer: 1 | 2;
}

export interface RunnerWireMessage<T = unknown> {
  type: string;
  payload: T;
}

export class RunnerMultiplayerBridge extends EventTarget {
  static readonly renderQrSvg = renderQrSvg;
  static readonly sanitizeRoomCode = sanitizeRoomCode;
  static readonly isValidRoomCode = isValidRoomCode;
  static readonly formatRoomCode = formatRoomCode;
  static readonly buildInviteUrl = buildInviteUrl;
  static readonly parseInviteRoomCode = parseInviteRoomCode;

  readonly #signalingUrl: string;
  #signaling: SignalingClient | null = null;
  #transport: WebRtcTransport | null = null;
  #credentials: RoomCredentials | null = null;
  #waitAbort: AbortController | null = null;

  constructor(signalingUrl: string) {
    super();
    this.#signalingUrl = signalingUrl.replace(/\/$/, "");
  }

  get connected(): boolean {
    return this.#transport?.status === "open";
  }

  get details(): RunnerConnectionDetails | null {
    if (!this.#credentials) return null;
    return {
      roomCode: this.#credentials.roomCode,
      role: this.#credentials.role,
      localPlayer: this.#credentials.role === "host" ? 1 : 2,
    };
  }

  async createRoom(onCreated?: (credentials: RoomCredentials) => void): Promise<RunnerConnectionDetails> {
    const signaling = this.createSignaling();
    const abort = new AbortController();
    this.#waitAbort = abort;
    const credentials = await signaling.createRoom();
    if (abort.signal.aborted) throw new Error("Cancelled");
    this.#credentials = credentials;
    onCreated?.(credentials);
    await signaling.waitForPeer(credentials, { signal: abort.signal });
    return this.openDataChannel(credentials, signaling);
  }

  async joinRoom(roomCode: string, onJoined?: (credentials: RoomCredentials) => void): Promise<RunnerConnectionDetails> {
    const cleaned = sanitizeRoomCode(roomCode);
    if (!isValidRoomCode(cleaned)) throw new Error("Invalid room code");
    const signaling = this.createSignaling();
    const abort = new AbortController();
    this.#waitAbort = abort;
    const credentials = await signaling.joinRoom(cleaned);
    if (abort.signal.aborted) throw new Error("Cancelled");
    this.#credentials = credentials;
    onJoined?.(credentials);
    await signaling.waitForPeer(credentials, { signal: abort.signal });
    return this.openDataChannel(credentials, signaling);
  }

  send<T>(type: string, payload: T): void {
    if (!this.#transport || this.#transport.status !== "open") throw new Error("Multiplayer connection is not ready");
    this.#transport.send(JSON.stringify({ type, payload } satisfies RunnerWireMessage<T>));
  }

  onMessage(listener: (message: RunnerWireMessage) => void): () => void {
    const wrapped = (event: Event) => listener((event as CustomEvent<RunnerWireMessage>).detail);
    this.addEventListener("message", wrapped);
    return () => this.removeEventListener("message", wrapped);
  }

  close(): void {
    this.#waitAbort?.abort();
    this.#waitAbort = null;
    this.#transport?.close(1000, "runner left");
    this.#signaling?.close();
    this.#transport = null;
    this.#signaling = null;
    this.#credentials = null;
  }

  private createSignaling(): SignalingClient {
    this.close();
    const signaling = new SignalingClient({ baseUrl: this.#signalingUrl });
    this.#signaling = signaling;
    return signaling;
  }

  private async openDataChannel(credentials: RoomCredentials, signaling: SignalingClient): Promise<RunnerConnectionDetails> {
    const transport = new WebRtcTransport({ role: credentials.role, signaling });
    this.#transport = transport;
    transport.onMessage((data) => {
      try {
        const message = JSON.parse(data) as RunnerWireMessage;
        if (message && typeof message.type === "string") this.dispatchEvent(new CustomEvent("message", { detail: message }));
      } catch {
        // Ignore malformed peer data. The game never trusts it as authoritative state.
      }
    });
    transport.onClose((event) => this.dispatchEvent(new CustomEvent("close", { detail: event })));
    await transport.connect();
    signaling.close();
    const details = this.details;
    if (!details) throw new Error("Missing room credentials");
    this.dispatchEvent(new CustomEvent("connected", { detail: details }));
    return details;
  }
}

declare global {
  interface Window {
    KamiRunnerMultiplayer: typeof RunnerMultiplayerBridge;
    KAMI_SIGNALING_URL?: string;
  }
}

window.KamiRunnerMultiplayer = RunnerMultiplayerBridge;
