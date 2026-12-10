"""Шаг 4: контракт с игрой, «Назад» по типу объекта, модуль текстов.
  contract — самопроверка проходит на этой сборке; испорченный контракт даёт hooks_mismatch;
  back     — «Назад» Telegram и Esc работают по Button_Back, даже если надпись на кнопке заменить; на итогах «Назад» нет;
  lang     — язык: Telegram до выбора, потом выбор в игре; выбор помнится до следующего запуска (заставка, окна облака).
Запуск: python3 t_contract.py [contract|back|lang]  (без аргумента — всё)
"""
import os; HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0, HERE)
from common import *

RES = []
def check(name, ok, info=''):
    RES.append(ok); print(('OK   ' if ok else 'FAIL ') + name, info)

EN = (361, 932)
EVENTS = "() => (window.__nl2Sent||[]).map(e => [e.event, e.properties.missing || null])"

async def play_to_game(g, lang=RU):
    await g.click(*lang, 3); await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)

async def die(g):
    for i in range(16):
        if await g.layout() == 'Result': break
        await g.setvar(SID['health'], -5); await g.click(*YEAR, 4)
        tx = ' '.join(await texts(g))
        if 'умирать' in tx or 'Смерть' in tx or 'умереть' in tx or 'die' in tx or 'Death' in tx: await g.click(361, 765, 3); await g.click(*OK, 4)
        else: await g.click(361, 802, 2)
    await asyncio.sleep(1.5)
    for _ in range(5):
        if not await g.p.evaluate("() => NL2Game.v('Message_Active')"): break
        await g.click(361, 765, 2)
    return await g.layout() == 'Result'

async def t_contract():
    g = await launch(); await asyncio.sleep(2)
    c = await g.p.evaluate("() => NL2Game.contract")
    check('contract ok on this build', bool(c and c['ok']), c)
    ev = [e for e in await g.p.evaluate(EVENTS) if e[0] == 'hooks_mismatch']
    check('no hooks_mismatch sent', not ev, ev)
    await g.br.close(); await g.pw.stop()
    # испорченный контракт: несуществующие тип, SID и экран
    g = await launch(wait_splash=False)
    async def h(route):
        r = await route.fetch(); body = await r.text()
        body = body.replace("back: 'Button_Back'", "back: 'Button_Nope'").replace("Lucky: 731617275505880", "Lucky: 1").replace("result: 'Result'", "result: 'Nowhere'")
        await route.fulfill(response=r, body=body)
    await g.ctx.route('**/game-contract.js*', h)
    await g.p.reload(); await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000); await g.hook(); await asyncio.sleep(2)
    c = await g.p.evaluate("() => NL2Game.contract")
    miss = set((c or {}).get('missing') or [])
    check('broken contract detected', bool(c) and not c['ok'] and {'type:back', 'var:Lucky', 'layout:Nowhere'} <= miss, c)
    ev = [e for e in await g.p.evaluate(EVENTS) if e[0] == 'hooks_mismatch']
    check('hooks_mismatch sent with missing list', bool(ev) and 'type:back' in (ev[0][1] or []), ev)
    await g.br.close(); await g.pw.stop()

