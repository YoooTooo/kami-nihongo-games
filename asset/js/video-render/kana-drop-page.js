import {
  CATCH_Y,
  DEFAULT_SCENARIO,
  GAME_ID,
  KanaDropSimulation,
  PLAYER_GROUND_Y,
  normalizeScenario,
} from '../../../packages/video-render/src/kana-drop.js';
import { clamp, easeOutCubic, smoothstep } from '../../../packages/video-render/src/common.js';
import {
  BOTTOM_SAFE_Y,
  CANVAS_H,
  CANVAS_W,
  JP_FONT,
  STAGE_BACKGROUNDS,
  TOP_SAFE_Y,
  UI_FONT,
  drawBottomSafeZone,
  drawConfetti,
  drawCoverImage,
  drawRoundRect,
  drawSpeedLines,
  drawStrokedText,
  drawStripFrame,
  drawTopSafeZone,
  drawWinnerBanner,
  loadImageMap,
  mountVideoRenderer,
} from './common-page.js';

const CARD_PIXEL_SCALE = 7;

const PIXEL_CARD_PALETTES = [
  {
    outline: '#1a1126', shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#ff907a', frameMid: '#e04b40', frameDark: '#942532',
    goldLight: '#fff5b3', goldMid: '#f0b83a', goldDark: '#a66a1e',
    paperTop: '#fffef5', paperBase: '#fff6db', paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac', paperShade: '#e0ca93', cornerAccent: '#e6786a',
  },
  {
    outline: '#1a1126', shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#84dcf8', frameMid: '#2f8ec4', frameDark: '#1b507d',
    goldLight: '#fff5b3', goldMid: '#f0b83a', goldDark: '#a66a1e',
    paperTop: '#fffef5', paperBase: '#fff6db', paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac', paperShade: '#e0ca93', cornerAccent: '#63b5dc',
  },
  {
    outline: '#1a1126', shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#ffea8a', frameMid: '#e39a22', frameDark: '#995516',
    goldLight: '#fffac9', goldMid: '#f5c747', goldDark: '#a66a1e',
    paperTop: '#fffef5', paperBase: '#fff6db', paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac', paperShade: '#e0ca93', cornerAccent: '#e6ad49',
  },
  {
    outline: '#1a1126', shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#8fe9a0', frameMid: '#3ca360', frameDark: '#1f6142',
    goldLight: '#fff5b3', goldMid: '#f0b83a', goldDark: '#a66a1e',
    paperTop: '#fffef5', paperBase: '#fff6db', paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac', paperShade: '#e0ca93', cornerAccent: '#68c284',
  },
];

const pixelCardCache = new Map();

