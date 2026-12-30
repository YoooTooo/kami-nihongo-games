import { GAME_CONFIG as C } from './config.js';
import type { GameModeId } from './data/types.js';
import type { EngineEvent, EngineSnapshot, FallingObject } from './engine.js';
import { CARD_PIXEL_SCALE, getPixelCardSprite } from './pixelCard.js';

type SpriteSource = HTMLCanvasElement | HTMLImageElement;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'square' | 'star' | 'petal';
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface CatchZoomGlyph {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
}

interface RingBurst {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface MilestoneBanner {
  label: string;
  tier: 'small' | 'multiplier' | 'flashy' | 'special';
  life: number;
  maxLife: number;
}

const AMATERASU_URLS = {
  normal: new URL('../../../asset/charactor/amaterasu/nomal.png', import.meta.url).href,
  super: new URL('../../../asset/charactor/amaterasu/super.png', import.meta.url).href,
};

const BACKGROUND_URLS: Record<GameModeId, string> = {
  hiragana: new URL('../../../asset/background/1.webp', import.meta.url).href,
  katakana: new URL('../../../asset/background/2.webp', import.meta.url).href,
  words: new URL('../../../asset/background/6.webp', import.meta.url).href,
  kanji: new URL('../../../asset/background/8.webp', import.meta.url).href,
};

const JP_TEXTBOOK_FONT =
  '"BR Wakaisho", "BR Wakaisho Kanji", "Klee One", "YuKyokasho", "YuKyokasho Yoko", "UD Digi Kyokasho N-R", "UD Digi Kyokasho NK-R", "Hiragino Mincho ProN", "Yu Mincho", serif';

let fontsPreloadRequested = false;

export function ensureTextbookFontsLoaded(): void {
  if (fontsPreloadRequested || typeof document === 'undefined' || !document.fonts?.load) return;
  fontsPreloadRequested = true;
  void document.fonts.load('500 40px "BR Wakaisho"').catch(() => {});
  void document.fonts.load('500 40px "BR Wakaisho Kanji"').catch(() => {});
  void document.fonts.load('600 40px "Klee One"').catch(() => {});
}

// Amaterasu 14-frame strip indices (0-based)
const FRAMES = {
  stand: 0,
  walk: [1, 2, 3, 4],
  jump: 5,
  hit: 7,
  powerUp: 9,
  joy: 10,
  defeated: 13,
} as const;

const MODE_SKY_FALLBACK: Record<GameModeId, [string, string]> = {
  hiragana: ['#62a8e5', '#d9eef7'],
  katakana: ['#77bce8', '#f6d6df'],
  words: ['#bc7450', '#f0d8a4'],
  kanji: ['#7cc6e8', '#f5e8ba'],
};

function removePaleEdgeBackground(img: HTMLImageElement): SpriteSource {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0);

  try {
    const pic = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = pic.data;
    const total = canvas.width * canvas.height;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! < 255) return canvas; // Already has alpha channel
    }
    const seen = new Uint8Array(total);
    const stack = new Int32Array(total);
    let top = 0;
    const isPale = (idx: number) => {
      const p = idx * 4;
      return (
        (data[p]! > 238 && data[p + 1]! > 238 && data[p + 2]! > 238) ||
        (data[p]! < 35 && data[p + 1]! > 225 && data[p + 2]! > 225)
      );
    };
    const push = (idx: number) => {
      if (idx >= 0 && idx < total && !seen[idx] && isPale(idx)) {
        seen[idx] = 1;
        stack[top++] = idx;
      }
    };
    for (let px = 0; px < canvas.width; px++) {
      push(px);
      push((canvas.height - 1) * canvas.width + px);
    }
    for (let py = 1; py < canvas.height - 1; py++) {
      push(py * canvas.width);
      push(py * canvas.width + canvas.width - 1);
    }
    while (top > 0) {
      const idx = stack[--top]!;
      const px = idx % canvas.width;
      data[idx * 4 + 3] = 0;
      if (px > 0) push(idx - 1);
      if (px < canvas.width - 1) push(idx + 1);
      push(idx - canvas.width);
      push(idx + canvas.width);
    }
    ctx.putImageData(pic, 0, 0);
  } catch {
    return img;
  }
  return canvas;
}

