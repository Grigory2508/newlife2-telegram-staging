import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Помощник для прогона New Life 2 в headless Chromium.
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:8767/'
import os
OUT = os.environ.get('NL2_SHOTS', os.path.join(HERE,'shots'))
os.makedirs(OUT, exist_ok=True)

HOOK = """async () => {
  if (window.__rt) return true;
  const R = self.C3 && self.C3.Runtime; if (!R) return false;
  const o = R.prototype.Tick;
  R.prototype.Tick = function (...a) { if (!window.__rt) window.__rt = this; return o.apply(this, a); };
  await new Promise(r => setTimeout(r, 300)); R.prototype.Tick = o; return !!window.__rt;
}"""

class Game:
    def __init__(self, page): self.p = page; self.n = 0
    async def hook(self):
        for _ in range(50):
            if await self.p.evaluate(HOOK): return
            await asyncio.sleep(0.3)
        raise RuntimeError('no runtime')
    async def layout(self):
        return await self.p.evaluate("() => window.__rt ? window.__rt.GetMainRunningLayout().GetName() : null")
    async def vars(self, *sids):
        return await self.p.evaluate("(s) => { const v = window.__rt.GetEventSheetManager()._SaveVarsToJson(); return s.map(k => v[k]); }", list(sids))
    async def setvar(self, sid, val):
        await self.p.evaluate("([k, x]) => { const e = window.__rt.GetEventSheetManager(); const v = e._SaveVarsToJson(); v[k] = x; e._LoadVarsFromJson(v); }", [sid, val])
    async def click(self, x, y, wait=1.2):
        await self.p.mouse.click(x, y); await asyncio.sleep(wait)
    async def drag(self, y0, y1, x=360):
        await self.p.mouse.move(x, y0); await self.p.mouse.down()
        for i in range(1, 11): await self.p.mouse.move(x, y0 + (y1 - y0) * i / 10); await asyncio.sleep(0.03)
        await self.p.mouse.up(); await asyncio.sleep(0.8)
    async def shot(self, name):
        self.n += 1; path = f'{OUT}/{self.n:02d}_{name}.png'
        await self.p.screenshot(path=path); return path
    async def text_objects(self):
        # все видимые тексты на текущем макете (Text/Sprite Font) — для проверки, что на экране
        return await self.p.evaluate("""() => {
          const rt = window.__rt, out = [];
          for (const ot of rt.GetAllObjectClasses ? rt.GetAllObjectClasses() : []) {
            for (const inst of ot.GetInstances ? ot.GetInstances() : []) {
              const s = inst.GetSdkInstance && inst.GetSdkInstance();
              const t = s && (s._text !== undefined ? s._text : (s.GetText ? s.GetText() : undefined));
              const wi = inst.GetWorldInfo && inst.GetWorldInfo();
              if (typeof t === 'string' && t.trim() && wi && wi.IsVisible()) out.push(t);
            }
          }
          return out;
        }""")

async def start(url='test_tg.html', storage=None):
    pw = await async_playwright().start()
    br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width': 720, 'height': 1280}, storage_state=storage)
    page = await ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
    page.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
    await page.goto(BASE + url)
    g = Game(page); g.logs = logs; g.ctx = ctx; g.br = br; g.pw = pw
    await asyncio.sleep(4); await g.hook()
    return g

# Координаты в игре 720x1280
RU = (361, 1046); START = (361, 560); MALE = (527, 599); NAME1 = (361, 298)
TUT_X = (630, 110); OK = (361, 720); LIVE12 = (361, 1219); GIFT3 = (361, 803); YEAR = (361, 1087)
NOTHING = (361, 801); EMO = (401, 1219); TRAVEL = (361, 1079); CITY = (361, 648); CITY1 = (361, 298)
HOTEL = (361, 746); STAR3 = (361, 622); DAYS = (361, 948); DAYS7 = (361, 672); GO = (361, 1083); HOME = (361, 1212)
SID = dict(age='360913256500691', money='126620321736509', health='846075236707753', msg='968439284946841', travelsex='608562069273600')
