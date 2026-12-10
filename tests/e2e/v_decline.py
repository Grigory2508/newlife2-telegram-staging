from common import *
async def start_life(g):
    await g.click(*RU, 3)
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
BUMP = "(n) => { const m = JSON.parse(localStorage.getItem('mockcloud:nl2_meta')); m.gen += n; m.ts = Date.now(); localStorage.setItem('mockcloud:nl2_meta', JSON.stringify(m)); return m.gen; }"
ST = "() => ({gen:+localStorage.getItem('nl2_sync_gen'), dirty:+localStorage.getItem('nl2_dirty_ts'), sync:+localStorage.getItem('nl2_sync_ts'), cloud: JSON.parse(localStorage.getItem('mockcloud:nl2_meta')||'null'), confirms: window.__confirms||[], restoring: window.__nl2Restoring})"
async def settle(g, t=20):
    for _ in range(t*2):
        s = await g.p.evaluate(ST)
        if s['sync'] >= s['dirty'] and s['cloud'] and s['cloud']['gen']==s['gen']: return s
        await asyncio.sleep(0.5)
    return s
async def main():
    g = await launch()
    await start_life(g); await g.click(*YEAR, 3)
    await asyncio.sleep(5); s = await settle(g); print('settled', {k:s[k] for k in ('gen','dirty','sync')}, 'cloud gen', s['cloud']['gen'])
    # 1) ad showing: no prompt
    await g.p.evaluate("() => { window.NL2Ads.showing = true; }")
    newgen = await g.p.evaluate(BUMP, 3); await g.p.evaluate("() => window.__tgEmit('activated')"); await asyncio.sleep(2)
    print('with ad showing: confirms', (await g.p.evaluate(ST))['confirms'])
    await g.p.evaluate("() => { window.NL2Ads.showing = false; window.__confirmAnswer = false; }")
    await asyncio.sleep(1)
    await g.p.evaluate("() => window.__tgEmit('activated')"); await asyncio.sleep(4)
    s = await g.p.evaluate(ST); print('decline: confirms', s['confirms'], 'layout', await g.layout())
    s = await settle(g); print('after decline local gen', s['gen'], 'cloud gen', s['cloud']['gen'], '(expected', newgen+1, ')')
    print('LS hash', await g.p.evaluate("() => localStorage.getItem('nl2_sync_hash')"))
    await g.p.reload(); await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000)
    await g.p.evaluate("() => { window.__rt = null; }"); await g.hook(); await asyncio.sleep(3)
    print('after reload (no play) logs', [l for l in g.logs if 'restored from cloud' in l or 'local copy is current' in l][-3:], 'gen', (await g.p.evaluate(ST))['gen'])
    print('confirms in new page', (await g.p.evaluate(ST))['confirms'])
    await g.br.close(); await g.pw.stop(); return
    # declined gen should not re-prompt on next poll for same gen
    await g.p.evaluate("() => window.__tgEmit('activated')"); await asyncio.sleep(2)
    print('re-prompt count', len((await g.p.evaluate(ST))['confirms']))
    # 2) accept
    ageA = await age(g)
    await g.p.evaluate("() => { window.__confirmAnswer = true; }")
    newgen = await g.p.evaluate(BUMP, 3)
    nav = asyncio.ensure_future(g.p.wait_for_event('framenavigated', timeout=15000))
    await g.p.evaluate("() => window.__tgEmit('activated')")
    try: await nav; print('page reloaded after accept')
    except Exception as e: print('NO reload after accept', e)
    await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000)
    await g.p.evaluate("() => { window.__rt = null; }"); await g.hook(); await asyncio.sleep(2)
    s = await g.p.evaluate(ST); print('after accept gen', s['gen'], 'expected', newgen, 'layout', await g.layout(), 'age', await age(g), 'was', ageA)
    print('errors', console_errors(g)[:10])
    print([l for l in g.logs if 'NL2Cloud' in l][-12:])
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
