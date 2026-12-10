"""Прототип движка событий, шаг 3: сохраняет ли игра то, что наш слой запишет в её данные.

Пишем в рантайм метки: глобальные переменные (деньги, чувство жизни, счётчики секса, стаж, кредит,
болезнь, работа) и ячейки массивов (список романов, показатели человека). Потом:
  1) проживаем год — игра должна сохранить слот;
  2) читаем слот сохранения прямо из IndexedDB (c3-savegames) — метки должны быть там;
  3) выгружаем в облако и восстанавливаем на «новом устройстве» — метки должны пережить облако.
Запуск: python3 spike_writes.py
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, json, sys
from common import *

G = dict(money='126620321736509', feel='713022050723112', health='846075236707753', sex='617246859712134',
         sexall='195302773319855', stazh='926318053365607', credit='211927305419828', disease='811133328237582',
         job='763729689392328', havejob='562512633246941', alimony='375631543048970')

READ_SLOT = """async () => {
  const dbs = (await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('c3-savegames'));
  if (!dbs.length) return null;
  const db = await new Promise((ok, no) => { const r = indexedDB.open(dbs[0]); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const st = db.objectStoreNames[0]; const tx = db.transaction(st, 'readonly'); const os = tx.objectStore(st);
  const keys = await new Promise(ok => { const r = os.getAllKeys(); r.onsuccess = () => ok(r.result); });
  const vals = await new Promise(ok => { const r = os.getAll(); r.onsuccess = () => ok(r.result); });
  db.close();
  return keys.map((k, i) => [String(k), typeof vals[i] === 'string' ? vals[i] : JSON.stringify(vals[i])]);
}"""


def slot_values(slots):
    """Из слота сохранения достаём глобальные переменные по SID и строку списка романов."""
    out = {}
    for k, raw in slots or []:
        try: j = json.loads(raw)
        except Exception: continue
        vars_ = ((j.get('events') or {}).get('vars')) or {}
        if not vars_: continue
        out['slot'] = k
        out['vars'] = {n: vars_.get(s) for n, s in G.items()}
        out['has_marker'] = 'SPIKE_PARTNER' in raw
        out['has_people_marker'] = '"SPIKE_TRAIT"' in raw or 'SPIKE_TRAIT' in raw
    return out


async def reach_game(g):
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)


async def write_markers(g):
    return await g.p.evaluate("""(G) => {
      const rt = window.__rt, em = rt.GetEventSheetManager();
      const v = (sid) => em.GetEventVariableBySID(+sid);
      const before = {}; for (const [n, s] of Object.entries(G)) before[n] = v(s).GetValue();
      v(G.money).SetValue(before.money + 12345);
      v(G.feel).SetValue(Math.min(100, before.feel + 7));
      v(G.sex).SetValue(before.sex + 1); v(G.sexall).SetValue(before.sexall + 1);
      v(G.stazh).SetValue(before.stazh + 3);
      const sl = rt.GetObjectClassByName('Array_SexList').GetInstances()[0].GetSdkInstance();
      sl.Set(before.sexall + 1, 0, 0, 'SPIKE_PARTNER, 25'); sl.Set(before.sexall + 1, 1, 0, 1);
      const pp = rt.GetObjectClassByName('Array_Peoples').GetInstances()[0].GetSdkInstance();
      pp.Set(300, 19, 0, 'SPIKE_TRAIT');   // последняя строка таблицы людей — служебная метка
      const after = {}; for (const [n, s] of Object.entries(G)) after[n] = v(s).GetValue();
      return { before, after, sexlist_row: before.sexall + 1 };
    }""", G)


async def main():
    g = await launch()
    await reach_game(g)
    print('layout', await g.layout())
    w = await write_markers(g)
    print('written', {k: (w['before'][k], w['after'][k]) for k in ('money', 'feel', 'sex', 'sexall', 'stazh')})
    # год: игра считает год и сохраняет слот (сначала закрываем случайное окно игры, иначе нажатие не пройдёт)
    from t_events import close_game_windows
    await close_game_windows(g)
    await g.click(*YEAR, 4)
    for _ in range(3):   # закрыть окна года, если есть
        if await g.p.evaluate("() => NL2Game.v('Message_Active')"): await g.click(*NOTHING, 2)
    after_year = await g.p.evaluate("(G) => { const em = window.__rt.GetEventSheetManager(); const o = {}; for (const [n, s] of Object.entries(G)) o[n] = em.GetEventVariableBySID(+s).GetValue(); return o; }", G)
    sl = await g.p.evaluate("(r) => window.__rt.GetObjectClassByName('Array_SexList').GetInstances()[0].GetSdkInstance().At(r, 0, 0)", w['sexlist_row'])
    print('after year (runtime)', after_year, '| sexlist row', repr(sl))
    s1 = slot_values(await g.p.evaluate(READ_SLOT))
    print('IDB slot after year', s1)
    # облако: выгрузить и восстановить на «новом устройстве»
    await g.p.evaluate("() => NL2Cloud.push()"); await asyncio.sleep(5)
    st = await g.ctx.storage_state()
    for o in st['origins']:
        o['localStorage'] = [kv for kv in o['localStorage'] if kv['name'].startswith('mockcloud:')]
        o.pop('indexedDB', None)
    g2 = await launch(storage=st, br=g.br, pw=g.pw)
    await asyncio.sleep(3)
    s2 = slot_values(await g2.p.evaluate(READ_SLOT))
    print('IDB slot on new device (from cloud)', s2)
    ok_year = s1.get('has_marker') and s1.get('has_people_marker') and (s1['vars']['sexall'] or 0) >= w['after']['sexall']
    ok_cloud = s2.get('has_marker') and s2.get('vars') == s1.get('vars')
    print('RESULT year:', 'OK' if ok_year else 'FAIL', '| cloud:', 'OK' if ok_cloud else 'FAIL',
          '| errors', (console_errors(g) + console_errors(g2))[:4])
    await g.br.close(); await g.pw.stop()

asyncio.run(main())
