import {
  CursedHomeRunSimulation,
  DEFAULT_SCENARIO,
  GAME_ID,
  normalizeScenario,
} from '../../../packages/video-render/src/cursed-home-run.js';
import { clamp, easeOutCubic, lerp, smoothstep } from '../../../packages/video-render/src/common.js';
import {
  BOTTOM_SAFE_Y,
  CANVAS_H,
  CANVAS_W,
  JP_FONT,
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

const GROUND_Y = 1210;

async function preloadAssets() {
  const catalog = await loadMotionCatalog();
  const entries = {
    groundBg: '../../background/1.webp',
    sky0: '../../background/cursed-home-run/sunset.webp',
    sky1: '../../background/cursed-home-run/starry-clouds.webp',
    sky2: '../../background/cursed-home-run/blue-planets.webp',
    sky3: '../../background/cursed-home-run/immortal-sky.webp',
    cannonStandby: '../../charactor/yuri-momoka/motions/cannon-standby.webp',
    cannonLoaded: '../../charactor/yuri-momoka/motions/cannon-loaded.webp',
    cannonLaunch: '../../charactor/yuri-momoka/motions/cannon-teacher-launch.webp',
    teacherStandby: '../../charactor/toyo-sensei/motions/cursed-standby.webp',
    teacherFlight: '../../charactor/toyo-sensei/motions/clean-flight.webp',
    cursedDoll: '../../charactor/toyo-sensei/motions/cursed-doll.webp',
    teacherRoll: '../../charactor/toyo-sensei/motions/roll-and-land.webp',
    teacherGroundRoll: '../../charactor/toyo-sensei/motions/ground-roll-1.webp',
    teacherSeated: '../../charactor/toyo-sensei/motions/seated.webp',
    'sky/choochin': '../../object/optimized/animate/choochin.webp',
    'sky/paper-plane': '../../object/optimized/animate/paper-plane.webp',
    'sky/balloon': '../../object/optimized/animate/balloon.webp',
    'sky/tori': '../../object/optimized/animate/tori.webp',
    'sky/tako': '../../object/optimized/animate/tako.webp',
    'sky/ufo': '../../object/optimized/animate/ufo.webp',
    'sky/ryuu': '../../object/optimized/animate/ryuu.webp',
  };
  const images = await loadImageMap(entries);
  return { catalog, images };
}

function drawTopHud(ctx, state) {
  const y = TOP_SAFE_Y + 18;
  drawRoundRect(ctx, 28, y, CANVAS_W - 56, 102, 22, 'rgba(14, 10, 32, 0.86)', 'rgba(255, 214, 107, 0.36)', 3);

  if (state.phase === 'charge') {
    // Charge power meter + Q1/Q2/Q3 orbs + launch speed
    drawStrokedText(ctx, 'CURSE CANNON CHARGE', 56, y + 32, {
      font: `900 26px ${UI_FONT}`,
      fill: '#d6a4ff',
      stroke: '#0d071c',
      lineWidth: 6,
      align: 'left',
    });

    const barX = 56;
    const barY = y + 54;
    const barW = 590;
    const barH = 28;
    drawRoundRect(ctx, barX, barY, barW, barH, 12, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.28)', 2);
    if (state.powerRatio > 0) {
      const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      grad.addColorStop(0, '#9b5cff');
      grad.addColorStop(0.55, '#ff6ec7');
      grad.addColorStop(1, '#ffe566');
      drawRoundRect(ctx, barX + 3, barY + 3, Math.max(16, (barW - 6) * state.powerRatio), barH - 6, 9, grad);
    }

    // Orbs & Speed
    for (let i = 0; i < state.totalQuestions; i += 1) {
      const filled = i < state.chargeCount;
      const ox = 684 + i * 44;
      drawRoundRect(
        ctx,
        ox,
        y + 42,
        30,
        30,
        15,
        filled ? '#ffe566' : 'rgba(255,255,255,0.14)',
        filled ? '#ffffff' : 'rgba(255,255,255,0.3)',
        2,
      );
    }
    drawStrokedText(ctx, `${state.launchSpeedMs} m/s`, CANVAS_W - 52, y + 56, {
      font: `900 40px ${UI_FONT}`,
      fill: state.powerRatio >= 1 ? '#ffe566' : '#8ef5ff',
      stroke: '#0d071c',
      lineWidth: 8,
      align: 'right',
    });
    return;
  }

  // Launch / Flight / Finish distance & altitude HUD
  drawStrokedText(ctx, 'DISTANCE', 56, y + 30, {
    font: `900 24px ${UI_FONT}`,
    fill: '#ffd66b',
    stroke: '#0d071c',
    lineWidth: 5,
    align: 'left',
  });
  drawStrokedText(ctx, `${state.distanceMeters.toFixed(1)} m`, 56, y + 70, {
    font: `900 46px ${UI_FONT}`,
    fill: '#ffffff',
    stroke: '#0d071c',
    lineWidth: 9,
    align: 'left',
  });

  // Mini flight progress bar
  const trackX = 360;
  const trackW = 410;
  const trackY = y + 52;
  drawRoundRect(ctx, trackX, trackY, trackW, 20, 10, 'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.28)', 2);
  const progress = clamp(state.distanceMeters / Math.max(1, state.targetDistanceMeters), 0, 1);
  drawRoundRect(ctx, trackX + 3, trackY + 3, Math.max(12, (trackW - 6) * progress), 14, 7, '#ffe566');

  // Altitude readout
  drawStrokedText(ctx, 'ALTITUDE', CANVAS_W - 54, y + 30, {
    font: `900 24px ${UI_FONT}`,
    fill: '#8ef5ff',
    stroke: '#0d071c',
    lineWidth: 5,
    align: 'right',
  });
  drawStrokedText(ctx, `${Math.round(state.altitudeMeters)} m`, CANVAS_W - 54, y + 70, {
    font: `900 40px ${UI_FONT}`,
    fill: '#8ef5ff',
    stroke: '#0d071c',
    lineWidth: 8,
    align: 'right',
  });
}

function drawGroundStrip(ctx, groundY, scrollPx) {
  const grad = ctx.createLinearGradient(0, groundY, 0, BOTTOM_SAFE_Y);
  grad.addColorStop(0, '#78624b');
  grad.addColorStop(0.2, '#5c4838');
  grad.addColorStop(0.75, '#2b2024');
  grad.addColorStop(1, '#120d22');
  ctx.fillStyle = grad;
  ctx.fillRect(-40, groundY, CANVAS_W + 80, Math.max(0, BOTTOM_SAFE_Y - groundY + 40));

  ctx.fillStyle = '#c9a978';
  ctx.fillRect(-40, groundY, CANVAS_W + 80, 8);
  ctx.fillStyle = '#2d1e15';
  ctx.fillRect(-40, groundY + 8, CANVAS_W + 80, 5);

  // Scrolling distance posts
  const spacing = 220;
  const offset = ((scrollPx % spacing) + spacing) % spacing;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 224, 178, 0.22)';
  for (let x = -offset; x < CANVAS_W + spacing; x += spacing) {
    ctx.fillRect(Math.round(x), groundY + 24, 18, 44);
  }
  ctx.restore();
}

