import {
  BOTTOM_SAFE_Y,
  CANVAS_H,
  CANVAS_W,
  RENDER_API_VERSION,
  TOP_SAFE_Y,
  clamp,
  smoothstep,
} from '../../../packages/video-render/src/common.js';

export { CANVAS_W, CANVAS_H, TOP_SAFE_Y, BOTTOM_SAFE_Y, RENDER_API_VERSION };

export const STAGE_BACKGROUNDS = {
  1: '../../background/1.webp',
  2: '../../background/2.webp',
  3: '../../background/3.webp',
  4: '../../background/4-01.webp',
  5: '../../background/5-00.webp',
  6: '../../background/6.webp',
  7: '../../background/7.webp',
  8: '../../background/8.webp',
};

export const JP_FONT =
  '"BR Wakaisho", "Klee One", "YuKyokasho", "Hiragino Mincho ProN", "Hiragino Kaku Gothic ProN", "Yu Gothic", serif';
export const UI_FONT =
  'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';

const imageCache = new Map();
let motionCatalogPromise = null;
let motionCatalogData = null;

export function resolveAssetUrl(relativeToCommonPage) {
  return new URL(relativeToCommonPage, import.meta.url).href;
}

export function loadImage(relativeOrHref) {
  const url = relativeOrHref.startsWith('http://') || relativeOrHref.startsWith('https://') || relativeOrHref.startsWith('/')
    ? relativeOrHref
    : resolveAssetUrl(relativeOrHref);
  let promise = imageCache.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(() => resolve(img), () => resolve(img));
        } else {
          resolve(img);
        }
      };
      img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
      img.src = url;
    });
    imageCache.set(url, promise);
  }
  return promise;
}

export async function loadImageMap(entries) {
  const result = {};
  const pairs = Object.entries(entries);
  await Promise.all(
    pairs.map(async ([key, path]) => {
      result[key] = await loadImage(path);
    }),
  );
  return result;
}

