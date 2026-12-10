"""Два бага из ревью кода (11.12.2026).

meta  — в облаке повреждённая nl2_meta: игра не блокирует выгрузку, не показывает «Сохранение не загрузилось»,
        следующая выгрузка записывает исправную мету.
aid   — облако не ответило за 4 с на старте: аналитика не перезаписывает nl2_aid в облаке,
        а позже переходит на облачный id и отправляет $create_alias.
Запуск: python3 t_review_bugs.py [meta|aid]   (без аргумента — оба)
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import asyncio, json, sys
from common import *


async def scenario_meta():
    init = ("if (!sessionStorage.getItem('t_init')) { sessionStorage.setItem('t_init', '1');"
            " localStorage.setItem('mockcloud:nl2_meta', '{broken json'); }"
            " window.__popups = []; window.__popupAnswer = 'later';")
    g = await launch(init=init)
    await asyncio.sleep(6)
    meta_before = await g.p.evaluate("() => localStorage.getItem('mockcloud:nl2_meta')")
    popups = await g.p.evaluate("() => (window.__popups || []).length")
    started = await g.p.evaluate("() => !!window.__nl2GameStarted")
    await g.p.evaluate("() => NL2Cloud.push()")
    await asyncio.sleep(4)
    meta_after = await g.p.evaluate("() => localStorage.getItem('mockcloud:nl2_meta')")
    try: m = json.loads(meta_after); valid = isinstance(m, dict) and m.get('n', 0) > 0
    except Exception: valid = False
    diag = [l for l in g.logs if 'meta is invalid' in l or 'push blocked' in l or 'restore failed' in l]
    ok = started and valid and not any('push blocked' in l or 'restore failed' in l for l in diag)
    print('[meta]', 'OK' if ok else 'FAIL', '| started', started, '| retry popups', popups,
          '| before', repr(meta_before)[:30], '| after valid', valid, '| logs', diag, '| errors', console_errors(g)[:3])
    await g.br.close(); await g.pw.stop()
    return ok


async def scenario_aid():
    init = ("if (!sessionStorage.getItem('t_init')) { sessionStorage.setItem('t_init', '1');"
            " localStorage.setItem('mockcloud:nl2_aid', 'u_real_from_other_device'); }"
            " window.NL2_ANALYTICS_DRYRUN = true;"
            " window.__mockDelay = 5000;")   # облако отвечает дольше 4 с — аналитика не дождётся
    g = await launch(init=init)
    tmp = await g.p.evaluate("() => localStorage.getItem('nl2_uid')")
    tmp_flag = await g.p.evaluate("() => localStorage.getItem('nl2_uid_tmp')")
    await g.p.evaluate("() => { window.__mockDelay = 0; }")
    cloud_mid = await g.p.evaluate("() => localStorage.getItem('mockcloud:nl2_aid')")
    await asyncio.sleep(36)   # сверка через 30 с
    await g.p.evaluate("() => NL2Analytics.flush()"); await asyncio.sleep(2)
    sent = await g.p.evaluate("() => (window.__nl2Sent || []).map(e => [e.event, e.distinct_id, (e.properties||{}).alias || null])")
    alias = [e for e in sent if e[0] == '$create_alias']
    uid_after = await g.p.evaluate("() => localStorage.getItem('nl2_uid')")
    cloud_after = await g.p.evaluate("() => localStorage.getItem('mockcloud:nl2_aid')")
    ok = (cloud_mid == cloud_after == 'u_real_from_other_device' and uid_after == 'u_real_from_other_device'
          and alias and alias[0][1] == 'u_real_from_other_device' and alias[0][2] == tmp and tmp != 'u_real_from_other_device')
    print('[aid]', 'OK' if ok else 'FAIL', '| temp id', tmp, 'flag', tmp_flag, '| cloud during', cloud_mid, '| cloud after', cloud_after,
          '| uid after', uid_after, '| alias', alias, '| errors', console_errors(g)[:3])
    await g.br.close(); await g.pw.stop()
    return ok


async def main():
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    res = []
    if which in ('meta', 'all'): res.append(await scenario_meta())
    if which in ('aid', 'all'): res.append(await scenario_aid())
    sys.exit(0 if all(res) else 1)

asyncio.run(main())
