import os; HERE = os.path.dirname(os.path.abspath(__file__))
# CODE-13: во время игры в облаке появилась копия новее → вопрос; «нет» — свой прогресс уходит в облако, «да» — загрузка и перезагрузка.
import asyncio, sys, json
sys.path.insert(0, HERE); sys.argv = ['x', 'none']
from t_p0_cloud import *
BUMP = "() => { const k = 'mockcloud:nl2_meta'; const m = JSON.parse(localStorage.getItem(k)); m.gen += 5; m.ts = Date.now(); localStorage.setItem(k, JSON.stringify(m)); return m.gen; }"
async def run(answer):
    st = json.load(open(STATE))
    pw, br, ctx, g = await boot(st, f"window.__confirmAnswer = {json.dumps(answer)};")
    await g.p.evaluate("() => window.__nl2Sent = []")
    newgen = await g.p.evaluate(BUMP)
    reloaded = False
    try:
        async with g.p.expect_navigation(timeout=8000): await g.p.evaluate("() => window.__tgEmit('activated')")
        reloaded = True
    except Exception: pass
    await asyncio.sleep(6)
    c = await cl(g)
    print(f'[newer answer={answer}] confirms', (await g.p.evaluate("() => window.__confirms || []"))[:1], '| reloaded', reloaded, '| cloud gen', c['meta']['gen'], '(bumped to', newgen, ') sync_gen', c['ls']['nl2_sync_gen'])
    await br.close(); await pw.stop()
async def main(): await run(False); await run(True)
asyncio.run(main())