function drawChargeQuizPanel(ctx, state) {
  const q = state.currentQuestion;
  if (!q) return;

  const panelY = 1265;
  drawRoundRect(
    ctx,
    40,
    panelY,
    CANVAS_W - 80,
    385,
    30,
    'rgba(16, 12, 36, 0.90)',
    state.questionHit ? '#ffe566' : 'rgba(182, 126, 255, 0.55)',
    5,
  );

  // Question index + prompt kanji/word
  drawStrokedText(ctx, `CHARGE ${state.currentQuestionIndex + 1} / ${state.totalQuestions}`, 74, panelY + 46, {
    font: `900 28px ${UI_FONT}`,
    fill: '#d6a4ff',
    stroke: '#0c081a',
    lineWidth: 6,
    align: 'left',
  });

  // Countdown progress bar
  const thinkRatio = clamp(1 - state.questionElapsedMs / Math.max(1, q.thinkMs), 0, 1);
  drawRoundRect(ctx, 430, panelY + 34, 570, 22, 11, 'rgba(255,255,255,0.12)');
  drawRoundRect(
    ctx,
    433,
    panelY + 37,
    Math.max(0, 564 * (state.questionHit ? 1 : thinkRatio)),
    16,
    8,
    state.questionHit ? '#7cffb2' : '#ff9b4a',
  );

  // Big target prompt
  drawStrokedText(ctx, q.prompt, CANVAS_W / 2, panelY + 132, {
    font: `900 84px ${JP_FONT}`,
    fill: '#ffffff',
    stroke: '#160d2d',
    lineWidth: 14,
  });

  // Choice buttons row
  const count = q.choices.length;
  const gap = 22;
  const totalW = CANVAS_W - 140;
  const btnW = (totalW - gap * (count - 1)) / count;
  const btnY = panelY + 218;
  const btnH = 128;

  for (let i = 0; i < count; i += 1) {
    const c = q.choices[i];
    const bx = 70 + i * (btnW + gap);
    const isCorrect = state.questionHit && c.id === q.correctId;
    const isHover = !state.questionHit && c.id === state.highlightedChoiceId;

    const fill = isCorrect
      ? 'rgba(56, 196, 116, 0.92)'
      : isHover
        ? 'rgba(130, 88, 225, 0.85)'
        : 'rgba(255, 255, 255, 0.10)';
    const border = isCorrect ? '#fff7b0' : isHover ? '#ffd66b' : 'rgba(255, 255, 255, 0.25)';

    drawRoundRect(ctx, bx, btnY, btnW, btnH, 22, fill, border, isCorrect || isHover ? 5 : 3);
    drawStrokedText(ctx, c.text, bx + btnW / 2, btnY + btnH / 2 + 2, {
      font: `900 42px ${JP_FONT}`,
      fill: '#ffffff',
      stroke: '#120b24',
      lineWidth: 8,
      maxWidth: btnW - 24,
    });
  }
}

