// Keep this bootstrap in sync with kami-nihongo-games/asset/js/google-analytics.js.
(() => {
  const measurementId = 'G-7NSKGZ7J09';
  const loaded = 'ga-disable-' + measurementId;
  if (Object.hasOwn(window, loaded)) return;

  const url = new URL(location.href);
  const key = 'kami_analytics_disabled';
  const requestedMode = url.searchParams.get('dev');
  let optedOut = requestedMode === 'true';
  try {
    if (requestedMode === 'true') localStorage.setItem(key, 'true');
    else if (requestedMode === 'false') localStorage.removeItem(key);
    else optedOut = localStorage.getItem(key) === 'true';
  } catch {
    // An explicit opt-out still applies to this page if storage is blocked.
  }
  if (requestedMode === 'true' || requestedMode === 'false') {
    console.info(requestedMode === 'true'
      ? '[Analytics] Developer mode enabled'
      : '[Analytics] Developer mode disabled');
  }
  if (url.searchParams.has('dev')) {
    url.searchParams.delete('dev');
    try { history.replaceState(history.state, '', url.href); } catch {}
  }

  const production = ['https://kamixnihongo.com', 'https://www.kamixnihongo.com'].includes(url.origin)
    || (url.origin === 'https://yoootooo.github.io' && url.pathname.startsWith('/kami-nihongo-games/'));
  window[loaded] = optedOut || !production || document.currentScript.hasAttribute('data-no-tracking');
  if (window[loaded]) {
    window.gtag ??= () => {};
    return;
  }

  window.dataLayer ??= [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', measurementId);

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  document.head.append(script);
})();
