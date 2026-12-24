/* Catalogue search, filters, comparison and export. Run: node --test website/tests/explore.test.cjs */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const X=require('../assets/explore.js'),data=require('../assets/data/datasets.json'),meta=require('../assets/data/datasets-meta.json');
const L=meta.labels,A=X.join(data,meta),by=n=>A.find(x=>x.d.name===n),names=l=>l.map(x=>x.d.name);
const find=o=>X.find(A,{...X.blank(),...o});
const BASE='https://yadavsatyender.github.io/hub.html';

test('every dataset has metadata, a unique id and only known codes',()=>{
  assert.deepEqual(Object.keys(meta.datasets).sort(),data.map(d=>d.name).sort());
  assert.equal(new Set(A.map(x=>x.id)).size,data.length);
  for(const x of A){assert.match(x.id,/^[a-z0-9-]+$/);for(const c of X.FACETS)for(const v of x.m[c.k]||[])assert.ok(L[c.k][v],x.d.name+' '+c.k+' '+v);}
});
test('every latency, limit and variable list names its source and the day it was read',()=>{
  for(const x of A){
    for(const k of ['latency','limits'])if(x.m[k]){assert.match(x.m[k][1],/^https:\/\//);assert.match(x.m[k][2],/^\d{4}-\d\d-\d\d$/);}
    if(x.m.vars){assert.match(x.m.varsFrom,/^https:\/\//);assert.match(x.m.varsRead,/^\d{4}-\d\d-\d\d$/);}
  }
});
test('years in the metadata agree with the period shown in the catalogue',()=>{
  for(const x of A)if(x.m.from!=null){
    const years=(x.d.period.match(/\b(1[5-9]|20|21)\d\d\b/g)||[]).map(Number);
    assert.ok(years.includes(x.m.from),x.d.name+': '+x.m.from+' / '+x.d.period);
    if(x.m.to!=null)assert.ok(years.includes(x.m.to)||x.m.to===x.m.from,x.d.name+': '+x.m.to+' / '+x.d.period);
  }
});
test('search: synonyms, accents, plurals, whole abbreviations, variables, providers',()=>{
  assert.deepEqual(names(find({q:'rain'})).sort(),names(find({q:'precipitation'})).sort());
  assert.ok(names(find({q:'DEM'})).includes('Copernicus DEM GLO-30'));
  assert.ok(!names(find({q:'rain'})).includes('Geomorpho90m terrain layers')||/\brain/i.test(by('Geomorpho90m terrain layers').d.desc));
  assert.equal(names(find({q:'era5'}))[0].startsWith('ERA5'),true);
  assert.ok(names(find({q:'temperature_2m'})).includes('ERA5-Land'));
  assert.ok(names(find({q:'JRC'})).includes('JRC Global Surface Water'));
  assert.ok(find({q:'landslides'}).length>=find({q:'landslide'}).length);
  assert.deepEqual(find({q:'zzqx'}),[]);
  assert.equal(find({q:'   '}).length,data.length);
  assert.deepEqual(find({q:'(['}),[]); /* no regular expression leaks through */
});
test('GLOF as a word does not match GloFAS by name',()=>{
  const s=X.score({fields:[[10,'glofas']]},X.parse('glof'));assert.equal(s,0);
});
test('filters: OR within one, AND across, and counts equal what each choice shows',()=>{
  assert.equal(find({type:['r','f']}).length,A.filter(x=>x.m.type.includes('r')||x.m.type.includes('f')).length);
  for(const f of [{...X.blank()},{...X.blank(),q:'rain',topic:'flood'},{...X.blank(),access:'gee',type:['s'],from:2005,to:2015}]){
    const n=X.counts(A,f);
    for(const c of X.FACETS)for(const v of Object.keys(L[c.k]))assert.equal(X.find(A,{...f,[c.k]:[v]}).length,n[c.k][v]||0,c.k+' '+v);
    for(const v of Object.keys(X.TOPICS))assert.equal(X.find(A,{...f,topic:v}).length,n.topic[v]||0);
    for(const v of Object.keys(X.ACCESS))assert.equal(X.find(A,{...f,access:v}).length,n.access[v]||0);
  }
});
test('years: must cover the whole span; unknown years are left out; reversed order works',()=>{
  const l=find({from:1985,to:2015});
  assert.ok(names(l).includes('CHIRPS')&&!names(l).includes('Sentinel-2')&&!names(l).includes('GHCN-Daily'));
  assert.deepEqual(names(find({from:2015,to:1985})),names(l));
  assert.equal(X.year('19'),null);assert.equal(X.year('abcd'),null);assert.equal(X.year('1990'),1990);
});
test('links: a round trip keeps every choice, old links work, bad values are ignored',()=>{
  const ids=A.map(x=>x.id),f={...X.blank(),q:'soil & water',topic:'drought',access:'gee',type:['s','r'],space:['r3'],terms:['o'],from:1990,to:2010};
  const u=new URL(BASE+X.toUrl(f,['era5','chirps'],true)),r=X.fromUrl(u.search,u.hash,L,ids);
  assert.deepEqual(r.f,f);assert.deepEqual(r.cmp,['era5','chirps']);
  assert.ok(!u.search.includes('soil'),'search text must never be in the part sent to a server');
  assert.ok(!X.toUrl(f,[],false).includes('soil'));
  assert.equal(X.fromUrl('?topic=glof&access=gee','#catalogue',L,ids).f.topic,'glof');
  const bad=X.fromUrl('?topic=x&type=zz,s,constructor&from=99999&compare=nope,era5,era5,chirps,terraclimate,worldpop,gdacs','#q=%E0%A4%A',L,ids);
  assert.deepEqual([bad.f.topic,bad.f.type,bad.f.from,bad.f.q],['',['s'],null,'']);
  assert.deepEqual(bad.cmp,['era5','chirps','terraclimate','worldpop']);
});
test('missing metadata is labelled, never blank and never filled in',()=>{
  for(const x of A){const o=X.facts(x,L);for(const [,k] of X.ROWS){assert.ok(o[k].list||o[k].t,x.d.name+' '+k);}}
  assert.equal(X.facts(by('GRACE and GRACE-FO'),L).latency.t,X.UNVERIFIED);
  assert.equal(X.facts(by('GRACE and GRACE-FO'),L).vars.t,X.UNVERIFIED);
  assert.equal(X.facts(by('NDMA guidelines on glacial lake outburst floods'),L).vars.t,'Not applicable');
  const none=X.join([{...data[0],name:'Unknown'}],meta)[0];
  assert.equal(X.facts(none,L).type.t,X.UNVERIFIED);
});
test('comparison: four columns, sources linked, matching rows hidden on request',()=>{
  const xs=['ERA5','ERA5-Land','CHIRPS','GPM IMERG V07'].map(by),all=X.compareHtml(xs,L,false),diff=X.compareHtml(xs,L,true);
  assert.equal(all.hidden,0);assert.equal((all.html.match(/role="columnheader"/g)||[]).length,5);
  assert.equal((all.html.match(/role="row"/g)||[]).length,X.ROWS.length+2);
  assert.ok(all.html.includes('Source, read 24 December 2026'));
  const same=X.compareHtml([by('ERA5'),by('ERA5')],L,true);assert.equal(same.hidden,X.ROWS.length);
  assert.ok(diff.hidden<X.ROWS.length);
});
test('CSV: one row per dataset, equal columns, quotes and commas survive; JSON keeps the sources',()=>{
  const csv=X.toCsv(A,L,BASE);assert.equal(csv[0],'\ufeff');
  const rows=[[]];let cell='',q=false,s=csv.slice(1);
  for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){cell+='"';i++;}else if(c==='"')q=false;else cell+=c;}
    else if(c==='"')q=true;else if(c===','){rows.at(-1).push(cell);cell='';}else if(c==='\n'){rows.at(-1).push(cell);cell='';rows.push([]);}else if(c!=='\r')cell+=c;}
  rows.pop();
  assert.equal(rows.length,A.length+1);for(const r of rows)assert.equal(r.length,X.COLS.length);
  assert.deepEqual(rows.slice(1).map(r=>r[1]),names(A));
  const j=JSON.parse(X.toJson([by('ERA5')],L,BASE,'2026-12-24'));
  assert.equal(j.count,1);assert.equal(j.catalogue_doi,'https://doi.org/10.5281/zenodo.25413017');
  assert.equal(j.datasets[0].variables[0].unit,'m');assert.match(j.datasets[0].data_delay_source,/^https/);
});
