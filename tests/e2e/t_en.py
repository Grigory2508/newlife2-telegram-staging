import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280}); p = await ctx.new_page(); errs=[]
    p.on('pageerror', lambda e: errs.append(str(e)))
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    print(await g.layout()); await g.shot('en_0')
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2)
    await g.click(670, 1219, 2); await g.click(361, 974, 3); print(await g.layout()); await g.shot('en_1_lang')
    await br.close(); await pw.stop()
asyncio.run(main())
