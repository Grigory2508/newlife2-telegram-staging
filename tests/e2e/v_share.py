from common import *
async def main():
    for prod in (False, True):
        g = await launch(prod_env=prod)
        await g.p.evaluate("() => NL2OpenURL('https://play.google.com/store/apps/details?id=com.fill.textgames.newlife2')")
        await asyncio.sleep(0.5)
        print('prod' if prod else 'staging', [l for l in g.logs if 'openTelegramLink' in l or 'openLink' in l])
        ev = await g.p.evaluate("() => (window.__nl2Sent||[]).filter(e=>e.event==='share_open').length")
        await g.p.evaluate("() => NL2Analytics.flush()"); await asyncio.sleep(0.5)
        print('  share_open events', await g.p.evaluate("() => (window.__nl2Sent||[]).filter(e=>e.event==='share_open').map(e=>e.properties.source)"))
        await g.br.close(); await g.pw.stop()
asyncio.run(main())
