import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Блок 4: заставка, «Назад» Telegram/Esc, колесо мыши, подтверждение закрытия, тёмная тема, вибро.
import asyncio, sys, time
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
async def run(dark=False):
    pw = await async_playwright().start(); br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280})
    if dark: await ctx.add_init_script("window.__colorScheme = 'dark';")
    p = await ctx.new_page(); errs=[]; p.on('pageerror', lambda e: errs.append(str(e)))
    t0 = time.time(); await p.goto(nl2.BASE + 'test_tg.html')
    await p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=60000)
    print(f'[dark={dark}] splash gone after {time.time()-t0:.1f}s')
    g = Game(p); await g.hook()
    print('   layout', await g.layout(), '| closingConfirm', await p.evaluate("() => window.__closingConfirm"))
    if dark:
        print('   UIStyle in IDB', await p.evaluate("""async () => { const db = await new Promise(ok => { const r = indexedDB.open('c3-localstorage-4bild1ewg3i'); r.onsuccess = () => ok(r.result); });
          const st = db.transaction('keyvaluepairs').objectStore('keyvaluepairs'); return await new Promise(ok => { const r = st.get('UIStyle'); r.onsuccess = () => ok(r.result); }); }"""))
        await g.click(*RU, 3); await g.shot('dark_menu'); await br.close(); await pw.stop(); return
    await g.click(*RU, 3); await asyncio.sleep(1)
    print('   after language: closingConfirm', await p.evaluate("() => window.__closingConfirm"))
    await asyncio.sleep(5)
    print('   after push: closingConfirm', await p.evaluate("() => window.__closingConfirm"))
    await g.click(361, 1036, 3); print('   opened', await g.layout(), '| BackButton visible', await p.evaluate("() => (await0 = 0, window.Telegram.WebApp.BackButton.isVisible)") if False else '', end='')
    await asyncio.sleep(1)
    print(' BackButton', await p.evaluate("() => window.Telegram.WebApp.BackButton.isVisible"), '| findBack', await p.evaluate("() => NL2UI.findBack()"))
    await g.shot('ach_before_wheel')
    for _ in range(4): await p.mouse.move(360, 700); await p.mouse.wheel(0, 300); await asyncio.sleep(0.4)
    await asyncio.sleep(1); await g.shot('ach_after_wheel'); print('   layout after wheel', await g.layout())
    await p.evaluate("() => window.Telegram.WebApp.BackButton._cb()"); await asyncio.sleep(2)
    print('   after Telegram Back:', await g.layout(), '| BackButton', await p.evaluate("() => window.Telegram.WebApp.BackButton.isVisible"))
    await g.click(361, 1036, 3); await p.keyboard.press('Escape'); await asyncio.sleep(2)
    print('   after Esc:', await g.layout())
    print('   haptics', await p.evaluate("() => [window.__hap || 0, window.__hapN || []]"), '| errors', errs[:3])
    await br.close(); await pw.stop()
async def main(): await run(False); await run(True)
asyncio.run(main())
