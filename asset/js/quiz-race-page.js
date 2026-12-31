import {
  BASE_SPEED_PX_PER_SEC,
  DEFAULT_SCENARIO,
  QuizRaceSimulation,
  RENDER_API_VERSION,
  defaultFormForRacer,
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

const STAGE_GROUND_THEMES = {
  1: {
    style: 'shrine-stone',
    curbTop: '#9c9284', curbFace: '#6e665c', curbShade: '#4a433d',
    backTop: '#8b7a68', backBot: '#7a6a59',
    frontTop: '#766554', frontBot: '#615143',
    tileLight: 'rgba(235, 222, 198, 0.14)', tileDark: 'rgba(42, 32, 24, 0.16)',
    seam: 'rgba(46, 36, 28, 0.34)', dividerFill: '#b8aa96', dividerEdge: '#5e5347',
    petals: '#ffb7cf', vergeTop: '#241c24', vergeBot: '#090714',
  },
  2: {
    style: 'shrine-stone',
    curbTop: '#a89f92', curbFace: '#7a7268', curbShade: '#4f4842',
    backTop: '#95826e', backBot: '#82705e',
    frontTop: '#7c6a58', frontBot: '#645446',
    tileLight: 'rgba(246, 232, 212, 0.16)', tileDark: 'rgba(48, 36, 26, 0.15)',
    seam: 'rgba(54, 42, 34, 0.32)', dividerFill: '#c9bca8', dividerEdge: '#665b4f',
    petals: '#ffc2d8', vergeTop: '#221b28', vergeBot: '#090714',
  },
  3: {
    style: 'wood-bridge',
    waterTop: '#163554', waterBot: '#0b1e36',
    curbTop: '#c48d56', curbFace: '#87572c', curbShade: '#4a2c15',
    plankA: '#8c5a30', plankB: '#7a4d27', plankEdge: '#3e2310',
    grain: 'rgba(242, 196, 134, 0.18)', dividerFill: '#c6935d', dividerEdge: '#472a13',
    rivet: '#d8b07a', vergeTop: '#0d1f36', vergeBot: '#070b18',
  },
  4: {
    style: 'shrine-stone',
    curbTop: '#a3917e', curbFace: '#746455', curbShade: '#483d35',
    backTop: '#907963', backBot: '#7c6652',
    frontTop: '#76604d', frontBot: '#5d4a3c',
    tileLight: 'rgba(245, 224, 192, 0.15)', tileDark: 'rgba(46, 32, 24, 0.16)',
    seam: 'rgba(50, 36, 28, 0.34)', dividerFill: '#c2ae94', dividerEdge: '#5d4d3e',
    petals: '#ffb4c8', vergeTop: '#241a24', vergeBot: '#090714',
  },
  5: {
    style: 'dusk-road',
    curbTop: '#9d8a7a', curbFace: '#68594e', curbShade: '#3d332d',
    backTop: '#564e58', backBot: '#4a434d',
    frontTop: '#463f4a', frontBot: '#36303b',
    tileLight: 'rgba(255, 196, 146, 0.08)', tileDark: 'rgba(20, 14, 24, 0.18)',
    seam: 'rgba(255, 212, 168, 0.10)', dividerFill: '#f2dfb8', dividerEdge: '#574838',
    vergeTop: '#1c1826', vergeBot: '#080612',
  },
  6: {
    style: 'shrine-stone',
    curbTop: '#a08776', curbFace: '#6f5a4f', curbShade: '#43352f',
    backTop: '#846858', backBot: '#715749',
    frontTop: '#6b5145', frontBot: '#533e36',
    tileLight: 'rgba(255, 206, 164, 0.14)', tileDark: 'rgba(38, 22, 18, 0.18)',
    seam: 'rgba(42, 28, 22, 0.36)', dividerFill: '#bf9d86', dividerEdge: '#523e34',
    petals: '#ffabc4', vergeTop: '#201522', vergeBot: '#090714',
  },
  7: {
    style: 'yomi-stone',
    curbTop: '#9e8247', curbFace: '#635028', curbShade: '#332813',
    backTop: '#5a4a2b', backBot: '#4b3d22',
    frontTop: '#45371e', frontBot: '#332714',
    tileLight: 'rgba(222, 190, 110, 0.12)', tileDark: 'rgba(18, 13, 6, 0.28)',
    seam: 'rgba(22, 16, 8, 0.48)', dividerFill: '#9a8048', dividerEdge: '#2c2210',
    ember: '#74f0dc', vergeTop: '#1a150e', vergeBot: '#08060a',
  },
  8: {
    style: 'cloud-path',
    curbTop: '#eef8ff', curbFace: '#bddcf0', curbShade: '#7ca2c0',
    backTop: '#5c728c', backBot: '#4d617a',
    frontTop: '#495d78', frontBot: '#384962',
    tileLight: 'rgba(220, 244, 255, 0.16)', tileDark: 'rgba(24, 34, 52, 0.18)',
    seam: 'rgba(196, 232, 255, 0.20)', dividerFill: '#ffe39c', dividerEdge: '#667f9c',
    vergeTop: '#162033', vergeBot: '#080b18',
  },
};

const OBSTACLE_SPECS = {
  kirikabu: { path: '../object/optimized/stable/kirikabu.webp', depth: false, scale: 1.55 },
  kibako: { path: '../object/optimized/stable/kibako.webp', depth: false, scale: 1.0 },
  oke: { path: '../object/optimized/stable/oke.webp', depth: false, scale: 1.25 },
  andon: { path: '../object/optimized/stable/andon.webp', depth: false, scale: 1.08 },
  torii: { path: '../object/optimized/depth/torii.webp', depth: true, backSize: 550, frontSize: 600, footRatio: 357 / 384 },
  sakura: { path: '../object/optimized/depth/sakura.webp', depth: true, backSize: 540, frontSize: 590, footRatio: 374 / 384 },
  take: { path: '../object/optimized/depth/take.webp', depth: true, backSize: 520, frontSize: 570, footRatio: 356 / 384 },
  kanban: { path: '../object/optimized/depth/kanban.webp', depth: true, backSize: 490, frontSize: 540, footRatio: 360 / 384 },
};

const ZORA_FORM_ASSETS = {
  sweatsuit: {
    walk: '../charactor/zora/sweatsuit_walk.png',
    walkFrames: 5,
    walkCycle: [1, 2, 3, 4],
    jump: '../charactor/zora/sweatsuit_jump.png',
    jumpFrames: 8,
    damage: '../charactor/zora/sweatsuit_damage.png',
    damageFrames: 5,
    footRatio: 241 / 256,
  },
  uniform: {
    walk: '../charactor/zora/uniform_walk.png',
    walkFrames: 5,
    walkCycle: [1, 2, 3, 4],
    jump: '../charactor/zora/uniform_jump.png',
    jumpFrames: 8,
    damage: '../charactor/zora/uniform_damage.png',
    damageFrames: 5,
    footRatio: 242 / 256,
  },
  scooter: {
    ride: '../charactor/zora/scooter_dash_jump.png',
    rideFrames: 12,
    rideCycle: [0, 1, 2, 3, 4, 3, 2, 1],
    damage: '../charactor/zora/scooter_damage.png',
    damageFrames: 7,
    footRatio: 254 / 256,
  },
};

const ZORA_TRANSITION_ASSETS = {
  'sweatsuit->uniform': { path: '../charactor/zora/sweatsuit_to_uniform.png', frames: 8, footRatio: 242 / 256 },
  'uniform->scooter': { path: '../charactor/zora/uniform_to_scooter.png', frames: 8, footRatio: 250 / 256 },
};

const AMATERASU_FORM_ASSETS = {
  lux: { strip: '../charactor/amaterasu/lux.png', frames: 14, footRatio: 243 / 256 },
  amaterasu: { strip: '../charactor/amaterasu/nomal.png', frames: 14, footRatio: 247 / 256 },
  super: { strip: '../charactor/amaterasu/super.png', frames: 14, footRatio: 247 / 256 },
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
    thinking: '../charactor/zora/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 232 / 256,
  },
  lux: {
    label: 'LUX',
    accent: '#ff9b4a',
    accentSoft: 'rgba(255, 155, 74, 0.30)',
    badgeBg: 'rgba(66, 28, 12, 0.90)',
    kind: 'amaterasu14',
    // Uses the repository's shrine-maiden thinking motion; swap here or via scenario.thinkingSprites.lux if a brown-haired Lux thinking sheet is added.
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
  },
  amaterasu: {
    label: 'AMATERASU',
    accent: '#ffd66b',
    accentSoft: 'rgba(255, 214, 107, 0.30)',
    badgeBg: 'rgba(62, 42, 12, 0.90)',
    kind: 'amaterasu14',
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
  },
  super: {
    label: 'SUPER',
    accent: '#fff37c',
    accentSoft: 'rgba(255, 243, 124, 0.32)',
    badgeBg: 'rgba(64, 54, 10, 0.90)',
    kind: 'amaterasu14',
    thinking: '../charactor/amaterasu/motions/thinking.webp',
    thinkingFrames: 8,
    thinkingFootRatio: 233 / 256,
  },
};

