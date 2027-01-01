import catalog from '../../../asset/charactor/motions.json';
import { GAME_CONFIG } from './config.js';

export type FighterMotion = 'battle-ready' | 'attack' | 'critical' | 'clash' | 'special' | 'guard' | 'dodge';
export type FighterCharacter = 'amaterasu' | 'zora';
type Frame = { x: number; y: number; w: number; h: number; originX: number; originY: number };
type Clip = { image: string; frames: Frame[] };
type Catalog = { characters: Record<string, Record<string, Clip>> };

const motionCatalog = catalog as Catalog;
const imageUrls: Record<string, string> = {
  'amaterasu/battle-ready': new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
  'amaterasu/uppercut': new URL('../../../asset/charactor/amaterasu/motions/uppercut.webp', import.meta.url).href,
  'amaterasu/guard': new URL('../../../asset/charactor/amaterasu/motions/guard.webp', import.meta.url).href,
  'amaterasu/god-speed': new URL('../../../asset/charactor/amaterasu/motions/god-speed.webp', import.meta.url).href,
  'amaterasu/beam-cast': new URL('../../../asset/charactor/amaterasu/motions/beam-cast.webp', import.meta.url).href,
  'amaterasu/beam-effect': new URL('../../../asset/charactor/amaterasu/motions/beam-effect.webp', import.meta.url).href,
  'zora/battle-ready': new URL('../../../asset/charactor/zora/motions/battle-ready.webp', import.meta.url).href,
  'zora/paper-fan-slap-large': new URL('../../../asset/charactor/zora/motions/paper-fan-slap-large.webp', import.meta.url).href,
  'zora/paper-fan-dash': new URL('../../../asset/charactor/zora/motions/paper-fan-dash.webp', import.meta.url).href,
  'zora/fighting-pose': new URL('../../../asset/charactor/zora/motions/fighting-pose.webp', import.meta.url).href,
  'zora/water-shot-large': new URL('../../../asset/charactor/zora/motions/water-shot-large.webp', import.meta.url).href,
  'zora/water-gun-sniper': new URL('../../../asset/charactor/zora/motions/water-gun-sniper.webp', import.meta.url).href,
};

const CORE_DUEL_KEYS = [
  'amaterasu/battle-ready',
  'amaterasu/uppercut',
  'amaterasu/guard',
  'amaterasu/god-speed',
  'zora/battle-ready',
  'zora/paper-fan-slap-large',
  'zora/fighting-pose',
  'zora/paper-fan-dash',
] as const;

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const loadedImageKeys = new Set<string>();
const drawnFrames = new WeakMap<HTMLCanvasElement, number>();

function motionId(character: FighterCharacter, motion: FighterMotion): string {
  if (motion === 'battle-ready') return 'battle-ready';
  if (motion === 'attack' || motion === 'critical' || motion === 'clash') {
    return character === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
  }
  if (motion === 'special') return character === 'amaterasu' ? 'beam-cast' : 'water-gun-sniper';
  if (motion === 'dodge') return character === 'amaterasu' ? 'god-speed' : 'paper-fan-dash';
  return character === 'amaterasu' ? 'guard' : 'fighting-pose';
}

function imageFor(character: FighterCharacter, id: string): Promise<HTMLImageElement> {
  const key = `${character}/${id}`;
  let image = imageCache.get(key);
  if (!image) {
    image = new Promise<HTMLImageElement>((resolve, reject) => {
      const next = new Image();
      next.decoding = 'async';
      next.onload = () => {
        const done = () => {
          loadedImageKeys.add(key);
          resolve(next);
        };
        if (typeof next.decode === 'function') {
          next.decode().then(done, done);
        } else {
          done();
        }
      };
      next.onerror = () => reject(new Error(`Could not load battle motion ${key}`));
      next.src = imageUrls[key]!;
    });
    imageCache.set(key, image);
  }
  return image;
}

