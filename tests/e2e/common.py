import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys, os, re, json, time
sys.path.insert(0,HERE)
os.environ['NL2_SHOTS']=os.path.join(HERE,'shots')
import nl2
nl2.BASE='http://127.0.0.1:8767/'
nl2.OUT=os.path.join(HERE,'shots')
from nl2 import *
from playwright.async_api import async_playwright

PROD_ENV = "window.NL2_ENV='production';window.NL2_ADSGRAM_BLOCK_ID='57145';window.NL2_ADS_TEST_STUB=false;"
CYR = re.compile('[А-Яа-яЁё]')
BAD = re.compile(r'(undefined|NaN|\bnull\b|\[object|_EN\b|_RU\b|%s|\{\d\})')

async def launch(init=None, storage=None, prod_env=False, url='test_tg.html', br=None, pw=None, wait_splash=True):
    if pw is None: pw = await async_playwright().start()
    if br is None: br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width':720,'height':1280}, storage_state=storage)
    if init: await ctx.add_init_script(init)
    if prod_env:
        async def h(route): await route.fulfill(status=200, content_type='application/javascript', body=PROD_ENV)
        await ctx.route('**/env.js*', h)
    p = await ctx.new_page()
    logs=[]; errs=[]
    p.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
    p.on('pageerror', lambda e: errs.append(f'PAGEERROR: {e}'))
    await p.goto(nl2.BASE + url)
    if wait_splash:
        try: await p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000)
        except Exception as e: errs.append('splash not gone: %s' % e)
    g = Game(p); g.logs=logs; g.errs=errs; g.ctx=ctx; g.br=br; g.pw=pw
    await g.hook()
    return g

def console_errors(g):
    return [l for l in g.logs if l.startswith('error') and 'ERR_TUNNEL' not in l and 'net::' not in l and 'BLOCK_ID' not in l] + g.errs

async def texts(g):
    try: return await g.text_objects()
    except Exception as e: return ['<texts failed %s>' % e]

async def age(g): return (await g.vars(SID['age']))[0]

async def _safe_layout(self):
    for _ in range(20):
        try:
            return await self.p.evaluate("() => { const l = window.__rt && window.__rt.GetMainRunningLayout(); return l ? l.GetName() : null; }")
        except Exception: await asyncio.sleep(0.3)
    return None
Game.layout = _safe_layout