function px(ctx, x, y, color, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function getPixelCardSprite(wide, variant, swayDir) {
  const normVar = ((variant % PIXEL_CARD_PALETTES.length) + PIXEL_CARD_PALETTES.length) % PIXEL_CARD_PALETTES.length;
  const key = `${wide ? 'w' : 'k'}:${normVar}:${swayDir}`;
  let cached = pixelCardCache.get(key);
  if (cached) return cached;

  const p = PIXEL_CARD_PALETTES[normVar];
  const W = wide ? 33 : 23;
  const H = 24;
  const cx = Math.floor(W / 2);

  const off = document.createElement('canvas');
  off.width = W + 1;
  off.height = H + 1;
  const octx = off.getContext('2d');
  octx.imageSmoothingEnabled = false;

  px(octx, 3, 24, p.shadow, W - 4, 1);
  px(octx, 2, 23, p.shadow, W - 2, 1);
  px(octx, W, 5, p.shadow, 1, 18);

  const dx = swayDir;
  px(octx, cx - 1 + dx, 0, p.outline, 3, 1);
  px(octx, cx - 2 + dx, 1, p.outline, 1, 1);
  px(octx, cx + 2 + dx, 1, p.outline, 1, 1);
  px(octx, cx - 1 + dx, 1, p.goldLight, 1, 1);
  px(octx, cx + dx, 1, p.outline, 1, 1);
  px(octx, cx + 1 + dx, 1, p.goldMid, 1, 1);

  px(octx, 2, 2, p.outline, W - 4, 1);
  px(octx, 1, 3, p.outline, 1, 1);
  px(octx, W - 2, 3, p.outline, 1, 1);
  px(octx, 0, 4, p.outline, 1, 18);
  px(octx, W - 1, 4, p.outline, 1, 18);
  px(octx, 1, 22, p.outline, 1, 1);
  px(octx, W - 2, 22, p.outline, 1, 1);
  px(octx, 2, 23, p.outline, W - 4, 1);

  px(octx, 2, 3, p.frameLight, W - 4, 1);
  px(octx, 2, 3, p.goldLight, 1, 1);
  px(octx, W - 3, 3, p.goldMid, 1, 1);
  px(octx, cx - 1, 3, p.goldLight, 1, 1);
  px(octx, cx, 3, p.goldMid, 1, 1);
  px(octx, cx + 1, 3, p.goldDark, 1, 1);

  px(octx, 1, 4, p.frameMid, W - 2, 1);
  px(octx, 1, 4, p.frameLight, 1, 1);
  px(octx, 3, 4, p.frameLight, 2, 1);
  px(octx, cx, 4, p.goldMid, 1, 1);
  px(octx, W - 2, 4, p.frameDark, 1, 1);

  px(octx, 1, 5, p.frameLight, 1, 4);
  px(octx, 1, 9, p.frameMid, 1, 12);
  px(octx, W - 2, 5, p.frameMid, 1, 4);
  px(octx, W - 2, 9, p.frameDark, 1, 12);

  px(octx, 1, 12, p.frameLight, 1, 2);
  px(octx, W - 2, 12, p.frameMid, 1, 2);

  px(octx, 1, 21, p.frameMid, W - 2, 1);
  px(octx, 2, 21, p.goldMid, 1, 1);
  px(octx, W - 3, 21, p.goldDark, 1, 1);
  px(octx, W - 2, 21, p.frameDark, 1, 1);

  px(octx, 2, 22, p.frameDark, W - 4, 1);
  px(octx, 4, 22, p.frameMid, 3, 1);

  const innerW = W - 4;
  px(octx, 2, 5, p.paperBase, innerW, 16);
  px(octx, 3, 5, p.paperShadowTop, innerW - 2, 1);
  px(octx, 3, 6, p.paperTop, innerW - 2, 1);
  px(octx, 2, 6, p.paperTop, 1, 14);
  px(octx, W - 3, 6, p.paperShade, 1, 14);
  px(octx, 3, 20, p.paperShade, innerW - 2, 1);

  px(octx, 2, 5, p.frameDark, 1, 1);
  px(octx, W - 3, 5, p.frameDark, 1, 1);
  px(octx, 2, 20, p.frameDark, 1, 1);
  px(octx, W - 3, 20, p.frameDark, 1, 1);

  px(octx, 3, 6, p.cornerAccent, 1, 1);
  px(octx, W - 4, 6, p.cornerAccent, 1, 1);
  px(octx, 3, 19, p.cornerAccent, 1, 1);
  px(octx, W - 4, 19, p.cornerAccent, 1, 1);

  cached = {
    canvas: off,
    drawW: off.width * CARD_PIXEL_SCALE,
    drawH: off.height * CARD_PIXEL_SCALE,
    anchorX: (W / 2) * CARD_PIXEL_SCALE,
    anchorY: 13 * CARD_PIXEL_SCALE,
    maxTextWidth: (innerW - 2) * CARD_PIXEL_SCALE,
  };
  pixelCardCache.set(key, cached);
  return cached;
}

async function preloadAssets(scenario) {
  const stageBg = STAGE_BACKGROUNDS[scenario.stage] || STAGE_BACKGROUNDS[2];
  const entries = {
    bg: stageBg,
    'amaterasu/normal': '../../charactor/amaterasu/nomal.png',
    'amaterasu/super': '../../charactor/amaterasu/super.png',
    'zora/uniform': '../../charactor/zora/uniform_walk.png',
    'zora/scooter': '../../charactor/zora/scooter_dash_jump.png',
  };
  const images = await loadImageMap(entries);
  return { images };
}

function drawShrineGround(ctx, state) {
  const groundTop = PLAYER_GROUND_Y - 38;
  // Soft meadow / shrine terrace
  const grad = ctx.createLinearGradient(0, groundTop, 0, BOTTOM_SAFE_Y);
  grad.addColorStop(0, '#a8845c');
  grad.addColorStop(0.16, '#846244');
  grad.addColorStop(0.55, '#593e2e');
  grad.addColorStop(1, '#261a24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, groundTop, CANVAS_W, BOTTOM_SAFE_Y - groundTop);

  // Wooden curb highlight
  ctx.fillStyle = '#e2be8a';
  ctx.fillRect(0, groundTop, CANVAS_W, 8);
  ctx.fillStyle = '#3b2418';
  ctx.fillRect(0, groundTop + 8, CANVAS_W, 5);

  // Stone paving tiles
  ctx.save();
  ctx.strokeStyle = 'rgba(32, 20, 14, 0.34)';
  ctx.lineWidth = 4;
  for (let x = 90; x < CANVAS_W; x += 180) {
    ctx.beginPath();
    ctx.moveTo(x, groundTop + 13);
    ctx.lineTo(x - 36, BOTTOM_SAFE_Y);
    ctx.stroke();
  }
  ctx.restore();

  // Gentle falling sakura petals
  ctx.save();
  const t = state.timeMs / 1000;
  for (let i = 0; i < 18; i += 1) {
    const x = ((i * 127 + t * (40 + (i % 4) * 12) + Math.sin(t * 2 + i) * 28) % (CANVAS_W + 60)) - 30;
    const y = TOP_SAFE_Y + 80 + ((i * 93 + t * (65 + (i % 5) * 18)) % (groundTop - TOP_SAFE_Y - 60));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 1.8 + i);
    ctx.fillStyle = state.fever ? 'rgba(255, 224, 118, 0.72)' : 'rgba(255, 194, 218, 0.62)';
    ctx.fillRect(-6, -4, 12, 8);
    ctx.restore();
  }
  ctx.restore();
}

function drawHud(ctx, state) {
  const hudY = TOP_SAFE_Y + 18;
  drawRoundRect(
    ctx,
    28,
    hudY,
    CANVAS_W - 56,
    92,
    22,
    'rgba(16, 12, 34, 0.84)',
    state.fever ? '#ffd66b' : 'rgba(255, 214, 107, 0.36)',
    state.fever ? 4 : 3,
  );

  // Question progress dots
  const pipStartX = 56;
  const pipY = hudY + 46;
  drawStrokedText(ctx, `Q${Math.min(state.currentQuestionIndex + 1, state.totalQuestions)}/${state.totalQuestions}`, pipStartX, pipY, {
    font: `900 32px ${UI_FONT}`,
    fill: '#ffffff',
    stroke: '#100a24',
    lineWidth: 6,
    align: 'left',
  });
  for (let i = 0; i < state.totalQuestions; i += 1) {
    const pxPos = pipStartX + 122 + i * 34;
    const done = i < state.combo;
    const active = i === state.currentQuestionIndex && state.phase === 'dropping';
    drawRoundRect(
      ctx,
      pxPos,
      pipY - 12,
      24,
      24,
      12,
      done ? '#7cffb2' : active ? '#ffd66b' : 'rgba(255,255,255,0.16)',
      done ? '#ffffff' : active ? '#fff8cc' : 'rgba(255,255,255,0.28)',
      2,
    );
  }

  // Combo & Fever badge in center
  const comboColor = state.fever ? '#ffe566' : state.combo >= 2 ? '#8ef5ff' : '#ffd66b';
  const comboText = state.fever
    ? `${state.combo} COMBO  FEVER!`
    : `${state.combo} COMBO`;
  drawStrokedText(ctx, comboText, CANVAS_W / 2 + 40, pipY, {
    font: `900 36px ${UI_FONT}`,
    fill: comboColor,
    stroke: '#100a24',
    lineWidth: 8,
  });

  // Score on right
  drawStrokedText(ctx, `${state.score}`, CANVAS_W - 56, pipY, {
    font: `900 40px ${UI_FONT}`,
    fill: '#fff4be',
    stroke: '#100a24',
    lineWidth: 7,
    align: 'right',
  });
}

function drawCard(ctx, card) {
  if (!card.visible) return;
  const wide = card.text.length >= 2;
  const sprite = getPixelCardSprite(wide, card.paletteVariant, card.swayDir);
  const left = Math.round(card.x - sprite.anchorX);
  const top = Math.round(card.y - sprite.anchorY);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite.canvas, left, top, sprite.drawW, sprite.drawH);

  // Crisp Japanese textbook serif glyph centered on washi paper
  const fontSize = card.text.length <= 1 ? 82 : card.text.length === 2 ? 64 : 46;
  ctx.font = `700 ${fontSize}px ${JP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5d4a8';
  ctx.fillText(card.text, card.x + 2, card.y + 4, sprite.maxTextWidth);
  ctx.fillStyle = '#1b1228';
  ctx.fillText(card.text, card.x, card.y + 2, sprite.maxTextWidth);
  ctx.restore();
}

function drawPlayer(ctx, state, assets) {
  const isCatchPop = state.catchEffectMs >= 0 && state.catchEffectMs < 520;
  const jumpOffset = isCatchPop ? Math.sin((state.catchEffectMs / 520) * Math.PI) * 72 : 0;

  // Ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(10, 6, 20, 0.48)';
  ctx.beginPath();
  ctx.ellipse(state.playerX, PLAYER_GROUND_Y + 6, 80 - jumpOffset * 0.25, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Golden FEVER aura behind player
  if (state.fever) {
    const pulse = 0.72 + 0.28 * Math.sin(state.timeMs * 0.012);
    const aura = ctx.createRadialGradient(
      state.playerX,
      PLAYER_GROUND_Y - 125 - jumpOffset,
      20,
      state.playerX,
      PLAYER_GROUND_Y - 125 - jumpOffset,
      190 * pulse,
    );
    aura.addColorStop(0, 'rgba(255, 240, 140, 0.65)');
    aura.addColorStop(0.55, 'rgba(255, 184, 66, 0.25)');
    aura.addColorStop(1, 'rgba(255, 184, 66, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(state.playerX, PLAYER_GROUND_Y - 125 - jumpOffset, 190 * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  if (state.character === 'zora') {
    const isScooter = state.fever;
    const img = isScooter ? assets.images['zora/scooter'] : assets.images['zora/uniform'];
    const frames = isScooter ? 12 : 5;
    const idx = isScooter
      ? (Math.floor(state.timeMs / 95) % 5)
      : state.playerMoving
        ? 1 + (Math.floor(state.timeMs / 100) % 4)
        : 0;
    drawStripFrame(ctx, {
      image: img,
      frameCount: frames,
      frameIndex: idx,
      x: state.playerX,
      y: PLAYER_GROUND_Y - jumpOffset,
      height: 300,
      facing: state.playerFacing,
      footRatio: isScooter ? 254 / 256 : 242 / 256,
      glow: state.fever ? '#5ce1ff' : null,
    });
    return;
  }

  const img = state.fever ? assets.images['amaterasu/super'] : assets.images['amaterasu/normal'];
  let frameIndex = 0;
  if (isCatchPop) {
    frameIndex = state.catchEffectMs < 240 ? 5 : 10; // jump -> joy/power-end
  } else if (state.phase === 'finishHold') {
    frameIndex = 10;
  } else if (state.playerMoving) {
    frameIndex = 1 + (Math.floor(state.timeMs / 95) % 4);
  }
  drawStripFrame(ctx, {
    image: img,
    frameCount: 14,
    frameIndex,
    x: state.playerX,
    y: PLAYER_GROUND_Y - jumpOffset,
    height: 310,
    facing: state.playerFacing,
    footRatio: 0.94,
    glow: state.fever ? '#ffd66b' : null,
  });
}

function drawCatchFeedback(ctx, state) {
  if (state.catchEffectMs < 0 || state.catchEffectMs > 850) return;
  const p = clamp(state.catchEffectMs / 850, 0, 1);
  const cx = state.lastCaughtX;
  const cy = CATCH_Y - 10;

  // Expanding golden ring burst
  if (p < 0.65) {
    const rp = p / 0.65;
    ctx.save();
    ctx.strokeStyle = state.fever ? '#ffe866' : '#7cffb2';
    ctx.globalAlpha = 1 - rp;
    ctx.lineWidth = 10 * (1 - rp) + 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 40 + easeOutCubic(rp) * 185, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Pixel sparkle burst
  ctx.save();
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + 0.3;
    const dist = 35 + easeOutCubic(p) * (150 + (i % 3) * 45);
    const sx = cx + Math.cos(ang) * dist;
    const sy = cy + Math.sin(ang) * dist - p * 40;
    ctx.globalAlpha = clamp(1 - p, 0, 1);
    ctx.fillStyle = i % 2 === 0 ? '#fff5a8' : '#7cffb2';
    ctx.fillRect(Math.round(sx - 7), Math.round(sy - 7), 14, 14);
  }
  ctx.restore();

  // Floating caught glyph + score gain
  const floatY = cy - 45 - easeOutCubic(p) * 155;
  ctx.save();
  ctx.globalAlpha = p < 0.72 ? 1 : clamp((1 - p) / 0.28, 0, 1);
  drawStrokedText(ctx, `${state.lastCaughtText}  +${state.lastScoreGain}`, cx, floatY, {
    font: `900 62px ${JP_FONT}`,
    fill: '#fff5a8',
    stroke: '#160d2d',
    lineWidth: 12,
  });
  ctx.restore();
}

function drawMilestoneBanner(ctx, state) {
  if (!state.milestoneLabel || state.milestoneMs <= 0) return;
  const alpha = state.milestoneMs < 240 ? clamp(state.milestoneMs / 240, 0, 1) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  const y = 590;
  drawRoundRect(
    ctx,
    140,
    y - 54,
    CANVAS_W - 280,
    108,
    30,
    state.fever ? 'rgba(42, 16, 62, 0.90)' : 'rgba(14, 24, 52, 0.88)',
    state.fever ? '#ffe46b' : '#5ce1ff',
    6,
  );
  drawStrokedText(ctx, state.milestoneLabel, CANVAS_W / 2, y + 2, {
    font: `900 58px ${UI_FONT}`,
    fill: state.fever ? '#fff38c' : '#8ef5ff',
    stroke: '#140a28',
    lineWidth: 12,
    maxWidth: CANVAS_W - 330,
  });
  ctx.restore();
}

function renderFrame(ctx, state, assets) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Stage background
  drawCoverImage(ctx, assets.images.bg, 0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y);

  // Subtle top vignette & golden fever atmosphere
  const tint = ctx.createLinearGradient(0, TOP_SAFE_Y, 0, BOTTOM_SAFE_Y);
  if (state.fever) {
    tint.addColorStop(0, 'rgba(32, 16, 56, 0.45)');
    tint.addColorStop(0.5, 'rgba(255, 198, 66, 0.16)');
    tint.addColorStop(1, 'rgba(24, 12, 36, 0.42)');
  } else {
    tint.addColorStop(0, 'rgba(14, 12, 34, 0.36)');
    tint.addColorStop(0.5, 'rgba(14, 12, 34, 0.08)');
    tint.addColorStop(1, 'rgba(14, 12, 34, 0.32)');
  }
  ctx.fillStyle = tint;
  ctx.fillRect(0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y);

  if (state.fever) {
    drawSpeedLines(ctx, CANVAS_W / 2, 1180, state.timeMs, 'rgba(255, 224, 110, 0.22)', 20, 220, 760);
  }

  drawShrineGround(ctx, state);

  // Subtle lane drop guides so falling cards read effortlessly
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 245, 210, 0.10)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 14]);
  for (const laneX of [175, 415, 665, 905]) {
    ctx.beginPath();
    ctx.moveTo(laneX, TOP_SAFE_Y + 125);
    ctx.lineTo(laneX, PLAYER_GROUND_Y - 45);
    ctx.stroke();
  }
  ctx.restore();

  // Falling pixel shrine cards
  for (const card of state.cards) {
    drawCard(ctx, card);
  }

  drawPlayer(ctx, state, assets);
  drawCatchFeedback(ctx, state);
  drawMilestoneBanner(ctx, state);

  // Safe zones & HUD
  drawTopSafeZone(ctx);
  drawBottomSafeZone(ctx);
  drawHud(ctx, state);

  if (state.phase === 'finishHold') {
    drawConfetti(ctx, state.phaseTimeMs, '#ffd66b', 42);
    drawWinnerBanner(
      ctx,
      'PERFECT COMBO!',
      `${state.maxCombo} COMBO · ${state.score}`,
      state.phaseTimeMs,
      '#ffd66b',
      690,
    );
  }
}

mountVideoRenderer({
  gameId: GAME_ID,
  canvasId: 'stage',
  defaultScenario: DEFAULT_SCENARIO,
  normalizeScenario,
  createSimulation: (scenario) => new KanaDropSimulation(scenario),
  preloadAssets,
  renderFrame,
});
