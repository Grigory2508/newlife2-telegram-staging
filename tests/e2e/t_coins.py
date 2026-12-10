import os; HERE = os.path.dirname(os.path.abspath(__file__))
# MON-02/GD-06: неудачная реклама на кладбище не даёт монет (env как в боевой: заглушки нет, AdsGram не загружен).
import asyncio, sys, time, json
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
CR='994127839266680'; VT='855899708521403'
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280})
    await ctx.route('**/env.js*', lambda r: r.fulfill(body="window.NL2_ENV='production';window.NL2_ADSGRAM_BLOCK_ID='57145';window.NL2_ADS_TEST_STUB=false;", content_type='application/javascript'))
    p = await ctx.new_page(); await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p)
    await asyncio.sleep(8); await g.hook()
    await g.click(*RU, 3); await g.click(361, 932, 5)
    for attempt in range(3):
        await g.p.mouse.move(643,35); await g.p.mouse.down(); await asyncio.sleep(0.4); await g.p.mouse.up()
        seen=[]; t=time.time()
        for _ in range(40):
            try: l=await g.layout(); v=await g.vars(CR,VT)
            except Exception: l='?'; v=None
            if not seen or seen[-1][1:]!=(l,v): seen.append((round(time.time()-t,1),l,v))
            await asyncio.sleep(0.5)
        print('attempt', attempt+1, seen)
        await g.shot(f'coins_fail_{attempt+1}')
        print('   texts', [x for x in await g.text_objects() if 'идео' in x][:3])
        await g.click(*OK, 2)
    sent = await p.evaluate("() => (window.__nl2Sent||[]).filter(e=>e.event==='ad_result').map(e => [e.properties.outcome, e.properties.granted])")
    print('ad events', sent)
    await br.close(); await pw.stop()
asyncio.run(main())
