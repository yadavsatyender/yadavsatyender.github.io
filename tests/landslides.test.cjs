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
