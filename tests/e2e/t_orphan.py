"""Защита от вечной блокировки: LifeON1=1 без слота mysave1 (cloudsave.js, repairOrphanLife).
  orphan — «Прожить 12 лет» нажато быстрее кадра: слота нет. После перезапуска — меню, а не пустой экран детства.
  normal — обычное нажатие (200 мс): слот есть, после перезапуска детство начинается заново с приветствием; защита не срабатывает.
Запуск: python3 t_orphan.py
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0, HERE)
from common import *

RES = []
def check(name, ok, info=''):
    RES.append(ok); print(('OK   ' if ok else 'FAIL ') + name, info)

ST = "() => [NL2Game.layout(), NL2Game.v('PlayerAge')]"
FIXED = "() => (window.__nl2Sent||[]).filter(e => e.event === 'save_orphan_life_fixed').length"

async def reload(g):
    await g.p.reload(); await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000); await g.hook(); await asyncio.sleep(3)

async def run(long_press):
    g = await launch()
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2)
    if long_press:
        await g.p.mouse.move(*LIVE12); await g.p.mouse.down(); await asyncio.sleep(0.2); await g.p.mouse.up(); await asyncio.sleep(4)
    else:
        await g.click(*LIVE12, 4)
    before = await g.p.evaluate(ST)
    await reload(g)
    after = await g.p.evaluate(ST); tx = ' '.join(await texts(g)); fixed = await g.p.evaluate(FIXED)
    if long_press:
        check('normal: childhood restarts with welcome', after == ['Detstvo', 0] and 'Добро пожаловать' in tx and not fixed, (before, after, fixed, tx[:60]))
    else:
        check('orphan: menu instead of empty childhood', after[0] in ('MainMenu', 'SelectLenguage') and fixed == 1, (before, after, fixed, tx[:60]))
        if after[0] == 'SelectLenguage': await g.click(*RU, 3)
        await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
        await g.click(*TUT_X, 2); await g.click(*OK, 2)
        tx = ' '.join(await texts(g))
        check('orphan: new life can start', await g.layout() == 'Detstvo' and 'Прожить 12 лет' in tx, (await g.layout(), tx[:60]))
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def main():
    await run(False); await run(True)
    print('RESULT:', 'OK' if all(RES) else 'FAIL', '(%d/%d)' % (sum(RES), len(RES)))
asyncio.run(main())