async def t_back():
    g = await launch()
    await g.click(*RU, 3); await g.click(361, 1036, 3)
    lay = await g.layout()
    vis = await g.p.evaluate("() => window.Telegram.WebApp.BackButton.isVisible")
    check('Achievements: Telegram Back shown', lay == 'Achievements' and vis, (lay, vis))
    # надпись на кнопке меняем — «Назад» должен работать по спрайту
    n = await g.p.evaluate("""() => { let n = 0; for (const ot of window.__rt.GetAllObjectClasses()) for (const i of ot.GetInstances()) {
        const s = i.GetSdkInstance(); if (s && typeof s._text === 'string' && /^\\s*(назад|back)\\s*$/i.test(s._text)) { s._text = 'Вернуться'; n++; } } return n; }""")
    await asyncio.sleep(0.6)
    fb = await g.p.evaluate("() => NL2UI.findBack()")
    check('findBack works with renamed label', n > 0 and fb is not None, (n, fb))
    await g.p.evaluate("() => window.Telegram.WebApp.BackButton._cb()"); await asyncio.sleep(2)
    check('Telegram Back returns to menu', await g.layout() == 'MainMenu', await g.layout())
    await g.click(361, 1036, 3); await g.p.keyboard.press('Escape'); await asyncio.sleep(2)
    check('Esc returns to menu', await g.layout() == 'MainMenu', await g.layout())
    await g.click(*START, 2); await g.click(*MALE, 2); await g.click(*NAME1, 3)
    await g.click(*TUT_X, 2); await g.click(*OK, 2); await g.click(*LIVE12, 4)
    await g.click(*GIFT3, 3); await g.click(*OK, 2); await g.click(*TUT_X, 2); await g.click(*OK, 2)
    vis = await g.p.evaluate("() => window.Telegram.WebApp.BackButton.isVisible")
    check('Game screen: no Telegram Back', await g.layout() == 'Game' and not vis, (await g.layout(), vis))
    if await die(g):
        await asyncio.sleep(1)
        st = await g.p.evaluate("""() => { const b = document.getElementById('nl2Share'); const s = NL2Game.visible('statsButton')[0];
            return { back: NL2UI.findBack(), tgBack: window.Telegram.WebApp.BackButton.isVisible, btn: b && b.style.display, text: b && b.textContent,
                     bottom: b && b.getBoundingClientRect().bottom, statsTop: s && s.top, epi: NL2Growth.epitaph().slice(0, 30) }; }""")
        check('Result: no Back («На кладбище» is not Back)', st['back'] is None and not st['tgBack'], st)
        check('Result: share button above Stats', st['btn'] == 'block' and st['text'] == 'Поделиться жизнью' and st['bottom'] < st['statsTop'] and st['epi'].startswith('Прожито лет'), st)
        await g.shot('contract_result')
    else:
        check('reached Result', False, await g.layout())
    errs = console_errors(g); check('no console errors', not errs, errs[:3])
    await g.br.close(); await g.pw.stop()

async def t_lang():
    # надпись заставки запоминаем в момент показа: под нагрузкой игра грузится быстрее, чем тест успевает её прочитать
    SPLASH = "document.addEventListener('DOMContentLoaded', () => { const t = document.getElementById('nl2WaitText'); window.__splash = t && t.textContent; });"
    L = "() => [NL2I18n.lang(), localStorage.getItem('nl2_lang'), window.__splash || null]"
    # язык Telegram до выбора в игре
    for code, want in [('ru', 'ru'), ('uk', 'ru'), ('', 'ru'), ('de', 'en'), ('en-US', 'en')]:
        g = await launch(init="window.__tgLang = %s;" % json.dumps(code) + SPLASH, wait_splash=False)
        await asyncio.sleep(1.5)
        r = await g.p.evaluate(L)
        check('telegram %r → %s (splash)' % (code, want), r[0] == want and r[2] == ('Загрузка…' if want == 'ru' else 'Loading…'), r)
        await g.br.close(); await g.pw.stop()
    # Telegram на русском, в игре выбран английский: дальше всё на английском, и после перезапуска тоже
    g = await launch(init=SPLASH)
    await play_to_game(g, EN)
    r = await g.p.evaluate(L)
    check('game EN chosen → en, remembered', r[0] == 'en' and r[1] == 'en', r)
    share = await g.p.evaluate("() => decodeURIComponent(NL2ShareLink('x'))")
    check('share text in English', 'Live a whole new life' in share, share[-80:])
    await asyncio.sleep(4)
    await g.p.reload(); await asyncio.sleep(0.8)
    r = await g.p.evaluate(L)
    check('after reload: splash in English before game loads', r[2] == 'Loading…' and r[0] == 'en', r)
    await g.p.wait_for_function("() => !document.getElementById('nl2Wait')", timeout=70000); await g.hook()
    alerts = await g.p.evaluate("async () => { const ok = await NL2I18n.t('delete_done'); return ok; }")
    check('cloud texts follow game language', alerts == 'Game data deleted.', alerts)
    await g.br.close(); await g.pw.stop()

async def main():
    which = sys.argv[1:] or ['contract', 'back', 'lang']
    if 'contract' in which: await t_contract()
    if 'back' in which: await t_back()
    if 'lang' in which: await t_lang()
    print('RESULT:', 'OK' if all(RES) else 'FAIL', '(%d/%d)' % (sum(RES), len(RES)))

asyncio.run(main())
