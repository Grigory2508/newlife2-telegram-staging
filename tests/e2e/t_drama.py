"""Шаг 6: драматичные линии в events.js — чёрная полоса, зависимость, шантаж.
Каждая линия проходит путь целиком: старт по состоянию игры → развитие по годам → точка невозврата → выход.
Годы «проживаются» сменой возраста (движок видит год и делает годовой учёт), окна вызываются как в игре — через выбор движка.
Запуск: python3 t_drama.py [streak|addict|blackmail]
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0, HERE)
from t_events import *   # launch, to_game, ev, check, RES, close_game_windows

async def year(g, age, **vars_):
    js = ", ".join("t.set('%s', %s)" % (k, json.dumps(v)) for k, v in vars_.items())
    await ev(g, "(%st.set('RandomEventInThisYear', 0), t.set('PlayerAge', %d))" % (js + ", " if js else "", age)); await asyncio.sleep(0.7)

async def picked(g): return await ev(g, "NL2Events.debug.pick()")

async def choose(g, eid, label):
    await ev(g, "NL2Events.debug.force('%s')" % eid); await asyncio.sleep(0.3)
    box = await ev(g, "t.box()")
    ok = await ev(g, "t.press(%s)" % json.dumps(label)); await asyncio.sleep(0.3)
    res = await ev(g, "t.box()"); await ev(g, "t.press('OK')"); await asyncio.sleep(0.2)
    return box, ok, res

STATE = "({money: t.v('PlayerMoney'), health: t.v('PlayerHealth'), feel: t.v('PlayerFeelLife'), rel: t.fam(4, 8), flags: JSON.parse(JSON.stringify(NL2Events.state.flags))})"

async def start():
    g = await launch(init=EV_ON); await to_game(g); await close_game_windows(g)
    await ev(g, "(NL2Events.debug.auto = false, t.set('PlayerMoney', 20000), t.set('PlayerHealth', 80))")
    return g

async def t_streak():
    g = await start()
    await year(g, 20, PlayerFeelLife=60)
    await year(g, 21, PlayerFeelLife=20); await year(g, 22, PlayerFeelLife=20)
    p = await picked(g); check('streak: starts after two low years', p == 'streakStart', p)
    box, ok, res = await choose(g, 'streakStart', 'Переждать')
    st = await ev(g, STATE); check('streak: line memory set', st['flags'].get('streak', {}).get('since') == 22, st['flags'])
    await year(g, 23, PlayerFeelLife=20)
    p = await picked(g); check('streak: yearly window', p == 'streakYear', p)
    box, ok, res = await choose(g, 'streakYear', 'Заливать')
    st = await ev(g, STATE); check('streak: «drink it away» starts addiction', st['flags'].get('addict') == 1 and 'Психотерапевт' in box['buttons'], (st['flags'], box['buttons']))
    await year(g, 24, PlayerFeelLife=5)
    p = await picked(g); check('streak: warning when joy of life < 10', p == 'streakEdge', p)
    box, ok, res = await choose(g, 'streakEdge', 'Понятно')
    check('streak: warning names the game ways out', box and 'хобби' in box['text'] and 'умрёт' in box['text'], box and box['text'][:120])
    await year(g, 25, PlayerFeelLife=50); await year(g, 26, PlayerFeelLife=50)
    p = await picked(g); check('streak: ends after two good years', p == 'streakEnd', p)
    b = await ev(g, STATE); box, ok, res = await choose(g, 'streakEnd', 'Наконец-то'); a = await ev(g, STATE)
    check('streak: exit gives +10 and closes the line', a['feel'] - b['feel'] == 10 and 'streak' not in a['flags'] and a['flags'].get('streakDone') == 1, (a['feel'] - b['feel'], a['flags']))
    await year(g, 27, PlayerFeelLife=20); await year(g, 28, PlayerFeelLife=20)
    p = await picked(g); check('streak: once per life', p != 'streakStart', p)
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def t_addict():
    g = await start()
    await ev(g, "(t.fam(4, 1, 1), t.fam(4, 8, 60), t.fam(4, 9, 60), t.set('RelationsStatus', 2))")
    await year(g, 30, PlayerFeelLife=60)
    await ev(g, "(NL2Events.state.flags.addict = 1, NL2Events.state.flags.addictUp = 30)")
    await year(g, 31)
    p = await picked(g); check('addict: early window', p == 'addictStart', p)
    await choose(g, 'addictStart', 'Не обращать внимания')
    st = await ev(g, STATE); check('addict: ignoring raises the scale', st['flags'].get('addict') == 2, st['flags'])
    await ev(g, "(NL2Events.state.flags.addict = 3, NL2Events.state.flags.addictUp = 31)")
    b = await ev(g, STATE); await year(g, 32); a = await ev(g, STATE)
    loss, hp = b['money'] - a['money'], b['health'] - a['health']
    check('addict: stage 3 costs money and health every year', 2000 <= loss <= 5000 and 5 <= hp <= 10, (loss, hp))
    p = await picked(g); check('addict: development window', p == 'addictDev', p)
    box, ok, res = await choose(g, 'addictDev', 'Скрывать')
    st = await ev(g, STATE)
    check('addict: window shows the year’s loss; hiding hurts the marriage', ('%d' % loss)[:1] in box['text'] and st['rel'] == 50 and st['flags']['addict'] == 4, (box['text'][:80], st['rel'], st['flags']))
    await ev(g, "(NL2Events.state.flags.addict = 5)"); await year(g, 33)
    p = await picked(g); check('addict: rock bottom at 5', p == 'addictBottom', p)
    b = await ev(g, STATE); box, ok, res = await choose(g, 'addictBottom', 'Продолжить'); a = await ev(g, STATE)
    check('addict: carrying on costs health, money, marriage', a['health'] - b['health'] == -20 and a['money'] - b['money'] == -5000 and a['rel'] == 20, (a['health'] - b['health'], a['money'] - b['money'], a['rel']))
    await ev(g, "NL2Events.debug.random(() => 0.1)")
    box, ok, res = await choose(g, 'addictBottom', 'Лечь в реабилитацию')
    st = await ev(g, STATE); check('addict: rehab brings the scale down to 1', st['flags'].get('addict') == 1, st['flags'])
    await ev(g, "NL2Events.state.flags.addict = 3")
    box, ok, res = await choose(g, 'addictDev', 'Бросить самому')
    st = await ev(g, STATE); check('addict: quitting clears the line', 'addict' not in st['flags'] and st['flags'].get('sober') is not None, st['flags'])
    await ev(g, "NL2Events.debug.random(null)")
    sober = st['flags']['sober']
    await year(g, sober + 5)
    p = await picked(g); check('addict: temptation 5 years later', p == 'temptation', p)
    await choose(g, 'temptation', 'Одну можно')
    st = await ev(g, STATE); check('addict: relapse returns the scale to 2', st['flags'].get('addict') == 2, st['flags'])
    await ev(g, "NL2Events.state.flags.addictUp = %d" % (sober + 3))
    await year(g, sober + 6); st = await ev(g, STATE)
    check('addict: a clean year lowers the early scale', st['flags'].get('addict') == 1, st['flags'])
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def t_blackmail():
    g = await start()
    await year(g, 30, PlayerFeelLife=60)
    no = await ev(g, "NL2Events.events.bmStart.when(NL2Events.debug.snap())")
    check('blackmail: no secret — no line', no is False, no)
    await ev(g, "(t.fam(4, 1, 1), t.fam(4, 8, 60), t.fam(4, 9, 60), t.set('RelationsStatus', 2), t.set('Cheating', 1))")
    await ev(g, "NL2Events.debug.random(() => 0.05)")
    await year(g, 31)
    await ev(g, "t.set('RandomEventInThisYear', 1)")
    p = await picked(g); check('blackmail: not in a year with a game event', p != 'bmStart', p)
    await ev(g, "t.set('RandomEventInThisYear', 0)")
    p = await picked(g); check('blackmail: starts when there is a secret (10%)', p == 'bmStart', p)
    b = await ev(g, STATE); box, ok, res = await choose(g, 'bmStart', 'Заплатить 2 000$'); a = await ev(g, STATE)
    check('blackmail: the message names the secret; paid 2 000', 'измен' in box['text'] and a['money'] - b['money'] == -2000 and a['flags']['bm']['amount'] == 3000, (box['text'][:60], a['money'] - b['money']))
    await year(g, 32)
    p = await picked(g); check('blackmail: comes back next year', p == 'bmYear', p)
    box, ok, res = await choose(g, 'bmYear', 'Заплатить 3 000$')
    st = await ev(g, STATE); check('blackmail: amount grows ×1.5', st['flags']['bm']['amount'] == 4500 and '3 000' in box['text'].replace('\xa0', ' '), st['flags']['bm'])
    await year(g, 33)
    box, ok, res = await choose(g, 'bmYear', 'Больше не платить')
    p = await picked(g); check('blackmail: refusing reveals the secret', p == 'bmReveal', p)
    b = await ev(g, STATE); box, ok, res = await choose(g, 'bmReveal', 'Что теперь будет'); a = await ev(g, STATE)
    check('blackmail: reveal hurts marriage and joy of life, line closed', a['rel'] - b['rel'] == -30 and a['feel'] - b['feel'] == -15 and 'bm' not in a['flags'] and a['flags'].get('bmDone') == 1, (a['rel'] - b['rel'], a['feel'] - b['feel'], a['flags']))
    await year(g, 34)
    p = await picked(g); check('blackmail: once per life', p not in ('bmStart', 'bmYear', 'bmReveal'), p)
    # признание: отдельная жизнь памяти движка
    await ev(g, "(NL2Events.debug.reset(), NL2Events.state.age = 34, t.fam(4, 8, 60), t.fam(4, 9, 60))")
    b = await ev(g, STATE); box, ok, res = await choose(g, 'bmStart', 'Признаться самому'); a = await ev(g, STATE)
    check('blackmail: confessing — forgiven (−10), joy −15', a['rel'] - b['rel'] == -10 and a['feel'] - b['feel'] == -15 and a['flags'].get('bmDone') == 1, (a['rel'] - b['rel'], a['feel'] - b['feel']))
    await ev(g, "NL2Events.debug.random(null)")
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def main():
    which = sys.argv[1:] or ['streak', 'addict', 'blackmail']
    if 'streak' in which: await t_streak()
    if 'addict' in which: await t_addict()
    if 'blackmail' in which: await t_blackmail()
    print('RESULT:', 'OK' if all(RES) else 'FAIL', '(%d/%d)' % (sum(RES), len(RES)))
asyncio.run(main())
