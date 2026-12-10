import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Блок 2: тексты и данные — игра стартует в RU и EN, несколько лет без ошибок, экран настроек, подмена ссылки Google Play.
import asyncio, sys, json
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
EN = (361, 931)
async def run(lang):
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280})
    p = await ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    await g.click(*(RU if lang == 'ru' else EN), 3); await g.shot(f'tx_{lang}_menu')
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4); await g.shot(f'tx_{lang}_after12')
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    for i in range(5):
        await g.click(*YEAR, 2.5)
        for _ in range(3): await g.click(*NOTHING, 1.2); await g.click(*OK, 1.2)
    print(lang, 'layout', await g.layout(), 'age', await g.vars(SID['age']))
    await g.shot(f'tx_{lang}_year'); await g.click(670, 1219, 2); await g.shot(f'tx_{lang}_settings')
    print('   texts', [t for t in await g.text_objects() if len(t) > 25][:4])
    url = await p.evaluate("""() => { let got = null; const t = window.Telegram.WebApp; const o = t.openTelegramLink; t.openTelegramLink = (u) => { got = u; }; NL2OpenURL('https://play.google.com/store/apps/details?id=com.fill.textgames.newlife2'); t.openTelegramLink = o; return got; }""")
    print('   rate link ->', url[:140])
    print('   errors', errs[:5])
    await br.close(); await pw.stop()
async def main():
    await run("en")
asyncio.run(main())
