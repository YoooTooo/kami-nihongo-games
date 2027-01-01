import {
  DEFAULT_SCENARIO,
  GAME_ID,
  NihongoMaouSimulation,
  normalizeScenario,
} from '../../../packages/video-render/src/nihongo-maou.js';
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
  drawMotionFrame,
  drawRoundRect,
  drawSpeedLines,
  drawStrokedText,
  drawTopSafeZone,
  drawWinnerBanner,
  getMotionFrames,
  loadImageMap,
  loadMotionCatalog,
  mountVideoRenderer,
} from './common-page.js';

const GROUND_Y = 1235;
const BOSS_X = 310;
const BOSS_Y = 1165;

const ROPPI_UNMIRROR_RECTS = [
  { x: 382, y: 130, w: 68, h: 72 },
  { x: 529, y: 424, w: 50, h: 138 },
];

function buildFlippedBossCanvas(img, unmirrorRects) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  octx.save();
  octx.translate(w, 0);
  octx.scale(-1, 1);
  octx.drawImage(img, 0, 0);
  octx.restore();
  for (const r of unmirrorRects) {
    const destX = w - (r.x + r.w);
    octx.drawImage(img, r.x, r.y, r.w, r.h, destX, r.y, r.w, r.h);
  }
  return off;
}

async function preloadAssets(scenario) {
  const catalog = await loadMotionCatalog();
  const stageBg = STAGE_BACKGROUNDS[scenario.stage] || STAGE_BACKGROUNDS[7];
  const entries = {
    bg: stageBg,
    bossRoppi: '../../enemy/boss/many-armed-storyteller.png',
    bossOni: '../../enemy/boss/kishin.png',
    'amaterasu/battle-ready': '../../charactor/amaterasu/motions/battle-ready.webp',
    'amaterasu/beam-cast': '../../charactor/amaterasu/motions/beam-cast.webp',
    'amaterasu/holy-ray': '../../charactor/amaterasu/motions/holy-ray.webp',
    'amaterasu/beam-effect': '../../charactor/amaterasu/motions/beam-effect.webp',
    'zora/battle-ready': '../../charactor/zora/motions/battle-ready.webp',
    'zora/water-gun-sniper': '../../charactor/zora/motions/water-gun-sniper.webp',
    'kaisei-god/battle-ready': '../../charactor/kaisei-god/motions/battle-ready.webp',
    'kaisei-god/hand-signs': '../../charactor/kaisei-god/motions/hand-signs.webp',
  };
  const images = await loadImageMap(entries);
  const flippedRoppi = buildFlippedBossCanvas(images.bossRoppi, ROPPI_UNMIRROR_RECTS);
  const flippedOni = buildFlippedBossCanvas(images.bossOni, []);
  return { catalog, images, flippedRoppi, flippedOni };
}

function drawBossHud(ctx, state) {
  const y = TOP_SAFE_Y + 18;
  const dangerPulse = state.phase === 'enemy_intent' || state.phase === 'thinking';
  const borderCol = dangerPulse
    ? `rgba(255, 76, 102, ${0.55 + 0.35 * Math.sin(state.timeMs * 0.01)})`
    : 'rgba(255, 214, 107, 0.45)';

  drawRoundRect(ctx, 28, y, CANVAS_W - 56, 118, 22, 'rgba(18, 8, 30, 0.88)', borderCol, 4);

  // Boss Name + Danger Intent Tag
  drawStrokedText(ctx, `魔王 ${state.bossName}`, 56, y + 32, {
    font: `900 32px ${JP_FONT}`,
    fill: '#ff90a8',
    stroke: '#12061c',
    lineWidth: 7,
    align: 'left',
  });

  if (!state.bossDefeated) {
    const warnFill = state.phase === 'enemy_intent' ? 'rgba(220, 32, 62, 0.92)' : 'rgba(140, 24, 52, 0.82)';
    drawRoundRect(ctx, 470, y + 12, 554, 42, 14, warnFill, '#ff9aa8', 2);
    drawStrokedText(ctx, `⚠ 予告: ${state.enemyIntentLabel}`, 747, y + 34, {
      font: `900 24px ${UI_FONT}`,
      fill: '#fff5cc',
      stroke: '#180614',
      lineWidth: 5,
      maxWidth: 520,
    });
  } else {
    drawRoundRect(ctx, 590, y + 12, 434, 42, 14, 'rgba(54, 184, 116, 0.86)', '#fff5b0', 2);
    drawStrokedText(ctx, '★ 討伐完了！', 807, y + 34, {
      font: `900 26px ${UI_FONT}`,
      fill: '#ffffff',
      stroke: '#120820',
      lineWidth: 5,
    });
  }

  // Boss HP Bar
  const hpRatio = clamp(state.bossHp / Math.max(1, state.bossMaxHp), 0, 1);
  drawRoundRect(ctx, 56, y + 66, CANVAS_W - 112, 30, 12, 'rgba(255,255,255,0.12)', 'rgba(255, 136, 160, 0.4)', 2);
  if (hpRatio > 0) {
    const grad = ctx.createLinearGradient(56, y + 66, CANVAS_W - 56, y + 66);
    grad.addColorStop(0, '#ff3b5c');
    grad.addColorStop(0.5, '#d946ef');
    grad.addColorStop(1, '#ff784f');
    drawRoundRect(ctx, 59, y + 69, Math.max(14, (CANVAS_W - 118) * hpRatio), 24, 9, grad);
  }
  drawStrokedText(ctx, `HP ${state.bossHp} / ${state.bossMaxHp}`, CANVAS_W / 2, y + 82, {
    font: `900 22px ${UI_FONT}`,
    fill: '#ffffff',
    stroke: '#14061e',
    lineWidth: 5,
  });
}