// Measure the neutral pose once per strip, excluding weapons and effects.
// A fixed foot anchor preserves crouching and airborne movement.
const registration: Record<string, [number, number, number]> = {
  'amaterasu/battle-ready': [100, 249, 238],
  'zora/battle-ready': [125, 244, 229],
  uppercut: [118, 253, 218],
  guard: [115, 250, 222],
  'god-speed': [115, 233, 195],
  'beam-cast': [115, 236, 221],
  'paper-fan-slap-large': [130, 247, 231],
  'fighting-pose': [117, 255, 254],
  'paper-fan-dash': [85, 238, 213],
  'water-gun-sniper': [48, 221, 186],
};

export const impactMs = 360;
export const clashImpactMs = 210;
const duration = GAME_CONFIG.animationMs.battle;
const clashDuration = 520;

export function prepareDuel(): void {
  for (const key of CORE_DUEL_KEYS) {
    const [actor, id] = key.split('/');
    void imageFor(actor as FighterCharacter, id!).catch(() => imageCache.delete(key));
  }
}

export async function preloadDuelAssets(
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  const total = CORE_DUEL_KEYS.length;
  let completed = CORE_DUEL_KEYS.filter((k) => loadedImageKeys.has(k)).length;
  onProgress?.(completed, total);
  if (completed >= total) return;

  await Promise.allSettled(
    CORE_DUEL_KEYS.map((key) => {
      if (loadedImageKeys.has(key)) return Promise.resolve();
      const [actor, id] = key.split('/');
      const withTimeout = new Promise<void>((resolve) => {
        const timer = typeof setTimeout !== 'undefined' ? setTimeout(resolve, 6_000) : null;
        void imageFor(actor as FighterCharacter, id!)
          .catch(() => {
            imageCache.delete(key);
          })
          .finally(() => {
            if (timer !== null) clearTimeout(timer);
            completed = Math.min(total, completed + 1);
            onProgress?.(completed, total);
            resolve();
          });
      });
      return withTimeout;
    }),
  );
}

