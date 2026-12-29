(() => {
  'use strict';

  const LANGUAGES = [
    ['en', 'English', 'en'],
    ['ja', '日本語', 'ja'],
    ['es', 'Español', 'es'],
    ['zh', '简体中文', 'zh-CN'],
    ['ko', '한국어', 'ko'],
  ];

  function createSharedResultView(container, callbacks = {}) {
    let currentData = null;
    let renderToken = 0;
    let cachedAssetPromise = null;

    function getCopy() {
      return window.KamiSocialShareService.uiCopy(currentData?.language || 'en');
    }

    function setStatus(text, manual = false) {
      const el = container.querySelector('[data-role="status"]');
      if (!el) return;
      el.textContent = text || '';
      el.classList.toggle('is-manual', Boolean(manual && text));
    }

    function getAsset() {
      if (!currentData) return Promise.resolve(null);
      if (!cachedAssetPromise) {
        cachedAssetPromise = window.KamiShareCardRenderer.renderShareCard(currentData);
      }
      return cachedAssetPromise;
    }

    function escapeHtml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function render(data) {
      currentData = data;
      const token = ++renderToken;
      cachedAssetPromise = null;
      const copy = getCopy();
      const langCode = LANGUAGES.find(([code]) => code === data.language)?.[2] || 'en';
      container.lang = langCode;

      const bgSrc = typeof data.backgroundAsset === 'string' ? data.backgroundAsset : data.backgroundAsset?.src;
      container.style.backgroundImage = bgSrc
        ? `linear-gradient(180deg, rgba(18, 13, 30, 0.56), rgba(14, 10, 24, 0.88)), url("${bgSrc}")`
        : '';

      const badges = (data.achievements || []).map(item => {
        const label = typeof item === 'string' ? item : item.label;
        const kind = typeof item === 'string' ? (label.toUpperCase().includes('PERFECT') ? 'perfect' : 'record') : (item.kind || 'record');
        return `<span class="kami-result1-badge ${kind === 'perfect' ? 'is-perfect' : ''}">${escapeHtml(label)}</span>`;
      }).join('');

      container.innerHTML = `
        <div class="kami-result1-shell">
          <div class="kami-result1-top">
            <span class="kami-result1-brand">${escapeHtml(data.gameName || 'Kami × Nihongo')}</span>
            <select class="kami-result1-lang" data-role="lang" aria-label="${escapeHtml(data.languageLabel || 'Language')}">
              ${data.languageOptions || LANGUAGES.map(([code, name, htmlLang]) => `<option value="${code}" lang="${htmlLang}" ${code === data.language ? 'selected' : ''}>${name}</option>`).join('')}
            </select>
          </div>
          <div class="kami-result1-badges">${badges}</div>
          <h2 class="kami-result1-praise">${escapeHtml(data.achievementMessage || '')}</h2>
          <a class="kami-result1-card-frame" style="display:block" href="${escapeHtml(data.gameUrl)}" aria-label="${escapeHtml(data.gameName)}">
            <img class="kami-result1-card-img" data-role="card-img" alt="${escapeHtml(data.gameName || 'Result card')}">
            <div class="kami-result1-card-loading" data-role="card-loading">${escapeHtml(copy.loadingCard)}</div>
          </a>
          <div class="kami-result1-side">
            <p class="kami-result1-share-heading">${escapeHtml(copy.shareHeading)}</p>
            <div class="kami-result1-share-box">
              <button type="button" class="kami-result1-share-primary" data-action="native-share">
                <svg class="kami-result1-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="m8 11 8-4M8 13l8 4"/></svg>
                <span data-role="native-label">${escapeHtml(copy.sharePrimary)}</span>
              </button>
              <div class="kami-result1-channels">
                <button type="button" data-channel="x">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.8 2h3.3l-7.2 8.2L23.4 22h-6.7l-5.2-6.9L5.4 22H2.1L9.9 13 1.7 2h6.8l4.7 6.3L18.8 2Zm-1.2 18h1.8L7.5 4H5.6l12 16Z"/></svg>
                  <span class="kami-result1-channel-label">X</span>
                </button>
                <button type="button" data-channel="instagram">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/></svg>
                  <span class="kami-result1-channel-label">Instagram</span>
                </button>
                <button type="button" data-channel="line">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M23 10.6c0 4-4.5 8-10.7 11l.5-3.4C6.3 18.2 1 15 1 10.6S5.9 3 12 3s11 3.4 11 7.6Z"/><text x="12" y="12.5" text-anchor="middle" fill="#017a37" font-family="sans-serif" font-size="6.8" font-weight="900">LINE</text></svg>
                  <span class="kami-result1-channel-label">LINE</span>
                </button>
                <button type="button" data-channel="whatsapp">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.8A9 9 0 0 1 8 20l-5 1.2 1.2-4.9A9 9 0 1 1 21 11.8Z"/><path fill="currentColor" stroke="none" d="m8 7 2-.4 1.1 2.7-1.2 1.2c.7 1.6 2 2.9 3.6 3.5l1.2-1.3 2.7 1.2-.4 2c-3 1.8-10.8-5.6-9-8.9Z"/></svg>
                  <span class="kami-result1-channel-label">WhatsApp</span>
                </button>
                <button type="button" data-channel="facebook">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 22v-9h3l.5-4H14V7c0-1 .3-1.7 1.8-1.7H18V2.2C17.3 2 16.2 2 15 2c-3 0-5 1.8-5 5v2H7v4h3v9h4Z"/></svg>
                  <span class="kami-result1-channel-label">Facebook</span>
                </button>
              </div>
              <div class="kami-result1-tools">
                <button type="button" data-action="save-image">
                  <svg class="kami-result1-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4"/></svg>
                  <span>${escapeHtml(copy.saveImage)}</span>
                </button>
                <button type="button" data-action="copy-link">
                  <svg class="kami-result1-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
                  <span>${escapeHtml(copy.copyLink)}</span>
                </button>
              </div>
              <p class="kami-result1-status" data-role="status" aria-live="polite" aria-atomic="true"></p>
            </div>
            <div class="kami-result1-nav">
              ${data.homeBanner ? '<div data-role="home-banner"></div>' : `<button type="button" class="kami-result1-btn-home" data-action="home">${escapeHtml(copy.homeBtn)}</button>`}
              ${data.hideRetry ? '' : `<button type="button" class="kami-result1-btn-retry" data-action="retry">${escapeHtml(copy.retryBtn)}</button>`}
              <button type="button" class="kami-result1-btn-details" data-action="details">${escapeHtml(copy.detailsBtn)}</button>
            </div>
          </div>
        </div>
      `;

      if (data.homeBanner) {
        container.querySelector('[data-role="home-banner"]').append(data.homeBanner);
      }

      const hooks = {
        onStatus: (text, manual) => { if (token === renderToken) setStatus(text, manual); },
        onAnalytics: (eventName, params) => callbacks.onAnalytics?.(eventName, params),
      };

      const langSelect = container.querySelector('[data-role="lang"]');
      if (langSelect) langSelect.value = data.language;
      langSelect?.addEventListener('change', event => {
        callbacks.onLanguageChange?.(event.target.value);
      });

      const nativeBtn = container.querySelector('[data-action="native-share"]');
      nativeBtn?.addEventListener('click', async () => {
        if (nativeBtn.disabled) return;
        nativeBtn.disabled = true;
        const labelEl = container.querySelector('[data-role="native-label"]');
        if (labelEl) labelEl.textContent = copy.sharing;
        try {
          await window.KamiSocialShareService.shareNative(currentData, getAsset, hooks);
        } finally {
          if (token === renderToken) {
            nativeBtn.disabled = false;
            if (labelEl) labelEl.textContent = copy.sharePrimary;
          }
        }
      });

      container.querySelectorAll('[data-channel]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (btn.disabled) return;
          const ch = btn.dataset.channel;
          btn.disabled = true;
          try {
            if (ch === 'x') {
              await window.KamiSocialShareService.shareX(currentData, getAsset, hooks);
            } else if (ch === 'instagram') {
              await window.KamiSocialShareService.shareInstagram(currentData, getAsset, hooks);
            } else if (window.KamiSocialShareService.shareHostedChannel) {
              await window.KamiSocialShareService.shareHostedChannel(ch, currentData, getAsset, hooks);
            } else {
              window.KamiSocialShareService.openChannel(ch, currentData, hooks);
            }
          } finally {
            if (token === renderToken) btn.disabled = false;
          }
        });
      });

      container.querySelector('[data-action="save-image"]')?.addEventListener('click', () => {
        void window.KamiSocialShareService.saveImage(currentData, getAsset, hooks);
      });
      container.querySelector('[data-action="copy-link"]')?.addEventListener('click', () => {
        void window.KamiSocialShareService.copyShareLink(currentData, hooks);
      });
      container.querySelector('[data-action="details"]')?.addEventListener('click', () => {
        callbacks.onOpenDetails?.();
      });
      container.querySelector('[data-action="retry"]')?.addEventListener('click', () => {
        callbacks.onRetry?.();
      });
      container.querySelector('[data-action="home"]')?.addEventListener('click', () => {
        callbacks.onHome?.();
      });

      // Render 1200x675 share card PNG on demand after game over (never during gameplay)
      getAsset().then(rendered => {
        if (token !== renderToken || !rendered?.dataUrl) return;
        const imgEl = container.querySelector('[data-role="card-img"]');
        const loadEl = container.querySelector('[data-role="card-loading"]');
        if (imgEl) {
          imgEl.onload = () => {
            imgEl.classList.add('ready');
            if (loadEl) loadEl.hidden = true;
          };
          imgEl.src = rendered.dataUrl;
        }
      }).catch(() => {
        if (token !== renderToken) return;
        const loadEl = container.querySelector('[data-role="card-loading"]');
        if (loadEl) loadEl.textContent = copy.saveFailed;
      });
    }

    return {
      render,
      getAsset,
      getData: () => currentData,
    };
  }

  window.KamiSharedResultUI = {
    createSharedResultView,
  };
})();
