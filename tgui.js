// Telegram-интерфейс поверх игры (аудит UI-07, UI-09, UI-21): кнопка «Назад» Telegram и Esc, колесо мыши, вибро.
// Рантайм и main.js не меняются: нажатия синтезируются событиями указателя по холсту.
(function () {
  const tg = window.NL2Telegram && window.NL2Telegram.tg;
  const inTelegram = !!(window.NL2Telegram && window.NL2Telegram.inTelegram);
  const v = (min) => !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(min));
  const BACK_WORDS = ['назад', 'back'];
  let canvas = null;
  const getCanvas = () => (canvas && canvas.isConnected ? canvas : (canvas = document.querySelector('canvas')));
  let synthetic = false;   // наши события не вызывают вибро и не считаются колесом

  // Нажатие в точке экрана (CSS-пиксели окна): pointerdown → pointerup, как палец.
  function tap(x, y, type) {
    const c = getCanvas(); if (!c) return;
    const o = { clientX: x, clientY: y, pointerId: 77, pointerType: type || 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: 1 };
    synthetic = true;
    try {
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      setTimeout(() => { c.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 }))); synthetic = false; }, 60);
    } catch (e) { synthetic = false; }
  }
  function drag(x, y, dy) {
    const c = getCanvas(); if (!c) return;
    const o = { clientX: x, clientY: y, pointerId: 78, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: 1 };
    synthetic = true;
    try {
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        setTimeout(() => c.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, o, { clientY: y + (dy * i) / steps }))), i * 16);
      }
      setTimeout(() => { c.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { clientY: y + dy, buttons: 0 }))); synthetic = false; }, (steps + 1) * 16 + 20);
    } catch (e) { synthetic = false; }
  }

  // Видимая надпись «Назад»/«Back» на текущем экране (самая нижняя) → её центр в координатах окна.
  function findBack() {
    const g = window.NL2Game, rt = g && g.runtime; const c = getCanvas();
    if (!rt || !c) return null;
    if (g.v('Message_Active')) return null;   // открыто окно игры: её кнопки «Назад» в это время не принимают нажатия
    let best = null;
    try {
      for (const ot of rt.GetAllObjectClasses()) {
        for (const inst of ot.GetInstances()) {
          const s = inst.GetSdkInstance && inst.GetSdkInstance();
          const t = s && (s._text !== undefined ? s._text : null);
          if (typeof t !== 'string' || !BACK_WORDS.includes(t.trim().toLowerCase())) continue;
          const wi = inst.GetWorldInfo(); if (!wi || !wi.IsVisible() || !wi.GetLayer().IsVisible()) continue;
          const bb = wi.GetBoundingBox(); const cx = (bb.getLeft() + bb.getRight()) / 2, cy = (bb.getTop() + bb.getBottom()) / 2;
          const [px, py] = wi.GetLayer().LayerToCanvasCss(cx, cy);
          const r = c.getBoundingClientRect();
          const x = r.left + px, y = r.top + py;
          if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
          if (!best || y > best.y) best = { x, y };
        }
      }
    } catch (e) { return null; }
    return best;
  }
  const goBack = () => { const b = findBack(); if (b) { tap(b.x, b.y); haptic('impact'); return true; } return false; };

  // Кнопка «Назад» Telegram: видна, когда на экране есть своя кнопка «Назад».
  if (inTelegram && v('6.1') && tg.BackButton) {
    let shown = false;
    tg.BackButton.onClick(goBack);
    setInterval(() => {
      const want = document.visibilityState === 'visible' && !!findBack();
      if (want !== shown) { shown = want; try { want ? tg.BackButton.show() : tg.BackButton.hide(); } catch (e) {} }
    }, 400);
  }
  // Esc на компьютере — тоже «Назад».
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && goBack()) e.preventDefault(); });

  // Колесо мыши → перетаскивание списка (вакансии, курсы, города). Мелкие порции (тачпад) копятся, пока не наберётся
  // 60 px: короткое перетаскивание Construct принимает за нажатие кнопки под курсором.
  const WHEEL_MIN = 60;
  let acc = 0, at = null, wheelTimer = null, idleTimer = null;
  window.addEventListener('wheel', (e) => {
    const c = getCanvas(); if (!c) return;
    const rr = c.getBoundingClientRect();
    if (e.clientX < rr.left || e.clientX > rr.right || e.clientY < rr.top || e.clientY > rr.bottom) return;
    e.preventDefault();
    acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY; at = { x: e.clientX, y: e.clientY };
    clearTimeout(idleTimer); idleTimer = setTimeout(() => { acc = 0; }, 500);   // остаток без продолжения забываем
    if (wheelTimer || synthetic) return;
    wheelTimer = setTimeout(() => {
      wheelTimer = null; if (Math.abs(acc) < WHEEL_MIN) return;
      const r = c.getBoundingClientRect();
      const dy = Math.max(-r.height * 0.35, Math.min(r.height * 0.35, -acc)); acc = 0;
      drag(at.x, Math.max(r.top + 4, Math.min(r.bottom - 4, at.y)), dy);
    }, 100);
  }, { passive: false });

  // Вибро: лёгкий отклик на касание (не чаще раза в 80 мс), ошибка — при неудачной рекламе.
  let lastHaptic = 0;
  function haptic(kind) {
    if (!inTelegram || !v('6.1') || !tg.HapticFeedback) return;
    try {
      if (kind === 'error') tg.HapticFeedback.notificationOccurred('error');
      else if (kind === 'impact') tg.HapticFeedback.impactOccurred('light');
      else { const now = Date.now(); if (now - lastHaptic < 80) return; lastHaptic = now; tg.HapticFeedback.selectionChanged(); }
    } catch (e) {}
  }
  window.NL2Haptic = haptic;
  document.addEventListener('pointerup', (e) => { if (!synthetic && e.pointerType !== 'mouse' && e.target === getCanvas()) haptic('tap'); }, true);
  window.NL2UI = { tap, drag, findBack, goBack };
})();
