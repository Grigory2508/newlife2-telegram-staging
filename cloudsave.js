// Облачная копия сохранений New Life 2 в Telegram CloudStorage (задача 1.7).
//
// Игра (Construct 3) хранит прогресс в IndexedDB браузера:
//   c3-localstorage-<id>  — плагин LocalStorage (монеты, рекорд, кладбище, язык…)
//   c3-savegames-<id>     — сохранение текущей жизни (mysave1)
// В Telegram WebView это хранилище может очищаться, и оно не переезжает на другое устройство.
// Этот скрипт держит копию в CloudStorage пользователя (до 1024 ключей по 4096 символов)
// и восстанавливает её, если локально данных нет или облачная копия новее.
// Рантайм и main.js не трогаются: перехватываются только записи в IndexedDB.
//
// Формат в облаке: nl2_meta = {"v":1,"gen":G,"ts":…,"n":N,"enc":"gz64"|"json64","len":…}
// gen — счётчик версий (+1 при каждой выгрузке): по нему сравниваем копии, часы устройств не важны.
//                  nl2_<slot>0 … nl2_<slot>{N-1} = части строки base64, slot = a|b (у первой версии — c).
// Новая копия пишется в свободную ячейку, мета переключается последней: прерванная выгрузка не портит облако.
(function () {
  const PROJECT_ID = '4bild1ewg3i';
  const DBS = ['c3-localstorage-' + PROJECT_ID, 'c3-savegames-' + PROJECT_ID];
  const STORE = 'keyvaluepairs', C3_DB_VERSION = 2;
  const CHUNK = 4000, MAX_CHUNKS = 450, PARALLEL = 4, POLL_MS = 15000, DEBOUNCE_MS = 3000;
  const LS_PUSHING = 'nl2_push_started', LS_SYNC = 'nl2_sync_ts', LS_DIRTY = 'nl2_dirty_ts', LS_HASH = 'nl2_sync_hash', LS_GEN = 'nl2_sync_gen';

  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);
  const cs = tg && tg.CloudStorage;
  const supported = inTelegram && cs && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9');
  const log = (...a) => console.log('[NL2Cloud]', ...a);
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) {} };
  // Диагностика синхронизации в аналитику (analytics.js подключается после этого файла — берём лениво).
  // До загрузки analytics.js события копятся в window.__nl2Diag (аудит CODE-15).
  window.__nl2Diag = window.__nl2Diag || [];
  const diag = (ev, props) => { try { if (window.NL2Analytics) window.NL2Analytics.capture(ev, props); else if (window.__nl2Diag) window.__nl2Diag.push([ev, props]); } catch (e) {} };
  const ageS = (ts) => (ts ? Math.round((Date.now() - ts) / 1000) : null);   // нет метки — null, а не «секунды с 1970 года»

  // Снимок до старта игры: по нему решаем, чья копия новее.
  const startSync = +lsGet(LS_SYNC) || 0;
  const startDirty = +lsGet(LS_DIRTY) || 0;

  // ---- перехват записей в IndexedDB игры ----------------------------------------------
  const listeners = [];
  window.NL2Storage = { onWrite: (fn) => listeners.push(fn) };
  const P = IDBObjectStore.prototype;
  for (const m of ['put', 'add', 'delete', 'clear']) {
    const orig = P[m];
    P[m] = function (...args) {
      try {
        const db = this.transaction && this.transaction.db && this.transaction.db.name;
        if (DBS.includes(db) && !window.__nl2Restoring) {
          const key = m === 'put' || m === 'add' ? args[1] : args[0];
          const val = m === 'put' || m === 'add' ? args[0] : undefined;
          for (const fn of listeners) { try { fn(db, m, key, val); } catch (e) {} }
        }
      } catch (e) {}
      return orig.apply(this, args);
    };
  }

  // ---- IndexedDB: чтение/запись целиком -----------------------------------------------
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function openDb(name, create) {
    const names = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : null;
    const exists = names ? names.includes(name) : null;
    if (exists === false && !create) return null;
    return new Promise((ok, no) => {
      // Существующую базу открываем в её текущей версии; новую создаём версии 2 — как хранилище Construct
      // (c3runtime.js открывает базы версии 2; с версией 1 он на старте пытается создать таблицу ещё раз и пишет
      // в консоль «Failed to create objectstore … already exists»).
      // indexedDB.databases() нет (старые WebView) — открываем без номера версии, иначе VersionError (аудит CODE-20).
      const r = exists === false ? indexedDB.open(name, C3_DB_VERSION) : indexedDB.open(name);
      // Та же схема, что у хранилища Construct: одна таблица keyvaluepairs.
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    }).then((db) => {
      // База есть, но таблицы ещё нет (игра открывала базу, но ничего не сохраняла) — создаём её новой версией.
      if (!create || db.objectStoreNames.contains(STORE)) return db;
      const v = db.version + 1; db.close();
      return new Promise((ok, no) => {
        const r = indexedDB.open(name, v);
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
        r.onblocked = () => no(new Error('db upgrade blocked'));
      });
    });
  }
  // Значение ключа из хранилища игры (LocalStorage Construct) — для i18n.js: выбранный в игре язык. Базы нет — undefined.
  window.NL2Storage.get = async (key) => {
    const db = await openDb(DBS[0], false);
    if (!db) return undefined;
    try { return db.objectStoreNames.contains(STORE) ? await req(db.transaction(STORE).objectStore(STORE).get(key)) : undefined; }
    finally { db.close(); }
  };
  async function dumpDb(name) {
    const db = await openDb(name, false);
    if (!db) return {};
    try {
      if (!db.objectStoreNames.contains(STORE)) return {};
      const st = db.transaction(STORE).objectStore(STORE);
      const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
      const out = {};
      keys.forEach((k, i) => { out[k] = vals[i]; });
      return out;
    } finally { db.close(); }
  }
  async function loadDb(name, data) {
    const db = await openDb(name, true);
    try {
      const tx = db.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE);
      st.clear();
      for (const [k, v] of Object.entries(data)) st.put(v, k);
      await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
    } finally { db.close(); }
  }

  // ---- кодирование ------------------------------------------------------------------------
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const canGz = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  async function pipe(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function encode(obj) {
    const u8 = new TextEncoder().encode(JSON.stringify(obj));
    return canGz ? { enc: 'gz64', s: b64(await pipe(u8, new CompressionStream('gzip'))) } : { enc: 'json64', s: b64(u8) };
  }
  // Нет DecompressionStream (iOS < 16.4) — распаковываем своей копией fflate, она подгружается только в этом случае.
  let fflateP = null;
  const loadFflate = () => (fflateP = fflateP || new Promise((ok, no) => {
    if (window.fflate) return ok(window.fflate);
    const el = document.createElement('script'); el.src = 'vendor/fflate-0.8.2.min.js';
    el.onload = () => (window.fflate ? ok(window.fflate) : no(new Error('fflate missing')));
    el.onerror = () => { fflateP = null; no(new Error('fflate load failed')); };
    document.head.appendChild(el);
  }));
  async function decode(enc, s) {
    let u8 = unb64(s);
    if (enc === 'gz64') u8 = typeof DecompressionStream === 'function' ? await pipe(u8, new DecompressionStream('gzip')) : (await loadFflate()).gunzipSync(u8);
    return JSON.parse(new TextDecoder().decode(u8));
  }
  async function hash(s) {
    if (!(crypto && crypto.subtle)) return String(s.length);
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
    return Array.from(h.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- сжатие сохранения ---------------------------------------------------------------------
  // В сохранении Construct лежат целиком все массивы игры (~830 КБ), почти все — копии JSON-файлов сборки
  // с несколькими изменёнными ячейками. В облако кладём ссылку на файл и список отличий: ~7 частей вместо ~40.
  const PACK_INDEX = {"401x7x1":["200_years.json"],"23x28x1":["Achievements_EN.json","Achievements_RU.json"],"16x9x1":["Activity_EN.json","Activity_RU.json","Sport_EN.json","Sport_RU.json"],"33x6x1":["AdoptedMembers_EN.json","AdoptedMembers_RU.json"],"994x4x1":["AllText_New_EN.json","AllText_New_RU.json"],"191x12x1":["Buisness_EN.json","Buisness_RU.json"],"25x4x1":["ButtonsText_EN.json","ButtonsText_RU.json"],"11x7x1":["Clothes_EN.json","Clothes_RU.json","GameType.json","GameType_EN.json"],"12x14x1":["CoffeeOrSleep.json"],"134x73x1":["ComplexEvents_EN.json","ComplexEvents_RU.json"],"16x10x1":["Credits.json"],"50x16x1":["Diseases_EN.json","Diseases_RU.json"],"15x3x1":["Distribution_EN.json","Distribution_RU.json"],"68x8x1":["Divorce_EN.json","Divorce_RU.json"],"30x10x1":["Events_EN.json","Events_RU.json"],"200x25x1":["Family_EN.json","Family_RU.json"],"7x7x1":["Food_EN.json","Food_RU.json"],"27x4x1":["ForTravel.json","ForTravels_EN.json"],"12x10x1":["FreeTime_EN.json","FreeTime_RU.json"],"59x15x1":["Freelance_EN.json","Freelance_RU.json"],"28x9x1":["Gifts_EN.json","Gifts_RU.json","Packs_EN.json","Packs_RU.json"],"50x12x1":["Hobbies_SelfDevelop_EN.json","Hobbies_SelfDevelop_RU.json"],"22x24x1":["HomeList.json"],"12x23x1":["Home_EN.json","Home_RU.json"],"202x10x1":["Houses.json"],"82x10x1":["Human_EN.json","Human_RU.json"],"259x19x1":["Inventory_New.json"],"7x20x1":["Invest_EN.json","Invest_RU.json"],"24x4x1":["ItemEffectText_EN.json","ItemEffectText_RU.json"],"362x10x1":["Job_EN.json","Job_RU.json"],"702x7x1":["Kladbishe.json"],"12x7x1":["KladbishePlaces_EN.json","KladbishePlaces_RU.json","SpecialActions_EN.json","SpecialActions_RU.json"],"52x7x1":["Levels_RU.json"],"959x1x1":["Localize_EN.json","Localize_RU.json"],"17x12x1":["Managers.json"],"48x8x1":["Mogily_EN.json","Mogily_RU.json"],"13x3x1":["NMPrice_EN.json","NMPrice_RU.json"],"606x5x1":["Names_EN.json","Names_RU.json"],"13x11x1":["NotMobList_RU.json"],"22x14x1":["NotMob_EN.json","NotMob_RU.json"],"202x18x1":["NotRandomAction_RU.json","NotRandomEvents_RU.json","NotRandom_Actions_EN.json","NotRandom_Events_EN.json"],"302x17x1":["OtherPeoples.json"],"302x20x1":["People.json"],"211x7x1":["Pets_EN.json","Pets_RU.json"],"32x10x1":["RandomDeath_EN.json","RandomDeath_RU.json"],"66x4x1":["Results_EN.json","Results_RU.json"],"13x2x1":["Rooms_EN.json","Rooms_RU.json"],"302x4x1":["SexList.json"],"39x4x1":["Skills_EN.json","Skills_RU.json"],"39x8x1":["SocActions_EN.json","SocActions_RU.json"],"67x19x1":["SpecialShopNew_RU.json","SpecialShop_New_EN.json"],"48x10x1":["SpecialShop_EN.json","SpecialShop_RU.json"],"41x7x1":["Statistica_EN.json","Statistica_RU.json"],"34x5x1":["TeamCredits_EN.json","TeamCredits_RU.json"],"201x8x1":["TextContent_EN.json","TextContent_RU.json"],"32x4x1":["Transport_EN.json","Transport_RU.json"],"1801x17x1":["TravelActions_New_EN.json","TravelActions_New_RU.json"],"49x12x1":["TravelPoints_EN.json","TravelPoints_RU.json"],"12x11x1":["Travel_ADSPacks.json"],"32x8x1":["Vacations.json"]};   // размер массива -> файлы сборки такого размера
  const fileCache = {};
  const getFile = (name) => (fileCache[name] = fileCache[name] ||
    fetch(name).then((r) => { if (!r.ok) throw new Error('fetch ' + name + ' ' + r.status); return r.json(); }).then((j) => j.data));
  const cellEq = (a, b) => {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  async function packSave(save, lang) {
    let n = 0;
    const rank = (f) => (f.includes('_' + lang + '.') ? 0 : /_(RU|EN)\./.test(f) ? 2 : 1);
    const need = new Set();
    for (const t of Object.values(save.types || {})) for (const inst of t.instances || []) {
      const dd = inst.data, c = dd && Array.isArray(dd.size) && PACK_INDEX[dd.size.join('x')];
      if (c) need.add(c.slice().sort((a, b) => rank(a) - rank(b))[0]);
    }
    await Promise.all([...need].map((f) => getFile(f).catch(() => null)));
    for (const t of Object.values(save.types || {})) for (const inst of t.instances || []) {
      const dd = inst.data;
      if (!dd || !Array.isArray(dd.size) || !Array.isArray(dd.data) || Object.keys(dd).length !== 2) continue;
      let cands = PACK_INDEX[dd.size.join('x')];
      if (!cands) continue;
      // сначала файл текущего языка, потом общий, потом другой язык (его скачиваем, только если первый не подошёл)
      cands = cands.slice().sort((a, b) => rank(a) - rank(b));
      const [X, Y] = dd.size, limit = (X * Y) / 4;
      let best = null;
      for (const f of cands) {
        let fd; try { fd = await getFile(f); } catch (e) { continue; }
        const d = []; let ok = fd.length === X;
        for (let x = 0; x < X && ok; x++) for (let y = 0; y < Y && ok; y++) {
          if (!cellEq(dd.data[x][y], fd[x][y])) { d.push([x, y, dd.data[x][y]]); if (d.length > limit) ok = false; }
        }
        if (ok && (!best || d.length < best.d.length)) best = { $nl2f: f, s: dd.size, d };
        if (best && best.d.length <= (X * Y) / 20) break;
      }
      if (best) { inst.data = best; n++; }
    }
    return n;
  }
  async function unpackSave(save) {
    const need = new Set();
    for (const t of Object.values(save.types || {})) for (const inst of t.instances || []) if (inst.data && inst.data.$nl2f) need.add(inst.data.$nl2f);
    await Promise.all([...need].map(getFile));   // все файлы сразу, а не по одному
    for (const t of Object.values(save.types || {})) for (const inst of t.instances || []) {
      const p = inst.data;
      if (!p || !p.$nl2f) continue;
      const fd = await getFile(p.$nl2f);
      // Файл сборки другого размера (после деплоя поменялось число строк) — копию так не собрать: считаем чтение неудачным.
      if (!Array.isArray(p.s) || fd.length !== p.s[0]) throw new Error('pack mismatch ' + p.$nl2f);
      const data = fd.map((row) => row.map((c) => (Array.isArray(c) ? c.slice() : c)));
      for (const [x, y, v] of p.d) data[x][y] = v;
      inst.data = { size: p.s, data };
    }
    return save;
  }
  // sg (база сохранений) -> sgp: сохранения Construct сжаты, остальное как есть
  async function packSg(sg, lang) {
    const out = {};
    for (const [k, v] of Object.entries(sg)) {
      try {
        const obj = typeof v === 'string' ? JSON.parse(v) : v;
        if (obj && obj.c3save && obj.types) { await packSave(obj, lang); out[k] = { p: obj, str: typeof v === 'string' }; continue; }
      } catch (e) {}
      out[k] = { r: v };
    }
    return out;
  }
  async function unpackSg(sgp) {
    const out = {};
    for (const [k, e] of Object.entries(sgp)) {
      if ('r' in e) { out[k] = e.r; continue; }
      const obj = await unpackSave(e.p);
      out[k] = e.str ? JSON.stringify(obj) : obj;
    }
    return out;
  }
  window.__nl2Pack = { packSg, unpackSg };   // для тестов

  // ---- CloudStorage (колбэки -> промисы) ------------------------------------------------
  // У каждого запроса тайм-аут: если Telegram не вызвал колбэк, проверка и выгрузка не должны зависать навсегда.
  const TIMEOUT_MS = 12000;
  const tmo = (name, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(name + ' timeout')), TIMEOUT_MS))]);
  const cget = (k) => tmo('getItem', new Promise((ok, no) => cs.getItem(k, (e, v) => (e ? no(e) : ok(v)))));
  const cgetMany = (ks) => tmo('getItems', new Promise((ok, no) => cs.getItems(ks, (e, v) => (e ? no(e) : ok(v)))));
  const cset = (k, v) => tmo('setItem', new Promise((ok, no) => cs.setItem(k, v, (e, r) => (e ? no(e) : ok(r)))));
  const cdel = (ks) => (ks.length ? tmo('removeItems', new Promise((ok) => cs.removeItems(ks, () => ok()))) : Promise.resolve());
  const ckeys = () => tmo('getKeys', new Promise((ok, no) => cs.getKeys((e, v) => (e ? no(e) : ok(v || [])))));
  // Мета облачной копии. Повреждённая (не JSON или без n/len/enc) считается «копии нет»: прочитать такую копию
  // всё равно нельзя, а если считать её сбоем чтения, выгрузка блокировалась бы навсегда (ревью кода, cloudsave).
  // Следующая выгрузка перезапишет мету исправной.
  let metaInvalidLogged = false;
  function parseMeta(raw) {
    if (!raw) return null;
    let m = null;
    try { m = JSON.parse(raw); } catch (e) {}
    if (m && typeof m === 'object' && Number.isInteger(m.n) && m.n > 0 && m.n <= MAX_CHUNKS && typeof m.len === 'number' && typeof m.enc === 'string') return m;
    if (!metaInvalidLogged) { metaInvalidLogged = true; log('cloud meta is invalid — treating as no cloud copy'); diag('cloud_meta_invalid', { sample: String(raw).slice(0, 80) }); }
    return null;
  }

  async function readCloud() {
    const raw = await cget('nl2_meta');
    if (!raw) return null;
    const meta = parseMeta(raw);
    if (!meta) return null;
    const names = Array.from({ length: meta.n }, (_, i) => 'nl2_' + (meta.slot || 'c') + i);
    let s = '';
    for (let i = 0; i < names.length; i += 50) {   // getItems — пачками
      const part = await cgetMany(names.slice(i, i + 50));
      for (const k of names.slice(i, i + 50)) s += part[k] || '';
    }
    if (s.length !== meta.len) throw new Error('cloud copy incomplete');
    return { meta, data: await decode(meta.enc, s) };
  }

  // ---- выгрузка в облако -------------------------------------------------------------------
  let timer = null, pushing = false, again = false, restoring = false;
  let checking = null;   // промис проверки облака: пока идёт, не выгружаем (иначе старая копия затрёт новую)
  // Облачная копия этой версии новее нашей, но прочитать её не удалось. Пока она не загружена,
  // в облако ничего не пишем: иначе пустая или новая игра затрёт настоящее сохранение.
  let blockedGen = 0, blockedLogged = false, failedAt = 0, popups = 0, declinedGen = 0;   // popups — окон «повторить» за сессию не больше 3
  async function push(reason) {
    if (checking) { try { await checking; } catch (e) {} }
    if (restoring) return;
    if (pushing) { again = true; return; }
    pushing = true;
    const t0 = Date.now(); let stage = 'dump';
    lsSet(LS_PUSHING, t0);
    try {
      const dirtyAtDump = +lsGet(LS_DIRTY) || Date.now();   // записи после этого момента останутся «невыгруженными»
      const raw = { ls: await dumpDb(DBS[0]), sg: await dumpDb(DBS[1]) };
      stage = 'pack';
      let data;
      const lang = +raw.ls.Language === 1 ? 'EN' : 'RU';
      try { data = { ls: raw.ls, sgp: await packSg(raw.sg, lang) }; } catch (e) { console.warn('[NL2Cloud] pack failed', e); data = raw; }
      stage = 'encode';
      let { enc, s } = await encode(data);
      if (Math.ceil(s.length / CHUNK) > MAX_CHUNKS) {   // не влезает — сохраняем только мета-прогресс
        log('save too big for CloudStorage, keeping progress only', s.length);
        ({ enc, s } = await encode({ ls: raw.ls, sg: {} }));
      }
      const h = await hash(s);
      if (h === lsGet(LS_HASH)) { lsSet(LS_SYNC, dirtyAtDump); try { localStorage.removeItem(LS_PUSHING); } catch (e) {} if (!unsynced()) guard(false); return; }
      let cloudGen = 0, cloudSlot = 'c';
      stage = 'meta_read';   // не прочитали мету — не знаем, что в облаке: не пишем вслепую
      { const m = parseMeta(await cget('nl2_meta')); if (m) { cloudGen = m.gen || 0; cloudSlot = m.slot || 'c'; } }
      const myGen = +lsGet(LS_GEN) || 0;
      if ((blockedGen && cloudGen >= blockedGen && myGen < blockedGen)) {
        log('push blocked: unread cloud copy is newer', cloudGen, myGen);
        if (!blockedLogged) { blockedLogged = true; diag('cloud_push_blocked', { reason, cloud_gen: cloudGen, my_gen: myGen }); }
        return;
      }
      if (cloudGen && !Object.keys(raw.ls).length) {   // локальные базы пустые (их очистили), а в облаке есть копия — не затираем
        log('push skipped: local storage is empty'); diag('cloud_push_blocked', { reason, cloud_gen: cloudGen, my_gen: myGen, empty_local: true });
        return;
      }
      if (cloudGen > myGen) log('cloud changed on another device since last sync — overwriting (last writer wins)', cloudGen, myGen);
      const gen = Math.max(cloudGen, myGen) + 1, slot = cloudSlot === 'a' ? 'b' : 'a';
      const n = Math.ceil(s.length / CHUNK), ts = Date.now();
      const tUp = Date.now(); stage = 'chunks';
      const part = (j) => cset('nl2_' + slot + j, s.slice(j * CHUNK, (j + 1) * CHUNK));
      try {   // по PARALLEL запросов сразу: один запрос к CloudStorage идёт ~0,2–1 с
        for (let i = 0; i < n; i += PARALLEL) await Promise.all(Array.from({ length: Math.min(PARALLEL, n - i) }, (_, k) => part(i + k)));
      } catch (e) {   // Telegram отклонил параллельные запросы — повторяем по одному
        diag('cloud_parallel_failed', { error: String((e && e.message) || e).slice(0, 200) });
        for (let j = 0; j < n; j++) await part(j);
      }
      stage = 'meta';
      await cset('nl2_meta', JSON.stringify({ v: 1, gen, slot, ts, n, enc, len: s.length }));
      // лишние части этой ячейки от прошлых выгрузок и части первой версии (nl2_c*)
      const stale = (await ckeys()).filter((k) => { const m = /^nl2_([abc])(\d+)$/.exec(k); return m && (m[1] === 'c' || (m[1] === slot && +m[2] >= n)); });
      await cdel(stale);
      lsSet(LS_SYNC, dirtyAtDump); lsSet(LS_HASH, h); lsSet(LS_GEN, gen);
      try { localStorage.removeItem(LS_PUSHING); } catch (e) {}
      if (!unsynced()) guard(false);
      log('pushed', reason, 'gen', gen, n, 'chunks', s.length, 'chars');
      diag('cloud_push', { reason, gen, cloud_gen_before: cloudGen, my_gen_before: myGen, chunks: n, ms: Date.now() - t0, upload_ms: Date.now() - tUp });
    } catch (e) {
      try { localStorage.removeItem(LS_PUSHING); } catch (e2) {}
      console.warn('[NL2Cloud] push failed', e);
      diag('cloud_push_failed', { reason, stage, error: String((e && e.message) || e).slice(0, 200), ms: Date.now() - t0 });
    } finally {
      pushing = false;
      if (again) { again = false; setTimeout(() => push('again'), 0); }   // изменения пришли во время выгрузки — догружаем сразу
    }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => push('debounce'), ms); }

  window.NL2Cloud = { supported, push: () => push('manual'), readCloud: supported ? readCloud : null };
  // Защита от вечной блокировки: LifeON1=1 («жизнь идёт»), а слота mysave1 нет. Тогда игра при каждом запуске
  // грузит несуществующий слот и показывает пустой экран детства без текстов. Так бывает, если «Прожить 12 лет»
  // нажали быстрее одного кадра (слот пишется, пока палец на кнопке) или копия пришла без слота. Сбрасываем
  // LifeON1 — игра стартует с меню, монеты и прожитые жизни сохраняются. Вызывается до запуска игры.
  async function repairOrphanLife() {
    try {
      const ls = await dumpDb(DBS[0]);
      if (+ls.LifeON1 !== 1) return;
      const sg = await dumpDb(DBS[1]);
      if (sg && sg.mysave1) return;
      const db = await openDb(DBS[0], false); if (!db) return;
      try {
        await new Promise((ok, no) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(0, 'LifeON1'); tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
      } finally { db.close(); }
      log('LifeON1 without save slot — reset'); diag('save_orphan_life_fixed', {});
    } catch (e) { console.warn('[NL2Cloud] repair failed', e); }
  }
  if (!supported) { window.NL2CloudReady = repairOrphanLife(); log('disabled', inTelegram ? '(CloudStorage < 6.9)' : '(not in Telegram)'); return; }

  // Подтверждение закрытия — только пока есть невыгруженный прогресс (аудит UI-20, CODE-12).
  let guardOn = false;
  function guard(on) {
    if (on === guardOn) return; guardOn = on;
    try { if (tg.isVersionAtLeast('6.2')) on ? tg.enableClosingConfirmation() : tg.disableClosingConfirmation(); } catch (e) {}
  }
  window.NL2Storage.onWrite(() => { lsSet(LS_DIRTY, Date.now()); guard(true); schedule(DEBOUNCE_MS); });

  // ---- выгрузка при закрытии/сворачивании ---------------------------------------------------
  // visibilitychange срабатывает не везде (Telegram Desktop при закрытии окна, сворачивание на телефоне),
  // поэтому слушаем ещё pagehide и события Telegram deactivated/activated (Bot API 8.0).
  const unsynced = () => (+lsGet(LS_DIRTY) || 0) > (+lsGet(LS_SYNC) || 0);
  function flushNow(reason) { clearTimeout(timer); timer = null; if (unsynced()) push(reason); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow('hidden'); else check('visible'); });
  window.addEventListener('pagehide', () => flushNow('pagehide'));
  try { tg.onEvent('deactivated', () => flushNow('deactivated')); tg.onEvent('activated', () => check('activated')); } catch (e) {}

  // ---- восстановление: при запуске и при каждом разворачивании --------------------------------
  // Берём облачную копию, если её версия новее нашей и у нас нет своих невыгруженных изменений.
  // Если изменения есть с обеих сторон — побеждает более поздняя по времени.
  async function decide(meta, atStart) {
    if (blockedGen && (meta.gen || 0) >= blockedGen) return true;   // прошлое чтение не удалось — пробуем снова
    const myGen = +lsGet(LS_GEN) || 0;
    const sync = atStart ? startSync : (+lsGet(LS_SYNC) || 0);
    const dirty = atStart ? startDirty : (+lsGet(LS_DIRTY) || 0);
    if (meta.gen && myGen) {
      if (meta.gen <= myGen) return false;
      if (!atStart && dirty > sync) return false;   // во время игры свои невыгруженные изменения важнее: сначала выгрузим их
      return dirty <= sync || meta.ts > dirty;
    }
    return meta.ts > Math.max(sync, dirty);   // копии без счётчика (первая версия) — по времени
  }
  const T = (k) => window.NL2I18n.t(k);   // язык — по правилу i18n.js (выбор в игре, иначе Telegram)
  const langReady = () => (window.NL2I18n && window.NL2I18n.ready) || Promise.resolve();   // окна при запуске ждут чтения выбора
  // Окно Telegram «не удалось загрузить сохранение». Ответ: 'retry' или null (закрыли).
  async function askRetry() {
    await langReady();
    return new Promise((ok) => {
      try {
        if (!tg.showPopup || !tg.isVersionAtLeast('6.2')) return ok(null);
        tg.showPopup({
          title: T('save_retry_title'),
          message: T('save_retry_text'),
          buttons: [{ id: 'retry', type: 'default', text: T('save_retry_btn') }, { id: 'later', type: 'cancel' }],
        }, (id) => { window.__nl2Asking = false; ok(id === 'retry' ? 'retry' : null); });
        window.__nl2Asking = Date.now();   // index.html (не дольше 40 с) не запускает игру по 20-секундному тайм-ауту, пока окно открыто
      } catch (e) { ok(null); }
    });
  }
  function check(reason) {
    if (checking || restoring) return checking;
    // после неудачного чтения повторяем не чаще раза в минуту (кроме явного повтора и разворачивания окна)
    if (blockedGen && reason === 'poll' && Date.now() - failedAt < 60000) return null;
    const atStart = reason === 'start' || reason === 'retry_start';
    let failed = null, seenMeta = null;
    checking = (async () => {
      try {
        const raw = await cget('nl2_meta');
        if (!raw) { if (atStart) { log('no cloud copy yet'); diag('cloud_check', { reason, result: 'empty' }); } return; }
        const meta = parseMeta(raw);
        if (!meta) { if (atStart) diag('cloud_check', { reason, result: 'invalid_meta' }); return; }
        seenMeta = meta;
        let take = await decide(meta, atStart);
        // Базы игры пустые (их очистил Telegram/браузер), а отметки синхронизации остались — облачная копия всё равно нужна.
        if (!take && atStart && !Object.keys(await dumpDb(DBS[0])).length && !Object.keys(await dumpDb(DBS[1])).length) { take = true; reason = 'start_empty_local'; }
        if (atStart || take) diag('cloud_check', { reason, result: take ? 'restore' : 'keep_local', cloud_gen: meta.gen || 0, cloud_slot: meta.slot || 'c', my_gen: +lsGet(LS_GEN) || 0,
          cloud_age_s: ageS(meta.ts), local_sync_age_s: ageS(atStart ? startSync : +lsGet(LS_SYNC) || 0),
          local_dirty_age_s: ageS(atStart ? startDirty : +lsGet(LS_DIRTY) || 0) });
        if (!take) { if (atStart) log('local copy is current'); return; }
        // Игра уже идёт: не перезагружаем посреди рекламы и спрашиваем игрока (аудит CODE-13).
        if (!atStart && window.__nl2GameStarted) {
          if (window.NL2Ads && window.NL2Ads.showing) return;
          if (declinedGen && (meta.gen || 0) <= declinedGen) return;
          // После сбоя загрузки (blockedGen) не спрашиваем: настоящее сохранение важнее игры, начатой из-за ошибки.
          const yes = blockedGen ? true : await confirmBox(T('save_newer'));
          if (!yes) {
            declinedGen = meta.gen || 1; blockedGen = 0; blockedLogged = false;
            lsSet(LS_HASH, '');   // иначе выгрузка увидит прежний хэш и не запишет облако
            diag('cloud_restore_declined', { reason, cloud_gen: meta.gen || 0 });
            lsSet(LS_DIRTY, Date.now()); schedule(1000);   // свой прогресс — в облако
            return;
          }
        }
        const { data } = await readCloud();
        const sg = data.sgp ? await unpackSg(data.sgp) : data.sg;   // sgp — сжатая копия (нужны JSON-файлы сборки); до записи в базы
        restoring = true; window.__nl2Restoring = true; clearTimeout(timer); timer = null;
        await loadDb(DBS[0], data.ls || {});
        if (sg && Object.keys(sg).length) await loadDb(DBS[1], sg);
        // время — местное: часы другого устройства могут спешить, и тогда свои изменения не считались бы невыгруженными
        const now = Date.now(); lsSet(LS_SYNC, now); lsSet(LS_DIRTY, now); lsSet(LS_HASH, ''); lsSet(LS_GEN, meta.gen || 0);
        if (blockedGen) diag('cloud_restore_recovered', { reason, cloud_gen: meta.gen || 0 });
        blockedGen = 0; blockedLogged = false;
        log('restored from cloud', reason, 'gen', meta.gen, new Date(meta.ts).toISOString());
        diag('cloud_restore', { reason, cloud_gen: meta.gen || 0, cloud_ts: meta.ts });
        // Игра уже прочитала старые данные — перезапускаем страницу, чтобы она взяла восстановленные.
        if (atStart && !window.__nl2GameStarted) {   // игра ещё не запущена (ждёт облако) — перезагрузка не нужна
          restoring = false; window.__nl2Restoring = false; return;
        }
        try { window.NL2Analytics && window.NL2Analytics.flush(); } catch (e) {}
        setTimeout(() => location.reload(), 400);
      } catch (e) {
        restoring = false; window.__nl2Restoring = false;
        console.warn('[NL2Cloud] restore failed', e);
        // Запоминаем версию облачной копии: пока её не прочитаем, выгрузка заблокирована (см. push).
        // версия — из уже прочитанной меты (повторный запрос при зависшем облаке снова ждал бы тайм-аут)
        const cloudGen = (seenMeta && seenMeta.gen) || 0;
        const first = !blockedGen;
        if (cloudGen) blockedGen = Math.max(blockedGen, cloudGen);
        // при запуске облако не ответило совсем — считаем, что там может быть копия новее нашей
        else if (atStart && !seenMeta) blockedGen = Math.max(blockedGen, (+lsGet(LS_GEN) || 0) + 1);
        failedAt = Date.now();
        if (first || reason !== 'poll') diag('cloud_restore_failed', { reason, cloud_gen: cloudGen, blocked: !!blockedGen, error: String((e && e.message) || e).slice(0, 200) });
        failed = e;
      } finally { checking = null; }
      // При запуске игрок решает сам: повторить сейчас или играть, пока сохранение не загрузится (повтор будет в фоне).
      if (failed && (atStart || reason === 'retry') && blockedGen && popups < 3) {
        popups++;
        if (await askRetry() === 'retry') { diag('cloud_retry', { from: reason }); await check(reason === 'retry' ? 'retry' : 'retry_start'); }
      }
    })();
    return checking;
  }
  const interrupted = +lsGet(LS_PUSHING) || 0;
  if (interrupted) { try { localStorage.removeItem(LS_PUSHING); } catch (e) {} setTimeout(() => diag('cloud_push_interrupted', { age_s: Math.round((Date.now() - interrupted) / 1000) }), 0); }
  // ---- удаление данных по ссылке t.me/<бот>/<app>?startapp=delete_cloud (аудит CODE-19, политика конфиденциальности) ----
  const startParam = (tg.initDataUnsafe && tg.initDataUnsafe.start_param) || '';
  function confirmBox(text) {
    return new Promise((ok) => {
      try { window.__nl2Asking = Date.now(); tg.showConfirm(text, (yes) => { window.__nl2Asking = false; ok(!!yes); }); }
      catch (e) { window.__nl2Asking = false; ok(window.confirm ? window.confirm(text) : false); }
    });
  }
  async function deleteAll() {
    let done = false; try { done = !!sessionStorage.getItem('nl2_deleted'); } catch (e) {}
    if (done) return false;
    try { sessionStorage.setItem('nl2_deleted', '1'); } catch (e) {}
    await langReady();
    const yes = await confirmBox(T('delete_confirm'));
    if (!yes) return false;
    try {
      const keys = (await ckeys()).filter((k) => /^nl2_/.test(k));
      for (let i = 0; i < keys.length; i += 50) await cdel(keys.slice(i, i + 50));
      for (const name of DBS) await new Promise((ok) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
      for (const k of Object.keys(localStorage)) if (/^nl2_/.test(k)) localStorage.removeItem(k);
      log('all data deleted', keys.length, 'cloud keys');
      try { tg.showAlert(T('delete_done')); } catch (e) {}
      return true;
    } catch (e) { console.warn('[NL2Cloud] delete failed', e); try { tg.showAlert(T('delete_failed')); } catch (e2) {} return false; }
  }
  // index.html ждёт этот промис и только потом запускает игру: нужная копия загружается сразу.
  // Тёмная тема Telegram у нового игрока — включаем второй (тёмный) дизайн игры: UIStyle = 1 (аудит UI-08).
  async function themeDefault() {
    try {
      if (tg.colorScheme !== 'dark') return;
      if (Object.keys(await dumpDb(DBS[0])).length) return;   // не новый игрок (или копия из облака) — его выбор не трогаем
      window.__nl2Restoring = true; try { await loadDb(DBS[0], { UIStyle: 1 }); } finally { window.__nl2Restoring = false; }
      log('dark theme: UIStyle = 1');
    } catch (e) {}
  }
  window.NL2CloudReady = (startParam === 'delete_cloud'
    ? deleteAll().then((deleted) => (deleted ? undefined : check('start')))
    : (check('start') || Promise.resolve())).then(repairOrphanLife, repairOrphanLife).then(themeDefault, themeDefault);
  // Не успели выгрузить в прошлый раз — выгружаем сразу после старта.
  window.NL2CloudReady.then(() => { if (!restoring && unsynced()) schedule(2000); });
  // Пока игра открыта: проверка облака каждые POLL_MS и при возвращении в окно (окно Telegram Desktop не сворачивается).
  setInterval(() => { if (document.visibilityState === 'visible' && !pushing) check('poll'); }, POLL_MS);
  window.addEventListener('focus', () => check('focus'));
  // Прогрев: заранее скачиваем (из кэша браузера) нужные JSON-файлы, чтобы выгрузка при закрытии не ждала сети.
  // Через 6 с после старта и при первой записи сохранения, если его ещё не было.
  let warmed = false, warming = false;
  async function warm() {
    if (warmed || warming || restoring) return;
    warming = true;
    try {
      if (checking) await checking;
      const ls = await dumpDb(DBS[0]), sg = await dumpDb(DBS[1]);
      if (!Object.keys(sg).length) return;
      const t = Date.now(); await packSg(sg, +ls.Language === 1 ? 'EN' : 'RU');
      warmed = true; log('pack cache warm', Date.now() - t, 'ms');
    } catch (e) {} finally { warming = false; }
  }
  setTimeout(warm, 6000);
  window.NL2Storage.onWrite((db) => { if (!warmed && db === DBS[1]) setTimeout(warm, 1000); });
})();
