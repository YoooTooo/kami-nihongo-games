import {
  DEFAULT_SCENARIO,
  GAME_ID,
  OneQuestionOneKillSimulation,
  normalizeScenario,
} from '../../../packages/video-render/src/one-question-one-kill.js';
import { clamp, easeOutCubic, lerp, smoothstep } from '../../../packages/video-render/src/common.js';
import {
  BOTTOM_SAFE_Y,
  CANVAS_H,
  CANVAS_W,
  STAGE_BACKGROUNDS,
  TOP_SAFE_Y,
  UI_FONT,
  drawBottomSafeZone,
  drawConfetti,
  drawCountdownCallout,
  drawCoverImage,
  drawMotionFrame,
  drawRoundRect,
  drawSpeedLines,
  drawStrokedText,
  drawStripFrame,
  drawTopSafeZone,
  drawWinnerBanner,
  getMotionFrames,
  loadImage,
  loadImageMap,
  loadMotionCatalog,
  mountVideoRenderer,
} from './common-page.js';

const FIGHTER_META = {
  amaterasu: { label: 'AMATERASU', accent: '#ffd66b', catalogKey: 'amaterasu' },
  lux: { label: 'LUX', accent: '#ff9b4a', catalogKey: 'amaterasu' },
  zora: { label: 'ZORA', accent: '#5ce1ff', catalogKey: 'zora' },
};

const GROUND_Y = 1440;
const LEFT_HOME_X = 240;
const RIGHT_HOME_X = 840;

async function preloadAssets(scenario) {
  const catalog = await loadMotionCatalog();
  const stageBg = STAGE_BACKGROUNDS[scenario.stage] || STAGE_BACKGROUNDS[6];
  const entries = {
    bg: stageBg,
    'amaterasu/battle-ready': '../../charactor/amaterasu/motions/battle-ready.webp',
    'amaterasu/thinking': '../../charactor/amaterasu/motions/thinking.webp',
    'amaterasu/uppercut': '../../charactor/amaterasu/motions/uppercut.webp',
    'amaterasu/guard': '../../charactor/amaterasu/motions/guard.webp',
    'amaterasu/god-speed': '../../charactor/amaterasu/motions/god-speed.webp',
    'amaterasu/beam-cast': '../../charactor/amaterasu/motions/beam-cast.webp',
    'amaterasu/beam-effect': '../../charactor/amaterasu/motions/beam-effect.webp',
    'zora/battle-ready': '../../charactor/zora/motions/battle-ready.webp',
    'zora/thinking': '../../charactor/zora/motions/thinking.webp',
    'zora/paper-fan-slap-large': '../../charactor/zora/motions/paper-fan-slap-large.webp',
    'zora/fighting-pose': '../../charactor/zora/motions/fighting-pose.webp',
    'zora/paper-fan-dash': '../../charactor/zora/motions/paper-fan-dash.webp',
    'zora/water-gun-sniper': '../../charactor/zora/motions/water-gun-sniper.webp',
    'zora/water-shot-large': '../../charactor/zora/motions/water-shot-large.webp',
    'zora/damage': '../../charactor/zora/uniform_damage.png',
    'amaterasu/strip': '../../charactor/amaterasu/nomal.png',
    'lux/strip': '../../charactor/amaterasu/lux.png',
  };
  const images = await loadImageMap(entries);
  return { catalog, images };
}