const spriteCache: Partial<Record<'normal' | 'super', SpriteSource>> = {};
const spriteLoading = new Set<'normal' | 'super'>();
const bgCache: Partial<Record<GameModeId, HTMLImageElement>> = {};

export function ensureAmaterasuSprite(form: 'normal' | 'super'): SpriteSource | null {
  if (spriteCache[form]) return spriteCache[form]!;
  if (!spriteLoading.has(form)) {
    spriteLoading.add(form);
    const img = new Image();
    img.onload = () => {
      spriteCache[form] = removePaleEdgeBackground(img);
    };
    img.onerror = () => {
      spriteLoading.delete(form);
    };
    img.src = AMATERASU_URLS[form];
  }
  return null;
}

export function ensureModeBackground(mode: GameModeId): HTMLImageElement | null {
  const existing = bgCache[mode];
  if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
  const img = new Image();
  img.src = BACKGROUND_URLS[mode];
  bgCache[mode] = img;
  return null;
}

/**
 * Draws an Amaterasu frame onto any canvas (used by playfield, title preview, and result card).
 */
export function drawAmaterasuFrame(
  ctx: CanvasRenderingContext2D,
  options: {
    form: 'normal' | 'super';
    frameIndex: number;
    x: number;
    y: number;
    size: number;
    facing: -1 | 1;
    bounceY?: number;
  },
): void {
  const { form, frameIndex, x, y, size, facing, bounceY = 0 } = options;
  const sprite = ensureAmaterasuSprite(form) ?? (form === 'super' ? ensureAmaterasuSprite('normal') : null);

  ctx.save();
  ctx.translate(x, y + bounceY);

  // Ground shadow
  ctx.fillStyle = 'rgba(14, 10, 26, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.43 - bounceY * 0.6, size * 0.28, size * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(facing, 1);

  if (sprite) {
    const fw = 256;
    const fh = 256;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, frameIndex * fw, 0, fw, fh, -size / 2, -size / 2, size, size);
  } else {
    // Crisp pixel-art placeholder character while asset loads
    const s = size * 0.34;
    ctx.fillStyle = form === 'super' ? '#ffd859' : '#2a1d35';
    ctx.fillRect(-s * 0.7, -s * 0.9, s * 1.4, s * 0.85);
    ctx.fillStyle = '#ffdfc4';
    ctx.fillRect(-s * 0.5, -s * 0.6, s, s * 0.55);
    ctx.fillStyle = '#fff5e0';
    ctx.fillRect(-s * 0.55, -s * 0.05, s * 1.1, s * 0.5);
    ctx.fillStyle = '#d9383a';
    ctx.fillRect(-s * 0.65, s * 0.4, s * 1.3, s * 0.72);
    ctx.fillStyle = '#1b1224';
    ctx.fillRect(s * 0.1, -s * 0.4, s * 0.16, s * 0.18);
  }

  ctx.restore();
}

export class GameRenderer {
  private particles: Particle[] = [];
  private popups: FloatingPopup[] = [];
  private catchZooms: CatchZoomGlyph[] = [];
  private rings: RingBurst[] = [];
  private milestoneBanner: MilestoneBanner | null = null;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private damageFlash = 0;
  private feverPulse = 0;
  private animTime = 0;
  private readonly reducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  resetEffects(): void {
    this.particles = [];
    this.popups = [];
    this.catchZooms = [];
    this.rings = [];
    this.milestoneBanner = null;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.damageFlash = 0;
    this.feverPulse = 0;
  }

