import os; HERE = os.path.dirname(os.path.abspath(__file__))
# UI-04/MON-03: Telegram Desktop, AdsGram отклоняет (load) → сообщение один раз, вторая попытка без ожидания; монеты 0.
import asyncio, sys, time
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
CR='994127839266680'; VT='855899708521403'
INIT = """window.__alerts = []; window.Adsgram = { init: () => ({ show: () => new Promise((_, no) => setTimeout(() => no({ state: 'load', description: 'load' }), 300)) }) };
const _i = setInterval(() => { const w = window.Telegram && window.Telegram.WebApp; if (w) { w.platform = 'tdesktop'; w.showAlert = (t, cb) => { window.__alerts.push(t); setTimeout(() => cb && cb(), 200); }; clearInterval(_i); } }, 0);"""
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280})
    await ctx.route('**/env.js*', lambda r: r.fulfill(body="window.NL2_ENV='production';window.NL2_ADSGRAM_BLOCK_ID='57145';window.NL2_ADS_TEST_STUB=false;", content_type='application/javascript'))
    await ctx.add_init_script(INIT)
    p = await ctx.new_page(); await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p)
    await asyncio.sleep(8); await g.hook()
    print('platform', await p.evaluate("() => window.Telegram.WebApp.platform"))
    await g.click(*RU, 3); await g.click(361, 932, 5)
    for attempt in range(2):
        t = time.time()
        await g.p.mouse.move(643,35); await g.p.mouse.down(); await asyncio.sleep(0.4); await g.p.mouse.up()
        await asyncio.sleep(1)
        while time.time() - t < 30:
            try:
                if await g.layout() == 'Kladbishe' and time.time() - t > 2: break
            except Exception: pass
            await asyncio.sleep(0.3)
        print(f'attempt {attempt+1}: back after {time.time()-t:.1f}s, coins/vt', await g.vars(CR, VT))
        await g.click(*OK, 2)
    print('alerts', await p.evaluate("() => window.__alerts"))
    print('ads', await p.evaluate("() => (window.__nl2Sent||[]).filter(e=>e.event==='ad_result').map(e => [e.properties.outcome, e.properties.placement, e.properties.attempt, e.properties.ms])"))
    await g.shot('desktop_ads'); await br.close(); await pw.stop()
asyncio.run(main())
