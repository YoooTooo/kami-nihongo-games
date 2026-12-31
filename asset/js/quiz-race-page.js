import {
  BASE_SPEED_PX_PER_SEC,
  DEFAULT_SCENARIO,
  QuizRaceSimulation,
  RENDER_API_VERSION,
  normalizeScenario,
} from '../../packages/quiz-race/src/index.js';

const CANVAS_W = 1080;
const CANVAS_H = 1920;
const TOP_SAFE_Y = 328;
const BOTTOM_SAFE_Y = 1680;

const BACK_GROUND_Y = 1220;
const FRONT_GROUND_Y = 1520;
const LANE_CONFIG = [
  { groundY: BACK_GROUND_Y, spriteH: 266, obstacleH: 108, tag: '1P' },
  { groundY: FRONT_GROUND_Y, spriteH: 290, obstacleH: 122, tag: '2P' },
];

const STAGE_BACKGROUNDS = {
  1: '../background/1.webp',
  2: '../background/2.webp',
  3: '../background/3.webp',
  4: '../background/4-01.webp',
  5: '../background/5-00.webp',
  6: '../background/6.webp',
  7: '../background/7.webp',
  8: '../background/8.webp',
};

const OBSTACLE_PATHS = {
  kirikabu: '../object/optimized/stable/kirikabu.webp',
  kibako: '../object/optimized/stable/kibako.webp',
  oke: '../object/optimized/stable/oke.webp',
  andon: '../object/optimized/stable/andon.webp',
};

const OBSTACLE_VISUAL_SCALE = {
  kirikabu: 1.55,
  oke: 1.25,
  kibako: 1.0,
  andon: 1.08,
};

/**
 * Character visual descriptors.
 * Thinking sprites can be replaced here or overridden per scenario via `thinkingSprites`.
 */
export const CHARACTER_SPECS = {
  zora: {
    label: 'ZORA',
    accent: '#5ce1ff',
    accentSoft: 'rgba(92, 225, 255, 0.30)',
    badgeBg: 'rgba(10, 40, 64, 0.90)',
    kind: 'zora',
    walk: '../charactor/zora/uniform_walk.png',
    walkFrames: 5,
    walkCycle: [1, 2, 3, 4],
    jump: '../charactor/zora/uniform_jump.png',
    jumpFrames: 8,
    damage: '../charactor/zora/uniform_damage.png',
    damageFrames: 5,
    thinking: '../charactor/zora/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 232 / 256,
    footRatio: 242 / 256,
  },
  lux: {
    label: 'LUX',
    accent: '#ff9b4a',
    accentSoft: 'rgba(255, 155, 74, 0.30)',
    badgeBg: 'rgba(66, 28, 12, 0.90)',
    kind: 'amaterasu14',
    strip: '../charactor/amaterasu/lux.png',
    stripFrames: 14,
    // Uses the repository's shrine-maiden thinking motion; swap here or via scenario.thinkingSprites.lux if a brown-haired Lux thinking sheet is added.
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
    footRatio: 243 / 256,
  },
  amaterasu: {
    label: 'AMATERASU',
    accent: '#ffd66b',
    accentSoft: 'rgba(255, 214, 107, 0.30)',
    badgeBg: 'rgba(62, 42, 12, 0.90)',
    kind: 'amaterasu14',
    strip: '../charactor/amaterasu/nomal.png',
    stripFrames: 14,
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
    footRatio: 247 / 256,
  },
  super: {
    label: 'SUPER',
    accent: '#fff37c',
    accentSoft: 'rgba(255, 243, 124, 0.32)',
    badgeBg: 'rgba(64, 54, 10, 0.90)',
    kind: 'amaterasu14',
    strip: '../charactor/amaterasu/super.png',
    stripFrames: 14,
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
    footRatio: 247 / 256,
  },
};

const AMATERASU_FRAMES = {
  stand: 0,
  walk: [1, 2, 3, 4],
  jump: 5,
  land: 6,
  hit: 7,
  fall: 8,
  celebrate: 10,
};

const canvas = document.querySelector('#race');
const ctx = canvas.getContext('2d', { alpha: false });
const errorBox = document.querySelector('#error');

/** @type {Map<string, Promise<HTMLImageElement>>} */
const imagePromiseCache = new Map();
/** @type {Map<string, HTMLImageElement>} */
const imageCache = new Map();

let scenario = null;
let simulation = null;
let loadEpoch = 0;
let assetsPromise = Promise.resolve(false);
let assetsReady = false;
let animationId = 0;
let lastPreviewNow = 0;

function resolveAssetUrl(path, fromDocument = false) {
  if (/^(https?:|data:|blob:|\/)/.test(path)) return new URL(path, location.href).href;
  if (fromDocument) return new URL(path, location.href).href;
  return new URL(path, import.meta.url).href;
}

function loadImage(url) {
  const cached = imagePromiseCache.get(url);
  if (cached) return cached;
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') await img.decode();
      } catch (_) {
        // Image is already loaded even if decode() rejects on some headless builds.
      }
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
  imagePromiseCache.set(url, promise);
  return promise;
}

function getThinkingUrl(racerId, currentScenario) {
  const override = currentScenario?.thinkingSprites?.[racerId];
  if (override) return resolveAssetUrl(override, true);
  return resolveAssetUrl(CHARACTER_SPECS[racerId].thinking);
}