  handleEvents(events: readonly EngineEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'catch_correct': {
          this.spawnCatchParticles(ev.x, ev.y, ev.combo);
          this.rings.push({
            x: ev.x,
            y: ev.y,
            radius: 18,
            maxRadius: ev.combo >= 10 ? 96 : 68,
            color: ev.combo >= 20 ? '#fff27a' : ev.combo >= 10 ? '#ff9f43' : '#ffc94a',
            life: 0.34,
            maxLife: 0.34,
          });
          this.catchZooms.push({
            x: ev.x,
            y: ev.y,
            text: ev.text,
            life: 0.42,
            maxLife: 0.42,
            color: '#fff9e6',
          });
          this.popups.push({
            x: ev.x,
            y: Math.max(150, ev.y - 34),
            text: `+${ev.points}`,
            ...(ev.multiplier > 1 ? { subtext: `x${ev.multiplier}` } : {}),
            color: ev.combo >= 10 ? '#ffe66d' : '#fff8dc',
            life: 0.72,
            maxLife: 0.72,
            scale: ev.combo >= 10 ? 1.25 : 1.0,
          });
          break;
        }
        case 'combo_milestone': {
          this.milestoneBanner = {
            label: ev.milestone.label,
            tier: ev.milestone.tier,
            life: ev.milestone.tier === 'special' ? 1.55 : 1.25,
            maxLife: ev.milestone.tier === 'special' ? 1.55 : 1.25,
          };
          if (ev.milestone.tier === 'flashy' || ev.milestone.tier === 'special') {
            this.feverPulse = 1;
            this.spawnMilestoneShower(ev.milestone.tier);
          }
          if (ev.milestone.tier === 'special') {
            ensureAmaterasuSprite('super');
          }
          break;
        }
        case 'catch_wrong': {
          this.shakeTimer = 0.28;
          this.shakeIntensity = 9;
          this.damageFlash = 0.45;
          this.spawnDamageParticles(ev.x, ev.y);
          this.popups.push({
            x: ev.x,
            y: Math.max(160, ev.y - 24),
            text: '-1 ♥',
            color: '#ff6b6b',
            life: 0.75,
            maxLife: 0.75,
            scale: 1.15,
          });
          break;
        }
        case 'miss_correct': {
          this.popups.push({
            x: Math.min(C.worldWidth - 74, Math.max(74, ev.x)),
            y: C.groundY - 40,
            text: 'ESCAPED!',
            color: '#ffd185',
            life: 0.75,
            maxLife: 0.75,
            scale: 0.92,
          });
          break;
        }
        case 'wave_cleared': {
          for (const pos of ev.objects) {
            this.spawnClearPuff(pos.x, pos.y);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  updateEffects(dt: number): void {
    this.animTime += dt;
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    if (this.feverPulse > 0) this.feverPulse = Math.max(0, this.feverPulse - dt * 1.2);

    if (this.milestoneBanner) {
      this.milestoneBanner.life -= dt;
      if (this.milestoneBanner.life <= 0) this.milestoneBanner = null;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.shape === 'petal' ? 140 : 420) * dt;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i]!;
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y -= 58 * dt;
    }

    for (let i = this.catchZooms.length - 1; i >= 0; i--) {
      const z = this.catchZooms[i]!;
      z.life -= dt;
      if (z.life <= 0) {
        this.catchZooms.splice(i, 1);
        continue;
      }
      z.y -= 42 * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.radius = 18 + (r.maxRadius - 18) * (1 - (1 - t) * (1 - t));
    }
  }

  render(canvas: HTMLCanvasElement, snapshot: EngineSnapshot): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width));
    const cssH = Math.max(240, Math.round(rect.height));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Map logical world (480 x 640) cleanly to canvas, anchoring ground to bottom
    const scaleX = cssW / C.worldWidth;
    const scaleY = cssH / C.worldHeight;
    const worldScale = Math.min(scaleX, scaleY);
    const offsetX = (cssW - C.worldWidth * worldScale) / 2;
    const offsetY = cssH - C.worldHeight * worldScale;
    const topLogicalY = -offsetY / worldScale;

    // Fill outer backdrop with mode background so there are never black bars
    this.drawBackdrop(ctx, cssW, cssH, snapshot.mode, snapshot.combo);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(worldScale, worldScale);

    // Apply subtle screen shake on damage
    if (this.shakeTimer > 0 && !this.reducedMotion) {
      const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
      const sx = Math.sin(this.animTime * 85) * mag;
      const sy = Math.cos(this.animTime * 72) * mag * 0.5;
      ctx.translate(sx, sy);
    }

    this.drawGroundStrip(ctx, snapshot.combo);
    this.drawFeverAura(ctx, snapshot);
    this.drawFallingObjects(ctx, snapshot.objects, topLogicalY);
    this.drawPlayer(ctx, snapshot);
    this.drawRings(ctx);
    this.drawCatchZooms(ctx);
    this.drawParticles(ctx);
    this.drawPopups(ctx);
    this.drawMilestoneBanner(ctx);
    this.drawCountdown(ctx, snapshot);

    ctx.restore();

    // Damage flash overlay
    if (this.damageFlash > 0) {
      ctx.fillStyle = `rgba(232, 65, 65, ${Math.min(0.4, this.damageFlash * 0.7)})`;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    ctx.restore();
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    mode: GameModeId,
    combo: number,
  ): void {
    const bg = ensureModeBackground(mode);
    if (bg) {
      const imgAspect = bg.naturalWidth / bg.naturalHeight;
      const viewAspect = w / h;
      let drawW = w;
      let drawH = h;
      let dx = 0;
      let dy = 0;
      if (viewAspect > imgAspect) {
        drawH = w / imgAspect;
        dy = (h - drawH) * 0.65;
      } else {
        drawW = h * imgAspect;
        dx = (w - drawW) * 0.5;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bg, dx, dy, drawW, drawH);
    } else {
      const [top, bottom] = MODE_SKY_FALLBACK[mode];
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle dark readability scrim so bright falling tiles pop with crisp contrast
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, 'rgba(18, 14, 34, 0.42)');
    scrim.addColorStop(0.55, 'rgba(18, 14, 34, 0.22)');
    scrim.addColorStop(1, 'rgba(18, 14, 34, 0.52)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Subtle fever tint at 10+ combo
    if (combo >= 10) {
      const pulse = 0.08 + 0.05 * Math.sin(this.animTime * 6);
      const tint = combo >= 20 ? `rgba(255, 218, 88, ${pulse + 0.05})` : `rgba(255, 168, 76, ${pulse})`;
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawGroundStrip(ctx: CanvasRenderingContext2D, combo: number): void {
    const gy = C.groundY;
    // Shrine stone path band
    ctx.fillStyle = '#251c33';
    ctx.fillRect(-40, gy, C.worldWidth + 80, C.worldHeight - gy + 60);

    // 16-bit beveled top curb (outline + highlight + mid + shadow)
    const curbMain = combo >= 20 ? '#ffe066' : combo >= 10 ? '#ffab52' : '#d5b98e';
    const curbHi = combo >= 20 ? '#fff6b3' : combo >= 10 ? '#ffd494' : '#efe0c2';
    const curbShade = combo >= 20 ? '#b88625' : combo >= 10 ? '#b35c2b' : '#8f7254';
    ctx.fillStyle = '#171124';
    ctx.fillRect(-40, gy - 3, C.worldWidth + 80, 3);
    ctx.fillStyle = curbHi;
    ctx.fillRect(-40, gy, C.worldWidth + 80, 3);
    ctx.fillStyle = curbMain;
    ctx.fillRect(-40, gy + 3, C.worldWidth + 80, 3);
    ctx.fillStyle = curbShade;
    ctx.fillRect(-40, gy + 6, C.worldWidth + 80, 3);

    // Beveled pixel cobblestone courses
    const drawStone = (x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = '#1a1326';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#47395c';
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
      ctx.fillStyle = '#62517a';
      ctx.fillRect(x + 3, y + 3, w - 9, 3);
      ctx.fillStyle = '#332745';
      ctx.fillRect(x + 6, y + h - 6, w - 9, 3);
    };
    for (let x = -24; x < C.worldWidth + 48; x += 48) {
      drawStone(x, gy + 12, 45, 18);
      drawStone(x + 24, gy + 33, 45, 18);
    }
  }

  private drawFeverAura(ctx: CanvasRenderingContext2D, snapshot: EngineSnapshot): void {
    if (snapshot.combo < 10) return;
    const isSuper = snapshot.combo >= 20;
    const radius = (isSuper ? 68 : 54) + Math.sin(this.animTime * 9) * 6;
    const grad = ctx.createRadialGradient(
      snapshot.playerX,
      snapshot.playerY,
      10,
      snapshot.playerX,
      snapshot.playerY,
      radius,
    );
    if (isSuper) {
      grad.addColorStop(0, 'rgba(255, 245, 140, 0.65)');
      grad.addColorStop(0.6, 'rgba(255, 198, 66, 0.25)');
      grad.addColorStop(1, 'rgba(255, 198, 66, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 180, 80, 0.45)');
      grad.addColorStop(1, 'rgba(255, 180, 80, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(snapshot.playerX, snapshot.playerY, radius, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting 16-bit pixel stars around Amaterasu
    if (!this.reducedMotion) {
      const starCount = isSuper ? 6 : 4;
      const starColors = isSuper
        ? ['#fff7a8', '#7ce8ff', '#ff9ec7']
        : ['#ffe07d', '#ffab52'];
      for (let i = 0; i < starCount; i++) {
        const angle = this.animTime * (isSuper ? 3.2 : 2.4) + (Math.PI * 2 * i) / starCount;
        const sx = Math.round(snapshot.playerX + Math.cos(angle) * (radius * 0.78));
        const sy = Math.round(snapshot.playerY + Math.sin(angle) * (radius * 0.62) - 4);
        ctx.fillStyle = starColors[i % starColors.length]!;
        ctx.fillRect(sx - 3, sy, 9, 3);
        ctx.fillRect(sx, sy - 3, 3, 9);
      }
    }
  }

  private drawFallingObjects(
    ctx: CanvasRenderingContext2D,
    objects: readonly FallingObject[],
    topLogicalY: number,
  ): void {
    for (const obj of objects) {
      if (obj.y < topLogicalY - obj.height - 24) continue;
      const swayWave = this.reducedMotion ? 0 : Math.sin(this.animTime * 4.2 + obj.swayPhase);
      const swayX = Math.round(swayWave * obj.swayAmp);
      const swayDir: -1 | 0 | 1 =
        this.reducedMotion ? 0 : swayWave > 0.45 ? 1 : swayWave < -0.45 ? -1 : 0;

      const isWide = obj.width > C.objectWidthKana + 10;
      const sprite = getPixelCardSprite(isWide, obj.styleVariant, swayDir);

      // Integer-snapped coordinates + no fractional rotation keep pixel edges razor-sharp
      const centerX = Math.round(obj.x + swayX);
      const centerY = Math.round(obj.y);
      const left = Math.round(centerX - sprite.anchorX);
      const top = Math.round(centerY - sprite.anchorY);

      ctx.save();
      ctx.imageSmoothingEnabled = false;

      // Subtle 16-bit falling breeze ticks drifting above card shoulders
      if (!this.reducedMotion) {
        const drift1 = Math.floor((this.animTime * 10 + obj.swayPhase * 3) % 4) * CARD_PIXEL_SCALE;
        const drift2 = (drift1 + CARD_PIXEL_SCALE * 2) % (CARD_PIXEL_SCALE * 4);
        ctx.fillStyle = 'rgba(255, 250, 232, 0.34)';
        ctx.fillRect(
          left + 2 * CARD_PIXEL_SCALE,
          top - 2 * CARD_PIXEL_SCALE - drift1,
          CARD_PIXEL_SCALE,
          CARD_PIXEL_SCALE * 2,
        );
        ctx.fillRect(
          left + (sprite.bodyArtW - 3) * CARD_PIXEL_SCALE,
          top - 2 * CARD_PIXEL_SCALE - drift2,
          CARD_PIXEL_SCALE,
          CARD_PIXEL_SCALE,
        );
      }

      ctx.drawImage(sprite.canvas, left, top, sprite.drawW, sprite.drawH);

      // Occasional 1-art-px glint on the top-left gold stud (cosmetic, uniform across all cards)
      if (!this.reducedMotion && (this.animTime + obj.swayPhase) % 2.4 < 0.18) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(
          left + 2 * CARD_PIXEL_SCALE,
          top + 3 * CARD_PIXEL_SCALE,
          CARD_PIXEL_SCALE,
          CARD_PIXEL_SCALE,
        );
      }

      // Large, super-legible Japanese character(s) in textbook (Kyokasho / BR Wakaisho) font
      const len = [...obj.text].length;
      let fontSize = len <= 1 ? 39 : len === 2 ? 29 : len === 3 ? 23 : len === 4 ? 20 : 16;
      ctx.font = `500 ${fontSize}px ${JP_TEXTBOOK_FONT}`;
      while (fontSize > 12 && ctx.measureText(obj.text).width > sprite.maxTextWidth) {
        fontSize -= 1;
        ctx.font = `500 ${fontSize}px ${JP_TEXTBOOK_FONT}`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle 1px paper emboss + crisp dark ink keeps kana/kanji maximally readable for learners
      const textY = centerY + 1;
      ctx.fillStyle = sprite.palette.inkShadow;
      ctx.fillText(obj.text, centerX + 1, textY + 1);
      ctx.fillStyle = '#1b1429';
      ctx.fillText(obj.text, centerX, textY);

      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, snapshot: EngineSnapshot): void {
    // Blink slightly during damage invulnerability
    if (snapshot.damageInvulnTimer > 0 && Math.floor(snapshot.damageInvulnTimer * 18) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      this.drawPlayerInner(ctx, snapshot);
      ctx.restore();
      return;
    }
    this.drawPlayerInner(ctx, snapshot);
  }

  private drawPlayerInner(ctx: CanvasRenderingContext2D, snapshot: EngineSnapshot): void {
    let frameIndex: number = FRAMES.stand;
    let bounceY = 0;

    switch (snapshot.playerPose) {
      case 'walk': {
        const idx = Math.floor(snapshot.walkAnimSec * 12) % FRAMES.walk.length;
        frameIndex = FRAMES.walk[idx]!;
        bounceY = -Math.abs(Math.sin(snapshot.walkAnimSec * 12)) * 4;
        break;
      }
      case 'joy':
        frameIndex = FRAMES.joy;
        bounceY = -10;
        break;
      case 'power':
        frameIndex = FRAMES.powerUp;
        bounceY = -8;
        break;
      case 'damage':
        frameIndex = FRAMES.hit;
        bounceY = 2;
        break;
      case 'defeated':
        frameIndex = FRAMES.defeated;
        bounceY = 16;
        break;
      default:
        frameIndex = FRAMES.stand;
        bounceY = Math.sin(this.animTime * 4) * 1.5;
        break;
    }

    drawAmaterasuFrame(ctx, {
      form: snapshot.playerSuperForm ? 'super' : 'normal',
      frameIndex,
      x: snapshot.playerX,
      y: snapshot.playerY,
      size: 112,
      facing: snapshot.playerFacing,
      bounceY,
    });
  }

  private drawRings(ctx: CanvasRenderingContext2D): void {
    const p = CARD_PIXEL_SCALE;
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      const count = 12;
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count;
        const bx = Math.round((r.x + Math.cos(angle) * r.radius) / p) * p;
        const by = Math.round((r.y + Math.sin(angle) * r.radius) / p) * p;
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : r.color;
        if (i % 3 === 0) {
          // 4 cardinal pixel plus-stars
          ctx.fillRect(bx - p, by, p * 3, p);
          ctx.fillRect(bx, by - p, p, p * 3);
        } else {
          ctx.fillRect(bx, by, p * 2, p * 2);
        }
      }
      ctx.restore();
    }
  }

  private drawCatchZooms(ctx: CanvasRenderingContext2D): void {
    for (const z of this.catchZooms) {
      const progress = 1 - z.life / z.maxLife;
      const scale = 1 + progress * 0.75;
      const alpha = Math.max(0, 1 - progress * 1.1);
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.font = `500 42px ${JP_TEXTBOOK_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#1b1429';
      ctx.strokeText(z.text, 0, 0);
      ctx.fillStyle = z.color;
      ctx.fillText(z.text, 0, 0);
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        ctx.translate(p.x, p.y);
        ctx.fillRect(-p.size / 2, -p.size / 6, p.size, p.size / 3);
        ctx.fillRect(-p.size / 6, -p.size / 2, p.size / 3, p.size);
      } else if (p.shape === 'petal') {
        ctx.translate(p.x, p.y);
        ctx.rotate(this.animTime * 4 + p.x * 0.05);
        ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }
  }

  private drawPopups(ctx: CanvasRenderingContext2D): void {
    for (const pop of this.popups) {
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y);
      ctx.scale(pop.scale, pop.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 24px "Courier New", monospace';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#140f24';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      if (pop.subtext) {
        ctx.font = '900 15px "Courier New", monospace';
        ctx.strokeText(pop.subtext, 0, -20);
        ctx.fillStyle = '#ffe066';
        ctx.fillText(pop.subtext, 0, -20);
      }
      ctx.restore();
    }
  }

  private drawMilestoneBanner(ctx: CanvasRenderingContext2D): void {
    const banner = this.milestoneBanner;
    if (!banner) return;
    const t = 1 - banner.life / banner.maxLife;
    const popScale = t < 0.16 ? 0.65 + (t / 0.16) * 0.45 : 1 + Math.sin(t * 14) * 0.03;
    const alpha = banner.life < 0.25 ? banner.life / 0.25 : 1;

    // Positioned cleanly in upper-middle playfield (below HUD/prompt, above falling targets)
    const y = 112;
    const accent =
      banner.tier === 'special'
        ? '#fff27a'
        : banner.tier === 'flashy'
          ? '#ff9f43'
          : banner.tier === 'multiplier'
            ? '#64e3ff'
            : '#ffc94a';

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(C.worldWidth / 2, y);
    ctx.scale(popScale, popScale);

    ctx.font = '900 26px "Courier New", monospace';
    const textW = ctx.measureText(banner.label).width;
    const p = CARD_PIXEL_SCALE;
    const boxW = Math.ceil((textW + 38) / (p * 2)) * (p * 2);
    const boxH = 48;
    const hw = boxW / 2;
    const hh = boxH / 2;

    // Stepped pixel-notched banner plaque (matching the pixel cards)
    ctx.fillStyle = 'rgba(10, 7, 20, 0.55)';
    ctx.fillRect(-hw + p, -hh + p * 2, boxW, boxH - p);
    ctx.fillStyle = '#171526f2';
    ctx.fillRect(-hw + p, -hh, boxW - p * 2, boxH);
    ctx.fillRect(-hw, -hh + p, boxW, boxH - p * 2);

    // Accent pixel border with chamfered corners
    ctx.fillStyle = accent;
    ctx.fillRect(-hw + p, -hh, boxW - p * 2, p);
    ctx.fillRect(-hw + p, hh - p, boxW - p * 2, p);
    ctx.fillRect(-hw, -hh + p, p, boxH - p * 2);
    ctx.fillRect(hw - p, -hh + p, p, boxH - p * 2);
    // Corner pixel studs
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(-hw + p, -hh + p, p, p);
    ctx.fillRect(hw - p * 2, -hh + p, p, p);
    ctx.fillRect(-hw + p, hh - p * 2, p, p);
    ctx.fillRect(hw - p * 2, hh - p * 2, p, p);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.fillText(banner.label, 0, 1);

    ctx.restore();
  }

  private drawCountdown(ctx: CanvasRenderingContext2D, snapshot: EngineSnapshot): void {
    if (snapshot.phase !== 'COUNTDOWN' || !snapshot.countdownLabel) return;
    const isStart = snapshot.countdownLabel === 'START!';
    ctx.save();
    ctx.fillStyle = 'rgba(15, 11, 28, 0.42)';
    ctx.fillRect(0, 0, C.worldWidth, C.worldHeight);

    ctx.translate(C.worldWidth / 2, C.worldHeight * 0.43);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = isStart
      ? '900 66px "Courier New", monospace'
      : '900 96px "Courier New", monospace';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#171526';
    ctx.strokeText(snapshot.countdownLabel, 0, 0);
    ctx.fillStyle = isStart ? '#ffe066' : '#fff7dc';
    ctx.fillText(snapshot.countdownLabel, 0, 0);

    ctx.font = '900 18px "Courier New", monospace';
    ctx.lineWidth = 4;
    ctx.strokeText('MOVE TO CATCH THE ANSWER!', 0, 62);
    ctx.fillStyle = '#ffd166';
    ctx.fillText('MOVE TO CATCH THE ANSWER!', 0, 62);
    ctx.restore();
  }

  private spawnCatchParticles(x: number, y: number, combo: number): void {
    const count = combo >= 20 ? 28 : combo >= 10 ? 22 : combo >= 3 ? 16 : 12;
    const colors =
      combo >= 20
        ? ['#fff48f', '#ff85b3', '#66e3ff', '#ffc94a', '#ffffff']
        : combo >= 10
          ? ['#ffc94a', '#ff7b54', '#fff4cd', '#6ce5ff']
          : ['#ffc94a', '#fff4cd', '#ff8577', '#80ed99'];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 110 + Math.random() * (combo >= 10 ? 230 : 160);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length]!,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
        shape: i % 2 === 0 ? 'star' : 'square',
      });
    }
  }

  private spawnMilestoneShower(tier: 'flashy' | 'special'): void {
    const count = tier === 'special' ? 32 : 18;
    const colors =
      tier === 'special'
        ? ['#fff27a', '#ffb7d5', '#7be3ff', '#ffc94a']
        : ['#ffc94a', '#ff9f43', '#fff4cd'];

    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: 36 + Math.random() * (C.worldWidth - 72),
        y: 120 + Math.random() * 80,
        vx: (Math.random() - 0.5) * 140,
        vy: -80 - Math.random() * 120,
        size: 7 + Math.random() * 5,
        color: colors[i % colors.length]!,
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
        shape: 'petal',
      });
    }
  }

  private spawnDamageParticles(x: number, y: number): void {
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14;
      const speed = 90 + Math.random() * 130;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 5 + Math.random() * 4,
        color: i % 2 === 0 ? '#ff595e' : '#ffca3a',
        life: 0.38 + Math.random() * 0.2,
        maxLife: 0.58,
        shape: 'square',
      });
    }
  }

  private spawnClearPuff(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      const angle = (Math.PI * 2 * i) / 5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * 55,
        vy: Math.sin(angle) * 55 - 20,
        size: 5,
        color: '#fff4cd',
        life: 0.24,
        maxLife: 0.24,
        shape: 'square',
      });
    }
  }
}
