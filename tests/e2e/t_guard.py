import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
PUT = """async () => { const db = await new Promise(ok => { const r = indexedDB.open('c3-localstorage-4bild1ewg3i'); r.onsuccess = () => ok(r.result); });
  const tx = db.transaction('keyvaluepairs', 'readwrite'); tx.objectStore('keyvaluepairs').put(5, 'TestKey'); await new Promise(ok => tx.oncomplete = ok); db.close(); return window.__closingConfirm; }"""
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch(); p = await (await br.new_context(viewport={'width':720,'height':1280})).new_page()
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    print('right after write:', await p.evaluate(PUT)); await asyncio.sleep(6)
    print('after push:', await p.evaluate("() => window.__closingConfirm"))
    await br.close(); await pw.stop()
asyncio.run(main())
