import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Sub-screens from tab menus: BackButton visibility and _cb behaviour; Esc; wheel on menus
from common import *
EN=(361,926)
ICON=lambda i: (45+89*i, 1219)
MENU_Y=[762,867,972,1077]
res=[]
async def start_life(g, lang):
    await g.click(*(EN if lang=='en' else RU), 3)
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
async def bb(g): return await g.p.evaluate("() => [window.Telegram.WebApp.BackButton.isVisible, NL2UI.findBack()]")
async def to_game(g):
    for _ in range(4):
        if await g.layout()=='Game': return True
        b = await bb(g)
        if b[1]: await g.click(b[1]['x'], b[1]['y'], 1.5)
        else: await g.click(*HOME, 1.5)
    return await g.layout()=='Game'
async def main(lang, age_to):
    g = await launch()
    await start_life(g, lang)
    if age_to>12:
        await g.setvar(SID['age'], age_to); await g.setvar(SID['money'], 5000000)
        await g.click(*YEAR, 3)
        for pt in [(361,622),(361,720),(361,803),(361,766),(361,622),(361,720)]:
            await g.click(*pt,1.0)
            await to_game(g); await g.click(45,1219,1.0)
        await g.shot(f'{lang}{age_to}_ready')
    print('age', await age(g), await g.layout())
    for tab in [1,2,3,4,5,6,7]:
        for y in MENU_Y:
            await to_game(g)
            await g.click(*ICON(tab), 1.2)
            lay0 = await g.layout(); b0=await bb(g)
            await g.click(361, y, 2.0)
            lay = await g.layout()
            await asyncio.sleep(0.6)
            b = await bb(g)
            if lay=='Game' and not b[0]: continue
            shot = await g.shot(f'{lang}{age_to}_t{tab}_y{y}_{lay}')
            rec = dict(tab=tab, y=y, layout=lay, bb=b[0], findBack=b[1], shot=shot)
            if b[0]:
                await g.p.evaluate("() => window.Telegram.WebApp.BackButton._cb()")
                await asyncio.sleep(1.8)
                rec['after_cb']=await g.layout(); rec['bb_after']= (await bb(g))[0]
                await g.shot(f'{lang}{age_to}_t{tab}_y{y}_afterback_{rec["after_cb"]}')
            else:
                # sub-screen without TG back button: try Esc should do nothing harmful
                await g.p.keyboard.press('Escape'); await asyncio.sleep(1)
                rec['after_esc']=await g.layout()
            res.append(rec); print(rec, flush=True)
    print('ERRORS', console_errors(g)[:20])
    json.dump(res, open(os.path.join(HERE,'shots',f'sub_{lang}{age_to}.json'),'w'), ensure_ascii=False, indent=1)
    await g.br.close(); await g.pw.stop()
asyncio.run(main(sys.argv[1], int(sys.argv[2])))