function drawArenaFloor(ctx, state) {
  // Arena stone dojo deck (Y = 1230..1680) with horizontal overscan for camera shake
  const deckGrad = ctx.createLinearGradient(0, 1230, 0, BOTTOM_SAFE_Y);
  deckGrad.addColorStop(0, '#3a2a42');
  deckGrad.addColorStop(0.22, '#2d2036');
  deckGrad.addColorStop(0.68, '#1e1529');
  deckGrad.addColorStop(1, '#120d22');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(-40, 1230, CANVAS_W + 80, BOTTOM_SAFE_Y - 1230);

  // Decorative wooden/stone railing trim
  ctx.fillStyle = '#8b4340';
  ctx.fillRect(-40, 1226, CANVAS_W + 80, 14);
  ctx.fillStyle = '#d9a45b';
  ctx.fillRect(-40, 1224, CANVAS_W + 80, 4);
  ctx.fillStyle = '#140c20';
  ctx.fillRect(-40, 1240, CANVAS_W + 80, 5);

  // Perspective floor seams
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.14)';
  ctx.lineWidth = 3;
  for (let i = -4; i <= 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(CANVAS_W / 2 + i * 110, 1245);
    ctx.lineTo(CANVAS_W / 2 + i * 210, BOTTOM_SAFE_Y);
    ctx.stroke();
  }
  for (const rowY of [1310, 1395, 1495, 1605]) {
    ctx.beginPath();
    ctx.moveTo(0, rowY);
    ctx.lineTo(CANVAS_W, rowY);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle ambient embers
  ctx.save();
  const t = state.timeMs / 1000;
  for (let i = 0; i < 20; i += 1) {
    const x = ((i * 113 + t * (28 + (i % 4) * 10)) % (CANVAS_W + 40)) - 20;
    const y = 1180 - ((i * 89 + t * (45 + (i % 5) * 15)) % 700);
    const alpha = 0.25 + 0.35 * Math.sin(t * 4 + i);
    ctx.fillStyle = i % 3 === 0 ? `rgba(255, 214, 107, ${alpha})` : `rgba(255, 138, 165, ${alpha})`;
    ctx.fillRect(Math.round(x), Math.round(y), 6, 6);
  }
  ctx.restore();
}

function drawDuelHud(ctx, state) {
  const leftMeta = FIGHTER_META[state.fighters[0]];
  const rightMeta = FIGHTER_META[state.fighters[1]];
  const hudY = TOP_SAFE_Y + 22;

  // Dark glass HUD bar
  drawRoundRect(ctx, 28, hudY, CANVAS_W - 56, 114, 24, 'rgba(13, 10, 30, 0.84)', 'rgba(255, 214, 107, 0.34)', 3);

  // Left fighter HP + Shields
  drawStrokedText(ctx, leftMeta.label, 52, hudY + 28, {
    font: `900 28px ${UI_FONT}`,
    fill: leftMeta.accent,
    stroke: '#0c081a',
    lineWidth: 6,
    align: 'left',
  });
  drawHpBar(ctx, 52, hudY + 46, 390, 26, state.hp.left / 100, leftMeta.accent, false);
  drawShieldPips(ctx, 52, hudY + 84, state.shields.left, leftMeta.accent, false);

  // Center VS badge
  drawRoundRect(ctx, CANVAS_W / 2 - 44, hudY + 18, 88, 76, 18, 'rgba(255, 214, 107, 0.14)', '#ffd66b', 3);
  drawStrokedText(ctx, 'VS', CANVAS_W / 2, hudY + 58, {
    font: `900 38px ${UI_FONT}`,
    fill: '#ffd66b',
    stroke: '#160d2d',
    lineWidth: 8,
  });

  // Right fighter HP + Shields
  drawStrokedText(ctx, rightMeta.label, CANVAS_W - 52, hudY + 28, {
    font: `900 28px ${UI_FONT}`,
    fill: rightMeta.accent,
    stroke: '#0c081a',
    lineWidth: 6,
    align: 'right',
  });
  drawHpBar(ctx, CANVAS_W - 52 - 390, hudY + 46, 390, 26, state.hp.right / 100, rightMeta.accent, true);
  drawShieldPips(ctx, CANVAS_W - 52, hudY + 84, state.shields.right, rightMeta.accent, true);
}

function drawHpBar(ctx, x, y, w, h, ratio, color, rightAlign) {
  const fillRatio = clamp(ratio, 0, 1);
  drawRoundRect(ctx, x, y, w, h, 10, 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0.22)', 2);
  if (fillRatio > 0) {
    const fw = Math.max(12, (w - 6) * fillRatio);
    const fx = rightAlign ? x + w - 3 - fw : x + 3;
    const grad = ctx.createLinearGradient(fx, y, fx, y + h);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, '#c94c38');
    drawRoundRect(ctx, fx, y + 3, fw, h - 6, 7, grad);
  }
}

