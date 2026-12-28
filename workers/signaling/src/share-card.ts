import { DurableObject } from "cloudflare:workers";
import type { Env } from "./types.js";

const SHARE_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

interface StoredCardRow extends Record<string, SqlStorageValue> {
  content_type: string;
  image: ArrayBuffer;
  title: string;
  description: string;
  target_url: string;
  created_at: number;
  expires_at: number;
}

export class ShareCardStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS card (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        content_type TEXT NOT NULL,
        image BLOB NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        target_url TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/store") {
      return this.store(request);
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/meta") {
      return this.readMeta();
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/image") {
      return this.readImage(request.method === "HEAD");
    }
    return new Response("Not found", { status: 404 });
  }

  async alarm(): Promise<void> {
    const row = this.getCardMeta();
    if (row && row.expires_at > Date.now()) {
      await this.ctx.storage.setAlarm(row.expires_at);
      return;
    }
    await this.ctx.storage.deleteAll();
  }

  private async store(request: Request): Promise<Response> {
    const contentType = request.headers.get("x-card-content-type") || "image/png";
    const title = decodeHeader(request.headers.get("x-card-title"), "Amaterasu Learning Runner");
    const description = decodeHeader(request.headers.get("x-card-description"), "Play on Kami × Nihongo!");
    const targetUrl = decodeHeader(request.headers.get("x-card-target-url"), "https://yoootooo.github.io/kami-nihongo-games/");
    const bytes = new Uint8Array(await request.arrayBuffer());
    const now = Date.now();
    const expiresAt = now + SHARE_TTL_MS;

    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO card (id, content_type, image, title, description, target_url, created_at, expires_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
      contentType,
      bytes,
      title,
      description,
      targetUrl,
      now,
      expiresAt,
    );
    await this.ctx.storage.setAlarm(expiresAt);
    return Response.json({ ok: true, expiresAt }, { status: 201 });
  }

  private readMeta(): Response {
    const row = this.getCardMeta();
    if (!row || row.expires_at <= Date.now()) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({
      contentType: row.content_type,
      title: row.title,
      description: row.description,
      targetUrl: row.target_url,
    });
  }

  private readImage(headOnly: boolean): Response {
    const rows = this.ctx.storage.sql
      .exec<Pick<StoredCardRow, "content_type" | "image" | "expires_at">>(
        "SELECT content_type, image, expires_at FROM card WHERE id = 1",
      )
      .toArray();
    const row = rows[0];
    if (!row || row.expires_at <= Date.now()) {
      return new Response("Not found", { status: 404 });
    }
    const bytes = new Uint8Array(row.image);
    return new Response(headOnly ? null : bytes, {
      status: 200,
      headers: {
        "content-type": row.content_type,
        "content-length": String(bytes.byteLength),
        "cache-control": "public, max-age=2592000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  }

  private getCardMeta(): Pick<StoredCardRow, "content_type" | "title" | "description" | "target_url" | "expires_at"> | null {
    const rows = this.ctx.storage.sql
      .exec<Pick<StoredCardRow, "content_type" | "title" | "description" | "target_url" | "expires_at">>(
        "SELECT content_type, title, description, target_url, expires_at FROM card WHERE id = 1",
      )
      .toArray();
    return rows[0] ?? null;
  }
}

function decodeHeader(value: string | null, fallback: string): string {
  if (!value) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return fallback;
  }
}
