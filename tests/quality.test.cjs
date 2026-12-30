const {test}=require('node:test'), assert=require('node:assert/strict');
const Q=require('../assets/quality.js');
const now=Date.parse('2026-08-14T19:00Z');
function sample(kind='rain'){
  const rain=kind==='rain', offset=rain?19800:0;
  const time=Q.dates(now,offset,rain?0:7,rain?7:10);
  const key=rain?'precipitation_sum_ecmwf_ifs025':'river_discharge';
  return {latitude:30,longitude:79,timezone:rain?"Asia/Kolkata":"GMT",utc_offset_seconds:offset,daily_units:{[key]:rain?'mm':'m³/s'},daily:{time,[key]:time.map((_,i)=>i)}};
}
const rain='precipitation_sum_ecmwf_ifs025';
test('preserve true zero, IST midnight and incomplete rainfall totals',()=>{
  const r=sample();
  assert.equal(r.daily.time[0],'2026-08-15');
  assert.equal(Q.total([0,0,0,0,0,0,0]),0);
  assert.equal(Q.total([4,2,null,1,0,6,3]),null);
  r.daily[rain].splice(2,1);r.daily.time.splice(2,1);
  const m=Q.model([r,sample()],'rain',2,now);
  const [{avg}]=Q.rainModels(m.rows,[0,1],[rain]);
  assert.deepEqual(avg,[0,1,null,3,4,5,6]);
  assert.equal(Q.total(avg),null);
  assert.equal(m.partial,true);
});
test('a tiny negative from file compression is zero; larger negatives and negative flow are refused',()=>{
  const r=sample();r.daily[rain][2]=-0.1;r.daily[rain][3]=-0.5;
  const m=Q.model([r],'rain',1,now);
  assert.deepEqual(m.rows[0].daily[rain],[0,1,0,0,4,5,6]);
  r.daily[rain][2]=-0.6;
  assert.throws(()=>Q.model([r],'rain',1,now),/Invalid variable/);
  const f=sample('flow');f.daily.river_discharge[8]=-0.1;
  assert.throws(()=>Q.model([f],'flow',1,now),/Invalid variable/);
});
test('missing historical discharge does not shift today UTC, missing today stays null',()=>{
  const f=sample('flow');
  f.daily.river_discharge[4]=null;
  let row=Q.model([f],'flow',1,now).rows[0];
  assert.equal(row.daily.time[7],'2026-08-14');
  assert.equal(row.daily.river_discharge[7],7);
  f.daily.river_discharge.splice(7,1);f.daily.time.splice(7,1);
  row=Q.model([f],'flow',1,now).rows[0];
  assert.equal(row.daily.river_discharge[7],null);
  assert.equal(row.daily.river_discharge[8],8);
});
test('reject wrong units, variables, mismatched lengths, invalid locations, timezones, expired series and duplicate dates',()=>{
  for(const wrong of [r=>r.daily_units[rain]='cm',r=>delete r.daily[rain],r=>r.daily.time.pop(),r=>r.latitude=100,r=>r.utc_offset_seconds=0,r=>r.daily.time[1]=r.daily.time[0]]){
    const r=sample();wrong(r);assert.throws(()=>Q.model([r],'rain',1,now));
  }
  assert.throws(()=>Q.model([sample()],'rain',1,now+864000000));
});
const empty={type:'FeatureCollection',features:[],metadata:{generated:now,count:0,status:200}};
test('USGS empty differs from HTTP 200 errors or absent arrays',()=>{
  assert.deepEqual(Q.events('u',empty,now).features,[]);
  for(const data of [{error:'upstream'},null,{...empty,features:null},{...empty,metadata:{}},{...empty,error:true}]){
    assert.throws(()=>Q.events('u',data,now));
  }
});
test('deduplicate by provider ID, prefer latest event revision, reject bad coordinates',()=>{
  const e={id:'us01',geometry:{type:'Point',coordinates:[0,0,12]},properties:{time:now-100,updated:now,mag:5,url:'https://earthquake.usgs.gov/'}};
  const j={...empty,features:[e,{...e,properties:{...e.properties,updated:now-1}}],metadata:{...empty.metadata,count:2}};
  assert.deepEqual(Q.events('u',j,now).features,[e]);
  e.geometry.coordinates[0]=181;
  assert.throws(()=>Q.events('u',j,now));
});
test('GDACS and EONET require correct array fields',()=>{
  assert.throws(()=>Q.events('g',{features:{}}));
  assert.throws(()=>Q.events('e',{events:[{}]}));
  assert.equal(Q.events('e',{events:[],next:'page2'}).partial,true);
});
test('older, failed or future snapshots cannot overwrite the last good version',()=>{
  const s=Q.snapshot();
  assert.ok(s.put('g',empty,now,now));
  assert.ok(!s.put('g',{},now-1,now+1));
  assert.ok(!s.put('g',{},now+2,now+1));
  assert.ok(!s.put('g',null,now+1,now+1));
  assert.strictEqual(s.read('g').value,empty);
  assert.ok(s.put('g',{},now+2,now+3));
});
test('alert expiry, deduplication and incomplete response',()=>{
  const item={state:'S',sender:'IMD',event:'rain',severity:'test',headline:'fixture',expires:new Date(now+100).toISOString()};
  const j={fetched:new Date(now).toISOString(),alerts:[item,item],failed:[]};
  assert.equal(Q.alerts(j,['S'],now).length,1);
  assert.equal(Q.alerts(j,['S'],now+100).length,0);
  assert.throws(()=>Q.alerts({...j,failed:null},['S'],now));
});
test('hidden tabs pause polls and concurrent runs cannot overlap',async()=>{
  const doc=new EventTarget();doc.hidden=true;
  let n=0,done;
  const stop=Q.poll(()=>new Promise(resolve=>{done=resolve;n++;}),1000,doc);
  assert.equal(n,0);doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(n,1);done();stop();
});
test('BIPAD sentinel count triggers a bounded confirmation page',async()=>{
  const slides=require('../assets/landslides.js');
  const r={id:1,hazard:17,incidentOn:new Date(now).toISOString(),approved:true,verified:true,point:{type:'Point',coordinates:[85,28]}};
  const calls=[];
  const result=await slides.loadNepal(async u=>{
    calls.push(u);
    return {count:Number.MAX_SAFE_INTEGER+1,next:'more',results:calls.length===1?[r]:[]};
  },now-86400000,now);
  assert.equal(result.partial,false);assert.equal(result.records.length,1);
  assert.match(calls[1],/offset=1$/);
});
test('a short BIPAD page followed by a failure remains partial',async()=>{
  const slides=require('../assets/landslides.js');
  let i=0;
  const r={id:1,hazard:17,incidentOn:new Date(now).toISOString(),approved:true,verified:true,point:{type:'Point',coordinates:[85,28]}};
  const result=await slides.loadNepal(async()=>{
    if(i++)throw Error('timeout');
    return {count:2,next:'more',results:[r]};
  },now-86400000,now);
  assert.equal(result.partial,true);assert.equal(result.records.length,1);
});
test('relay rejects stale and stripped copies and preserves provider units for a valid full copy',()=>{
  const a=sample();
  for(const k of ['precipitation_sum_icon_seamless','precipitation_sum_gfs_seamless']){
    a.daily[k]=a.daily[rain];a.daily_units[k]='mm';
  }
  const good={points:[[30,79]],fetched:new Date(now).toISOString(),r:[a]};
  const whole=Q.relayRows(good,good.points,now);
  assert.equal(whole.rows.length,1);assert.equal(whole.partial,false);
  // A model run that ends before the last day: the gap stays a gap and is reported.
  const short=structuredClone(good);short.r[0].daily.precipitation_sum_icon_seamless[6]=null;
  const gap=Q.relayRows(short,short.points,now);
  assert.equal(gap.partial,true);assert.equal(gap.rows[0].daily.precipitation_sum_icon_seamless[6],null);
  assert.throws(()=>Q.relayRows(good,good.points,now+4*3600000));
  assert.throws(()=>Q.relayRows({...good,r:[{daily:a.daily}]},good.points,now));
});

