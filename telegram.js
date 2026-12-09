// Интеграция с Telegram Mini Apps для New Life 2.
// Вне Telegram ничего не ломает: просто открывает ссылки в новой вкладке.
(function () {
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);   // initData пуст, если открыто не из Telegram
  // Второй признак — параметры, которые Telegram передаёт в адресе страницы: он есть, даже если SDK не загрузился.
  let hinted = false;
  try { hinted = /tgWebAppData=|tgWebAppPlatform=/.test(location.hash + location.search) || /tgWebAppData/.test(sessionStorage.getItem('__telegram__initParams') || ''); } catch (e) {}   // после перезагрузки страницы SDK хранит параметры здесь
  // Тестовая среда: localhost или страница-имитация Telegram. Только здесь реклама может давать награду без показа.
  const devHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /test_tg\.html$/.test(location.pathname);
  window.NL2Telegram = { tg, inTelegram, hinted: hinted || inTelegram, devHost };

  // Ссылки из игры (кнопки "Дневники разработки", документ и т.п.).
  // Рантайм вызывает это вместо перехода на URL, чтобы Mini App не уходил со страницы игры.
  // «Оцените в Google Play» (адрес зашит в рантайме) → «Поделиться игрой» в Telegram (аудит GD-10, MON-04).
  const APP_LINK = window.NL2_ENV === 'staging' ? 'https://t.me/NewLife2TestBot/test' : 'https://t.me/NewLife2GameBot/newlife2';
  function shareLink(src) {
    const ru = !((tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code) || 'ru').toLowerCase().startsWith('en');
    const text = ru ? 'Проживи свою жизнь заново в New Life 2 — симулятор жизни прямо в Telegram' : 'Live a whole new life in New Life 2 — a life simulator right inside Telegram';
    return 'https://t.me/share/url?url=' + encodeURIComponent(APP_LINK + '?startapp=' + src) + '&text=' + encodeURIComponent(text);
  }
  window.NL2ShareLink = shareLink;
  window.NL2OpenURL = function (url) {
    if (/play\.google\.com\/store\/apps\/details\?id=com\.fill\.textgames\.newlife2/i.test(url) || /apps\.apple\.com/i.test(url)) {
      url = shareLink('share_rate');
      try { window.NL2Analytics && window.NL2Analytics.capture('share_open', { source: 'rate_prompt' }); } catch (e) {}
    }
    if (inTelegram) {
      if (/^https?:\/\/t\.me\//i.test(url)) tg.openTelegramLink(url);
      else tg.openLink(url);
    } else {
      window.open(url, '_blank');
    }
  };

  if (!inTelegram) return;

  const v = (min) => tg.isVersionAtLeast && tg.isVersionAtLeast(min);
  try {
    tg.ready();
    tg.expand();
    // Один цвет с шапкой и нижней панелью игры: поля вокруг холста сливаются с Telegram (аудит UI-02).
    if (v('6.1')) { tg.setHeaderColor('#008ea9'); tg.setBackgroundColor('#008ea9'); }
    if (v('7.10')) tg.setBottomBarColor('#008ea9');
    if (v('7.7')) tg.disableVerticalSwipes();   // свайп по игре не сворачивает Mini App
    if (v('8.0')) tg.lockOrientation();         // портрет, как на телефоне
    // Подтверждение закрытия включает cloudsave.js, только пока есть невыгруженный прогресс (аудит UI-20, CODE-12).
  } catch (e) { console.warn('[NL2Telegram]', e); }
})();
