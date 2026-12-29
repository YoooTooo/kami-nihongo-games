import {
  ALLY_ACTION_ASSETS,
  ALLY_IDLE_ASSETS,
  BACKGROUND_URLS,
  ENEMY_ASSETS,
  type CharacterSpriteAsset,
  type EnemySpriteAsset,
} from './data/assets.js';
import { getFormDefinition } from './data/characters.js';
import { getEnemyDefinition } from './data/enemies.js';
import type {
  AllyUnitState,
  BattleEvent,
  BattleSnapshot,
  EnemyUnitState,
} from './types.js';

export interface Hitbox {
  readonly id: string;
  readonly side: 'ally' | 'enemy';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface FloatingPopup {
  readonly id: number;
  readonly targetId: string;
  readonly text: string;
  readonly color: string;
  readonly createdAtMs: number;
  readonly durationMs: number;
}

const IMAGE_CACHE = new Map<string, HTMLImageElement | 'loading' | 'error'>();
const FLIPPED_PATCHED_CACHE = new Map<string, HTMLCanvasElement>();

function getFlippedPatchedSprite(
  img: HTMLImageElement,
  asset: EnemySpriteAsset,
): HTMLCanvasElement | null {
  const existing = FLIPPED_PATCHED_CACHE.get(asset.imageUrl);
  if (existing) return existing;
  if (typeof document === 'undefined' || !asset.unmirrorRects || asset.unmirrorRects.length === 0) {
    return null;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w <= 0 || h <= 0) return null;

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return null;

  // Draw full sprite horizontally flipped
  octx.save();
  octx.translate(w, 0);
  octx.scale(-1, 1);
  octx.drawImage(img, 0, 0);
  octx.restore();

  // Paste specified kanji boxes un-mirrored into their mirrored positions
  for (const r of asset.unmirrorRects) {
    const destX = w - (r.x + r.w);
    octx.drawImage(img, r.x, r.y, r.w, r.h, destX, r.y, r.w, r.h);
  }

  FLIPPED_PATCHED_CACHE.set(asset.imageUrl, off);
  return off;
}

function requestImage(url: string): HTMLImageElement | null {
  const cached = IMAGE_CACHE.get(url);
  if (cached && cached !== 'loading' && cached !== 'error') {
    return cached;
  }
  if (cached === 'loading' || cached === 'error') {
    return null;
  }
  if (typeof Image === 'undefined') return null;

  IMAGE_CACHE.set(url, 'loading');
  const img = new Image();
  img.onload = () => {
    IMAGE_CACHE.set(url, img);
  };
  img.onerror = () => {
    IMAGE_CACHE.set(url, 'error');
  };
  img.src = url;
  return null;
}

/**
 * Pure presentation layer for the battlefield canvas.
 * Rendering can drop frames or fail to load images without affecting battle logic.
 */
export class BattlefieldRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private hitboxes: Hitbox[] = [];
  private popups: FloatingPopup[] = [];
  private seenEventIds = new Set<number>();
  private lastSessionId = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;
  }

  getHitboxes(): readonly Hitbox[] {
    return this.hitboxes;
  }

  hitTest(clientX: number, clientY: number): Hitbox | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((clientY - rect.top) / rect.height) * this.canvas.height;
    // Check in reverse order so foreground units get priority.
    for (let i = this.hitboxes.length - 1; i >= 0; i -= 1) {
      const box = this.hitboxes[i]!;
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        return box;
      }
    }
    return null;
  }

  render(snapshot: BattleSnapshot, enemyOnLeft: boolean, nowMs: number): void {
    if (snapshot.sessionId !== this.lastSessionId) {
      this.lastSessionId = snapshot.sessionId;
      this.popups = [];
      this.seenEventIds.clear();
    }

    // Ingest new battle events for floating damage/heal/status popups.
    if (snapshot.activeResolution) {
      for (const ev of snapshot.activeResolution.events) {
        if (!this.seenEventIds.has(ev.id)) {
          this.seenEventIds.add(ev.id);
          this.spawnPopupFromEvent(ev, nowMs);
        }
      }
    }
    this.popups = this.popups.filter((p) => nowMs - p.createdAtMs < p.durationMs);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    this.drawBackground(ctx, w, h, snapshot.backgroundKey, snapshot.waveIndex);

    const enemyAnchors = this.computeEnemyAnchors(snapshot.enemies, w, h, enemyOnLeft);
    const allyAnchors = this.computeAllyAnchors(snapshot.allies, w, h, !enemyOnLeft);

    this.hitboxes = [];

    // Subtle ground ellipses
    ctx.save();
    for (const enemy of snapshot.enemies) {
      const pos = enemyAnchors.get(enemy.instanceId);
      if (!pos) continue;
      ctx.fillStyle = enemy.alive ? 'rgba(10, 6, 20, 0.48)' : 'rgba(10, 6, 20, 0.18)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 8, pos.shadowRx, pos.shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const ally of snapshot.allies) {
      const pos = allyAnchors.get(ally.instanceId);
      if (!pos) continue;
      ctx.fillStyle = ally.alive ? 'rgba(10, 6, 20, 0.45)' : 'rgba(10, 6, 20, 0.18)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 6, 42, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Draw enemies
    for (const enemy of snapshot.enemies) {
      const pos = enemyAnchors.get(enemy.instanceId);
      if (!pos) continue;
      this.drawEnemyUnit(ctx, enemy, pos.x, pos.y, snapshot, enemyOnLeft, nowMs);
    }

    // Draw the front row last so it stays visible when sprites overlap.
    for (const ally of this.formationOrder(snapshot.allies)) {
      const pos = allyAnchors.get(ally.instanceId);
      if (!pos) continue;
      this.drawAllyUnit(ctx, ally, pos.x, pos.y, snapshot, !enemyOnLeft, nowMs);
    }

    // Draw resolution flash / slash / beam effect
    if (snapshot.activeResolution) {
      this.drawActionEffect(ctx, snapshot, enemyAnchors, allyAnchors);
    }

    // Draw floating popups
    this.drawPopups(ctx, enemyAnchors, allyAnchors, nowMs);

    // Wave transition overlay banner on canvas
    if (snapshot.waveTransition) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 8, 22, 0.62)';
      ctx.fillRect(0, h * 0.34, w, h * 0.32);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.34);
      ctx.lineTo(w, h * 0.34);
      ctx.moveTo(0, h * 0.66);
      ctx.lineTo(w, h * 0.66);
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 28px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Wave ${snapshot.waveTransition.clearedWaveNumber} クリア！ 生存味方HP 20% 回復`,
        w / 2,
        h * 0.48,
      );
      ctx.fillStyle = '#f8f5ff';
      ctx.font = 'bold 22px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.fillText(`次：${snapshot.waveTransition.nextWaveTitle}`, w / 2, h * 0.57);
      ctx.restore();
    }
  }

  private drawBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    backgroundKey: string,
    waveIndex: number,
  ): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (waveIndex === 2) {
      grad.addColorStop(0, '#1a0c2e');
      grad.addColorStop(0.55, '#33124c');
      grad.addColorStop(1, '#12081c');
    } else if (waveIndex === 1) {
      grad.addColorStop(0, '#22122d');
      grad.addColorStop(0.55, '#461f38');
      grad.addColorStop(1, '#180c1b');
    } else {
      grad.addColorStop(0, '#182040');
      grad.addColorStop(0.58, '#2b2d56');
      grad.addColorStop(1, '#14152a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const url = BACKGROUND_URLS[backgroundKey];
    if (url) {
      const img = requestImage(url);
      if (img && img.naturalWidth > 0) {
        ctx.save();
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.globalAlpha = 0.72;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    // Ground horizon and dark readability vignette
    const veil = ctx.createLinearGradient(0, 0, 0, h);
    veil.addColorStop(0, 'rgba(12, 8, 24, 0.45)');
    veil.addColorStop(0.52, 'rgba(12, 8, 24, 0.14)');
    veil.addColorStop(1, 'rgba(10, 6, 20, 0.78)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);

    // Subtle battle floor band
    ctx.fillStyle = 'rgba(20, 14, 38, 0.42)';
    ctx.fillRect(0, h * 0.54, w, h * 0.46);
    ctx.strokeStyle = 'rgba(255, 214, 120, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.54);
    ctx.lineTo(w, h * 0.54);
    ctx.stroke();
  }

  private computeEnemyAnchors(
    enemies: readonly EnemyUnitState[],
    w: number,
    h: number,
    onLeft: boolean,
  ): Map<string, { x: number; y: number; shadowRx: number; shadowRy: number }> {
    const map = new Map<string, { x: number; y: number; shadowRx: number; shadowRy: number }>();
    const sideCenterX = onLeft ? w * 0.25 : w * 0.75;
    const count = enemies.length;

    if (count === 1) {
      const e = enemies[0]!;
      map.set(e.instanceId, {
        x: sideCenterX,
        y: h * 0.78,
        shadowRx: 92,
        shadowRy: 22,
      });
      return map;
    }

    const xOffsets = onLeft ? [-128, 12, 136] : [128, -12, -136];
    const yRatios = [0.68, 0.80, 0.72];

    enemies.forEach((enemy, idx) => {
      const def = getEnemyDefinition(enemy.enemyId);
      const isBoss = Boolean(def.isBoss);
      const baseX = sideCenterX + (xOffsets[idx] ?? 0);
      const baseY = h * (yRatios[idx] ?? 0.76);
      map.set(enemy.instanceId, {
        x: isBoss ? (onLeft ? w * 0.16 : w * 0.84) : baseX,
        y: isBoss ? h * 0.78 : baseY,
        shadowRx: isBoss ? 70 : 38,
        shadowRy: isBoss ? 16 : 10,
      });
    });

    return map;
  }

  private formationOrder<T extends { characterId: string }>(allies: readonly T[]): T[] {
    return [
      ...allies.filter(ally => ally.characterId !== 'jelrinne'),
      ...allies.filter(ally => ally.characterId === 'jelrinne'),
    ];
  }

  private computeAllyAnchors(
    allies: readonly AllyUnitState[],
    w: number,
    h: number,
    onLeft: boolean,
  ): Map<string, { x: number; y: number }> {
    const map = new Map<string, { x: number; y: number }>();
    const baseX = onLeft ? w * 0.23 : w * 0.77;
    const staggerX = onLeft ? [-46, 36, -34, 46] : [46, -36, 34, -46];
    const yRatios = [0.58, 0.69, 0.80, 0.91];

    this.formationOrder(allies).forEach((ally, idx) => {
      map.set(ally.instanceId, {
        x: baseX + (staggerX[idx] ?? 0),
        y: h * (yRatios[idx] ?? 0.75),
      });
    });
    return map;
  }

  private drawEnemyUnit(
    ctx: CanvasRenderingContext2D,
    enemy: EnemyUnitState,
    baseX: number,
    baseY: number,
    snapshot: BattleSnapshot,
    onLeft: boolean,
    nowMs: number,
  ): void {
    const def = getEnemyDefinition(enemy.enemyId);
    const asset: EnemySpriteAsset | undefined = ENEMY_ASSETS[def.assetKey];
    const isBoss = Boolean(def.isBoss);
    const isHost = snapshot.questionHostEnemyId === enemy.instanceId;
    const isActing = snapshot.activeResolution?.actorId === enemy.instanceId;
    const isHit = Boolean(
      snapshot.activeResolution?.events.some(
        (ev) => ev.kind === 'damage' && ev.targetId === enemy.instanceId,
      ),
    );
    const isSelectableTarget = this.isEnemyTapActionable(enemy, snapshot);

    // Motion offsets
    let drawX = baseX;
    let drawY = baseY;
    const bob = enemy.alive ? Math.sin(nowMs / 320 + enemy.slot * 1.4) * (isBoss ? 4 : 3) : 0;
    drawY += bob;

    if (isActing && snapshot.activeResolution) {
      const progress = 1 - snapshot.activeResolution.remainingMs / Math.max(1, snapshot.activeResolution.totalMs);
      const lunge = Math.sin(progress * Math.PI) * (def.enemyId === 'roppi_genma' ? 8 : 34);
      drawX += onLeft ? lunge : -lunge;
    }
    if (isHit && snapshot.activeResolution) {
      const shake = Math.sin(nowMs * 0.08) * 7;
      drawX += shake;
    }

    const desiredHeight = isBoss
      ? def.enemyId === 'roppi_genma'
        ? 250
        : 185
      : 108;
    const desiredWidth = desiredHeight;

    // Selection target ring
    if (isSelectableTarget) {
      ctx.save();
      const pulse = 0.65 + 0.35 * Math.sin(nowMs / 180);
      ctx.strokeStyle =
        snapshot.phase === 'TARGET'
          ? `rgba(255, 224, 102, ${pulse})`
          : `rgba(255, 130, 110, ${pulse * 0.7})`;
      ctx.lineWidth = snapshot.phase === 'TARGET' ? 4 : 2.5;
      ctx.beginPath();
      ctx.ellipse(baseX, baseY + 6, isBoss ? 86 : 50, isBoss ? 22 : 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw sprite or placeholder
    ctx.save();
    if (!enemy.alive) {
      ctx.globalAlpha = 0.22;
      ctx.filter = 'grayscale(100%)';
    } else if (isHit) {
      ctx.filter = 'brightness(1.45)';
    }

    const img = asset ? requestImage(asset.imageUrl) : null;
    if (asset && img && img.naturalWidth > 0) {
      const desiredFacing: 'left' | 'right' = onLeft ? 'right' : 'left';
      const shouldFlip =
        !asset.lockOrientation &&
        asset.naturalFacing !== 'front' &&
        asset.naturalFacing !== desiredFacing;

      if (asset.kind === 'strip8') {
        const fw = asset.frameWidth ?? 128;
        const fh = asset.frameHeight ?? 128;
        const frameIdx = !enemy.alive
          ? 6
          : isHit
            ? 4
            : Math.floor((nowMs / 180 + enemy.slot) % 4);
        ctx.translate(drawX, drawY);
        ctx.scale(shouldFlip ? -1 : 1, 1);
        ctx.drawImage(
          img,
          frameIdx * fw,
          0,
          fw,
          fh,
          -desiredWidth / 2,
          -desiredHeight + 10,
          desiredWidth,
          desiredHeight,
        );
      } else {
        const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const drawW = desiredHeight * ratio;
        ctx.translate(drawX, drawY);
        if (shouldFlip && asset.unmirrorRects && asset.unmirrorRects.length > 0) {
          const patched = getFlippedPatchedSprite(img, asset);
          if (patched) {
            ctx.drawImage(patched, -drawW / 2, -desiredHeight + 10, drawW, desiredHeight);
          } else {
            ctx.scale(-1, 1);
            ctx.drawImage(img, -drawW / 2, -desiredHeight + 10, drawW, desiredHeight);
          }
        } else {
          ctx.scale(shouldFlip ? -1 : 1, 1);
          ctx.drawImage(img, -drawW / 2, -desiredHeight + 10, drawW, desiredHeight);
        }
      }
    } else {
      // Clean fallback placeholder rectangle
      this.drawPlaceholderBox(
        ctx,
        drawX,
        drawY,
        isBoss ? 120 : 72,
        isBoss ? 140 : 82,
        def.accentColor,
        enemy.name,
      );
    }
    ctx.restore();

    // Hitbox for clicking/tapping alive enemies
    const hitW = Math.max(96, desiredWidth * 0.9);
    const hitH = Math.max(96, desiredHeight * 0.95);
    this.hitboxes.push({
      id: enemy.instanceId,
      side: 'enemy',
      x: baseX - hitW / 2,
      y: baseY - hitH + 14,
      w: hitW,
      h: hitH,
    });

    // Overhead HUD: Name, Question Host badge, HP/ATB bars, Intent telegraph, Status pills
    if (enemy.alive) {
      this.drawEnemyHud(ctx, enemy, baseX, baseY - desiredHeight + 4, snapshot, isHost, isBoss);
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(20, 14, 34, 0.72)';
      ctx.fillRect(baseX - 36, baseY - 36, 72, 22);
      ctx.fillStyle = '#a59ab8';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('撃破', baseX, baseY - 21);
      ctx.restore();
    }
  }

  private drawEnemyHud(
    ctx: CanvasRenderingContext2D,
    enemy: EnemyUnitState,
    cx: number,
    topY: number,
    _snapshot: BattleSnapshot,
    isHost: boolean,
    isBoss: boolean,
  ): void {
    const def = getEnemyDefinition(enemy.enemyId);
    const showIntent = isBoss;
    const panelW = isBoss ? 184 : 132;
    const panelH = showIntent ? 52 : 38;
    const px = Math.max(8, Math.min(this.canvas.width - panelW - 8, cx - panelW / 2));
    const py = Math.max(8, topY - panelH - 4);

    ctx.save();
    ctx.fillStyle = isHost ? 'rgba(34, 16, 54, 0.88)' : 'rgba(16, 13, 30, 0.78)';
    ctx.strokeStyle = isHost ? '#ffd166' : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = isHost ? 2 : 1;
    this.roundRect(ctx, px, py, panelW, panelH, 7);
    ctx.fill();
    ctx.stroke();

    // Name + Question Host mark
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.textAlign = 'left';
    const phaseTag = def.phaseRules ? ` P${enemy.phase}` : '';
    ctx.fillText(`${enemy.name}${phaseTag}`, px + 7, py + 14);

    if (isHost) {
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('📜出題', px + panelW - 6, py + 14);
    }

    // HP bar
    const barX = px + 7;
    const barW = panelW - 14;
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, py + 19, barW, 7);
    ctx.fillStyle = hpRatio > 0.3 ? '#ff5964' : '#ff2e4c';
    ctx.fillRect(barX, py + 19, barW * hpRatio, 7);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${enemy.hp}/${enemy.maxHp}`, barX + barW, py + 26);

    // ATB bar
    const atbRatio = Math.max(0, Math.min(1, enemy.atb / 100));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(barX, py + 29, barW, 4);
    ctx.fillStyle = enemy.atb >= 100 ? '#ffd166' : '#5ad2f4';
    ctx.fillRect(barX, py + 29, barW * atbRatio, 4);

    if (showIntent) {
      const tauntIcon = enemy.tauntedByAllyId ? '🎯' : '';
      ctx.fillStyle = '#ffd996';
      ctx.font = '10.5px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`次:${tauntIcon}${enemy.nextIntent.actionName}`, barX, py + 46);
    }

    // Compact status pills only when present
    if (enemy.statuses.length > 0 || enemy.tauntedByAllyId) {
      let sx = px;
      const sy = py - 15;
      const pills: { text: string; bg: string }[] = [];
      for (const st of enemy.statuses) {
        if (st.kind === 'atk_up') pills.push({ text: 'ATK↑', bg: '#d94848' });
        if (st.kind === 'def_down') pills.push({ text: 'DEF↓', bg: '#7048e8' });
        if (st.kind === 'slow') pills.push({ text: '遅', bg: '#3b82f6' });
      }
      if (enemy.tauntedByAllyId) {
        pills.push({ text: '挑発', bg: '#b83280' });
      }
      ctx.font = 'bold 9.5px sans-serif';
      for (const p of pills) {
        const tw = ctx.measureText(p.text).width + 8;
        ctx.fillStyle = p.bg;
        this.roundRect(ctx, sx, sy, tw, 13, 4);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.fillText(p.text, sx + 4, sy + 10);
        sx += tw + 3;
      }
    }

    ctx.restore();
  }

  private drawAllyUnit(
    ctx: CanvasRenderingContext2D,
    ally: AllyUnitState,
    baseX: number,
    baseY: number,
    snapshot: BattleSnapshot,
    onLeft: boolean,
    nowMs: number,
  ): void {
    const form = getFormDefinition(ally.formId);
    const isActiveCommand = snapshot.activeActorId === ally.instanceId;
    const isActing = snapshot.activeResolution?.actorId === ally.instanceId;
    const isHit = Boolean(
      snapshot.activeResolution?.events.some(
        (ev) => ev.kind === 'damage' && ev.targetId === ally.instanceId,
      ),
    );
    const isValidTarget =
      snapshot.phase === 'TARGET' &&
      Boolean(snapshot.commandDraft?.validTargetIds.includes(ally.instanceId));

    let drawX = baseX;
    let drawY = baseY;

    if (isActiveCommand && (snapshot.phase === 'COMMAND' || snapshot.phase === 'TARGET')) {
      drawX += onLeft ? 18 : -18;
    }

    if (isActing && snapshot.activeResolution) {
      const progress = 1 - snapshot.activeResolution.remainingMs / Math.max(1, snapshot.activeResolution.totalMs);
      const lunge = Math.sin(progress * Math.PI) * 38;
      drawX += onLeft ? lunge : -lunge;
    }
    if (isHit) {
      drawX += Math.sin(nowMs * 0.09) * 7;
    }

    // Active / Target floor ring
    if (isActiveCommand || isValidTarget) {
      ctx.save();
      const pulse = 0.65 + 0.35 * Math.sin(nowMs / 170);
      ctx.strokeStyle = isValidTarget
        ? `rgba(116, 242, 168, ${pulse})`
        : `rgba(255, 214, 102, ${pulse})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(drawX, baseY + 6, 48, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Pick sprite: action clip during RESOLVING, else idle clip
    let spriteAsset: CharacterSpriteAsset | undefined = ALLY_IDLE_ASSETS[form.assetKey];
    let frameIndex = 0;
    if (isActing && snapshot.activeResolution) {
      const actionAsset = ALLY_ACTION_ASSETS[snapshot.activeResolution.animationKey];
      if (actionAsset && actionAsset.frames.length > 0) {
        spriteAsset = actionAsset;
        const progress =
          1 - snapshot.activeResolution.remainingMs / Math.max(1, snapshot.activeResolution.totalMs);
        frameIndex = Math.min(
          actionAsset.frames.length - 1,
          Math.floor(progress * actionAsset.frames.length),
        );
      }
    } else if (spriteAsset && spriteAsset.frames.length > 1 && ally.alive) {
      frameIndex = Math.floor((nowMs / 160 + ally.slot) % spriteAsset.frames.length);
    }

    const desiredHeight = ally.characterId === 'jelrinne' ? 132 : 112;
    const img = spriteAsset ? requestImage(spriteAsset.imageUrl) : null;

    ctx.save();
    if (!ally.alive) {
      ctx.globalAlpha = 0.32;
      ctx.filter = 'grayscale(100%)';
    } else if (isHit) {
      ctx.filter = 'brightness(1.5)';
    }

    // Transformed form aura
    if (ally.alive && spriteAsset?.auraColor) {
      ctx.save();
      const glow = 0.22 + 0.14 * Math.sin(nowMs / 200);
      ctx.fillStyle = spriteAsset.auraColor;
      ctx.globalAlpha = glow;
      ctx.beginPath();
      ctx.ellipse(drawX, drawY - 46, 36, 52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shadow clone afterimage
    if (ally.alive && ally.shadowClone) {
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 240, 210, 0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(drawX + (onLeft ? -14 : 14), drawY - 48, 30, 48, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (spriteAsset && img && img.naturalWidth > 0 && spriteAsset.frames.length > 0) {
      const frame = spriteAsset.frames[frameIndex] ?? spriteAsset.frames[0]!;
      const scale = desiredHeight / Math.max(1, frame.h);
      const desiredFacing: 'left' | 'right' = onLeft ? 'right' : 'left';
      const shouldFlip = spriteAsset.naturalFacing !== desiredFacing;

      ctx.translate(drawX, drawY);
      if (!ally.alive) {
        ctx.rotate(onLeft ? -0.45 : 0.45);
      }
      ctx.scale(shouldFlip ? -scale : scale, scale);
      ctx.drawImage(
        img,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        -frame.originX,
        -frame.originY,
        frame.w,
        frame.h,
      );
    } else {
      this.drawPlaceholderBox(ctx, drawX, drawY, 64, 86, form.accentColor, form.shortName);
    }
    ctx.restore();

    // Only show a clean floating indicator for the active command unit or KO (names live cleanly in the party dock below)
    if (isActiveCommand && ally.alive) {
      ctx.save();
      const bounce = Math.sin(nowMs / 160) * 3;
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▼', drawX, drawY - desiredHeight + 6 + bounce);
      ctx.restore();
    } else if (!ally.alive) {
      ctx.save();
      ctx.fillStyle = 'rgba(20, 14, 34, 0.8)';
      this.roundRect(ctx, drawX - 22, drawY - 10, 44, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffb3c1';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('KO', drawX, drawY + 2);
      ctx.restore();
    }

    this.hitboxes.push({
      id: ally.instanceId,
      side: 'ally',
      x: drawX - 46,
      y: drawY - desiredHeight + 8,
      w: 92,
      h: desiredHeight + 6,
    });
  }

  private drawActionEffect(
    ctx: CanvasRenderingContext2D,
    snapshot: BattleSnapshot,
    enemyAnchors: Map<string, { x: number; y: number }>,
    allyAnchors: Map<string, { x: number; y: number }>,
  ): void {
    const res = snapshot.activeResolution;
    if (!res) return;
    const progress = 1 - res.remainingMs / Math.max(1, res.totalMs);
    const alpha = Math.sin(progress * Math.PI);
    if (alpha <= 0.02) return;

    const getPos = (id: string) => enemyAnchors.get(id) ?? allyAnchors.get(id);
    const actorPos = getPos(res.actorId);
    if (!actorPos) return;

    ctx.save();
    for (const targetId of res.targetIds) {
      const targetPos = getPos(targetId);
      if (!targetPos) continue;

      if (res.animationKey.includes('beam') || res.animationKey.includes('water') || res.animationKey.includes('mandala')) {
        ctx.strokeStyle = res.animationKey.includes('water')
          ? `rgba(72, 198, 255, ${alpha * 0.9})`
          : res.animationKey.includes('mandala')
            ? `rgba(217, 119, 255, ${alpha * 0.9})`
            : `rgba(255, 224, 102, ${alpha * 0.95})`;
        ctx.lineWidth = 14 * alpha;
        ctx.beginPath();
        ctx.moveTo(actorPos.x, actorPos.y - 52);
        ctx.lineTo(targetPos.x, targetPos.y - 52);
        ctx.stroke();
      }

      // Impact ring at target
      const isHealOrBuff = res.events.some(
        (e) => (e.kind === 'heal' || e.kind === 'revive' || e.kind === 'transform') && e.targetId === targetId,
      );
      ctx.strokeStyle = isHealOrBuff
        ? `rgba(110, 245, 165, ${alpha})`
        : res.actorSide === 'ally'
          ? `rgba(255, 220, 100, ${alpha})`
          : `rgba(255, 86, 106, ${alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y - 48, 18 + progress * 38, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private spawnPopupFromEvent(ev: BattleEvent, nowMs: number): void {
    const targetId = ev.targetId ?? ev.actorId;
    if (!targetId) return;

    let text = '';
    let color = '#ffffff';
    if (ev.kind === 'damage' && ev.value !== undefined) {
      text = `-${ev.value}`;
      color = '#ff6b6b';
    } else if (ev.kind === 'ep_gain' && ev.value !== undefined) {
      text = `+${ev.value} 技pt`;
      color = '#56cfe1';
    } else if (ev.kind === 'heal' && ev.value !== undefined) {
      text = `+${ev.value}`;
      color = '#63e6be';
    } else if (ev.kind === 'revive') {
      text = `蘇生 +${ev.value ?? ''}`;
      color = '#74c0fc';
    } else if (ev.kind === 'transform') {
      text = '覚醒！';
      color = '#ffd43b';
    } else if (ev.kind === 'status') {
      text = ev.label.includes('ATK') ? 'ATK↑' : ev.label.includes('DEF') ? 'DEF↓' : 'スロウ';
      color = '#e599f7';
    } else if (ev.kind === 'taunt') {
      text = '挑発！';
      color = '#f783ac';
    } else if (ev.kind === 'shadow_clone') {
      text = '影分身';
      color = '#66d9e8';
    } else if (ev.kind === 'phase_change') {
      text = 'フェーズ移行！';
      color = '#ffd43b';
    } else {
      return;
    }

    this.popups.push({
      id: ev.id,
      targetId,
      text,
      color,
      createdAtMs: nowMs,
      durationMs: 950,
    });
  }

  private drawPopups(
    ctx: CanvasRenderingContext2D,
    enemyAnchors: Map<string, { x: number; y: number }>,
    allyAnchors: Map<string, { x: number; y: number }>,
    nowMs: number,
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      const anchor = enemyAnchors.get(p.targetId) ?? allyAnchors.get(p.targetId);
      if (!anchor) continue;
      const t = Math.min(1, (nowMs - p.createdAtMs) / p.durationMs);
      const y = anchor.y - 88 - t * 38;
      ctx.globalAlpha = t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1;
      ctx.font = 'bold 24px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10, 6, 20, 0.92)';
      ctx.strokeText(p.text, anchor.x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, anchor.x, y);
    }
    ctx.restore();
  }

  private drawPlaceholderBox(
    ctx: CanvasRenderingContext2D,
    cx: number,
    bottomY: number,
    w: number,
    h: number,
    color: string,
    label: string,
  ): void {
    ctx.save();
    ctx.fillStyle = color;
    this.roundRect(ctx, cx - w / 2, bottomY - h, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#120a20';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, bottomY - h / 2 + 5);
    ctx.restore();
  }

  private isEnemyTapActionable(enemy: EnemyUnitState, snapshot: BattleSnapshot): boolean {
    if (!enemy.alive || snapshot.paused) return false;
    if (snapshot.phase === 'COMMAND') return true;
    if (
      snapshot.phase === 'TARGET' &&
      snapshot.commandDraft?.validTargetIds.includes(enemy.instanceId)
    ) {
      return true;
    }
    return false;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
