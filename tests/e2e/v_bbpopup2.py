from common import *
async def bb(g): return await g.p.evaluate("() => [window.Telegram.WebApp.BackButton.isVisible, NL2UI.findBack()]")
async def main():
    g = await launch()
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    await g.setvar(SID['age'], 17); await g.setvar(SID['money'], 5000000)
    await g.click(*YEAR, 3)
    for pt in [(361,622),(361,720),(361,803),(361,766),(361,720),(361,720)]: await g.click(*pt,1.0)
    print('age', await age(g), await g.layout())
    await g.click(223,1219,1.5); await g.click(361,762,2.5); print(await g.layout()); 
    await g.click(361,862,2.5); print('vacancies', await g.layout()); await g.shot('bbp2_vac')
    await g.click(361,270,2); await g.shot('bbp2_vac_item'); print('after vacancy tap', await g.layout(), await bb(g))
    print([t for t in await texts(g) if 'собесед' in t.lower() or 'Требования' in t][:3])
    await g.p.evaluate("() => window.Telegram.WebApp.BackButton._cb()"); await asyncio.sleep(2.5)
    print('after BB cb', await g.layout(), await bb(g)); await g.shot('bbp2_after_cb')
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