function drawShieldPips(ctx, anchorX, y, count, accent, rightAlign) {
  for (let i = 0; i < 4; i += 1) {
    const filled = i < count;
    const px = rightAlign ? anchorX - 24 - i * 32 : anchorX + i * 32;
    drawRoundRect(
      ctx,
      px,
      y,
      24,
      18,
      5,
      filled ? accent : 'rgba(255,255,255,0.12)',
      filled ? '#fff6cc' : 'rgba(255,255,255,0.25)',
      2,
    );
  }
}

function drawClashSparks(ctx, cx, cy, timeMs, intensity = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  const t = timeMs / 1000;
  // Core blinding flare
  const r = (48 + 18 * Math.sin(t * 42)) * intensity;
  const flare = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 2.1);
  flare.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  flare.addColorStop(0.35, 'rgba(255, 224, 110, 0.85)');
  flare.addColorStop(1, 'rgba(255, 110, 64, 0)');
  ctx.fillStyle = flare;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Sharp flying sparks
  for (let i = 0; i < 14; i += 1) {
    const ang = i * 2.39996 + t * 5.2;
    const dist = ((t * 520 + i * 47) % 190) * intensity + 22;
    const len = 26 + (i % 3) * 14;
    ctx.strokeStyle = i % 2 === 0 ? '#fff6b0' : '#ff8c42';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * dist, Math.sin(ang) * dist);
    ctx.lineTo(Math.cos(ang) * (dist + len), Math.sin(ang) * (dist + len));
    ctx.stroke();
  }
  ctx.restore();
}

function drawGuardRing(ctx, cx, cy, alpha) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(cx, cy);
  const ringGrad = ctx.createRadialGradient(0, 0, 40, 0, 0, 175);
  ringGrad.addColorStop(0, 'rgba(130, 236, 255, 0.12)');
  ringGrad.addColorStop(0.75, 'rgba(255, 234, 130, 0.62)');
  ringGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 175, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fff5b0';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, 0, 132, 0, Math.PI * 2);
  ctx.stroke();

  drawStrokedText(ctx, 'JUST GUARD!', 0, -172, {
    font: `900 44px ${UI_FONT}`,
    fill: '#8ef5ff',
    stroke: '#100c2b',
    lineWidth: 9,
  });
  ctx.restore();
}