function collectScenarioAssetUrls(targetScenario) {
  const urls = new Set();
  const bgPath = STAGE_BACKGROUNDS[targetScenario.stage] ?? STAGE_BACKGROUNDS[1];
  urls.add(resolveAssetUrl(bgPath));
  for (const obsPath of Object.values(OBSTACLE_PATHS)) {
    urls.add(resolveAssetUrl(obsPath));
  }
  for (const racerId of targetScenario.racers) {
    const spec = CHARACTER_SPECS[racerId];
    if (!spec) continue;
    if (spec.kind === 'zora') {
      urls.add(resolveAssetUrl(spec.walk));
      urls.add(resolveAssetUrl(spec.jump));
      urls.add(resolveAssetUrl(spec.damage));
    } else {
      urls.add(resolveAssetUrl(spec.strip));
    }
    urls.add(getThinkingUrl(racerId, targetScenario));
  }
  return [...urls];
}

function preloadAssetsForScenario(targetScenario, epoch = loadEpoch) {
  assetsReady = false;
  const urls = collectScenarioAssetUrls(targetScenario);
  const promise = Promise.all(urls.map(loadImage))
    .then(() => {
      if (epoch === loadEpoch) assetsReady = true;
      return true;
    })
    .catch((error) => {
      if (epoch === loadEpoch) {
        errorBox.style.display = 'block';
        errorBox.textContent = String(error);
      }
      throw error;
    });
  assetsPromise = promise;
  return promise;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

function drawRoundRect(x, y, w, h, r, fill, stroke = null, lineWidth = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function detectThinkingFrames(img, defaultFrames) {
  if (!img || !img.height) return 1;
  const ratio = img.width / img.height;
  if (ratio <= 1.8) return 1;
  if (defaultFrames > 1 && Math.abs(img.width - 126 * defaultFrames) <= 4) return defaultFrames;
  if (img.width % 126 === 0 && img.height === 256) return Math.max(1, img.width / 126);
  return Math.max(1, Math.round(ratio));
}

function computeCameraX(state) {
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;
  const [r0Id, r1Id] = state.racersOrder;
  const r0 = state.racers[r0Id];
  const r1 = state.racers[r1Id];
  const startScreenX = 330;

  if (state.phase === 'thinking' || state.phase === 'countdown') {
    return -startScreenX;
  }

  const r0X = r0.progress * trackPx + (r0.finishCoast || 0) * 115;
  const r1X = r1.progress * trackPx + (r1.finishCoast || 0) * 115;
  const leadX = Math.max(r0X, r1X);
  const midX = (r0X + r1X) * 0.5;
  const focusX = leadX * 0.62 + midX * 0.38;

  const panEase = smoothstep(state.raceTimeMs / 950);
  const focusScreenX = startScreenX + 205 * panEase;
  const rawCameraX = focusX - focusScreenX;
  const minCameraX = -startScreenX;
  const maxCameraX = Math.max(minCameraX, trackPx - 720);
  return clamp(rawCameraX, minCameraX, maxCameraX);
}

function getRacerWorldX(racer, trackPx) {
  return racer.progress * trackPx + (racer.finishCoast || 0) * 115;
}

function drawTopSafeArea() {
  const grad = ctx.createLinearGradient(0, 0, 0, TOP_SAFE_Y);
  grad.addColorStop(0, '#090717');
  grad.addColorStop(1, '#14102a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, TOP_SAFE_Y);

  // Subtle luminous divider separating the engine header overlay from the race viewport.
  const lineGrad = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
  lineGrad.addColorStop(0, 'rgba(92, 225, 255, 0.15)');
  lineGrad.addColorStop(0.5, 'rgba(255, 214, 107, 0.55)');
  lineGrad.addColorStop(1, 'rgba(255, 155, 74, 0.15)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, TOP_SAFE_Y - 2, CANVAS_W, 3);
}

function drawStageBackground(state, cameraX) {
  const bgUrl = resolveAssetUrl(STAGE_BACKGROUNDS[state.scenario.stage] ?? STAGE_BACKGROUNDS[1]);
  const bg = imageCache.get(bgUrl);
  const bgTop = TOP_SAFE_Y;
  const bgHeight = 890;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bgTop, CANVAS_W, bgHeight);
  ctx.clip();

  if (bg && bg.width > 0 && bg.height > 0) {
    const scale = bgHeight / bg.height;
    const tileW = Math.ceil(bg.width * scale);
    const parallax = ((cameraX * 0.42) % tileW + tileW) % tileW;
    ctx.imageSmoothingEnabled = false;
    for (let x = -parallax; x < CANVAS_W + tileW; x += tileW) {
      ctx.drawImage(bg, 0, 0, bg.width, bg.height, Math.floor(x), bgTop, tileW + 1, bgHeight);
    }
    ctx.imageSmoothingEnabled = true;
  } else {
    const skyGrad = ctx.createLinearGradient(0, bgTop, 0, bgTop + bgHeight);
    skyGrad.addColorStop(0, '#1d274b');
    skyGrad.addColorStop(1, '#3c315b');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, bgTop, CANVAS_W, bgHeight);
  }

  // Gentle top scrim so the compact race HUD and countdown numbers read crisply on bright stages.
  const topScrim = ctx.createLinearGradient(0, bgTop, 0, bgTop + 210);
  topScrim.addColorStop(0, 'rgba(10, 8, 26, 0.64)');
  topScrim.addColorStop(1, 'rgba(10, 8, 26, 0.0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, bgTop, CANVAS_W, 210);

  // Subtle horizon blend into track curb.
  const bottomScrim = ctx.createLinearGradient(0, bgTop + bgHeight - 130, 0, bgTop + bgHeight);
  bottomScrim.addColorStop(0, 'rgba(14, 11, 28, 0.0)');
  bottomScrim.addColorStop(1, 'rgba(20, 16, 36, 0.55)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, bgTop + bgHeight - 130, CANVAS_W, 130);

  ctx.restore();
}

function drawTrackAndMarkers(state, cameraX) {
  const trackTop = 1132;
  const laneSplitY = 1352;
  const trackBottom = 1602;
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;
  const [r0Id, r1Id] = state.racersOrder;
  const spec0 = CHARACTER_SPECS[r0Id];
  const spec1 = CHARACTER_SPECS[r1Id];

  // Upper stone curb separating background scenery from back lane.
  ctx.fillStyle = '#3b334e';
  ctx.fillRect(0, trackTop - 16, CANVAS_W, 18);
  ctx.fillStyle = '#6c5f82';
  ctx.fillRect(0, trackTop - 16, CANVAS_W, 4);

  // Back lane (1P) road surface
  const backGrad = ctx.createLinearGradient(0, trackTop, 0, laneSplitY);
  backGrad.addColorStop(0, '#2a233d');
  backGrad.addColorStop(1, '#342c4a');
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, trackTop, CANVAS_W, laneSplitY - trackTop);

  // Subtle 1P accent edge glow along back curb
  ctx.fillStyle = spec0.accentSoft;
  ctx.fillRect(0, trackTop, CANVAS_W, 5);

  // Front lane (2P) road surface
  const frontGrad = ctx.createLinearGradient(0, laneSplitY, 0, trackBottom);
  frontGrad.addColorStop(0, '#302847');
  frontGrad.addColorStop(1, '#251e38');
  ctx.fillStyle = frontGrad;
  ctx.fillRect(0, laneSplitY, CANVAS_W, trackBottom - laneSplitY);

  // Subtle 2P accent edge glow along front curb
  ctx.fillStyle = spec1.accentSoft;
  ctx.fillRect(0, trackBottom - 5, CANVAS_W, 5);

  // Scrolling subtle distance ribs along stone curb
  const ribSpacing = 120;
  const ribOffset = ((cameraX % ribSpacing) + ribSpacing) % ribSpacing;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let x = -ribOffset; x < CANVAS_W + ribSpacing; x += ribSpacing) {
    ctx.fillRect(Math.floor(x), trackTop - 14, 3, 14);
  }

  // Scrolling lane center dashes (world-locked!)
  const dashSpacing = 150;
  const dashOffset = ((cameraX % dashSpacing) + dashSpacing) % dashSpacing;
  ctx.fillStyle = 'rgba(255, 245, 220, 0.42)';
  for (let x = -dashOffset; x < CANVAS_W + dashSpacing; x += dashSpacing) {
    ctx.fillRect(Math.floor(x), laneSplitY - 4, 82, 8);
  }

  // Lower curb + clean dark verge for Instagram Reels / Shorts bottom safe zone (Y = 1680..1920)
  ctx.fillStyle = '#4a3f63';
  ctx.fillRect(0, trackBottom, CANVAS_W, 12);
  ctx.fillStyle = '#261e39';
  ctx.fillRect(0, trackBottom + 12, CANVAS_W, 24);
  const bottomGrad = ctx.createLinearGradient(0, trackBottom + 36, 0, CANVAS_H);
  bottomGrad.addColorStop(0, '#18132b');
  bottomGrad.addColorStop(0.45, '#100c20');
  bottomGrad.addColorStop(1, '#080614');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, trackBottom + 36, CANVAS_W, CANVAS_H - (trackBottom + 36));

  // START LINE (worldX = 0)
  const startScreenX = Math.round(0 - cameraX);
  if (startScreenX > -120 && startScreenX < CANVAS_W + 120) {
    drawTrackStripe(startScreenX + 52, trackTop + 4, trackBottom - trackTop - 8, 28, false);
    drawStartPost(startScreenX + 52, trackTop - 16);
  }

  // GOAL LINE (worldX = trackPx)
  const goalScreenX = Math.round(trackPx - cameraX);
  if (goalScreenX > -140 && goalScreenX < CANVAS_W + 140) {
    drawTrackStripe(goalScreenX, trackTop + 4, trackBottom - trackTop - 8, 42, true);
    drawGoalBackPillar(goalScreenX, trackTop - 16);
  }
}

function drawTrackStripe(centerX, topY, height, width, isGoal) {
  const cols = isGoal ? 3 : 2;
  const cell = width / cols;
  const rows = Math.ceil(height / cell);
  ctx.save();
  ctx.beginPath();
  ctx.rect(centerX - width / 2, topY, width, height);
  ctx.clip();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dark = (r + c) % 2 === 0;
      ctx.fillStyle = isGoal
        ? (dark ? 'rgba(255, 255, 255, 0.92)' : 'rgba(22, 18, 36, 0.90)')
        : (dark ? 'rgba(255, 240, 195, 0.85)' : 'rgba(255, 255, 255, 0.25)');
      ctx.fillRect(centerX - width / 2 + c * cell, topY + r * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.restore();
}

function drawStartPost(x, groundY) {
  ctx.save();
  ctx.fillStyle = '#f4ead2';
  ctx.fillRect(x - 5, groundY - 120, 10, 120);
  drawRoundRect(x - 54, groundY - 154, 108, 40, 12, 'rgba(18, 14, 38, 0.88)', '#ffd66b', 3);
  ctx.fillStyle = '#ffd66b';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', x, groundY - 133);
  ctx.restore();
}

function drawGoalBackPillar(x, groundY) {
  ctx.save();
  ctx.fillStyle = '#d83a4a';
  ctx.fillRect(x - 10, groundY - 210, 20, 210);
  ctx.fillStyle = '#ffd66b';
  ctx.fillRect(x - 15, groundY - 218, 30, 14);
  drawRoundRect(x - 66, groundY - 266, 132, 48, 14, '#c7283b', '#ffd66b', 4);
  ctx.fillStyle = '#fff';
  ctx.font = '900 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL', x, groundY - 241);
  ctx.restore();
}

function drawGoalTapeAndFrontPillar(state, cameraX) {
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;
  const goalScreenX = Math.round(trackPx - cameraX);
  if (goalScreenX < -160 || goalScreenX > CANVAS_W + 160) return;

  const backY = 1095;
  const frontY = 1525;
  const broken = state.phase === 'finish';

  ctx.save();
  if (!broken) {
    // Taut shimmering red-and-gold goal tape across both lanes.
    ctx.strokeStyle = 'rgba(255, 76, 98, 0.94)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(goalScreenX, backY);
    ctx.lineTo(goalScreenX, frontY);
    ctx.stroke();

    ctx.strokeStyle = '#ffd66b';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.moveTo(goalScreenX, backY);
    ctx.lineTo(goalScreenX, frontY);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Tape snapped and fluttering forward in the wind!
    const t = clamp(state.phaseTimeMs / 650, 0, 1);
    const flutter = Math.sin(state.phaseTimeMs * 0.028) * 18;
    const sweep = 130 * smoothstep(t);
    ctx.strokeStyle = 'rgba(255, 76, 98, 0.90)';
    ctx.lineWidth = 10;

    // Upper snapped ribbon
    ctx.beginPath();
    ctx.moveTo(goalScreenX, backY);
    ctx.quadraticCurveTo(goalScreenX + sweep * 0.65, backY + 75 + flutter, goalScreenX + sweep, backY + 145 - flutter);
    ctx.stroke();

    // Lower snapped ribbon
    ctx.beginPath();
    ctx.moveTo(goalScreenX, frontY);
    ctx.quadraticCurveTo(goalScreenX + sweep * 0.65, frontY - 75 - flutter, goalScreenX + sweep, frontY - 145 + flutter);
    ctx.stroke();
  }

  // Front shrine pillar
  ctx.fillStyle = '#d83a4a';
  ctx.fillRect(goalScreenX - 11, 1470, 22, 142);
  ctx.fillStyle = '#ffd66b';
  ctx.fillRect(goalScreenX - 16, 1462, 32, 14);
  ctx.restore();
}

function drawLaneObstacles(state, laneIndex, cameraX) {
  const laneId = state.racersOrder[laneIndex];
  const cfg = LANE_CONFIG[laneIndex];
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;

  for (const obstacle of state.obstacles) {
    if (obstacle.lane !== laneId) continue;
    const screenX = Math.round(obstacle.progress * trackPx - cameraX);
    if (screenX < -160 || screenX > CANVAS_W + 160) continue;

    const kind = obstacle.kind || 'kirikabu';
    const imgUrl = resolveAssetUrl(OBSTACLE_PATHS[kind] ?? OBSTACLE_PATHS.kirikabu);
    const img = imageCache.get(imgUrl);
    const scaleBoost = OBSTACLE_VISUAL_SCALE[kind] ?? 1.0;
    const drawSize = Math.round(cfg.obstacleH * scaleBoost);

    let hitOffsetX = 0;
    let hitOffsetY = 0;
    let hitTilt = 0;
    let alpha = 1;
    if (obstacle.hit && obstacle.hitAtMs !== null) {
      const sinceHit = clamp((state.timeMs - obstacle.hitAtMs) / 480, 0, 1);
      hitOffsetX = sinceHit * 38;
      hitOffsetY = -Math.sin(sinceHit * Math.PI) * 26;
      hitTilt = sinceHit * 0.42;
      alpha = 1 - sinceHit * 0.42;
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(screenX + hitOffsetX, cfg.groundY + 2, 42, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(screenX + hitOffsetX, cfg.groundY + hitOffsetY + 4);
    if (hitTilt) ctx.rotate(hitTilt);

    if (img) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, -drawSize / 2, -drawSize, drawSize, drawSize);
      ctx.imageSmoothingEnabled = true;
    } else {
      ctx.fillStyle = obstacle.hit ? '#7d5669' : '#5e3d4f';
      ctx.fillRect(-32, -84, 64, 84);
    }

    ctx.restore();
  }
}

function selectZoraFrame(racer, state) {
  const spec = CHARACTER_SPECS.zora;
  if (state.phase === 'thinking') {
    const img = imageCache.get(getThinkingUrl('zora', state.scenario));
    const count = detectThinkingFrames(img, spec.thinkingFrames);
    const frame = Math.floor((state.phaseTimeMs + racer.lane * 260) / 170) % count;
    return { img, frame, count, footRatio: spec.thinkingFootRatio, isThinking: true };
  }
  if (state.phase === 'countdown') {
    const img = imageCache.get(resolveAssetUrl(spec.walk));
    return { img, frame: 0, count: spec.walkFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (racer.hitMs > 0) {
    const img = imageCache.get(resolveAssetUrl(spec.damage));
    const seq = [0, 1, 2, 1];
    const idx = seq[Math.floor(state.timeMs / 95) % seq.length];
    return { img, frame: idx, count: spec.damageFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (state.phase === 'finish' && state.winner === racer.id) {
    // Joyful victory hop using jump apex/launch frames after crossing the finish tape
    const hopCycle = Math.floor(state.phaseTimeMs / 180) % 4;
    if (hopCycle === 1 || hopCycle === 2) {
      const img = imageCache.get(resolveAssetUrl(spec.jump));
      return { img, frame: hopCycle === 1 ? 3 : 4, count: spec.jumpFrames, footRatio: spec.footRatio, isThinking: false, victoryHopY: -26 };
    }
    const img = imageCache.get(resolveAssetUrl(spec.walk));
    return { img, frame: 0, count: spec.walkFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (racer.airborne) {
    const img = imageCache.get(resolveAssetUrl(spec.jump));
    let frame = 4;
    if (racer.vy < -0.0072) frame = 1;
    else if (racer.vy < -0.0032) frame = 2;
    else if (racer.vy < 0.0028) frame = 4;
    else if (racer.vy < 0.007) frame = 5;
    else frame = 6;
    return { img, frame, count: spec.jumpFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (racer.landMs > 0) {
    const img = imageCache.get(resolveAssetUrl(spec.jump));
    return { img, frame: 6, count: spec.jumpFrames, footRatio: spec.footRatio, isThinking: false };
  }
  const img = imageCache.get(resolveAssetUrl(spec.walk));
  if (state.phase === 'finish') {
    const coasting = state.phaseTimeMs < 420;
    const frame = coasting ? spec.walkCycle[Math.floor(state.timeMs / 110) % spec.walkCycle.length] : 0;
    return { img, frame, count: spec.walkFrames, footRatio: spec.footRatio, isThinking: false };
  }
  const frame = spec.walkCycle[Math.floor(state.raceTimeMs / 88) % spec.walkCycle.length];
  return { img, frame, count: spec.walkFrames, footRatio: spec.footRatio, isThinking: false };
}

function selectAmaterasuFamilyFrame(racer, state) {
  const spec = CHARACTER_SPECS[racer.id];
  if (state.phase === 'thinking') {
    const img = imageCache.get(getThinkingUrl(racer.id, state.scenario));
    const count = detectThinkingFrames(img, spec.thinkingFrames);
    const frame = Math.floor((state.phaseTimeMs + racer.lane * 260) / 170) % count;
    return { img, frame, count, footRatio: spec.thinkingFootRatio, isThinking: true };
  }
  const img = imageCache.get(resolveAssetUrl(spec.strip));
  if (state.phase === 'countdown') {
    return { img, frame: AMATERASU_FRAMES.stand, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (racer.hitMs > 0) {
    const frame = racer.hitMs > 230 ? AMATERASU_FRAMES.hit : AMATERASU_FRAMES.fall;
    return { img, frame, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (state.phase === 'finish' && state.winner === racer.id) {
    const frame = state.phaseTimeMs > 260 ? AMATERASU_FRAMES.celebrate : AMATERASU_FRAMES.walk[Math.floor(state.timeMs / 95) % 4];
    const victoryHopY = state.phaseTimeMs > 260 ? -Math.abs(Math.sin((state.phaseTimeMs - 260) * 0.008)) * 18 : 0;
    return { img, frame, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false, victoryHopY };
  }
  if (racer.airborne) {
    return { img, frame: AMATERASU_FRAMES.jump, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (racer.landMs > 0) {
    return { img, frame: AMATERASU_FRAMES.land, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
  }
  if (state.phase === 'finish') {
    const coasting = state.phaseTimeMs < 420;
    const frame = coasting ? AMATERASU_FRAMES.walk[Math.floor(state.timeMs / 110) % 4] : AMATERASU_FRAMES.stand;
    return { img, frame, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
  }
  const frame = AMATERASU_FRAMES.walk[Math.floor(state.raceTimeMs / 88) % AMATERASU_FRAMES.walk.length];
  return { img, frame, count: spec.stripFrames, footRatio: spec.footRatio, isThinking: false };
}

function drawRacer(state, laneIndex, cameraX) {
  const racerId = state.racersOrder[laneIndex];
  const racer = state.racers[racerId];
  const spec = CHARACTER_SPECS[racerId];
  const cfg = LANE_CONFIG[laneIndex];
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;

  const worldX = getRacerWorldX(racer, trackPx);
  const screenX = Math.round(worldX - cameraX);
  const jumpOffsetY = racer.y * 92;

  const selection =
    spec.kind === 'zora'
      ? selectZoraFrame(racer, state)
      : selectAmaterasuFamilyFrame(racer, state);

  // Subtle deterministic animation offsets per phase
  let microBobY = 0;
  if (state.phase === 'thinking') {
    microBobY = Math.sin((state.phaseTimeMs + laneIndex * 850) * 0.0045) * 3.5;
  } else if (state.phase === 'countdown' && state.scenario.countdownMs > 0) {
    const beatMs = state.scenario.countdownMs / 3;
    const beatProgress = (state.phaseTimeMs % beatMs) / beatMs;
    microBobY = -Math.sin(Math.min(1, beatProgress * 3.5) * Math.PI) * 10;
  }
  const victoryHopY = selection.victoryHopY || 0;
  const hitShakeX = racer.hitMs > 0 ? Math.sin(racer.hitMs * 0.09) * 8 : 0;

  // Ground shadow + signature lane color ring (always locked to groundY!)
  const shadowScale = clamp(1 + racer.y * 0.22, 0.55, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(screenX, cfg.groundY + 4, 54 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = spec.accent;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(screenX, cfg.groundY + 4, 58 * shadowScale, 17 * shadowScale, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Launch dust puff right after GO!
  if (state.phase === 'racing' && state.raceTimeMs < 420) {
    const puffT = state.raceTimeMs / 420;
    ctx.save();
    ctx.globalAlpha = (1 - puffT) * 0.65;
    ctx.fillStyle = '#fff5dc';
    for (let i = 0; i < 3; i++) {
      const px = screenX - 42 - puffT * (55 + i * 26);
      const py = cfg.groundY - 12 - i * 14 - puffT * 18;
      ctx.beginPath();
      ctx.arc(px, py, (14 + i * 5) * (1 - puffT * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Draw character sprite with exact aspect ratio and feet baseline alignment.
  const img = selection.img;
  let spriteTopY = cfg.groundY - cfg.spriteH + jumpOffsetY + microBobY + victoryHopY;
  if (img && img.width > 0 && img.height > 0) {
    const fw = img.width / selection.count;
    const fh = img.height;
    const heightBoost = selection.isThinking ? 1.07 : 1.0;
    const drawH = Math.round(cfg.spriteH * heightBoost);
    const drawW = Math.round(drawH * (fw / fh));
    const footPx = drawH * selection.footRatio;
    const drawX = Math.round(screenX + hitShakeX - drawW / 2);
    const drawY = Math.round(cfg.groundY + jumpOffsetY + microBobY + victoryHopY - footPx);
    spriteTopY = drawY;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (racer.hitMs > 0 && Math.floor(racer.hitMs / 65) % 2 === 0) {
      ctx.filter = 'brightness(1.45) saturate(1.4)';
    }
    ctx.drawImage(img, Math.floor(selection.frame % selection.count) * fw, 0, fw, fh, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  // Thinking phase visual accent: animated '?' thought bubble!
  if (state.phase === 'thinking') {
    drawThinkingBubble(screenX + 54, spriteTopY + 26, state.phaseTimeMs + laneIndex * 700, spec.accent);
  }

  // Hit impact callout
  if (racer.hitMs > 0) {
    const pop = smoothstep(1 - racer.hitMs / 460);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hy = spriteTopY - 24 - pop * 22;
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#2b0916';
    ctx.strokeText('HIT!', screenX, hy);
    ctx.fillStyle = '#ff5478';
    ctx.fillText('HIT!', screenX, hy);
    ctx.restore();
  }

  // Clear character identification pill:
  // Back lane (1P): above head; Front lane (2P): neatly beneath feet on track verge so pills never overlap!
  drawRacerBadge(screenX, laneIndex, spriteTopY, cfg.groundY, spec, cfg.tag, state.winner === racerId && state.phase === 'finish');
}

function drawThinkingBubble(x, y, tMs, accent) {
  const floatY = Math.sin(tMs * 0.0055) * 7;
  const pulse = 1 + Math.sin(tMs * 0.009) * 0.06;

  ctx.save();
  ctx.translate(x, y + floatY);
  ctx.scale(pulse, pulse);

  // Small trailing thought dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(-26, 26, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-16, 14, 9, 0, Math.PI * 2);
  ctx.fill();

  // Main bubble
  drawRoundRect(-14, -36, 56, 52, 22, 'rgba(18, 15, 38, 0.90)', accent, 4);
  ctx.fillStyle = '#fff';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 14, -9);
  ctx.restore();
}

function drawRacerBadge(screenX, laneIndex, spriteTopY, groundY, spec, tag, isWinner) {
  const pillW = spec.label.length > 6 ? 214 : 158;
  const pillH = 42;
  const x = clamp(Math.round(screenX - pillW / 2), 20, CANVAS_W - pillW - 20);
  const y = laneIndex === 0
    ? Math.max(TOP_SAFE_Y + 124, Math.round(spriteTopY - 58))
    : Math.round(groundY + 26);

  ctx.save();
  drawRoundRect(x, y, pillW, pillH, 21, spec.badgeBg, isWinner ? '#ffd66b' : spec.accent, 3);

  // Pointer triangle toward the character
  ctx.fillStyle = isWinner ? '#ffd66b' : spec.accent;
  const tipX = clamp(screenX, x + 22, x + pillW - 22);
  ctx.beginPath();
  if (laneIndex === 0) {
    ctx.moveTo(tipX - 8, y + pillH);
    ctx.lineTo(tipX + 8, y + pillH);
    ctx.lineTo(tipX, y + pillH + 10);
  } else {
    ctx.moveTo(tipX - 8, y);
    ctx.lineTo(tipX + 8, y);
    ctx.lineTo(tipX, y - 10);
  }
  ctx.closePath();
  ctx.fill();

  // Tag chip + character name
  ctx.fillStyle = spec.accent;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, x + 16, y + pillH / 2 + 1);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(spec.label, x + 52, y + pillH / 2 + 1);
  ctx.restore();
}

function drawRaceProgressHud(state) {
  const hudX = 44;
  const hudY = TOP_SAFE_Y + 18;
  const hudW = CANVAS_W - 88;
  const hudH = 84;
  const [r0Id, r1Id] = state.racersOrder;
  const r0 = state.racers[r0Id];
  const r1 = state.racers[r1Id];
  const s0 = CHARACTER_SPECS[r0Id];
  const s1 = CHARACTER_SPECS[r1Id];

  ctx.save();
  drawRoundRect(hudX, hudY, hudW, hudH, 24, 'rgba(12, 10, 30, 0.82)', 'rgba(255, 255, 255, 0.16)', 2);

  const railX = hudX + 216;
  const railW = hudW - 284;
  const rows = [
    { racer: r0, spec: s0, y: hudY + 28, tag: '1P' },
    { racer: r1, spec: s1, y: hudY + 58, tag: '2P' },
  ];

  for (const row of rows) {
    // Dot + Label
    ctx.fillStyle = row.spec.accent;
    ctx.beginPath();
    ctx.arc(hudX + 26, row.y, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f3f1ff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.spec.label, hudX + 44, row.y + 1);

    // Track rail background
    drawRoundRect(railX, row.y - 6, railW, 12, 6, 'rgba(255, 255, 255, 0.14)');
    // Filled progress
    const fillW = Math.max(12, railW * row.racer.progress);
    drawRoundRect(railX, row.y - 6, fillW, 12, 6, row.spec.accent);

    // Runner pip
    const pipX = railX + railW * row.racer.progress;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pipX, row.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = row.spec.accent;
    ctx.beginPath();
    ctx.arc(pipX, row.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mini checkered goal flag icon on right
  const flagX = railX + railW + 20;
  const flagY = hudY + 22;
  ctx.fillStyle = '#fff';
  ctx.fillRect(flagX, flagY, 4, 42);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#1b1630';
      ctx.fillRect(flagX + 5 + c * 7, flagY + r * 7, 7, 7);
    }
  }
  ctx.restore();
}

function drawPhaseOverlay(state) {
  // 1. Countdown: 3 -> 2 -> 1
  if (state.phase === 'countdown' && state.countdownValue !== null && state.scenario.countdownMs > 0) {
    const beatMs = state.scenario.countdownMs / 3;
    const beatT = clamp((state.phaseTimeMs % beatMs) / beatMs, 0, 1);
    const scale = 1.42 - 0.42 * smoothstep(Math.min(1, beatT * 3.2));
    const alpha = beatT > 0.82 ? clamp((1 - beatT) / 0.18, 0, 1) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(CANVAS_W / 2, 650);

    // Expanding pulse ring
    ctx.strokeStyle = 'rgba(255, 214, 107, 0.55)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 86 + beatT * 78, 0, Math.PI * 2);
    ctx.stroke();

    // READY chip above
    drawRoundRect(-118, -172, 236, 48, 24, 'rgba(14, 11, 34, 0.84)', '#ffd66b', 3);
    ctx.fillStyle = '#ffd66b';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('READY...', 0, -147);

    // Big countdown digit
    ctx.scale(scale, scale);
    ctx.font = '900 190px system-ui, sans-serif';
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#191136';
    ctx.strokeText(String(state.countdownValue), 0, 12);
    ctx.fillStyle = '#ffe174';
    ctx.fillText(String(state.countdownValue), 0, 12);
    ctx.restore();
    return;
  }

  // 2. GO! burst during first 700ms of racing
  if (state.phase === 'racing' && state.raceTimeMs < 700) {
    const t = clamp(state.raceTimeMs / 700, 0, 1);
    const scale = 0.72 + 0.52 * smoothstep(Math.min(1, t * 4));
    const alpha = t > 0.55 ? clamp((1 - t) / 0.45, 0, 1) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(CANVAS_W / 2, 650);

    // Radiating burst rays
    ctx.strokeStyle = 'rgba(255, 224, 110, 0.58)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const r0 = 96 + t * 50;
      const r1 = 152 + t * 110;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.stroke();
    }

    ctx.scale(scale, scale);
    ctx.font = '900 184px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#1a1036';
    ctx.strokeText('GO!', 0, 6);
    const goGrad = ctx.createLinearGradient(0, -75, 0, 75);
    goGrad.addColorStop(0, '#fff7a8');
    goGrad.addColorStop(0.55, '#ffc642');
    goGrad.addColorStop(1, '#ff7e38');
    ctx.fillStyle = goGrad;
    ctx.fillText('GO!', 0, 6);
    ctx.restore();
    return;
  }

  // 3. Finish celebration overlay (compact banner in sky so celebrating racers stay clearly visible!)
  if (state.phase === 'finish' && state.winner) {
    const spec = CHARACTER_SPECS[state.winner];
    const pop = smoothstep(Math.min(1, state.phaseTimeMs / 280));
    const scale = 0.78 + 0.22 * pop;

    // Deterministic celebratory confetti across the race stage sky
    drawFinishConfetti(state.phaseTimeMs, spec.accent);

    ctx.save();
    ctx.translate(CANVAS_W / 2, 650);
    ctx.scale(scale, scale);
    drawRoundRect(-310, -112, 620, 224, 38, 'rgba(16, 12, 38, 0.90)', '#ffd66b', 7);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd66b';
    ctx.font = '900 42px system-ui, sans-serif';
    ctx.fillText('WINNER!', 0, -48);

    ctx.fillStyle = spec.accent;
    ctx.font = '900 84px system-ui, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0c0820';
    ctx.strokeText(spec.label, 0, 34);
    ctx.fillText(spec.label, 0, 34);
    ctx.restore();
  }
}

function drawFinishConfetti(elapsedMs, accent) {
  const colors = ['#ffd66b', accent, '#ffffff', '#ff6b91', '#7cffb2'];
  const t = elapsedMs / 1000;
  ctx.save();
  for (let i = 0; i < 36; i++) {
    const seedAngle = (i * 137.5 * Math.PI) / 180;
    const baseX = ((i * 97 + 60) % (CANVAS_W - 120)) + 60;
    const startY = TOP_SAFE_Y + 40 + ((i * 53) % 180);
    const fallY = startY + t * (260 + (i % 5) * 75);
    if (fallY > BOTTOM_SAFE_Y - 40) continue;
    const swayX = baseX + Math.sin(t * 4.5 + i) * 32;
    const rot = seedAngle + t * (3 + (i % 4));
    ctx.save();
    ctx.translate(swayX, fallY);
    ctx.rotate(rot);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-9, -5, 18, 10);
    ctx.restore();
  }
  ctx.restore();
}

function render() {
  if (!assetsReady || !simulation) return false;
  const state = simulation.getState();
  const cameraX = computeCameraX(state);

  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  drawTopSafeArea();
  drawStageBackground(state, cameraX);
  drawTrackAndMarkers(state, cameraX);

  // Depth-sorted 2.5D rendering: back lane obstacles & 1P racer, then front lane obstacles & 2P racer, then front goal tape/pillar!
  drawLaneObstacles(state, 0, cameraX);
  drawRacer(state, 0, cameraX);
  drawLaneObstacles(state, 1, cameraX);
  drawRacer(state, 1, cameraX);
  drawGoalTapeAndFrontPillar(state, cameraX);

  drawRaceProgressHud(state);
  drawPhaseOverlay(state);
  return true;
}

async function resolveScenario(input) {
  if (typeof input === 'string') {
    const response = await fetch(input, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Scenario request failed: ${response.status}`);
    return normalizeScenario(await response.json());
  }
  return normalizeScenario(input);
}

async function loadScenario(input) {
  const epoch = ++loadEpoch;
  const resolved = await resolveScenario(input);
  if (epoch !== loadEpoch) return structuredClone(resolved);
  scenario = resolved;
  simulation = null;
  preloadAssetsForScenario(scenario, epoch);
  return structuredClone(scenario);
}

async function whenAssetsReady() {
  if (!scenario) {
    const epoch = ++loadEpoch;
    scenario = normalizeScenario(DEFAULT_SCENARIO);
    preloadAssetsForScenario(scenario, epoch);
  }
  return assetsPromise;
}

async function initialize() {
  const epoch = loadEpoch;
  await whenAssetsReady();
  if (epoch !== 0 && epoch !== loadEpoch) return simulation?.getState() ?? null;
  simulation = new QuizRaceSimulation(scenario);
  render();
  return simulation.getState();
}

function step(deltaMs) {
  if (!simulation) throw new Error('Call initialize() first');
  const state = simulation.step(deltaMs);
  render();
  return state;
}

function startPreview() {
  cancelAnimationFrame(animationId);
  lastPreviewNow = performance.now();
  const loop = (now) => {
    if (simulation && !simulation.finished) {
      step(Math.min(50, Math.max(0, now - lastPreviewNow)));
      lastPreviewNow = now;
      animationId = requestAnimationFrame(loop);
    }
  };
  animationId = requestAnimationFrame(loop);
}

window.KamiQuizRaceRender = {
  version: RENDER_API_VERSION,
  loadScenario,
  whenAssetsReady,
  initialize,
  step,
  render,
  getState: () => simulation?.getState() ?? null,
  isFinished: () => simulation?.finished ?? false,
  drainAudioEvents: () => simulation?.drainAudioEvents() ?? [],
};

const params = new URLSearchParams(location.search);
if (params.get('manual') !== '1') {
  loadScenario(params.get('scenario') || DEFAULT_SCENARIO)
    .then(initialize)
    .then(() => startPreview())
    .catch((error) => {
      errorBox.style.display = 'block';
      errorBox.textContent = String(error);
    });
} else if (params.get('scenario')) {
  const bootEpoch = loadEpoch + 1;
  loadScenario(params.get('scenario'))
    .then(() => {
      if (loadEpoch === bootEpoch) return initialize();
      return null;
    })
    .catch((error) => {
      errorBox.style.display = 'block';
      errorBox.textContent = String(error);
    });
}
