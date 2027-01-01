"""Check the official alerts on hazcade.org/himalaya/ as a visitor gets them. No data or code publication."""
import argparse
import datetime as dt
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


PAGE='https://hazcade.org/himalaya/'
FEED='/live/feed/himalaya.json'


def state(feed):
    """What the official alerts on hazcade.org are like now. The copy is renewed every 5 minutes."""
    age=dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(feed['fetched'].replace('Z','+00:00'))
    if age>dt.timedelta(minutes=60):
        return 'stale'
    return 'available' if feed['complete'] else 'partial'


def audit(page):
    sources,errors,requests={},[],[]
    row=dict(key='sachet',name='Official alerts (SACHET)',status='unavailable')
    page.on('pageerror', lambda err:errors.append(str(err)[:150]))
    page.on('response',lambda r:requests.append([r.url.split('?')[0],r.status]) if r.request.resource_type=='fetch' else None)
    page.on('requestfailed',lambda r:requests.append([r.url.split('?')[0],r.failure]) if r.resource_type=='fetch' else None)
    try:
        with page.expect_response(lambda r:FEED in r.url,timeout=110000) as answer:
            page.goto(PAGE,wait_until='domcontentloaded')
        if answer.value.ok:
            row['status']=state(answer.value.json())
    except Exception as err:
        errors.append('himalaya page: '+str(err).splitlines()[0][:120])
    sources['hazcade.org/himalaya/sachet']=row
    return dict(checked_at=dt.datetime.now(dt.timezone.utc).isoformat(),sources=sources,errors=errors,requests=requests)


def problems(result):
    """Names of what does not work. One short outage at another agency is normal, so a run fails only on what lasts."""
    bad=('loading','invalid','unavailable','stale','partial')
    return {k for k,r in result['sources'].items() if r['status'] in bad}|{'browser: '+e for e in result['errors']}


def serve():
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server,'http://127.0.0.1:'+str(server.server_port)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--chromium')
    parser.add_argument('--out',type=Path,default=Path('reports'))
    parser.add_argument('--tries',type=int,default=1,help='Fail only if the same source is down in every try')
    parser.add_argument('--wait',type=int,default=1500,help='Seconds between tries')
    parser.add_argument('--system-proxy',action='store_true',help='Use the environment HTTPS proxy for external feeds')
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    lasting=None
    for n in range(args.tries):
        if n:
            time.sleep(args.wait)
        with sync_playwright() as p:
            proxy=urllib.request.getproxies().get('https') if args.system_proxy else None
            browser=p.chromium.launch(executable_path=args.chromium,
                proxy={'server':proxy,'bypass':'localhost,127.0.0.1'} if proxy else None)
            result=audit(browser.new_page())
            browser.close()
        lasting=problems(result) if lasting is None else lasting&problems(result)
        (args.out/f'feeds-{n+1}.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
        lines=[f'## Hazcade live checks, try {n+1} of up to {args.tries}',result['checked_at'],'','| Page / source | State |','|---|---|']
        lines.extend('| '+key+' '+r.get('name','')+' | '+r['status']+' |' for key,r in result['sources'].items())
        lines.append('\nBrowser errors: '+str(len(result['errors'])))
        lines.append('\nNot working in every try so far: '+(', '.join(sorted(lasting)) or 'none'))
        (args.out/f'feeds-{n+1}.md').write_text('\n'.join(lines)+'\n')
        print('\n'.join(lines),flush=True)
        if not lasting:
            break
    if lasting:
        raise SystemExit(1)
