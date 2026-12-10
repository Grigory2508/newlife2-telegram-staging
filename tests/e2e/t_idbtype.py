import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch(); p = await (await br.new_context(viewport={'width':720,'height':1280})).new_page()
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    await g.click(*RU, 3)
    print(await p.evaluate("""async () => { const db = await new Promise(ok => { const r = indexedDB.open('c3-localstorage-4bild1ewg3i'); r.onsuccess = () => ok(r.result); });
      const st = db.transaction('keyvaluepairs').objectStore('keyvaluepairs'); const ks = await new Promise(ok => { const r = st.getAllKeys(); r.onsuccess = () => ok(r.result); });
      const vs = await new Promise(ok => { const r = st.getAll(); r.onsuccess = () => ok(r.result); }); return ks.map((k, i) => [k, typeof vs[i], JSON.stringify(vs[i]).slice(0, 40)]); }"""))
    await br.close(); await pw.stop()
asyncio.run(main())
