"""Exercise actual web adapters against live providers. No data or code publication."""
import argparse
import datetime as dt
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import urllib.request
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def audit(page, origin):
    sources,errors,requests={},[],[]
    page.on('pageerror', lambda err:errors.append(str(err)[:150]))
    page.on('response',lambda r:requests.append([r.url.split('?')[0],r.status]) if r.request.resource_type=='fetch' else None)
    page.on('requestfailed',lambda r:requests.append([r.url.split('?')[0],r.failure]) if r.resource_type=='fetch' else None)
    page.route('**/analytics.js*',lambda r:r.abort())
    page.route('https://fonts.**/*',lambda r:r.abort())
    for path, count in [('hub.html',10),('himalaya.html',4)]:
        page.goto(origin+'/'+path,wait_until='domcontentloaded')
        try:
            page.wait_for_function("""n=>{
                const a=Array.from(document.querySelectorAll('.ss')).flatMap(x=>x.hazHealth?.()||[]);
                const context=document.querySelector('#pz-go');
                return a.length===n && a.every(r=>r.status!=='loading') &&
                  (!context || /Recent IFRC|No matches|unavailable/.test(context.textContent))
            }""",arg=count,timeout=110000)
        except Exception:
            errors.append(path+' adapter timeout')
        rows=page.evaluate("Array.from(document.querySelectorAll('.ss')).flatMap(x=>x.hazHealth?.()||[])")
        for r in rows:
            sources[path+'/'+r['key']]=r
        if path=='hub.html':
            sources['IFRC GO']={'status':page.evaluate("""()=>{
                const msg=document.querySelector('#pz-go')?.textContent;
                return !msg||msg.includes('unavailable')||!msg.match(/Recent IFRC|No matches/)?'unavailable':'available';
            }""")}
        if not rows:
            errors.append('Missing source status on '+path)
    return dict(checked_at=dt.datetime.now(dt.timezone.utc).isoformat(),sources=sources,errors=errors,requests=requests)


def serve():
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server,'http://127.0.0.1:'+str(server.server_port)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--chromium')
    parser.add_argument('--out',type=Path,default=Path('reports'))
    parser.add_argument('--system-proxy',action='store_true',help='Use the environment HTTPS proxy for external feeds')
    args=parser.parse_args()
    server,origin=serve()
    with sync_playwright() as p:
        proxy=urllib.request.getproxies().get('https') if args.system_proxy else None
        browser=p.chromium.launch(executable_path=args.chromium,
            proxy={'server':proxy,'bypass':'localhost,127.0.0.1'} if proxy else None)
        result=audit(browser.new_page(),origin)
        browser.close()
    server.shutdown()
    args.out.mkdir(exist_ok=True,parents=True)
    (args.out/'feeds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
    lines=['## Hazcade live checks',result['checked_at'],'','| Page / source | State |','|---|---|']
    lines.extend('| '+key+' '+r.get('name','')+' | '+r['status']+' |' for key,r in result['sources'].items())
    lines.append('\nBrowser errors: '+str(len(result['errors'])))
    (args.out/'feeds.md').write_text('\n'.join(lines)+'\n')
    print('\n'.join(lines))
    if result['errors'] or any(r['status'] in ['loading','invalid','unavailable','stale','partial'] for r in result['sources'].values()):
        raise SystemExit(1)
