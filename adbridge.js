// Мост рекламы для HTML5-сборки New Life 2.
// В Android-версии реклама шла через AdMob (Cordova). Здесь все вызовы
// плагина Mobile Advert перехватываются и идут в window.NL2Ads.
//
// Реклама за награду в Telegram: AdsGram (sad.min.js подключён в index.html).
// Заглушка «награда сразу» — только на localhost/test_tg.html и в тестовой версии (NL2_ADS_TEST_STUB).
// Вне Telegram на настоящем адресе награды нет: иначе открытая в браузере игра раздаёт всё бесплатно.
//
// callback плагина: cb(error, result). error != null => событие "failed".

// ---- Настройки AdsGram ----------------------------------------------------
// blockId блока типа Reward из partner.adsgram.ai (строка, например "1234").
const ADSGRAM_BLOCK_ID = window.NL2_ADSGRAM_BLOCK_ID ?? '57145';   // площадка New Life 2 (PlatformID 54129), блок Rewarded main
// true = AdsGram отдаёт тестовую рекламу (статистика и Reward URL не пишутся).
// Перед релизом обязательно false.
// window.NL2_ADSGRAM_* можно задать до загрузки игры (для тестов).
const ADSGRAM_DEBUG = window.NL2_ADSGRAM_DEBUG ?? false;
// ---------------------------------------------------------------------------

const tgInfo = window.NL2Telegram || {};
const ads = window.NL2Ads = window.NL2Ads || {};

// Сколько ждать ad.show() максимум (рантайм всё это время на паузе).
const ADSGRAM_SHOW_TIMEOUT_MS = 90000;

function makeAdsgramRewarded() {
  if (!tgInfo.inTelegram) return null;
  if (window.NL2_ADS_TEST_STUB) return null;   // тестовая версия без своей площадки AdsGram — заглушка
  if (!ADSGRAM_BLOCK_ID) {
    // В Telegram без blockId награду НЕ выдаём: иначе релиз с пустым ID раздаёт всё бесплатно.
    console.error('[NL2Ads] ADSGRAM_BLOCK_ID не задан: реклама в Telegram отключена, награды не будет');
    return async () => { ads.lastOutcome = 'no_block_id'; return false; };
  }
  // sad.min.js грузится async: контроллер создаём при первом показе, когда скрипт уже есть.
  let controller = null;
  const getController = () => {
    if (!controller && window.Adsgram) {
      try { controller = window.Adsgram.init({ blockId: ADSGRAM_BLOCK_ID, debug: ADSGRAM_DEBUG }); }
      catch (e) { console.warn('[NL2Ads] Adsgram.init failed', e); }
    }
    return controller;
  };
  getController();
  let busy = false;
  // Telegram Desktop: AdsGram отклоняет показ сразу (outcome load). После первого такого отказа за сессию честно говорим,
  // что видео за награду работают только в мобильном Telegram, и больше не ждём (аудит UI-04, MON-03).
  const desktop = /^(tdesktop|macos|weba|webk|web|unigram)$/.test((tgInfo.tg && tgInfo.tg.platform) || '');
  let desktopFailed = false, desktopTold = false;
  const tellDesktop = () => new Promise((ok) => {
    if (desktopTold) return ok(); desktopTold = true;
    const ru = !/^en/.test(((tgInfo.tg && tgInfo.tg.initDataUnsafe && tgInfo.tg.initDataUnsafe.user && tgInfo.tg.initDataUnsafe.user.language_code) || 'ru').toLowerCase());
    const text = ru ? 'Видео за награду пока работают только в мобильном Telegram. На компьютере этот бонус недоступен.'
      : 'Rewarded videos currently work only in the Telegram mobile app. This bonus is not available on desktop.';
    try { tgInfo.tg.showAlert(text, () => ok()); } catch (e) { ok(); }
  });
  return async (kind) => {
    if (desktop && desktopFailed) { ads.lastOutcome = 'desktop_skip'; await tellDesktop(); return false; }
    getController();
    // Скрипт AdsGram не загрузился (блокировщик, сеть) — без награды, игра даст утешительный бонус.
    if (!controller) { console.warn('[NL2Ads] AdsGram недоступен'); ads.lastOutcome = 'no_sdk'; return false; }
    if (busy) { ads.lastOutcome = 'busy'; return false; }
    busy = true;
    try {
      // Защита от зависания: если show() не ответил, снимаем паузу и считаем, что награды нет.
      const r = await Promise.race([
        controller.show(),
        new Promise((_, rej) => setTimeout(() => rej({ done: false, description: 'timeout' }), ADSGRAM_SHOW_TIMEOUT_MS)),
      ]);
      console.log('[NL2Ads] AdsGram resolved', kind, r);
      ads.lastOutcome = r && r.done ? 'done' : 'not_done';
      return !!(r && r.done);
    } catch (r) {
      // Пропуск, ошибка воспроизведения или нет рекламы (no fill).
      console.log('[NL2Ads] AdsGram rejected', kind, r);
      ads.lastOutcome = (r && r.description) === 'timeout' ? 'timeout' : (r && r.state) || (r && r.description) || 'rejected';
      if (desktop && ads.lastOutcome === 'load') { desktopFailed = true; await tellDesktop(); }
      return false;
    } finally { busy = false; }
  };
}