function drawStrikeSlash(ctx, cx, cy, progress, accent) {
  if (progress <= 0 || progress >= 1) return;
  const alpha = progress < 0.25 ? progress / 0.25 : 1 - (progress - 0.25) / 0.75;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(cx, cy);
  ctx.rotate(-0.48);

  const grad = ctx.createLinearGradient(-560, 0, 560, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.2, accent);
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(0.8, accent);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  const h = 44 * (1 - progress * 0.65);
  ctx.beginPath();
  ctx.ellipse(0, 0, 580 * Math.min(1, progress * 3.2), Math.max(6, h), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function fighterPose(side, fighterId, state, assets) {
  const isWinner = side === state.winnerSide;
  const cat = FIGHTER_META[fighterId].catalogKey;
  const defaultFacing = side === 'left' ? 1 : -1;
  let x = side === 'left' ? LEFT_HOME_X : RIGHT_HOME_X;
  let y = GROUND_Y;
  let clipId = 'battle-ready';
  let frameIndex = Math.floor(state.timeMs / 160);
  let rotation = 0;
  let alpha = 1;
  let glow = null;
  let useDamageStrip = false;
  let damageFrame = 0;

  if (state.phase === 'standoff') {
    clipId = 'thinking';
    frameIndex = Math.floor(state.phaseTimeMs / 150);
    // Subtle rhythmic tension crouch before clash
    if (state.countdownValue) {
      clipId = 'battle-ready';
      x += defaultFacing * (22 * smoothstep((4 - state.countdownValue) / 3));
    }
  } else if (state.phase === 'clash') {
    const t = state.clashProgress;
    if (state.pattern === 'clash') {
      const center = CANVAS_W / 2 + state.clashBalance * 110;
      const rush = smoothstep(Math.min(1, t / 0.22));
      x = lerp(x, center - defaultFacing * 115, rush);
      clipId = cat === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
      frameIndex = 6 + (Math.floor(state.phaseTimeMs / 95) % 3);
      glow = isWinner && t > 0.55 ? FIGHTER_META[fighterId].accent : null;
    } else if (state.pattern === 'counter') {
      if (isWinner) {
        if (t < 0.55) {
          x += defaultFacing * 50;
          clipId = cat === 'amaterasu' ? 'guard' : 'fighting-pose';
          frameIndex = Math.floor(state.phaseTimeMs / 120);
          glow = state.guardFlashMs > 0 ? '#8ef5ff' : null;
        } else {
          const counterT = smoothstep((t - 0.55) / 0.45);
          x = lerp(x + defaultFacing * 50, CANVAS_W / 2 - defaultFacing * 40, counterT);
          clipId = cat === 'amaterasu' ? 'god-speed' : 'paper-fan-dash';
          frameIndex = Math.floor((t - 0.55) * 14);
          glow = FIGHTER_META[fighterId].accent;
        }
      } else {
        const lunge = t < 0.42 ? smoothstep(t / 0.36) : 1 - smoothstep((t - 0.42) / 0.58) * 0.55;
        x = lerp(x, CANVAS_W / 2 - defaultFacing * 60, lunge);
        clipId = cat === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
        frameIndex = Math.min(8, Math.floor(t * 14));
      }
    } else {
      // instant S-rank god-speed dash
      if (isWinner) {
        const dash = smoothstep(Math.min(1, t / 0.65));
        x = lerp(x, CANVAS_W / 2 - defaultFacing * 35, dash);
        clipId = cat === 'amaterasu' ? 'god-speed' : 'paper-fan-dash';
        frameIndex = Math.floor(t * 12);
        glow = FIGHTER_META[fighterId].accent;
      } else {
        clipId = 'battle-ready';
        x += defaultFacing * 35 * Math.min(1, t * 2);
      }
    }
  } else if (state.phase === 'strike') {
    const t = state.strikeProgress;
    // Hitstop window for crisp arcade punch
    const afterImpact = state.strikeHit ? Math.max(0, state.phaseTimeMs - state.strikeImpactAtMs) : 0;
    const hitstopDone = Math.max(0, afterImpact - 130);

    if (isWinner) {
      const targetX = (side === 'left' ? RIGHT_HOME_X - 180 : LEFT_HOME_X + 180);
      x = lerp(CANVAS_W / 2 - defaultFacing * 40, targetX, easeOutCubic(Math.min(1, t * 2.4)));
      clipId = cat === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
      const frames = getMotionFrames(assets.catalog, cat, clipId);
      const count = frames ? frames.length : 8;
      frameIndex = Math.min(count - 1, Math.floor(t * count * 1.15));
      glow = FIGHTER_META[fighterId].accent;
    } else {
      const knock = easeOutCubic(clamp(hitstopDone / 650, 0, 1));
      x = (side === 'left' ? LEFT_HOME_X : RIGHT_HOME_X) - defaultFacing * (knock * 150);
      y = GROUND_Y - Math.sin(knock * Math.PI) * 90;
      rotation = -defaultFacing * knock * 0.45;
      if (state.strikeHit) {
        useDamageStrip = true;
        damageFrame = fighterId === 'zora' ? Math.min(4, Math.floor(knock * 5)) : (knock > 0.65 ? 13 : 7);
      } else {
        clipId = cat === 'amaterasu' ? 'guard' : 'fighting-pose';
      }
    }
  } else if (state.phase === 'finishHold') {
    if (isWinner) {
      x = CANVAS_W / 2;
      clipId = 'battle-ready';
      frameIndex = Math.floor(state.phaseTimeMs / 140);
      glow = FIGHTER_META[fighterId].accent;
    } else {
      x = side === 'left' ? 160 : CANVAS_W - 160;
      useDamageStrip = true;
      damageFrame = fighterId === 'zora' ? 4 : 13;
      alpha = 0.72;
    }
  }

  return { x, y, clipId, frameIndex, facing: defaultFacing, rotation, alpha, glow, useDamageStrip, damageFrame, cat };
}

function drawFighter(ctx, side, fighterId, state, assets) {
  const pose = fighterPose(side, fighterId, state, assets);

  // Ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(8, 5, 18, 0.52)';
  ctx.beginPath();
  ctx.ellipse(pose.x, GROUND_Y + 8, 92, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (pose.useDamageStrip) {
    if (fighterId === 'zora') {
      drawStripFrame(ctx, {
        image: assets.images['zora/damage'],
        frameCount: 5,
        frameIndex: pose.damageFrame,
        x: pose.x,
        y: pose.y,
        height: 360,
        facing: pose.facing,
        footRatio: 242 / 256,
        alpha: pose.alpha,
        rotation: pose.rotation,
      });
    } else {
      const stripImg = fighterId === 'lux' ? assets.images['lux/strip'] : assets.images['amaterasu/strip'];
      drawStripFrame(ctx, {
        image: stripImg,
        frameCount: 14,
        frameIndex: pose.damageFrame,
        x: pose.x,
        y: pose.y,
        height: 370,
        facing: pose.facing,
        footRatio: 0.94,
        alpha: pose.alpha,
        rotation: pose.rotation,
      });
    }
    return pose;
  }

  const key = `${pose.cat}/${pose.clipId}`;
  const img = assets.images[key];
  const frames = getMotionFrames(assets.catalog, pose.cat, pose.clipId);
  drawMotionFrame(ctx, {
    image: img,
    frames,
    frameIndex: pose.frameIndex,
    x: pose.x,
    y: pose.y,
    height: 385,
    facing: pose.facing,
    registrationKey: key,
    rotation: pose.rotation,
    alpha: pose.alpha,
    tintGlow: pose.glow,
  });
  return pose;
}

function renderFrame(ctx, state, assets) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle camera shake right on impact
  let shakeX = 0;
  let shakeY = 0;
  if (state.phase === 'strike' && state.strikeHit) {
    const dt = state.phaseTimeMs - state.strikeImpactAtMs;
    if (dt >= 0 && dt < 420) {
      const mag = (1 - dt / 420) * 26;
      shakeX = Math.sin(dt * 0.12) * mag;
      shakeY = Math.cos(dt * 0.17) * mag * 0.65;
    }
  } else if (state.phase === 'clash' && state.pattern === 'clash') {
    shakeX = Math.sin(state.phaseTimeMs * 0.08) * 6;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Background stage viewport (Y = TOP_SAFE_Y..1235) with overscan for camera shake
  drawCoverImage(ctx, assets.images.bg, -40, TOP_SAFE_Y - 24, CANVAS_W + 80, 940);
  // Dramatic atmospheric twilight glaze
  const moodGrad = ctx.createLinearGradient(0, TOP_SAFE_Y, 0, 1240);
  moodGrad.addColorStop(0, 'rgba(15, 10, 32, 0.44)');
  moodGrad.addColorStop(0.55, 'rgba(20, 12, 36, 0.18)');
  moodGrad.addColorStop(1, 'rgba(16, 10, 28, 0.62)');
  ctx.fillStyle = moodGrad;
  ctx.fillRect(-40, TOP_SAFE_Y - 24, CANVAS_W + 80, 940);

  drawArenaFloor(ctx, state);

  // Action speed lines during clash & strike
  if (state.phase === 'clash' || state.phase === 'strike') {
    const accent = FIGHTER_META[state.fighters[state.winnerSide === 'left' ? 0 : 1]].accent;
    drawSpeedLines(ctx, CANVAS_W / 2, 1220, state.timeMs, `${accent}44`, 28, 200, 740);
  }

  // Draw loser behind winner on strike
  const leftFirst = state.winnerSide === 'right';
  let leftPose;
  let rightPose;
  if (leftFirst) {
    leftPose = drawFighter(ctx, 'left', state.fighters[0], state, assets);
    rightPose = drawFighter(ctx, 'right', state.fighters[1], state, assets);
  } else {
    rightPose = drawFighter(ctx, 'right', state.fighters[1], state, assets);
    leftPose = drawFighter(ctx, 'left', state.fighters[0], state, assets);
  }

  // Clash sparks & tug-of-war energy bar
  if (state.phase === 'clash') {
    const midX = (leftPose.x + rightPose.x) / 2;
    const midY = GROUND_Y - 190;
    if (state.pattern === 'clash' && state.clashProgress > 0.18) {
      drawClashSparks(ctx, midX, midY, state.timeMs, 1.15);
      // Tension tug-of-war bar
      const barW = 540;
      const barX = CANVAS_W / 2 - barW / 2;
      const barY = 760;
      drawRoundRect(ctx, barX, barY, barW, 30, 15, 'rgba(12, 8, 28, 0.85)', '#ffd66b', 4);
      const splitRatio = clamp(0.5 - state.clashBalance * 0.42, 0.08, 0.92);
      const splitX = barX + barW * splitRatio;
      drawRoundRect(ctx, barX + 4, barY + 4, Math.max(12, splitX - barX - 4), 22, 11, FIGHTER_META[state.fighters[0]].accent);
      drawRoundRect(ctx, splitX, barY + 4, Math.max(12, barX + barW - splitX - 4), 22, 11, FIGHTER_META[state.fighters[1]].accent);
      drawStrokedText(ctx, 'CLASH!!', CANVAS_W / 2, barY - 36, {
        font: `900 54px ${UI_FONT}`,
        fill: '#fff1a6',
        stroke: '#160d2d',
        lineWidth: 10,
      });
    } else if (state.pattern === 'counter' && state.guardFlashMs > 0) {
      const defenderPose = state.winnerSide === 'left' ? leftPose : rightPose;
      drawGuardRing(ctx, defenderPose.x, defenderPose.y - 180, state.guardFlashMs / 420);
    }
  }

  // Strike slash, white impact flash, RANK S + K.O.! callout
  if (state.phase === 'strike' && state.strikeHit) {
    const dt = state.phaseTimeMs - state.strikeImpactAtMs;
    const loserPose = state.loserSide === 'left' ? leftPose : rightPose;
    const winMeta = FIGHTER_META[state.fighters[state.winnerSide === 'left' ? 0 : 1]];
    drawStrikeSlash(ctx, loserPose.x, loserPose.y - 180, clamp(dt / 520, 0, 1), winMeta.accent);
    if (dt < 140) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - dt / 140) * 0.55})`;
      ctx.fillRect(0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y);
    }

    const pop = smoothstep(clamp(dt / 220, 0, 1));
    ctx.save();
    ctx.translate(CANVAS_W / 2, 740);
    ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
    drawStrokedText(ctx, `RANK ${state.attackRank}  一閃!!`, 0, -46, {
      font: `900 66px ${UI_FONT}`,
      fill: '#ffe97d',
      stroke: '#180c2e',
      lineWidth: 14,
    });
    drawStrokedText(ctx, 'K.O.!!', 0, 56, {
      font: `900 132px ${UI_FONT}`,
      fill: '#ff6454',
      stroke: '#180c2e',
      lineWidth: 18,
    });
    ctx.restore();
  }

  ctx.restore();

  // Safe zones (drawn unshaken so top & bottom edges stay crisp)
  drawTopSafeZone(ctx);
  drawBottomSafeZone(ctx);
  drawDuelHud(ctx, state);

  // Standoff countdown callout
  if (state.phase === 'standoff' && state.countdownValue) {
    drawCountdownCallout(ctx, state.countdownValue, state.countdownProgress, 720);
  }

  // Finish hold winner celebration
  if (state.phase === 'finishHold' && state.winner) {
    const winMeta = FIGHTER_META[state.winner];
    drawConfetti(ctx, state.phaseTimeMs, winMeta.accent, 40);
    drawWinnerBanner(ctx, 'WINNER!', winMeta.label, state.phaseTimeMs, winMeta.accent, 680);
  }
}

mountVideoRenderer({
  gameId: GAME_ID,
  canvasId: 'stage',
  defaultScenario: DEFAULT_SCENARIO,
  normalizeScenario,
  createSimulation: (scenario) => new OneQuestionOneKillSimulation(scenario),
  preloadAssets,
  renderFrame,
});
