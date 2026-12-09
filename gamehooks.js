// Доступ к рантайму Construct для аналитики и веб-механик (рантайм и main.js не меняются).
// NL2Game.ready — промис, который выполняется, когда игра запустилась и рантайм найден.
// NL2Game.v('PlayerAge') — значение глобальной переменной игры, NL2Game.layout() — текущий экран,
// NL2Game.onLayout(fn) — fn(новый экран, прошлый экран) при каждой смене экрана.
(function () {
  // Глобальные переменные игры: имя → SID из data.json.
  const SID = {
    PlayerAge: 360913256500691, PlayerMoney: 126620321736509, PlayerHealth: 846075236707753,
    Cristals: 994127839266680, VideoType: 855899708521403, Deathes: 693570778844673, Record: 930109279450758,
    ActiveGameType: 255917881347238, PlayerPol: 385542197004326, PlayerJob: 763729689392328, HaveJob: 562512633246941,
    HomeNow: 173911374537063, Message_Active: 451118101387934, Vampirism_ON: 484163442922598, RandomDeath: 748888211266814, Tutorial: 762023718221727,
  };
  let rt = null, done;
  const listeners = [];
  const api = window.NL2Game = {
    ready: new Promise((ok) => { done = ok; }),
    get runtime() { return rt; },
    v(name) {
      try { const x = rt && rt.GetEventSheetManager().GetEventVariableBySID(SID[name]); return x ? x.GetValue() : null; } catch (e) { return null; }
    },
    layout() { try { return rt ? rt.GetMainRunningLayout().GetName() : null; } catch (e) { return null; } },
    onLayout(fn) { listeners.push(fn); },
  };
  let prev = null;
  function attach(r) {
    rt = r;
    try {
      rt.Dispatcher().addEventListener('afterlayoutstart', () => {
        const cur = api.layout(); const was = prev; prev = cur;
        for (const fn of listeners) { try { fn(cur, was); } catch (e) {} }
      });
    } catch (e) { console.warn('[NL2Game] no dispatcher', e); }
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
