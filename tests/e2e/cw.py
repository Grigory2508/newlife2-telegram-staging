import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, sys, json, time
sys.path.insert(0, HERE)
import nl2
nl2.BASE = 'http://127.0.0.1:8767/'
from nl2 import *
from playwright.async_api import async_playwright

IDB = """async () => {
  const out = {};
  for (const name of ['c3-localstorage-4bild1ewg3i', 'c3-savegames-4bild1ewg3i']) {
    const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    if (!db.objectStoreNames.contains('keyvaluepairs')) { out[name] = null; db.close(); continue; }
    const st = db.transaction('keyvaluepairs').objectStore('keyvaluepairs');
    const keys = await new Promise(ok => { const r = st.getAllKeys(); r.onsuccess = () => ok(r.result); });
    const vals = await new Promise(ok => { const r = st.getAll(); r.onsuccess = () => ok(r.result); });
    const sizes = {}; keys.forEach((k, i) => { const v = vals[i]; sizes[k] = typeof v === 'string' ? v.length : JSON.stringify(v).length; });
    out[name] = sizes; db.close();
  }
  return out;
}"""
CLOUD = """() => { const P = 'mockcloud:'; let n = 0, chars = 0, keys = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(P)) { n++; chars += localStorage.getItem(k).length; keys.push(k.slice(P.length)); } }
  const meta = localStorage.getItem(P + 'nl2_meta');
  const ls = {}; for (const k of ['nl2_sync_ts','nl2_dirty_ts','nl2_sync_gen','nl2_sync_hash','nl2_push_started']) ls[k] = localStorage.getItem(k);
  return { keys: n, chars, meta: meta && JSON.parse(meta), ls, slots: keys.reduce((a, k) => { const m = /^nl2_([abc])\\d+$/.exec(k); if (m) a[m[1]] = (a[m[1]] || 0) + 1; return a; }, {}) }; }"""
SENT = "() => (window.__nl2Sent || []).map(e => [e.event, JSON.stringify(e.properties).length > 0 ? Object.fromEntries(Object.entries(e.properties).filter(([k]) => !['$lib','app_version','in_telegram','tg_platform','tg_version','tg_lang','$process_person_profile'].includes(k))) : {}])"

async def new_ctx(storage=None, init=None, br=None, pw=None):
    if pw is None: pw = await async_playwright().start()
    if br is None: br = await pw.chromium.launch()
    ctx = await br.new_context(viewport={'width': 720, 'height': 1280}, storage_state=storage)
    if init: await ctx.add_init_script(init)
    return pw, br, ctx

async def open_game(ctx, url='test_tg.html', wait=4):
    page = await ctx.new_page(); logs = []
    page.on('console', lambda m: logs.append(f'{time.strftime("%H:%M:%S")} {m.type}: {m.text}'))
    page.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
    await page.goto(nl2.BASE + url)
    g = Game(page); g.logs = logs; g.ctx = ctx
    await asyncio.sleep(wait)
    return g

async def new_life_first(g, lang='ru'):
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)

async def wait_layout(g, names, t=60):
    t0 = time.time()
    while time.time() - t0 < t:
        try:
            l = await g.layout()
            if l in names: return l
        except Exception: pass
        await asyncio.sleep(0.3)
    return await g.layout()

def cloud_size_info(c):
    return f"keys={c['keys']} chars={c['chars']} slots={c['slots']} meta={c['meta']}"
