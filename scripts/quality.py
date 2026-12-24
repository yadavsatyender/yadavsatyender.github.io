"""Read-only catalogue audit. Fetch external resources only on explicit --external runs."""
import argparse
import collections
import concurrent.futures
import datetime as dt
import email.utils
import html
from http.client import HTTPException
import ipaddress
import json
from pathlib import Path
import re
import socket
import threading
import time
import urllib.error
import urllib.parse as url
import urllib.request as http

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'assets/data'
HOSTS = collections.defaultdict(threading.Lock)
NEXT = collections.defaultdict(float)
DOI = re.compile(r'10\.\d{4,9}/\S+', re.I)


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')


def load(path):
    return json.loads(path.read_text(encoding='utf8'))


def urls(value):
    if isinstance(value, dict):
        for v in value.values():
            yield from urls(v)
    elif isinstance(value, list):
        for v in value:
            yield from urls(v)
    elif isinstance(value, str) and value.startswith(('https://', 'http://')):
        yield value


def safe(u):
    p = url.urlsplit(u)
    if p.scheme not in ('http', 'https') or p.username or p.password or not p.hostname or p.port not in (None, 80, 443):
        raise ValueError('Unsupported URL')
    if not http.getproxies().get(p.scheme) and any(not ipaddress.ip_address(a[4][0]).is_global for a in socket.getaddrinfo(p.hostname, p.port or 443)):
        raise ValueError('Nonpublic destination')
    if p.hostname in ("localhost","localhost.localdomain") or ":" in p.hostname or re.fullmatch(r"[0-9.]+",p.hostname):
        raise ValueError("Unsupported host")
    return p.hostname


class Deferred(Exception):
    pass


