import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import quality as q


class Response(io.BytesIO):
    def __init__(self,status,body,dest='https://provider.example/target',headers=None):
        super().__init__(body)
        self.code=status
        self.headers=headers or {'Content-Type':'text/html'}
        self.target=dest

    def geturl(self):
        return self.target


class AuditTest(unittest.TestCase):
    def setUp(self):
        q.NEXT.clear()

    def probe(self,*responses):
        seq=iter(responses)
        def fake(req,timeout):
            r=next(seq)
            if isinstance(r,Exception):
                raise r
            return r
        with patch.object(q.time,'sleep') as wait:
            result=q.request('https://provider.example/start',opener=fake)
            self.wait=wait
            return result[0]

    def test_redirect_and_broken(self):
        result=self.probe(Response(200,b'<title>Dataset</title>'))
        self.assertTrue(result['redirected'])
        self.assertEqual(result['destination'],'https://provider.example/target')
        for code,status in [(403,'restricted'),(404,'broken'),(410,'broken')]:
            self.assertEqual(self.probe(Response(code,b''))['status'],status)

    def test_retry_after_and_recovery(self):
        self.assertEqual(self.probe(Response(429,b'',headers={'Retry-After':'120'}))['status'],'rate_limited')
        self.assertEqual(self.probe()['status'],'deferred')
        q.NEXT.clear()
        self.assertEqual(self.probe(Response(500,b''),Response(200,b'ok'))['status'],'reachable')
        self.wait.assert_any_call(1)

    def test_timeouts_and_service_failure(self):
        for reason in [lambda:TimeoutError(),lambda:Response(500,b'')]:
            self.assertEqual(self.probe(*[reason() for _ in range(3)])['status'],'temporary')

    def test_false_success(self):
        for content,state in [(b'<title>404 page not found</title>','possible_soft_404'),(b'<title>Sign in</title>','access_review')]:
            self.assertEqual(self.probe(Response(200,content))['status'],state)
        self.assertEqual(q.classify(200,b'html','text/html','x','pdf'),'unexpected_format')

    def test_citation_role_title_and_year(self):
        cite=dict(doi='10.1234/a',type='article',year=2026,title='Hydrology')
        a={'message':{'DOI':'10.1234/A','title':['Hydrology'],'published':{'date-parts':[[2026]]},'type':'journal-article'}}
        self.assertEqual(q.compare(cite,a,'Crossref'),[])
        b={'data':{'attributes':{'doi':cite['doi'],'titles':[{'title':'Changed'}],'types':{'resourceTypeGeneral':'Dataset'},'publicationYear':2025}}}
        self.assertCountEqual(q.compare(cite,b,'DataCite'),['title','type','year'])

    def test_stac(self):
        import pystac
        for v in ['1.0.0','1.1.0']:
            doc=dict(type='Catalog',stac_version=v,id='fixture',description='test',links=[])
            q.validate_stac(doc)
            del doc['links']
            with self.assertRaises(pystac.errors.STACValidationError):
                q.validate_stac(doc)
        with self.assertRaises(ValueError):
            q.validate_stac({'type':'Catalog'})

    def test_duplicate_and_count_mismatch(self):
        rows=q.load(q.DATA/'datasets.json')
        meta=q.load(q.DATA/'datasets-meta.json')
        report=q.local(rows+[rows[0]],meta)
        self.assertTrue(any('duplicate' in e for e in report['errors']))
        self.assertTrue(any('c-all' in e for e in report['errors']))

    def test_missing_required_field(self):
        rows=q.load(q.DATA/'datasets.json')
        del rows[0]['provider']
        self.assertTrue(q.local(rows,q.load(q.DATA/'datasets-meta.json'))['errors'])

    def test_report_cannot_silently_change_products_or_doi_roles(self):
        rows=[q.load(q.DATA/'datasets.json')[0]]
        meta=q.load(q.DATA/'datasets-meta.json')
        identifier=meta['datasets'][rows[0]['name']]['id']
        cite=rows[0]['cite'][0]
        record={'name':rows[0]['name'],'url':rows[0]['url'],'checked_at':q.now(),
                'references':[{'doi':cite['doi'],'role':cite['type'],'checked_at':q.now()}]}
        report=dict(version=1,records={identifier:record})
        self.assertEqual(q.review_report(rows,meta,report),[])
        record['references'][0]['role']='dataset'
        self.assertTrue(q.review_report(rows,meta,report))
        record['url']='https://example.org/changed'
        self.assertTrue(q.review_report(rows,meta,report))
