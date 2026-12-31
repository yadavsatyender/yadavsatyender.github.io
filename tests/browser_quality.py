"""Deterministic browser integration tests. All provider requests intercepted."""
import datetime as dt
import json
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from live_health import sync_playwright,serve

T=dt.datetime(2026,8,20,12,tzinfo=dt.timezone.utc)
def iso(offset=0):
    return (T+dt.timedelta(minutes=offset)).isoformat()

def test(browser,width,origin):
    page=browser.new_page(viewport=dict(width=width,height=880),timezone_id='America/New_York')
    page.set_default_timeout(9000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    mode=['down']
    calls=[]
    def respond(route):
        u=route.request.url
        calls.append(u)
        if u.startswith(origin):
            return route.abort() if 'analytics.js' in u else route.continue_()
        if route.request.resource_type!='fetch' or mode[0]=='down':
            return route.abort()
        obj={}
        if 'earthquake.usgs.gov' in u:
            if mode[0]=='invalid':
                obj={'error':'malformed'}
            else:
                generated=T+dt.timedelta(minutes=(-50 if mode[0]=='stale' else 12))
                obj=dict(type='FeatureCollection',features=[],metadata=dict(count=0,status=200,generated=int(generated.timestamp()*1000)))
        elif 'gdacs.org' in u:
            obj=dict(features=[])
        elif 'eonet' in u:
            obj=dict(events=[])
        elif 'bipad' in u or 'ifrc' in u:
            obj=dict(results=[])
        elif 'nve.no' in u:
            obj=dict(features=[],geometryType='esriGeometryPoint',spatialReference={'wkid':4326})
        elif 'mesonet' in u:
            return route.fulfill(body='VALID,LAT,LON,WFO,TYPETEXT,CITY,STATE,SOURCE,REMARK\n',headers={'Access-Control-Allow-Origin':'*'})
        elif 'workers.dev/himalaya' in u:
            obj=dict(fetched=iso(),alerts=[],failed=['Ladakh'])
        elif 'workers.dev' in u:
            return route.abort()
        return route.fulfill(json=obj,headers={'Access-Control-Allow-Origin':'*'})
    page.route('**/*',respond)
    page.clock.install(time=T)
    page.goto(origin+'/hub.html',wait_until='domcontentloaded')
    page.wait_for_selector('#pulse-msg .state-msg')
    assert 'None of the map feeds' in page.inner_text('#pulse-msg')
    assert 'zero' not in page.inner_text('#pz-sum').lower()
    mode[0]='invalid'
    def jump(n):
        page.clock.fast_forward(n*60000)
    def state(k,v):
        page.wait_for_selector(f'.ss tr[data-source="{k}"][data-state="{v}"]',state='attached')
    jump(6);state('u','invalid')
    assert 'recorded no earthquakes' not in page.inner_text('#pz-sum')
    mode[0]='ok';jump(6);state('u','empty')
    assert page.inner_text('#pulse-msg')==''
    assert page.locator('#pz-types').is_visible()
    jump(62);state('u','stale')
    assert 'recorded no earthquakes' not in page.inner_text('#pz-sum')
    assert not [u for u in calls if 'open-meteo' in u or 'workers.dev/rain' in u],calls
    assert page.locator('#live a[href="https://hazcade.org/outlook/"]').count()==1
    assert page.locator('.ds').count()>0
    assert page.locator('.ds').first.get_by_text('Access and citation checks').count()==1
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.goto(origin+'/himalaya.html',wait_until='domcontentloaded')
    state('sachet','stale')
    assert page.inner_text('#n-alerts')=='–'
    assert not errors,errors
    page.close()
    print('PASS',width,'outage, malformed, empty recovery, stale, no outlook requests, catalogue, alert expiry')

if __name__=='__main__':
    server,origin=serve()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        for width in (1280,390):
            test(browser,width,origin)
        browser.close()
    server.shutdown()
