import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Блок 3: события аналитики (dry-run) — app_open с профилем, game_loaded, screen_view, life_start, ad_result с местом, life_end.
import asyncio, sys, json
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
sys.path.insert(0,HERE); from cw import new_life_first; nl2.BASE='http://127.0.0.1:8767/'
EV = "() => (window.__nl2Sent||[]).map(e => [e.event, e.distinct_id, Object.fromEntries(Object.entries(e.properties).filter(([k]) => !['$lib','app_version','in_telegram','tg_platform','tg_version','tg_lang','env'].includes(k)))])"
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280}); p = await ctx.new_page(); errs=[]
    p.on('pageerror', lambda e: errs.append(str(e)))
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    await new_life_first(g)
    # «+» энергии → видео (в staging заглушка: награда сразу)
    await g.click(415, 22, 3); await g.shot('an_plus'); await g.click(361, 700, 6); await g.shot('an_after_plus')
    for i in range(3):
        await g.click(*YEAR, 2.5)
        for _ in range(3): await g.click(*NOTHING, 1.2); await g.click(*OK, 1.2)
    await g.setvar(SID['health'], 0)
    for i in range(4):
        await g.click(*YEAR, 3)
        for _ in range(3): await g.click(*NOTHING, 1.2); await g.click(*OK, 1.2)
        if await g.layout() != 'Game': break
    print('layout after death attempt', await g.layout())
    await asyncio.sleep(3)
    for _ in range(6): await g.click(*OK, 1.5)
    await asyncio.sleep(2)
    ev = await p.evaluate(EV)
    import collections
    print('counts', collections.Counter(e[0] for e in ev))
    ids = set(e[1] for e in ev); print('distinct ids', ids)
    for e in ev:
        if e[0] in ('app_open','game_loaded','life_start','life_end','ad_result','js_error'): print(' ', e[0], json.dumps(e[2], ensure_ascii=False)[:400])
    print('screens', [e[2].get('screen') for e in ev if e[0]=='screen_view'])
    print('cloud aid', await p.evaluate("() => localStorage.getItem('mockcloud:nl2_aid')"))
    print('errors', errs[:5])
    await g.shot('an_end'); await br.close(); await pw.stop()
asyncio.run(main())