function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export async function drawFighterMotion(
  canvas: HTMLCanvasElement,
  character: FighterCharacter,
  motion: FighterMotion,
  elapsedMs: number,
  options?: { hitstopMs?: number },
): Promise<void> {
  const isClash = motion === 'clash';
  const activeDuration = isClash ? clashDuration : duration;
  const activeImpact = isClash ? clashImpactMs : impactMs;
  const hitstopMs = options?.hitstopMs ?? 0;

  // Visual-only hitstop freeze right on contact frame (never affects timers or combat state)
  const effectiveElapsed = hitstopMs > 0 && elapsedMs >= activeImpact && elapsedMs < activeImpact + hitstopMs
    ? activeImpact
    : elapsedMs >= activeImpact + hitstopMs
      ? elapsedMs - hitstopMs
      : elapsedMs;

  const idle = motion === 'battle-ready' || effectiveElapsed >= activeDuration;
  const id = motionId(character, idle ? 'battle-ready' : motion);
  const clip = motionCatalog.characters[character]?.[id];
  const source = imageUrls[`${character}/${id}`];
  if (!clip || !source) return;
  const image = await imageFor(character, id);
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const stage = canvas.classList.contains('sprite');
  const facing = character === 'zora' ? -1 : 1;
  const approach = ease(effectiveElapsed / Math.max(1, activeImpact - 45))
    * ease((activeDuration - effectiveElapsed) / Math.max(1, activeDuration - activeImpact - 75));

  if (stage) {
    if (idle) {
      canvas.style.translate = '';
    } else {
      const fighter = canvas.parentElement!;
      const arenaWidth = fighter.parentElement?.clientWidth ?? 0;
      const gap = Math.abs(arenaWidth - 2 * fighter.offsetLeft - fighter.offsetWidth);
      const reach = character === 'amaterasu' ? 174 : 126;
      const travel = motion === 'attack' || motion === 'critical'
        ? Math.max(0, gap - reach * canvas.offsetWidth / 256)
        : motion === 'clash'
          ? Math.max(12, gap * 0.44)
          : motion === 'dodge'
            ? -canvas.offsetWidth * 0.17
            : 0;
      const lead = (motion === 'attack' || motion === 'critical')
        ? (motion === 'critical' ? 18 : 12) * (1 - ease(effectiveElapsed / 300))
        : 0;
      canvas.style.translate = (facing * (travel * approach + lead)) + 'px 0';
    }
  }

  const count = clip.frames.length;
  const contact = (motion === 'attack' || motion === 'critical' || motion === 'clash')
    ? (character === 'amaterasu' ? 7 : 9)
    : Math.floor(count / 2);
  const frameIndex = idle
    ? Math.floor(performance.now() / 160) % count
    : effectiveElapsed < activeImpact
      ? Math.min(count - 1, Math.floor(effectiveElapsed * contact / Math.max(1, activeImpact)))
      : Math.min(
          count - 1,
          contact + Math.floor((effectiveElapsed - activeImpact) * (count - contact) / Math.max(1, activeDuration - activeImpact)),
        );

  const brace = !idle && motion === 'guard' && count === 1;
  if (!brace && drawnFrames.get(canvas) === frameIndex && canvas.dataset.clip === id) return;
  canvas.dataset.clip = id;
  const frame = clip.frames[frameIndex]!;
  const [center, foot, height] = registration[id === 'battle-ready' ? `${character}/${id}` : id]!;
  const scale = 222 / height;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, stage ? canvas.height / 2 + 116 : 244);
  ctx.scale(facing * scale, scale);
  if (brace) ctx.rotate(0.09 * approach);
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, -center, -foot, frame.w, frame.h);
  if (id === 'uppercut' && (frameIndex === 7 || frameIndex === 8)) {
    const fade = ctx.createLinearGradient(0, -foot, 0, 24 - foot);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(1, 'white');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(-center, -foot, frame.w, frame.h);
  }
  ctx.restore();
  drawnFrames.set(canvas, frameIndex);
}

export async function drawBeamEffect(canvas: HTMLCanvasElement, elapsedMs: number): Promise<void> {
  const water = canvas.dataset.source === 'cpu';
  const actor = water ? 'zora' : 'amaterasu';
  const id = water ? 'water-shot-large' : 'beam-effect';
  const clip = motionCatalog.characters[actor]?.[id];
  if (!clip) return;
  const image = await imageFor(actor, id);
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const arena = canvas.parentElement!;
  if (canvas.width !== arena.clientWidth || canvas.height !== arena.clientHeight) {
    canvas.width = arena.clientWidth;
    canvas.height = arena.clientHeight;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (elapsedMs < 200 || elapsedMs >= 780) return;
  const caster = arena.querySelector<HTMLCanvasElement>('.' + canvas.dataset.source + ' .sprite')!;
  const unit = caster.offsetWidth / 256;
  const center = caster.parentElement!.offsetLeft + caster.offsetLeft + caster.offsetWidth / 2;
  const muzzle = center + (water ? -92 : 80) * unit;
  const target = canvas.width - center;
  const length = Math.abs(target - muzzle);
  const y = caster.parentElement!.offsetTop + caster.offsetTop + caster.offsetHeight / 2 - 12 * unit;
  const frame = clip.frames[Math.min(clip.frames.length - 1, Math.floor((elapsedMs - 200) / 45))]!;
  const progress = ease((elapsedMs - 200) / Math.max(1, impactMs - 200));
  const width = water ? length * progress : 20 * unit + Math.max(8 * unit, length * progress);
  const height = water ? Math.min(width / 3, arena.clientHeight * 0.42) : unit * 102;
  if (width <= 0 || height <= 0) return;
  const x = water ? muzzle - width : muzzle - 20 * unit;
  ctx.globalAlpha = ease((780 - elapsedMs) / 220);
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, x, y - height / 2, width, height);
}
