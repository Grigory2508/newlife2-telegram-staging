import os; HERE = os.path.dirname(os.path.abspath(__file__))
# Волна 1, P0: защита облачного сохранения (staging)
import sys, json, asyncio, copy
sys.path.insert(0, HERE)
from cw import *
import nl2
nl2.BASE = 'http://127.0.0.1:8767/'
STATE0 = os.path.join(HERE,'fixtures','state_life1.json')
STATE = os.path.join(HERE,'shots','state_life1_8767.json')
_s = open(STATE0).read().replace('127.0.0.1:8766', '127.0.0.1:8767'); open(STATE, 'w').write(_s)
def cloud_only(path):
    """Состояние «новое устройство»: оставляем только облако (mockcloud:), без локальных баз."""
    st = json.load(open(path))
    for o in st['origins']:
        o['localStorage'] = [kv for kv in o['localStorage'] if kv['name'].startswith('mockcloud:')]
        o.pop('indexedDB', None)
    return st

def meta_of(st):
    for o in st['origins']:
        for kv in o['localStorage']:
            if kv['name'] == 'mockcloud:nl2_meta': return json.loads(kv['value'])

async def boot(st, init='', popup=None):
    if popup is not None: init += f"window.__popupAnswer = {json.dumps(popup)};"
    pw, br, ctx = await new_ctx(storage=st, init=init)
    g = await open_game(ctx, wait=0)
    await g.p.wait_for_function("() => window.__nl2GameStarted === true", timeout=60000)
    await asyncio.sleep(4); await g.hook()
    return pw, br, ctx, g

