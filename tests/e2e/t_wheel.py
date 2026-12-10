import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys
sys.path.insert(0,HERE)
import nl2; nl2.BASE='http://127.0.0.1:8767/'; from nl2 import *
from playwright.async_api import async_playwright
from PIL import Image, ImageChops
async def main():
    pw = await async_playwright().start(); br = await pw.chromium.launch(); p = await (await br.new_context(viewport={'width':720,'height':1280})).new_page()
    await p.goto(nl2.BASE + 'test_tg.html'); g = Game(p); await asyncio.sleep(8); await g.hook()
    await g.click(*RU, 3); await g.click(361, 1036, 3)
    a = await g.shot('w0'); await g.drag(900, 500); b = await g.shot('w1_realdrag')
    print('real drag diff', ImageChops.difference(Image.open(a).convert('RGB'), Image.open(b).convert('RGB')).getbbox())
    await p.evaluate("() => NL2UI.drag(360, 500, 400)"); await asyncio.sleep(1.5); c = await g.shot('w2_synthdrag')
    print('synthetic drag diff', ImageChops.difference(Image.open(b).convert('RGB'), Image.open(c).convert('RGB')).getbbox())
    await br.close(); await pw.stop()
asyncio.run(main())
