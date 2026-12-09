// Механики роста (аудит, блок 6): «Поделиться жизнью» на экране итогов и ярлык на главный экран.
// Рантайм и main.js не меняются: кнопка — HTML поверх холста, данные читаются из рантайма через NL2Game.
(function () {
  const T = window.NL2Telegram || {};
  const tg = T.tg, inTelegram = !!T.inTelegram;
  const v = (min) => !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(min));
  const cap = (e, p) => { try { window.NL2Analytics && window.NL2Analytics.capture(e, p || {}); } catch (x) {} };
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, val) => { try { localStorage.setItem(k, val); } catch (e) {} };
  const APP_LINK = window.NL2_ENV === 'staging' ? 'https://t.me/NewLife2TestBot/test' : 'https://t.me/NewLife2GameBot/newlife2';

  // Видимые надписи текущего экрана: [{t, x, y, w, h}] в координатах окна.
  function texts() {
    const g = window.NL2Game, rt = g && g.runtime, c = document.querySelector('canvas');
    const out = [];
    if (!rt || !c) return out;
    const r = c.getBoundingClientRect();
    try {
      for (const ot of rt.GetAllObjectClasses()) {
        for (const inst of ot.GetInstances()) {
          const s = inst.GetSdkInstance && inst.GetSdkInstance();
          const t = s && s._text;
          if (typeof t !== 'string' || !t.trim()) continue;
          const wi = inst.GetWorldInfo(); if (!wi || !wi.IsVisible() || !wi.GetLayer().IsVisible()) continue;
          const bb = wi.GetBoundingBox(); const L = wi.GetLayer();
          const [x1, y1] = L.LayerToCanvasCss(bb.getLeft(), bb.getTop());
          const [x2, y2] = L.LayerToCanvasCss(bb.getRight(), bb.getBottom());
          out.push({ t, x: r.left + x1, y: r.top + y1, w: x2 - x1, h: y2 - y1 });
        }
      }
    } catch (e) {}
    return out;
  }

  // ---------- «Поделиться жизнью» ----------
  const EPI = /^\s*(Прожито лет|Years lived)\s*:/i;
  const STATS = /^\s*(Статистика|Stats)\s*$/i;
  let btn = null, timer = null;

  function epitaph() {
    const e = texts().find((o) => EPI.test(o.t));
    return e ? e.t.replace(/\s+/g, ' ').trim() : '';
  }
  function shareUrl(epi) {
    const ru = /[А-Яа-яЁё]/.test(epi);
    const max = 700;
    const body = epi.length > max ? epi.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : epi;
    const text = (ru ? 'Вот какой получилась моя жизнь в New Life 2:\n\n«' + body + '»' : 'Here is how my life turned out in New Life 2:\n\n"' + body + '"');
    return 'https://t.me/share/url?url=' + encodeURIComponent(APP_LINK + '?startapp=share_life') + '&text=' + encodeURIComponent(text);
  }
  function makeBtn() {
    const b = document.createElement('button');
    b.id = 'nl2Share';
    b.type = 'button';
    b.style.cssText = 'position:fixed;z-index:20;display:none;box-sizing:border-box;margin:0;padding:0 12px;border:3px solid #fff;border-radius:16px;' +
      'background:#0090ab;color:#fff;font:600 18px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.2px;cursor:pointer;' +
      'box-shadow:0 2px 0 rgba(0,0,0,.18);-webkit-tap-highlight-color:transparent;touch-action:manipulation';
    b.addEventListener('click', () => {
      const epi = epitaph(); if (!epi) return;
      const url = shareUrl(epi);
      cap('share_open', { source: 'life_result', age: window.NL2Game && window.NL2Game.v('PlayerAge') });
      try { window.NL2Haptic && window.NL2Haptic('impact'); } catch (e) {}
      if (inTelegram) tg.openTelegramLink(url); else window.open(url, '_blank');
    });
    document.body.appendChild(b);
    return b;
  }
  function place() {
    const g = window.NL2Game;
    if (!g || g.layout() !== 'Result') return hide();
    const all = texts();
    const epi = all.find((o) => EPI.test(o.t)), stats = all.find((o) => STATS.test(o.t));
    // Пока открыто окно бонуса или окно игры — кнопку не показываем, чтобы она не лежала поверх окна.
    if (!epi || !stats || g.v('Message_Active') || window.__nl2Asking) return hide();
    const c = document.querySelector('canvas'); const r = c.getBoundingClientRect();
    const w = Math.round(r.width * 0.78), h = Math.max(36, Math.round(r.width * 0.095));
    const statsTop = stats.y + stats.h / 2 - r.width * 0.055;   // верх кнопки «Статистика» (сама надпись — по её центру)
    const top = Math.round(statsTop - h - r.width * 0.03);
    btn = btn || makeBtn();
    btn.textContent = /[А-Яа-яЁё]/.test(epi.t) ? 'Поделиться жизнью' : 'Share my life';
    btn.style.fontSize = Math.max(14, Math.round(h * 0.42)) + 'px';
    Object.assign(btn.style, { left: Math.round(r.left + (r.width - w) / 2) + 'px', top: top + 'px', width: w + 'px', height: h + 'px', display: 'block' });
  }
  function hide() { if (btn) btn.style.display = 'none'; }

  // ---------- Ярлык на главный экран ----------
  // Один раз после 2-й жизни; если игрок отказался — ещё раз после 5-й, дальше не спрашиваем.
  function homeState() { try { return JSON.parse(lsGet('nl2_home') || '{}'); } catch (e) { return {}; } }
  // Переменные игры при входе в меню ещё пустые (Load_Arrayes → PostLoad → MainMenu, затем чтение из хранилища),
  // поэтому число жизней читаем через 1,5 с и, если оно ещё 0, повторяем.
  function maybeHome(tries) {
    if (!inTelegram || !v('8.0') || typeof tg.addToHomeScreen !== 'function') return;
    const st = homeState(); const asked = st.n || 0;
    if (st.added || asked >= 2) return;
    const g = window.NL2Game;
    setTimeout(() => {
      if (g.layout() !== 'MainMenu') return;
      const lives = +g.v('Deathes') || 0;
      if (!lives && (tries || 0) < 3) return maybeHome((tries || 0) + 1);
      if (!((asked === 0 && lives >= 2) || (asked === 1 && lives >= 5))) return;
      if (g.v('Message_Active') || window.__nl2Asking || (window.NL2Ads && window.NL2Ads.showing)) return;
      const ask = () => {
        lsSet('nl2_home', JSON.stringify({ n: asked + 1, lives }));
        cap('home_prompt', { lives, attempt: asked + 1 });
        try { tg.addToHomeScreen(); } catch (e) {}
      };
      if (typeof tg.checkHomeScreenStatus === 'function') {
        try {
          tg.checkHomeScreenStatus((status) => {
            if (status === 'added') { lsSet('nl2_home', JSON.stringify({ n: asked, added: true })); return; }
            if (status === 'unsupported') return;
            ask();
          });
        } catch (e) { ask(); }
      } else ask();
    }, 1500);
  }
  if (inTelegram && tg && tg.onEvent) {
    try {
      tg.onEvent('homeScreenAdded', () => { const st = homeState(); st.added = true; lsSet('nl2_home', JSON.stringify(st)); cap('home_added', { lives: st.lives }); });
    } catch (e) {}
  }

  const start = () => {
    const g = window.NL2Game; if (!g) return setTimeout(start, 500);
    g.ready.then(() => {
      g.onLayout((cur, was) => {
        clearInterval(timer); timer = null; hide();
        if (cur === 'Result') { timer = setInterval(place, 300); place(); }
        if (cur === 'MainMenu' && was) maybeHome();
      });
      window.addEventListener('resize', () => { if (timer) place(); });
    });
  };
  start();
  window.NL2Growth = { shareUrl, epitaph, place };
})();