async def play_a_bit(g):
    await g.click(*RU, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await asyncio.sleep(8)

def cl(g): return g.p.evaluate(CLOUD)
def ev(g): return g.p.evaluate(SENT)
def cev(e): return [x for x in e if x[0].startswith('cloud')]

async def t_nodecomp():
    st = cloud_only(STATE); m0 = meta_of(st)
    pw, br, ctx, g = await boot(st, "delete window.DecompressionStream; delete window.CompressionStream;")
    print('[no_decompression] layout', await g.layout(), '| cloud gen', m0['gen'], '| events', cev(await ev(g)))
    print('   logs', [x for x in g.logs if 'NL2Cloud' in x][:3])
    await g.shot('p0_nodecomp'); await br.close(); await pw.stop()

async def t_missing(popup):
    st = cloud_only(STATE); m0 = meta_of(st)
    for o in st['origins']:
        o['localStorage'] = [kv for kv in o['localStorage'] if kv['name'] != f"mockcloud:nl2_{m0['slot']}3"]
    pw, br, ctx, g = await boot(st, popup=popup)
    pops = await g.p.evaluate("() => (window.__popups||[]).map(p => p.title)")
    print(f'[missing_chunk popup={popup}] popups', pops, '| layout', await g.layout())
    await play_a_bit(g)
    c = await cl(g)
    print('   cloud after new game: gen', c['meta']['gen'], 'len', c['meta']['len'], '(was', m0['gen'], m0['len'], ')', 'slots', c['slots'])
    print('   events', cev(await ev(g)))
    await g.shot(f'p0_missing_{popup}')
    # «сеть вернулась»: часть снова на месте → разворачивание окна → восстановление и перезагрузка
    orig = [kv for kv in json.load(open(STATE))['origins'][0]['localStorage'] if kv['name'] == f"mockcloud:nl2_{m0['slot']}3"][0]
    await g.p.evaluate("([k,v]) => localStorage.setItem(k,v)", [orig['name'], orig['value']])
    g.logs.clear()
    try:
        async with g.p.expect_navigation(timeout=30000): await g.p.evaluate("() => window.__tgEmit('activated')")
        print('   after fix: page reloaded')
    except Exception as e: print('   after fix: no reload', e)
    await g.p.wait_for_function("() => window.__nl2GameStarted === true", timeout=60000); await asyncio.sleep(5); await g.hook()
    c = await cl(g)
    print('   after reload layout', await g.layout(), '| sync_gen', c['ls']['nl2_sync_gen'], '| cloud gen', c['meta']['gen'])
    print('   logs', [x for x in g.logs if 'NL2Cloud' in x][:4])
    await g.shot(f'p0_missing_{popup}_recovered'); await br.close(); await pw.stop()

async def t_empty_local():
    st = json.load(open(STATE)); m0 = meta_of(st)
    for o in st['origins']: o.pop('indexedDB', None)   # базы очищены, отметки nl2_* в localStorage остались
    ls = {kv['name']: kv['value'] for kv in st['origins'][0]['localStorage'] if kv['name'].startswith('nl2_')}
    pw, br, ctx, g = await boot(st)
    print('[empty_local] marks', {k: ls.get(k) for k in ['nl2_sync_gen']}, '| cloud gen', m0['gen'], '| layout', await g.layout())
    print('   events', cev(await ev(g)))
    await g.shot('p0_empty_local'); await br.close(); await pw.stop()

async def t_timeout():
    st = cloud_only(STATE)
    init = "window.__hang = true; const _i = setInterval(() => { const cs = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.CloudStorage; if (cs && !cs.__h) { cs.__h = 1; const g = cs.getItem; cs.getItem = (k, cb) => window.__hang ? 0 : g(k, cb); clearInterval(_i); } }, 0);"
    pw, br, ctx = await new_ctx(storage=st)
    # подменяем getItem до cloudsave.js: перехватываем в самом скрипте страницы
    await ctx.route('**/test_tg.html', lambda r: r.continue_())
    page = await ctx.new_page(); logs = []
    page.on('console', lambda m: logs.append(m.text))
    await page.add_init_script("Object.defineProperty(window, 'Telegram', { configurable: true, set(v) { if (v && v.WebApp) { const g = v.WebApp.CloudStorage.getItem; v.WebApp.CloudStorage.getItem = (k, cb) => window.__hang ? 0 : g(k, cb); } Object.defineProperty(window, 'Telegram', { value: v, writable: true, configurable: true }); } }); window.__hang = true;")
    await page.add_init_script("window.__popupAnswer = \"later\";"); t0 = time.time(); await page.goto(nl2.BASE + 'test_tg.html')
    await page.wait_for_function("() => window.__nl2GameStarted === true", timeout=60000)
    print(f'[timeout] game started after {time.time()-t0:.1f}s')
    await asyncio.sleep(4)
    e = await page.evaluate(SENT)
    print('   events', cev(e)); print('   logs', [x for x in logs if 'NL2Cloud' in x][:4])
    await br.close(); await pw.stop()

async def main():
    which = sys.argv[1:] or ['nodecomp', 'later', 'retry', 'empty', 'timeout']
    if 'nodecomp' in which: await t_nodecomp()
    if 'later' in which: await t_missing('later')
    if 'retry' in which: await t_missing('retry')
    if 'empty' in which: await t_empty_local()
    if 'timeout' in which: await t_timeout()
if sys.argv[1:] != ["normal"]: asyncio.run(main())

async def t_normal():
    # обычная сессия: свои данные и облако совпадают → игра → выгрузка проходит, gen растёт; второе устройство получает копию
    st = json.load(open(STATE)); m0 = meta_of(st)
    pw, br, ctx, g = await boot(st)
    l = await g.layout()
    await g.shot('normal_before'); await g.click(*YEAR, 3); await g.shot('normal_after_year'); await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*YEAR, 3); await g.click(*GIFT3, 2); await g.click(*OK, 2); await asyncio.sleep(8); await g.shot('normal_end')
    c = await cl(g)
    print('   logs', [x for x in g.logs if 'NL2Cloud' in x]); print('   age', await g.vars(SID['age']))
    print('[normal] layout', l, '| cloud gen', m0['gen'], '->', c['meta']['gen'], '| events', [e[0] for e in cev(await ev(g))])
    cloud = {k: v for k, v in (await g.p.evaluate("() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('mockcloud:')).map(k => [k, localStorage.getItem(k)]))")).items()}
    await br.close(); await pw.stop()
    st2 = {'cookies': [], 'origins': [{'origin': 'http://127.0.0.1:8767', 'localStorage': [{'name': k, 'value': v} for k, v in cloud.items()]}]}
    pw, br, ctx, g = await boot(st2)
    print('   device 2: layout', await g.layout(), '| events', [e[0] for e in cev(await ev(g))])
    await br.close(); await pw.stop()

if __name__ == '__main__' and sys.argv[1:] == ['normal']: asyncio.run(t_normal())
