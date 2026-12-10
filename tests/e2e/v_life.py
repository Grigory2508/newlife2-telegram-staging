import os; HERE = os.path.dirname(os.path.abspath(__file__))
from common import *
EN=(361,926)
ICONS=[45+89*i for i in range(8)]
report={'anomalies':[], 'tabs':{}, 'texts_bad':[], 'cyr_in_en':set(), 'back':[]}
async def start_life(g, lang):
    await g.click(*(EN if lang=='en' else RU), 3)
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
async def scan_texts(g, lang, where):
    ts = await texts(g)
    for t in ts:
        if BAD.search(t): report['texts_bad'].append((where, t[:120]))
        if lang=='en' and CYR.search(t): report['cyr_in_en'].add((where, t[:100]))
    return ts
async def back_check(g, where):
    vis = await g.p.evaluate("() => window.Telegram.WebApp.BackButton.isVisible")
    fb = await g.p.evaluate("() => NL2UI.findBack()")
    return vis, fb
async def visit_tabs(g, lang, tag):
    for i,x in enumerate(ICONS):
        if await g.layout()!='Game':
            b = await g.p.evaluate("() => NL2UI.findBack()")
            if b: await g.click(b['x'], b['y'], 2)
            else: await g.click(*HOME,2)
        await g.click(x, 1219, 2.0)
        lay = await g.layout(); await asyncio.sleep(0.5)
        vis, fb = await back_check(g, lay)
        await scan_texts(g, lang, f'{tag}/tab{i}/{lay}')
        path = await g.shot(f'{lang}_{tag}_tab{i}_{lay}')
        rec = {'layout': lay, 'bb_visible': vis, 'findBack': fb}
        if vis:
            await g.p.evaluate("() => window.Telegram.WebApp.BackButton._cb && window.Telegram.WebApp.BackButton._cb()")
            await asyncio.sleep(1.5)
            rec['after_back'] = await g.layout()
        report['tabs'][f'{lang}/{tag}/{i}'] = rec
        print('tab', i, rec, flush=True)
async def live_years(g, lang, target):
    stuck=0; last=await age(g)
    while last < target:
        await g.click(*YEAR, 2.5)
        a = await age(g); lay = await g.layout()
        if a == last or lay != 'Game':
            stuck += 1
            await scan_texts(g, lang, f'age{a}/{lay}/event')
            p = await g.shot(f'{lang}_age{a}_{lay}_s{stuck}')
            # try dismiss: options commonly at these points
            for pt in [(361,803),(361,720),(361,766),(361,640),(361,900)]:
                await g.click(*pt, 1.0)
                if await g.layout()=='Game' and await age(g)!=last: break
            if await g.layout()!='Game': await g.click(*HOME, 1.5)
            await g.click(45,1219,1.0)
            if stuck > 8: report['anomalies'].append(f'{lang}: stuck at age {a} layout {lay} shot {p}'); return False
        else:
            stuck = 0
        if a != last:
            await scan_texts(g, lang, f'age{a}')
            if a % 3 == 0: await g.shot(f'{lang}_age{a}')
        last = a
    return True
async def main(lang):
    g = await launch()
    await start_life(g, lang)
    print('start', await g.layout(), await age(g), flush=True)
    await visit_tabs(g, lang, 'a12')
    await g.click(45,1219,2)
    ok = await live_years(g, lang, 18); print('age', await age(g), ok, flush=True)
    await g.setvar(SID['money'], 5000000)
    await visit_tabs(g, lang, 'a18')
    await g.click(45,1219,2)
    ok = await live_years(g, lang, 30); print('age', await age(g), ok, flush=True)
    await visit_tabs(g, lang, 'a30')
    print('ERRORS', console_errors(g)[:30])
    report['cyr_in_en']=sorted(report['cyr_in_en'])
    json.dump(report, open(os.path.join(HERE,'shots',f'life_{lang}.json'),'w'), ensure_ascii=False, indent=1)
    print('anomalies', report['anomalies']); print('bad texts', report['texts_bad'][:30]); print('cyr', report['cyr_in_en'][:40])
    await g.br.close(); await g.pw.stop()
asyncio.run(main(sys.argv[1]))
