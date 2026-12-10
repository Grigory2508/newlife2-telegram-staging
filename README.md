# New Life 2 — тестовая версия для Telegram

Тестовая сборка порта New Life 2 (Construct 3, HTML5) в Telegram Mini App.
Бот: @NewLife2TestBot, ссылка: https://t.me/NewLife2TestBot/test.
Боевая версия живёт в отдельном репозитории `newlife2-telegram`; в неё переносится только то, что проверено здесь, и только с «да» владельца.

## Что где

| Путь | Что это | Можно менять |
| --- | --- | --- |
| `scripts/c3runtime.js`, `scripts/main.js`, воркеры | Рантайм Construct 3 из экспорта 1.7.3.0 | Нет |
| `data.json` | Логика игры из экспорта | Только точечно, через `patches/` |
| `*_RU.json`, `*_EN.json` и другие JSON | Таблицы данных игры | Да; изменения отражать в `patches/tables.json` |
| `env.js` | Единственное отличие тестовой версии от боевой (`NL2_ENV`, реклама) | Да |
| `cloudsave.js` | Облачные сохранения в Telegram CloudStorage | Да |
| `adbridge.js` | Реклама: AdsGram вместо плагина Construct | Да |
| `analytics.js` | Аналитика PostHog (EU), случайный id игрока | Да |
| `telegram.js` | Инициализация Telegram SDK, цвета, ссылки | Да |
| `gamehooks.js` | Доступ к рантайму игры: переменные по SID, смена экранов | Да |
| `tgui.js` | Кнопка «Назад» Telegram, Esc, колесо мыши, вибрация | Да |
| `growth.js` | «Поделиться жизнью», ярлык на главный экран | Да |
| `vendor/` | Своя копия Telegram WebApp SDK 8.0, fflate | Только обновление версий |
| `patches/` | Правки экспорта относительно базы и проверка их воспроизводимости | Да |
| `tests/` | Сквозные тесты Playwright и страница-имитация Telegram | Да |

## Как проверить изменения

```
pip install playwright --break-system-packages   # Chromium нужен свой или из playwright install
python3 tests/serve.py &                          # сервер на 127.0.0.1:8767
python3 patches/apply.py --check                  # база + правки = текущие файлы
cd tests/e2e && python3 t_tgui.py                 # пример: один сценарий
```

Список сценариев и что каждый проверяет — в `tests/README.md`.

## Правила

- В `scripts/c3runtime.js` и `scripts/main.js` правок нет.
- `data.json` и таблицы — только точечные замены с проверкой числа вхождений, без переформатирования.
- Пуш в этот репозиторий — без отдельного согласования; перенос в боевую — только после проверки в @NewLife2TestBot и с «да» владельца.
- История изменений — `CHANGELOG.md`. Подробный журнал ранних правок порта (до этого репозитория) — README_HTML5.txt в рабочей папке владельца.
