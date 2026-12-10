// Тексты нашего слоя (ревью кода, шаг 4): один словарь и одно правило выбора языка.
// Язык: выбранный игроком в игре (ключ Language в хранилище игры). Пока хранилище не прочитано — копия выбора
// с прошлого запуска (nl2_lang). Игрок ещё не выбирал — язык Telegram: русский для ru, uk, be, kk и при пустом
// языке, иначе английский. Игра знает только эти два языка.
// NL2I18n.lang() → 'ru' | 'en';  NL2I18n.t('key') → строка;  NL2I18n.t('key', 'en') — на заданном языке;
// NL2I18n.t('key', { epi: '…' }) — с подстановкой {epi}.
(function () {
  const D = {
    loading: ['Загрузка…', 'Loading…'],
    // cloudsave.js
    save_retry_title: ['Сохранение не загрузилось', 'Save not loaded'],
    save_retry_text: ['Не получилось загрузить сохранение из облака Telegram. Проверьте интернет и нажмите «Повторить». Пока сохранение не загрузится, прогресс на этом устройстве в облако не отправляется — облачная копия не пострадает.',
      'Could not load your save from Telegram cloud. Check your connection and tap Retry. Until it loads, progress on this device is not uploaded, so your cloud save stays safe.'],
    save_retry_btn: ['Повторить', 'Retry'],
    save_newer: ['На другом устройстве есть более новое сохранение. Загрузить его? Если нет, прогресс с этого устройства заменит его.',
      'A newer save from another device is available. Load it? If not, progress from this device will replace it.'],
    delete_confirm: ['Удалить весь прогресс New Life 2 — в облаке Telegram и на этом устройстве? Это нельзя отменить.',
      'Delete all New Life 2 progress — in Telegram cloud and on this device? This cannot be undone.'],
    delete_done: ['Данные игры удалены.', 'Game data deleted.'],
    delete_failed: ['Не удалось удалить данные. Попробуйте ещё раз.', 'Could not delete data. Please try again.'],
    // adbridge.js
    ads_desktop: ['Видео за награду пока работают только в мобильном Telegram. На компьютере этот бонус недоступен.',
      'Rewarded videos currently work only in the Telegram mobile app. This bonus is not available on desktop.'],
    // telegram.js, growth.js
    share_game: ['Проживи свою жизнь заново в New Life 2 — симулятор жизни прямо в Telegram',
      'Live a whole new life in New Life 2 — a life simulator right inside Telegram'],
    share_life_btn: ['Поделиться жизнью', 'Share my life'],
    share_life_text: ['Вот какой получилась моя жизнь в New Life 2:\n\n«{epi}»', 'Here is how my life turned out in New Life 2:\n\n"{epi}"'],
  };
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  function telegramLang() {
    let code = '';
    try { code = (window.Telegram.WebApp.initDataUnsafe.user.language_code || '').toLowerCase(); } catch (e) {}
    return !code || code.indexOf('ru') === 0 || ['uk', 'be', 'kk'].includes(code.slice(0, 2)) ? 'ru' : 'en';
  }
  // Выбор игрока — ключ Language в хранилище игры (его пишет экран выбора языка и настройки).
  // Переменная рантайма для этого не годится: после перезагрузки на экране детства она остаётся 0.
  let chosen = null;   // 'ru' | 'en' | null — ещё не прочитали или игрок не выбирал
  const fromStorage = (v) => (v === undefined || v === null || v === '' ? null : +v === 1 ? 'en' : 'ru');
  function remember(l) { if (!l) return; chosen = l; if (lsGet('nl2_lang') !== l) lsSet('nl2_lang', l); }
  function lang() {
    if (chosen) return chosen;
    const saved = lsGet('nl2_lang');   // копия выбора с прошлого запуска: хранилище игры читается не сразу
    return saved === 'en' || saved === 'ru' ? saved : telegramLang();
  }
  function t(key, l, vars) {
    if (l && typeof l === 'object') { vars = l; l = null; }
    const row = D[key]; if (!row) return key;
    let s = row[(l || lang()) === 'en' ? 1 : 0];
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    return s;
  }
  // ready — выбор из хранилища прочитан (или прошло 1,5 с): окна, которые появляются при запуске, ждут его.
  let readyDone; const ready = new Promise((ok) => { readyDone = ok; setTimeout(ok, 1500); });
  window.NL2I18n = { lang, t, telegramLang, dict: D, ready };
  // Хранилище игры перехватывает cloudsave.js (подключается после этого файла) — берём лениво.
  (function hook(n) {
    const S = window.NL2Storage;
    if (!S || !S.get) { if ((n || 0) < 30) setTimeout(() => hook((n || 0) + 1), 50); else readyDone(); return; }
    S.onWrite((db, op, key, val) => { if (op === 'put' && key === 'Language') remember(fromStorage(val)); });
    S.get('Language').then((v) => { if (!chosen) remember(fromStorage(v)); readyDone(); }, () => readyDone());
  })();
})();
