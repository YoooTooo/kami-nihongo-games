export const RENDER_API_VERSION = '2.0.0';
export const CANVAS_W = 1080;
export const CANVAS_H = 1920;
export const TOP_SAFE_Y = 328;
export const BOTTOM_SAFE_Y = 1680;
export const INTERNAL_SUBSTEP_MS = 1000 / 60;

export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 1;
  }
  const text = String(seed ?? '1');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export class DeterministicRng {
  constructor(seed) {
    this.state = hashSeed(seed);
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length) % list.length];
  }
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x) * (1 - x);
}

export function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function clampDuration(value, fallback, min = 0, max = 60000) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(clamp(num, min, max));
}

export function clampStage(value, fallback = 1) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return fallback;
  return clamp(num, 1, 8);
}

export function stepFixed(deltaMs, callback) {
  const safeDelta = clamp(Number(deltaMs) || 0, 0, 1000);
  if (safeDelta <= 0) return;
  let remaining = safeDelta;
  while (remaining > 1e-6) {
    const dt = Math.min(remaining, INTERNAL_SUBSTEP_MS);
    callback(dt);
    remaining -= dt;
  }
}
