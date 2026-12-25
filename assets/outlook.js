/* River outlook for eight Uttarakhand places. Shared by hub.html and himalaya.html.
   Usage: RiverOutlook(element, {hindi: true})

   Total precipitation includes the water equivalent of snow. Seven Indian calendar
   days, averaged over sample points in each upstream basin for each model.
   River: GloFAS river flow (via the Open-Meteo flood API): the past week, then the next 10 days from
   the 51-member ensemble. Flow is compared with the model's own 1997-2025 history: the normal range
   for the time of year, and flood levels reached on average once in 2, 5 and 20 years
   (assets/data/river-climate.json, built by tools/build_river_climate.py). */
(function(){
'use strict';
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
// Each place uses the nearest GloFAS grid cell on the main river (checked 16 Dec 2026).
// Keep in step with SITES in tools/build_river_climate.py.
// Tapovan and Barkot added 17 Dec 2026 (main-river cells chosen by comparing monsoon flow in nearby cells;
// the Joshimath cell lies below the Dhauliganga confluence at Vishnuprayag, so it includes Tapovan's flow).
// Order: Alaknanda system downstream, Bhagirathi, Ganga, Yamuna, then the Kumaon rivers.
var SITES=[
  {n:'Tapovan',r:'Dhauliganga',lat:30.475,lng:79.625},
  {n:'Joshimath',r:'Alaknanda',lat:30.575,lng:79.525},
  {n:'Rudraprayag',r:'Alaknanda and Mandakini',lat:30.275,lng:78.925},
  {n:'Uttarkashi',r:'Bhagirathi',lat:30.725,lng:78.425},
  {n:'Devprayag',r:'Ganga',lat:30.125,lng:78.575},
  {n:'Barkot',r:'Yamuna',lat:30.825,lng:78.175},
  {n:'Bageshwar',r:'Saryu',lat:29.775,lng:79.775},
  {n:'Dharchula',r:'Kali',lat:29.875,lng:80.525}
];
var PAST=7, AHEAD=10;
var RELAY='https://himalaya-alerts.yadavsatyender.workers.dev';
var MODELS=[['ecmwf_ifs025','ECMWF'],['gfs_seamless','GFS'],['icon_seamless','ICON']];
// Retain the existing 24-hour amount bands, without inferring the precipitation phase.
const AMOUNTS=[204.5,115.6,64.5,15.6];
var FLOOD=['20','5','2'];

/* ---------- Data status (assets/srcstatus.js) ----------
   Service run times are context only. The response has no per-value issue time. */
var MIN=6e4, H=36e5;
var META={ecmwf:['https://api.open-meteo.com/data/ecmwf_ifs025/static/meta.json'],
  gfs:['https://api.open-meteo.com/data/ncep_gfs025/static/meta.json','https://api.open-meteo.com/data/ncep_gfs013/static/meta.json'],
  icon:['https://api.open-meteo.com/data/dwd_icon/static/meta.json'],
  glofas:['https://flood-api.open-meteo.com/data/glofas_forecast_v4/static/meta.json']};
var RUNNAME={ecmwf:'ECMWF IFS run',gfs:'GFS run',icon:'ICON run',glofas:'GloFAS run'};
function getMeta(keys){
  var out={};
  return Promise.all(keys.map(function(k){
    return Promise.all(META[k].map(function(u){return Q.read(u).catch(function(){return null;});}))
      .then(function(ms){
        if(ms.some(function(m){return !m||!m.last_run_initialisation_time;}))return;
        var init=ms[0].last_run_initialisation_time;
        if(ms.some(function(m){return m.last_run_initialisation_time!==init;}))return; // parts of one model disagree: say nothing
        out[k]={init:init*1000,avail:Math.max.apply(null,ms.map(function(m){return (m.last_run_availability_time||0)*1000;})),every:ms[0].update_interval_seconds*1000};
      });
  })).then(function(){return out;});
}
function span(days,what){return days&&days.length?day(days[0],true)+' to '+day(days[days.length-1],true)+' ('+what+')':null;}
/* Freshness: whichever is furthest past its limit, the copy's age or the oldest forecast run's */
function worst(pairs){
  var best=null;
  pairs.forEach(function(p){if(!p||!p[0])return;var r=(Date.now()-Date.parse(p[0]))/p[1];if(!isNaN(r)&&(!best||r>best.r))best={r:r,from:p[0],max:p[1]};});
  return best;
}

function median(a){var s=a.slice().sort(function(x,y){return x-y;}),n=s.length;return n?(n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2):null;}
function quant(a,p){var s=a.slice().sort(function(x,y){return x-y;}),k=(s.length-1)*p,f=Math.floor(k);return s[f]+((s[Math.min(f+1,s.length-1)]-s[f])*(k-f));}
function day(t,withMonth){var d=new Date(t+'T00:00:00Z');return d.toLocaleString('en-GB',{weekday:'short',timeZone:'UTC'})+(withMonth?' '+d.getUTCDate()+' '+d.toLocaleString('en-GB',{month:'short',timeZone:'UTC'}):'');}

/* Rain bars: the darker bar is the middle of the three models, the pale bar the highest */
function bars(mid,top,max){
  var w=84,h=30,bw=w/mid.length,s='<svg class="spark" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">';
  function H(v){return max>0?Math.max(1,v/max*(h-2)):1;}
  mid.forEach(function(v,i){
    if(v===null)return;
    var x=(i*bw+1).toFixed(1),bwid=(bw-2).toFixed(1);
    s+='<rect x="'+x+'" y="'+(h-H(top[i])).toFixed(1)+'" width="'+bwid+'" height="'+H(top[i]).toFixed(1)+'" rx="1" style="fill:var(--lake-fill)" fill-opacity=".35"/>';
    s+='<rect x="'+x+'" y="'+(h-H(v)).toFixed(1)+'" width="'+bwid+'" height="'+H(v).toFixed(1)+'" rx="1" style="fill:var(--lake-fill)"/>';
  });
  return s+'</svg>';
}
/* Day of year 1..365 with 29 February folded into 28 February, as in the build tool */
function doyOf(t){
  var y=+t.slice(0,4),m=+t.slice(5,7),d=+t.slice(8,10); if(m===2&&d===29)return 59;
  var n=Math.round((Date.UTC(y,m-1,d)-Date.UTC(y,0,1))/864e5)+1, leap=(y%4===0&&y%100!==0)||y%400===0;
  return leap&&m>2?n-1:n;
}
function clim(c,key,t){var x=(doyOf(t)-1)/c.step,i=Math.floor(x),f=x-i,a=c[key][i%c[key].length],b=c[key][(i+1)%c[key].length];return a+(b-a)*f;}

/* River chart: normal range (shaded), median (dashed), forecast range of the middle half of the
   ensemble (pale silt), flow line, a tick at today, and the 2-year flood level when flow comes near it */
function riverLine(R,c){
  var t=R.t,q=R.q,n=t.length,w=180,h=44,lo=[],md=[],hi=[];
  if(c)t.forEach(function(d){lo.push(clim(c,'p10',d));md.push(clim(c,'p50',d));hi.push(clim(c,'p90',d));});
  var vals=q.filter(function(v){return v!=null;}).concat(hi),i;
  if(R.e)for(i=0;i<n;i++)if(R.e[i])vals.push(R.e[i][1]);
  var top0=Math.max.apply(null,vals), fl=c&&c.flood?c.flood['2']:null, showFl=fl&&top0>=0.6*fl;
  var top=Math.max(top0,showFl?fl:0)*1.08||1;
  function X(k){return (k/(n-1)*w).toFixed(1);} function Y(v){return (h-1-v/top*(h-3)).toFixed(1);}
  var s='<svg class="spark rl" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">';
  if(c){
    s+='<polygon points="'+hi.map(function(v,k){return X(k)+','+Y(v);}).concat(lo.map(function(v,k){return X(k)+','+Y(v);}).reverse()).join(' ')+'" style="fill:var(--lake-fill)" fill-opacity=".45"/>';
    s+='<polyline points="'+md.map(function(v,k){return X(k)+','+Y(v);}).join(' ')+'" fill="none" style="stroke:var(--scree)" stroke-width="1" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>';
  }
  if(R.e){
    var up=[],dn=[];
    for(i=R.today;i<=n;i++){
      if(R.e[i]){up.push(X(i)+','+Y(R.e[i][1]));dn.unshift(X(i)+','+Y(R.e[i][0]));}
      else{
        if(up.length>1)s+='<polygon points="'+up.concat(dn).join(' ')+'" style="fill:var(--silt)" fill-opacity=".22"/>';
        up=[];dn=[];
      }
    }
  }
  if(showFl)s+='<line x1="0" x2="'+w+'" y1="'+Y(fl)+'" y2="'+Y(fl)+'" style="stroke:var(--silt)" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>';
  if(R.today>0)s+='<line x1="'+X(R.today)+'" x2="'+X(R.today)+'" y1="2" y2="'+h+'" style="stroke:var(--scree)" stroke-width="1" vector-effect="non-scaling-stroke"/>';
  s+='<path d="'+q.map((v,k)=>v==null?'':(q[k-1]==null?'M':'L')+X(k)+','+Y(v)).join(' ')+'" fill="none" style="stroke:var(--silt)" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  return s+'</svg>';
}
function season(t){var d=+t.slice(8,10),m=new Date(t+'T00:00:00Z').toLocaleString('en-GB',{month:'long',timeZone:'UTC'});return (d<=10?'early ':d<=20?'mid‑':'late ')+m;}

/* Hindi status lines (opt.hindi) for field users. The flood-level lines are new (17 Dec 2026):
   Satyender checks the wording before they are published. */
var HI={
  rec:'1997 के बाद सबसे अधिक बहाव',
  now:function(T){return 'आज '+T+' वर्षीय बाढ़ स्तर से ऊपर';},
  likely:function(T){return T+' वर्षीय बाढ़ स्तर पार होने की प्रबल संभावना';},
  poss:'2 वर्षीय बाढ़ स्तर तक पहुँचने की संभावना',
  hi:'इस समय के लिए सामान्य से अधिक',
  low:'इस समय के लिए सामान्य से कम',
  ok:'इस समय के लिए सामान्य'
};

/* River status for today and the next 10 days, against the model's own flood levels.
   With the ensemble, a level is 'likely' when at least half of the forecasts peak above it, and the
   2-year level 'possible' when at least 1 in 5 do (the way GloFAS reports flood probability).
   Without it, the single forecast's peak is used. */
function status(R,c,hindi){
  if(!c)return '';
  if(R.q.slice(R.today).some(v=>v==null)||R.partialEnsemble)return '<span class="lvl">Incomplete outlook · category withheld</span>';
  var t=R.t,q=R.q,from=R.today,i,peak=-1,pk=from,hiF=false,low=true;
  for(i=from;i<q.length;i++){
    if(q[i]==null)continue;
    if(q[i]>peak){peak=q[i];pk=i;}
    if(q[i]>clim(c,'p90',t[i]))hiF=true;
    if(q[i]>=clim(c,'p10',t[i]))low=false;
  }
  var P=R.peaks, mp=P?median(P):peak, n=P?P.length:0;
  function share(v){return P?P.filter(function(p){return p>=v;}).length:0;}
  function lvl(v){var T=null;if(c.flood&&v!=null)FLOOD.forEach(function(k){if(!T&&v>=c.flood[k])T=k;});return T;}
  var now=lvl(q[from]), T=lvl(mp), poss=!T&&P&&c.flood&&share(c.flood['2'])/n>=0.2;
  var rec=mp>c.max||q[from]>c.max;
  var when=season(t[from]), out, hin, count='', strong=true;
  if(rec){out='Above the highest flow since '+c.from;hin=HI.rec;}
  else if(T&&(!now||+T>+now)){out=(P?'Likely to pass':'Forecast to pass')+' the '+T+'-year flood level';hin=HI.likely(T);if(P)count=share(c.flood[T])+' of '+n+' forecasts reach it';}
  else if(now){out='Above the '+now+'-year flood level today';hin=HI.now(now);}
  else if(poss){out='May reach the 2-year flood level';hin=HI.poss;count=share(c.flood['2'])+' of '+n+' forecasts reach it';}
  else{strong=false;
    if(hiF){out='High for '+when;hin=HI.hi;}
    else if(low){out='Low for '+when;hin=HI.low;}
    else{out='Normal for '+when;hin=HI.ok;}}
  R.group=rec||T||now?'fl':(poss||hiF)?'w':'n';
  R.says=out;
  var cls='lvl'+(strong||hiF?' hi':'');
  var html='<span class="'+cls+'">'+out+'</span>';
  if(hindi)html+='<span class="'+cls+'" lang="hi">'+hin+'</span>';
  if(count)html+='<span class="lvl">'+count+'</span>';
  if(pk>from&&peak>q[from]*1.1)html+='<span class="lvl">Rising to '+Math.round(peak)+' m³/s <span class="nw">by '+day(t[pk],true)+'</span></span>';
  if(R.e&&R.e[pk]){var sp=(R.e[pk][3]-R.e[pk][2])/Math.max(peak,1);if(sp>0.5)html+='<span class="lvl">Forecasts differ widely</span>';}
  return html;
}

// Summarise complete models only. The daily bars can include shorter series.
function rainCell(R,place){
  const complete=R.models.filter(m=>Q.total(m.avg)!==null);
  const coverage=R.models.map(m=>m.avg.filter(Number.isFinite).length);
  const modelName=m=>MODELS[rainKeys.indexOf(m.key)][1];
  const detail='<details><summary aria-label="Model totals for '+esc(place)+'">Model totals</summary>'+MODELS.map(([id,name])=>{
    const m=R.models.find(m=>m.key==='precipitation_sum_'+id);
    const total=m?Q.total(m.avg):null;
    return '<span class="lvl">'+name+' · '+(total===null?
      (m?m.avg.filter(Number.isFinite).length:0)+'/7 days, withheld':total.toFixed(1)+' mm')+'</span>';
  }).join('')+'</details>';
  if(!complete.length)return '<span class="lvl">Incomplete · '+Math.max(...coverage)+'/7 days at best. Total withheld.</span>'+detail;
  const tots=complete.map(m=>Q.total(m.avg));
  var lo=Math.min.apply(null,tots),hi=Math.max.apply(null,tots),mid=median(tots);
  var agree=hi-lo<=Math.max(5,0.3*hi);
  var s='<b class="rt">'+(agree?Math.round(mid)+' mm':Math.round(lo)+'–'+Math.round(hi)+' mm')+'</b>';
  if(complete.length!==MODELS.length)s+='<span class="lvl">Partial · '+complete.length+'/3 complete · '+complete.map(modelName).join(', ')+'</span>';
  if(!agree)s+='<span class="lvl">Models differ</span>';
  let best=null;
  for(const model of complete){
    R.t.forEach((date,i)=>{
      const values=model.pts.map(p=>p[i]);
      const band=AMOUNTS.find(n=>values.some(v=>v>=n));
      if(!band)return;
      const count=values.filter(v=>v>=band).length;
      if(!best||band>best.band||(band===best.band&&count>best.count)){
        best={date,band,count,n:values.length,name:modelName(model)};
      }
    });
  }
  if(best){
    const i=R.t.indexOf(best.date);
    // Models with at least one point at this amount on the same day.
    const reach=complete.filter(m=>m.pts.some(p=>p[i]>=best.band)).length;
    const where=best.n===1?'':best.count===best.n?(best.n===2?' at both points':' at all '+best.n+' points'):' at '+best.count+' of '+best.n+' points';
    s+='<span class="lvl'+(best.band>=64.5?' hi':'')+'">'+day(best.date)+': '+best.band+' mm or more'+where+' ('+best.name+')'+
      (complete.length>1?'. Reached by '+(reach===complete.length?(reach===2?'both':'all '+reach):reach+' of '+complete.length)+' models':'')+'</span>';
  }
  return s+detail;
}

/* Map: each place's own part of the upstream basins (HydroBASINS, generalised), shaded by its river
   status. No state or national boundaries are drawn. Label sides avoid collisions between near places. */
var SIDE={Tapovan:'e',Joshimath:'w',Rudraprayag:'e',Uttarkashi:'e',Barkot:'n',Devprayag:'w',Bageshwar:'w',Dharchula:'e'};
var GROUP={fl:'Flood level likely or passed',w:'Flood level possible, or high for the time of year',n:'Normal or low for the time of year',x:'No forecast'};
function basinMap(B,rows){
  var m=B.map,s='<svg class="omap-svg" viewBox="-4 -4 '+(m.w+8)+' '+(m.h+8)+'" role="img" aria-label="Map of the upstream basins of the eight places, shaded by river status: '
    +rows.map(function(o){return esc(o.s.n)+', '+(GROUP[o.R.group||'x']).toLowerCase();}).join('; ')+'">';
  var pl={};B.places.forEach(function(p){pl[p.name]=p;});
  rows.forEach(function(o){var p=pl[o.s.n];if(!p||!p.map.d)return;
    s+='<path class="g-'+(o.R.group||'x')+'" d="'+p.map.d+'"><title>'+esc(o.s.n)+' ('+esc(o.s.r)+'): '+esc(o.R.says||GROUP.x)+'. Own basin area about '+p.map.own_km2.toLocaleString('en-GB')+' km²</title></path>';});
  rows.forEach(function(o){var p=pl[o.s.n];if(!p)return;var x=p.map.at[0],y=p.map.at[1],sd=SIDE[o.s.n]||'e';
    var tx=sd==='n'?x:x+(sd==='e'?6:-6), ty=sd==='n'?y-7:y+3.5, an=sd==='n'?'middle':sd==='e'?'start':'end';
    s+='<circle cx="'+x+'" cy="'+y+'" r="3"/><text x="'+tx+'" y="'+ty+'" text-anchor="'+an+'">'+esc(o.s.n)+'</text>';});
  var u=25/m.km_per_unit, y0=m.h-6;
  s+='<g class="omap-scale"><path d="M4 '+y0+'h'+u.toFixed(1)+'"/><text x="'+(4+u+5).toFixed(1)+'" y="'+(y0+3.5)+'">25 km</text></g>';
  return s+'</svg>';
}

const Q=window.HazQuality;
const rainKeys=MODELS.map(m=>'precipitation_sum_'+m[0]);
function forecastRows(kind,data,n,now){
  const result=Q.model([].concat(data),kind,n,now);
  return {r:result.rows,partial:result.partial,at:new Date().toISOString()};
}
async function rainfall(b,now,onDirect){
  const pts=[], index=new Map();
  function add(p){
    const key=p.join(',');
    if(!index.has(key)){index.set(key,pts.length);pts.push(p);}
    return index.get(key);
  }
  const places=SITES.map(s=>[s.lat,s.lng]);
  const upstream=SITES.map(s=>b?.places.find(p=>p.name===s.n)?.points);
  const basins=upstream.every(list=>list?.length);
  const map=basins?upstream.map(list=>list.map(add)):null;
  // Request a buffer day, then select seven explicit Indian dates from the response.
  function query(list){
    return 'https://api.open-meteo.com/v1/forecast?latitude='+list.map(p=>p[0]).join(',')+
      '&longitude='+list.map(p=>p[1]).join(',')+'&daily=precipitation_sum&forecast_days=8&timezone=Asia%2FKolkata&models='+MODELS.map(m=>m[0]).join(',');
  }
  let reason='';
  if(basins){
    try{
      const j=await Q.read(RELAY+'/rain');
      const {rows,partial,runs}=Q.relayRows(j,pts);
      return {at:new Date().toISOString(),r:rows,partial,map,basins,via:'relay',fetched:j.fetched,runs};
    }catch(e){
      reason='Relay unavailable or incomplete. ';
      if(e.message==='Missing or inconsistent Indian timezone'||e.message==='Invalid location or timezone'||e.message==='Unexpected or unknown unit'){
        reason='Relay lacks verifiable grid, timezone or unit metadata. ';
      }
    }
    onDirect();
    try{
      const r=forecastRows('rain',await Q.read(query(pts)),pts.length,now);
      return {...r,map,basins,via:'direct',reason};
    }catch(e){reason+='Basin coverage unavailable. ';}
  }
  if(!basins)onDirect();
  return {...forecastRows('rain',await Q.read(query(places)),places.length,now),
    via:'places',partial:true,reason:reason+'Point forecasts only.',map:places.map((_,i)=>[i])};
}
function render(el,opt={}){
  const base='https://flood-api.open-meteo.com/v1/flood?latitude='+SITES.map(s=>s.lat).join(',')+
    '&longitude='+SITES.map(s=>s.lng).join(',')+'&daily=river_discharge&timezone=GMT&forecast_days='+AHEAD;
  el.innerHTML='<p class="state-msg">Loading the latest forecasts</p>';
  const box=document.createElement('div');
  el.after(box);
  const SS=SourceStatus(box,{id:opt.hindi?'outlook-himalaya':'outlook'});
  const store=Q.snapshot(), labels={rain:'Total precipitation',flow:'GloFAS river flow',ens:'GloFAS ensemble'};
  const keys=Object.keys(labels);
  for(const k of keys)SS.set(k,{name:labels[k],state:'loading'});
  let lastDay='', shown=null;
  const dayKey=()=>Q.dates(Date.now(),19800,0,1)[0]+Q.dates(Date.now(),0,0,1)[0];
  const local=path=>Q.read('assets/data/'+path).catch(()=>null);
  async function refresh(){
    const now=Date.now();
    const requestDay=dayKey();
    const basins=local('river-basins.json?v=1');
    const river=async k=>forecastRows(k,await Q.read(base+(k==='flow'?'&past_days='+PAST:'&ensemble=true')),SITES.length,now);
    let directMeta;
    const onDirect=()=>{directMeta=getMeta(['ecmwf','gfs','icon']).catch(()=>({}));};
    const [bas,cl,flowMeta,results]=await Promise.all([basins,local('river-climate.json?v=3'),
      getMeta(['glofas']).catch(()=>({})),Promise.allSettled([basins.then(b=>rainfall(b,now,onDirect)),river('flow'),river('ens')])]);
    const meta={...flowMeta,...await directMeta};
    if(dayKey()!==requestDay)return;
    const current={};
    for(const [i,k] of keys.entries()){
      const {value:x,reason:error}=results[i],name=labels[k];
      if(!x){
        const failed=error?.name==='AbortError'||error instanceof TypeError||/^(HTTP|Rate limited)/.test(error?.message);
        SS.set(k,{name,state:failed?'failed':'invalid',note:failed?'No usable response.':error?.message});
        continue;
      }
      const rain=k==='rain', days=x.r[0].daily.time, stamp=x.fetched||x.at;
      const times=[],pairs=[];
      if(x.fetched){times.push(['Relay fetched',stamp,'retrieved']);pairs.push([stamp,3*H]);}
      // Model-wide metadata describes the service, not a guaranteed issue time for this payload.
      const models=x.fetched?[]:rain?['ecmwf','gfs','icon']:['glofas'];
      const runs=x.runs||[];
      // Match the service snapshot to the retrieved copy. Do not attach later runs to it.
      for(const m of runs){
        times.push([m.label+' (service at retrieval)',m.latest_run,'model']);
        pairs.push([m.latest_run,18*H]);
      }
      for(const id of models){
        const m=meta[id];
        if(!m||!Number.isFinite(m.init)||!Number.isFinite(m.avail)||m.avail<m.init||
          m.avail>Date.now()||!(m.every>0)||!Number.isFinite(new Date(m.init).getTime()))continue;
        const iso=new Date(m.init).toISOString();
        times.push([RUNNAME[id]+' (service metadata)',iso,'model']);
        pairs.push([iso,3*m.every]);
      }
      const splitGfs=new Set(runs.filter(m=>m.model==='gfs_seamless').map(m=>Date.parse(m.latest_run))).size>1;
      const incompleteTime=x.fetched?runs.length!==4||splitGfs:times.filter(t=>t[2]==='model').length!==models.length;
      const w=worst(pairs);
      const valid=days.slice(k==='flow'?PAST:0);
      times.push(['Requested dates',span(valid,rain?'IST':'UTC'),'valid']);
      const row={name,state:'ok',partial:x.partial,received:x.at,times,
        via:x.fetched?'Hazcade relay':'Direct from Open-Meteo',
        count:rain?x.r.length+' locations':SITES.length+' river sites',
        ageFrom:w?.from,maxAge:w?.max,forecast_valid_time:valid,
        note:(x.reason||'')+(x.partial?'Partial coverage. ':'')+'The latest service run does not identify the run used for each value.'};
      if(pairs.length)row.expires_at_ms=Math.min(...pairs.map(([ts,limit])=>Date.parse(ts)+limit));
      if(rain){
        row.model_coverage=Q.coverage(x.r,MODELS);
        if(x.fetched)row.relay_service_runs=runs;
        for(const {name,missing} of row.model_coverage){
          if(missing.length)row.note+=' '+name+' missing at '+missing.map(m=>m.points+'/'+x.r.length+' points on '+m.day).join(', ')+'.';
        }
        if(splitGfs)row.note+=' The two GFS grids report different initialisation times.';
      }
      if(w&&Date.now()-Date.parse(w.from)>w.max){
        row.note+=' Stale forecast excluded.';SS.set(k,row);continue;
      }
      if(incompleteTime){
        row.ageFrom=null;row.maxAge=null;
        if(!splitGfs||runs.length<4)row.note+=' Some model times are unavailable.';
      }
      if(!store.put(k,x,Date.parse(stamp))){
        SS.set(k,{name,state:'invalid',note:'Older copy rejected.'});continue;
      }
      SS.set(k,row);current[k]=x;
    }
    lastDay=requestDay;shown={current,cl,bas,now};
    drawOutlook(el,opt,current.rain,current.flow?.r,current.ens?.r,cl,bas,now);
  }
  function removeExpired(){
    if(!shown)return;
    const {current,cl,bas,now}=shown;
    if(lastDay!==dayKey()){
      shown=null;
      el.innerHTML='<p class="state-msg">Calendar day changed. Waiting for an updated forecast. <a href="https://sachet.ndma.gov.in/">Official alerts</a></p>';
      return;
    }
    let changed=false;
    for(const k of keys){
      if(current[k]&&SS.judge(k)==='stale'){delete current[k];changed=true;}
    }
    if(changed)drawOutlook(el,opt,current.rain,current.flow?.r,current.ens?.r,cl,bas,now);
  }
  async function update(){
    try{await refresh();}
    catch(e){el.innerHTML='<p class="state-msg">Outlook unavailable. Check <a href="https://sachet.ndma.gov.in/">official alerts</a>.</p>';console.error(e);}
  }
  setInterval(removeExpired,MIN);
  document.addEventListener('visibilitychange',removeExpired);
  Q.poll(update,H,document,dayKey);
}
function drawOutlook(el,opt,rain,flow,ens,cl,bas,now){
    for(const [k,value] of Object.entries({rain,flow,ens}))el.dataset[k]=value?'yes':'no';
    if(!rain&&!flow&&!ens){
      el.innerHTML='<p class="state-msg">No usable current forecast. This says nothing about current conditions. For warnings, follow <a href="https://mausam.imd.gov.in/">IMD</a> and <a href="https://sachet.ndma.gov.in/">SACHET</a>.</p>';
      return;
    }
    const from=cl?.years[0];
    var anyEns=0, maxR=0;
    var rows=SITES.map(function(s,i){
      const days=rain?rain.r[0].daily.time:[];
      const models=rain?Q.rainModels(rain.r,rain.map[i],rainKeys):[];
      const mid=days.map((_,k)=>median(models.map(m=>m.avg[k]).filter(Number.isFinite)));
      const top=days.map((_,k)=>{
        const v=models.map(m=>m.avg[k]).filter(Number.isFinite);
        return v.length?Math.max(...v):null;
      });
      top.forEach(v=>{if(v>maxR)maxR=v;});
      const d=flow?.[i].daily, ed=ens?.[i].daily;
      const t=Q.dates(now,0,PAST,AHEAD),today=t.indexOf(Q.dates(now,0,0,1)[0]);
      const q=t.map(date=>d?.river_discharge[d.time.indexOf(date)]??null);
      let c=null,peaks=null;
      const e=[];
      if(cl)cl.sites.forEach(function(x){if(x.name===s.n)c={p10:x.p10,p50:x.p50,p90:x.p90,max:x.max,flood:x.flood,step:cl.step_days,from:from};});
      if(ed){
        const keys=Object.keys(ed).filter(k=>k.startsWith('river_discharge'));
        for(let j=today;j<t.length;j++){
          const k=ed.time.indexOf(t[j]);
          const v=keys.map(key=>ed[key][k]).filter(Number.isFinite);
          if(v.length<10)continue;
          e[j]=[quant(v,.25),quant(v,.75),quant(v,.1),quant(v,.9)];
          // Forecast summary uses the ensemble median for future days only.
          if(j>today)q[j]=median(v);
        }
        const complete=keys.filter(k=>ed[k].length===AHEAD&&ed[k].every(Number.isFinite));
        if(complete.length===51&&complete.length===keys.length)peaks=complete.map(k=>Math.max(...ed[k]));
        if(e.length)anyEns=Math.max(anyEns,keys.length);
      }
      const R={t,q,today,e:e.length?e:null,peaks,rain:{t:days,models},partialEnsemble:!!ed&&!peaks};
      return {s,R,c,mid,top};
    });
    var basin=!!(rain&&rain.basins);
    var h='<table class="sites"><thead><tr><th>Place</th><th class="hide-s hide-m">Daily precipitation'+(basin?' upstream':'')+'</th><th class="num">'+(basin?'Upstream precipitation, 7 days':'Precipitation, 7 days')+'</th><th>River, past week and next 10 days</th><th class="num">River today (UTC)</th></tr></thead><tbody>';
    rows.forEach(function(o){
      var R=o.R,q=R.q;
      h+='<tr><td class="place"><b>'+esc(o.s.n)+'</b><i>'+esc(o.s.r)+'</i>'+(o.s.note?'<span class="caveat">'+esc(o.s.note)+'</span>':'')+'</td>'
        +'<td class="hide-s hide-m">'+(o.mid.length?bars(o.mid,o.top,Math.max(maxR,10)):'')+'</td>'
        +'<td class="num rain" data-label="'+(basin?'Upstream precipitation, 7 days':'Precipitation, 7 days')+'">'+(R.rain.models.length?rainCell({t:R.rain.t,models:R.rain.models},o.s.n):'<span class="lvl">Precipitation unavailable</span>')+'</td>'
        +'<td class="chart">'+(q.some(Number.isFinite)?riverLine(R,o.c):'<span class="muted">No data</span>')+'</td>'
        +'<td class="num flow">'+(q[R.today]!=null?'<b class="rt">'+Math.round(q[R.today])+' m³/s</b>'+status(R,o.c,opt.hindi):'<span class="lvl">Today unavailable</span>')+'</td></tr>';
    });
    if(window.siteTrack)siteTrack('action','Live feed','Forecast loaded');
    var map='';
    if(bas&&bas.map&&cl){
      var used={};rows.forEach(function(o){used[o.R.group||'x']=1;});
      map='<figure class="omap">'+basinMap(bas,rows)
        +'<figcaption class="sans"><span class="omap-key">'+['fl','w','n','x'].filter(function(g){return used[g];}).map(function(g){return '<span><i class="g-'+g+'"></i>'+GROUP[g]+'</span>';}).join('')+'</span>'
        +'<span class="muted">Each shade is the area that drains to that place, not counting the places upstream of it. Basins from HydroBASINS (Lehner and Grill 2013), simplified; no state or national boundaries are drawn.</span></figcaption></figure>';
    }
    el.innerHTML=map+h+'</tbody></table>'
      +'<p class="key sans">'
      +(cl?'<span><i class="k-band"></i>Normal range: the middle 80% of flows on these dates, '+cl.years[0]+' to '+cl.years[1]+'</span><span><i class="k-med"></i>Median</span>':'')
      +'<span><i class="k-flow"></i>River flow, with a tick at today</span>'
      +(anyEns?'<span><i class="k-ens"></i>Middle half of available forecasts</span>':'')
      +(cl&&cl.sites[0].flood?'<span><i class="k-fl"></i>2-year flood level, drawn when flow comes near it</span>':'')
      +'</p>'
      +'<p class="sans note"><strong>Not a flash-flood warning.</strong> This model of large rivers misses floods from cloudbursts, debris flows and lake outbursts: during the 2013 Kedarnath disaster its flow at Rudraprayag stayed below its 2-year level. <a href="hazcade-methods.html#past-floods">How the outlook did in past disasters</a>. For warnings, follow IMD and the Uttarakhand State Disaster Management Authority.</p>'
      +'<details class="muted sans note credit"><summary data-track="How the outlook is made">How this outlook is made</summary><p>'
      +(basin?'We average the upstream sample points on a 0.25° grid inside each HydroBASINS catchment. ':'')
      +'<span class="hide-s hide-m">Daily bars show the median and highest available model averages on one scale. </span>'
      +'Seven-day totals use complete models only. Total precipitation includes the water equivalent of snow. '
      +'The daily amount highlights the highest threshold reached by a complete model and the number of points reaching it in that model, then how many complete models reach it anywhere in the basin that day. '
      +'Grid averages can hide intense local downpours. '
      +'River flow is modelled by GloFAS for the nearest main-river grid cell (about 5 km), not measured at a gauge. Flood levels are the flows the same model reaches on average once in 2, 5 and 20 years, '
      +'estimated from its 1997 to 2025 record; they are not official danger levels. '
      +'GloFAS issues one forecast a day. Data status gives retrieval times and model metadata where available. <a href="hazcade-methods.html#outlook">Full method and limits</a>.</p></details>'
      +(bas&&bas.notice?'<details class="muted sans note credit"><summary>Basin data licence</summary><p>'+esc(bas.notice)+'</p></details>':'');
}
window.RiverOutlook=render;
})();
