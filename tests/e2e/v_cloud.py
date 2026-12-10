# Cloud round-trip between two contexts + reload keeps progress + mid-game newer-save prompt
from common import *
async def start_life(g):
    await g.click(*RU, 3)
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
async def years(g, n):
    for _ in range(n):
        a=await age(g); await g.click(*YEAR, 2.5)
        for pt in [(361,803),(361,720),(361,766)]:
            if await g.layout()!='Game' or await age(g)==a: await g.click(*pt,1)
async def mock_cloud(g):
    return await g.p.evaluate("() => Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('mockcloud:')).map(k=>[k,localStorage.getItem(k)]))")
async def wait_gen(g, gen0, t=30):
    for _ in range(t*2):
        gen = await g.p.evaluate("() => +localStorage.getItem('nl2_sync_gen')||0")
        if gen > gen0: return gen
        await asyncio.sleep(0.5)
    return gen
async def wait_push(g, t=25):
    await asyncio.sleep(4)
    for _ in range(t*2):
        st = await g.p.evaluate("() => [+localStorage.getItem('nl2_dirty_ts')||0, +localStorage.getItem('nl2_sync_ts')||0, localStorage.getItem('nl2_sync_gen'), window.__closingConfirm]")
        if st[0] and st[1] >= st[0]: return st
        await asyncio.sleep(0.5)
    return st
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    A = await launch(pw=pw, br=br)
    await start_life(A); await years(A, 4)
    await A.setvar(SID['money'], 777777)
    await years(A, 1)   # make game save
    ageA = await age(A); moneyA = (await A.vars(SID['money']))[0]
    st = await wait_push(A); print('A age', ageA, 'money', moneyA, 'push state', st)
    cloud = await mock_cloud(A); print('cloud keys', sorted(cloud)[:10], len(cloud))
    meta = json.loads(cloud.get('mockcloud:nl2_meta','null') or 'null'); print('meta', meta)
    # --- reload A mid-game: progress kept? (local)
    await A.p.reload(); await A.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000)
    A.p_rt=None; await A.p.evaluate("() => { window.__rt = null; }"); await A.hook()
    print('A after reload layout', await A.layout())
    await A.shot('cloud_A_reload_menu')
    # continue game from main menu: START button continues?
    await A.click(*START, 3); print('A after START', await A.layout(), 'age', await age(A), 'money', (await A.vars(SID['money']))[0]); await A.shot('cloud_A_reload_continue')
    # --- B: fresh context with only mockcloud keys copied
    init = "if(!sessionStorage.getItem('__seeded')){sessionStorage.setItem('__seeded','1');const d=%s;for(const k in d) localStorage.setItem(k,d[k]);}" % json.dumps(cloud)
    B = await launch(pw=pw, br=br, init=init)
    print('B layout', await B.layout()); await B.shot('cloud_B_menu')
    print('B restore logs', [l for l in B.logs if 'NL2Cloud' in l][:8])
    await B.click(*START, 3); print('B after START', await B.layout(), 'age', await age(B), 'money', (await B.vars(SID['money']))[0]); await B.shot('cloud_B_continue')
    # --- B plays a year -> pushes gen+1; A (still open) gets 'activated' -> confirm prompt
    g0 = await B.p.evaluate("() => +localStorage.getItem('nl2_sync_gen')||0")
    await B.setvar(SID['money'], 4242); await years(B, 1); stB = await wait_gen(B, g0); print('B push gen', g0, '->', stB, 'B age', await age(B))
    cloudB = await mock_cloud(B)
    # copy B's cloud to A's localStorage (shared cloud simulation)
    await A.p.evaluate("(d) => { for (const k of Object.keys(localStorage)) if (k.startsWith('mockcloud:')) localStorage.removeItem(k); for (const k in d) localStorage.setItem(k, d[k]); }", cloudB)
    await A.p.evaluate("() => { window.__confirmAnswer = false; }")
    await wait_push(A, 5)
    await A.p.evaluate("() => window.__tgEmit('activated')"); await asyncio.sleep(3)
    print('A confirms', await A.p.evaluate("() => window.__confirms"))
    print('A layout after decline', await A.layout(), 'age', await age(A))
    await asyncio.sleep(3)
    m2 = json.loads(await A.p.evaluate("() => localStorage.getItem('mockcloud:nl2_meta')")); print('cloud meta after decline (A overwrites)', m2)
    print('A errors', console_errors(A)[:10]); print('B errors', console_errors(B)[:10])
    print('A cloud logs', [l for l in A.logs if 'NL2Cloud' in l][-8:])
    await br.close(); await pw.stop()
asyncio.run(main())