export async function loadMotionCatalog() {
  if (motionCatalogData) return motionCatalogData;
  if (!motionCatalogPromise) {
    const url = resolveAssetUrl('../../charactor/motions.json');
    motionCatalogPromise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load motions.json: ${res.status}`);
        return res.json();
      })
      .then((json) => {
        motionCatalogData = json;
        return json;
      });
  }
  return motionCatalogPromise;
}

export function getMotionFrames(catalog, character, clipId) {
  return catalog?.characters?.[character]?.[clipId]?.frames ?? null;
}

export const MOTION_REGISTRATION = {
  'amaterasu/battle-ready': [100, 249, 238],
  'amaterasu/thinking': [63, 246, 224],
  'amaterasu/uppercut': [118, 253, 218],
  'amaterasu/guard': [115, 250, 222],
  'amaterasu/god-speed': [115, 233, 195],
  'amaterasu/beam-cast': [115, 236, 221],
  'amaterasu/holy-ray': [115, 245, 222],
  'amaterasu/purification': [115, 245, 222],
  'zora/battle-ready': [125, 244, 229],
  'zora/thinking': [63, 246, 224],
  'zora/paper-fan-slap-large': [130, 247, 231],
  'zora/fighting-pose': [117, 255, 254],
  'zora/paper-fan-dash': [85, 238, 213],
  'zora/water-gun-sniper': [48, 221, 186],
  'zora/water-gun-medium': [100, 240, 216],
  'zora/scooter-attack': [128, 246, 224],
};

export function drawMotionFrame(ctx, options) {
  const {
    image,
    frames,
    frameIndex = 0,
    x,
    y,
    height = 360,
    facing = 1,
    registrationKey = null,
    rotation = 0,
    alpha = 1,
    tintGlow = null,
  } = options;
  if (!image || !frames || frames.length === 0) return;
  const idx = ((Math.floor(frameIndex) % frames.length) + frames.length) % frames.length;
  const f = frames[idx];
  const reg = registrationKey ? MOTION_REGISTRATION[registrationKey] : null;
  const originX = reg ? reg[0] : (f.originX ?? f.w / 2);
  const originY = reg ? reg[1] : (f.originY ?? f.h);
  const refH = reg ? reg[2] : f.h;
  const scale = height / Math.max(1, refH);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  if (rotation) ctx.rotate(rotation);
  if (tintGlow) {
    ctx.shadowColor = tintGlow;
    ctx.shadowBlur = 26;
  }
  ctx.scale(facing * scale, scale);
  ctx.drawImage(image, f.x, f.y, f.w, f.h, -originX, -originY, f.w, f.h);
  ctx.restore();
}

export function drawStripFrame(ctx, options) {
  const {
    image,
    frameCount,
    frameIndex = 0,
    x,
    y,
    height = 300,
    facing = 1,
    footRatio = 0.94,
    alpha = 1,
    rotation = 0,
    glow = null,
  } = options;
  if (!image || !frameCount) return;
  const fw = image.naturalWidth / frameCount;
  const fh = image.naturalHeight;
  const idx = ((Math.floor(frameIndex) % frameCount) + frameCount) % frameCount;
  const scale = height / Math.max(1, fh);
  const drawW = fw * scale;
  const drawH = fh * scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  if (rotation) ctx.rotate(rotation);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 24;
  }
  ctx.scale(facing, 1);
  ctx.drawImage(
    image,
    idx * fw,
    0,
    fw,
    fh,
    -drawW / 2,
    -drawH * footRatio,
    drawW,
    drawH,
  );
  ctx.restore();
}

export function drawTopSafeZone(ctx, topColor = '#090716', bottomColor = '#15102c') {
  const grad = ctx.createLinearGradient(0, 0, 0, TOP_SAFE_Y);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, TOP_SAFE_Y);

  // Subtle gold hairline separating header overlay zone from game viewport
  const lineGrad = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
  lineGrad.addColorStop(0, 'rgba(255, 214, 107, 0.08)');
  lineGrad.addColorStop(0.5, 'rgba(255, 214, 107, 0.36)');
  lineGrad.addColorStop(1, 'rgba(255, 214, 107, 0.08)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, TOP_SAFE_Y - 2, CANVAS_W, 2);
}

export function drawBottomSafeZone(ctx, topColor = '#120d22', bottomColor = '#070612') {
  const grad = ctx.createLinearGradient(0, BOTTOM_SAFE_Y, 0, CANVAS_H);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, BOTTOM_SAFE_Y, CANVAS_W, CANVAS_H - BOTTOM_SAFE_Y);

  // Soft fade into the safe zone
  const fade = ctx.createLinearGradient(0, BOTTOM_SAFE_Y - 40, 0, BOTTOM_SAFE_Y + 12);
  fade.addColorStop(0, 'rgba(10, 8, 22, 0)');
  fade.addColorStop(1, topColor);
  ctx.fillStyle = fade;
  ctx.fillRect(0, BOTTOM_SAFE_Y - 40, CANVAS_W, 52);
}

export function drawCoverImage(ctx, img, x, y, w, h, scrollX = 0, mirrorWrap = false) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawY = y + (h - drawH) * 0.5;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;

  if (scrollX === 0) {
    const drawX = x + (w - drawW) * 0.5;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    const tileW = drawW;
    const period = mirrorWrap ? tileW * 2 : tileW;
    const offset = ((scrollX % period) + period) % period;
    for (let cursor = x - offset; cursor < x + w + tileW; cursor += tileW) {
      const tileIndex = Math.round((cursor - (x - offset)) / tileW);
      if (mirrorWrap && tileIndex % 2 === 1) {
        ctx.save();
        ctx.translate(cursor + tileW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, drawY, tileW, drawH);
        ctx.restore();
      } else {
        ctx.drawImage(img, cursor, drawY, tileW, drawH);
      }
    }
  }
  ctx.restore();
}

export function drawRoundRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 4) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawStrokedText(ctx, text, x, y, options = {}) {
  const {
    font = `900 56px ${UI_FONT}`,
    fill = '#ffffff',
    stroke = '#100a24',
    lineWidth = 10,
    align = 'center',
    baseline = 'middle',
    maxWidth = undefined,
    shadowColor = null,
    shadowBlur = 0,
  } = options;
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  if (shadowColor) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlur;
  }
  if (stroke && lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    if (maxWidth) ctx.strokeText(text, x, y, maxWidth);
    else ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  if (maxWidth) ctx.fillText(text, x, y, maxWidth);
  else ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawConfetti(ctx, elapsedMs, accent = '#ffd66b', count = 38) {
  const colors = ['#ffd66b', accent, '#ffffff', '#ff6b91', '#7cffb2', '#5ce1ff'];
  const t = Math.max(0, elapsedMs) / 1000;
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const seedAngle = (i * 137.5 * Math.PI) / 180;
    const baseX = ((i * 97 + 60) % (CANVAS_W - 120)) + 60;
    const startY = TOP_SAFE_Y + 30 + ((i * 53) % 190);
    const fallY = startY + t * (250 + (i % 5) * 75);
    if (fallY > BOTTOM_SAFE_Y - 30) continue;
    const swayX = baseX + Math.sin(t * 4.5 + i) * 34;
    const rot = seedAngle + t * (3.2 + (i % 4));
    ctx.save();
    ctx.translate(swayX, fallY);
    ctx.rotate(rot);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-10, -5, 20, 10);
    ctx.restore();
  }
  ctx.restore();
}

export function drawSpeedLines(ctx, centerX, centerY, timeMs, color = 'rgba(255, 232, 130, 0.35)', count = 24, minR = 160, maxR = 760) {
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i += 1) {
    const ang = (i / count) * Math.PI * 2 + (timeMs * 0.0007);
    const pulse = 0.65 + 0.35 * Math.sin(i * 2.3 + timeMs * 0.015);
    ctx.lineWidth = 3 + (i % 4) * 2.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * minR, Math.sin(ang) * minR);
    ctx.lineTo(Math.cos(ang) * (minR + (maxR - minR) * pulse), Math.sin(ang) * (minR + (maxR - minR) * pulse));
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCountdownCallout(ctx, value, beatProgress, y = 650) {
  if (!value) return;
  const pop = smoothstep(Math.min(1, beatProgress / 0.28));
  const scale = 1.32 - 0.32 * pop;
  const alpha = beatProgress > 0.84 ? clamp((1 - beatProgress) / 0.16, 0, 1) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(CANVAS_W / 2, y);
  ctx.scale(scale, scale);
  drawStrokedText(ctx, String(value), 0, 0, {
    font: `900 180px ${UI_FONT}`,
    fill: '#ffe98a',
    stroke: '#160d30',
    lineWidth: 20,
    shadowColor: 'rgba(255, 198, 66, 0.65)',
    shadowBlur: 32,
  });
  ctx.restore();
}

export function drawWinnerBanner(ctx, title, subtitle, elapsedMs, accent = '#ffd66b', y = 650) {
  const pop = smoothstep(Math.min(1, Math.max(0, elapsedMs) / 280));
  const scale = 0.78 + 0.22 * pop;
  ctx.save();
  ctx.translate(CANVAS_W / 2, y);
  ctx.scale(scale, scale);
  drawRoundRect(ctx, -340, -112, 680, 224, 38, 'rgba(14, 10, 34, 0.90)', accent, 7);
  drawStrokedText(ctx, title, 0, -44, {
    font: `900 42px ${UI_FONT}`,
    fill: '#ffd66b',
    stroke: '#0b081c',
    lineWidth: 8,
  });
  drawStrokedText(ctx, subtitle, 0, 34, {
    font: `900 76px ${UI_FONT}`,
    fill: accent,
    stroke: '#0b081c',
    lineWidth: 10,
    maxWidth: 620,
  });
  ctx.restore();
}

export function mountVideoRenderer({
  gameId,
  canvasId = 'stage',
  defaultScenario,
  normalizeScenario,
  createSimulation,
  preloadAssets,
  renderFrame,
}) {
  const canvas = document.getElementById(canvasId);
  const ctx = canvas.getContext('2d');
  const errorBox = document.getElementById('error');

  let scenario = null;
  let simulation = null;
  let assets = null;
  let assetsReady = false;
  let assetsPromise = Promise.resolve();
  let loadEpoch = 0;
  let animationId = 0;
  let lastPreviewNow = 0;

  async function resolveScenario(input) {
    if (typeof input === 'string') {
      const res = await fetch(input, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Scenario request failed: ${res.status}`);
      return normalizeScenario(await res.json());
    }
    return normalizeScenario(input ?? defaultScenario);
  }

  function startAssetPreload(activeScenario, epoch) {
    assetsReady = false;
    assetsPromise = Promise.resolve(preloadAssets(activeScenario)).then((loaded) => {
      if (epoch !== loadEpoch) return;
      assets = loaded;
      assetsReady = true;
    });
    return assetsPromise;
  }

  async function loadScenario(input) {
    const epoch = ++loadEpoch;
    const resolved = await resolveScenario(input);
    if (epoch !== loadEpoch) return structuredClone(resolved);
    scenario = resolved;
    simulation = null;
    startAssetPreload(scenario, epoch);
    return structuredClone(scenario);
  }

  async function whenAssetsReady() {
    if (!scenario) {
      const epoch = ++loadEpoch;
      scenario = normalizeScenario(defaultScenario);
      startAssetPreload(scenario, epoch);
    }
    await assetsPromise;
  }

  async function initialize() {
    const epoch = loadEpoch;
    await whenAssetsReady();
    if (epoch !== 0 && epoch !== loadEpoch) return simulation?.getState() ?? null;
    simulation = createSimulation(scenario);
    render();
    return simulation.getState();
  }

  function render() {
    if (!assetsReady || !simulation) return false;
    const state = simulation.getState();
    renderFrame(ctx, state, assets, scenario);
    return true;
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

  const api = {
    version: RENDER_API_VERSION,
    gameId,
    loadScenario,
    whenAssetsReady,
    initialize,
    step,
    render,
    getState: () => simulation?.getState() ?? null,
    isFinished: () => simulation?.finished ?? false,
    drainAudioEvents: () => simulation?.drainAudioEvents() ?? [],
  };

  window.KamiGameVideoRender = api;
  window.KamiQuizRaceRender = api;

  const params = new URLSearchParams(location.search);
  const showError = (error) => {
    if (errorBox) {
      errorBox.style.display = 'block';
      errorBox.textContent = String(error);
    }
    console.error(error);
  };

  if (params.get('manual') !== '1') {
    loadScenario(params.get('scenario') || defaultScenario)
      .then(initialize)
      .then(() => startPreview())
      .catch(showError);
  } else if (params.get('scenario')) {
    const bootEpoch = loadEpoch + 1;
    loadScenario(params.get('scenario'))
      .then(() => {
        if (loadEpoch === bootEpoch) return initialize();
        return null;
      })
      .catch(showError);
  }

  return api;
}