function envelope(){
  const r=sample();
  return {fetched:new Date(now).toISOString(),points:[[30,79]],r:[r]};
}
test('reject a missing or conflicting zone, a wrong point set, and provider errors',()=>{
  for(const change of [j=>delete j.r[0].timezone,j=>j.r[0].timezone='UTC',
    j=>j.points[0]=[30,78],j=>j.error=true,j=>j.r[0].daily_units[rain]='cm']){
    const j=envelope();change(j);
    assert.throws(()=>Q.relayRows(j,[[30,79]],now));
  }
  const j=envelope();
  j.timezone=j.r[0].timezone;delete j.r[0].timezone;
  assert.equal(Q.relayRows(j,j.points,now).rows[0].timezone,'Asia/Kolkata');
});
test('IST midnight across a year boundary selects dates from either eight-day response',()=>{
  const n=Date.parse('2026-12-31T18:30:00Z');
  for(const back of [0,1]){
    const j=envelope(),d=j.r[0].daily;
    j.fetched=new Date(n).toISOString();
    d.time=Q.dates(n,19800,back,8-back);
    d[rain]=d.time.map((_,i)=>i);
    const r=Q.relayRows(j,j.points,n).rows[0];
    assert.equal(r.daily.time[0],'2027-01-01');
    assert.equal(r.daily.time[6],'2027-01-07');
    assert.equal(Q.total(r.daily[rain]),21+7*back);
  }
});
test('component times remain distinct and invalid service metadata gives no issue time',()=>{
  const j=envelope(),ts=h=>new Date(now-h*3600000).toISOString();
  j.service_runs=['ncep_gfs025','ncep_gfs013'].map((grid,i)=>({grid,model:'gfs_seamless',latest_run:ts(12-i*6),available:ts(2)}));
  const read=()=>Q.relayRows(j,j.points,now).runs;
  assert.deepEqual(read().map(x=>x.latest_run),[ts(12),ts(6)]);
  j.service_runs[0].available=ts(-1);
  assert.equal(read().length,1);
  j.service_runs[1].available=ts(8);
  assert.deepEqual(read(),[]);
});
test('coverage identifies the missing model, point count and date without losing zeros',()=>{
  const rows=[sample(),sample()],models=[['ecmwf_ifs025','ECMWF'],['icon_seamless','ICON']];
  rows[0].daily[rain][6]=null;
  const info=Q.coverage(rows,models);
  assert.deepEqual(info[0].missing,[{day:'2026-08-21',points:1}]);
  assert.equal(info[1].missing.length,7);
  assert.equal(info[1].missing[0].points,2);
});