function drawSkyFlightScene(ctx, state, assets) {
  const skyKeys = ['sky0', 'sky1', 'sky2', 'sky3'];
  const stageIdx = clamp(state.flightStage, 0, skyKeys.length - 1);
  const skyImg = assets.images[skyKeys[stageIdx]];
  const scrollX = state.distanceMeters * 28;
  const altRatio = clamp(state.altitudeMeters / 60, 0, 1);

  // Sky layer fills viewport; ground drops below viewport when high in sky
  drawCoverImage(ctx, skyImg, 0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y, scrollX * 0.45, true);

  // Lower shrine scenery smoothly blends back in as altitude nears 0
  const groundVisible = clamp(1 - altRatio * 1.45, 0, 1);
  const groundScreenY = lerp(1460, BOTTOM_SAFE_Y + 260, smoothstep(altRatio * 1.25));
  if (groundVisible > 0.02) {
    ctx.save();
    ctx.globalAlpha = groundVisible * 0.72;
    drawCoverImage(ctx, assets.images.groundBg, 0, groundScreenY - 720, CANVAS_W, 740, scrollX, true);
    ctx.restore();
  }
  if (groundScreenY < BOTTOM_SAFE_Y) {
    drawGroundStrip(ctx, groundScreenY, scrollX * 1.6);
  }

  // Animated sky objects rushing past Toyo-sensei
  const teacherScreenX = 390;
  const teacherScreenY = clamp(groundScreenY - 50 - state.altitudeMeters * 13.5, 590, groundScreenY - 26);

  for (const obj of state.skyObjects) {
    const dxMeters = obj.meters - state.distanceMeters;
    const screenX = teacherScreenX + dxMeters * 16;
    if (screenX < -220 || screenX > CANVAS_W + 220) continue;
    const screenY = clamp(groundScreenY - 120 - obj.altitude * 13.5, 500, groundScreenY - 120);
    const img = assets.images[`sky/${obj.kind}`];
    if (img) {
      const frames = Math.max(1, Math.round(img.naturalWidth / Math.max(1, img.naturalHeight)));
      const frameIdx = Math.floor(state.timeMs / 240) % frames;
      drawStripFrame(ctx, {
        image: img,
        frameCount: frames,
        frameIndex: frameIdx,
        x: screenX,
        y: screenY + Math.sin(state.timeMs * 0.005 + obj.meters) * 14,
        height: 175,
        facing: 1,
        footRatio: 0.5,
        glow: obj.boosted ? '#ffe566' : null,
      });
    }
  }

  // Speed streaks while airborne
  if (!state.landed && state.altitudeMeters > 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 244, 184, 0.34)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 16; i += 1) {
      const sx = ((i * 193 - state.timeMs * 1.8) % (CANVAS_W + 260) + (CANVAS_W + 260)) % (CANVAS_W + 260) - 130;
      const sy = TOP_SAFE_Y + 140 + ((i * 137) % 1080);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 110 + (i % 3) * 45, sy + state.pitchRad * 25);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Trail behind Toyo-sensei
  if (!state.landed) {
    ctx.save();
    for (let i = 1; i <= 7; i += 1) {
      const tx = teacherScreenX - i * 38;
      const ty = teacherScreenY - state.pitchRad * i * 14;
      const r = Math.max(8, 44 - i * 5);
      ctx.fillStyle = `rgba(255, 224, 118, ${0.42 - i * 0.05})`;
      ctx.beginPath();
      ctx.arc(tx, ty - 60, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Bounce dust cloud
  if (state.bounceFlashMs > 0 && groundScreenY <= BOTTOM_SAFE_Y) {
    const bp = 1 - state.bounceFlashMs / 360;
    ctx.save();
    ctx.globalAlpha = 1 - bp;
    for (let i = -2; i <= 2; i += 1) {
      ctx.fillStyle = '#f2e0c4';
      ctx.beginPath();
      ctx.arc(teacherScreenX + i * 38 * (0.6 + bp), groundScreenY - 12 - bp * 45, 28 + Math.abs(i) * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Separated Cursed Japanese Doll + dark violet aura trailing behind Toyo-sensei while cursed
  const curseRatio = clamp(1 - state.flightProgress * 1.45, 0, 1);
  const teacherDrawY = state.landed || state.phase === 'finishHold' ? Math.min(groundScreenY, 1460) : teacherScreenY;
  if (curseRatio > 0.02 && !state.landed && state.phase !== 'finishHold') {
    const dollX = teacherScreenX - (58 + (1 - curseRatio) * 35);
    const dollY = teacherDrawY - 92 + Math.sin(state.timeMs * 0.006) * 14;
    ctx.save();
    const auraR = 110 + curseRatio * 95;
    const aura = ctx.createRadialGradient(dollX, dollY, 16, dollX, dollY, auraR);
    aura.addColorStop(0, `rgba(60, 12, 118, ${(0.55 * curseRatio).toFixed(3)})`);
    aura.addColorStop(0.55, `rgba(156, 52, 245, ${(0.34 * curseRatio).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(62, 188, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(dollX, dollY, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = clamp(0.24 + 0.68 * Math.pow(curseRatio, 0.7), 0, 0.92);
    const dollFrames = getMotionFrames(assets.catalog, 'toyo-sensei', 'cursed-doll');
    const dollIdx = curseRatio >= 0.55 ? (Math.floor(state.timeMs / 950) % 2) + 1 : Math.floor(state.timeMs / 1100) % 2;
    drawMotionFrame(ctx, {
      image: assets.images.cursedDoll,
      frames: dollFrames,
      frameIndex: dollIdx,
      x: dollX,
      y: dollY,
      height: Math.round(210 + 115 * curseRatio),
      facing: 1,
      rotation: state.pitchRad * 0.25 + Math.sin(state.timeMs * 0.004) * 0.04,
      tintGlow: '#9d4edd',
    });
    ctx.restore();
  }

  // Draw Toyo-sensei clean separated flight / roll / seated sprite
  const flightLoop = [0, 1, 2, 3, 4, 3, 2, 1];
  let clipId = 'clean-flight';
  let img = assets.images.teacherFlight;
  let rot = state.pitchRad * 0.42;
  let frameIndex = flightLoop[Math.floor(state.timeMs / 95) % flightLoop.length];
  if (state.phase === 'finishHold') {
    clipId = 'seated';
    img = assets.images.teacherSeated;
    rot = 0;
    frameIndex = 0;
  } else if (state.landed) {
    clipId = 'ground-roll-1';
    img = assets.images.teacherGroundRoll;
    rot = 0;
    frameIndex = 0;
  } else if (state.bounceCount >= 1) {
    clipId = 'roll-and-land';
    img = assets.images.teacherRoll;
    rot = 0;
    frameIndex = Math.floor(state.timeMs / 120);
  }

  const frames = getMotionFrames(assets.catalog, 'toyo-sensei', clipId);
  drawMotionFrame(ctx, {
    image: img,
    frames,
    frameIndex,
    x: teacherScreenX,
    y: teacherDrawY,
    height: 295,
    facing: 1,
    rotation: rot,
    tintGlow: !state.landed ? (curseRatio > 0.1 ? '#c77dff' : '#ffe566') : null,
  });
}

function renderFrame(ctx, state, assets) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  let shakeX = 0;
  let shakeY = 0;
  if (state.phase === 'launch') {
    const mag = (1 - state.launchProgress) * 28;
    shakeX = Math.sin(state.phaseTimeMs * 0.14) * mag;
    shakeY = Math.cos(state.phaseTimeMs * 0.19) * mag * 0.7;
  } else if (state.chargeBurstMs > 0) {
    const mag = (state.chargeBurstMs / 700) * 14;
    shakeX = Math.sin(state.timeMs * 0.16) * mag;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  if (state.phase === 'charge' || state.phase === 'launch') {
    drawCoverImage(ctx, assets.images.groundBg, -40, TOP_SAFE_Y - 24, CANVAS_W + 80, GROUND_Y - TOP_SAFE_Y + 70);
    const vignette = ctx.createLinearGradient(0, TOP_SAFE_Y, 0, GROUND_Y);
    vignette.addColorStop(0, 'rgba(20, 10, 42, 0.42)');
    vignette.addColorStop(1, 'rgba(18, 10, 32, 0.25)');
    ctx.fillStyle = vignette;
    ctx.fillRect(-40, TOP_SAFE_Y - 24, CANVAS_W + 80, GROUND_Y - TOP_SAFE_Y + 70);

    drawGroundStrip(ctx, GROUND_Y, 0);

    // Curse power aura around cannon as power rises
    if (state.powerRatio > 0 || state.phase === 'launch') {
      const auraR = 160 + state.powerRatio * 180 + Math.sin(state.timeMs * 0.015) * 22;
      const aura = ctx.createRadialGradient(420, GROUND_Y - 165, 20, 420, GROUND_Y - 165, auraR);
      aura.addColorStop(0, 'rgba(255, 232, 128, 0.75)');
      aura.addColorStop(0.5, 'rgba(176, 94, 255, 0.45)');
      aura.addColorStop(1, 'rgba(120, 40, 220, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(420, GROUND_Y - 165, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.chargeBurstMs > 0 || state.phase === 'launch') {
      drawSpeedLines(ctx, 430, GROUND_Y - 170, state.timeMs, 'rgba(255, 224, 110, 0.35)', 24, 130, 560);
    }

    // Cannon sprite (yuri-momoka cannon-loaded / cannon-teacher-launch)
    const isFiring = state.phase === 'launch';
    const cannonClipId = isFiring ? 'cannon-teacher-launch' : 'cannon-loaded';
    const cannonImg = isFiring ? assets.images.cannonLaunch : assets.images.cannonLoaded;
    const cannonFrames = getMotionFrames(assets.catalog, 'yuri-momoka', cannonClipId);
    const cannonFrameIdx = isFiring
      ? Math.min((cannonFrames?.length ?? 1) - 1, Math.floor(state.launchProgress * (cannonFrames?.length ?? 1)))
      : Math.floor(state.timeMs / 130);

    drawMotionFrame(ctx, {
      image: cannonImg,
      frames: cannonFrames,
      frameIndex: cannonFrameIdx,
      x: isFiring ? 520 : 470,
      y: GROUND_Y + 6,
      height: 340,
      facing: 1,
      tintGlow: state.powerRatio >= 1 ? '#ffe566' : '#c084ff',
    });

    // Trajectory aim dots showing angle & increasing power
    if (state.phase === 'charge') {
      const angRad = (state.launchAngleDeg * Math.PI) / 180;
      const dotCount = 5 + Math.round(state.powerRatio * 5);
      ctx.save();
      for (let i = 1; i <= dotCount; i += 1) {
        const dist = i * 52;
        const dx = 530 + Math.cos(angRad) * dist;
        const dy = GROUND_Y - 230 - Math.sin(angRad) * dist + i * i * 3.8;
        ctx.fillStyle = state.powerRatio >= 1 ? '#ffe566' : '#d6a4ff';
        ctx.beginPath();
        ctx.arc(dx, dy, Math.max(5, 13 - i * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Dramatic blast flash & callout on launch
    if (state.phase === 'launch') {
      const p = state.launchProgress;
      if (p < 0.35) {
        ctx.fillStyle = `rgba(255, 245, 190, ${(1 - p / 0.35) * 0.65})`;
        ctx.fillRect(0, TOP_SAFE_Y, CANVAS_W, BOTTOM_SAFE_Y - TOP_SAFE_Y);
      }
      drawStrokedText(ctx, 'MAX POWER FIRE!!', CANVAS_W / 2, 650, {
        font: `900 84px ${UI_FONT}`,
        fill: '#ffe566',
        stroke: '#1a0c30',
        lineWidth: 16,
      });
    } else if (state.chargeBurstMs > 0) {
      const pop = smoothstep(1 - state.chargeBurstMs / 700);
      const label = state.powerRatio >= 1 ? 'CHARGE MAX!!' : `POWER UP! ${Math.round(state.powerRatio * 100)}%`;
      drawStrokedText(ctx, label, CANVAS_W / 2, 650 - pop * 45, {
        font: `900 72px ${UI_FONT}`,
        fill: state.powerRatio >= 1 ? '#ffe566' : '#7cffb2',
        stroke: '#160d2d',
        lineWidth: 14,
      });
    }

    if (state.phase === 'charge') {
      drawChargeQuizPanel(ctx, state);
    }
  } else {
    drawSkyFlightScene(ctx, state, assets);
  }

  ctx.restore();

  drawTopSafeZone(ctx);
  drawBottomSafeZone(ctx);
  drawTopHud(ctx, state);

  if (state.phase === 'finishHold') {
    drawConfetti(ctx, state.phaseTimeMs, '#ffe566', 44);
    drawWinnerBanner(
      ctx,
      'HOME RUN RECORD!',
      `${state.targetDistanceMeters.toFixed(1)} m!!`,
      state.phaseTimeMs,
      '#ffe566',
      680,
    );
  }
}

mountVideoRenderer({
  gameId: GAME_ID,
  canvasId: 'stage',
  defaultScenario: DEFAULT_SCENARIO,
  normalizeScenario,
  createSimulation: (scenario) => new CursedHomeRunSimulation(scenario),
  preloadAssets,
  renderFrame,
});