const stubAllowed = !!(tgInfo.devHost || window.NL2_ADS_TEST_STUB);
ads.showRewarded ??= makeAdsgramRewarded()
  || (stubAllowed
    ? (async (kind) => { console.log('[NL2Ads] rewarded →', kind, '(stub: granted)'); ads.lastOutcome = 'stub'; return true; })
    : (async (kind) => { console.warn('[NL2Ads] rewarded →', kind, tgInfo.hinted ? '(Telegram SDK missing: no reward)' : '(not in Telegram: no reward)'); ads.lastOutcome = tgInfo.hinted ? 'no_tg_sdk' : 'not_in_telegram'; return false; }));
ads.showInterstitial ??= async (kind) => { console.log('[NL2Ads] interstitial →', kind, '(stub: skipped)'); };
// Заглушка отвечает мгновенно, паузить игру не нужно. Настоящую рекламу — нужно (см. ниже).
ads.pauseGame ??= !!(tgInfo.inTelegram && ADSGRAM_BLOCK_ID);

// Аналитика показов (analytics.js): тип, результат, длительность.
// Место показа — по переменной игры VideoType (аудит MON-05). Игра делает до 2 попыток на один экран рекламы: attempt.
const PLACEMENT = { 1: 'names', 26: 'names', 30: 'names', 6: 'names', 7: 'names', 8: 'names', 2: 'life_result', 3: 'grave', 4: 'grave', 20: 'grave', 32: 'grave',
  5: 'cemetery_coins', 34: 'cemetery_coins', 9: 'mode_speedup', 22: 'manager', 24: 'packs', 28: 'city_pack', 40: 'energy', 42: 'energy', 44: 'energy',
  46: 'coffee_sleep', 48: 'coffee_sleep', 50: 'second_chance', 11: 'energy', 27: 'energy', 13: 'grave', 14: 'grave', 21: 'grave', 15: 'cemetery_coins', 23: 'business' };
let lastAd = { vt: null, at: 0, n: 0 };
function placementInfo() {
  const g = window.NL2Game; const vt = g && g.runtime ? g.v('VideoType') : null; const age = g && g.runtime ? g.v('PlayerAge') : null;
  const now = Date.now(); const same = vt === lastAd.vt && now - lastAd.at < 8000;
  lastAd = { vt, at: now, n: same ? lastAd.n + 1 : 1 };
  return { video_type: vt, placement: (vt != null && PLACEMENT[vt]) || (vt != null ? 'vt_' + vt : 'unknown'), age, attempt: lastAd.n };
}
function report(kind, granted, outcome, t, place) {
  const a = window.NL2Analytics; if (!a) return;
  if (!place || place.attempt === 1) a.stats.ads_shown++; if (granted) a.stats.ads_granted++;   // показ = экран рекламы, а не попытка
  a.capture('ad_result', Object.assign({ kind, granted: !!granted, outcome, ms: Date.now() - t }, place || {}));
}

const ok   = (cb, v) => cb(null, v);
const fail = (cb, e) => cb(e, null);
const last = (args) => args[args.length - 1];

