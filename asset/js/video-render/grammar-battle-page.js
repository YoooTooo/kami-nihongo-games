import {
  DEFAULT_SCENARIO,
  GAME_ID,
  GrammarBattleSimulation,
  normalizeScenario,
} from '../../../packages/video-render/src/grammar-battle.js';
import { clamp, easeOutCubic, lerp, smoothstep } from '../../../packages/video-render/src/common.js';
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
  drawStripFrame,
  drawTopSafeZone,
  drawWinnerBanner,
  getMotionFrames,
  loadImageMap,
  loadMotionCatalog,
  mountVideoRenderer,
} from './common-page.js';

const ARENA_GROUND_Y = 1140;
const P1_X = 250;
const P2_X = 830;

const FIGHTER_INFO = {
  amaterasu: { label: 'AMATERASU', accent: '#ffd66b' },
  zora: { label: 'ZORA', accent: '#5ce1ff' },
};

async function preloadAssets(scenario) {
  const catalog = await loadMotionCatalog();
  const stageBg = STAGE_BACKGROUNDS[scenario.stage] || STAGE_BACKGROUNDS[2];
  const entries = {
    bg: stageBg,
    'amaterasu/battle-ready': '../../charactor/amaterasu/motions/battle-ready.webp',
    'amaterasu/uppercut': '../../charactor/amaterasu/motions/uppercut.webp',
    'amaterasu/beam-cast': '../../charactor/amaterasu/motions/beam-cast.webp',
    'amaterasu/beam-effect': '../../charactor/amaterasu/motions/beam-effect.webp',
    'amaterasu/strip': '../../charactor/amaterasu/nomal.png',
    'zora/battle-ready': '../../charactor/zora/motions/battle-ready.webp',
    'zora/paper-fan-slap-large': '../../charactor/zora/motions/paper-fan-slap-large.webp',
    'zora/water-gun-sniper': '../../charactor/zora/motions/water-gun-sniper.webp',
    'zora/water-shot-large': '../../charactor/zora/motions/water-shot-large.webp',
    'zora/damage': '../../charactor/zora/uniform_damage.png',
  };
  const images = await loadImageMap(entries);
  return { catalog, images };
}

function drawHud(ctx, state) {
  const y = TOP_SAFE_Y + 18;
  const p1Meta = FIGHTER_INFO[state.fighters[0]];
  const p2Meta = FIGHTER_INFO[state.fighters[1]];

  drawRoundRect(ctx, 28, y, CANVAS_W - 56, 108, 22, 'rgba(13, 10, 30, 0.86)', 'rgba(255, 214, 107, 0.36)', 3);

  // P1 HP & Streak
  drawStrokedText(ctx, p1Meta.label, 52, y + 28, {
    font: `900 28px ${UI_FONT}`,
    fill: p1Meta.accent,
    stroke: '#0c081c',
    lineWidth: 6,
    align: 'left',
  });
  drawBar(ctx, 52, y + 48, 375, 24, state.hp.p1 / state.hp.p1Max, '#7cffb2', false);
  const streakLabel = state.streak > 0 ? `STREAK ×${state.streak}` : 'READY';
  drawStrokedText(ctx, streakLabel, 52, y + 88, {
    font: `900 24px ${UI_FONT}`,
    fill: state.streak >= 2 ? '#ffe566' : '#a8c8ff',
    stroke: '#0c081c',
    lineWidth: 5,
    align: 'left',
  });

  // Round badge in center
  drawRoundRect(ctx, CANVAS_W / 2 - 76, y + 18, 152, 72, 18, 'rgba(255, 214, 107, 0.14)', '#ffd66b', 3);
  drawStrokedText(ctx, `R ${state.roundNumber}/${state.totalRounds}`, CANVAS_W / 2, y + 56, {
    font: `900 36px ${UI_FONT}`,
    fill: '#ffd66b',
    stroke: '#140c2a',
    lineWidth: 7,
  });

  // P2 HP
  drawStrokedText(ctx, p2Meta.label, CANVAS_W - 52, y + 28, {
    font: `900 28px ${UI_FONT}`,
    fill: p2Meta.accent,
    stroke: '#0c081c',
    lineWidth: 6,
    align: 'right',
  });
  drawBar(ctx, CANVAS_W - 52 - 375, y + 48, 375, 24, state.hp.p2 / Math.max(1, state.hp.p2Max), '#ff6b7a', true);
  drawStrokedText(ctx, `HP ${state.hp.p2}/${state.hp.p2Max}`, CANVAS_W - 52, y + 88, {
    font: `900 24px ${UI_FONT}`,
    fill: '#ffc2ca',
    stroke: '#0c081c',
    lineWidth: 5,
    align: 'right',
  });
}

