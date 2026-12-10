"""Шаг 5: движок событий (events.js).
  each    — каждое событие: условие срабатывает в нужном состоянии, варианты меняют игру как задумано
  persist — память движка и последствия лежат в слоте сохранения: переживают перезапуск и перенос через облако
  flow    — без подсказок: после закрытия окна года появляется событие, никогда поверх окна игры; игра идёт дальше
Запуск: python3 t_events.py [each|persist|flow]
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0, HERE)
from common import *

RES = []
EV_ON = 'window.__events = true;'   # tests/test_tg.html выключает события, если не попросить
def check(name, ok, info=''):
    RES.append(bool(ok)); print(('OK   ' if ok else 'FAIL ') + name, info)

H = """
window.__t = {
  v: (n) => NL2Game.v(n) ?? (() => { const o = window.__rt.GetEventSheetManager().GetEventVariableBySID(NL2Contract.vars[n]); return o && o.GetValue(); })(),
  set: (n, x) => window.__rt.GetEventSheetManager().GetEventVariableBySID(NL2Contract.vars[n]).SetValue(x),
  fam: (r, c, x) => { const a = window.__rt.GetObjectClassByName('Array_Family').GetInstances()[0].GetSdkInstance(); if (x !== undefined) a.Set(r, c, 0, x); return a.At(r, c, 0); },
  sl: (r) => window.__rt.GetObjectClassByName('Array_SexList').GetInstances()[0].GetSdkInstance().At(r, 0, 0),
  box: () => { const b = document.getElementById('nl2Ev'); return b && b.style.display !== 'none' ? { text: b.innerText, buttons: [...b.querySelectorAll('button')].map(x => x.textContent) } : null; },
  press: (label) => { const n = (x) => x.replace(/\u00a0/g, ' '); const b = [...document.querySelectorAll('#nl2Ev button')].find(x => n(x.textContent) === n(label)); if (!b) return false; b.click(); return true; },
};"""

async def setup(g):
    await g.p.evaluate("() => {" + H + "}")

async def to_game(g):
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2)
    await g.p.mouse.move(*LIVE12); await g.p.mouse.down(); await asyncio.sleep(0.2); await g.p.mouse.up(); await asyncio.sleep(4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    await setup(g)

async def close_game_windows(g, tries=5):
    """Закрыть окна игры: нажать первую видимую кнопку окна (Message_button_text_1..3), где бы она ни была."""
    for _ in range(tries):
        if not await g.p.evaluate("() => NL2Game.v('Message_Active')"): return True
        xy = await g.p.evaluate("""() => { for (const n of ['Message_button_text_2', 'Message_button_text_1', 'Message_button_text_3']) {
            const v = NL2Game.visible(n).filter(o => o.text && o.text.trim() && o.text !== 'Text'); if (v.length) return [v[0].x, v[0].y]; } return null; }""")
        if not xy: await asyncio.sleep(1); continue
        await g.click(xy[0], xy[1], 2)
    return not await g.p.evaluate("() => NL2Game.v('Message_Active')")

async def ev(g, js): return await g.p.evaluate("() => { const t = window.__t; return (" + js + "); }")

async def run_event(g, eid, label, conds_js, expect):
    """conds_js — код, который выставляет условия; expect(before, after, box, res_box) → (ok, info)"""
    await ev(g, "(" + conds_js + ", 0)"); await asyncio.sleep(0.5)   # движок видит новый возраст
    when = await ev(g, "NL2Events.events['%s'].when(NL2Events.debug.snap())" % eid)
    before = await ev(g, "({money: t.v('PlayerMoney'), health: t.v('PlayerHealth'), feel: t.v('PlayerFeelLife'), sex: t.v('SexPeoples'), sexAll: t.v('SexPeoplesAll'), rel8: t.fam(4, 8), flags: JSON.parse(JSON.stringify(NL2Events.state.flags))})")
    await ev(g, "NL2Events.debug.force('%s')" % eid); await asyncio.sleep(0.3)
    box = await ev(g, "t.box()")
    pressed = await ev(g, "t.press(%s)" % json.dumps(label)); await asyncio.sleep(0.3)
    res = await ev(g, "t.box()")
    after = await ev(g, "({money: t.v('PlayerMoney'), health: t.v('PlayerHealth'), feel: t.v('PlayerFeelLife'), sex: t.v('SexPeoples'), sexAll: t.v('SexPeoplesAll'), rel8: t.fam(4, 8), flags: JSON.parse(JSON.stringify(NL2Events.state.flags))})")
    ok, info = expect(before, after, box, res)
    check('%s / %s' % (eid, label), when and box and pressed and res and ok, (when, info, (res or {}).get('text', '')[-90:].replace('\n', ' | ')))
    await ev(g, "t.press('OK')"); await asyncio.sleep(0.2)
    return before, after

async def t_each():
    g = await launch(init=EV_ON); await to_game(g)
    d = lambda a, b, k: (b[k] or 0) - (a[k] or 0)
    await ev(g, "(NL2Events.debug.auto = false, t.set('PlayerHealth', 60), t.set('PlayerFeelLife', 60), t.set('PlayerMoney', 1000))")
    # школа
    await run_event(g, 'bully', 'Дать сдачи', "t.set('PlayerAge', 13)", lambda a, b, x, r: (d(a, b, 'health') == -5 and b['flags'].get('fighter') == 1 and 'Рассказать родителям' in x['buttons'], (d(a, b, 'health'), x['buttons'])))
    await run_event(g, 'cigarette', 'Затянуться', "t.set('PlayerAge', 14)", lambda a, b, x, r: (b['flags'].get('smoker') == 14, b['flags']))
    # секс, беременность, суд
    await run_event(g, 'party', 'Поехать', "t.set('PlayerAge', 22)", lambda a, b, x, r: (d(a, b, 'sex') == 1 and d(a, b, 'sexAll') == 1 and d(a, b, 'feel') == 10 and b['flags'].get('casual') == 22, (d(a, b, 'sex'), d(a, b, 'sexAll'))))
    row = await ev(g, "t.sl(t.v('SexPeoplesAll'))")
    check('party: partner in romance list', isinstance(row, str) and ', ' in row and any(w in row for w in ('лет', 'год')), row)
    await run_event(g, 'pregnancy', 'Исчезнуть', "t.set('PlayerAge', 23)", lambda a, b, x, r: (b['flags'].get('runaway') == 23 and 'Признать ребёнка' in x['buttons'] and 'Сделать аборт' not in x['buttons'], x['buttons']))
    await run_event(g, 'quit', 'Курить дальше', "t.set('PlayerAge', 24 + 1)", lambda a, b, x, r: (d(a, b, 'health') == -5 and b['flags'].get('smokerAsk') == 25, (d(a, b, 'health'), b['flags'])))
    await run_event(g, 'court', 'Платить', "t.set('PlayerAge', 27)", lambda a, b, x, r: (d(a, b, 'money') == -4000 and b['flags'].get('alimony') == 41 and 'runaway' not in b['flags'], (d(a, b, 'money'), b['flags'])))
    # инфекция → продолжение
    await run_event(g, 'infection', 'Само пройдёт', "(t.set('PlayerAge', 28), NL2Events.state.flags.casual = 27)", lambda a, b, x, r: (d(a, b, 'health') == -10 and b['flags'].get('infected') == 28, b['flags']))
    await run_event(g, 'infection2', 'Лечиться', "(t.set('PlayerAge', 29), t.set('PlayerMoney', 5000))", lambda a, b, x, r: (d(a, b, 'money') == -600 and 'infected' not in b['flags'], d(a, b, 'money')))
    # долги
    await run_event(g, 'collectors', 'Занять у родителей', "(t.set('PlayerAge', 30), t.set('Credit', 1), t.set('PlayerMoney', -2500))", lambda a, b, x, r: (b['money'] == 0, b['money']))
    await ev(g, "t.set('Credit', 0)")
    # брак: показатели супруга
    await run_event(g, 'marriage', 'Отпуск вдвоём', "(t.set('PlayerAge', 35), t.set('PlayerMoney', 5000), t.fam(4, 1, 1), t.fam(4, 8, 40), t.fam(4, 9, 40), t.set('RelationsStatus', 2), t.set('YearsMarried', 8))", lambda a, b, x, r: (b['rel8'] == 55 and d(a, b, 'money') == -3000 and d(a, b, 'feel') == 10, (b['rel8'], d(a, b, 'money'))))
    rel9 = await ev(g, "t.fam(4, 9)"); check('marriage: both spouse stats changed', rel9 == 55, rel9)
    await ev(g, "(t.fam(4, 1, 0), t.set('RelationsStatus', 0))")
    # возраст 50+
    await run_event(g, 'homeless', 'Пойти в ночлежку', "(t.set('PlayerAge', 40), t.set('HomeInInvent', 0))", lambda a, b, x, r: (d(a, b, 'health') == 10 and d(a, b, 'feel') == -5, d(a, b, 'health')))
    await run_event(g, 'grandkids', 'Взять', "(t.set('PlayerAge', 55), t.set('Grandchild', 1))", lambda a, b, x, r: (d(a, b, 'feel') == 15 and d(a, b, 'health') == -3, (d(a, b, 'feel'), d(a, b, 'health'))))
    await run_event(g, 'checkup', 'Пройти обследование', "(t.set('PlayerAge', 56), t.set('PlayerMoney', 5000), t.set('SelectDiseases', 3))", lambda a, b, x, r: (d(a, b, 'money') == -800 and 'сердце' in r['text'], d(a, b, 'money')))
    await ev(g, "t.set('SelectDiseases', 0)")
    await run_event(g, 'scammers', 'Назвать код', "(t.set('PlayerAge', 60), t.set('PlayerMoney', 10000))", lambda a, b, x, r: (b['money'] == 5000 and d(a, b, 'feel') == -20, b['money']))
    # условия «нет»: не показываются там, где не к месту
    no = await ev(g, """(() => { const E = NL2Events.events, s = NL2Events.debug.snap(); const r = {};
        r.bully40 = E.bully.when(Object.assign({}, s, {age: 40}));
        r.party15 = E.party.when(Object.assign({}, s, {age: 15}));
        r.collectorsNoCredit = E.collectors.when(Object.assign({}, s, {credit: 0, money: -100}));
        r.marriageSingle = E.marriage.when(Object.assign({}, s, {rel: 0, spouse: false, years: 10}));
        r.homelessWithHome = E.homeless.when(Object.assign({}, s, {homes: 1, age: 40}));
        r.scammersPoor = E.scammers.when(Object.assign({}, s, {age: 60, money: 100}));
        return r; })()""")
    check('conditions reject out-of-place events', not any(no.values()), no)
    await ev(g, "(t.set('PlayerAge', 36), t.set('PlayerMoney', 500), t.fam(4, 1, 1), t.set('RelationsStatus', 2), t.set('YearsMarried', 8), NL2Events.debug.force('marriage'))"); await asyncio.sleep(0.3)
    poor = await ev(g, "t.box()"); await ev(g, "t.press('Пусть идёт как идёт')"); await asyncio.sleep(0.2); await ev(g, "t.press('OK')")
    await ev(g, "(t.fam(4, 1, 0), t.set('RelationsStatus', 0))")
    check('paid options hidden when money is short', poor and poor['buttons'] == ['Пусть идёт как идёт'], poor and poor['buttons'])
    free = await ev(g, "Object.entries(NL2Events.events).filter(([k, e]) => !e.options.some(o => !o.cost)).map(([k]) => k)")
    check('every event has a free option', not free, free)
    bad = await ev(g, """(() => { const F = NL2Events.state.flags, keep = JSON.stringify(F); const bad = [];
        Object.assign(F, { bm: { amount: 3000, secret: 'cheat', since: 1 }, addictLoss: 2500 });
        const base = NL2Events.debug.snap();
        for (const male of [true, false]) {
          const s = Object.assign({}, base, { male, spouse: true });
          for (const [k, e] of Object.entries(NL2Events.events)) {
            const all = [e.text, ...e.options.map(o => o.text)];
            for (const x of all) { const o = typeof x === 'function' ? x(s) : x; if (!o || !o.ru || !o.en) bad.push(k); }
          }
        }
        for (const k of Object.keys(F)) delete F[k]; Object.assign(F, JSON.parse(keep));
        return [...new Set(bad)]; })()""")
    check('every event has Russian and English texts', not bad, bad)
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def t_persist():
    g = await launch(init=EV_ON); await to_game(g)
    await close_game_windows(g)
    await ev(g, "(NL2Events.debug.auto = false, t.set('PlayerAge', 20), NL2Events.state.age = 20)")
    await ev(g, "NL2Events.debug.force('party')"); await asyncio.sleep(0.3)
    await ev(g, "t.press('Поехать')"); await asyncio.sleep(0.3); await ev(g, "t.press('OK')")
    before = await ev(g, "({flags: JSON.parse(JSON.stringify(NL2Events.state.flags)), shown: Object.keys(NL2Events.state.shown), sexAll: t.v('SexPeoplesAll')})")
    await close_game_windows(g)
    age0 = await ev(g, "t.v('PlayerAge')")
    await g.click(*YEAR, 4)        # игра сохраняет слот при нажатии «Следующий год»
    check('year passed (slot saved by the game)', await ev(g, "t.v('PlayerAge')") == age0 + 1, age0)
    await g.p.reload(); await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000); await g.hook(); await asyncio.sleep(3); await setup(g)
    after = await ev(g, "({flags: NL2Events.state.flags, shown: Object.keys(NL2Events.state.shown), sexAll: t.v('SexPeoplesAll'), layout: NL2Game.layout()})")
    check('reload: engine memory restored from save slot', after['flags'].get('casual') == before['flags'].get('casual') and 'party' in after['shown'] and after['sexAll'] == before['sexAll'], (before, after))
    await g.p.evaluate("() => NL2Cloud.push()"); await asyncio.sleep(6)
    st = await g.ctx.storage_state()
    for o in st['origins']:
        o['localStorage'] = [kv for kv in o['localStorage'] if kv['name'].startswith('mockcloud:')]
        o.pop('indexedDB', None)
    g2 = await launch(storage=st, br=g.br, pw=g.pw, init=EV_ON); await asyncio.sleep(3); await setup(g2)
    c = await ev(g2, "({flags: NL2Events.state.flags, shown: Object.keys(NL2Events.state.shown), sexAll: t.v('SexPeoplesAll'), layout: NL2Game.layout()})")
    check('new device: engine memory came with the cloud copy', c['flags'].get('casual') == before['flags'].get('casual') and 'party' in c['shown'] and c['layout'] == 'Game', c)
    errs = console_errors(g) + console_errors(g2); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def t_flow():
    g = await launch(init=EV_ON); await to_game(g)
    await ev(g, "(NL2Events.debug.chance = 1)")
    # следим: окно движка никогда не открыто одновременно с окном игры
    await g.p.evaluate("""() => { window.__overlap = 0; window.__evShown = 0; setInterval(() => { const b = window.__t.box(); if (b) { window.__evShown++; if (NL2Game.v('Message_Active')) window.__overlap++; } }, 100); }""")
    seen = []
    await close_game_windows(g)
    for y in range(8):
        await g.p.mouse.click(*YEAR); await asyncio.sleep(3)
        await close_game_windows(g)                    # закрываем окна года
        await asyncio.sleep(2.2)
        b = await ev(g, "t.box()")
        if b:
            seen.append((await ev(g, "t.v('PlayerAge')"), b['text'][:40].replace('\n', ' ')))
            await ev(g, "t.press(%s)" % json.dumps(b['buttons'][0])); await asyncio.sleep(0.3); await ev(g, "t.press('OK')"); await asyncio.sleep(0.5)
        if await g.layout() != 'Game': break
    ov = await g.p.evaluate("() => [window.__overlap, window.__evShown]")
    check('events appear between years', len(seen) >= 2, seen)
    check('never on top of a game window', ov[0] == 0, ov)
    gap_ok = all(b[0] - a[0] >= 2 for a, b in zip(seen, seen[1:]))
    check('at most one event per 2 years', gap_ok, [s[0] for s in seen])
    await ev(g, "(NL2Events.debug.chance = 0)"); await asyncio.sleep(2.5)
    b = await ev(g, "t.box()")
    if b: await ev(g, "t.press(%s)" % json.dumps(b['buttons'][0])); await asyncio.sleep(0.3); await ev(g, "t.press('OK')"); await asyncio.sleep(0.5)
    await close_game_windows(g)
    state = await g.p.evaluate("() => [NL2Game.layout(), NL2Game.v('Message_Active'), !!window.__t.box()]")
    if state[1]: print('   open game window:', [t[:60] for t in await texts(g)][:6]); await g.shot('flow_window')
    age = await ev(g, "t.v('PlayerAge')"); await g.p.mouse.click(*YEAR); await asyncio.sleep(3)
    check('game continues after events', await ev(g, "t.v('PlayerAge')") == age + 1 or await g.layout() != 'Game', (age, state))
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.shot('events_flow')
    await g.br.close(); await g.pw.stop()

async def t_life():
    """Целая жизнь с событиями: от 12 лет до итогов, окна игры и наши закрываются как игроком. Игра не должна застрять."""
    g = await launch(init=EV_ON); await to_game(g)
    await ev(g, "(NL2Events.debug.chance = 1, t.set('PlayerMoney', 20000))")
    shown, stuck = [], 0
    for i in range(70):
        if await g.layout() != 'Game': break
        age = await ev(g, "t.v('PlayerAge')")
        if age >= 40: await ev(g, "t.set('PlayerHealth', Math.min(t.v('PlayerHealth'), 5))")   # дальше — к концу жизни
        await close_game_windows(g)
        b = await ev(g, "t.box()")
        if b:
            shown.append(b['text'][:30].replace('\n', ' '))
            await ev(g, "t.press(%s)" % json.dumps(b['buttons'][-1])); await asyncio.sleep(0.3); await ev(g, "t.press('OK')"); await asyncio.sleep(0.3)
            continue
        await g.p.mouse.click(*YEAR); await asyncio.sleep(2.5)
        if await g.layout() == 'Game' and await ev(g, "t.v('PlayerAge')") == age and not await g.p.evaluate("() => NL2Game.v('Message_Active')") and not await ev(g, "t.box()"):
            stuck += 1
        await asyncio.sleep(1.8)   # время движку показать окно после окон года
    lay = await g.layout()
    for _ in range(6):
        if lay == 'Result': break
        await close_game_windows(g); await asyncio.sleep(2); lay = await g.layout()
    check('life with events reaches the end', lay in ('Result', 'Kladbishe'), (lay, await ev(g, "t.v('PlayerAge')")))
    check('several events during the life', len(shown) >= 4, shown)
    check('never stuck', stuck == 0, stuck)
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def main():
    which = sys.argv[1:] or ['each', 'persist', 'flow', 'life']
    if 'life' in which: await t_life()
    if 'each' in which: await t_each()
    if 'persist' in which: await t_persist()
    if 'flow' in which: await t_flow()
    print('RESULT:', 'OK' if all(RES) else 'FAIL', '(%d/%d)' % (sum(RES), len(RES)))
if __name__ == "__main__": asyncio.run(main())