class Redirects(http.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        host = safe(newurl)
        wait = NEXT[host]-time.monotonic()
        if wait > 1:
            raise Deferred(wait)
        if wait > 0:
            time.sleep(wait)
        if newurl.startswith('http:') and req.full_url.startswith('https:'):
            raise ValueError('HTTPS downgrade')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def classify(code, body, mime, dest, expected):
    if code in (401, 403, 451):
        return 'restricted'
    if code == 429:
        return 'rate_limited'
    if code in (404, 410):
        return 'broken'
    if not 200 <= code < 300:
        return 'temporary' if code >= 500 or code in (408, 425) else 'review'
    if not body.strip():
        return 'empty'
    if expected == 'json':
        try:
            return 'reachable' if isinstance(json.loads(body), (dict, list)) else 'unexpected_format'
        except ValueError:
            return 'unexpected_format'
    if expected == 'pdf' and not body.startswith(b'%PDF-'):
        return 'unexpected_format'
    if 'html' in mime or b'<html' in body[:500].lower():
        title = re.search(rb'<title[^>]*>(.*?)</title>', body, re.I | re.S)
        title = title[1].lower() if title else b''
        if re.search(rb'\b404\b|not found|page unavailable|does not exist', title):
            return 'possible_soft_404'
        if re.search(rb'log[ -]?in|sign[ -]?in|access denied|just a moment|captcha', title) or re.search(r'/(login|signin)(/|$)', url.urlsplit(dest).path):
            return 'access_review'
    return 'reachable'


def delay(header):
    if not header:
        return 0
    try:
        return max(0, int(header))
    except ValueError:
        try:
            return max(0, email.utils.parsedate_to_datetime(header).timestamp()-time.time())
        except (ValueError, TypeError, OverflowError):
            return 0


def request(u, expected='', opener=None):
    live = opener is None
    opener = opener or http.build_opener(Redirects()).open
    host = url.urlsplit(u).hostname
    result = {'url': u, 'checked_at': now()}
    for i in range(3):
        retry = 0
        try:
            with HOSTS[host]:
                pause = NEXT[host] - time.monotonic()
                if pause > 12:
                    return dict(result, status='deferred', retry_after=round(pause)), None
                if pause > 0:
                    time.sleep(pause)
                NEXT[host] = time.monotonic() + 1
                if live:
                    safe(u)
                req = http.Request(u, headers={'User-Agent': 'HazcadeQuality/1.0 (+https://yadavsatyender.github.io/hazcade-methods.html)'})
                try:
                    resp = opener(req, timeout=12)
                except urllib.error.HTTPError as e:
                    resp = e
                with resp as r:
                    dest = r.geturl()
                    retry = delay(r.headers.get('Retry-After'))
                    if retry:
                        # A publisher can rate-limit a landing page after a DOI redirect.
                        for target in {host,url.urlsplit(dest).hostname}:
                            NEXT[target] = max(NEXT[target], time.monotonic()+retry)
                    body = r.read(2000000 if expected == 'json' else 65536)
                    kind = classify(r.code, body, r.headers.get('Content-Type', ''), dest, expected)
                    result = dict(url=u, checked_at=now(), http=r.code, status=kind,
                                  destination=dest.split('?')[0], redirected=dest != u)
                    if kind not in ('temporary', 'rate_limited'):
                        return result, json.loads(body) if kind == 'reachable' and expected == 'json' else None
        except Deferred as e:
            return dict(result,status='deferred',retry_after=int(e.args[0])+1),None
        except (OSError, HTTPException, ValueError) as e:
            result = dict(url=u, checked_at=now(), status='temporary' if isinstance(e,(OSError,HTTPException)) else 'review', error=type(e).__name__)
        if i == 2 or retry > 12 or result['status']=='review':
            break
        time.sleep(max(2**i, retry))
    return result, None


def compare(c, doc, registry):
    if registry == 'Crossref':
        m = doc['message']
        title = m['title'][0]
        kind, doi = m.get('type'), m['DOI']
        year = m.get('published', {}).get('date-parts', [[None]])[0][0]
    else:
        m = doc['data']['attributes']
        title = m['titles'][0]['title']
        kind, doi = m['types']['resourceTypeGeneral'], m['doi']
        year = m.get('publicationYear')
    def norm(t):
        return re.sub(r'[\W_]+', '', html.unescape(re.sub('<[^>]*>', '', t)).casefold())
    checks = {'title': norm(title)==norm(c['title']), 'doi': doi.lower()==c['doi'].lower(),
              'type': norm(kind) in (['dataset'] if c['type']=='dataset' else ['article','journalarticle']),
              'year': str(year)==str(c['year'])}
    return [key for key, same in checks.items() if not same]


def registry(c):
    did = url.quote(c['doi'],safe='/')
    order = [('Crossref','https://api.crossref.org/works/'), ('DataCite','https://api.datacite.org/dois/')]
    if c['type']=='dataset':
        order.reverse()
    audit = {'doi':c['doi'], 'role':c['type'], 'attempts':{}}
    for name, base in order:
        res, doc = request(base+did, 'json')
        audit['attempts'][name] = res['status']
        if doc:
            try:
                differences = compare(c, doc, name)
                return dict(audit, registry=name, status='review' if differences else 'matched', differences=differences)
            except (ValueError, KeyError, TypeError, IndexError, AttributeError):
                audit['attempts'][name]='invalid_metadata'
        if res['status']!='broken':
            break
    return dict(audit,status='unverified')


def audit_links(rows, meta):
    all_urls = set(urls(rows)) | set(urls(meta))
    citations = {c['doi'].lower():c for row in rows for c in row.get('cite',[])}
    for row in rows:
        if row.get('doi'):
            all_urls.add('https://doi.org/'+row['doi'])
    doi_urls = {k:'https://doi.org/'+v['doi'] for k,v in citations.items()}
    all_urls.update(doi_urls.values())

    def inspect(u):
        ext = Path(url.urlsplit(u).path).suffix.lower()
        return request(u, {'.pdf':'pdf','.json':'json'}.get(ext,''))[0]

    # Separate worker pools avoid starving metadata checks behind a slow resolver.
    with concurrent.futures.ThreadPoolExecutor(2) as reg, concurrent.futures.ThreadPoolExecutor(5) as web:
        checks = list(reg.submit(registry,c) for c in citations.values())
        links = []
        for r in web.map(inspect, sorted(all_urls,key=lambda u:('doi.org/' in u,u))):
            links.append(r)
            if len(links)%25==0:
                print(f'Checked {len(links)}/{len(all_urls)} destinations', flush=True)
        records = [c.result() for c in checks]
        # One bounded pass for destinations skipped during provider cooldowns.
        for i,link in enumerate(links):
            if link['status']=='deferred':
                wait=NEXT[url.urlsplit(link['url']).hostname]-time.monotonic()
                if wait<=90 and link.get('retry_after',0)<=90:
                    time.sleep(max(0,wait))
                    links[i]=inspect(link['url'])
    return dict(links=links, citations=records, doi_urls=doi_urls)


def validate_stac(doc):
    import pystac
    if not doc.get('stac_version') or doc.get('type') not in ('Catalog', 'Collection', 'Feature'):
        raise ValueError('Missing STAC type or version')
    # PySTAC resolves the official core schemas by version. Refuse unreviewed extensions.
    version=doc['stac_version']
    if version not in ('1.0.0','1.1.0'):
        raise ValueError('Add and review a pinned schema for STAC '+str(version))
    if doc.get('stac_extensions'):
        raise ValueError('Review and pin extension schemas before approval')
    if not pystac.validation.validate_dict(doc, stac_version=version,extensions=[]):
        raise ValueError('No schema validated')


def local(rows,meta,root=ROOT):
    errors, warnings, ids, names = [],[],set(),set()
    count=collections.Counter()
    dois=set()
    for i,row in enumerate(rows):
        name=row.get('name')
        if not all(isinstance(row.get(k),str) and row[k].strip() for k in 'name provider group coverage resolution period desc url'.split()):
            errors.append(f'Record {i}: missing or invalid required text')
            continue
        if not re.match(r'^https?://[^/\s]+', row['url']):
            errors.append(name+': invalid URL')
        identifier=meta.get('datasets',{}).get(name,{}).get('id')
        if not isinstance(identifier,str) or not re.fullmatch('[a-z0-9-]+',identifier) or identifier in ids or name in names:
            errors.append(name+': missing or duplicate identifier')
        ids.add(identifier)
        names.add(name)
        if not row.get('licence'):
            warnings.append(name+': licence or terms not recorded')
        for key in ['hazards','access']:
            if not isinstance(row.get(key),list) or not row[key] or not all(isinstance(v,str) and v for v in row[key]):
                errors.append(name+': invalid '+key)
        citations=row.get('cite',[])
        if not isinstance(citations,list):
            errors.append(name+': invalid citation list')
            continue
        cited=set()
        for c in citations:
            if (not isinstance(c,dict) or c.get('type') not in ('dataset','article') or
                    not isinstance(c.get('title'),str) or not isinstance(c.get('year'),int) or
                    not isinstance(c.get('doi'),str) or not DOI.fullmatch(c['doi'])):
                errors.append(name+': invalid citation')
                continue
            count[c['type']]+=1
            cited.add(c['doi'].lower())
        if row.get('doi') and str(row['doi']).lower() not in cited:
            errors.append(name+': primary DOI missing from citations')
        dois.update(cited)
        count['api']+=int('api' in (row.get('access') or []))
        count['gee']+=bool(row.get('gee'))
        count['cite']+=bool(citations)
        count['lic']+=bool(row.get('licence'))
        code=row.get('code',{})
        count['ran']+=code.get('checked','').startswith('Ran against')
        count['rules']+='rules' in code.get('checked','')
        count['note']+=bool(code.get('note'))
    if not rows or names!=set(meta.get('datasets',{})):
        errors.append('Catalogue and explorer records disagree')
    for filename,expected in [
        ('hub.html',{'c-all':len(rows),'c-api':count['api'],'c-gee':count['gee']}),
        ('hazcade-methods.html',{'g-n':len(rows),**{'g-'+k:count[k] for k in ['api','gee','lic','cite']},
                                 **{'t-'+k:count[k] for k in ['ran','rules','note','api']}})]:
        page=(root/filename).read_text()
        for k,v in expected.items():
            match=re.search('id="'+k+'">([0-9]+)<',page)
            if not match or int(match[1])!=v:
                errors.append(f'{filename} {k} expected {v}')
        if filename=='hub.html':
            graph=json.loads(re.search(r'application/ld\+json">(.*?)</script>',page,re.S)[1])['@graph']
            listed=[x['name'] for x in graph if x.get('@type')=='Dataset']
            if sorted(listed)!=sorted(names) or f'{len(rows)} open datasets' not in graph[0]['description']:
                errors.append('JSON-LD and catalogue disagree')
    stac=[]
    for path in sorted(root.rglob('*')):
        if path.suffix.lower() not in ('.json','.geojson') or any(i in ['.git','node_modules','reports','.venv'] for i in path.relative_to(root).parts):
            continue
        obj=load(path)
        if (isinstance(obj,dict) and 'stac_version' in obj) or 'stac' in path.relative_to(root).parts or path.name in ('catalog.json','collection.json'):
            stac.append(str(path.relative_to(root)))
            try:
                validate_stac(obj)
            except Exception as e:
                errors.append(f'{path.name} STAC: {str(e)[:160]}')
    return dict(records=len(rows), unique_urls=len({x.get('url') for x in rows}), unique_dois=len(dois),
                counts=dict(count), stac=stac, errors=errors, warnings=warnings)


def publish(folder,name,report):
    folder.mkdir(exist_ok=True,parents=True)
    target=folder/(name+'.json')
    tmp=target.with_suffix('.tmp')
    tmp.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    load(tmp)
    tmp.replace(target)


def review_report(rows,meta,report):
    if not isinstance(report,dict) or report.get('version')!=1 or not isinstance(report.get('records'),dict):
        return ['Invalid public health report structure']
    if not report['records']:
        return []
    problems=[]
    for r in rows:
        identifier=meta['datasets'][r['name']]['id']
        source=report['records'].get(identifier)
        if not isinstance(source,dict) or (source.get('name'),source.get('url'))!=(r['name'],r['url']):
            problems.append('Missing or obsolete check for '+identifier)
            continue
        expected={(c['type'],c['doi']) for c in r.get('cite',[])}
        refs=source.get('references')
        if not isinstance(refs,list) or not all(isinstance(x,dict) for x in refs) or expected!={(c.get('role'),c.get('doi')) for c in refs}:
            problems.append('Citation checks disagree for '+identifier)
            continue
        for item in [source]+refs:
            try:
                stamp=dt.datetime.fromisoformat(item['checked_at'])
                if stamp.tzinfo is None:
                    raise ValueError()
            except (KeyError,ValueError,TypeError):
                problems.append('Missing or invalid time for '+identifier)
    if len(report['records'])!=len(rows):
        problems.append('Incomplete public report or unknown records')
    return problems


def assemble(rows,meta,res):
    links={x['url']:x for x in res['links']}
    refs={x['doi'].lower():x for x in res['citations']}
    by_id={}
    for r in rows:
        name=r['name']
        identifier=meta['datasets'][name]['id']
        items=[]
        for c in r.get('cite',[]):
            key=c['doi'].lower()
            result=links[res['doi_urls'][key]]
            items.append(dict(doi=c['doi'],role=c['type'],destination=result['status'],
                              registry=refs[key]['status'],checked_at=result['checked_at']))
        link=links[r['url']]
        by_id[identifier]=dict(name=name,url=r['url'],status=link['status'],checked_at=link['checked_at'],references=items)
    return dict(version=1,records=by_id)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=Path('reports'))
    parser.add_argument('--external',action='store_true')
    parser.add_argument('--reuse',type=Path,help='Rebuild from an existing raw report, preserving check times')
    args=parser.parse_args()
    rows=load(DATA/'datasets.json')
    meta=load(DATA/'datasets-meta.json')
    report=local(rows,meta)
    if not report['errors']:
        report['errors'].extend(review_report(rows,meta,load(DATA/'catalogue-health.json')))
    report['checked_at']=now()
    publish(args.out,'catalogue',report)
    lines=['## Hazcade catalogue',report['checked_at'],f"{report['records']} datasets, {report['unique_urls']} primary URLs, {report['unique_dois']} distinct citation DOIs.",
           'STAC objects checked: '+str(len(report['stac']))+('' if report['stac'] else ' (none discovered)')]
    lines+=['- '+v for v in report['errors']+report['warnings']]
    if not report['errors'] and (args.external or args.reuse):
        res=load(args.reuse) if args.reuse else audit_links(rows,meta)
        publish(args.out,'external',res)
        candidate=assemble(rows,meta,res)
        problems=review_report(rows,meta,candidate)
        if problems:
            raise ValueError(problems)
        publish(args.out,'catalogue-health',candidate)
        for kind in ['links','citations']:
            lines.append('\n'+kind.title()+' — '+', '.join(f'{k} {n}' for k,n in collections.Counter(x['status'] for x in res[kind]).items()))
        lines.append('Review individual destinations and metadata in the artifact. No scientific fields were changed.')
    (args.out/'catalogue.md').write_text('\n'.join(lines)+'\n')
    print('\n'.join(lines))
    if report['errors']:
        raise SystemExit(1)


if __name__=='__main__':
    main()
