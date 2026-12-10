from common import *
PD='888293363653373'; BD='561113390250333'; VT='855899708521403'; CR='994127839266680'
async def watch(g, secs=12):
    seen=[]; t=time.time()
    while time.time()-t < secs:
        try: l=await g.layout(); v=await g.vars(VT, PD, BD, CR)
        except Exception: l='?'; v=None
        if not seen or seen[-1][1:]!=(l,v): seen.append((round(time.time()-t,1),l,v))
        await asyncio.sleep(0.3)
    return seen
async def main():
    g = await launch(prod_env=True)
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2)
    for i in range(3):
        await g.click(361, 1212, 0.2)
        print('names ad attempt', i+1, await watch(g, 12))
        await g.shot(f'adsfail_names_{i+1}')
        print('   texts', [x for x in await texts(g) if 'идео' in x or 'действ' in x][:4])
        await g.click(*OK, 1.5); await g.click(361, 766, 1.5)
    ev = await g.p.evaluate("() => (window.__nl2Sent||[]).filter(e=>e.event==='ad_result').map(e => e.properties)")
    print('ad_result events', json.dumps(ev, ensure_ascii=False))
    print('haptics', await g.p.evaluate("() => window.__hapN"))
    print('errors', console_errors(g)[:10])
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
