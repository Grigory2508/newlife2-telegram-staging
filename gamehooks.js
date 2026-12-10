// Доступ к рантайму Construct для аналитики и веб-механик (рантайм и main.js не меняются).
// NL2Game.ready — промис, который выполняется, когда игра запустилась и рантайм найден.
// NL2Game.v('PlayerAge') — значение глобальной переменной игры, NL2Game.layout() — текущий экран,
// NL2Game.onLayout(fn) — fn(новый экран, прошлый экран) при каждой смене экрана.
// NL2Game.visible('back') — видимые экземпляры типа из контракта: [{inst, text, x, y, left, top, right, bottom}] в координатах окна.
// Имена переменных, типов и экранов — в game-contract.js; при старте контракт проверяется (NL2Game.contract).
(function () {
  const C = window.NL2Contract || { vars: {}, types: {}, layouts: {}, backExclude: [], globals: [] };
  let rt = null, done;
  const listeners = [];
  const api = window.NL2Game = {
    ready: new Promise((ok) => { done = ok; }),
    get runtime() { return rt; },
    contract: null,   // { ok, missing: [...] } после первой проверки
    v(name) {
      try { const x = rt && rt.GetEventSheetManager().GetEventVariableBySID(C.vars[name]); return x ? x.GetValue() : null; } catch (e) { return null; }
    },
    layout() { try { return rt ? rt.GetMainRunningLayout().GetName() : null; } catch (e) { return null; } },
    onLayout(fn) { listeners.push(fn); },
    visible(key) {
      const out = [];
      const c = document.querySelector('canvas'); const name = C.types[key] || key;
      if (!rt || !c) return out;
      try {
        const ot = rt.GetObjectClassByName(name); if (!ot) return out;
        const r = c.getBoundingClientRect();
        for (const inst of ot.GetInstances()) {
          const wi = inst.GetWorldInfo && inst.GetWorldInfo();
          if (!wi || !wi.IsVisible() || !wi.GetLayer().IsVisible()) continue;
          const bb = wi.GetBoundingBox(), L = wi.GetLayer();
          const [x1, y1] = L.LayerToCanvasCss(bb.getLeft(), bb.getTop());
          const [x2, y2] = L.LayerToCanvasCss(bb.getRight(), bb.getBottom());
          const left = r.left + x1, top = r.top + y1, right = r.left + x2, bottom = r.top + y2;
          const x = (left + right) / 2, y = (top + bottom) / 2;
          if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;   // за краем экрана (игра прячет объекты сдвигом)
          const s = inst.GetSdkInstance && inst.GetSdkInstance();
          out.push({ inst, text: s && typeof s._text === 'string' ? s._text : null, x, y, left, top, right, bottom });
        }
      } catch (e) {}
      return out;
    },
  };

  // Самопроверка: все SID, типы, экраны и плагины из контракта есть в этой сборке.
  function check() {
    const missing = [];
    try {
      const em = rt.GetEventSheetManager();
      for (const [n, sid] of Object.entries(C.vars)) { let ok = false; try { ok = !!em.GetEventVariableBySID(sid); } catch (e) {} if (!ok) missing.push('var:' + n); }
      for (const [k, n] of Object.entries(C.types)) { let ok = false; try { ok = !!rt.GetObjectClassByName(n); } catch (e) {} if (!ok) missing.push('type:' + k); }
      const lm = rt.GetLayoutManager();
      const names = new Set([...Object.values(C.layouts), ...C.backExclude]);
      for (const n of names) { let ok = false; try { ok = !!lm.GetLayoutByName(n); } catch (e) {} if (!ok) missing.push('layout:' + n); }
      for (const n of C.globals) if (!self[n]) missing.push('global:' + n);
    } catch (e) { missing.push('check_failed:' + String(e && e.message || e).slice(0, 60)); }
    api.contract = { ok: !missing.length, missing };
    if (missing.length) {
      console.warn('[NL2Game] contract mismatch', missing);
      try { window.NL2Analytics && window.NL2Analytics.capture('hooks_mismatch', { missing: missing.slice(0, 20), n: missing.length }); } catch (e) {}
    }
  }

  let prev = null;
  function attach(r) {
    rt = r;
    try {
      rt.Dispatcher().addEventListener('afterlayoutstart', () => {
        const cur = api.layout(); const was = prev; prev = cur;
        for (const fn of listeners) { try { fn(cur, was); } catch (e) {} }
      });
    } catch (e) { console.warn('[NL2Game] no dispatcher', e); }
    check();
    prev = api.layout();
    done(api);
    for (const fn of listeners) { try { fn(prev, null); } catch (e) {} }
  }
  // Рантайм создаётся внутри c3runtime.js; ловим его на первом кадре через Runtime.prototype.Tick.
  const t0 = Date.now();
  (function wait() {
    const R = self.C3 && self.C3.Runtime;
    if (!R) { if (Date.now() - t0 < 120000) setTimeout(wait, 200); return; }
    const orig = R.prototype.Tick;
    R.prototype.Tick = function (...a) {
      R.prototype.Tick = orig;
      if (!rt) attach(this);
      return orig.apply(this, a);
    };
  })();
})();
