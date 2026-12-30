(() => {
  const assets = new URL('../../', document.currentScript?.src || location.href);
  const homeCopy = {
    en: ['More games to play! Try a daily omikuji too!', 'Visit Kami × Nihongo'],
    ja: ['他のゲームもあるよ！おみくじも引けるよ！', 'Kami × Nihongoへ遊びに行く'],
    es: ['¡Más juegos y un omikuji diario!', 'Visita Kami × Nihongo'],
    zh: ['还有其他游戏，也可以抽签！', '去 Kami × Nihongo 看看'],
    ko: ['다른 게임과 오늘의 운세도 즐겨 보세요!', 'Kami × Nihongo 둘러보기'],
  };
  let active;

  function mount(details, options) {
    const inReview = options.showDetails || active?.reviewing;
    active?.dispose();
    const gameId = options.gameId || location.pathname.match(/\/apps\/([^/]+)/)?.[1] || location.pathname.split('/').filter(Boolean).pop();
    const home = new URL('https://kamixnihongo.com/');
    home.searchParams.set('from', 'game_result');
    home.searchParams.set('game_id', gameId);
    const card = document.createElement('div');
    card.className = 'kami-result1-screen kami-game-card';
    card.tabIndex = -1;
    document.body.append(card);
    const banner = document.createElement('a');
    banner.href = home.href;
    banner.className = 'kami-game-banner';
    banner.innerHTML = '<span class="kami-game-scene"><span></span></span><strong></strong>';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'kami-result2-back';
    options.retryButton.parentElement.classList.add('kami-review-actions');
    options.retryButton.before(back);
    const homeButton = document.createElement('button');
    homeButton.type = 'button';
    homeButton.className = options.titleButton.className;
    homeButton.onclick = () => location.assign(home.href);
    options.titleButton.after(homeButton);
    const session = {
      reviewing: false,
      dispose() {
        observer.disconnect();
        details.classList.remove('kami-covered');
        card.remove();
        options.retryButton.parentElement?.classList.remove('kami-review-actions');
        back.remove();
        homeButton.remove();
        active = null;
      },
    };
    active = session;
    const observer = new MutationObserver(() => {
      if (!details.isConnected || details.hidden) session.dispose();
    });
    observer.observe(document.body, {childList:true, subtree:true});
    observer.observe(details, {attributes:true, attributeFilter:['hidden']});
    function showReview(reviewing) {
      session.reviewing = reviewing;
      card.classList.toggle('active', !reviewing);
      details.classList.toggle('kami-covered', !reviewing);
      if (reviewing) details.scrollTop = 0;
      else {
        card.scrollTop = 0;
        card.focus({preventScroll:true});
      }
    }
    back.onclick = () => showReview(false);
    const view = window.KamiSharedResultUI.createSharedResultView(card, {
      onOpenDetails: () => showReview(true),
      onLanguageChange(code) {
        options.onLanguageChange?.(code);
        if (active === session && details.isConnected) render(code);
      },
    });
    function render(language) {
      const copy = window.KamiSocialShareService.uiCopy(language);
      const [speech, label] = homeCopy[language] || homeCopy.en;
      banner.querySelector('span span').textContent = speech;
      banner.querySelector('strong').textContent = label + ' ›';
      back.textContent = copy.backToCard;
      homeButton.textContent = copy.homeBtn;
      view.render({
        ...options, language, gameId,
        gameUrl: options.gameUrl || new URL(location.pathname, location.origin).href,
        displayUrl: 'kamixnihongo.com',
        brandLogoSrc: options.brandLogoSrc || new URL('brand/kamixnihongo.png', assets).href,
        backgroundAsset: options.backgroundAsset || new URL('background/1.webp', assets).href,
        hideRetry: true, homeBanner: banner,
      });
    }
    render(options.language.split('-')[0]);
    showReview(Boolean(inReview));
    return session.dispose;
  }
  window.KamiGameResults = { mount };
})();