function drawYomiFloor(ctx, state) {
  const floorTop = GROUND_Y - 70;
  const grad = ctx.createLinearGradient(0, floorTop, 0, BOTTOM_SAFE_Y);
  grad.addColorStop(0, '#3a2a38');
  grad.addColorStop(0.25, '#251a2e');
  grad.addColorStop(1, '#100a1c');
  ctx.fillStyle = grad;
  ctx.fillRect(-40, floorTop, CANVAS_W + 80, BOTTOM_SAFE_Y - floorTop + 40);

  ctx.fillStyle = '#9c7848';
  ctx.fillRect(-40, floorTop, CANVAS_W + 80, 6);

  // Floating spirit embers
  const t = state.timeMs / 1000;
  ctx.save();
  for (let i = 0; i < 24; i += 1) {
    const x = ((i * 97 + Math.sin(t * 2 + i) * 32) % (CANVAS_W - 40)) + 20;
    const y = floorTop + 40 - ((i * 73 + t * (48 + (i % 4) * 18)) % 680);
    const alpha = 0.25 + 0.4 * Math.sin(t * 4.5 + i);
    ctx.fillStyle = state.awakened
      ? `rgba(255, 226, 114, ${alpha})`
      : `rgba(182, 116, 255, ${alpha})`;
    ctx.fillRect(Math.round(x), Math.round(y), 7, 7);
  }
  ctx.restore();
}

