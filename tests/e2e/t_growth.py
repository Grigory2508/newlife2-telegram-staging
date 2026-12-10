import os; HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0,HERE)
from common import *
from urllib.parse import unquote
async def main():
    g = await launch(init=os.environ.get("INIT"))
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    vis = await g.p.evaluate("() => { const b=document.getElementById('nl2Share'); return b ? b.style.display : 'none-el'; }")
    print('button on Game screen:', vis)
    for i in range(14):
        if await g.layout() == 'Result': break
        await g.setvar(SID['health'], -5)
        await g.click(*YEAR, 4)
        tx = ' '.join(await texts(g))
        if 'умирать' in tx or 'Смерть' in tx or 'умереть' in tx: await g.click(361, 765, 3); await g.click(*OK, 4)
        else: await g.click(361, 802, 2)
    print('layout', await g.layout())
    await asyncio.sleep(1.5)
    st = await g.p.evaluate("() => { const b=document.getElementById('nl2Share'); return b && {d:b.style.display, t:b.textContent, ma: NL2Game.v('Message_Active')}; }")
    print('with bonus popup:', st); await g.shot('gr_popup')
    for _ in range(5):
        ok = await g.p.evaluate("() => { const b=document.getElementById('nl2Share'); return !!b && b.style.display==='block'; }")
        if ok: break
        print('  texts:', [t[:40] for t in await texts(g)][:12], 'MA', await g.p.evaluate("() => NL2Game.v('Message_Active')"))
        await g.click(361, 765, 2)   # «Закрыть» в окне бонуса
    st = await g.p.evaluate("() => { const b=document.getElementById('nl2Share'); const r=b.getBoundingClientRect(); return {d:b.style.display, t:b.textContent, r:[r.left,r.top,r.width,r.height], el: document.elementFromPoint(r.left+r.width/2, r.top+r.height/2) === b}; }")
    print('after close:', st); await g.shot('gr_result')
    if os.environ.get('WIDE'):
        await g.p.set_viewport_size({'width':1280,'height':720}); await asyncio.sleep(1.5); await g.shot('gr_wide')
        await g.p.set_viewport_size({'width':390,'height':844}); await asyncio.sleep(1.5); await g.shot('gr_phone')
    await g.p.click('#nl2Share'); await asyncio.sleep(0.5)
    links = await g.p.evaluate("() => window.__tgLinks || []")
    print('links', [unquote(l) for l in links])
    ev = await g.p.evaluate("() => { NL2Analytics.flush(); return 1; }"); await asyncio.sleep(1)
    ev = await g.p.evaluate("() => (window.__nl2Sent||[]).filter(e=>/share|home/.test(e.event)).map(e=>[e.event, e.properties.source, e.properties.age])")
    print('events', ev)
    # «Статистика» ещё нажимается (кнопка не перекрывает)
    print('layout still', await g.layout())
    # Ярлык: имитируем 2-ю жизнь
    await g.p.evaluate("() => { const ev = window.__rt.GetEventSheetManager().GetEventVariableBySID(693570778844673); ev.SetValue(+(window.__setD||2)); }")
    await g.click(360, 1215, 4)   # «На кладбище»
    print('layout after cemetery btn', await g.layout()); await g.shot('gr_after')
    await g.p.evaluate("() => { window.__mark=1; NL2Game.onLayout((c,w)=>{(window.__lay=window.__lay||[]).push([c,w,NL2Game.v('Deathes')]);}); }")
    await asyncio.sleep(2)
    for _ in range(3):
        await g.click(360, 766, 3)   # «Кремировать и развеять»
        if not await g.p.evaluate("() => NL2Game.v('Message_Active')"): break
    await g.shot('gr_crem')
    for _ in range(3):
        if await g.layout() == 'MainMenu': break
        await g.click(300, 1220, 4)   # «Меню»
    print('layout', await g.layout(), 'Deathes', await g.p.evaluate("() => NL2Game.v('Deathes')"))
    await asyncio.sleep(2.5)
    print('home prompts', await g.p.evaluate("() => window.__home||0"), await g.p.evaluate("() => localStorage.getItem('nl2_home')"))
    print('dbg', await g.p.evaluate("() => ({mark:window.__mark, lay:window.__lay, ma:NL2Game.v('Message_Active'), ask:window.__nl2Asking, ads:window.NL2Ads&&window.NL2Ads.showing, inTg:NL2Telegram.inTelegram, f:typeof Telegram.WebApp.addToHomeScreen})"))
    print('errors', console_errors(g)[:5])
    await g.br.close(); await g.pw.stop()
asyncio.run(main())