const AMATERASU_FRAMES = {
  stand: 0,
  walk: [1, 2, 3, 4],
  jump: 5,
  land: 6,
  hit: 7,
  fall: 8,
  powerUp: 9,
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
        // Already loaded even if decode() rejects on some headless builds.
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

function addFormAssets(urls, form) {
  if (form in ZORA_FORM_ASSETS) {
    const cfg = ZORA_FORM_ASSETS[form];
    if (cfg.walk) urls.add(resolveAssetUrl(cfg.walk));
    if (cfg.jump) urls.add(resolveAssetUrl(cfg.jump));
    if (cfg.ride) urls.add(resolveAssetUrl(cfg.ride));
    if (cfg.damage) urls.add(resolveAssetUrl(cfg.damage));
  } else if (form in AMATERASU_FORM_ASSETS) {
    urls.add(resolveAssetUrl(AMATERASU_FORM_ASSETS[form].strip));
  }
}

function collectScenarioAssetUrls(targetScenario) {
  const urls = new Set();
  const bgPath = STAGE_BACKGROUNDS[targetScenario.stage] ?? STAGE_BACKGROUNDS[1];
  urls.add(resolveAssetUrl(bgPath));

  // Determine initial, obstacle, and reachable evolution assets on demand
  const probeSim = new QuizRaceSimulation(targetScenario);
  for (const obstacle of probeSim.obstacles) {
    const obsSpec = OBSTACLE_SPECS[obstacle.kind] ?? OBSTACLE_SPECS.kirikabu;
    urls.add(resolveAssetUrl(obsSpec.path));
  }
  for (const racerId of targetScenario.racers) {
    const initForm = targetScenario.initialForms?.[racerId] ?? defaultFormForRacer(racerId);
    addFormAssets(urls, initForm);
    urls.add(getThinkingUrl(racerId, targetScenario));
  }
  for (const cue of probeSim.powerUpSchedule) {
    addFormAssets(urls, cue.toForm);
    if (cue.racer === 'zora') {
      if (cue.toForm === 'uniform') urls.add(resolveAssetUrl(ZORA_TRANSITION_ASSETS['sweatsuit->uniform'].path));
      if (cue.toForm === 'scooter') urls.add(resolveAssetUrl(ZORA_TRANSITION_ASSETS['uniform->scooter'].path));
    }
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

  const topScrim = ctx.createLinearGradient(0, bgTop, 0, bgTop + 210);
  topScrim.addColorStop(0, 'rgba(10, 8, 26, 0.64)');
  topScrim.addColorStop(1, 'rgba(10, 8, 26, 0.0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, bgTop, CANVAS_W, 210);

  const bottomScrim = ctx.createLinearGradient(0, bgTop + bgHeight - 110, 0, bgTop + bgHeight);
  bottomScrim.addColorStop(0, 'rgba(14, 11, 28, 0.0)');
  bottomScrim.addColorStop(1, 'rgba(20, 16, 36, 0.42)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, bgTop + bgHeight - 110, CANVAS_W, 110);

  ctx.restore();
}

function drawStoneBlocksRow(y, h, blockW, cameraX, topCol, faceCol, shadeCol) {
  const offset = ((cameraX % blockW) + blockW) % blockW;
  ctx.fillStyle = faceCol;
  ctx.fillRect(0, y, CANVAS_W, h);
  ctx.fillStyle = topCol;
  ctx.fillRect(0, y, CANVAS_W, Math.max(4, Math.round(h * 0.24)));
  ctx.fillStyle = shadeCol;
  ctx.fillRect(0, y + h - Math.max(4, Math.round(h * 0.22)), CANVAS_W, Math.max(4, Math.round(h * 0.22)));

  for (let x = -offset; x < CANVAS_W + blockW; x += blockW) {
    const ix = Math.floor(x);
    ctx.fillStyle = shadeCol;
    ctx.fillRect(ix, y, 4, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(ix + 4, y + 4, 3, h - 8);
  }
}

function drawPixelPavedLane(yStart, yEnd, rowHeights, tileW, cameraX, theme, seedOffset) {
  let y = yStart;
  for (let row = 0; row < rowHeights.length && y < yEnd; row++) {
    const rh = Math.min(rowHeights[row], yEnd - y);
    const stagger = (row % 2) * (tileW * 0.5);
    const startTileIdx = Math.floor((cameraX + stagger) / tileW) - 1;
    const baseOffset = ((cameraX + stagger) % tileW + tileW) % tileW;

    for (let i = -1; i <= Math.ceil(CANVAS_W / tileW) + 1; i++) {
      const worldTileIdx = startTileIdx + i + 1;
      const sx = Math.floor(i * tileW - baseOffset);
      const hash = Math.abs(Math.imul(worldTileIdx + seedOffset * 31 + row * 17, 2654435761)) >>> 0;

      // Subtle alternating stone value variation
      if (hash % 3 === 0) {
        ctx.fillStyle = theme.tileLight;
        ctx.fillRect(sx + 2, y + 2, tileW - 4, rh - 4);
      } else if (hash % 3 === 1) {
        ctx.fillStyle = theme.tileDark;
        ctx.fillRect(sx + 2, y + 2, tileW - 4, rh - 4);
      }

      // Pixel pebble / moss / petal micro-detail
      if (hash % 5 === 0) {
        ctx.fillStyle = theme.tileLight;
        ctx.fillRect(sx + 16 + (hash % 40), y + 8 + ((hash >> 4) % Math.max(8, rh - 18)), 8, 5);
      }
      if (theme.petals && hash % 4 === 2) {
        ctx.fillStyle = theme.petals;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(sx + 22 + ((hash >> 3) % Math.max(12, tileW - 36)), y + 10 + ((hash >> 7) % Math.max(8, rh - 20)), 9, 5);
        ctx.globalAlpha = 1;
      }
      if (theme.ember && hash % 6 === 1) {
        ctx.fillStyle = theme.ember;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(sx + 20 + ((hash >> 4) % Math.max(12, tileW - 36)), y + 10 + ((hash >> 8) % Math.max(8, rh - 20)), 6, 6);
        ctx.globalAlpha = 1;
      }

      // Vertical stone joint
      ctx.fillStyle = theme.seam;
      ctx.fillRect(sx, y, 3, rh);
    }

    // Horizontal stone joint
    ctx.fillStyle = theme.seam;
    ctx.fillRect(0, y + rh - 3, CANVAS_W, 3);
    y += rh;
  }
}

function drawWoodBridgeTrack(trackTop, laneSplitY, trackBottom, cameraX, theme) {
  // Deep ocean water glimpsed above and below bridge deck
  const waterGrad = ctx.createLinearGradient(0, trackTop - 22, 0, trackBottom + 44);
  waterGrad.addColorStop(0, theme.waterTop);
  waterGrad.addColorStop(1, theme.waterBot);
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, trackTop - 22, CANVAS_W, trackBottom - trackTop + 66);

  // Upper wooden beam curb
  drawStoneBlocksRow(trackTop - 16, 20, 140, cameraX, theme.curbTop, theme.curbFace, theme.curbShade);

  // Vertical bridge cedar planks scrolling seamlessly with world camera
  const plankW = 68;
  const startIdx = Math.floor(cameraX / plankW) - 1;
  const offset = ((cameraX % plankW) + plankW) % plankW;
  const deckH = trackBottom - trackTop;

  for (let i = -1; i <= Math.ceil(CANVAS_W / plankW) + 1; i++) {
    const idx = startIdx + i + 1;
    const sx = Math.floor(i * plankW - offset);
    ctx.fillStyle = Math.abs(idx) % 2 === 0 ? theme.plankA : theme.plankB;
    ctx.fillRect(sx, trackTop + 2, plankW - 3, deckH - 2);

    // Subtle wood grain strips
    ctx.fillStyle = theme.grain;
    ctx.fillRect(sx + 10, trackTop + 18, 6, deckH - 36);
    ctx.fillRect(sx + 38, trackTop + 42, 4, deckH - 72);

    // Plank seam
    ctx.fillStyle = theme.plankEdge;
    ctx.fillRect(sx + plankW - 3, trackTop + 2, 3, deckH - 2);

    // Iron bridge rivets
    ctx.fillStyle = theme.rivet;
    ctx.fillRect(sx + 14, trackTop + 22, 6, 6);
    ctx.fillRect(sx + plankW - 22, trackTop + 22, 6, 6);
    ctx.fillRect(sx + 14, trackBottom - 26, 6, 6);
    ctx.fillRect(sx + plankW - 22, trackBottom - 26, 6, 6);
  }

  // Center longitudinal oak beam separating Back Lane (1P) and Front Lane (2P)
  ctx.fillStyle = theme.dividerEdge;
  ctx.fillRect(0, laneSplitY - 11, CANVAS_W, 22);
  ctx.fillStyle = theme.dividerFill;
  ctx.fillRect(0, laneSplitY - 7, CANVAS_W, 12);
  const beamDash = 160;
  const beamOff = ((cameraX % beamDash) + beamDash) % beamDash;
  ctx.fillStyle = 'rgba(60, 32, 12, 0.45)';
  for (let x = -beamOff; x < CANVAS_W + beamDash; x += beamDash) {
    ctx.fillRect(Math.floor(x), laneSplitY - 7, 4, 12);
  }

  // Lower bridge beam edge
  drawStoneBlocksRow(trackBottom, 22, 140, cameraX, theme.curbTop, theme.curbFace, theme.curbShade);
}

function drawCloudSkywayTrack(trackTop, laneSplitY, trackBottom, cameraX, theme) {
  // Back + Front celestial stone bridge deck
  const backGrad = ctx.createLinearGradient(0, trackTop, 0, laneSplitY);
  backGrad.addColorStop(0, theme.backTop);
  backGrad.addColorStop(1, theme.backBot);
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, trackTop, CANVAS_W, laneSplitY - trackTop);

  const frontGrad = ctx.createLinearGradient(0, laneSplitY, 0, trackBottom);
  frontGrad.addColorStop(0, theme.frontTop);
  frontGrad.addColorStop(1, theme.frontBot);
  ctx.fillStyle = frontGrad;
  ctx.fillRect(0, laneSplitY, CANVAS_W, trackBottom - laneSplitY);

  drawPixelPavedLane(trackTop + 4, laneSplitY - 10, [52, 54, 54, 56], 140, cameraX, theme, 1);
  drawPixelPavedLane(laneSplitY + 12, trackBottom - 4, [58, 60, 62, 62], 160, cameraX, theme, 2);

  // Golden celestial cloud-scroll center divider
  const dashSpacing = 148;
  const dashOffset = ((cameraX % dashSpacing) + dashSpacing) % dashSpacing;
  ctx.fillStyle = 'rgba(255, 227, 156, 0.22)';
  ctx.fillRect(0, laneSplitY - 7, CANVAS_W, 14);
  ctx.fillStyle = theme.dividerFill;
  for (let x = -dashOffset; x < CANVAS_W + dashSpacing; x += dashSpacing) {
    drawRoundRect(Math.floor(x), laneSplitY - 4, 84, 8, 4, theme.dividerFill);
  }

  // Billowing cloud puffs along upper & lower skyway borders
  const puffStep = 74;
  const puffOffset = ((cameraX * 0.85) % puffStep + puffStep) % puffStep;
  for (const edgeY of [trackTop - 4, trackBottom + 6]) {
    ctx.fillStyle = theme.curbFace;
    for (let x = -puffOffset - puffStep; x < CANVAS_W + puffStep; x += puffStep) {
      ctx.beginPath();
      ctx.arc(x, edgeY + 4, 24, 0, Math.PI * 2);
      ctx.arc(x + 30, edgeY + 2, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = theme.curbTop;
    for (let x = -puffOffset - puffStep; x < CANVAS_W + puffStep; x += puffStep) {
      ctx.beginPath();
      ctx.arc(x, edgeY - 2, 21, 0, Math.PI * 2);
      ctx.arc(x + 32, edgeY - 4, 17, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrackAndMarkers(state, cameraX) {
  const trackTop = 1132;
  const laneSplitY = 1352;
  const trackBottom = 1602;
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;
  const theme = STAGE_GROUND_THEMES[state.scenario.stage] ?? STAGE_GROUND_THEMES[1];

  if (theme.style === 'wood-bridge') {
    drawWoodBridgeTrack(trackTop, laneSplitY, trackBottom, cameraX, theme);
  } else if (theme.style === 'cloud-path') {
    drawCloudSkywayTrack(trackTop, laneSplitY, trackBottom, cameraX, theme);
  } else {
    // Upper stone curb
    drawStoneBlocksRow(trackTop - 18, 22, 118, cameraX, theme.curbTop, theme.curbFace, theme.curbShade);

    // Back lane (1P) base gradient
    const backGrad = ctx.createLinearGradient(0, trackTop, 0, laneSplitY);
    backGrad.addColorStop(0, theme.backTop);
    backGrad.addColorStop(1, theme.backBot);
    ctx.fillStyle = backGrad;
    ctx.fillRect(0, trackTop + 4, CANVAS_W, laneSplitY - trackTop - 4);

    // Front lane (2P) base gradient
    const frontGrad = ctx.createLinearGradient(0, laneSplitY, 0, trackBottom);
    frontGrad.addColorStop(0, theme.frontTop);
    frontGrad.addColorStop(1, theme.frontBot);
    ctx.fillStyle = frontGrad;
    ctx.fillRect(0, laneSplitY, CANVAS_W, trackBottom - laneSplitY);

    // Pixel-art stone tiles / gravel / road grain
    if (theme.style === 'dusk-road') {
      drawPixelPavedLane(trackTop + 4, laneSplitY - 8, [68, 70, 70], 190, cameraX, theme, 1);
      drawPixelPavedLane(laneSplitY + 8, trackBottom - 4, [78, 82, 82], 210, cameraX, theme, 2);
      // Warm dusk roadside white shoulder lines
      ctx.fillStyle = 'rgba(255, 244, 220, 0.35)';
      ctx.fillRect(0, trackTop + 12, CANVAS_W, 5);
      ctx.fillRect(0, trackBottom - 16, CANVAS_W, 5);
      // Center dashes
      const dashSpacing = 154;
      const dashOffset = ((cameraX % dashSpacing) + dashSpacing) % dashSpacing;
      ctx.fillStyle = theme.dividerFill;
      for (let x = -dashOffset; x < CANVAS_W + dashSpacing; x += dashSpacing) {
        ctx.fillRect(Math.floor(x), laneSplitY - 5, 84, 10);
      }
    } else {
      // Shrine stone / Yomi stone paving with subtle perspective rows (smaller tiles in back lane, larger in front)
      drawPixelPavedLane(trackTop + 4, laneSplitY - 10, [50, 52, 54, 56], 116, cameraX, theme, 1);
      drawPixelPavedLane(laneSplitY + 12, trackBottom - 4, [58, 60, 62, 62], 138, cameraX, theme, 2);

      // Carved granite center divider slab row (replaces highway paint!)
      drawStoneBlocksRow(laneSplitY - 10, 20, 128, cameraX, theme.dividerFill, theme.dividerEdge, theme.seam);
    }

    // Lower stone curb
    drawStoneBlocksRow(trackBottom, 24, 132, cameraX, theme.curbTop, theme.curbFace, theme.curbShade);
  }

  // Clean atmospheric bottom verge keeping Y = 1680..1920 clear for Reels / Shorts UI
  const bottomGrad = ctx.createLinearGradient(0, trackBottom + 24, 0, CANVAS_H);
  bottomGrad.addColorStop(0, theme.vergeTop);
  bottomGrad.addColorStop(0.45, '#100c20');
  bottomGrad.addColorStop(1, theme.vergeBot);
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, trackBottom + 24, CANVAS_W, CANVAS_H - (trackBottom + 24));

  // START LINE (worldX = 0)
  const startScreenX = Math.round(0 - cameraX);
  if (startScreenX > -120 && startScreenX < CANVAS_W + 120) {
    drawTrackStripe(startScreenX + 52, trackTop + 4, trackBottom - trackTop - 8, 28, false);
    drawStartPost(startScreenX + 52, trackTop - 18);
  }

  // GOAL LINE (worldX = trackPx)
  const goalScreenX = Math.round(trackPx - cameraX);
  if (goalScreenX > -140 && goalScreenX < CANVAS_W + 140) {
    drawTrackStripe(goalScreenX, trackTop + 4, trackBottom - trackTop - 8, 42, true);
    drawGoalBackPillar(goalScreenX, trackTop - 18);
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
        : (dark ? 'rgba(255, 245, 210, 0.88)' : 'rgba(42, 32, 24, 0.35)');
      ctx.fillRect(centerX - width / 2 + c * cell, topY + r * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.restore();
}

function drawStartPost(x, groundY) {
  // Raised higher so it stays cleanly above 1P's '?' thought bubble and name badge
  const postX = x + 46;
  ctx.save();
  ctx.fillStyle = '#f4ead2';
  ctx.fillRect(postX - 5, groundY - 220, 10, 220);
  drawRoundRect(postX - 56, groundY - 256, 112, 42, 12, 'rgba(18, 14, 38, 0.90)', '#ffd66b', 3);
  ctx.fillStyle = '#ffd66b';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', postX, groundY - 235);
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
    const t = clamp(state.phaseTimeMs / 650, 0, 1);
    const flutter = Math.sin(state.phaseTimeMs * 0.028) * 18;
    const sweep = 130 * smoothstep(t);
    ctx.strokeStyle = 'rgba(255, 76, 98, 0.90)';
    ctx.lineWidth = 10;

    ctx.beginPath();
    ctx.moveTo(goalScreenX, backY);
    ctx.quadraticCurveTo(goalScreenX + sweep * 0.65, backY + 75 + flutter, goalScreenX + sweep, backY + 145 - flutter);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(goalScreenX, frontY);
    ctx.quadraticCurveTo(goalScreenX + sweep * 0.65, frontY - 75 - flutter, goalScreenX + sweep, frontY - 145 + flutter);
    ctx.stroke();
  }

  ctx.fillStyle = '#d83a4a';
  ctx.fillRect(goalScreenX - 11, 1470, 22, 142);
  ctx.fillStyle = '#ffd66b';
  ctx.fillRect(goalScreenX - 16, 1462, 32, 14);
  ctx.restore();
}

function drawLaneObstacles(state, laneIndex, cameraX, layer = 'back') {
  const laneId = state.racersOrder[laneIndex];
  const cfg = LANE_CONFIG[laneIndex];
  const trackPx = state.trackLengthPx || (state.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;

  for (const obstacle of state.obstacles) {
    if (obstacle.lane !== laneId) continue;
    const screenX = Math.round(obstacle.progress * trackPx - cameraX);
    if (screenX < -380 || screenX > CANVAS_W + 380) continue;

    const kind = obstacle.kind || 'kirikabu';
    const obsSpec = OBSTACLE_SPECS[kind] ?? OBSTACLE_SPECS.kirikabu;
    const isDepth = Boolean(obsSpec.depth);
    if (!isDepth && layer === 'front') continue;

    const imgUrl = resolveAssetUrl(obsSpec.path);
    const img = imageCache.get(imgUrl);

    if (isDepth) {
      const drawSize = laneIndex === 0 ? obsSpec.backSize : obsSpec.frontSize;
      const footPx = drawSize * obsSpec.footRatio;
      let bonkShakeX = 0;
      if (obstacle.hit && obstacle.hitAtMs !== null) {
        const sinceHit = clamp((state.timeMs - obstacle.hitAtMs) / 420, 0, 1);
        bonkShakeX = Math.sin(sinceHit * Math.PI * 6) * 9 * (1 - sinceHit);
      }
      ctx.save();
      if (layer === 'back') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(screenX, cfg.groundY + 6, drawSize * 0.28, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (img && img.width > 0 && img.height > 0) {
        const frame = layer === 'back' ? 0 : 1;
        const fw = img.width / 2;
        const fh = img.height;
        const drawX = Math.round(screenX + bonkShakeX - drawSize / 2);
        const drawY = Math.round(cfg.groundY + 14 - footPx);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, frame * fw, 0, fw, fh, drawX, drawY, drawSize, drawSize);
        ctx.imageSmoothingEnabled = true;
      }
      ctx.restore();
      continue;
    }

    const drawSize = Math.round(cfg.obstacleH * (obsSpec.scale ?? 1.0));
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
  const form = racer.form || 'uniform';

  if (state.phase === 'thinking') {
    const img = imageCache.get(getThinkingUrl('zora', state.scenario));
    const count = detectThinkingFrames(img, spec.thinkingFrames);
    const frame = Math.floor((state.phaseTimeMs + racer.lane * 260) / 170) % count;
    return { img, frame, count, footRatio: spec.thinkingFootRatio, isThinking: true };
  }

  // Active 8-frame evolution animation (sweatsuit -> uniform or uniform -> scooter)
  if (racer.powerUp) {
    const transKey = `${racer.powerUp.fromForm}->${racer.powerUp.toForm}`;
    const trans = ZORA_TRANSITION_ASSETS[transKey];
    if (trans) {
      const img = imageCache.get(resolveAssetUrl(trans.path));
      const p = clamp(racer.powerUp.elapsedMs / racer.powerUp.durationMs, 0, 0.999);
      const frame = Math.min(trans.frames - 1, Math.floor(p * trans.frames));
      return { img, frame, count: trans.frames, footRatio: trans.footRatio, isThinking: false };
    }
  }

  const formCfg = ZORA_FORM_ASSETS[form] ?? ZORA_FORM_ASSETS.uniform;

  if (state.phase === 'countdown') {
    if (form === 'scooter') {
      const img = imageCache.get(resolveAssetUrl(formCfg.ride));
      return { img, frame: 0, count: formCfg.rideFrames, footRatio: formCfg.footRatio, isThinking: false };
    }
    const img = imageCache.get(resolveAssetUrl(formCfg.walk));
    return { img, frame: 0, count: formCfg.walkFrames, footRatio: formCfg.footRatio, isThinking: false };
  }

  if (racer.hitMs > 0) {
    const img = imageCache.get(resolveAssetUrl(formCfg.damage));
    const count = formCfg.damageFrames;
    const seq = count >= 7 ? [0, 1, 2, 3, 2] : [0, 1, 2, 1];
    const idx = seq[Math.floor(state.timeMs / 95) % seq.length];
    return { img, frame: idx, count, footRatio: formCfg.footRatio, isThinking: false };
  }

  if (form === 'scooter') {
    const img = imageCache.get(resolveAssetUrl(formCfg.ride));
    if (state.phase === 'finish' && state.winner === racer.id) {
      const hopCycle = Math.floor(state.phaseTimeMs / 160) % 4;
      const frame = hopCycle === 1 || hopCycle === 2 ? 7 : 2;
      return { img, frame, count: formCfg.rideFrames, footRatio: formCfg.footRatio, isThinking: false, victoryHopY: hopCycle === 1 || hopCycle === 2 ? -22 : 0 };
    }
    if (racer.airborne) {
      let frame = 7;
      if (racer.vy < -0.0072) frame = 4;
      else if (racer.vy < -0.0032) frame = 5;
      else if (racer.vy < 0.0028) frame = 7;
      else if (racer.vy < 0.007) frame = 8;
      else frame = 9;
      return { img, frame, count: formCfg.rideFrames, footRatio: formCfg.footRatio, isThinking: false };
    }
    if (racer.landMs > 0) {
      return { img, frame: 9, count: formCfg.rideFrames, footRatio: formCfg.footRatio, isThinking: false };
    }
    const seq = formCfg.rideCycle;
    const frame = state.phase === 'finish' && state.phaseTimeMs >= 420
      ? 0
      : seq[Math.floor(state.raceTimeMs / 72) % seq.length];
    return { img, frame, count: formCfg.rideFrames, footRatio: formCfg.footRatio, isThinking: false };
  }

  if (state.phase === 'finish' && state.winner === racer.id) {
    const hopCycle = Math.floor(state.phaseTimeMs / 180) % 4;
    if (hopCycle === 1 || hopCycle === 2) {
      const img = imageCache.get(resolveAssetUrl(formCfg.jump));
      return { img, frame: hopCycle === 1 ? 3 : 4, count: formCfg.jumpFrames, footRatio: formCfg.footRatio, isThinking: false, victoryHopY: -26 };
    }
    const img = imageCache.get(resolveAssetUrl(formCfg.walk));
    return { img, frame: 0, count: formCfg.walkFrames, footRatio: formCfg.footRatio, isThinking: false };
  }

  if (racer.airborne) {
    const img = imageCache.get(resolveAssetUrl(formCfg.jump));
    let frame = 4;
    if (racer.vy < -0.0072) frame = 1;
    else if (racer.vy < -0.0032) frame = 2;
    else if (racer.vy < 0.0028) frame = 4;
    else if (racer.vy < 0.007) frame = 5;
    else frame = 6;
    return { img, frame, count: formCfg.jumpFrames, footRatio: formCfg.footRatio, isThinking: false };
  }

  if (racer.landMs > 0) {
    const img = imageCache.get(resolveAssetUrl(formCfg.jump));
    return { img, frame: 6, count: formCfg.jumpFrames, footRatio: formCfg.footRatio, isThinking: false };
  }

  const img = imageCache.get(resolveAssetUrl(formCfg.walk));
  if (state.phase === 'finish') {
    const coasting = state.phaseTimeMs < 420;
    const frame = coasting ? formCfg.walkCycle[Math.floor(state.timeMs / 110) % formCfg.walkCycle.length] : 0;
    return { img, frame, count: formCfg.walkFrames, footRatio: formCfg.footRatio, isThinking: false };
  }
  const frame = formCfg.walkCycle[Math.floor(state.raceTimeMs / 88) % formCfg.walkCycle.length];
  return { img, frame, count: formCfg.walkFrames, footRatio: formCfg.footRatio, isThinking: false };
}

function selectAmaterasuFamilyFrame(racer, state) {
  const spec = CHARACTER_SPECS[racer.id];
  const form = racer.form || racer.id;

  if (state.phase === 'thinking') {
    const img = imageCache.get(getThinkingUrl(racer.id, state.scenario));
    const count = detectThinkingFrames(img, spec.thinkingFrames);
    const frame = Math.floor((state.phaseTimeMs + racer.lane * 260) / 170) % count;
    return { img, frame, count, footRatio: spec.thinkingFootRatio, isThinking: true };
  }

  // Blazing aura power-up transition (frame 9 in old form -> frame 10 in new form!)
  if (racer.powerUp) {
    const p = clamp(racer.powerUp.elapsedMs / racer.powerUp.durationMs, 0, 1);
    const activeForm = p < 0.55 ? racer.powerUp.fromForm : racer.powerUp.toForm;
    const formCfg = AMATERASU_FORM_ASSETS[activeForm] ?? AMATERASU_FORM_ASSETS.lux;
    const img = imageCache.get(resolveAssetUrl(formCfg.strip));
    const frame = p < 0.55 ? AMATERASU_FRAMES.powerUp : AMATERASU_FRAMES.celebrate;
    return { img, frame, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }

  const formCfg = AMATERASU_FORM_ASSETS[form] ?? AMATERASU_FORM_ASSETS.lux;
  const img = imageCache.get(resolveAssetUrl(formCfg.strip));

  if (state.phase === 'countdown') {
    return { img, frame: AMATERASU_FRAMES.stand, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }
  if (racer.hitMs > 0) {
    const frame = racer.hitMs > 230 ? AMATERASU_FRAMES.hit : AMATERASU_FRAMES.fall;
    return { img, frame, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }
  if (state.phase === 'finish' && state.winner === racer.id) {
    const frame = state.phaseTimeMs > 260 ? AMATERASU_FRAMES.celebrate : AMATERASU_FRAMES.walk[Math.floor(state.timeMs / 95) % 4];
    const victoryHopY = state.phaseTimeMs > 260 ? -Math.abs(Math.sin((state.phaseTimeMs - 260) * 0.008)) * 18 : 0;
    return { img, frame, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false, victoryHopY };
  }
  if (racer.airborne) {
    return { img, frame: AMATERASU_FRAMES.jump, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }
  if (racer.landMs > 0) {
    return { img, frame: AMATERASU_FRAMES.land, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }
  if (state.phase === 'finish') {
    const coasting = state.phaseTimeMs < 420;
    const frame = coasting ? AMATERASU_FRAMES.walk[Math.floor(state.timeMs / 110) % 4] : AMATERASU_FRAMES.stand;
    return { img, frame, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
  }
  const frame = AMATERASU_FRAMES.walk[Math.floor(state.raceTimeMs / 88) % AMATERASU_FRAMES.walk.length];
  return { img, frame, count: formCfg.frames, footRatio: formCfg.footRatio, isThinking: false };
}

function drawPowerUpAuraBehind(screenX, groundY, jumpOffsetY, racer, spec, timeMs) {
  const isPowered = racer.form === 'super' || racer.form === 'scooter';
  if (!isPowered && !racer.powerUp) return;

  const auraColor = racer.form === 'scooter' || racer.powerUp?.toForm === 'scooter' ? '#5ce1ff' : '#ffd66b';

  // Active transformation light pillar + expanding ring
  if (racer.powerUp) {
    const p = clamp(racer.powerUp.elapsedMs / racer.powerUp.durationMs, 0, 1);
    const fade = Math.sin(p * Math.PI);
    ctx.save();
    ctx.globalAlpha = 0.55 * fade;
    const pillarW = 140 + p * 90;
    const pillarGrad = ctx.createLinearGradient(screenX - pillarW / 2, 0, screenX + pillarW / 2, 0);
    pillarGrad.addColorStop(0, 'rgba(255,255,255,0)');
    pillarGrad.addColorStop(0.5, auraColor);
    pillarGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = pillarGrad;
    ctx.fillRect(screenX - pillarW / 2, groundY - 380, pillarW, 390);

    // Expanding ground shockwave ring
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 7 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.ellipse(screenX, groundY + 2, 55 + p * 115, 16 + p * 28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Persistent powered-up speed aura & horizontal wind streaks during racing
  ctx.save();
  const cy = groundY - 125 + jumpOffsetY;
  const pulse = 84 + Math.sin(timeMs * 0.015) * 10;
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = auraColor;
  ctx.beginPath();
  ctx.arc(screenX, cy, pulse, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal speed lines trailing behind powered racer
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = auraColor;
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const phase = ((timeMs * 0.35 + i * 37) % 100) / 100;
    const lx = screenX - 58 - phase * 95;
    const ly = groundY - 48 - i * 52 + jumpOffsetY;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx - 42 - (i % 2) * 24, ly);
    ctx.stroke();
  }
  ctx.restore();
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

  // Ground shadow + signature lane color ring
  const shadowScale = clamp(1 + racer.y * 0.22, 0.55, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(screenX, cfg.groundY + 4, 56 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = racer.form === 'super' ? '#fff37c' : spec.accent;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(screenX, cfg.groundY + 4, 60 * shadowScale, 17 * shadowScale, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Power-up aura / speed lines behind racer
  if (state.phase === 'racing' || state.phase === 'finish') {
    drawPowerUpAuraBehind(screenX, cfg.groundY, jumpOffsetY, racer, spec, state.timeMs);
  }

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
    } else if (racer.powerUp && Math.floor(racer.powerUp.elapsedMs / 75) % 2 === 0) {
      ctx.filter = 'brightness(1.32)';
    }
    ctx.drawImage(img, Math.floor(selection.frame % selection.count) * fw, 0, fw, fh, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  if (state.phase === 'thinking') {
    drawThinkingBubble(screenX + 54, spriteTopY + 26, state.phaseTimeMs + laneIndex * 700, spec.accent);
  }

  if (racer.powerUp) {
    const p = clamp(racer.powerUp.elapsedMs / racer.powerUp.durationMs, 0, 1);
    const rise = smoothstep(p) * 34;
    const alpha = p > 0.78 ? clamp((1 - p) / 0.22, 0, 1) : 1;
    const calloutColor = racer.powerUp.toForm === 'scooter' ? '#70eeff' : '#ffe470';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const py = spriteTopY - (laneIndex === 0 ? 92 : 34) - rise;
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#181036';
    ctx.strokeText('POWER UP!', screenX, py);
    ctx.fillStyle = calloutColor;
    ctx.fillText('POWER UP!', screenX, py);
    ctx.restore();
  }

  if (racer.hitMs > 0) {
    const pop = smoothstep(1 - racer.hitMs / 460);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hy = spriteTopY - (laneIndex === 0 ? 88 : 24) - pop * 22;
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#2b0916';
    ctx.strokeText('HIT!', screenX, hy);
    ctx.fillStyle = '#ff5478';
    ctx.fillText('HIT!', screenX, hy);
    ctx.restore();
  }

  drawRacerBadge(screenX, laneIndex, spriteTopY, cfg.groundY, spec, cfg.tag, state.winner === racerId && state.phase === 'finish', racer.form);
}

function drawThinkingBubble(x, y, tMs, accent) {
  const floatY = Math.sin(tMs * 0.0055) * 7;
  const pulse = 1 + Math.sin(tMs * 0.009) * 0.06;

  ctx.save();
  ctx.translate(x, y + floatY);
  ctx.scale(pulse, pulse);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(-26, 26, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-16, 14, 9, 0, Math.PI * 2);
  ctx.fill();

  drawRoundRect(-14, -36, 56, 52, 22, 'rgba(18, 15, 38, 0.90)', accent, 4);
  ctx.fillStyle = '#fff';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 14, -9);
  ctx.restore();
}

function drawRacerBadge(screenX, laneIndex, spriteTopY, groundY, spec, tag, isWinner, form) {
  const star = form === 'super' || form === 'scooter' ? ' ★' : '';
  const displayText = `${spec.label}${star}`;
  const pillW = displayText.length > 7 ? 228 : 168;
  const pillH = 42;
  const x = clamp(Math.round(screenX - pillW / 2), 20, CANVAS_W - pillW - 20);
  const y = laneIndex === 0
    ? Math.max(TOP_SAFE_Y + 124, Math.round(spriteTopY - 58))
    : Math.round(groundY + 26);

  const borderColor = isWinner || form === 'super' ? '#ffd66b' : spec.accent;
  ctx.save();
  drawRoundRect(x, y, pillW, pillH, 21, spec.badgeBg, borderColor, 3);

  ctx.fillStyle = borderColor;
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

  ctx.fillStyle = spec.accent;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, x + 16, y + pillH / 2 + 1);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(displayText, x + 52, y + pillH / 2 + 1);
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
    { racer: r0, spec: s0, y: hudY + 28 },
    { racer: r1, spec: s1, y: hudY + 58 },
  ];

  for (const row of rows) {
    ctx.fillStyle = row.spec.accent;
    ctx.beginPath();
    ctx.arc(hudX + 26, row.y, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f3f1ff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.spec.label, hudX + 44, row.y + 1);

    drawRoundRect(railX, row.y - 6, railW, 12, 6, 'rgba(255, 255, 255, 0.14)');
    const fillW = Math.max(12, railW * row.racer.progress);
    drawRoundRect(railX, row.y - 6, fillW, 12, 6, row.spec.accent);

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
  if (state.phase === 'countdown' && state.countdownValue !== null && state.scenario.countdownMs > 0) {
    const beatMs = state.scenario.countdownMs / 3;
    const beatT = clamp((state.phaseTimeMs % beatMs) / beatMs, 0, 1);
    const scale = 1.42 - 0.42 * smoothstep(Math.min(1, beatT * 3.2));
    const alpha = beatT > 0.82 ? clamp((1 - beatT) / 0.18, 0, 1) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(CANVAS_W / 2, 650);

    ctx.strokeStyle = 'rgba(255, 214, 107, 0.55)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 86 + beatT * 78, 0, Math.PI * 2);
    ctx.stroke();

    drawRoundRect(-118, -172, 236, 48, 24, 'rgba(14, 11, 34, 0.84)', '#ffd66b', 3);
    ctx.fillStyle = '#ffd66b';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('READY...', 0, -147);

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

  if (state.phase === 'racing' && state.raceTimeMs < 700) {
    const t = clamp(state.raceTimeMs / 700, 0, 1);
    const scale = 0.72 + 0.52 * smoothstep(Math.min(1, t * 4));
    const alpha = t > 0.55 ? clamp((1 - t) / 0.45, 0, 1) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(CANVAS_W / 2, 650);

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

  if (state.phase === 'finish' && state.winner) {
    const spec = CHARACTER_SPECS[state.winner];
    const pop = smoothstep(Math.min(1, state.phaseTimeMs / 280));
    const scale = 0.78 + 0.22 * pop;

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

  // Back lane (1P): ground & depth back-layer -> 1P racer -> depth front-layer
  drawLaneObstacles(state, 0, cameraX, 'back');
  drawRacer(state, 0, cameraX);
  drawLaneObstacles(state, 0, cameraX, 'front');

  // Front lane (2P): ground & depth back-layer -> 2P racer -> depth front-layer
  drawLaneObstacles(state, 1, cameraX, 'back');
  drawRacer(state, 1, cameraX);
  drawLaneObstacles(state, 1, cameraX, 'front');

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
