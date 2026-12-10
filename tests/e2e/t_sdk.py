# MON-01/CODE-04: Mini App открыт из Telegram (tgWebAppData в адресе), telegram.org/AdsGram/PostHog недоступны.
# Хост не локальный (game.example → 127.0.0.1), env.js — как в боевой версии.
import asyncio, sys
from playwright.async_api import async_playwright
PROD_ENV = "window.NL2_ENV='production'; window.NL2_ADSGRAM_BLOCK_ID='57145'; window.NL2_ADS_TEST_STUB=false;"
async def run(label, hash_, env=PROD_ENV):
    pw = await async_playwright().start()
    br = await pw.chromium.launch(args=['--host-resolver-rules=MAP game.example 127.0.0.1:8767'])
    ctx = await br.new_context(viewport={'width':720,'height':1280})
    blocked = []
    async def block(route): blocked.append(route.request.url.split('/')[2]); await route.abort()
    for pat in ['**/telegram.org/**', '**/sad.adsgram.ai/**', '**/eu.i.posthog.com/**']: await ctx.route(pat, block)
    await ctx.route('**/env.js*', lambda r: r.fulfill(body=env, content_type='application/javascript'))
    p = await ctx.new_page(); logs = []
    p.on('console', lambda m: logs.append(m.text)); p.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    await p.goto('http://game.example/index.html' + hash_)
    await p.wait_for_function("() => window.__nl2GameStarted === true", timeout=90000)
    await asyncio.sleep(6)
    r = await p.evaluate("""async () => ({ inTelegram: NL2Telegram.inTelegram, hinted: NL2Telegram.hinted, devHost: NL2Telegram.devHost,
        analytics: NL2Analytics.enabled, cloud: NL2Cloud.supported,
        rewarded: NL2Ads.showRewarded ? await NL2Ads.showRewarded('video') : 'n/a', outcome: NL2Ads.lastOutcome })""")
    print(f'[{label}]', r); print('   blocked hosts', sorted(set(blocked)))
    print('   ', [l[:140] for l in logs if 'NL2' in l or 'PAGEERROR' in l][:6])
    await br.close(); await pw.stop()
async def main():
    H = '#tgWebAppData=query_id%3DAA%26user%3D%257B%2522id%2522%253A1%252C%2522language_code%2522%253A%2522ru%2522%257D%26auth_date%3D1%26hash%3Dx&tgWebAppVersion=8.0&tgWebAppPlatform=android'
    await run('from telegram, telegram.org blocked', H)
    await run('plain browser, no telegram', '')
asyncio.run(main())
