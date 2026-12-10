// Движок новых жизненных событий (шаг 5): события показываются поверх игры между годами, как окно игры.
// Документ: «New Life 2 — новые жизненные события». Первая партия — 10 событий (+ продолжения цепочек).
//
// Как устроено:
// • Год: игра увеличила возраст (экран Game). Ждём, пока игрок закроет окна года (Message_Active = 0 полторы секунды),
//   и с вероятностью CHANCE показываем одно подходящее событие. Не в год, когда у игры было своё случайное событие
//   (RandomEventInThisYear), и не чаще раза в MIN_GAP лет. Продолжения цепочек — без жребия, в свой год.
// • Последствия пишутся в переменные и массивы игры (проверено tests/e2e/spike_writes.py).
// • Память движка (показанные события, флаги) лежит в слоте сохранения игры (user_script_data) и уходит в облако
//   вместе с ним: при перезапуске память и состояние игры всегда из одного момента.
// • Тесты: tests/e2e/t_events.py. Для них есть NL2Events.debug (force, state, chance).
(function () {
  const C = window.NL2Contract || { vars: {}, types: {} };
  const CHANCE = 0.45, MIN_GAP = 2, CALM_MS = 1500;
  const G = () => window.NL2Game;
  const cap = (e, p) => { try { window.NL2Analytics && window.NL2Analytics.capture(e, p || {}); } catch (x) {} };
  const lang = () => (window.NL2I18n ? window.NL2I18n.lang() : 'ru');

  // ---------- доступ к игре ----------
  const rt = () => G() && G().runtime;
  function vobj(name) { try { return rt().GetEventSheetManager().GetEventVariableBySID(C.vars[name]); } catch (e) { return null; } }
  const get = (name) => { const o = vobj(name); return o ? o.GetValue() : null; };
  const set = (name, val) => { const o = vobj(name); if (o) o.SetValue(val); };
  const arr = (key) => { try { return rt().GetObjectClassByName(C.types[key]).GetInstances()[0].GetSdkInstance(); } catch (e) { return null; } };
  const fam = (r, c) => { const a = arr('family'); return a ? a.At(r, c, 0) : null; };
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  let rndFn = Math.random;
  const rnd = () => rndFn();   // тесты подменяют через NL2Events.debug.random

  // Состояние игры для условий.
  function snap() {
    return {
      age: +get('PlayerAge') || 0, money: +get('PlayerMoney') || 0, health: +get('PlayerHealth') || 0,
      male: +get('PlayerPol') !== 2, rel: +get('RelationsStatus') || 0, years: +get('YearsMarried') || 0,
      credit: +get('Credit') || 0, disease: +get('SelectDiseases') || 0, homes: +get('HomeInInvent') || 0,
      grandkids: +get('Grandchild') || 0, sexAll: +get('SexPeoplesAll') || 0, vampire: +get('Vampirism_ON') || 0,
      parent: fam(1, 1) === 1 || fam(2, 1) === 1, spouse: fam(4, 1) === 1, spouseRel: +fam(4, 8) || 0,
      gameEvent: +get('RandomEventInThisYear') || 0, feel: +get('PlayerFeelLife') || 0, cheating: +get('Cheating') || 0,
      friend: hasFriend(),
    };
  }
  // Друг в контактах игры: статус 2 или 3 в таблице людей (1 — знакомый, 4 — встречаетесь).
  function hasFriend() {
    const a = arr('peoples'); if (!a) return false;
    try { for (let r = 1; r < a.GetWidth(); r++) { const st = a.At(r, 1, 0); if (st === 2 || st === 3) return true; } } catch (e) {}
    return false;
  }

  // ---------- память движка (одна жизнь) ----------
  const fresh = () => ({ v: 1, age: null, last: -99, shown: {}, flags: {}, sexAll0: null, lastSex: 0 });
  let S = fresh();

  // ---------- последствия ----------
  // eff: { money, health, feel, rel (показатели супруга 8 и 9), sex (ситуативный секс), flag/unflag, setFlags }
  function apply(eff) {
    const out = {};
    if (eff.money) { const m = typeof eff.money === 'function' ? eff.money(snap()) : eff.money; set('PlayerMoney', Math.round(get('PlayerMoney') + m)); out.money = Math.round(m); }
    if (eff.health) { set('PlayerHealth', clamp(get('PlayerHealth') + eff.health, -100, 100)); out.health = eff.health; }
    if (eff.feel) { set('PlayerFeelLife', clamp(get('PlayerFeelLife') + eff.feel, -100, 100)); out.feel = eff.feel; }
    if (eff.rel) {
      const a = arr('family');
      if (a && fam(4, 1) === 1) { for (const c of [8, 9]) a.Set(4, c, 0, clamp((+a.At(4, c, 0) || 0) + eff.rel, 0, 100)); out.rel = eff.rel; }
    }
    if (eff.sex) addCasualSex();
    if (eff.fn) eff.fn();   // изменения памяти линии (шкала, этап) — после чисел
    for (const [k, val] of Object.entries(eff.flags || {})) S.flags[k] = val;
    for (const k of eff.unflag || []) delete S.flags[k];
    return out;
  }
  // Ситуативный секс: те же счётчики и список романов, что пишет игра (иначе разойдутся достижения и эпитафия).
  // Измену при паре или браке игра посчитает сама в конце года (LifeStoryPeoples: SexPeoples > 0 → Cheating).
  function addCasualSex() {
    const n = (+get('SexPeoplesAll') || 0) + 1;
    set('SexPeoples', (+get('SexPeoples') || 0) + 1); set('SexPeoplesAll', n);
    const list = arr('sexList'), names = rt().GetObjectClassByName(C.types.names || 'Array_Names');
    const male = +get('PlayerPol') !== 2, age = clamp((+get('PlayerAge') || 20) + Math.round(rnd() * 6 - 3), 18, 90);
    let who = lang() === 'en' ? 'Party acquaintance' : 'Знакомство на вечеринке';
    try {
      const N = names.GetInstances()[0].GetSdkInstance(); const r = 1 + Math.floor(rnd() * (N.GetWidth() - 2));
      who = N.At(r, male ? 1 : 0, 0) + N.At(r, 3, 0) + ', ' + age + ' ' + N.At(age, 2, 0);
    } catch (e) {}
    if (list && n < list.GetWidth()) { list.Set(n, 0, 0, who); list.Set(n, 1, 0, 1); }
  }

  // ---------- события ----------
  // id: { when(s) → bool, chain (продолжение без жребия), repeat (можно снова), text, options: [{ text, if(s), cost, go(s) → {eff, res} }] }
  const R = (ru, en) => ({ ru, en });
  const EV = {
    bully: {
      when: (s) => s.age >= 12 && s.age <= 14,
      text: R('В новом классе вас невзлюбили. Каждый день — подножки, обидные прозвища и смех за спиной.',
        'Your new classmates have it in for you. Every day it is tripping, nasty nicknames and laughter behind your back.'),
      options: [
        { text: R('Дать сдачи', 'Fight back'), go: () => ({ eff: { health: -5, flags: { fighter: 1 } }, res: R('Вы подрались с заводилой. Синяк сойдёт, а вас больше не трогают.', 'You fought the ringleader. The bruise will fade, and they leave you alone now.') }) },
        { text: R('Терпеть', 'Put up with it'), go: () => ({ eff: { feel: -10 }, res: R('Вы молчали до конца года. Школа стала местом, куда не хочется идти.', 'You kept quiet all year. School became a place you dread.') }) },
        { text: R('Рассказать родителям', 'Tell your parents'), if: (s) => s.parent, go: () => ({ eff: { feel: -3 }, res: R('Родители поговорили с учителем. Стало тише, но за «стукача» вас ещё долго дразнили.', 'Your parents talked to the teacher. Things calmed down, but they teased you as a snitch for a while.') }) },
      ],
    },
    cigarette: {
      when: (s) => s.age >= 13 && s.age <= 16,
      text: R('За гаражами старшие пустили по кругу сигарету. Дошла очередь до вас.', 'Behind the garages the older kids pass a cigarette around. Now it is your turn.'),
      options: [
        { text: R('Затянуться', 'Take a drag'), go: (s) => ({ eff: { feel: 3, flags: { smoker: s.age } }, res: R('Сначала закашлялись, через месяц уже покупали сами.', 'You coughed at first. A month later you were buying your own.') }) },
        { text: R('Отказаться', 'Say no'), go: () => ({ eff: {}, res: R('Над вами посмеялись и забыли. А вы так и не начали.', 'They laughed at you and moved on. You never started.') }) },
      ],
    },
    quit: {
      repeat: true,
      when: (s) => S.flags.smoker !== undefined && s.age >= 25 && s.age - (S.flags.smokerAsk || S.flags.smoker) >= 10,
      chain: true,
      text: R('Курение даёт о себе знать: по утрам кашель, на лестнице одышка. Может, пора бросить?', 'Smoking is catching up with you: a morning cough, short of breath on the stairs. Time to quit?'),
      options: [
        { text: R('Бросить', 'Quit'), go: (s) => (rnd() < 0.4
          ? { eff: { health: 5, unflag: ['smoker', 'smokerAsk'] }, res: R('Первые недели были адом, но вы справились. Дышать стало легче.', 'The first weeks were hell, but you made it. Breathing is easier now.') }
          : { eff: { health: -5, feel: -5, flags: { smokerAsk: s.age } }, res: R('Продержались месяц и сорвались. Злитесь на себя.', 'You lasted a month and relapsed. You are angry with yourself.') }) },
        { text: R('Курить дальше', 'Keep smoking'), go: (s) => ({ eff: { health: -5, flags: { smokerAsk: s.age } }, res: R('Вы закурили ещё одну. Здоровье это запомнит.', 'You light another one. Your health will remember.') }) },
      ],
    },
    party: {
      when: (s) => s.age >= 18 && s.age <= 30,
      text: R('Вечеринка у друзей затянулась до утра. Человек, с которым вы весь вечер танцевали, зовёт поехать к нему.', 'A party at your friends’ runs till dawn. The person you danced with all night asks you to come back to their place.'),
      options: [
        { text: R('Поехать', 'Go'), go: (s) => ({ eff: { feel: 10, sex: 1, flags: { casual: s.age } }, res: s.rel ? R('Ночь была яркой. Утром вы долго смотрели в телефон и не знали, что написать своей половинке.', 'The night was intense. In the morning you stared at your phone, not knowing what to text your partner.') : R('Ночь была яркой. Утром вы обменялись номерами, но так и не позвонили.', 'The night was intense. You swapped numbers in the morning but never called.') }) },
        { text: R('Уехать домой', 'Go home'), go: () => ({ eff: {}, res: R('Вы вызвали такси и уехали один. Выспались.', 'You called a taxi and went home alone. You got a good night’s sleep.') }) },
      ],
    },
    pregnancy: {
      chain: true,
      when: (s) => S.flags.casual !== undefined && s.age === S.flags.casual + 1 && S.flags.pregRoll === undefined,
      roll: () => { S.flags.pregRoll = 1; return rnd() < 0.1; },
      text: (s) => (s.male
        ? R('Вам позвонил человек с той вечеринки: «Я беременна. Ребёнок твой».', 'Someone from that party calls you: “I’m pregnant. It’s yours.”')
        : R('Тест показал две полоски. Отец — тот, с вечеринки, и вы почти ничего о нём не знаете.', 'The test shows two lines. The father is the one from the party, and you barely know him.')),
      options: [
        { text: R('Признать ребёнка', 'Accept the child'), if: (s) => s.male, go: (s) => ({ eff: { feel: 5, flags: { alimony: s.age + 18, childOut: s.age } }, res: R('Ребёнок будет жить с матерью. Вы платите алименты: 1 000$ в год до его совершеннолетия.', 'The child will live with the mother. You pay child support: $1,000 a year until they turn 18.') }) },
        { text: R('Уговорить на аборт', 'Talk her into an abortion'), cost: 500, if: (s) => s.male, go: () => ({ eff: { money: -500, feel: -10 }, res: R('Вы оплатили клинику. Больше вы не созванивались.', 'You paid for the clinic. You never spoke again.') }) },
        { text: R('Исчезнуть', 'Disappear'), if: (s) => s.male, go: (s) => ({ eff: { flags: { runaway: s.age } }, res: R('Вы сменили номер. Кажется, пронесло.', 'You changed your number. Looks like you got away with it.') }) },
        { text: R('Сделать аборт', 'Have an abortion'), if: (s) => !s.male, go: () => ({ eff: { health: -10, feel: -15 }, res: R('Вы решили, что сейчас не время. Это решение далось тяжело.', 'You decided now was not the time. It was a hard decision.') }) },
        { text: R('Родить и отдать в детдом', 'Give birth and give the baby up'), if: (s) => !s.male, go: () => ({ eff: { feel: -25 }, res: R('Вы подписали бумаги и ушли, не оглядываясь. Иногда вы думаете, как он там.', 'You signed the papers and left without looking back. Sometimes you wonder how the child is doing.') }) },
      ],
    },
    court: {
      chain: true,
      when: (s) => S.flags.runaway !== undefined && s.age >= S.flags.runaway + 3 && s.age <= S.flags.runaway + 5,
      text: R('Вас нашли. Мать ребёнка подала в суд: алименты за все годы и дальше — до совершеннолетия.', 'They found you. The child’s mother has sued: child support for all the past years and until the child turns 18.'),
      options: [
        { text: R('Платить', 'Pay'), go: (s) => ({ eff: { money: -1000 * (s.age - S.flags.runaway), feel: -5, unflag: ['runaway'], flags: { alimony: S.flags.runaway + 18, childOut: S.flags.runaway } }, res: R('Долг удержали сразу. Дальше — 1 000$ в год.', 'The debt was taken at once. From now on it is $1,000 a year.') }) },
        { text: R('Нанять юриста', 'Hire a lawyer'), cost: 1500, go: (s) => {
          const debt = 1000 * (s.age - S.flags.runaway);
          return rnd() < 0.5
            ? { eff: { money: -1500, unflag: ['runaway'], flags: { alimony: S.flags.runaway + 18, childOut: S.flags.runaway } }, res: R('Юрист добился списания долга. Платить придётся только дальше — 1 000$ в год.', 'The lawyer got the debt written off. You only pay from now on: $1,000 a year.') }
            : { eff: { money: -1500 - debt, feel: -10, unflag: ['runaway'], flags: { alimony: S.flags.runaway + 18, childOut: S.flags.runaway } }, res: R('Суд проигран: долг, расходы на юриста и 1 000$ в год дальше.', 'You lost: the debt, the lawyer’s fees and $1,000 a year from now on.') };
        } },
      ],
    },
    infection: {
      when: (s) => s.age >= 18 && ((S.lastSex > 0 && s.rel === 0) || S.flags.casual === s.age - 1) && !S.flags.infected,
      roll: () => rnd() < 0.08,
      repeat: true,
      text: R('Неприятный зуд и жжение. Похоже, вы что-то подхватили.', 'An unpleasant itching and burning. Looks like you caught something.'),
      options: [
        { text: R('К врачу', 'See a doctor'), cost: 300, go: () => ({ eff: { money: -300 }, res: R('Неделя таблеток — и всё прошло. Врач посоветовал не забывать о защите.', 'A week of pills and it cleared up. The doctor reminded you about protection.') }) },
        { text: R('Само пройдёт', 'It will pass'), go: (s) => ({ eff: { health: -10, flags: { infected: s.age } }, res: R('Через месяц стало тише. Но, кажется, не прошло.', 'A month later it eased off. But it does not seem to be gone.') }) },
      ],
    },
    infection2: {
      chain: true,
      when: (s) => S.flags.infected !== undefined && s.age === S.flags.infected + 1,
      text: R('Инфекция вернулась, теперь с осложнениями.', 'The infection is back, now with complications.'),
      options: [
        { text: R('Лечиться', 'Get treatment'), cost: 600, go: () => ({ eff: { money: -600, unflag: ['infected'] }, res: R('Лечение дороже и дольше, но врачи справились.', 'Treatment took longer and cost more, but the doctors managed.') }) },
        { text: R('Терпеть', 'Tough it out'), go: () => ({ eff: { health: -10, unflag: ['infected'] }, res: R('Со временем стало легче. Здоровье уже не то.', 'In time it got easier. Your health is not what it was.') }) },
      ],
    },
    collectors: {
      repeat: 5,
      when: (s) => s.credit > 0 && s.money < 0,
      text: R('Вам звонят коллекторы: долг по кредиту просрочен. Звонят и родным.', 'Debt collectors are calling: your loan is overdue. They are calling your family too.'),
      options: [
        { text: R('Платить, сколько можете', 'Pay what you can'), go: () => ({ eff: { money: -500, feel: -5 }, res: R('Вы отдали последнее. Звонки стали реже.', 'You handed over what you had. The calls became less frequent.') }) },
        { text: R('Скрываться', 'Hide'), go: () => (rnd() < 0.3
          ? { eff: { feel: -15, money: -500 }, res: R('Вы перестали брать трубку. Однажды утром дверь оказалась испорчена — ремонт за ваш счёт.', 'You stopped answering. One morning you found your door damaged, and the repair is on you.') }
          : { eff: { feel: -15 }, res: R('Вы перестали брать трубку и вздрагиваете от каждого звонка в дверь.', 'You stopped answering and flinch at every knock on the door.') }) },
        { text: R('Занять у родителей', 'Borrow from your parents'), if: (s) => s.parent, go: (s) => ({ eff: { money: -s.money, feel: -5 }, res: R('Родители закрыли ваш минус. Было стыдно смотреть им в глаза.', 'Your parents covered the shortfall. It was hard to look them in the eye.') }) },
      ],
    },
    marriage: {
      when: (s) => s.rel === 2 && s.spouse && (s.years >= 7 || s.spouseRel < 30),
      text: R('Вы с супругом живёте как соседи: разговоры только о счетах, вечера — в разных комнатах.', 'You and your spouse live like flatmates: you only talk about bills and spend evenings in different rooms.'),
      options: [
        { text: R('Семейный психолог', 'Couples therapy'), cost: 1500, go: () => ({ eff: { money: -1500, rel: 10 }, res: R('Было неловко, но вы впервые за годы поговорили по-настоящему.', 'It was awkward, but for the first time in years you really talked.') }) },
        { text: R('Отпуск вдвоём', 'A holiday together'), cost: 3000, go: () => ({ eff: { money: -3000, rel: 15, feel: 10 }, res: R('Две недели у моря напомнили, почему вы когда-то поженились.', 'Two weeks by the sea reminded you why you got married.') }) },
        { text: R('Пусть идёт как идёт', 'Let it be'), go: () => ({ eff: { rel: -10 }, res: R('Ничего не изменилось. Холод между вами стал привычным.', 'Nothing changed. The chill between you became the norm.') }) },
      ],
    },
    grandkids: {
      when: (s) => s.grandkids > 0 && s.age >= 50 && s.age <= 75,
      text: R('Дети просят взять внуков на всё лето.', 'Your children ask you to take the grandchildren for the whole summer.'),
      options: [
        { text: R('Взять', 'Take them'), go: () => ({ eff: { feel: 15, health: -3 }, res: R('Лето пролетело в шуме, разбитых коленках и пирогах. Вы устали и счастливы.', 'The summer flew by in noise, scraped knees and pies. You are tired and happy.') }) },
        { text: R('Отказать', 'Say no'), go: () => ({ eff: { feel: -3, flags: { kidsHurt: 1 } }, res: R('Вы сослались на здоровье. Дети не спорили, но обиделись.', 'You blamed your health. The children did not argue, but they were hurt.') }) },
      ],
    },
    checkup: {
      when: (s) => s.age >= 45 && s.age <= 65,
      text: R('Поликлиника зовёт на диспансеризацию: анализы, кардиограмма, УЗИ.', 'The clinic invites you for a full check-up: blood tests, ECG, ultrasound.'),
      options: [
        { text: R('Пройти обследование', 'Get checked'), cost: 800, go: (s) => ({ eff: s.disease ? { money: -800 } : { money: -800, feel: 5 },
          res: s.disease ? R('Врачи нашли болезнь. Нажмите на сердце на главном экране, чтобы лечиться.', 'The doctors found an illness. Tap the heart on the main screen to get treatment.')
            : R('Всё в норме. Врач даже похвалил ваше давление.', 'All clear. The doctor even praised your blood pressure.') }) },
        { text: R('Не ходить по врачам', 'Skip the doctors'), go: () => ({ eff: {}, res: R('«Меньше знаешь — крепче спишь», — решили вы.', '“What you don’t know can’t hurt you,” you decided.') }) },
      ],
    },
    scammers: {
      when: (s) => s.age >= 50 && s.money > 5000,
      text: R('Звонок «из службы безопасности банка»: с вашего счёта пытаются украсть деньги, нужно срочно назвать код из СМС.', 'A call from “your bank’s security team”: someone is trying to steal from your account, and you must read out the code from the text message right now.'),
      options: [
        { text: R('Назвать код', 'Read out the code'), go: (s) => ({ eff: { money: () => -Math.floor(Math.max(0, +get('PlayerMoney')) / 2), feel: -20 }, res: R('Через минуту пришло СМС о списании. Это были мошенники.', 'A minute later a text said money had been taken. It was a scam.') }) },
        { text: R('Положить трубку', 'Hang up'), go: () => ({ eff: {}, res: R('Вы перезвонили в банк по номеру с карты. Никто вам не звонил.', 'You called the bank on the number on your card. Nobody from there had called you.') }) },
      ],
    },
    homeless: {
      when: (s) => s.homes === 0 && s.age > 25,
      text: R('Холодает. Ночевать на улице становится опасно.', 'It is getting colder. Sleeping on the street is becoming dangerous.'),
      options: [
        { text: R('Пойти в ночлежку', 'Go to a shelter'), go: () => ({ eff: { health: 10, feel: -5 }, res: R('Строгие правила, общая комната, зато тепло и кормят.', 'Strict rules and a shared room, but it is warm and there is food.') }) },
        { text: R('Остаться на улице', 'Stay on the street'), go: () => ({ eff: { health: -15 }, res: R('Вы нашли место у теплотрассы. Зиму пережили, но здоровье подорвано.', 'You found a spot by a heating pipe. You survived the winter, but your health took a hit.') }) },
      ],
    },
    // ================= Драматичные линии (документ «драматичные механики») =================
    // ---- Чёрная полоса: чувство жизни ниже 25 два года подряд. Сцен самоповреждения нет. ----
    streakEdge: {
      chain: true, line: true,
      when: (s) => S.flags.streak && s.feel < 10 && !S.flags.streak.edge,
      text: R('Вы почти не выходите из дома и ничего не чувствуете.\n\nЕсли чувство жизни упадёт до нуля, персонаж умрёт. Поднять его можно досугом, хобби, отпуском и путешествиями.',
        'You barely leave the house and feel nothing.\n\nIf joy of life drops to zero, your character will die. Leisure, hobbies, holidays and travel can raise it.'),
      options: [
        { text: R('Понятно', 'Got it'), go: () => ({ eff: { fn: () => { S.flags.streak.edge = 1; } }, res: R('Иногда первый шаг — просто выйти на улицу.', 'Sometimes the first step is just going outside.') }) },
      ],
    },
    streakEnd: {
      chain: true, line: true,
      when: (s) => S.flags.streak && (S.flags.streak.good >= 2 || S.flags.streak.therapy >= 1) && s.age > S.flags.streak.since,
      text: R('Однажды утром вы поймали себя на том, что улыбаетесь. Вы снова чувствуете вкус жизни.', 'One morning you catch yourself smiling. You can taste life again.'),
      options: [
        { text: R('Наконец-то', 'At last'), go: () => ({ eff: { feel: 10, unflag: ['streak'], flags: { streakDone: 1 } }, res: R('Чёрная полоса закончилась.', 'The dark stretch is over.') }) },
      ],
    },
    streakYear: {
      chain: true, line: true, repeat: 1,
      when: (s) => S.flags.streak && s.age > S.flags.streak.since,
      text: (s) => [R('Вы пропустили встречу с друзьями: не было сил даже ответить на сообщение.', 'You skipped a get-together with friends: you could not even answer the message.'),
        R('Дома беспорядок, посуда неделями в раковине. Вам всё равно.', 'The house is a mess, dishes in the sink for weeks. You do not care.'),
        R('Вы спите по четырнадцать часов и всё равно просыпаетесь уставшим.', 'You sleep fourteen hours and still wake up tired.')][s.age % 3],
      options: [
        { text: R('Психотерапевт', 'See a therapist'), cost: 1500, go: () => ({ eff: { money: -1500, feel: 10, fn: () => { S.flags.streak.therapy++; } }, res: R('Раз в неделю вы говорите о том, о чём молчали годами. Становится легче.', 'Once a week you talk about what you kept silent for years. It is getting easier.') }) },
        { text: R('Позвонить другу', 'Call a friend'), if: (s) => s.friend, go: () => ({ eff: { feel: 5 }, res: R('Друг приехал с пиццей и просидел до ночи. Ничего не решилось, но вы были не одни.', 'Your friend came with pizza and stayed till late. Nothing was solved, but you were not alone.') }) },
        { text: R('Заливать', 'Drink it away'), go: () => ({ eff: { feel: 5, fn: () => addictUp() }, res: R('Пара бокалов вечером — и мысли тише. Пока.', 'A couple of glasses in the evening, and the thoughts go quiet. For now.') }) },
        { text: R('Ничего не делать', 'Do nothing'), go: () => ({ eff: { feel: -5 }, res: R('Дни сливаются в один серый день.', 'The days blur into one grey day.') }) },
      ],
    },
    streakStart: {
      chain: true, line: true,
      when: (s) => !S.flags.streak && !S.flags.streakDone && (S.flags.lowYears || 0) >= 2 && s.age >= 16,
      text: R('Вам ничего не хочется. Дни сливаются, радуют только сон и тишина.', 'You do not want anything. The days blur together; only sleep and silence feel good.'),
      options: [
        { text: R('Сходить к врачу', 'See a doctor'), cost: 500, go: (s) => ({ eff: { money: -500, feel: 5, flags: { streak: { since: s.age, therapy: 1, good: 0 } } }, res: R('Врач назвал это депрессией и выписал направление к психотерапевту. Уже легче, что у этого есть имя.', 'The doctor called it depression and referred you to a therapist. It helps that it has a name.') }) },
        { text: R('Позвонить другу', 'Call a friend'), if: (s) => s.friend, go: (s) => ({ eff: { feel: 5, flags: { streak: { since: s.age, therapy: 0, good: 0 } } }, res: R('Вы проговорили полночи. Друг обещал звонить чаще.', 'You talked half the night. Your friend promised to call more often.') }) },
        { text: R('Переждать', 'Wait it out'), go: (s) => ({ eff: { flags: { streak: { since: s.age, therapy: 0, good: 0 } } }, res: R('«Само пройдёт», — решили вы.', '“It will pass,” you decided.') }) },
      ],
    },

    // ---- Зависимость: шкала 0–5 (пока источник — «Заливать» в чёрной полосе). ----
    addictBottom: {
      chain: true, line: true, repeat: 1,
      when: (s) => (S.flags.addict || 0) >= 5,
      text: (s) => (s.spouse ? R('Дно. Вы проснулись в чужом подъезде без телефона и денег. Супруг ставит ультиматум: лечение или развод.', 'Rock bottom. You woke up in a stranger’s stairwell with no phone and no money. Your spouse gives an ultimatum: treatment or divorce.')
        : R('Дно. Вы проснулись в чужом подъезде без телефона и денег и не помните, как сюда попали.', 'Rock bottom. You woke up in a stranger’s stairwell with no phone and no money, and you do not remember how you got there.')),
      options: [
        { text: R('Лечь в реабилитацию', 'Go to rehab'), cost: 5000, go: () => (rnd() < 0.7
          ? { eff: { money: -5000, fn: () => { S.flags.addict = 1; } }, res: R('Три месяца в клинике. Вы вышли другим человеком, но тяга никуда не делась.', 'Three months in the clinic. You came out a different person, but the craving has not gone.') }
          : { eff: { money: -5000, fn: () => { S.flags.addict = 4; } }, res: R('Вы сбежали из клиники через месяц.', 'You ran away from the clinic after a month.') }) },
        { text: R('Продолжить', 'Carry on'), go: () => ({ eff: { health: -20, money: -5000, rel: -30 }, res: R('Вы продолжили. Здоровье и семья платят за это.', 'You carried on. Your health and family are paying for it.') }) },
      ],
    },
    addictDev: {
      chain: true, line: true, repeat: 1,
      when: (s) => (S.flags.addict || 0) >= 3 && S.flags.addict < 5,
      text: (s) => R('Выпивка стала каждодневной. За год на неё ушло ' + (S.flags.addictLoss || 0).toLocaleString('ru-RU') + '$, по утрам дрожат руки.' + (s.spouse ? ' Супруг всё чаще молчит.' : ''),
        'Drinking has become a daily thing. It cost you $' + (S.flags.addictLoss || 0).toLocaleString('en-US') + ' this year, and your hands shake in the morning.' + (s.spouse ? ' Your spouse talks less and less.' : '')),
      options: [
        { text: R('Лечь в реабилитацию', 'Go to rehab'), cost: 5000, go: () => (rnd() < 0.7
          ? { eff: { money: -5000, fn: () => { S.flags.addict = 1; } }, res: R('Клиника помогла. Теперь главное — не сорваться.', 'The clinic helped. Now the main thing is not to relapse.') }
          : { eff: { money: -5000, fn: () => addictUp() }, res: R('Вы сорвались в первую же неделю после выписки.', 'You relapsed in the first week after discharge.') }) },
        { text: R('Бросить самому', 'Quit on your own'), go: () => (rnd() < 0.4
          ? { eff: { health: 5, fn: () => sober() }, res: R('Было тяжело, но вы справились сами.', 'It was hard, but you did it yourself.') }
          : { eff: { feel: -5, fn: () => addictUp() }, res: R('Неделя без алкоголя — и срыв. Стало только хуже.', 'A week without alcohol, then a relapse. It only got worse.') }) },
        { text: R('Скрывать', 'Hide it'), go: () => ({ eff: { rel: -10, fn: () => addictUp() }, res: R('Бутылки теперь спрятаны в шкафу. Дома все делают вид, что не замечают.', 'The bottles are now hidden in the wardrobe. At home everyone pretends not to notice.') }) },
      ],
    },
    addictStart: {
      chain: true, line: true, repeat: 2,
      when: (s) => (S.flags.addict || 0) >= 1 && S.flags.addict <= 2,
      text: R('Вы замечаете, что снимаете стресс всё время одним способом — бокалом вечером.', 'You notice you always unwind the same way, with a glass in the evening.'),
      options: [
        { text: R('Ограничить себя', 'Cut back'), go: () => ({ eff: { feel: -5, fn: () => addictDown() }, res: R('Только по праздникам. Пока получается.', 'Only on holidays. So far, so good.') }) },
        { text: R('Не обращать внимания', 'Ignore it'), go: () => ({ eff: { fn: () => addictUp() }, res: R('Все так живут, решили вы.', 'Everyone lives like this, you decided.') }) },
      ],
    },
    temptation: {
      chain: true, line: true, repeat: 5,
      when: (s) => S.flags.sober !== undefined && s.age - S.flags.sober >= 5,
      text: R('Праздник, все пьют. «Одна рюмка не повредит», — говорят вам.', 'A party, everyone is drinking. “One drink won’t hurt,” they tell you.'),
      options: [
        { text: R('Отказаться', 'Say no'), go: (s) => ({ eff: { feel: 3, flags: { sober: s.age } }, res: R('Вы пили сок весь вечер. Это было проще, чем вы думали.', 'You drank juice all night. It was easier than you thought.') }) },
        { text: R('Одну можно', 'Just one'), go: () => ({ eff: { fn: () => { delete S.flags.sober; S.flags.addict = 2; S.flags.addictUp = (S.age || 0); } }, res: R('Одна, потом вторая. Старая привычка вернулась.', 'One, then another. The old habit is back.') }) },
      ],
    },

    // ---- Шантаж: только если есть тайна — измена (игра), ребёнок вне брака или побег от алиментов (наши флаги). ----
    bmReveal: {
      chain: true, line: true,
      when: () => S.flags.bm && S.flags.bm.reveal,
      text: () => secretText(S.flags.bm.secret, 'reveal'),
      options: [
        { text: R('Что теперь будет', 'What happens now'), go: () => ({ eff: revealEff(S.flags.bm.secret), res: R('Тайна раскрыта. Шантажисту больше нечем вам угрожать.', 'The secret is out. The blackmailer has nothing left to threaten you with.') }) },
      ],
    },
    bmYear: {
      chain: true, line: true, repeat: 1,
      when: (s) => S.flags.bm && !S.flags.bm.reveal && s.age > S.flags.bm.since,
      text: () => R('Снова сообщение от шантажиста. Теперь он хочет ' + S.flags.bm.amount.toLocaleString('ru-RU') + '$.', 'Another message from the blackmailer. Now they want $' + S.flags.bm.amount.toLocaleString('en-US') + '.'),
      options: [
        { text: () => R('Заплатить ' + S.flags.bm.amount.toLocaleString('ru-RU') + '$', 'Pay $' + S.flags.bm.amount.toLocaleString('en-US')), if: (s) => s.money >= S.flags.bm.amount,
          go: () => ({ eff: { money: -S.flags.bm.amount, fn: () => { S.flags.bm.amount = Math.round(S.flags.bm.amount * 1.5 / 100) * 100; } }, res: R('Вы заплатили. Вы знаете, что он вернётся.', 'You paid. You know they will be back.') }) },
        { text: R('Нанять детектива', 'Hire a detective'), cost: 1500, go: () => (rnd() < 0.5
          ? { eff: { money: -1500, feel: 10, unflag: ['bm'], flags: { bmDone: 1 } }, res: R('Детектив вычислил шантажиста — это был ваш знакомый. После разговора с ним сообщения прекратились.', 'The detective tracked the blackmailer down: it was an acquaintance of yours. After a talk, the messages stopped.') }
          : { eff: { money: -1500 }, res: R('Детектив развёл руками: следов нет.', 'The detective came up empty: no leads.') }) },
        { text: R('Больше не платить', 'Stop paying'), go: () => ({ eff: { fn: () => { S.flags.bm.reveal = 1; } }, res: R('Вы не ответили. Ответ пришёл не вам.', 'You did not reply. The answer went to someone else.') }) },
      ],
    },
    bmStart: {
      chain: true, line: true,
      when: (s) => !S.flags.bm && !S.flags.bmDone && s.age >= 20 && !!secretOf(s),
      roll: () => rnd() < 0.1,
      text: (s) => secretText(secretOf(s), 'start'),
      options: [
        { text: R('Заплатить 2 000$', 'Pay $2,000'), cost: 2000, go: (s) => ({ eff: { money: -2000, flags: { bm: { since: s.age, amount: 3000, secret: secretOf(s) } } }, res: R('Вы перевели деньги на незнакомую карту.', 'You transferred the money to an unknown card.') }) },
        { text: R('Проигнорировать', 'Ignore it'), go: (s) => ({ eff: { flags: { bm: { since: s.age, amount: 3000, secret: secretOf(s), reveal: 1 } } }, res: R('Вы удалили сообщение и постарались забыть.', 'You deleted the message and tried to forget it.') }) },
        { text: R('Признаться самому', 'Confess yourself'), go: (s) => confess(s, secretOf(s)) },
      ],
    },
  };

  // ---------- помощники линий ----------
  function addictUp() { S.flags.addict = Math.min(5, (S.flags.addict || 0) + 1); S.flags.addictUp = S.age; delete S.flags.sober; }
  function addictDown() { S.flags.addict = (S.flags.addict || 0) - 1; if (S.flags.addict <= 0) sober(); }
  function sober() { delete S.flags.addict; delete S.flags.addictUp; delete S.flags.addictLoss; S.flags.sober = S.age; }
  // Тайна для шантажа: измена (игра считает её сама), ребёнок вне брака, побег от алиментов.
  function secretOf(s) {
    if (s.cheating > 0 && s.rel > 0) return 'cheat';
    if (S.flags.childOut !== undefined && s.spouse) return 'child';
    if (S.flags.runaway !== undefined) return 'runaway';
    return null;
  }
  const SECRET = {
    cheat: { start: R('Анонимное сообщение: «Я знаю про твою измену. Заплати 2 000$, или узнает твоя половинка».', 'An anonymous message: “I know you cheated. Pay $2,000, or your partner finds out.”'),
      reveal: R('Ваша половинка получила фотографии. Скандал был страшный.', 'Your partner received the photos. The row was terrible.') },
    child: { start: R('Анонимное сообщение: «Я знаю про твоего ребёнка на стороне. Заплати 2 000$, или узнает супруг».', 'An anonymous message: “I know about your child on the side. Pay $2,000, or your spouse finds out.”'),
      reveal: R('Супруг узнал о ребёнке на стороне. Дома стало очень тихо.', 'Your spouse found out about the child on the side. The house went very quiet.') },
    runaway: { start: R('Анонимное сообщение: «Я знаю, где тебя ищут с алиментами. Заплати 2 000$, или скажу им».', 'An anonymous message: “I know who is looking for you over child support. Pay $2,000, or I tell them.”'),
      reveal: R('Шантажист сдал ваш адрес. Повестка пришла почти сразу.', 'The blackmailer gave away your address. The summons arrived almost at once.') },
  };
  const secretText = (k, part) => (SECRET[k] || SECRET.cheat)[part];
  function revealEff(k) {
    if (k === 'cheat') return { rel: -30, feel: -15, unflag: ['bm'], flags: { bmDone: 1 } };
    if (k === 'child') return { rel: -15, feel: -10, unflag: ['bm'], flags: { bmDone: 1 } };
    return { feel: -10, unflag: ['bm'], flags: { bmDone: 1 }, fn: () => { if (S.flags.runaway !== undefined) S.flags.runaway = S.age - 3; } };   // суд по алиментам — уже в следующем году
  }
  function confess(s, k) {
    const ok = rnd() < 0.5;
    const eff = { feel: -15, rel: s.spouse || s.rel ? (ok ? -10 : -30) : 0, flags: { bmDone: 1 }, unflag: ['bm'] };
    if (k === 'runaway') eff.fn = () => { if (S.flags.runaway !== undefined) S.flags.runaway = S.age - 3; };
    return { eff, res: k === 'runaway' ? R('Вы сами пришли к матери ребёнка и предложили платить. Шантажисту больше нечем вам угрожать.', 'You went to the child’s mother yourself and offered to pay. The blackmailer has nothing left to threaten you with.')
      : ok ? R('Был тяжёлый разговор. Вас простили — не сразу, но простили.', 'It was a hard conversation. You were forgiven, not at once, but forgiven.')
        : R('Вы признались. Вас выслушали и ушли ночевать к друзьям. Доверие придётся возвращать годами.', 'You confessed. They listened and went to stay with friends. It will take years to win back trust.') };
  }

  // ---------- годовой учёт линий (в момент, когда прошёл год) ----------
  function yearly(s) {
    S.flags.lowYears = s.feel < 25 ? (S.flags.lowYears || 0) + 1 : 0;
    if (S.flags.streak) S.flags.streak.good = s.feel > 40 ? (S.flags.streak.good || 0) + 1 : 0;
    const lvl = S.flags.addict || 0;
    if (lvl >= 3) {
      const loss = 2000 + Math.round(rnd() * 3000), hp = 5 + Math.round(rnd() * 5);
      set('PlayerMoney', get('PlayerMoney') - loss); set('PlayerHealth', clamp(get('PlayerHealth') - hp, -100, 100));
      S.flags.addictLoss = loss;
    } else if (lvl > 0 && (S.flags.addictUp === undefined || S.flags.addictUp < s.age - 1)) {
      addictDown();   // на ранней стадии год без срыва снижает шкалу
    }
  }
  const ORDER = Object.keys(EV);

  // ---------- выбор события ----------
  // Вариант доступен: его условие выполнено и на платный хватает денег (бесплатный вариант есть в каждом событии).
  const avail = (o, s) => (!o.if || o.if(s)) && (!o.cost || s.money >= o.cost);
  const txt = (r, s) => { const o = typeof r === 'function' ? r(s) : r; return o[lang()] || o.ru; };
  function canShow(id, s) {
    const e = EV[id];
    if (S.shown[id] !== undefined) {
      if (!e.repeat) return false;
      if (typeof e.repeat === 'number' && s.age - S.shown[id] < e.repeat) return false;
    }
    try { if (!e.when(s)) return false; } catch (x) { return false; }
    return e.options.some((o) => avail(o, s));
  }
  function pick(s) {
    // продолжения цепочек — в свой год, без общего жребия и паузы
    // окна драматичных линий (line) — не в год, когда у игры было своё событие
    for (const id of ORDER) if (EV[id].chain && !(EV[id].line && s.gameEvent) && canShow(id, s) && (!EV[id].roll || EV[id].roll())) return id;
    if (s.gameEvent) return null;                      // у игры в этом году было своё событие
    if (s.age - S.last < MIN_GAP) return null;
    if (rnd() >= api.debug.chance) return null;
    const ok = ORDER.filter((id) => !EV[id].chain && canShow(id, s));
    for (let n = ok.length; n > 0; n--) {
      const i = Math.floor(rnd() * ok.length); const id = ok.splice(i, 1)[0];
      if (!EV[id].roll || EV[id].roll()) return id;
    }
    return null;
  }

  // ---------- окно в стиле игры ----------
  let box = null, showing = false;
  function css() {
    if (document.getElementById('nl2EvCss')) return;
    const st = document.createElement('style'); st.id = 'nl2EvCss';
    st.textContent = '#nl2Ev{position:fixed;z-index:30;display:flex;align-items:center;justify-content:center;background:rgba(0,40,52,.35);touch-action:none}' +
      '#nl2Ev .p{box-sizing:border-box;width:86%;background:#c0e3ec;border:2px solid #2b3a40;border-radius:10px;padding:5% 6%;color:#2b3a40;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '#nl2Ev .t{white-space:pre-line;line-height:1.35;margin:0 0 6%}' +
      '#nl2Ev .e{font-weight:600;margin:-3% 0 6%}' +
      '#nl2Ev button{display:block;box-sizing:border-box;width:100%;margin:3.5% 0 0;padding:3.5% 4%;border:3px solid #fff;border-radius:16px;background:#008ea9;color:#fff;' +
      'font:600 1em/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}';
    document.head.appendChild(st);
  }
  function place() {
    if (!box) return;
    const c = document.querySelector('canvas'); if (!c) return;
    const r = c.getBoundingClientRect();
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', fontSize: Math.max(13, Math.round(r.width * 0.036)) + 'px' });
  }
  function effLine(out) {
    const en = lang() === 'en', parts = [];
    const sg = (n) => (n > 0 ? '+' : '−') + Math.abs(n).toLocaleString(en ? 'en-US' : 'ru-RU');
    if (out.health) parts.push((en ? 'Health ' : 'Здоровье ') + sg(out.health));
    if (out.feel) parts.push((en ? 'Joy of life ' : 'Чувство жизни ') + sg(out.feel));
    if (out.money) parts.push((en ? 'Money ' : 'Деньги ') + sg(out.money) + '$');
    if (out.rel) parts.push((en ? 'Relationship with spouse ' : 'Отношения с супругом ') + sg(out.rel));
    return parts.join(', ');
  }
  function render(text, buttons, eff) {
    css();
    if (!box) { box = document.createElement('div'); box.id = 'nl2Ev'; box.innerHTML = '<div class="p"></div>'; document.body.appendChild(box); window.addEventListener('resize', place); }
    const p = box.firstChild; p.textContent = '';
    const t = document.createElement('p'); t.className = 't'; t.textContent = text; p.appendChild(t);
    if (eff) { const e = document.createElement('p'); e.className = 'e'; e.textContent = eff; p.appendChild(e); }
    for (const b of buttons) {
      const el = document.createElement('button'); el.type = 'button'; el.textContent = b.text;
      el.addEventListener('click', (ev) => { ev.stopPropagation(); try { window.NL2Haptic && window.NL2Haptic('impact'); } catch (x) {} b.on(); });
      p.appendChild(el);
    }
    box.style.display = 'flex'; place();
  }
  function close() { if (box) box.style.display = 'none'; showing = false; }

  function show(id) {
    const e = EV[id], s = snap();
    showing = true; S.shown[id] = s.age; S.last = s.age;
    const opts = e.options.filter((o) => avail(o, s));
    cap('nl2_event_shown', { event: id, age: s.age });
    render(txt(e.text, s), opts.map((o, i) => ({ text: txt(o.text, s), on: () => {
      const r = o.go(s); const out = apply(r.eff || {});
      cap('nl2_event_choice', { event: id, choice: e.options.indexOf(o), age: s.age });
      render(txt(r.res, s), [{ text: 'OK', on: close }], effLine(out));
    } })));
  }

  // ---------- ход года ----------
  let pending = false, calmSince = 0;
  function newLife() { S = fresh(); }
  function tick() {
    const g = G(); if (!g || !g.runtime || showing) return;
    if (g.layout() !== (C.layouts && C.layouts.game || 'Game')) { calmSince = 0; return; }
    const s = snap();
    if (S.age === null || s.age < S.age) {             // первая жизнь после установки или новая жизнь
      if (S.age !== null) newLife();
      S.age = s.age; S.sexAll0 = s.sexAll; return;
    }
    if (s.age > S.age) {                                 // прошёл год
      S.lastSex = Math.max(0, s.sexAll - (S.sexAll0 === null ? s.sexAll : S.sexAll0));
      S.sexAll0 = s.sexAll; S.age = s.age; pending = true; calmSince = 0;
      if (S.flags.alimony !== undefined && s.age <= S.flags.alimony) { set('PlayerMoney', get('PlayerMoney') - 1000); toast(); }
      yearly(s);
    }
    if (!pending) return;
    const busy = g.v('Message_Active') || +get('Tutorial') !== 2 || window.__nl2Asking || (window.NL2Ads && window.NL2Ads.showing);
    if (busy) { calmSince = 0; return; }
    if (!calmSince) { calmSince = Date.now(); return; }
    if (Date.now() - calmSince < CALM_MS) return;
    pending = false;
    if (!api.debug.auto || window.NL2_EVENTS_OFF) return;   // тесты: автопоказ выключен (NL2_EVENTS_OFF ставит только tests/test_tg.html)
    const id = pick(snap());
    if (id) show(id);
  }
  // Алименты списываются молча каждый год — короткая подсказка, чтобы минус не был загадкой.
  function toast() {
    const t = document.createElement('div');
    t.textContent = lang() === 'en' ? 'Child support: −$1,000' : 'Алименты: −1 000$';
    t.style.cssText = 'position:fixed;z-index:25;left:50%;top:14%;transform:translateX(-50%);padding:8px 14px;border-radius:12px;background:rgba(0,0,0,.72);color:#fff;font:600 15px/1.2 system-ui,sans-serif;pointer-events:none';
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  // ---------- память в слоте сохранения ----------
  function hook() {
    const g = G(); if (!g) return setTimeout(hook, 300);
    g.ready.then(() => {
      try {
        const ir = g.runtime.GetIRuntime();
        ir.addEventListener('save', (e) => { const d = (e.saveData && typeof e.saveData === 'object') ? e.saveData : {}; d.nl2ev = S; e.saveData = d; });
        ir.addEventListener('load', (e) => { const d = e.saveData && e.saveData.nl2ev; S = d && d.v === 1 ? d : fresh(); pending = false; close(); });
      } catch (err) { console.warn('[NL2Events] no save hooks', err); }
      g.onLayout((cur, was) => { if (cur !== 'Game') close(); if (cur === 'Detstvo' && was === 'Start') newLife(); });
      setInterval(tick, 300);
    });
  }
  hook();

  const api = window.NL2Events = {
    events: EV,
    get state() { return S; },
    debug: { chance: CHANCE, auto: true, random: (fn) => { rndFn = fn || Math.random; }, yearly: () => yearly(snap()), force: (id) => show(id), pick: () => pick(snap()), snap, reset: newLife, get showing() { return showing; } },
  };
})();