function patch() {
  const api = self.C3MobileAdvertsAPI && self.C3MobileAdvertsAPI.web;
  if (!api) return false;

  // Пока идёт реклама, рантайм Construct должен стоять на паузе.
  // Экран ADS считает таймаут (10 тиков по 1.2 c ≈ 12 c), пока видео "не загружено";
  // во время показа оно тоже "не загружено". Без паузы через 12 c игра уходит
  // с экрана с утешительным бонусом и сообщением "нет интернета", а досмотренная
  // реклама теряется. На Android AdMob ставил приложение на паузу сам.
  // suspendRuntime/resumeRuntime подкладывает в api сам плагин Mobile Advert.
  const withPause = async (fn) => {
    const pause = ads.pauseGame;
    ads.showing = true;   // cloudsave.js не перезагружает страницу посреди показа (аудит CODE-13)
    if (pause && api.suspendRuntime) api.suspendRuntime();
    try { return await fn(); }
    finally { ads.showing = false; if (pause && api.resumeRuntime) api.resumeRuntime(); }
  };
  const rewarded = (kind) => async (...a) => { const cb = last(a);
    let granted; const t = Date.now(); ads.lastOutcome = 'unknown'; const place = placementInfo();
    try { granted = await withPause(() => ads.showRewarded(kind)); }
    catch (e) { report(kind, false, 'exception', t, place); return fail(cb, String(e)); }
    report(kind, granted, ads.lastOutcome, t, place);
    if (!granted && window.NL2Haptic) window.NL2Haptic('error');
    // Рантайм уже снят с паузы, поэтому OnVideoComplete / OnVideoCancelled сработают сразу.
    granted ? ok(cb, JSON.stringify(['Reward', 1])) : fail(cb, 'closed with no reward');
  };

  const quiet = (msg) => (...a) => ok(last(a), msg);
  Object.assign(api, {
    Configure:                         quiet('UNKNOWN&&not-determined&&true'),
    RequestConsent:                    quiet('UNKNOWN&&not-determined&&true'),
    StatusUpdate:                      quiet('UNKNOWN&&not-determined&&true'),
    RequestIDFA:                       quiet('not-determined'),
    SetMaxAdContentRating:             quiet('ok'),
    TagForChildDirectedTreatment:      quiet('ok'),
    TagForUnderAgeOfConsent:           quiet('ok'),
    CreateBannerAdvert:                (...a) => fail(last(a), 'banners disabled in html5'),
    ShowBannerAdvert:                  (...a) => fail(last(a), 'banners disabled in html5'),
    HideBannerAdvert:                  quiet('banner hidden'),
    CreateInterstitialAdvert:          quiet('interstitial created'),
    CreateVideoAdvert:                 quiet('video created'),
    CreateRewardedAdvert:              quiet('rewarded created'),
    CreateRewardedInterstitialAdvert:  quiet('rewarded interstitial created'),
    ShowInterstitialAdvert: async (...a) => { const cb = last(a);
      try { await withPause(() => ads.showInterstitial('interstitial')); ok(cb, 'interstitial shown'); } catch (e) { fail(cb, String(e)); } },
    // В игре "Video" = видео за награду (кнопки "...(VideoADS)"), рантайм ждёт JSON [тип, кол-во].
    ShowVideoAdvert:                rewarded('video'),
    ShowRewardedAdvert:             rewarded('rewarded'),
    ShowRewardedInterstitialAdvert: rewarded('rewarded-interstitial'),
  });
  return true;
}
if (!patch()) console.warn('[NL2Ads] advert web API not found');

// Не грузим скрипт Google AdSense (H5 Games Ads), который рантайм пытается
// подключить сам: в вебе/Telegram он не нужен. Притворяемся, что загрузился.
const _append = Element.prototype.appendChild;
Element.prototype.appendChild = function (el) {
  if (el && el.tagName === 'SCRIPT' && /googlesyndication|adsbygoogle/.test(el.src || '')) {
    console.log('[NL2Ads] blocked', el.src);
    setTimeout(() => el.onload && el.onload());
    return el;
  }
  return _append.call(this, el);
};
