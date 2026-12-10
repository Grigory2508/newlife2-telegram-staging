// Контракт с игрой (ревью кода, шаг 4): всё, на что наши скрипты опираются внутри сборки Construct, — в одном месте.
// Имена и SID взяты из data.json сборки 1.7.3.0. gamehooks.js проверяет контракт при старте и шлёт hooks_mismatch,
// если чего-то нет (например, после пересборки игры). Меняешь сборку — сначала прогони tests/e2e/t_contract.py.
(function () {
  window.NL2Contract = {
    // Глобальные переменные: наше имя → SID в data.json (имя в игре — в комментарии, если отличается).
    vars: {
      PlayerAge: 360913256500691, PlayerMoney: 126620321736509, PlayerHealth: 846075236707753, PlayerFeelLife: 713022050723112,
      Cristals: 994127839266680, VideoType: 855899708521403, Deathes: 693570778844673, Record: 930109279450758,
      ActiveGameType: 255917881347238, PlayerPol: 385542197004326, PlayerJob: 763729689392328, HaveJob: 562512633246941,
      HomeNow: 173911374537063, Message_Active: 451118101387934, Vampirism_ON: 484163442922598, RandomDeath: 748888211266814,
      Tutorial: 762023718221727,
      Language: 582234400509266,   // в игре «Langauge»: 0 — русский, 1 — английский. Для выбора языка не годится: после
                                   // перезагрузки на экране детства остаётся 0 — i18n.js берёт ключ Language из хранилища игры
      // для движка событий (проверено tests/e2e/spike_writes.py: запись переживает год, слот и облако)
      SexPeoples: 617246859712134, SexPeoplesAll: 195302773319855, PensionStazh: 926318053365607, Credit: 211927305419828,
      SelectDiseases: 811133328237582, RelationsStatus: 170063326674300, Childs: 763903109597155, Marrieds: 167999313714896,
      Lucky: 731617275505880, YearsMarried: 426292161976188, HomeInInvent: 530011328913440, Grandchild: 114267275867053,
      RandomEventInThisYear: 108672714229324, Cheating: 676251153948041,
    },
    // Типы объектов.
    types: {
      back: 'Button_Back',          // спрайт кнопки внизу экрана; на 34 экранах это «Назад»
      epitaph: 'Result_text',       // экран итогов: «Прожито лет: …» и эпитафия
      statsButton: 'Menu_Button_2', // экран итогов: кнопка «Статистика»
      family: 'Array_Family', sexList: 'Array_SexList', peoples: 'Array_Peoples', stat: 'Array_Stat', names: 'Array_Names',
    },
    // Экраны.
    layouts: { menu: 'MainMenu', game: 'Game', result: 'Result', language: 'SelectLenguage', start: 'Start', childhood: 'Detstvo' },   // start/childhood — воронка в analytics.js
    // На этих экранах Button_Back — не «Назад»: на итогах это «На кладбище» (переход вперёд).
    backExclude: ['Result'],
    // Плагины рантайма, без которых наш слой не работает.
    globals: ['C3MobileAdvertsAPI'],
  };
})();
