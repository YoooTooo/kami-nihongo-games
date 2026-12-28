(() => {
  'use strict';

  const CARD_WIDTH = 1200;
  const CARD_HEIGHT = 675;
  const imageCache = new Map();
  const renderedCache = new Map();

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (typeof src !== 'string') return Promise.resolve(src);
    let pending = imageCache.get(src);
    if (!pending) {
      pending = new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });
      imageCache.set(src, pending);
    }
    return pending;
  }

  function stripSolidWhiteBg(img) {
    if (!img || img instanceof HTMLCanvasElement) return img;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return img;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return img;
    ctx.drawImage(img, 0, 0);
    try {
      const pic = ctx.getImageData(0, 0, w, h);
      const data = pic.data;
      const total = w * h;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 255) return c;
      }
      const seen = new Uint8Array(total);
      const stack = new Int32Array(total);
      let top = 0;
      const pale = idx => {
        const p = idx * 4;
        return (data[p] > 238 && data[p + 1] > 238 && data[p + 2] > 238)
          || (data[p] < 35 && data[p + 1] > 225 && data[p + 2] > 225);
      };
      const push = idx => {
        if (idx >= 0 && idx < total && !seen[idx] && pale(idx)) {
          seen[idx] = 1;
          stack[top++] = idx;
        }
      };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 1; y < h - 1; y++) { push(y * w); push(y * w + w - 1); }
      while (top) {
        const idx = stack[--top];
        const x = idx % w;
        data[idx * 4 + 3] = 0;
        if (x > 0) push(idx - 1);
        if (x < w - 1) push(idx + 1);
        push(idx - w);
        push(idx + w);
      }
      ctx.putImageData(pic, 0, 0);
    } catch (_) { /* Keep original image if canvas is tainted */ }
    return c;
  }

  function drawCoverBackground(ctx, img, w, h, fallbackGradient) {
    const sw = img?.naturalWidth || img?.width || 0;
    const sh = img?.naturalHeight || img?.height || 0;
    if (img && sw > 0 && sh > 0) {
      const srcRatio = sw / sh;
      const dstRatio = w / h;
      let sx = 0, sy = 0, cw = sw, ch = sh;
      if (srcRatio > dstRatio) {
        cw = sh * dstRatio;
        sx = (sw - cw) * 0.5;
      } else {
        ch = sw / dstRatio;
        // Anchor toward the lower part so the scenic ground/road stays visible.
        sy = Math.max(0, (sh - ch) * 0.72);
      }
      ctx.drawImage(img, sx, sy, cw, ch, 0, 0, w, h);
      return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, fallbackGradient?.[0] || '#4b79b2');
    g.addColorStop(1, fallbackGradient?.[1] || '#1e1934');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function drawWaveBridge(ctx, groundY, w, h) {
    const plankW = 62;
    ctx.save();
    ctx.fillStyle = '#241711';
    ctx.fillRect(0, groundY - 7, w, h - groundY + 7);
    ctx.fillStyle = '#ad7746';
    ctx.fillRect(0, groundY - 5, w, 9);
    for (let x = 0; x < w + plankW; x += plankW) {
      const alt = Math.floor(x / plankW) % 2 === 0;
      ctx.fillStyle = alt ? '#704525' : '#80512c';
      ctx.fillRect(x, groundY + 4, plankW - 3, h - groundY - 4);
      ctx.strokeStyle = 'rgba(36, 19, 12, 0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + plankW - 3, groundY + 4);
      ctx.lineTo(x + plankW - 3, h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(230, 181, 105, 0.24)';
      ctx.fillRect(x + 7, groundY + 14, plankW - 18, 3);
    }
    ctx.fillStyle = '#3b2418';
    ctx.fillRect(0, groundY + 54, w, 12);
    ctx.fillStyle = '#bb8150';
    ctx.fillRect(0, groundY + 54, w, 4);
    for (let x = 30; x < w; x += 124) {
      ctx.fillStyle = '#d2a16b';
      ctx.beginPath();
      ctx.arc(x, groundY + 28, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSageCloudPath(ctx, groundY, w) {
    const spacing = 54;
    ctx.save();
    ctx.shadowColor = 'rgba(205, 239, 255, 0.78)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgba(246, 252, 255, 0.9)';
    ctx.fillRect(0, groundY - 4, w, 24);
    for (let x = -spacing; x < w + spacing; x += spacing) {
      ctx.beginPath();
      ctx.arc(x, groundY + 4, 21, 0, Math.PI * 2);
      ctx.arc(x + 21, groundY - 2, 16, 0, Math.PI * 2);
      ctx.arc(x + 40, groundY + 7, 19, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(157, 217, 239, 0.72)';
    ctx.fillRect(0, groundY + 20, w, 4);
    ctx.restore();
  }

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  function fitFont(ctx, text, maxWidth, startSize, minSize, family) {
    let size = startSize;
    while (size > minSize) {
      ctx.font = `900 ${size}px ${family}`;
      if (ctx.measureText(text).width <= maxWidth) break;
      size -= 2;
    }
    ctx.font = `900 ${size}px ${family}`;
    return size;
  }

  async function resolveCharacterEntry(asset) {
    if (!asset) return null;
    const raw = asset.canvas || await loadImage(asset.src);
    if (!raw) return null;
    const drawable = asset.stripWhiteBg === false ? raw : stripSolidWhiteBg(raw);
    const frameW = asset.frameWidth || drawable.width || 256;
    const frameH = asset.frameHeight || drawable.height || 256;
    const sx = asset.sx != null ? asset.sx : (asset.frameIndex || 0) * frameW;
    const sy = asset.sy != null ? asset.sy : 0;
    return {
      drawable,
      sx,
      sy,
      sw: frameW,
      sh: frameH,
      aura: asset.aura || null,
      groundOffsetRatio: asset.groundOffsetRatio || 0,
      scale: asset.scale || 1,
    };
  }

  function buildCacheKey(data) {
    return JSON.stringify({
      gameId: data.gameId,
      language: data.language,
      achievementMessage: data.achievementMessage,
      primaryMetric: data.primaryMetric,
      secondaryMetrics: data.secondaryMetrics,
      learningCategory: data.learningCategory,
      bg: typeof data.backgroundAsset === 'string' ? data.backgroundAsset : data.backgroundAsset?.src,
      stageDecoration: data.stageDecoration,
      char: Array.isArray(data.characterAsset)
        ? data.characterAsset.map(c => `${c?.src || 'canvas'}:${c?.frameIndex || 0}:${c?.aura || ''}`)
        : `${data.characterAsset?.src || 'canvas'}:${data.characterAsset?.frameIndex || 0}:${data.characterAsset?.aura || ''}`,
      achievements: data.achievements || [],
    });
  }

  function renderShareCard(data) {
    const key = buildCacheKey(data);
    if (renderedCache.has(key)) return renderedCache.get(key);

    const promise = (async () => {
      const bgSpec = typeof data.backgroundAsset === 'string'
        ? { src: data.backgroundAsset }
        : (data.backgroundAsset || {});
      const charList = Array.isArray(data.characterAsset)
        ? data.characterAsset
        : data.characterAsset ? [data.characterAsset] : [];

      const [bgImg, logoImg, ...chars] = await Promise.all([
        bgSpec.canvas ? Promise.resolve(bgSpec.canvas) : loadImage(bgSpec.src),
        loadImage(data.brandLogoSrc || 'asset/brand/kamixnihongo.png'),
        ...charList.map(resolveCharacterEntry),
      ]);

      const canvas = document.createElement('canvas');
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      // 1. Scenic Stage Background (~60%+ visual protagonist)
      drawCoverBackground(ctx, bgImg, CARD_WIDTH, CARD_HEIGHT, bgSpec.fallbackSky);

      const groundY = Math.round(CARD_HEIGHT * 0.855);
      if (data.stageDecoration === 'wave-bridge') {
        drawWaveBridge(ctx, groundY, CARD_WIDTH, CARD_HEIGHT);
      } else if (data.stageDecoration === 'sage-cloud') {
        drawSageCloudPath(ctx, groundY, CARD_WIDTH);
      } else {
        // Subtle atmospheric depth near the bottom road so the scenery stays crisp.
        const groundGrad = ctx.createLinearGradient(0, groundY - 12, 0, CARD_HEIGHT);
        groundGrad.addColorStop(0, 'rgba(18, 14, 28, 0)');
        groundGrad.addColorStop(1, 'rgba(18, 14, 28, 0.34)');
        ctx.fillStyle = groundGrad;
        ctx.fillRect(0, groundY - 12, CARD_WIDTH, CARD_HEIGHT - groundY + 12);
      }

      // Soft right-side scenic readability veil (keeps left/center scenery vivid and open)
      const sideVeil = ctx.createLinearGradient(CARD_WIDTH * 0.42, 0, CARD_WIDTH, 0);
      sideVeil.addColorStop(0, 'rgba(17, 13, 30, 0)');
      sideVeil.addColorStop(0.55, 'rgba(17, 13, 30, 0.56)');
      sideVeil.addColorStop(1, 'rgba(17, 13, 30, 0.82)');
      ctx.fillStyle = sideVeil;
      ctx.fillRect(CARD_WIDTH * 0.42, 0, CARD_WIDTH * 0.58, CARD_HEIGHT);

      // Gentle top sky gradient so top logo/badges read cleanly on bright skies
      const topVeil = ctx.createLinearGradient(0, 0, 0, 140);
      topVeil.addColorStop(0, 'rgba(16, 12, 28, 0.42)');
      topVeil.addColorStop(1, 'rgba(16, 12, 28, 0)');
      ctx.fillStyle = topVeil;
      ctx.fillRect(0, 0, CARD_WIDTH, 140);

      // 2. Character(s) standing naturally inside the scenery (~20% visual weight)
      const validChars = chars.filter(Boolean);
      validChars.forEach((entry, idx) => {
        const isPair = validChars.length > 1;
        const baseSize = isPair ? 250 : 300;
        const drawH = Math.round(baseSize * entry.scale);
        const drawW = Math.round(drawH * (entry.sw / entry.sh));
        const cx = isPair ? (idx === 0 ? 235 : 420) : 295;
        const footY = groundY + 10 + Math.round(drawH * entry.groundOffsetRatio);

        ctx.save();
        // Ground contact shadow
        ctx.fillStyle = 'rgba(14, 10, 24, 0.36)';
        ctx.beginPath();
        ctx.ellipse(cx, groundY + 6, drawW * 0.28, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Optional evolution aura glow
        if (entry.aura) {
          ctx.save();
          const auraGrad = ctx.createRadialGradient(cx, footY - drawH * 0.48, 18, cx, footY - drawH * 0.48, drawH * 0.52);
          auraGrad.addColorStop(0, `${entry.aura}66`);
          auraGrad.addColorStop(1, `${entry.aura}00`);
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(cx, footY - drawH * 0.48, drawH * 0.52, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(entry.drawable, entry.sx, entry.sy, entry.sw, entry.sh, Math.round(cx - drawW / 2), Math.round(footY - drawH), drawW, drawH);
        ctx.restore();
      });

      // 3. Top-left Brand Logo (actual asset/brand/kamixnihongo.png) & Game/Category pill
      const pad = 34;
      if (logoImg && logoImg.naturalWidth > 0) {
        const pillW = 248;
        const pillH = 74;
        ctx.save();
        roundedRect(ctx, pad, pad, pillW, pillH, 16);
        ctx.fillStyle = 'rgba(255, 250, 238, 0.93)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 214, 106, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        const padLogo = 10;
        const maxW = pillW - padLogo * 2;
        const maxH = pillH - 8;
        const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
        const lw = logoImg.naturalWidth * ratio;
        const lh = logoImg.naturalHeight * ratio;
        ctx.drawImage(logoImg, pad + (pillW - lw) / 2, pad + (pillH - lh) / 2, lw, lh);
        ctx.restore();
      } else {
        ctx.save();
        roundedRect(ctx, pad, pad, 240, 56, 12);
        ctx.fillStyle = 'rgba(23, 21, 38, 0.84)';
        ctx.fill();
        ctx.fillStyle = '#ffd562';
        ctx.font = '900 22px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Kami × Nihongo', pad + 18, pad + 36);
        ctx.restore();
      }

      // Game name & Learning Category tag cleanly under the logo
      const tagText = [data.gameName, data.learningCategory].filter(Boolean).join('  ·  ');
      if (tagText) {
        ctx.save();
        ctx.font = '800 18px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
        const tw = Math.min(540, ctx.measureText(tagText).width + 28);
        roundedRect(ctx, pad, pad + 84, tw, 36, 999);
        ctx.fillStyle = 'rgba(20, 16, 34, 0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 244, 205, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fff4cd';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, pad + 14, pad + 102, tw - 28);
        ctx.restore();
      }

      // 4. Top-right Special Achievement Badges (only if achieved: NEW RECORD! / PERFECT!)
      const badges = Array.isArray(data.achievements) ? data.achievements.filter(Boolean) : [];
      if (badges.length) {
        ctx.save();
        ctx.font = '900 19px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        let rx = CARD_WIDTH - pad;
        for (let i = badges.length - 1; i >= 0; i--) {
          const badge = badges[i];
          const label = typeof badge === 'string' ? badge : badge.label;
          const kind = typeof badge === 'string' ? (label.toUpperCase().includes('PERFECT') ? 'perfect' : 'record') : (badge.kind || 'record');
          const bw = ctx.measureText(label).width + 32;
          const bx = rx - bw;
          roundedRect(ctx, bx, pad, bw, 42, 999);
          ctx.fillStyle = kind === 'perfect' ? '#3bd69e' : '#ffd257';
          ctx.fill();
          ctx.strokeStyle = '#fff9e6';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.fillStyle = '#1b1429';
          ctx.textAlign = 'center';
          ctx.fillText(label, bx + bw / 2, pad + 22);
          rx = bx - 10;
        }
        ctx.restore();
      }

      // 5. Right-side Achievement & Stats Overlay (clean, legible, non-report-card feel)
      const panelX = 640;
      const panelW = CARD_WIDTH - panelX - pad;
      const panelY = badges.length ? 102 : 76;
      const panelH = 478;

      ctx.save();
      roundedRect(ctx, panelX, panelY, panelW, panelH, 24);
      ctx.fillStyle = 'rgba(20, 16, 34, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 244, 205, 0.48)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const innerX = panelX + 30;
      const innerW = panelW - 60;
      const centerX = panelX + panelW / 2;

      // Praise Message
      const praise = data.achievementMessage || 'Great job!';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      fitFont(ctx, praise, innerW, 40, 22, '"Hiragino Kaku Gothic ProN", system-ui, sans-serif');
      ctx.fillStyle = '#ffdf73';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 8;
      ctx.fillText(praise, centerX, panelY + 64);
      ctx.shadowBlur = 0;

      // Subtle divider
      ctx.fillStyle = 'rgba(255, 223, 115, 0.32)';
      ctx.fillRect(innerX + 24, panelY + 84, innerW - 48, 2);

      // Primary Metric Hero
      const primary = data.primaryMetric || { label: 'SCORE', value: '0' };
      ctx.fillStyle = '#d7cce8';
      ctx.font = '800 18px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
      ctx.fillText(String(primary.label).toUpperCase(), centerX, panelY + 124);

      const primaryValueText = String(primary.value);
      fitFont(ctx, primaryValueText, innerW, 88, 46, '"Courier New", system-ui, sans-serif');
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(255, 201, 74, 0.35)';
      ctx.shadowBlur = 14;
      ctx.fillText(primaryValueText, centerX, panelY + 212);
      ctx.shadowBlur = 0;

      if (primary.unit) {
        ctx.fillStyle = '#ffe599';
        ctx.font = '800 20px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
        ctx.fillText(String(primary.unit), centerX, panelY + 244);
      }

      // Secondary Metrics Grid (up to 4 compact pills, 2 columns)
      const metrics = (data.secondaryMetrics || []).slice(0, 4);
      if (metrics.length) {
        const cols = metrics.length === 1 ? 1 : 2;
        const gap = 14;
        const cellW = (innerW - gap * (cols - 1)) / cols;
        const cellH = 84;
        const startY = panelY + (primary.unit ? 266 : 250);
        metrics.forEach((metric, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const isLastOdd = metrics.length % 2 === 1 && idx === metrics.length - 1;
          const x = innerX + (isLastOdd ? 0 : col * (cellW + gap));
          const w = isLastOdd ? innerW : cellW;
          const y = startY + row * (cellH + gap);

          roundedRect(ctx, x, y, w, cellH, 14);
          ctx.fillStyle = 'rgba(42, 33, 66, 0.82)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 244, 205, 0.28)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = '#cfc3e2';
          ctx.font = '800 14px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
          ctx.fillText(String(metric.label), x + w / 2, y + 28, w - 16);

          fitFont(ctx, String(metric.value), w - 20, 28, 17, '"Hiragino Kaku Gothic ProN", system-ui, sans-serif');
          ctx.fillStyle = '#fff4cd';
          ctx.fillText(String(metric.value), x + w / 2, y + 64, w - 16);
        });
      }
      ctx.restore();

      // 6. Footer brand URL & hashtags cleanly along bottom-right
      ctx.save();
      ctx.textAlign = 'right';
      ctx.font = '800 18px "Courier New", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 244, 205, 0.92)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 6;
      const footerHost = (data.displayUrl || 'kamixnihongo.com');
      const footerTags = (data.hashtags || ['#LearnJapanese', '#KamiNihongo']).join('  ');
      ctx.fillText(`${footerHost}   ·   ${footerTags}`, CARD_WIDTH - pad, CARD_HEIGHT - 22);
      ctx.restore();

      const blob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/png'));
      const filename = `kami-nihongo-${data.gameId || 'game'}-result.png`;
      let file = null;
      try {
        if (blob && typeof File !== 'undefined') {
          file = new File([blob], filename, { type: 'image/png' });
        }
      } catch (_) {}
      const dataUrl = canvas.toDataURL('image/png');
      return { blob, file, dataUrl, filename, width: CARD_WIDTH, height: CARD_HEIGHT };
    })();

    // Keep cache bounded to recent few renders.
    if (renderedCache.size > 6) renderedCache.clear();
    renderedCache.set(key, promise);
    return promise;
  }

  function clearRenderCache() {
    renderedCache.clear();
  }

  window.KamiShareCardRenderer = {
    CARD_WIDTH,
    CARD_HEIGHT,
    renderShareCard,
    clearRenderCache,
    stripSolidWhiteBg,
  };
})();