function drawBoss(ctx, state, assets) {
  const sprite = state.boss === 'o_oni' ? assets.flippedOni : assets.flippedRoppi;
  const floatY = Math.sin(state.timeMs * 0.0036) * 16;

  let alpha = 1;
  let offsetX = 0;
  let scale = 1;
  if (state.bossDefeated) {
    const dt = state.phase === 'skill_cast'
      ? Math.max(0, state.phaseTimeMs - state.bossDefeatAtMs)
      : 1000;
    const p = clamp(dt / 700, 0, 1);
    alpha = 1 - p;
    scale = 1 + p * 0.22;
  } else if (state.skillHit) {
    const dt = state.phaseTimeMs - state.skillHitAtMs;
    offsetX = Math.sin(dt * 0.16) * 26 * clamp(1 - dt / 800, 0, 1);
  }

  // Ominous crimson/violet charging aura during enemy_intent & thinking
  if (!state.bossDefeated) {
    const auraRadius = state.phase === 'enemy_intent'
      ? 250 + Math.sin(state.timeMs * 0.02) * 35
      : 205 + Math.sin(state.timeMs * 0.008) * 18;
    const aura = ctx.createRadialGradient(BOSS_X, BOSS_Y - 220 + floatY, 30, BOSS_X, BOSS_Y - 220 + floatY, auraRadius);
    aura.addColorStop(0, state.phase === 'enemy_intent' ? 'rgba(255, 62, 108, 0.72)' : 'rgba(176, 68, 255, 0.45)');
    aura.addColorStop(1, 'rgba(90, 16, 130, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(BOSS_X, BOSS_Y - 220 + floatY, auraRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  if (alpha > 0.01) {
    // Shadow
    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.fillStyle = '#070312';
    ctx.beginPath();
    ctx.ellipse(BOSS_X + offsetX, BOSS_Y + 12, 165, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const targetH = state.boss === 'o_oni' ? 500 : 540;
    const drawH = targetH * scale;
    const drawW = (sprite.width / Math.max(1, sprite.height)) * drawH;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sprite,
      BOSS_X + offsetX - drawW / 2,
      BOSS_Y + floatY - drawH,
      drawW,
      drawH,
    );
    ctx.restore();
  }

  // Purification shatter sparks on defeat
  if (state.bossDefeated && state.phase === 'skill_cast') {
    const dt = Math.max(0, state.phaseTimeMs - state.bossDefeatAtMs);
    const p = clamp(dt / 900, 0, 1);
    ctx.save();
    for (let i = 0; i < 24; i += 1) {
      const ang = (i / 24) * Math.PI * 2 + 0.4;
      const dist = 30 + easeOutCubic(p) * (240 + (i % 4) * 60);
      const sx = BOSS_X + Math.cos(ang) * dist;
      const sy = (BOSS_Y - 250) + Math.sin(ang) * dist;
      ctx.globalAlpha = clamp(1 - p, 0, 1);
      ctx.fillStyle = i % 2 === 0 ? '#fff5a8' : '#7cffb2';
      ctx.fillRect(Math.round(sx - 8), Math.round(sy - 8), 16, 16);
    }
    ctx.restore();
  }
}

function drawParty(ctx, state, assets) {
  const casting = state.phase === 'skill_cast' && state.awakened;
  const castElapsed = casting ? Math.max(0, state.phaseTimeMs - state.awakenAtMs) : 0;

  // Back-left support: Kaisei-God
  const kaiseiX = 915;
  const kaiseiY = 1090;
  const kaiseiClip = casting ? 'hand-signs' : 'battle-ready';
  drawMotionFrame(ctx, {
    image: assets.images[`kaisei-god/${kaiseiClip}`],
    frames: getMotionFrames(assets.catalog, 'kaisei-god', kaiseiClip),
    frameIndex: Math.floor((casting ? castElapsed : state.timeMs) / 120),
    x: kaiseiX,
    y: kaiseiY,
    height: 270,
    facing: -1,
    tintGlow: casting ? '#56e8c3' : null,
  });

  // Back-right support: Zora
  const zoraX = 945;
  const zoraY = 1235;
  const zoraClip = casting ? 'water-gun-sniper' : 'battle-ready';
  drawMotionFrame(ctx, {
    image: assets.images[`zora/${zoraClip}`],
    frames: getMotionFrames(assets.catalog, 'zora', zoraClip),
    frameIndex: Math.floor((casting ? castElapsed : state.timeMs) / 115),
    x: zoraX,
    y: zoraY,
    height: 280,
    facing: -1,
    registrationKey: `zora/${zoraClip}`,
    tintGlow: casting ? '#5ce1ff' : null,
  });

  // Front lead hero: Amaterasu (Awakens with golden light pillar!)
  const amaX = 740;
  const amaY = 1195;

  if (state.awakened) {
    const pulse = 0.8 + 0.2 * Math.sin(state.timeMs * 0.02);
    const pillarGrad = ctx.createLinearGradient(amaX - 130, 0, amaX + 130, 0);
    pillarGrad.addColorStop(0, 'rgba(255, 224, 102, 0)');
    pillarGrad.addColorStop(0.5, `rgba(255, 236, 130, ${0.42 * pulse})`);
    pillarGrad.addColorStop(1, 'rgba(255, 224, 102, 0)');
    ctx.fillStyle = pillarGrad;
    ctx.fillRect(amaX - 130, TOP_SAFE_Y + 120, 260, amaY - TOP_SAFE_Y - 100);
  }

  let amaClip = 'battle-ready';
  if (casting) {
    amaClip = state.skillHit ? 'holy-ray' : 'beam-cast';
  }
  const amaFrames = getMotionFrames(assets.catalog, 'amaterasu', amaClip);
  drawMotionFrame(ctx, {
    image: assets.images[`amaterasu/${amaClip}`],
    frames: amaFrames,
    frameIndex: Math.floor((casting ? castElapsed : state.timeMs) / 100),
    x: amaX,
    y: amaY,
    height: 335,
    facing: -1,
    registrationKey: `amaterasu/${amaClip}`,
    tintGlow: state.awakened ? '#ffe566' : null,
  });

  // Massive golden beam blasting right -> left into the Maou!
  if (state.phase === 'skill_cast' && state.skillHit && !state.bossDefeated) {
    const dt = state.phaseTimeMs - state.skillHitAtMs;
    const beamImg = assets.images['amaterasu/beam-effect'];
    const beamFrames = getMotionFrames(assets.catalog, 'amaterasu', 'beam-effect');
    if (beamImg && beamFrames && beamFrames.length > 0) {
      const bf = beamFrames[Math.floor(dt / 55) % beamFrames.length];
      const prog = clamp(dt / 220, 0, 1);
      const beamLen = (amaX - BOSS_X + 60) * prog;
      ctx.save();
      ctx.translate(amaX - 75, amaY - 185);
      ctx.scale(-1, 1);
      ctx.drawImage(beamImg, bf.x, bf.y, bf.w, bf.h, 0, -105, Math.max(40, beamLen), 210);
      ctx.restore();
    }

    // Impact flash & 9999 CRITICAL!! popup
    if (dt < 150) {
      ctx.fillStyle = `rgba(255, 250, 210, ${(1 - dt / 150) * 0.55})`;
      ctx.fillRect(0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y);
    }

    const popP = clamp(dt / 850, 0, 1);
    drawStrokedText(ctx, 'CRITICAL!!', BOSS_X, BOSS_Y - 465 - easeOutCubic(popP) * 55, {
      font: `900 54px ${UI_FONT}`,
      fill: '#fff3a0',
      stroke: '#180828',
      lineWidth: 11,
    });
    drawStrokedText(ctx, `-${state.bossMaxHp}`, BOSS_X, BOSS_Y - 385 - easeOutCubic(popP) * 55, {
      font: `900 104px ${UI_FONT}`,
      fill: '#ffe566',
      stroke: '#180828',
      lineWidth: 16,
    });
  }
}

function drawCommandPanel(ctx, state) {
  const panelY = 1280;
  const panelH = 370;

  drawRoundRect(
    ctx,
    36,
    panelY,
    CANVAS_W - 72,
    panelH,
    28,
    'rgba(16, 10, 34, 0.92)',
    state.awakened ? '#ffe566' : state.phase === 'enemy_intent' ? '#ff5470' : 'rgba(182, 130, 255, 0.55)',
    5,
  );

  // Header row: Prompt kanji + skill countdown bar
  drawStrokedText(ctx, `封印漢字：${state.prompt}`, 74, panelY + 52, {
    font: `900 44px ${JP_FONT}`,
    fill: '#fff4be',
    stroke: '#100820',
    lineWidth: 8,
    align: 'left',
  });

  const remain = state.phase === 'thinking' ? clamp(1 - state.thinkProgress, 0, 1) : 1;
  drawRoundRect(ctx, 510, panelY + 38, 494, 24, 12, 'rgba(255,255,255,0.12)');
  drawRoundRect(
    ctx,
    513,
    panelY + 41,
    Math.max(0, 488 * remain),
    18,
    9,
    state.selectedChoiceId ? '#ffe566' : remain < 0.3 ? '#ff5470' : '#a87bff',
  );

  if (state.phase === 'skill_cast') {
    drawStrokedText(ctx, `★ 覚醒必殺：${state.skillName} ★`, CANVAS_W / 2, panelY + 195, {
      font: `900 58px ${JP_FONT}`,
      fill: '#ffe878',
      stroke: '#180828',
      lineWidth: 12,
      maxWidth: CANVAS_W - 130,
    });
    drawStrokedText(ctx, '天照 覚醒!!', CANVAS_W / 2, panelY + 286, {
      font: `900 42px ${UI_FONT}`,
      fill: '#7cffb2',
      stroke: '#120820',
      lineWidth: 9,
    });
    return;
  }

  // 2-3 RPG reading command buttons
  const count = state.choices.length;
  const gap = 22;
  const totalW = CANVAS_W - 136;
  const btnW = (totalW - gap * (count - 1)) / count;
  const btnY = panelY + 132;
  const btnH = 186;

  for (let i = 0; i < count; i += 1) {
    const c = state.choices[i];
    const bx = 68 + i * (btnW + gap);
    const isSelected = state.selectedChoiceId === c.id;
    const isCursor = !state.selectedChoiceId && state.phase === 'thinking' && state.cursorChoiceId === c.id;

    const fill = isSelected
      ? 'rgba(255, 198, 56, 0.92)'
      : isCursor
        ? 'rgba(156, 98, 255, 0.42)'
        : 'rgba(255, 255, 255, 0.08)';
    const border = isSelected ? '#ffffff' : isCursor ? '#ffe566' : 'rgba(255,255,255,0.24)';

    drawRoundRect(ctx, bx, btnY, btnW, btnH, 24, fill, border, isSelected || isCursor ? 5 : 3);
    drawStrokedText(ctx, c.text, bx + btnW / 2, btnY + btnH / 2 + 2, {
      font: `900 46px ${JP_FONT}`,
      fill: isSelected ? '#1a0c2e' : '#ffffff',
      stroke: isSelected ? '#fff7c2' : '#120824',
      lineWidth: 7,
      maxWidth: btnW - 24,
    });
  }
}

function renderFrame(ctx, state, assets) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  let shakeX = 0;
  let shakeY = 0;
  if (state.phase === 'skill_cast' && state.skillHit && !state.bossDefeated) {
    const dt = state.phaseTimeMs - state.skillHitAtMs;
    const mag = clamp(1 - dt / 700, 0, 1) * 28;
    shakeX = Math.sin(dt * 0.16) * mag;
    shakeY = Math.cos(dt * 0.21) * mag * 0.7;
  } else if (state.phase === 'enemy_intent') {
    shakeX = Math.sin(state.phaseTimeMs * 0.09) * 8;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  drawCoverImage(ctx, assets.images.bg, -40, TOP_SAFE_Y - 24, CANVAS_W + 80, GROUND_Y - TOP_SAFE_Y + 70);
  const darkGlaze = ctx.createLinearGradient(0, TOP_SAFE_Y, 0, GROUND_Y);
  darkGlaze.addColorStop(0, 'rgba(20, 6, 36, 0.54)');
  darkGlaze.addColorStop(1, 'rgba(26, 8, 42, 0.34)');
  ctx.fillStyle = darkGlaze;
  ctx.fillRect(-40, TOP_SAFE_Y - 24, CANVAS_W + 80, GROUND_Y - TOP_SAFE_Y + 70);

  // Red crisis vignette during enemy_intent
  if (state.phase === 'enemy_intent') {
    const pulse = 0.22 + 0.16 * Math.sin(state.phaseTimeMs * 0.016);
    ctx.fillStyle = `rgba(210, 20, 56, ${pulse})`;
    ctx.fillRect(-40, TOP_SAFE_Y - 24, CANVAS_W + 80, BOTTOM_SAFE_Y - TOP_SAFE_Y + 60);
  }

  if (state.awakened && state.phase === 'skill_cast') {
    drawSpeedLines(ctx, 740, 1020, state.timeMs, 'rgba(255, 224, 110, 0.32)', 28, 160, 760);
  }

  drawYomiFloor(ctx, state);
  drawBoss(ctx, state, assets);
  drawParty(ctx, state, assets);

  if (state.phase !== 'finishHold') {
    drawCommandPanel(ctx, state);
  }

  // Danger Warning Banner during enemy_intent
  if (state.phase === 'enemy_intent') {
    const pop = smoothstep(clamp(state.intentProgress * 3.5, 0, 1));
    ctx.save();
    ctx.translate(CANVAS_W / 2, 620);
    ctx.scale(0.86 + 0.14 * pop, 0.86 + 0.14 * pop);
    drawRoundRect(ctx, -430, -76, 860, 152, 26, 'rgba(130, 12, 36, 0.92)', '#ff9aa8', 6);
    drawStrokedText(ctx, '⚠ 魔王の必殺予告!!', 0, -24, {
      font: `900 50px ${UI_FONT}`,
      fill: '#ffe566',
      stroke: '#1c0410',
      lineWidth: 10,
    });
    drawStrokedText(ctx, state.enemyIntentLabel, 0, 34, {
      font: `900 38px ${UI_FONT}`,
      fill: '#ffffff',
      stroke: '#1c0410',
      lineWidth: 8,
      maxWidth: 800,
    });
    ctx.restore();
  }

  ctx.restore();

  drawTopSafeZone(ctx);
  drawBottomSafeZone(ctx);
  drawBossHud(ctx, state);

  if (state.phase === 'finishHold') {
    drawConfetti(ctx, state.phaseTimeMs, '#ffe566', 46);
    drawWinnerBanner(
      ctx,
      'MAOU DEFEATED!',
      `${state.bossName} 撃破!!`,
      state.phaseTimeMs,
      '#ffe566',
      690,
    );
  }
}

mountVideoRenderer({
  gameId: GAME_ID,
  canvasId: 'stage',
  defaultScenario: DEFAULT_SCENARIO,
  normalizeScenario,
  createSimulation: (scenario) => new NihongoMaouSimulation(scenario),
  preloadAssets,
  renderFrame,
});
