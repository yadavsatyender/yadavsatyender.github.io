/* Pure provider checks shared by the live pages and offline regression tests. */
(function(root){
'use strict';
const DAY=86400000, MIN=60000;
/* Compressed model files can give a dry day a tiny negative amount (ECMWF: treat as zero). A day from this limit up to
   zero is read as zero; anything lower is still refused. The limit is ours, in mm a day; alerts/worker.js uses the same. */
const TINY=-0.5;
function requireValue(ok,why){if(!ok)throw new Error(why);}
const finite=Number.isFinite;
const instant=x=>finite(x)&&finite(new Date(x).getTime());
const point=c=>Array.isArray(c)&&finite(c[0])&&finite(c[1])&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
const day=t=>new Date(t).toISOString().slice(0,10);
const validDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&finite(Date.parse(s))&&day(Date.parse(s))===s;
function dates(now,offset,back,ahead){
  return Array.from({length:back+ahead},(_,i)=>day(now+offset*1000+(i-back)*DAY));
}
function timestamp(s){
  return typeof s==='string'&&validDay(s.slice(0,10))&&/(Z|[+-]\d\d:?\d\d)$/i.test(s)&&finite(Date.parse(s));
}
function gdTime(s){
  return typeof s==='string'&&!/(Z|[+-]\d\d:?\d\d)$/i.test(s)?s+'Z':s;
}
function model(rows,kind,size,now=Date.now()){
  const rain=kind==='rain', offset=rain?19800:0;
  const target=dates(now,offset,kind==='flow'?7:0,rain?7:10);
  requireValue(Array.isArray(rows)&&rows.length===size&&size>0,'Location count mismatch');
  let partial=false;
  const normal=rows.map((row,index)=>{
    const d=row?.daily, t=d?.time;
    requireValue(point([row?.longitude,row?.latitude])&&row.utc_offset_seconds===offset,'Invalid location or timezone');
    if(rain)requireValue(['Asia/Kolkata','Asia/Calcutta'].includes(row.timezone),'Missing or inconsistent Indian timezone');
    if(row.location_id!=null)requireValue(row.location_id===index,'Unexpected location order');
    requireValue(Array.isArray(t)&&t.length&&t.every((s,i)=>validDay(s)&&(!i||s>t[i-1])),'Invalid or duplicate forecast dates');
    requireValue(t.some(s=>target.includes(s)&&s>=day(now+offset*1000)),'Forecast outside current window');
    const keys=Object.keys(d).filter(k=>rain?/^precipitation_sum_(ecmwf_ifs025|gfs_seamless|icon_seamless)$/.test(k):
      kind==='flow'?k==='river_discharge':/^river_discharge(_member\d+)?$/.test(k));
    requireValue(keys.length>0&&(kind!=='ens'||keys.some(k=>k.includes('_member'))),'Expected variable missing');
    if(keys.length!==(rain?3:kind==='ens'?51:1))partial=true;
    const daily={time:target};
    for(const k of keys){
      requireValue(row.daily_units?.[k]===(rain?'mm':'m³/s'),'Unexpected or unknown unit');
      requireValue(Array.isArray(d[k])&&d[k].length===t.length&&d[k].every(v=>v===null||(finite(v)&&v>=(rain?TINY:0))),'Invalid variable or date alignment');
      daily[k]=target.map(s=>d[k][t.indexOf(s)]??null).map(v=>v<0?0:v);
      if(daily[k].includes(null))partial=true;
    }
    return {...row,daily};
  });
  requireValue(normal.some(r=>Object.entries(r.daily).some(([k,a])=>k!=='time'&&a.slice(kind==='flow'?7:0).some(finite))),'No usable forecast values');
  return {rows:normal,partial};
}
// Relay may retain units and UTC offset per row or once for a homogeneous batch.
// Never assume the requested coordinates are the returned model grid cell.
function relayRows(j,pts,now=Date.now()){
  requireValue(timestamp(j?.fetched)&&Date.parse(j.fetched)<=now&&now-Date.parse(j.fetched)<=3*3600000,'Relay timestamp unavailable or stale');
  const pair=p=>Array.isArray(p)&&p.length===2&&point([p[1],p[0]]);
  requireValue(!j.error&&Array.isArray(j.r)&&Array.isArray(j.points)&&j.points.every(pair)&&
    j.points.length===j.r.length&&pts.every(pair)&&pts.length===j.points.length&&
    new Set(pts.map(p=>p.join(','))).size===pts.length,'Incomplete relay');
  const source=j.r.map(r=>({...r,timezone:r.timezone??j.timezone,daily_units:r.daily_units??j.daily_units,
    utc_offset_seconds:r.utc_offset_seconds??j.utc_offset_seconds}));
  const a=model(source,'rain',j.points.length,now);
  const byPoint=new Map(j.points.map((p,i)=>[p.join(','),a.rows[i]]));
  const rows=pts.map(p=>byPoint.get(p.join(',')));
  requireValue(rows.every(Boolean)&&byPoint.size===j.points.length,'Incomplete relay');
  // A model run can end before the last day. Asking Open-Meteo directly would return the same gap.
  return {rows,partial:a.partial,runs:relayRuns(j)};
}
// The API can combine data from several runs. Keep component times distinct.
function relayRuns(j){
  const components=[
    ['ecmwf_ifs025','ecmwf_ifs025','ECMWF IFS'],
    ['gfs_seamless','ncep_gfs025','GFS 0.25°'],
    ['gfs_seamless','ncep_gfs013','GFS 0.13°'],
    ['icon_seamless','dwd_icon','ICON']
  ];
  if(!Array.isArray(j.service_runs))return [];
  return components.flatMap(([model,grid,label])=>{
    const matches=j.service_runs.filter(m=>m?.grid===grid&&m.model===model);
    if(matches.length!==1)return [];
    const {latest_run,available}=matches[0];
    if(!timestamp(latest_run)||!timestamp(available)||Date.parse(latest_run)>Date.parse(available)||
      Date.parse(available)>Date.parse(j.fetched))return [];
    return [{model,grid,label,latest_run,available}];
  });
}
function coverage(rows,models){
  const days=rows[0].daily.time;
  return models.map(([id,name])=>{
    const key='precipitation_sum_'+id;
    const missing=days.flatMap((day,i)=>{
      const n=rows.filter(row=>!finite(row.daily[key]?.[i])).length;
      return n?[{day,points:n}]:[];
    });
    return {name,missing};
  });
}
function rainModels(rows,indices,keys){
  return keys.flatMap(key=>{
    const pts=indices.map(i=>rows[i]?.daily?.[key]);
    if(!pts.length||pts.some(p=>!p))return [];
    const avg=pts[0].map((_,i)=>pts.every(p=>finite(p[i]))?pts.reduce((s,p)=>s+p[i],0)/pts.length:null);
    return [{avg,pts,key}];
  });
}
function total(values){
  return values.length===7&&values.every(finite)?values.reduce((a,b)=>a+b,0):null;
}
function events(k,j,now=Date.now()){
  const key=k==='e'?'events':'features', rows=j?.[key];
  requireValue(Array.isArray(rows)&&!j.error,'Missing '+key+' or error response');
  if(k==='u'){
    const m=j.metadata;
    requireValue(j.type==='FeatureCollection'&&m?.status===200&&instant(m.generated)&&m.generated<=now&&m.count===rows.length,'Invalid USGS metadata or count');
  }
  const seen=new Map();
  let partial=!!j.next||!!j.partial||(k==='e'&&rows.length>=120);
  for(const item of rows){
    const p=item?.properties, geo=item?.geometry;
    let id, rev=0;
    if(k==='u'){
      requireValue(p?.alert==null||['green','yellow','orange','red'].includes(p.alert),'Unknown PAGER level');
      requireValue(typeof item?.id==='string'&&item.id&&geo?.type==='Point'&&point(geo.coordinates)&&finite(geo.coordinates[2])&&
        finite(p?.mag)&&p.mag>=4.5&&instant(p.time)&&p.time<=now&&typeof p.url==='string'&&/^https?:\/\//.test(p.url),'Invalid USGS event');
      id=item.id; rev=p.updated??p.time;
      requireValue(instant(rev)&&rev>=p.time,'Invalid revision time');
      if(p.time<now-7*DAY)continue;
    }else if(k==='e'){
      requireValue(typeof item?.id==='string'&&item.id&&typeof item.title==='string'&&Array.isArray(geo)&&geo.length&&
        Array.isArray(item.categories)&&['floods','severeStorms'].includes(item.categories[0]?.id),'Invalid EONET record');
      for(const g of geo){
        requireValue(timestamp(g.date)&&(g.type==='Point'?point(g.coordinates):g.type==='Polygon'&&point(g.coordinates?.[0]?.[0])),'Invalid EONET geometry or observation');
      }
      id=item.id; rev=Date.parse(geo.at(-1).date);
      requireValue(geo.every((g,i)=>!i||Date.parse(g.date)>=Date.parse(geo[i-1].date)),'Unordered EONET observations');
    }else{
      requireValue(p&&['FL','DR','TC'].includes(p.eventtype)&&p.eventid!=null&&typeof p.name==='string'&&typeof (p.severitydata?.severitytext??'')==='string'&&typeof (p.country??'')==='string'&&geo?.type==='Point'&&point(geo.coordinates)&&
        timestamp(gdTime(p.todate))&&timestamp(gdTime(p.fromdate))&&['Green','Orange','Red'].includes(p.alertlevel),'Invalid GDACS record');
      id=p.eventtype+p.eventid; rev=Date.parse(gdTime(p.todate));
    }
    if(!seen.has(id)||seen.get(id).rev<rev)seen.set(id,{item,rev});
  }
  if(rows.length&&!seen.size)partial=true;
  return {...j,[key]:Array.from(seen.values(),v=>v.item),duplicates:rows.length-seen.size,partial};
}
function alerts(j,states,now=Date.now()){
  requireValue(timestamp(j?.fetched)&&Date.parse(j.fetched)<=now&&Array.isArray(j.alerts)&&
    Array.isArray(j.failed)&&j.failed.every(x=>states.includes(x)),'Invalid alert envelope');
  const unique=new Map();
  for(const a of j.alerts){
    requireValue(states.includes(a?.state)&&timestamp(a.expires)&&['sender','event','severity','headline'].every(k=>typeof a[k]==='string'),'Invalid alert');
    if(Date.parse(a.expires)>now)unique.set(JSON.stringify([a.state,a.identifier||a.headline,a.expires]),a);
  }
  return Array.from(unique.values());
}
function snapshot(){
  const entries=new Map();
  return {
    read:k=>entries.get(k),
    put(k,value,sourceTime,checked=Date.now()){
      const prev=entries.get(k);
      if(!value||!instant(checked)||!instant(sourceTime)||sourceTime>checked||prev&&(prev.sourceTime>sourceTime||prev.checked>checked))return false;
      entries.set(k,{value,sourceTime,checked});
      return true;
    }
  };
}
// Use one serial loop per provider. Resume due work after a hidden tab returns.
function poll(fn,ms,doc=document,windowKey=()=>null){
  let due=0,running=false,previous=null;
  async function tick(){
    if(doc.hidden||running)return;
    const key=windowKey();
    if(Date.now()<due&&key===previous)return;
    previous=key;running=true;
    try{await fn();}finally{due=Date.now()+ms;running=false;}
  }
  const timer=setInterval(tick,Math.min(ms,MIN));
  doc.addEventListener('visibilitychange',tick);
  tick();
  return ()=>{clearInterval(timer);doc.removeEventListener('visibilitychange',tick);};
}
const cooldown=new Map();
async function read(url,timeout=20000,text=false){
  const host=new URL(url,globalThis.location?.href).host;
  if(cooldown.get(host)>Date.now())throw Error('Rate limited');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);
  try{
    const r=await fetch(url,{signal:ctl.signal,cache:'no-store'});
    if(!r.ok){
      const h=r.headers.get('Retry-After');
      if(h)cooldown.set(host,/^\d+$/.test(h)?Date.now()+Number(h)*1000:Date.parse(h));
      throw Error('HTTP '+r.status);
    }
    return await (text?r.text():r.json());
  }finally{clearTimeout(timer);}
}
const api={model,relayRows,coverage,dates,total,rainModels,events,alerts,poll,snapshot,read,timestamp};
if(typeof module==='object')module.exports=api;
else root.HazQuality=api;
})(globalThis);
