from common import *
async def main():
    g = await launch()
    t = await g.p.evaluate("() => { const t0=performance.now(); for(let i=0;i<20;i++) NL2UI.findBack(); return (performance.now()-t0)/20; }")
    print('findBack avg ms (lang screen)', round(t,2))
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    t = await g.p.evaluate("() => { const t0=performance.now(); for(let i=0;i<20;i++) NL2UI.findBack(); return (performance.now()-t0)/20; }")
    n = await g.p.evaluate("() => { let n=0; for (const ot of window.__rt.GetAllObjectClasses()) n+=ot.GetInstances().length; return n; }")
    print('findBack avg ms (Game screen)', round(t,2), 'instances', n)
    for i in range(6):
        if await g.layout() == 'Result': break
        await g.setvar(SID['health'], -5)
        await g.click(*YEAR, 4)
        tx = ' '.join(await texts(g))
        await g.shot(f'an_step{i}')
        if 'умирать' in tx or 'Смерть' in tx or 'умереть' in tx: await g.click(361, 765, 3); await g.click(*OK, 4)
        else: await g.click(361, 802, 2)
    print('layout', await g.layout()); await g.shot('an_result')
    await asyncio.sleep(4)
    await g.p.evaluate("() => window.NL2Analytics.flush()"); await asyncio.sleep(1)
    ev = await g.p.evaluate("() => (window.__nl2Sent||[]).map(e => ({event:e.event, id:e.distinct_id, p:e.properties}))")
    from collections import Counter
    print('event counts', Counter(e['event'] for e in ev))
    ids = set(e['id'] for e in ev); print('distinct ids', ids)
    for e in ev:
        if e['event'] in ('app_open','game_loaded','life_start','life_end','cloud_check','session_pause','js_error','cloud_push_failed','cloud_restore_failed'):
            p = {k:v for k,v in e['p'].items() if not k.startswith('$') and k not in ('app_version','env','in_telegram','tg_platform','tg_version','tg_lang')}
            print(' ', e['event'], json.dumps(p, ensure_ascii=False)[:300])
    print('screen_view', [e['p'].get('screen') for e in ev if e['event']=='screen_view'])
    print('errors', console_errors(g)[:5])
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
