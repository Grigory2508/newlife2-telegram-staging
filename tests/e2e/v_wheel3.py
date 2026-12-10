from common import *
async def start_life(g):
    await g.click(*RU, 3)
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
async def w(g, x, y, dy=12):
    await g.p.mouse.move(x, y); await g.p.mouse.wheel(0, dy); await asyncio.sleep(2)
async def main():
    g = await launch()
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2)
    b = await g.layout(); await w(g, *NAME1); a = await g.layout(); print('names list: wheel over name ->', b, a); await g.shot('wheel3_names')
    if a == b: await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    print('main', await g.layout(), await age(g))
    await g.click(668, 1219, 1.5)  # settings tab
    await w(g, 361, 1079); await g.shot('wheel3_settings_endlife')
    t = [x for x in await texts(g) if 'мало лет' in x or 'Завершить' in x]; print('after wheel over End-life button, popup texts:', t[:3])
    await w(g, 361, 674); await asyncio.sleep(2); await g.shot('wheel3_after_confirm')
    print('after wheel over confirm "Завершить эту жизнь":', await g.layout(), await age(g))
    print('errors', console_errors(g)[:5])
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
