(() => {
  'use strict';

  const COPY = {
    en: {
      shareHeading: 'Share your achievement!',
      sharePrimary: 'Share your achievement!',
      sharing: 'Preparing…',
      saveImage: 'Save Image',
      copyLink: 'Copy Link',
      copied: 'Copied!',
      imageSaved: 'PNG image saved!',
      saveFailed: 'Could not create the image. You can still share the link.',
      fallback: 'Native share is not available here. Link & text copied — save the image to post on SNS.',
      xReady: 'X opened! Post as-is to share your clickable result card — tapping it opens the game.',
      xHint: 'X opened! If the card preview does not appear, tap "Save Image" to attach your card.',
      igSaved: 'Image saved & text copied! Open Instagram and select the saved image to post.',
      igSaveOnly: 'Image saved! Open Instagram to post it. Copy this text manually:',
      copyFailed: 'Copy this text manually:',
      detailsBtn: 'Details & Review',
      retryBtn: 'Play Again',
      homeBtn: 'Home',
      backToCard: '← Back to Result Card',
      loadingCard: 'Creating your result card…',
    },
    ja: {
      shareHeading: 'Share your achievement!（成果をシェアしよう！）',
      sharePrimary: '成果をシェアする',
      sharing: '準備中…',
      saveImage: '画像を保存',
      copyLink: 'リンクをコピー',
      copied: 'コピーしました！',
      imageSaved: 'PNG画像を保存しました！',
      saveFailed: '画像を作成できませんでした。リンク共有は利用できます。',
      fallback: 'この端末では直接共有に対応していません。本文とURLをコピーしました。画像を保存して投稿できます。',
      xReady: 'Xの投稿画面を開きました！そのまま投稿するとリザルトカードが表示され、タップでゲーム画面へ移動します。',
      xHint: 'カード画像の準備に失敗したため通常リンクでXを開きました。必要なら「画像を保存」から添付してください。',
      igSaved: '画像を保存し、投稿文をコピーしました！Instagramを開いて保存した画像を選んで投稿してください。',
      igSaveOnly: '画像を保存しました！Instagramで画像を選んで投稿してください。投稿文：',
      copyFailed: '手動でコピーしてください：',
      detailsBtn: '詳細・復習を見る',
      retryBtn: 'もう一度挑戦',
      homeBtn: 'ホームへ',
      backToCard: '← 達成カードへ戻る',
      loadingCard: 'リザルトカードを作成中…',
    },
    es: {
      shareHeading: 'Share your achievement! (¡Comparte tu logro!)',
      sharePrimary: '¡Comparte tu logro!',
      sharing: 'Preparando…',
      saveImage: 'Guardar imagen',
      copyLink: 'Copiar enlace',
      copied: '¡Copiado!',
      imageSaved: '¡Imagen PNG guardada!',
      saveFailed: 'No se pudo crear la imagen. Aún puedes compartir el enlace.',
      fallback: 'Compartir nativo no disponible. Enlace copiado; guarda la imagen para publicarla.',
      xReady: '¡X abierto! Publica tal cual para mostrar tu tarjeta clicable que abre el juego.',
      xHint: '¡X abierto! Si no aparece la tarjeta, pulsa "Guardar imagen" para adjuntarla.',
      igSaved: '¡Imagen guardada y texto copiado! Abre Instagram y elige la imagen guardada.',
      igSaveOnly: '¡Imagen guardada! Ábrela en Instagram. Copia este texto:',
      copyFailed: 'Copia manualmente este texto:',
      detailsBtn: 'Detalles y repaso',
      retryBtn: 'Jugar de nuevo',
      homeBtn: 'Inicio',
      backToCard: '← Volver a la tarjeta',
      loadingCard: 'Creando tu tarjeta…',
    },
    zh: {
      shareHeading: 'Share your achievement!（分享你的学习成果！）',
      sharePrimary: '分享我的成果',
      sharing: '准备中…',
      saveImage: '保存图片',
      copyLink: '复制链接',
      copied: '已复制！',
      imageSaved: 'PNG图片已保存！',
      saveFailed: '无法生成图片，仍可复制链接分享。',
      fallback: '当前设备不支持系统分享，已复制文本与链接；可保存图片后发布。',
      xReady: '已打开 X！直接发布即可展示可点击的成绩卡片，点击卡片即可进入游戏。',
      xHint: '已打开 X！如未显示卡片预览，可点击“保存图片”手动添加。',
      igSaved: '已保存图片并复制文案！请打开 Instagram 选择已保存的图片发布。',
      igSaveOnly: '图片已保存！请打开 Instagram 发布，手动复制文案：',
      copyFailed: '请手动复制：',
      detailsBtn: '查看详情与复习',
      retryBtn: '再玩一次',
      homeBtn: '返回首页',
      backToCard: '← 返回成果卡片',
      loadingCard: '正在生成成果卡片…',
    },
    ko: {
      shareHeading: 'Share your achievement! (성과를 공유해 보세요!)',
      sharePrimary: '성과 공유하기',
      sharing: '준비 중…',
      saveImage: '이미지 저장',
      copyLink: '링크 복사',
      copied: '복사했습니다!',
      imageSaved: 'PNG 이미지를 저장했습니다!',
      saveFailed: '이미지를 만들 수 없습니다. 링크는 계속 공유할 수 있습니다.',
      fallback: '이 기기에서는 기본 공유가 지원되지 않아 텍스트와 링크를 복사했습니다. 이미지를 저장해 올려 보세요.',
      xReady: 'X를 열었습니다! 그대로 게시하면 클릭 가능한 결과 카드가 표시되며, 탭하면 게임으로 이동합니다.',
      xHint: 'X를 열었습니다! 카드 미리보기가 보이지 않으면 "이미지 저장" 후 첨부해 주세요.',
      igSaved: '이미지를 저장하고 문구를 복사했습니다! Instagram을 열어 저장된 이미지를 선택해 올려 보세요.',
      igSaveOnly: '이미지를 저장했습니다! Instagram에서 올려 보세요. 문구:',
      copyFailed: '직접 복사해 주세요:',
      detailsBtn: '상세 결과 · 복습',
      retryBtn: '다시 도전',
      homeBtn: '홈으로',
      backToCard: '← 성과 카드로 돌아가기',
      loadingCard: '결과 카드를 만드는 중…',
    },
  };

  function uiCopy(language) {
    return COPY[language] || COPY.en;
  }

  function buildShareUrl(gameUrl, channel, gameId) {
    try {
      const url = new URL(gameUrl);
      if (channel) {
        url.searchParams.set('utm_source', channel);
        url.searchParams.set('utm_medium', 'share');
        url.searchParams.set('utm_campaign', 'game_share');
        if (gameId) url.searchParams.set('utm_content', gameId);
      }
      return url.toString();
    } catch (_) {
      return gameUrl || '';
    }
  }

  function buildShareText(data, channel) {
    if (typeof data.customShareText === 'function') {
      return data.customShareText(channel);
    }
    const lang = data.language || 'en';
    const metricVal = data.primaryMetric?.value ?? '';
    const metricLabel = data.primaryMetric?.label ?? '';
    const gameName = data.gameName || 'Kami × Nihongo';
    const tags = (data.hashtags || ['#LearnJapanese', '#KamiNihongo']).join(' ');
    const lead = {
      en: `I got ${metricVal} ${String(metricLabel).toLowerCase()} in ${gameName}!\n\nLearning Japanese with Kami × Nihongo!`,
      ja: `${gameName}で${metricLabel} ${metricVal}を達成しました！\n\nKami × Nihongoで日本語を学習中！`,
      es: `¡Logré ${metricVal} en ${gameName}!\n\n¡Aprendiendo japonés con Kami × Nihongo!`,
      zh: `我在 ${gameName} 取得了 ${metricLabel} ${metricVal}！\n\n正在用 Kami × Nihongo 学习日语！`,
      ko: `${gameName}에서 ${metricLabel} ${metricVal} 달성!\n\nKami × Nihongo로 일본어 공부 중!`,
    }[lang] || `I got ${metricVal} in ${gameName}!\n\nLearning Japanese with Kami × Nihongo!`;

    const parts = [lead];
    if (data.achievementMessage) parts.unshift(data.achievementMessage);
    parts.push(tags);
    return parts.join('\n\n');
  }

  function downloadFile(file, fallbackBlob, filename) {
    const target = file || fallbackBlob;
    if (!target) return false;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(target);
    link.download = file?.name || filename || 'kami-nihongo-result.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    return true;
  }

  async function copyText(text) {
    if (!navigator.clipboard?.writeText) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function saveImage(data, getAsset, hooks = {}) {
    const copy = uiCopy(data.language);
    try {
      const rendered = await getAsset();
      if (!rendered?.file && !rendered?.blob) throw new Error('No image');
      downloadFile(rendered.file, rendered.blob, rendered.filename);
      hooks.onAnalytics?.('game_image_save', { share_channel: hooks.channel || 'save_image', share_format: 'image' });
      hooks.onStatus?.(copy.imageSaved, false);
      return true;
    } catch (_) {
      hooks.onAnalytics?.('game_share_error', { share_channel: hooks.channel || 'save_image', share_format: 'image' });
      hooks.onStatus?.(copy.saveFailed, false);
      return false;
    }
  }

  async function shareNative(data, getAsset, hooks = {}) {
    const copy = uiCopy(data.language);
    const url = buildShareUrl(data.gameUrl, 'native', data.gameId);
    const text = buildShareText(data, 'native');
    hooks.onAnalytics?.('game_share_click', { share_channel: 'native', button_type: 'main' });

    if (!navigator.share) {
      const full = `${text}\n\n${url}`;
      const ok = await copyText(full);
      hooks.onAnalytics?.('game_share_fallback', { share_channel: 'native', share_format: 'text' });
      hooks.onStatus?.(ok ? copy.fallback : `${copy.copyFailed}\n${full}`, !ok);
      return { ok, method: 'fallback-copy' };
    }

    let rendered = null;
    try { rendered = await getAsset(); } catch (_) {}
    const file = rendered?.file || null;
    const textPayload = { title: data.gameName, text, url };
    const imagePayload = file ? { title: data.gameName, text: `${text}\n\n${url}`, files: [file] } : null;
    let payload = textPayload;
    if (imagePayload && navigator.canShare?.(imagePayload)) {
      payload = imagePayload;
    }
    else if (file && navigator.canShare?.({ files: [file] })) {
      payload = { files: [file] };
      hooks.onStatus?.(url);
    }
    const useImage = Boolean(payload.files);
    const shareFormat = useImage ? 'image' : 'text';

    try {
      hooks.onAnalytics?.('game_share_invoke', { share_channel: 'native', share_format: shareFormat });
      await navigator.share(payload);
      hooks.onAnalytics?.('game_share_handoff', { share_channel: 'native', share_format: shareFormat });
      hooks.onStatus?.('', false);
      return { ok: true, method: shareFormat };
    } catch (error) {
      if (error?.name === 'AbortError') {
        hooks.onAnalytics?.('game_share_cancel', { share_channel: 'native', share_format: shareFormat });
        return { ok: false, method: 'cancelled' };
      }
      if (useImage) {
        try {
          hooks.onAnalytics?.('game_share_invoke', { share_channel: 'native', share_format: 'text' });
          await navigator.share(textPayload);
          hooks.onAnalytics?.('game_share_handoff', { share_channel: 'native', share_format: 'text' });
          hooks.onStatus?.('', false);
          return { ok: true, method: 'text' };
        } catch (retryError) {
          if (retryError?.name === 'AbortError') {
            hooks.onAnalytics?.('game_share_cancel', { share_channel: 'native', share_format: 'text' });
            return { ok: false, method: 'cancelled' };
          }
        }
      }
      hooks.onAnalytics?.('game_share_error', { share_channel: 'native', share_format: shareFormat });
      hooks.onStatus?.(copy.fallback, false);
      return { ok: false, method: 'error' };
    }
  }

  async function shareInstagram(data, getAsset, hooks = {}) {
    const copy = uiCopy(data.language);
    const url = buildShareUrl(data.gameUrl, 'instagram', data.gameId);
    const text = buildShareText(data, 'instagram');
    hooks.onAnalytics?.('game_share_click', { share_channel: 'instagram', button_type: 'sub', share_format: 'image' });

    let rendered = null;
    try { rendered = await getAsset(); } catch (_) {}
    const file = rendered?.file || null;
    const imagePayload = file ? { title: data.gameName, text: `${text}\n\n${url}`, files: [file] } : null;

    if (navigator.share && imagePayload && navigator.canShare?.(imagePayload)) {
      try {
        hooks.onAnalytics?.('game_share_invoke', { share_channel: 'instagram', share_format: 'image' });
        await navigator.share(imagePayload);
        hooks.onAnalytics?.('game_share_handoff', { share_channel: 'instagram', share_format: 'image' });
        hooks.onStatus?.('', false);
        return { ok: true, method: 'native-image' };
      } catch (error) {
        if (error?.name === 'AbortError') {
          hooks.onAnalytics?.('game_share_cancel', { share_channel: 'instagram', share_format: 'image' });
          return { ok: false, method: 'cancelled' };
        }
      }
    }

    const full = `${text}\n\n${url}`;
    const [copied, saved] = await Promise.all([
      copyText(full),
      saveImage(data, () => Promise.resolve(rendered || getAsset()), { ...hooks, channel: 'instagram', onStatus: () => {} }),
    ]);
    if (saved) {
      hooks.onStatus?.(copied ? copy.igSaved : `${copy.igSaveOnly}\n${full}`, !copied);
      return { ok: true, method: 'save-and-copy' };
    }
    hooks.onStatus?.(copy.saveFailed, false);
    return { ok: false, method: 'error' };
  }

  const DEFAULT_SHARE_CARD_ENDPOINT = 'https://kami-nihongo-signaling.kamixnihongo.workers.dev/v1/share-cards';
  const MAX_PNG_UPLOAD_BYTES = 900 * 1024;
  const UPLOAD_TIMEOUT_MS = 6000;
  const hostedCardCache = new WeakMap();

  function buildCardMetadata(data) {
    const gameName = data.gameName || 'Kami × Nihongo';
    const praise = data.achievementMessage ? `${data.achievementMessage} — ${gameName}` : gameName;
    const parts = [];
    if (data.primaryMetric?.value !== undefined) {
      parts.push(`${data.primaryMetric.value} ${data.primaryMetric.label || ''}`.trim());
    }
    for (const metric of (data.subMetrics || []).slice(0, 3)) {
      if (metric?.value !== undefined) {
        parts.push(metric.label ? `${metric.label}: ${metric.value}` : String(metric.value));
      }
    }
    const description = parts.length ? parts.join(' · ') : `Play ${gameName} on Kami × Nihongo!`;
    return { title: praise.slice(0, 140), description: description.slice(0, 240) };
  }

  async function toUploadBlob(rendered) {
    const raw = rendered?.blob || rendered?.file || null;
    if (!raw) return null;
    if (raw.size <= MAX_PNG_UPLOAD_BYTES && (raw.type === 'image/png' || raw.type === 'image/jpeg')) {
      return raw;
    }
    if (!rendered?.dataUrl) return raw;
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = rendered.dataUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1200;
      canvas.height = img.naturalHeight || 675;
      const ctx = canvas.getContext('2d');
      if (!ctx) return raw;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      return jpeg || raw;
    } catch (_) {
      return raw;
    }
  }

  async function createHostedShareUrl(channel, data, getAsset) {
    const endpoint = data.shareCardEndpoint || DEFAULT_SHARE_CARD_ENDPOINT;
    if (!endpoint) return null;
    const rendered = await Promise.resolve().then(getAsset).catch(() => null);
    if (!rendered) return null;

    let channelMap = hostedCardCache.get(rendered);
    if (!channelMap) {
      channelMap = new Map();
      hostedCardCache.set(rendered, channelMap);
    }
    const targetUrl = buildShareUrl(data.gameUrl, channel, data.gameId);
    const cacheKey = `${channel}|${targetUrl}|${data.language || ''}`;
    if (channelMap.has(cacheKey)) return channelMap.get(cacheKey);

    const uploadPromise = (async () => {
      const blob = await toUploadBlob(rendered);
      if (!blob) return null;
      const { title, description } = buildCardMetadata(data);
      const form = new FormData();
      const ext = blob.type === 'image/jpeg' ? 'jpg' : 'png';
      form.append('image', blob, `result-card.${ext}`);
      form.append('title', title);
      form.append('description', description);
      form.append('targetUrl', targetUrl);

      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS) : null;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          body: form,
          signal: controller?.signal,
        });
        if (!res.ok) return null;
        const body = await res.json();
        return typeof body?.shareUrl === 'string' ? body.shareUrl : null;
      } catch (_) {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();

    channelMap.set(cacheKey, uploadPromise);
    const result = await uploadPromise;
    if (!result) channelMap.delete(cacheKey);
    return result;
  }

  function buildChannelHref(channel, text, url) {
    const destinations = {
      x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
      whatsapp: `https://api.whatsapp.com/send?text=${encodeURIComponent(`${text}\n\n${url}`)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      line: `https://line.me/R/share?text=${encodeURIComponent(`${text}\n\n${url}`)}`,
    };
    return destinations[channel] || '';
  }

  function openPreparedWindow(popup, href) {
    if (popup && !popup.closed) {
      popup.location.href = href;
      return true;
    }
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  function openLoadingPopup() {
    try {
      const popup = window.open('', '_blank');
      if (popup && popup.document) {
        popup.document.title = 'Preparing share card…';
        popup.document.body.style.cssText = 'margin:0;min-height:100vh;display:grid;place-items:center;background:#17131e;color:#fff4cd;font:700 16px system-ui,sans-serif';
        popup.document.body.textContent = 'Preparing your result card…';
      }
      return popup;
    } catch (_) {
      return null;
    }
  }

  async function shareHostedChannel(channel, data, getAsset, hooks = {}) {
    const copy = uiCopy(data.language);
    const fallbackUrl = buildShareUrl(data.gameUrl, channel, data.gameId);
    const text = buildShareText(data, channel);
    hooks.onAnalytics?.('game_share_click', {
      share_channel: channel,
      button_type: 'sub',
      share_format: 'card_url',
    });
    hooks.onStatus?.(copy.sharing, false);

    if (channel === 'x' && navigator.share && navigator.canShare) {
      const rendered = await Promise.resolve().then(getAsset).catch(() => null);
      const file = rendered?.file;
      if (file && navigator.canShare({ files: [file] })) {
        const payload = { files: [file], text: `${text}\n\n${fallbackUrl}` };
        try {
          await navigator.share(navigator.canShare(payload) ? payload : { files: [file] });
          hooks.onStatus?.('', false);
          return true;
        } catch (error) {
          if (error.name === 'AbortError') {
            hooks.onStatus?.('', false);
            return false;
          }
          return saveImage(data, getAsset, { ...hooks, channel });
        }
      }
    }

    // Open target tab synchronously during user gesture so popup blockers allow it.
    const popup = openLoadingPopup();
    const hostedUrl = await createHostedShareUrl(channel, data, getAsset);
    const shareUrl = hostedUrl || fallbackUrl;
    const href = buildChannelHref(channel, text, shareUrl);
    if (!href) {
      if (popup && !popup.closed) popup.close();
      return false;
    }

    openPreparedWindow(popup, href);
    if (channel === 'x') {
      hooks.onStatus?.(hostedUrl ? copy.xReady : copy.xHint, false);
    } else {
      hooks.onStatus?.('', false);
    }
    return true;
  }

  async function shareX(data, getAsset, hooks = {}) {
    return shareHostedChannel('x', data, getAsset, hooks);
  }

  function openChannel(channel, data, hooks = {}) {
    const copy = uiCopy(data.language);
    const url = buildShareUrl(data.gameUrl, channel, data.gameId);
    const text = buildShareText(data, channel);
    const href = buildChannelHref(channel, text, url);
    if (!href) return false;
    hooks.onAnalytics?.('game_share_click', { share_channel: channel, button_type: 'sub', share_format: channel === 'facebook' ? 'url' : 'text' });
    openPreparedWindow(null, href);
    if (channel === 'x') hooks.onStatus?.(copy.xHint, false);
    return true;
  }

  async function copyShareLink(data, hooks = {}) {
    const copy = uiCopy(data.language);
    const url = buildShareUrl(data.gameUrl, 'copy_link', data.gameId);
    hooks.onAnalytics?.('game_share_click', { share_channel: 'copy_link', button_type: 'tool', share_format: 'url' });
    const ok = await copyText(url);
    if (ok) {
      hooks.onAnalytics?.('game_link_copy', { share_channel: 'copy_link', share_format: 'url' });
      hooks.onStatus?.(copy.copied, false);
    } else {
      hooks.onAnalytics?.('game_share_error', { share_channel: 'copy_link', share_format: 'url' });
      hooks.onStatus?.(`${copy.copyFailed}\n${url}`, true);
    }
    return ok;
  }

  window.KamiSocialShareService = {
    uiCopy,
    buildShareUrl,
    buildShareText,
    createHostedShareUrl,
    saveImage,
    shareNative,
    shareInstagram,
    shareX,
    shareHostedChannel,
    openChannel,
    copyShareLink,
  };
})();
