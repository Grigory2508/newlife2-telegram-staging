// Аналитика New Life 2: события в PostHog EU без библиотеки posthog-js.
// Только внутри Telegram (вне Telegram события не уходят, если не задан window.NL2_ANALYTICS_FORCE).
// Без автосбора, без записи экрана, без cookies.
// Пользователь — случайный идентификатор u_<uuid>, не связанный с Telegram id (аудит CODE-05): хранится
// в CloudStorage (nl2_aid), поэтому одинаковый на всех устройствах игрока.
(function () {
  const KEY = 'phc_AGgZyFbhD9MYYTxAgq3TyBPrEi8qnoupKAHyHhJpJSCp';   // публичный ключ проекта (только запись событий)
  const HOST = 'https://eu.i.posthog.com';
  const APP_VERSION = '1.7.3.0-tg';
  const PUSH_SAMPLE = 0.1;          // доля удачных cloud_push, которые уходят в PostHog (сбои — всегда)
  const SCREEN_VIEW_OPENS = 3;      // screen_view — только в первых запусках (воронка новичка)
  const TECH_SCREENS = ['PreLoad', 'Load_Arrayes', 'PostLoad', 'ADS'];
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);
  const hinted = !!(window.NL2Telegram && window.NL2Telegram.hinted);   // открыто из Telegram, даже если SDK не поднялся
  const enabled = inTelegram || hinted || !!window.NL2_ANALYTICS_FORCE;
  const t0 = Date.now();
  const queue = [];
  let distinctId = null, flushTimer = null;
  const stats = { ads_shown: 0, ads_granted: 0, pushes: 0, push_fail: 0, errors: 0, screens: 0 };

  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const user = (inTelegram && tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
  const startParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || null;
  const cs = inTelegram && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;

  const newId = () => 'u_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  // id из облака: 'ok' + значение (может быть пустым — id ещё нет) или 'unknown' (тайм-аут, ошибка).
  const readAid = (ms) => new Promise((ok) => {
    const t = setTimeout(() => ok({ st: 'unknown' }), ms);
    try { cs.getItem('nl2_aid', (e, v) => { clearTimeout(t); ok(e ? { st: 'unknown' } : { st: 'ok', v: v || '' }); }); } catch (e) { clearTimeout(t); ok({ st: 'unknown' }); }
  });
  const writeAid = (id) => { try { cs.setItem('nl2_aid', id, () => {}); } catch (e) {} };
  // Облако не ответило: работаем под временным id и НЕ пишем его в облако (иначе затрём настоящий id
  // игрока с другого устройства — ревью кода, analytics). Позже перечитываем облако: если там есть свой id —
  // переходим на него и склеиваем временный через $create_alias; если пусто — записываем временный.
  function reconcile(tmpId, attempt) {
    setTimeout(async () => {
      const r = await readAid(8000);
      if (r.st === 'unknown') { if (attempt < 3) reconcile(tmpId, attempt + 1); return; }
      try { localStorage.removeItem('nl2_uid_tmp'); } catch (e) {}
      if (!r.v) { writeAid(tmpId); return; }
      if (r.v === tmpId) return;
      distinctId = r.v; lsSet('nl2_uid', r.v);
      if (!enabled) return;
      queue.push({ event: '$create_alias', distinct_id: r.v, timestamp: new Date().toISOString(), properties: Object.assign(base(), { alias: tmpId }) });
      if (!flushTimer) flushTimer = setTimeout(() => flush(false), 3000);
    }, attempt === 1 ? 30000 : 60000);
  }
  const ready = (async () => {
    let id = lsGet('nl2_uid');
    const tmp = !!lsGet('nl2_uid_tmp');
    if (id && tmp && cs) reconcile(id, 1);   // прошлый запуск не дождался облака — сверяем сейчас
    if (!id && cs) {
      const r = await readAid(4000);
      if (r.st === 'ok' && r.v) id = r.v;
      else if (r.st === 'ok') { id = newId(); writeAid(id); }
      else { id = newId(); lsSet('nl2_uid_tmp', '1'); reconcile(id, 1); }
    }
    if (!id) id = newId();
    lsSet('nl2_uid', id); distinctId = id;
  })();

  const base = () => ({
    $lib: 'nl2-lite', app_version: APP_VERSION, env: window.NL2_ENV || 'production', in_telegram: inTelegram,
    tg_platform: tg && tg.platform, tg_version: tg && tg.version, tg_lang: user.language_code,
    $process_person_profile: false,   // профиль человека — только на app_open (см. ниже)
  });

  // Неотправленные пачки (нет сети) — в localStorage, не больше 50 событий; уходят со следующей отправкой.
  const UNSENT = 'nl2_unsent';
  const takeUnsent = () => { try { const a = JSON.parse(lsGet(UNSENT) || '[]'); localStorage.removeItem(UNSENT); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const keepUnsent = (events) => { try { const a = JSON.parse(lsGet(UNSENT) || '[]').concat(events).slice(-50); lsSet(UNSENT, JSON.stringify(a)); } catch (e) {} };
  function send(events, beacon) {
    if (!events.length) return;
    if (window.NL2_ANALYTICS_DRYRUN) { (window.__nl2Sent = window.__nl2Sent || []).push(...events); console.log('[NL2Analytics] dry-run', events); return; }
    const body = JSON.stringify({ api_key: KEY, batch: events });
    try {
      if (beacon && navigator.sendBeacon) { if (!navigator.sendBeacon(HOST + '/batch/', new Blob([body], { type: 'text/plain' }))) keepUnsent(events); return; }
      fetch(HOST + '/batch/', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: body.length < 60000 })
        .then((r) => { if (!r.ok && r.status >= 500) keepUnsent(events); })
        .catch((e) => { keepUnsent(events); console.warn('[NL2Analytics]', e); });
    } catch (e) { keepUnsent(events); console.warn('[NL2Analytics]', e); }
  }
  function flush(beacon) { clearTimeout(flushTimer); flushTimer = null; send(takeUnsent().concat(queue.splice(0)), beacon); }

  function capture(event, props, extra) {
    if (!enabled) return;
    props = Object.assign({}, props || {});
    if (event === 'cloud_push') { stats.pushes++; if (Math.random() >= PUSH_SAMPLE) return; props.sample_rate = PUSH_SAMPLE; }
    if (event === 'cloud_push_failed') stats.push_fail++;
    const ts = new Date().toISOString();
    ready.then(() => {
      queue.push({ event, distinct_id: distinctId, timestamp: ts, properties: Object.assign(base(), props, extra || {}) });
      if (!flushTimer) flushTimer = setTimeout(() => flush(false), 3000);
    });
  }
  window.NL2Analytics = { capture, stats, enabled, flush: () => ready.then(() => flush(true)) };
  // События, которые cloudsave.js отправил раньше, чем загрузилась аналитика (аудит CODE-15).
  const early = window.__nl2Diag || []; window.__nl2Diag = null;
  if (!enabled) return;
  for (const [ev, p] of early) capture(ev, p);

  const firstOpen = !lsGet('nl2_seen');
  lsSet('nl2_seen', '1');
  const opens = (+lsGet('nl2_opens') || 0) + 1; lsSet('nl2_opens', String(opens));
  // app_open создаёт профиль игрока: в PostHog работают когорты и удержание (аудит MON-08).
  capture('app_open', { first_open: firstOpen, opens, start_param: startParam }, {
    $process_person_profile: true,
    $set_once: { first_seen: new Date().toISOString(), first_start_param: startParam, first_platform: tg && tg.platform },
    $set: { last_platform: tg && tg.platform, app_version: APP_VERSION },
  });
  // Открыто из Telegram, но SDK не поднялся: облако и реклама в этой сессии не работают.
  if (hinted && !inTelegram) capture('tg_sdk_missing', { has_tg_object: !!tg });

  // ---- данные о жизни из рантайма (gamehooks.js) ----------------------------------------
  const G = () => window.NL2Game;
  const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
  function lifeProps() {
    const g = G(); if (!g || !g.runtime) return {};
    return { age: num(g.v('PlayerAge')), money: num(g.v('PlayerMoney')), coins: num(g.v('Cristals')), game_type: num(g.v('ActiveGameType')),
      sex: num(g.v('PlayerPol')), vampire: num(g.v('Vampirism_ON')), has_job: num(g.v('HaveJob')), job: num(g.v('PlayerJob')),
      random_death: num(g.v('RandomDeath')), home: (g.v('HomeNow') || '').toString().slice(0, 40) || null };
  }

  // События игры видны по записям в её хранилище (см. cloudsave.js: window.NL2Storage).
  if (window.NL2Storage) {
    window.NL2Storage.onWrite((db, op, key, val) => {
      if (op !== 'put') return;
      if (key === 'Record') capture('record', { years: +val || 0 });
      if (key === 'Language') capture('language_set', { game_lang: +val === 1 ? 'en' : 'ru' });
    });
  }

  // ---- экраны: время загрузки, начало жизни, воронка первых запусков (аудит MON-06) ------------------
  let loaded = false, lastScreen = null;
  const hookScreens = () => {
    const g = G(); if (!g) return setTimeout(hookScreens, 300);
    g.onLayout((cur) => {
      if (!cur || TECH_SCREENS.includes(cur) || cur === lastScreen) return;
      const was = lastScreen; lastScreen = cur;
      if (!loaded) { loaded = true; capture('game_loaded', { load_ms: Math.round(performance.now()), first_screen: cur }); }
      // life_end — по экрану итогов жизни, пока переменные ещё от этой жизни (аудит QA-02: Deathes игра пишет и при входе в меню).
      // Отметка nl2_life_end не даёт отправить событие повторно, если страницу перезагрузили на экране итогов.
      if (cur === 'Result' && !lsGet('nl2_life_end')) { lsSet('nl2_life_end', '1'); capture('life_end', Object.assign({ lives_total: num(g.v('Deathes')) }, lifeProps())); }
      if (cur === 'Detstvo' && was === 'Start') { try { localStorage.removeItem('nl2_life_end'); } catch (e) {} }
      if (cur === 'Detstvo' && was === 'Start') capture('life_start', { game_type: num(g.v('ActiveGameType')), sex: num(g.v('PlayerPol')), lives_total: num(g.v('Deathes')) });
      if (opens <= SCREEN_VIEW_OPENS && stats.screens < 60) { stats.screens++; capture('screen_view', { screen: cur, prev: was, t_s: Math.round((Date.now() - t0) / 1000), opens }); }
    });
  };
  hookScreens();

  // ---- ошибки JS (не больше 3 за сессию) ------------------------------------------------------
  function jsError(msg, src, line) {
    if (stats.errors >= 3) return; stats.errors++;
    capture('js_error', { message: String(msg || '').slice(0, 160), source: String(src || '').split('/').pop().slice(0, 60), line: line || null, screen: lastScreen });
  }
  window.addEventListener('error', (e) => jsError(e.message, e.filename, e.lineno));
  window.addEventListener('unhandledrejection', (e) => jsError('unhandled: ' + ((e.reason && (e.reason.message || e.reason)) || ''), '', null));

  // Пауза сессии: visibilitychange, pagehide или Telegram deactivated — что сработает первым (один раз на паузу).
  let paused = false;
  function pause(why) {
    if (paused) return; paused = true;
    capture('session_pause', { seconds: Math.round((Date.now() - t0) / 1000), ads_shown: stats.ads_shown, ads_granted: stats.ads_granted,
      cloud_pushes: stats.pushes, cloud_push_fail: stats.push_fail, screen: lastScreen, via: why });
    ready.then(() => flush(true));
  }
  const resume = () => { paused = false; };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? pause('hidden') : resume()));
  window.addEventListener('pagehide', () => pause('pagehide'));
  try { tg && tg.onEvent('deactivated', () => pause('deactivated')); tg && tg.onEvent('activated', resume); } catch (e) {}
})();
