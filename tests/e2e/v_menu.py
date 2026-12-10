from common import *
EN=(361,926)
async def bb(g): return await g.p.evaluate("() => [window.Telegram.WebApp.BackButton.isVisible, NL2UI.findBack()]")
async def main(lang):
    g = await launch()
    await g.click(*(EN if lang=='en' else RU), 3)
    print('menu', await g.layout(), await bb(g)); await g.shot(f'menu_{lang}')
    for name, pt in [('cemetery',(361,932)),('extra2',(361,826)),('extra',(361,826)),('achievements',(361,1036)),('credits',(534,1200)),('devlog',(236,1200)),('iron',(277,722)),('reset',(547,722))]:
        for _ in range(3):
            if await g.layout()=='MainMenu': break
            b=await bb(g)
            if b[1]: await g.click(b[1]['x'], b[1]['y'], 2)
            else: await g.click(300, 1220, 2.5)
        await g.click(*pt, 2.5); lay = await g.layout(); b = await bb(g)
        await g.shot(f'menu_{lang}_{name}_{lay}')
        rec = [name, lay, b[0]]
        bad = [t[:80] for t in await texts(g) if BAD.search(t) or (lang=='en' and CYR.search(t) and 'Сменить' not in t)]
        if bad: rec.append(('suspicious texts', bad[:6]))
        if b[0]:
            await g.p.evaluate("() => window.Telegram.WebApp.BackButton._cb()"); await asyncio.sleep(2.5); rec.append(('after_cb', await g.layout()))
        print(rec, flush=True)
        # sub-level: cemetery -> first grave place etc
        if name=='cemetery' and lay!='MainMenu':
            pass
    print('openLinks', [l for l in g.logs if 'openLink' in l or 'openTelegramLink' in l])
    print('errors', console_errors(g)[:8])
    await g.br.close(); await g.pw.stop()
asyncio.run(main(sys.argv[1]))
