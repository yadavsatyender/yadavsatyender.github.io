// Synthetic fixtures only. Run with node --test tests/landslides.test.cjs
const test=require('node:test'),assert=require('node:assert/strict');
const {nws,nasa,emergencies,label,query}=require('../assets/landslides.js');
const end=Date.UTC(2026,3,1),start=end-30*864e5;
const header='VALID,LAT,LON,WFO,TYPETEXT,CITY,STATE,SOURCE,REMARK';
const row='202603020000,40,-105,AAA,LANDSLIDE,Test,CO,Public,Rockslide';
const parse=(...rows)=>nws([header,...rows].join('\r\n'),start,end);
test('UTC bounds, duplicate revisions and quoted text',()=>{
  assert.match(query(start,end),/sts=2026-03-02T00:00Z&ets=2026-04-01T00:00Z/);
  let data=parse(row,row,row.replace('03020000','03012359'),row.replace('03020000','04010001'),
    row.replace('03020000','04010000').replace('Rockslide','"Mud slide, reported"'));
  assert.equal(data.records.length,2);assert.equal(data.duplicates,1);
  assert.equal(data.records[1].note,'Mud slide, reported');
});
test('a bare inch mark is text, and a broken quote still fails closed',()=>{
  const {records}=parse(row.replace('Rockslide','Mud slide after 1.37" of rain_ 0.22" in the last 3 hours'),row.replace('03020000','03030000'));
  assert.equal(records.length,2);assert.equal(records[0].note,'Mud slide after 1.37" of rain, 0.22" in the last 3 hours');
  assert.equal(parse(row.replace('Rockslide','"Rock slide" on road')).records[0].note,'"Rock slide" on road');
  for(const bad of ['"Rock slide, reported','Rock slide, reported','"Rock slide, x" y'])assert.throws(()=>parse(row.replace('Rockslide',bad)));
});
test('no inference from generic obstruction, forecast, negation or empty remark',()=>{
  for(const note of ['tree branches','possible landslide','no rockfall','&&','landslide warning','']){
    assert.equal(parse(row.replace('Rockslide',note)).excluded,1);
  }
  assert.equal(parse(row.replace('Rockslide','Rocks fell on highway')).records.length,1);
});
test('bad schema, impossible date, empty coordinate or wrong type fail closed',()=>{
  for(const bad of ['<html>',row.replace('40,','91,'),row.replace('40,',','),row.replace('0302','0231'),row.replace('LANDSLIDE','FLOOD')])
    assert.throws(()=>parse(bad));
  assert.throws(()=>nws('error',start,end));assert.equal(parse().records.length,0);
});
const event={id:'sample',categories:[{id:'volcanoes'},{id:'landslides'}],closed:'2026-03-23',
 geometry:[{date:'2026-03-10T00:00:00Z',type:'Point',coordinates:[80,30]}]};
test('NASA secondary category, closed record, duplicate ID and coordinate order',()=>{
  const {records}=nasa({events:[event,event]},start,end);
  assert.equal(records.length,1);assert.equal(records[0].lat,30);assert.equal(records[0].lng,80);
});
test('no old events from recent updates, polygon vertices or invalid payloads',()=>{
  let old={...event,geometry:[{...event.geometry[0],date:'2020-01-01'},...event.geometry]};
  let area={...event,geometry:[{...event.geometry[0],type:'Polygon'}]};
  assert.equal(nasa({events:[old,area]},start,end).records.length,0);
  assert.throws(()=>nasa({},start,end));
});
test('separate GO records by start date, not update time',()=>{
  const r={id:1,dtype:{id:24},countries:[{name:'Test'}],disaster_start_date:'2026-03-25'};
  const a=emergencies({results:[r,r,{...r,id:2,disaster_start_date:'2024-01-01'}]},start,end);
  assert.equal(a.length,1);assert.equal(a[0].lat,undefined);
});
test('pending, unavailable, partial and empty results differ',()=>{
  assert.deepEqual([label(0,true,true),label(0,false,true),label(3,false,true),label(0,false,false),label(3,false,false)],['…','—','3 (partial)','None listed',3]);
});

const {nepal,loadNepal,norway}=require('../assets/landslides.js');
const bp={id:27,hazard:17,verified:true,approved:true,point:{type:'Point',coordinates:[85.3,27.7]},incidentOn:'2026-03-20T00:00:00+05:45'};
test('Nepal calendar day survives UTC conversion, repeated IDs count once',()=>{
  const result=nepal({results:[bp,bp,{...bp,id:28}]},start,end);
  assert.equal(result.records.length,2);
  assert.equal(result.duplicates,1);
  assert.equal(result.records[0].localDay,'2026-03-20');
  assert.equal(result.records[0].date,'2026-03-19T18:15:00.000Z');
  assert.equal(result.records[0].lat,27.7);
});
test('BIPAD requires both flags, recent incident date and plausible point',()=>{
  for(const update of [{verified:false},{approved:false},{incidentOn:'2026-04-02'},{incidentOn:'2025-12-14'},
    {point:{type:'Point',coordinates:[27.7,85.3]}},{point:null}]){
    assert.equal(nepal({results:[{...bp,...update}]},start,end).records.length,0);
  }
  assert.throws(()=>nepal({results:[{...bp,hazard:10}]},start,end));
  assert.throws(()=>nepal(null,start,end));
});
test('BIPAD tolerates spurious next URLs and retains incomplete pages explicitly',async()=>{
  let calls=0;
  const data=await loadNepal(async url=>{
    assert.match(url,/^https:\/\/bipadportal.gov.np\/api\/v1\/incident\//);
    calls++;
    return calls===1?{results:Array(500).fill(bp),next:'invalid'}:null;
  },start,end);
  assert.equal(data.partial,true);assert.equal(data.records.length,1);assert.equal(calls,2);
  const empty=await loadNepal(async()=>({results:[],next:'invalid'}),start,end);
  assert.equal(empty.partial,false);assert.equal(empty.records.length,0);
});
const attrs={skredID:'{00000000-0000-0000-0000-000000000001}',skredType:111,skredTidspunkt:end-20000,
             regStatus:'Registrert',noySkredTidspunkt:'Eksakt'};
const nveExample={geometryType:'esriGeometryPoint',spatialReference:{wkid:4326}};
const feature=(a={})=>({attributes:{...attrs,...a},geometry:{x:7,y:62}});
test('NVE excludes snow, ice, unknown types, imprecise times and repeats',()=>{
  const features=[feature(),feature(),feature({noySkredTidspunkt:'Ikke registrert'}),
    ...[130,139,150,151,152,999].map(skredType=>feature({skredType}))];
  const result=norway({...nveExample,features,exceededTransferLimit:true},start,end);
  assert.equal(result.records.length,1);assert.equal(result.excluded,7);
  assert.equal(result.duplicates,1);assert.equal(result.partial,true);
});
test('NVE rejects service errors and unexpected coordinate systems',()=>{
  assert.throws(()=>norway({error:{}},start,end));
  assert.throws(()=>norway({...nveExample,features:[],spatialReference:{wkid:25833}},start,end));
});
test('GSI snapshot holds unique bibliographic entries, no incident markers',()=>{
  const index=require('../assets/data/gsi-index.json');
  assert.equal(index.reports.length,new Set(index.reports.map(r=>JSON.stringify(r))).size);
  assert.ok(index.reports.every(r=>r.length===3&&Number.isInteger(r[0])&&r[1]&&r[2]));
  assert.ok(index.reports.some(([y,s,t])=>y===2026&&s==='Sikkim'&&t.includes('Rimbi')));
});