function drawBar(ctx, x, y, w, h, ratio, color, rightAlign) {
  const r = clamp(ratio, 0, 1);
  drawRoundRect(ctx, x, y, w, h, 9, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.24)', 2);
  if (r > 0) {
    const fw = Math.max(12, (w - 6) * r);
    const fx = rightAlign ? x + w - 3 - fw : x + 3;
    drawRoundRect(ctx, fx, y + 3, fw, h - 6, 6, color);
  }
}

function drawBattleDeck(ctx) {
  const grad = ctx.createLinearGradient(0, ARENA_GROUND_Y - 35, 0, BOTTOM_SAFE_Y);
  grad.addColorStop(0, '#443252');
  grad.addColorStop(0.25, '#2b1e38');
  grad.addColorStop(1, '#120d22');
  ctx.fillStyle = grad;
  ctx.fillRect(-40, ARENA_GROUND_Y - 35, CANVAS_W + 80, BOTTOM_SAFE_Y - (ARENA_GROUND_Y - 35) + 40);

  ctx.fillStyle = '#d9a45b';
  ctx.fillRect(-40, ARENA_GROUND_Y - 38, CANVAS_W + 80, 5);
  ctx.fillStyle = '#181028';
  ctx.fillRect(-40, ARENA_GROUND_Y - 33, CANVAS_W + 80, 5);
}

