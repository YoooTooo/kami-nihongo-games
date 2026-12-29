import { SignalingRoom } from "./room.js";
import { ShareCardStore } from "./share-card.js";
import type { Env } from "./types.js";

export { SignalingRoom, ShareCardStore };

const ROOM_CODE_ALPHABET = "0123456789";
const ROOM_CODE_LENGTH = 6;
const SHARE_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const DEFAULT_GAME_URL = "https://yoootooo.github.io/kami-nihongo-games/";
const FALLBACK_IMAGE_URL = "https://yoootooo.github.io/kami-nihongo-games/asset/banner/sakuramiya-preview.webp";
const MIN_IMAGE_BYTES = 1_024;
const MAX_IMAGE_BYTES = 1_500_000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Public crawler & share card endpoints (no Origin restriction)
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/robots.txt") {
      return new Response(request.method === "HEAD" ? null : "User-agent: *\nAllow: /s/\n", {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
      });
    }

    const shareImageMatch = url.pathname.match(/^\/s\/([a-z2-9]{10,16})\.(png|jpe?g)$/i);
    if (shareImageMatch && (request.method === "GET" || request.method === "HEAD")) {
      const shareId = shareImageMatch[1]!.toLowerCase();
      const stub = env.SHARE_CARDS.getByName(shareId);
      return stub.fetch(new Request("https://share.internal/image", { method: request.method }));
    }

    const sharePageMatch = url.pathname.match(/^\/s\/([a-z2-9]{10,16})$/i);
    if (sharePageMatch && (request.method === "GET" || request.method === "HEAD")) {
      const shareId = sharePageMatch[1]!.toLowerCase();
      return serveShareCardPage(url.origin, shareId, request.method === "HEAD", env);
    }

    const origin = request.headers.get("origin");
    const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);
    if (request.method === "OPTIONS") {
      return cors ? new Response(null, { status: 204, headers: cors }) : json({ error: "Origin not allowed" }, 403);
    }
    if (origin && !cors) return json({ error: "Origin not allowed" }, 403);

    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true }, 200, cors);

    if (request.method === "POST" && url.pathname === "/v1/share-cards") {
      if (!origin || !cors) return json({ error: "Origin required" }, 403);
      return handleCreateShareCard(request, url.origin, env, cors);
    }

    if (request.method === "POST" && url.pathname === "/v1/rooms") {
      for (let attempt = 0; attempt < 8; attempt++) {
        const roomCode = randomCode(ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET);
        const response = await env.ROOMS.getByName(roomCode).fetch(new Request("https://room.internal/create", { method: "POST" }));
        if (response.status !== 409) return withHeaders(response, cors);
      }
      return json({ error: "Could not allocate a room code" }, 503, cors);
    }

    const match = url.pathname.match(/^\/v1\/rooms\/(\d{6}|[A-Z2-9]{8})\/(join|connect)$/i);
    if (!match) return json({ error: "Not found" }, 404, cors);
    const roomCode = match[1]!.toUpperCase();
    const action = match[2]!.toLowerCase();
    const stub = env.ROOMS.getByName(roomCode);
    if (action === "join" && request.method === "POST") {
      return withHeaders(await stub.fetch(new Request("https://room.internal/join", { method: "POST" })), cors);
    }
    if (action === "connect" && request.method === "GET") {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "WebSocket upgrade required" }, 426, cors);
      }
      return stub.fetch(new Request("https://room.internal/connect", request));
    }
    return json({ error: "Method not allowed" }, 405, cors);
  },
} satisfies ExportedHandler<Env>;

