export const ROOM_CODE_NUMERIC_PATTERN = /^\d{6}$/;
export const ROOM_CODE_LEGACY_PATTERN = /^[A-Z2-9]{8}$/;

export function sanitizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("?room=") || trimmed.includes("&room=")) {
    const extracted = parseInviteRoomCode(trimmed);
    if (extracted) return extracted;
  }
  const cleaned = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.slice(0, 8);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_NUMERIC_PATTERN.test(code) || ROOM_CODE_LEGACY_PATTERN.test(code);
}

export function formatRoomCode(code: string): string {
  const cleaned = sanitizeRoomCode(code);
  if (ROOM_CODE_NUMERIC_PATTERN.test(cleaned)) {
    return `${cleaned.slice(0, 3)} ${cleaned.slice(3)}`;
  }
  if (ROOM_CODE_LEGACY_PATTERN.test(cleaned)) {
    return `${cleaned.slice(0, 4)} ${cleaned.slice(4)}`;
  }
  return cleaned;
}

export function parseInviteRoomCode(input?: string): string {
  const source = input ?? (typeof location !== "undefined" ? location.search : "");
  if (!source) return "";
  try {
    let query = source;
    if (/^https?:\/\//i.test(source)) {
      query = new URL(source).search;
    } else if (!source.startsWith("?") && source.includes("?")) {
      query = source.slice(source.indexOf("?"));
    }
    const raw = new URLSearchParams(query).get("room") ?? "";
    const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    return isValidRoomCode(cleaned) ? cleaned : "";
  } catch {
    return "";
  }
}

export function buildInviteUrl(roomCode: string, href?: string): string {
  const base = href ?? (typeof location !== "undefined" ? location.href : "");
  if (!base) return "";
  try {
    const url = new URL(base);
    url.searchParams.set("room", sanitizeRoomCode(roomCode));
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}
