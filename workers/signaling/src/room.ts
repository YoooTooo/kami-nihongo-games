import { DurableObject } from "cloudflare:workers";
import type { Env, ParticipantRecord, SocketAttachment } from "./types.js";

const ROOM_TTL_MS = 10 * 60 * 1_000;
const AUTH_TIMEOUT_MS = 30_000;
const RELAY_TYPES = new Set(["offer", "answer", "ice"]);
type SqlParticipant = ParticipantRecord & Record<string, SqlStorageValue>;

export class SignalingRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS participant (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('host', 'guest')),
        token TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      );
    `);
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method === "POST" && path === "/create") return this.create();
    if (request.method === "POST" && path === "/join") return this.join();
    if (request.method === "GET" && path === "/connect") return this.upgradeWebSocket();
    return this.json({ error: "Not found" }, 404);
  }

  async alarm(): Promise<void> {
    const room = this.getRoom();
    if (room && room.expires_at > Date.now()) {
      await this.ctx.storage.setAlarm(room.expires_at);
      return;
    }
    for (const socket of this.ctx.getWebSockets()) socket.close(4004, "room expired");
    this.ctx.storage.sql.exec("DELETE FROM participant; DELETE FROM room;");
  }

  webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    if (typeof data !== "string") {
      socket.close(4002, "binary messages are unsupported");
      return;
    }
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(data) as Record<string, unknown>;
    } catch {
      socket.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
      return;
    }
    if (!attachment?.authenticated) {
      this.authenticate(socket, message);
      return;
    }
    if (typeof message.type !== "string" || !RELAY_TYPES.has(message.type)) {
      socket.send(JSON.stringify({ type: "error", message: "Unsupported signal type" }));
      return;
    }
    const payload = JSON.stringify(message);
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== socket && peer.readyState === WebSocket.OPEN) peer.send(payload);
    }
  }

  webSocketClose(socket: WebSocket): void {
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    if (attachment?.authenticated) this.broadcast({ type: "peer-left", participantId: attachment.participantId }, socket);
  }

  webSocketError(socket: WebSocket): void {
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    if (attachment?.authenticated) this.broadcast({ type: "peer-left", participantId: attachment.participantId }, socket);
  }

  private async create(): Promise<Response> {
    if (this.getRoom()) return this.json({ error: "Room already exists" }, 409);
    const now = Date.now();
    const code = this.ctx.id.name ?? "UNKNOWN";
    const participant = this.createParticipant("host", now);
    this.ctx.storage.sql.exec("INSERT INTO room (id, code, created_at, expires_at) VALUES (1, ?, ?, ?)", code, now, now + ROOM_TTL_MS);
    await this.ctx.storage.setAlarm(now + ROOM_TTL_MS);
    return this.credentials(code, participant, now + ROOM_TTL_MS, 201);
  }

  private join(): Response {
    const room = this.getRoom();
    if (!room) return this.json({ error: "Room not found" }, 404);
    if (room.expires_at <= Date.now()) return this.json({ error: "Room expired" }, 410);
    const existing = this.ctx.storage.sql.exec<SqlParticipant>("SELECT id, role, token FROM participant WHERE role = 'guest'").toArray()[0];
    if (existing) {
      const activeGuestSocket = this.ctx.getWebSockets().some((candidate) => {
        const attachment = candidate.deserializeAttachment() as SocketAttachment | null;
        return attachment?.authenticated && attachment.role === "guest" && candidate.readyState === WebSocket.OPEN;
      });
      if (activeGuestSocket) return this.json({ error: "Room is full" }, 409);
      // Recover stale guest slot when a previous guest disconnected or retried before connecting.
      this.ctx.storage.sql.exec("DELETE FROM participant WHERE role = 'guest'");
    }
    return this.credentials(room.code, this.createParticipant("guest", Date.now()), room.expires_at, 201);
  }

  private upgradeWebSocket(): Response {
    const room = this.getRoom();
    if (!room || room.expires_at <= Date.now()) return this.json({ error: "Room not found or expired" }, 404);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, ["unauthenticated"]);
    server.serializeAttachment({ authenticated: false, connectedAt: Date.now(), authDeadline: Date.now() + AUTH_TIMEOUT_MS });
    return new Response(null, { status: 101, webSocket: client });
  }

  private authenticate(socket: WebSocket, message: Record<string, unknown>): void {
    const pending = socket.deserializeAttachment() as { authDeadline?: number } | null;
    if (pending?.authDeadline !== undefined && Date.now() > pending.authDeadline) {
      socket.close(4008, "authentication timeout");
      return;
    }
    if (message.type !== "authenticate" || typeof message.participantId !== "string" || typeof message.token !== "string") {
      socket.close(4003, "authentication required");
      return;
    }
    const participant = this.ctx.storage.sql.exec<SqlParticipant>(
      "SELECT id, role, token FROM participant WHERE id = ? AND token = ?",
      message.participantId,
      message.token,
    ).toArray()[0];
    if (!participant) {
      socket.close(4003, "invalid credentials");
      return;
    }
    const existing = this.ctx.getWebSockets().find((candidate) => {
      const candidateAttachment = candidate.deserializeAttachment() as SocketAttachment | null;
      return candidate !== socket && candidateAttachment?.role === participant.role && candidate.readyState === WebSocket.OPEN;
    });
    if (existing) existing.close(4005, "replaced by a new connection");
    const attachment: SocketAttachment = { participantId: participant.id, role: participant.role, authenticated: true };
    socket.serializeAttachment(attachment);
    socket.send(JSON.stringify({ type: "authenticated", role: participant.role }));
    for (const peer of this.ctx.getWebSockets()) {
      if (peer === socket || peer.readyState !== WebSocket.OPEN) continue;
      const peerAttachment = peer.deserializeAttachment() as SocketAttachment | null;
      if (peerAttachment?.authenticated) {
        socket.send(JSON.stringify({ type: "peer-ready", participantId: peerAttachment.participantId, role: peerAttachment.role }));
      }
    }
    this.broadcast({ type: "peer-ready", participantId: participant.id, role: participant.role }, socket);
  }

  private createParticipant(role: "host" | "guest", now: number): ParticipantRecord {
    const participant = { id: crypto.randomUUID(), role, token: randomToken() };
    this.ctx.storage.sql.exec(
      "INSERT INTO participant (id, role, token, created_at) VALUES (?, ?, ?, ?)",
      participant.id,
      participant.role,
      participant.token,
      now,
    );
    return participant;
  }

  private getRoom(): { code: string; expires_at: number } | null {
    return this.ctx.storage.sql.exec<{ code: string; expires_at: number }>("SELECT code, expires_at FROM room WHERE id = 1").toArray()[0] ?? null;
  }

  private credentials(code: string, participant: ParticipantRecord, expiresAt: number, status: number): Response {
    return this.json({ roomCode: code, participantId: participant.id, token: participant.token, role: participant.role, expiresAt }, status);
  }

  private broadcast(message: unknown, except?: WebSocket): void {
    const data = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      if (socket !== except && attachment?.authenticated && socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  }

  private json(value: unknown, status: number): Response {
    return new Response(JSON.stringify(value), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
