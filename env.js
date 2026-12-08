// Окружение сборки. Единственный файл, который отличается между боевой и тестовой версиями.
// Боевая: NL2_ENV = 'production'. Тестовая: 'staging' (отдельный бот, отдельный сайт, своё облако).
(function () {
  window.NL2_ENV = 'staging';
  // Пока у тестовой версии нет своей площадки AdsGram: реклама — заглушка, награда выдаётся сразу.
  // Когда появится тестовый блок: NL2_ADSGRAM_BLOCK_ID = '<id>' и убрать NL2_ADS_TEST_STUB.
  window.NL2_ADSGRAM_BLOCK_ID = '';
  window.NL2_ADS_TEST_STUB = true;
  if (window.NL2_ENV !== 'production') {
    const badge = () => {
      const b = document.createElement('div');
      b.textContent = 'ТЕСТ';
      b.style.cssText = 'position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:99999;pointer-events:none;' +
        'background:#e53935;color:#fff;font:700 11px/1 system-ui,sans-serif;letter-spacing:1px;padding:3px 8px;border-radius:8px;opacity:.85';
      document.body.appendChild(b);
    };
    if (document.body) badge(); else document.addEventListener('DOMContentLoaded', badge);
  }
})();
