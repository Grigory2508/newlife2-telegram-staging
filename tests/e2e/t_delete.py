import os; HERE = os.path.dirname(os.path.abspath(__file__))
# CODE-19: ссылка ?startapp=delete_cloud — подтверждение, удаление облака и локальных данных; отказ — ничего не удаляется.
import asyncio, sys, json
sys.path.insert(0, HERE); sys.argv = ['x', 'none']
from t_p0_cloud import *
async def run(answer):
    st = json.load(open(STATE))
    pw, br, ctx = await new_ctx(storage=st, init=f"window.__startParam = 'delete_cloud'; window.__confirmAnswer = {json.dumps(answer)};")
    g = await open_game(ctx, wait=0)
    await g.p.wait_for_function("() => window.__nl2GameStarted === true", timeout=60000); await asyncio.sleep(5); await g.hook()
    c = await cl(g)
    print(f'[delete answer={answer}] confirms', await g.p.evaluate("() => window.__confirms"), '| alerts', await g.p.evaluate("() => window.__alerts"))
    print('   cloud keys', c['keys'], '| layout', await g.layout(), '| idb', await g.p.evaluate(IDB))
    await br.close(); await pw.stop()
async def main(): await run(False); await run(True)
asyncio.run(main())
