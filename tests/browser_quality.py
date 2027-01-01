"""Deterministic browser integration tests. All provider requests intercepted."""
import datetime as dt
import json
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from live_health import sync_playwright,serve

T=dt.datetime(2026,8,20,12,tzinfo=dt.timezone.utc)
# Every kind of old link and where it must lead
MOVED={
    '/hub.html':'/',
    '/hub.html#live':'/live/',
    '/hub.html#pulse-card':'/live/',
    '/hub.html?topic=glof#catalogue':'/?topic=glof#catalogue',
    '/hub.html?topic=flood&access=api#catalogue':'/?topic=flood&access=api#catalogue',
    '/hub.html?compare=era5-land,chirps#catalogue':'/?compare=era5-land,chirps#catalogue',
    '/hub.html?topic=drought':'/?topic=drought#catalogue',
    '/hub.html#era5-land':'/#era5-land',
    '/hub.html#catalogue&q=rainfall':'/#catalogue&q=rainfall',
    '/hub.html#cite':'/#cite',
    '/hub.html#suggest':'/guide.html#suggest',
    '/hub.html#roadmap':'/',
    '/hazcade-methods.html':'/hazcade-methods.html',
    '/hazcade-methods.html#freshness':'/hazcade-methods.html#freshness',
    '/hazcade-methods.html#river-model':'/hazcade-methods.html#outlook',
}
def iso(offset=0):
    return (T+dt.timedelta(minutes=offset)).isoformat()

def test(browser,width,origin):
    page=browser.new_page(viewport=dict(width=width,height=880),timezone_id='America/New_York')
    page.set_default_timeout(9000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    def respond(route):
        u=route.request.url
        if u.startswith(origin):
            return route.abort() if 'analytics.js' in u else route.continue_()
        if u.startswith('https://hazcade.org/') and route.request.resource_type=='document':
            return route.fulfill(body='<title>Hazcade</title>',content_type='text/html')
        if 'workers.dev/himalaya' in u:
            return route.fulfill(json=dict(fetched=iso(),alerts=[],failed=['Ladakh']),headers={'Access-Control-Allow-Origin':'*'})
        return route.abort()
    page.route('**/*',respond)
    page.clock.install(time=T)
    for old,new in MOVED.items():
        page.goto('about:blank')
        page.goto(origin+old,wait_until='commit')
        page.wait_for_url('https://hazcade.org/**')
        assert page.url=='https://hazcade.org'+new,(old,page.url)
    def state(k,v):
        page.wait_for_selector(f'.ss tr[data-source="{k}"][data-state="{v}"]',state='attached')
    page.goto(origin+'/himalaya.html',wait_until='domcontentloaded')
    state('sachet','partial')
    page.clock.fast_forward(70*60000)
    state('sachet','stale')
    assert page.inner_text('#n-alerts')=='–'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    assert not errors,errors
    page.close()
    print('PASS',width,'old Hazcade links, alert expiry')

if __name__=='__main__':
    server,origin=serve()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        for width in (1280,390):
            test(browser,width,origin)
        browser.close()
    server.shutdown()