function drawCommandPanel(ctx, state) {
  const round = state.currentRound;
  if (!round) return;

  const panelY = 1210;
  const panelH = 440;
  const isFinalStreak = state.lastWasStreakKo;

  drawRoundRect(
    ctx,
    36,
    panelY,
    CANVAS_W - 72,
    panelH,
    30,
    'rgba(14, 11, 34, 0.92)',
    isFinalStreak ? '#ffe566' : state.selectedChoiceId ? '#7cffb2' : 'rgba(130, 214, 255, 0.55)',
    5,
  );

  // Timer bar at top of command box
  const remain = state.phase === 'thinking' ? clamp(1 - state.thinkProgress, 0, 1) : 1;
  drawRoundRect(ctx, 68, panelY + 24, CANVAS_W - 136, 16, 8, 'rgba(255,255,255,0.12)');
  drawRoundRect(
    ctx,
    70,
    panelY + 26,
    Math.max(0, (CANVAS_W - 140) * remain),
    12,
    6,
    state.selectedChoiceId ? '#7cffb2' : remain < 0.3 ? '#ff6b7a' : '#5ce1ff',
  );

  // Fill-in-the-blank sentence display (fills in the blank once selected!)
  const filledSentence = state.selectedChoiceId
    ? round.sentenceWithBlank.replace(/（\s*）|\(\s*\)|_{2,}/, `【${state.correctText}】`)
    : round.sentenceWithBlank;

  drawStrokedText(ctx, filledSentence, CANVAS_W / 2, panelY + 105, {
    font: `900 50px ${JP_FONT}`,
    fill: state.selectedChoiceId ? '#fff39e' : '#ffffff',
    stroke: '#120a24',
    lineWidth: 10,
    maxWidth: CANVAS_W - 120,
  });

  // 2x2 command choice grid
  const cols = 2;
  const gapX = 24;
  const gapY = 20;
  const gridX = 68;
  const gridY = panelY + 174;
  const btnW = (CANVAS_W - 136 - gapX) / cols;
  const btnH = 112;

  for (let i = 0; i < round.choices.length; i += 1) {
    const c = round.choices[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const bx = gridX + col * (btnW + gapX);
    const by = gridY + row * (btnH + gapY);

    const isSelected = state.selectedChoiceId === c.id;
    const isCursor = !state.selectedChoiceId && state.cursorChoiceId === c.id;

    const fill = isSelected
      ? 'rgba(54, 198, 120, 0.94)'
      : isCursor
        ? 'rgba(255, 200, 70, 0.28)'
        : 'rgba(255, 255, 255, 0.08)';
    const border = isSelected
      ? '#fff7b0'
      : isCursor
        ? '#ffd66b'
        : 'rgba(255, 255, 255, 0.24)';

    drawRoundRect(ctx, bx, by, btnW, btnH, 22, fill, border, isSelected || isCursor ? 5 : 3);

    // Command cursor arrow
    if (isCursor || isSelected) {
      drawStrokedText(ctx, '▶', bx + 36, by + btnH / 2 + 2, {
        font: `900 38px ${UI_FONT}`,
        fill: isSelected ? '#ffffff' : '#ffd66b',
        stroke: '#120a24',
        lineWidth: 6,
      });
    }

    drawStrokedText(ctx, c.text, bx + btnW / 2 + 8, by + btnH / 2 + 2, {
      font: `900 48px ${JP_FONT}`,
      fill: '#ffffff',
      stroke: '#120a24',
      lineWidth: 8,
      maxWidth: btnW - 88,
    });
  }
}

function drawFightersAndEffects(ctx, state, assets) {
  const p1Id = state.fighters[0];
  const p2Id = state.fighters[1];
  const isFinalAttack = state.phase === 'attack' && state.currentQuestionIndex === state.totalRounds - 1;

  let p1X = P1_X;
  let p1Clip = 'battle-ready';
  let p1Frame = Math.floor(state.timeMs / 155);
  let p1Glow = state.streak >= 2 ? '#ffe566' : null;

  let p2X = P2_X;
  let p2Y = ARENA_GROUND_Y;
  let p2Damage = false;
  let p2DamageFrame = 0;
  let p2Alpha = 1;

  if (state.phase === 'attack') {
    const t = state.attackProgress;
    if (isFinalAttack) {
      p1Clip = p1Id === 'amaterasu' ? 'beam-cast' : 'water-gun-sniper';
      const frames = getMotionFrames(assets.catalog, p1Id, p1Clip);
      p1Frame = Math.min((frames?.length ?? 6) - 1, Math.floor(t * (frames?.length ?? 6) * 1.25));
      p1Glow = '#ffe566';
    } else {
      const lunge = t < 0.45 ? smoothstep(t / 0.42) : 1 - smoothstep((t - 0.45) / 0.55);
      p1X = lerp(P1_X, P2_X - 185, lunge);
      p1Clip = p1Id === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
      const frames = getMotionFrames(assets.catalog, p1Id, p1Clip);
      p1Frame = Math.min((frames?.length ?? 8) - 1, Math.floor(t * (frames?.length ?? 8) * 1.1));
    }

    if (state.attackHit) {
      const after = clamp((state.phaseTimeMs - state.attackImpactAtMs) / 700, 0, 1);
      p2Damage = true;
      p2X = P2_X + easeOutCubic(after) * (state.lastWasStreakKo ? 115 : 55);
      p2Y = ARENA_GROUND_Y - Math.sin(after * Math.PI) * (state.lastWasStreakKo ? 70 : 32);
      p2DamageFrame = p2Id === 'zora' ? Math.min(4, Math.floor(after * 5)) : (state.lastWasStreakKo ? 13 : 7);
    }
  } else if (state.phase === 'finishHold') {
    p1X = CANVAS_W / 2 - 60;
    p1Glow = '#ffe566';
    p2X = P2_X + 95;
    p2Damage = true;
    p2DamageFrame = p2Id === 'zora' ? 4 : 13;
    p2Alpha = 0.65;
  }

  // Ground shadows
  ctx.save();
  ctx.fillStyle = 'rgba(10, 6, 22, 0.50)';
  ctx.beginPath();
  ctx.ellipse(p1X, ARENA_GROUND_Y + 6, 86, 20, 0, 0, Math.PI * 2);
  ctx.ellipse(p2X, ARENA_GROUND_Y + 6, 86, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Draw P2 (opponent)
  if (p2Damage) {
    if (p2Id === 'zora') {
      drawStripFrame(ctx, {
        image: assets.images['zora/damage'],
        frameCount: 5,
        frameIndex: p2DamageFrame,
        x: p2X,
        y: p2Y,
        height: 340,
        facing: -1,
        footRatio: 242 / 256,
        alpha: p2Alpha,
      });
    } else {
      drawStripFrame(ctx, {
        image: assets.images['amaterasu/strip'],
        frameCount: 14,
        frameIndex: p2DamageFrame,
        x: p2X,
        y: p2Y,
        height: 350,
        facing: -1,
        footRatio: 0.94,
        alpha: p2Alpha,
      });
    }
  } else {
    const p2Key = `${p2Id}/battle-ready`;
    drawMotionFrame(ctx, {
      image: assets.images[p2Key],
      frames: getMotionFrames(assets.catalog, p2Id, 'battle-ready'),
      frameIndex: Math.floor(state.timeMs / 170),
      x: p2X,
      y: p2Y,
      height: 350,
      facing: -1,
      registrationKey: p2Key,
    });
  }

  // Draw P1 (attacker)
  const p1Key = `${p1Id}/${p1Clip}`;
  drawMotionFrame(ctx, {
    image: assets.images[p1Key],
    frames: getMotionFrames(assets.catalog, p1Id, p1Clip),
    frameIndex: p1Frame,
    x: p1X,
    y: ARENA_GROUND_Y,
    height: 365,
    facing: 1,
    registrationKey: p1Key,
    tintGlow: p1Glow,
  });

  // Final round STREAK beam effect!
  if (state.phase === 'attack' && isFinalAttack && state.attackProgress >= 0.25 && state.attackProgress <= 0.85) {
    const beamKey = p1Id === 'amaterasu' ? 'beam-effect' : 'water-shot-large';
    const beamImg = assets.images[`${p1Id}/${beamKey}`];
    const beamFrames = getMotionFrames(assets.catalog, p1Id, beamKey);
    if (beamImg && beamFrames && beamFrames.length > 0) {
      const bf = beamFrames[Math.floor((state.attackProgress - 0.25) * 24) % beamFrames.length];
      const beamProg = clamp((state.attackProgress - 0.25) / 0.2, 0, 1);
      const bx = p1X + 95;
      const bw = Math.max(40, (p2X - bx + 40) * beamProg);
      ctx.save();
      ctx.globalAlpha = state.attackProgress > 0.72 ? clamp((0.85 - state.attackProgress) / 0.13, 0, 1) : 0.95;
      ctx.drawImage(beamImg, bf.x, bf.y, bf.w, bf.h, bx, ARENA_GROUND_Y - 255, bw, 155);
      ctx.restore();
    }
  }

  // Damage & Streak KO floating popup
  if (state.phase === 'attack' && state.attackHit) {
    const dt = state.phaseTimeMs - state.attackImpactAtMs;
    const p = clamp(dt / 900, 0, 1);
    const popY = ARENA_GROUND_Y - 330 - easeOutCubic(p) * 85;

    if (state.lastWasStreakKo) {
      drawStrokedText(ctx, 'STREAK BONUS! K.O.!!', CANVAS_W / 2, 650, {
        font: `900 72px ${UI_FONT}`,
        fill: '#ffe566',
        stroke: '#180c2e',
        lineWidth: 15,
      });
    }
    drawStrokedText(ctx, `-${state.lastDamage}`, p2X, popY, {
      font: `900 ${state.lastWasStreakKo ? 112 : 84}px ${UI_FONT}`,
      fill: state.lastWasStreakKo ? '#ffe566' : '#ff6b7a',
      stroke: '#160c2a',
      lineWidth: 14,
    });
  }
}

function renderFrame(ctx, state, assets) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  let shakeX = 0;
  let shakeY = 0;
  if (state.phase === 'attack' && state.attackHit) {
    const dt = state.phaseTimeMs - state.attackImpactAtMs;
    if (dt >= 0 && dt < 360) {
      const mag = (1 - dt / 360) * (state.lastWasStreakKo ? 26 : 14);
      shakeX = Math.sin(dt * 0.14) * mag;
      shakeY = Math.cos(dt * 0.19) * mag * 0.6;
    }
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  drawCoverImage(ctx, assets.images.bg, -40, TOP_SAFE_Y - 24, CANVAS_W + 80, ARENA_GROUND_Y - TOP_SAFE_Y + 32);
  const tint = ctx.createLinearGradient(0, TOP_SAFE_Y, 0, ARENA_GROUND_Y);
  tint.addColorStop(0, 'rgba(16, 12, 34, 0.42)');
  tint.addColorStop(1, 'rgba(20, 12, 36, 0.28)');
  ctx.fillStyle = tint;
  ctx.fillRect(-40, TOP_SAFE_Y - 24, CANVAS_W + 80, ARENA_GROUND_Y - TOP_SAFE_Y + 32);

  drawBattleDeck(ctx);

  if (state.phase === 'attack' && state.lastWasStreakKo) {
    drawSpeedLines(ctx, CANVAS_W / 2, 960, state.timeMs, 'rgba(255, 224, 110, 0.30)', 26, 180, 740);
  }

  drawFightersAndEffects(ctx, state, assets);

  if (state.phase !== 'finishHold') {
    drawCommandPanel(ctx, state);
  }

  ctx.restore();

  drawTopSafeZone(ctx);
  drawBottomSafeZone(ctx);
  drawHud(ctx, state);

  if (state.phase === 'finishHold' && state.winner) {
    const meta = FIGHTER_INFO[state.winner];
    drawConfetti(ctx, state.phaseTimeMs, meta.accent, 42);
    drawWinnerBanner(ctx, 'STREAK K.O.!', `${meta.label} WINS!`, state.phaseTimeMs, meta.accent, 690);
  }
}

mountVideoRenderer({
  gameId: GAME_ID,
  canvasId: 'stage',
  defaultScenario: DEFAULT_SCENARIO,
  normalizeScenario,
  createSimulation: (scenario) => new GrammarBattleSimulation(scenario),
  preloadAssets,
  renderFrame,
});
