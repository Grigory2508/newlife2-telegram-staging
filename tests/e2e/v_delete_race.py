# delete_cloud: player does not answer confirm for >40s -> game starts anyway; then answers "yes"
from common import *
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    # 1) seed: play a bit to create local + cloud data
    g = await launch(pw=pw, br=br)
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*YEAR, 3)
    await asyncio.sleep(8)
    state = await g.ctx.storage_state()
    print('seeded cloud keys', len([o for o in state['origins'][0]['localStorage'] if o['name'].startswith('mockcloud:')]))
    await g.ctx.close()
    # 2) open with startapp=delete_cloud, confirm hangs
    ctx = await br.new_context(viewport={'width':720,'height':1280}, storage_state=state)
    await ctx.add_init_script("window.__startParam='delete_cloud';")
    async def h(route):
        r = await route.fetch(); body = await r.text()
        body = body.replace("showConfirm(t, cb) {", "showConfirm(t, cb) { window.__pendingConfirm = cb; (window.__confirms = window.__confirms || []).push(t); return; ")
        await route.fulfill(response=r, body=body)
    await ctx.route('**/test_tg.html', h)
    p = await ctx.new_page(); errs=[]; logs=[]
    p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: logs.append(m.text))
    t0=time.time(); await p.goto(nl2.BASE+'test_tg.html')
    await p.wait_for_function("() => window.__nl2GameStarted === true", timeout=90000)
    print('game started while confirm open after %.1fs; confirms=%s' % (time.time()-t0, await p.evaluate("() => window.__confirms")))
    await asyncio.sleep(8)
    g2 = Game(p); await g2.hook(); print('layout', await g2.layout(), 'age', await age(g2))
    await p.evaluate("() => window.__pendingConfirm(true)"); await asyncio.sleep(6)
    print('after late YES: alerts', await p.evaluate("() => window.__alerts"))
    keys = await p.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('mockcloud:')).length")
    print('cloud keys after delete', keys)
    # play a bit more -> does progress come back into the cloud?
    await g2.click(*YEAR, 3); await asyncio.sleep(8)
    keys2 = await p.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('mockcloud:'))")
    print('cloud keys after playing on', len(keys2))
    dbs = await p.evaluate("async () => (await indexedDB.databases()).map(d => d.name)")
    print('IDB databases', dbs)
    print([l for l in logs if 'NL2Cloud' in l][-6:]); print('errors', errs[:5])
    await p.reload(); await asyncio.sleep(10)
    g3 = Game(p); await p.evaluate("() => { window.__rt = null; }"); await g3.hook()
    print('after reload layout', await g3.layout(), 'age', await age(g3), 'confirms', await p.evaluate("() => window.__confirms"))
    await br.close(); await pw.stop()
asyncio.run(main())
