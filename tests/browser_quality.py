"""Deterministic browser integration tests. All provider requests intercepted."""
import datetime as dt
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit,parse_qs

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from live_health import sync_playwright,serve

T=dt.datetime(2026,8,20,12,tzinfo=dt.timezone.utc)
def iso(offset=0):
    return (T+dt.timedelta(minutes=offset)).isoformat()

def forecast(u):
    query=parse_qs(urlsplit(u).query)
    rain='precipitation_sum' in u
    past=int(query.get('past_days',['0'])[0])
    dates=[(T+dt.timedelta(days=i)).date().isoformat() for i in range(-past,int(query['forecast_days'][0]))]
    fields=['precipitation_sum_'+k for k in query['models'][0].split(',')] if rain else ['river_discharge']
    if 'ensemble' in query:
        fields+=['river_discharge_member%02d'%i for i in range(1,51)]
    rows=[]
    for i,(lat,lon) in enumerate(zip(query['latitude'][0].split(','),query['longitude'][0].split(','))):
        daily={'time':dates}
        units={}
        for k in fields:
            values=[0 if rain else 80+j-past for j in range(len(dates))]
            if rain and not i:
                values[1]=None
            if past:
                values[2]=None
                if i==1:
                    values[past]=None
            daily[k]=values
            units[k]='mm' if rain else 'm³/s'
        rows.append(dict(latitude=float(lat),longitude=float(lon),daily=daily,daily_units=units,
                         timezone="Asia/Kolkata" if rain else "GMT",utc_offset_seconds=19800 if rain else 0))
    return rows

def test(browser,width,origin):
    page=browser.new_page(viewport=dict(width=width,height=880),timezone_id='America/New_York')
    page.set_default_timeout(9000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    mode=['down']
    def respond(route):
        u=route.request.url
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
        elif 'meta.json' in u:
            obj=dict(last_run_initialisation_time=int(T.timestamp()-3600),last_run_availability_time=int(T.timestamp()-1500),update_interval_seconds=21600)
        elif 'open-meteo' in u:
            obj=forecast(u)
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
    jump(62);state('rain','partial')
    page.wait_for_selector('#hw .sites')
    assert 'Total withheld' in page.inner_text('#hw')
    assert '0 mm' in page.inner_text('#hw')
    assert '80 m³/s' in page.locator('#hw td.flow').first.inner_text()
    assert 'Today unavailable' in page.locator('#hw td.flow').nth(1).inner_text()
    state('u','stale')
    assert 'recorded no earthquakes' not in page.inner_text('#pz-sum')
    assert page.locator('#hw svg [d*="NaN"]').count()==0
    assert page.locator('.ds').count()>0
    assert page.locator('.ds').first.get_by_text('Access and citation checks').count()==1
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.goto(origin+'/himalaya.html',wait_until='domcontentloaded')
    state('sachet','stale')
    assert page.inner_text('#n-alerts')=='–'
    assert not errors,errors
    page.close()
    print('PASS',width,'outage, malformed, empty recovery, stale, partial rain, date gaps, catalogue, alert expiry')

def relay_expiry(browser,width,origin):
    """A missing service time must not disable a known relay expiry."""
    page=browser.new_page(viewport=dict(width=width,height=880),timezone_id='Asia/Kolkata')
    points=[]
    for site in json.loads((Path(__file__).resolve().parents[1]/'assets/data/river-basins.json').read_text())['places']:
        for pt in site['points']:
            if pt not in points:
                points.append(pt)
    models=['ecmwf_ifs025','gfs_seamless','icon_seamless']
    dates=[(T+dt.timedelta(days=i)).date().isoformat() for i in range(7)]
    daily={'time':dates}
    units={}
    for model in models:
        key='precipitation_sum_'+model
        daily[key]=[0]*6+[None if model=='icon_seamless' else 1]
        units[key]='mm'
    sample=dict(points=points,fetched=iso(-178),models=models,service_runs=[
        dict(model='gfs_seamless',grid='ncep_gfs025',latest_run=iso(-720),available=iso(-400)),
        dict(model='gfs_seamless',grid='ncep_gfs013',latest_run=iso(-360),available=iso(-240))
    ],r=[dict(latitude=y,longitude=x,timezone='Asia/Kolkata',utc_offset_seconds=19800,
              daily=daily,daily_units=units) for y,x in points])
    weather_calls=[]
    def route_request(route):
        url=route.request.url
        if url.startswith(origin+'/assets/analytics.js'):
            return route.abort()
        if url.startswith(origin+'/'):
            return route.continue_()
        if url.startswith('https://api.open-meteo.com/'):
            weather_calls.append(url)
        if url.endswith('workers.dev/rain'):
            return route.fulfill(json=sample,headers={'Access-Control-Allow-Origin':'*'})
        return route.abort()
    page.route('**/*',route_request)
    page.clock.install(time=T)
    page.goto(origin+'/himalaya.html',wait_until='domcontentloaded')
    page.wait_for_selector('#hw .rain details summary')
    page.locator('#hw .rain details summary').first.click()
    page.locator('#hw + .ss summary').click()
    assert 'ICON · 6/7 days, withheld' in page.locator('#hw .rain').first.inner_text()
    assert '1 mm' in page.locator('#hw .rain').first.inner_text()
    assert 'mm or more' not in page.locator('#hw .rain').first.inner_text()
    row=page.evaluate("document.querySelector('#hw + .ss').hazHealth().find(r=>r.key==='rain')")
    assert not weather_calls,weather_calls
    assert row['status']=='partial' and row['forecast_issue_time'] is None
    assert len(row['relay_service_runs'])==2 and 'different initialisation times' in row['note']
    assert row['model_coverage'][2]['missing']==[{'day':dates[-1],'points':len(points)}]
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.clock.fast_forward(4*60000)
    page.wait_for_selector('#hw + .ss tr[data-source="rain"][data-state="stale"]',state='attached')
    assert '1 mm' not in page.inner_text('#hw')
    page.close()
    print('PASS',width,'relay provenance, partial ICON, GFS component times and independent expiry')


if __name__=='__main__':
    server,origin=serve()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        for width in (1280,390):
            test(browser,width,origin)
            relay_expiry(browser,width,origin)
        browser.close()
    server.shutdown()