async function handleCreateShareCard(request: Request, publicOrigin: string, env: Env, cors: Headers): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Invalid multipart form data" }, 400, cors);
  }

  const imageEntry = form.get("image");
  if (!imageEntry || typeof imageEntry === "string") {
    return json({ error: "Missing image file" }, 400, cors);
  }

  const bytes = new Uint8Array(await imageEntry.arrayBuffer());
  if (bytes.byteLength < MIN_IMAGE_BYTES || bytes.byteLength > MAX_IMAGE_BYTES) {
    return json({ error: "Image size out of bounds" }, 400, cors);
  }

  const contentType = detectImageType(bytes);
  if (!contentType) {
    return json({ error: "Only PNG or JPEG images are supported" }, 400, cors);
  }

  const title = cleanText(form.get("title"), 140) || "Amaterasu Learning Runner — Kami × Nihongo";
  const description = cleanText(form.get("description"), 240) || "Learn Japanese while playing on Kami × Nihongo!";
  const targetUrl = sanitizeTargetUrl(form.get("targetUrl"));
  const shareId = randomCode(12, SHARE_ID_ALPHABET);
  const ext = contentType === "image/jpeg" ? "jpg" : "png";

  const stub = env.SHARE_CARDS.getByName(shareId);
  const storeRes = await stub.fetch(
    new Request("https://share.internal/store", {
      method: "POST",
      headers: {
        "x-card-content-type": contentType,
        "x-card-title": encodeURIComponent(title),
        "x-card-description": encodeURIComponent(description),
        "x-card-target-url": encodeURIComponent(targetUrl),
      },
      body: bytes,
    }),
  );

  if (!storeRes.ok) {
    return json({ error: "Could not store share card" }, 500, cors);
  }

  return json(
    {
      id: shareId,
      shareUrl: `${publicOrigin}/s/${shareId}`,
      imageUrl: `${publicOrigin}/s/${shareId}.${ext}`,
    },
    201,
    cors,
  );
}

async function serveShareCardPage(publicOrigin: string, shareId: string, headOnly: boolean, env: Env): Promise<Response> {
  const stub = env.SHARE_CARDS.getByName(shareId);
  const metaRes = await stub.fetch(new Request("https://share.internal/meta", { method: "GET" }));

  let title = "Amaterasu Learning Runner — Kami × Nihongo";
  let description = "Learn Japanese kana & vocabulary with Kami × Nihongo!";
  let targetUrl = DEFAULT_GAME_URL;
  let imageUrl = FALLBACK_IMAGE_URL;
  let imageType = "image/webp";

  if (metaRes.ok) {
    const meta = (await metaRes.json()) as {
      contentType: string;
      title: string;
      description: string;
      targetUrl: string;
    };
    const ext = meta.contentType === "image/jpeg" ? "jpg" : "png";
    title = meta.title || title;
    description = meta.description || description;
    targetUrl = sanitizeTargetUrl(meta.targetUrl);
    imageUrl = `${publicOrigin}/s/${shareId}.${ext}`;
    imageType = meta.contentType;
  }

  const pageUrl = `${publicOrigin}/s/${shareId}`;
  const safeTargetJson = JSON.stringify(targetUrl).replace(/<\//g, "<\\/");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kami × Nihongo">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:type" content="${escapeHtml(imageType)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="675">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(title)}">
  <script>window.location.replace(${safeTargetJson});</script>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#17131e;color:#fff4cd;font:700 16px/1.5 system-ui,sans-serif;text-align:center}
    main{max-width:640px;width:100%}
    img{width:100%;height:auto;border:3px solid #fff4cd;border-radius:10px;display:block;margin-bottom:16px}
    a.cta{display:inline-block;padding:12px 24px;background:#ffc94a;color:#241a35;text-decoration:none;border-radius:8px;font-weight:900}
  </style>
</head>
<body>
  <main>
    <a href="${escapeHtml(targetUrl)}"><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" width="1200" height="675"></a>
    <p>${escapeHtml(description)}</p>
    <a class="cta" href="${escapeHtml(targetUrl)}">Play Now →</a>
  </main>
</body>
</html>`;

  return new Response(headOnly ? null : html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

function detectImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

function cleanText(value: FormDataEntryValue | null, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function sanitizeTargetUrl(value: FormDataEntryValue | null): string {
  if (typeof value !== "string") return DEFAULT_GAME_URL;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:") {
      if (parsed.origin === "https://yoootooo.github.io" && parsed.pathname.startsWith("/kami-nihongo-games")) {
        return parsed.toString();
      }
      if (parsed.origin === "https://kamixnihongo.com") {
        return parsed.toString();
      }
    }
  } catch {
    // Fall through to default URL
  }
  return DEFAULT_GAME_URL;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function randomCode(length: number, alphabet: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
}

function corsHeaders(origin: string | null, configured: string): Headers | null {
  if (!origin) return new Headers();
  const allowed = configured.split(",").map((value) => value.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return new Headers({
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "vary": "Origin",
  });
}

function json(value: unknown, status: number, extra?: Headers | null): Response {
  const headers = new Headers(extra ?? undefined);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(value), { status, headers });
}

function withHeaders(response: Response, extra: Headers | null): Response {
  if (!extra) return response;
  const copy = new Response(response.body, response);
  extra.forEach((value, key) => copy.headers.set(key, value));
  return copy;
}
