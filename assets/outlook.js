/* River outlook for eight Uttarakhand places. Shared by hub.html and himalaya.html.
   Usage: RiverOutlook(element, {hindi: true})

   Rain: 7-day forecasts from three weather models (ECMWF, GFS, ICON via Open-Meteo), so readers can
   see when the models disagree, averaged over sample points in each place's upstream basin
   (assets/data/river-basins.json, built by tools/build_river_basins.py from HydroBASINS). The wettest
   day is named with IMD's 24-hour rainfall terms, and how widespread it is with IMD's spatial terms.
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
/* IMD terminology for 24-hour rainfall, in mm (Forecasting SOP, IMD 2021, p. 25) */
var IMD=[[204.5,'Extremely heavy rain',3],[115.6,'Very heavy rain',2],[64.5,'Heavy rain',1],[15.6,'Moderate rain',0]];
function imd(v){for(var i=0;i<IMD.length;i++)if(v>=IMD[i][0])return IMD[i];return null;}
/* IMD terms for how widespread rain is, by share of stations (Forecasting SOP, IMD 2021, p. 24); here the share of forecast points */
function spread(f){return f<=0.25?'Isolated':f<=0.5?'Scattered':f<=0.75?'Fairly widespread':'Widespread';}
var FLOOD=['20','5','2'];

/* ---------- Data status (assets/srcstatus.js) ----------
   Forecast issue times come from Open-Meteo's metadata API (open-meteo.com/en/docs/model-updates):
   the latest run of each model on Open-Meteo, when it became available, and how often it updates.
   A copy fetched before that run was available holds an earlier run, which is then said as such. */
var MIN=6e4, H=36e5;
var META={ecmwf:['https://api.open-meteo.com/data/ecmwf_ifs025/static/meta.json'],
  gfs:['https://api.open-meteo.com/data/ncep_gfs025/static/meta.json','https://api.open-meteo.com/data/ncep_gfs013/static/meta.json'],
  icon:['https://api.open-meteo.com/data/dwd_icon/static/meta.json'],
  glofas:['https://flood-api.open-meteo.com/data/glofas_forecast_v4/static/meta.json']};
var RUNNAME={ecmwf:'ECMWF IFS run',gfs:'GFS run',icon:'ICON run',glofas:'GloFAS run'};
function getMeta(){
  var keys=Object.keys(META),out={};
  return Promise.all(keys.map(function(k){
    return Promise.all(META[k].map(function(u){return fetch(u).then(function(r){if(!r.ok)throw 0;return r.json();}).catch(function(){return null;});}))
      .then(function(ms){
        if(ms.some(function(m){return !m||!m.last_run_initialisation_time;}))return;
        var init=ms[0].last_run_initialisation_time;
        if(ms.some(function(m){return m.last_run_initialisation_time!==init;}))return; // parts of one model disagree: say nothing
        out[k]={init:init*1000,avail:Math.max.apply(null,ms.map(function(m){return (m.last_run_availability_time||0)*1000;})),every:ms[0].update_interval_seconds*1000};
      });
  })).then(function(){return out;});
}
/* The run a copy holds: the latest run if the copy was made at least 10 minutes after it became
   available (Open-Meteo's servers take up to 10 minutes to agree), otherwise an earlier one */
function run(m,at){
  if(!m)return null;
  var t=Date.parse(at); if(isNaN(t))return {text:'not known (the copy has no fetch time)',known:false};
  return t>=m.avail+10*MIN?{iso:new Date(m.init).toISOString(),known:true}:{text:'earlier than '+window.SourceStatus.utc(new Date(m.init).toISOString()),known:false};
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
  function H(v){return max>0?Math.max(1,(v||0)/max*(h-2)):1;}
  mid.forEach(function(v,i){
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
    for(i=R.today;i<n;i++)if(R.e[i]){up.push(X(i)+','+Y(R.e[i][1]));dn.unshift(X(i)+','+Y(R.e[i][0]));}
    if(up.length>1)s+='<polygon points="'+up.concat(dn).join(' ')+'" style="fill:var(--silt)" fill-opacity=".22"/>';
  }
  if(showFl)s+='<line x1="0" x2="'+w+'" y1="'+Y(fl)+'" y2="'+Y(fl)+'" style="stroke:var(--silt)" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>';
  if(R.today>0)s+='<line x1="'+X(R.today)+'" x2="'+X(R.today)+'" y1="2" y2="'+h+'" style="stroke:var(--scree)" stroke-width="1" vector-effect="non-scaling-stroke"/>';
  s+='<polyline points="'+q.map(function(v,k){return v==null?'':X(k)+','+Y(v);}).filter(Boolean).join(' ')+'" fill="none" style="stroke:var(--silt)" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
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

/* Rain cell. R.models: one entry per weather model, each {avg: basin-average rain per day,
   pts: rain per day at each sample point}. Shows the 7-day basin average (one number if the models
   agree, else their range) and the most severe IMD category any model gives on any day, with how
   widespread it is (IMD's spatial terms, from the share of sample points; only with 4 or more points). */
function rainCell(R){
  var tots=R.models.map(function(m){return m.avg.reduce(function(a,b){return a+(b||0);},0);});
  var lo=Math.min.apply(null,tots),hi=Math.max.apply(null,tots),mid=median(tots);
  var agree=hi-lo<=Math.max(5,0.3*hi);
  var s='<b class="rt">'+(agree?Math.round(mid)+' mm':Math.round(lo)+'–'+Math.round(hi)+' mm')+'</b>';
  if(!agree)s+='<span class="lvl">Models differ</span>';
  var best=null,bd=0,bf=0;
  R.models.forEach(function(m){
    R.t.forEach(function(_,k){
      var vals=m.pts.map(function(p){return p[k];}).filter(function(v){return v!=null;});
      if(!vals.length)return;
      var top=imd(Math.max.apply(null,vals)); if(!top)return;
      var f=vals.filter(function(v){return v>=top[0];}).length/vals.length;
      if(!best||top[2]>best[2]||(top[2]===best[2]&&f>bf)){best=top;bd=k;bf=f;}
    });
  });
  if(best){
    var count=R.models.filter(function(m){return m.pts.some(function(p){return p[bd]!=null&&p[bd]>=best[0];});}).length;
    var n=R.models[0].pts.length;
    var label=n>=4?spread(bf)+' '+best[1].charAt(0).toLowerCase()+best[1].slice(1):best[1];
    s+='<span class="lvl'+(best[2]>=1?' hi':'')+'">'+label+' '+day(R.t[bd])+(count<R.models.length?' <span class="nw">('+count+' of '+R.models.length+' models)</span>':'')+'</span>';
  }
  return s;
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

function render(el,opt){
  opt=opt||{};
  var lat=SITES.map(function(s){return s.lat;}).join(','), lng=SITES.map(function(s){return s.lng;}).join(',');
  el.innerHTML='<p class="state-msg">Loading the latest forecasts</p>';
  var J=function(r){if(!r.ok)throw 0;return r.json();};
  /* Rain at the sample points of every upstream basin, from three models. Open-Meteo counts each
     point as one call (39 here) against a free limit of 600 a minute per IP address, which shared
     mobile and campus IPs can use up. So, in order: (1) the hourly copy kept by the relay for all
     visitors (alerts/worker.js, /rain); (2) the same request sent directly; (3) rain at the eight
     places only (8 calls), labelled as such. If all rain fails, the river part still shows. */
  var BAS=fetch('assets/data/river-basins.json?v=1').then(J).catch(function(){return null;});
  var A=BAS.then(function(b){
    var pts=[],idx={};
    function add(p){var k=p[0]+','+p[1];if(idx[k]==null){idx[k]=pts.length;pts.push(p);}return idx[k];}
    var map=SITES.map(function(s){
      var pl=b&&b.places.filter(function(x){return x.name===s.n;})[0];
      return pl&&pl.points.length?pl.points.map(add):[add([s.lat,s.lng])];
    });
    var q=function(list){return 'https://api.open-meteo.com/v1/forecast?latitude='+list.map(function(p){return p[0];}).join(',')+'&longitude='+list.map(function(p){return p[1];}).join(',')+'&daily=precipitation_sum&forecast_days=7&timezone=Asia%2FKolkata&models='+MODELS.map(function(m){return m[0];}).join(',');};
    /* the relay's answer, put in the order of pts; null if it lacks any point */
    var fromRelay=function(j){
      var at={};j.points.forEach(function(p,i){at[p[0]+','+p[1]]=i;});
      var r=pts.map(function(p){var i=at[p[0]+','+p[1]];return i==null?null:j.r[i];});
      if(!r.every(Boolean))throw 0;
      return r;
    };
    var now=function(){return new Date().toISOString();};
    return fetch(RELAY+'/rain').then(J).then(function(j){return {r:fromRelay(j),via:'relay',fetched:j.fetched||null,at:now(),n:pts.length};})
      .catch(function(){return fetch(q(pts)).then(J).then(function(r){return {r:[].concat(r),via:'direct',at:now(),n:pts.length};});})
      .then(function(x){x.map=map;x.basins=b;return x;},function(){
        return fetch(q(SITES.map(function(s){return [s.lat,s.lng];}))).then(J)
          .then(function(r){return {r:[].concat(r),via:'places',at:now(),n:SITES.length,map:SITES.map(function(_,i){return [i];}),basins:null};});
      });
  }).catch(function(){return null;});
  var B=fetch('https://flood-api.open-meteo.com/v1/flood?latitude='+lat+'&longitude='+lng+'&daily=river_discharge&past_days='+PAST+'&forecast_days='+AHEAD).then(J).catch(function(){return null;});
  var E=fetch('https://flood-api.open-meteo.com/v1/flood?latitude='+lat+'&longitude='+lng+'&daily=river_discharge&forecast_days='+AHEAD+'&ensemble=true').then(J).catch(function(){return null;});
  var C=fetch('assets/data/river-climate.json?v=3').then(J).catch(function(){return null;});
  var SS=null;
  if(window.SourceStatus){
    var box=document.createElement('div'); el.parentNode.insertBefore(box,el.nextSibling);
    SS=SourceStatus(box,{id:opt.hindi?'outlook-himalaya':'outlook'});
    SS.set('rain',{name:'Rain forecast',short:'Rain',what:'Open-Meteo: ECMWF, GFS and ICON, next 7 days',state:'loading'});
    SS.set('flow',{name:'GloFAS river flow',short:'River flow',what:'Open-Meteo flood API: past 7 days and next 10',state:'loading'});
    SS.set('ens',{name:'GloFAS ensemble',short:'Ensemble',what:'51 forecasts, next 10 days',state:'loading'});
    var Bt=B.then(function(x){return x&&{j:x,at:new Date().toISOString()};}), Et=E.then(function(x){return x&&{j:x,at:new Date().toISOString()};});
    Promise.all([A,Bt,Et,getMeta().catch(function(){return {};})]).then(function(res){
      var rain=res[0], fl=res[1], en=res[2], meta=res[3], noMeta='Forecast issue times are not available right now (Open-Meteo metadata did not answer).';
      /* Rain */
      if(!rain)SS.set('rain',{name:'Rain forecast',short:'Rain',what:'Open-Meteo: ECMWF, GFS and ICON, next 7 days',state:'failed',times:[['Tried',new Date().toISOString(),'retrieved']],note:'Neither the Hazcade relay nor Open-Meteo gave a usable answer, so the rain columns are empty.'+(fl||en?' River flow is unaffected.':'')});
      else{
        var made=rain.via==='relay'?rain.fetched:rain.at, times=[], pairs=[], d0=rain.r[0]&&rain.r[0].daily&&rain.r[0].daily.time;
        times.push(rain.via==='relay'?['Copy fetched from Open-Meteo',rain.fetched,'retrieved']:['Retrieved',rain.at,'retrieved']);
        var missing=false;
        ['ecmwf','gfs','icon'].forEach(function(k){var x=run(meta[k],made);if(!x){missing=true;return;}times.push([RUNNAME[k]+' (issued)',x.known?x.iso:x.text,'issued']);if(x.known)pairs.push([x.iso,3*meta[k].every]);});
        times.push(['Valid',span(d0,'daily totals, calendar days in IST'),'valid']);
        if(rain.via==='relay'&&rain.fetched)pairs.push([rain.fetched,3*H]);
        var w=worst(pairs);
        SS.set('rain',{name:'Rain forecast',short:'Rain',what:'Open-Meteo: ECMWF, GFS and ICON, next 7 days',state:'ok',
          via:rain.via==='relay'?'Copy kept by the Hazcade relay':rain.via==='direct'?'Direct from Open-Meteo':'Direct from Open-Meteo, at the eight places only',
          count:rain.via==='places'?'Upstream basin points unavailable: rain at the 8 places only':rain.n+' points in the upstream basins',
          ageFrom:w&&w.from, maxAge:w&&w.max, times:times, note:[rain.via==='relay'&&!rain.fetched?'This relay copy carries no fetch time, so its age is unknown.':'',missing?noMeta:''].filter(Boolean).join(' '),
          basis:(rain.via==='relay'?'The relay fetches the rain forecast every hour, so its copy is marked stale after 3 hours. ':'')+'Each model updates every 6 hours (Open-Meteo metadata); a run older than 18 hours also marks the forecast stale.'});
      }
      /* River flow, single forecast and ensemble */
      function riverRow(key,x,name,short,what,valid){
        if(!x){SS.set(key,{name:name,short:short,what:what,state:'failed',times:[['Tried',new Date().toISOString(),'retrieved']],note:key==='flow'?'Open-Meteo\'s flood API gave no usable answer, so the past week is missing'+(en?'; the forecast is drawn from the ensemble.':'.'):'No usable answer, so the forecast range and flood-level likelihoods are missing'+(fl?'; the single forecast is shown instead.':'.')});return;}
        var g=run(meta.glofas,x.at), t0=[].concat(x.j)[0], days=t0&&t0.daily&&t0.daily.time, times=[['Retrieved',x.at,'retrieved']];
        if(g)times.push(['GloFAS run (issued)',g.known?g.iso:g.text,'issued']);
        times.push(['Valid',valid(days),'valid']);
        var n=key==='ens'&&t0&&t0.daily?Object.keys(t0.daily).filter(function(k){return k.indexOf('river_discharge')===0;}).length:0;
        SS.set(key,{name:name,short:short,what:what,state:'ok',via:'Direct from Open-Meteo (GloFAS v4, Copernicus)',count:n?n+' ensemble members':'',
          ageFrom:g&&g.known?g.iso:null, maxAge:g&&g.known?3*meta.glofas.every:null, times:times, note:g?'':noMeta,
          basis:'GloFAS issues one forecast a day (Open-Meteo metadata), so a run older than 3 days is marked stale. Flow is modelled, not measured at a gauge'+(key==='flow'?'; the past 7 days are model values too.':'.')});
      }
      riverRow('flow',fl,'GloFAS river flow','River flow','Open-Meteo flood API: past 7 days and next 10',function(d){return d&&d.length>PAST?span(d.slice(PAST),'forecast; daily values, UTC dates'):span(d,'daily values, UTC dates');});
      riverRow('ens',en,'GloFAS ensemble','Ensemble','51 forecasts, next 10 days',function(d){return span(d,'daily values, UTC dates');});
    });
  }
  Promise.all([A,B,C,E,BAS]).then(function(res){
    if(!res[0]&&!res[1])throw 0;
    var rain=res[0], flow=res[1]?[].concat(res[1]):null, cl=res[2], ens=res[3]?[].concat(res[3]):null, bas=res[4], from=cl?cl.years[0]:'';
    var anyEns=0, maxR=0;
    var rows=SITES.map(function(s,i){
      /* rain: per model, the rain at each of this place's sample points and their average per day */
      var days=[], models=[];
      if(rain){
        var my=rain.map[i].map(function(k){return rain.r[k]&&rain.r[k].daily;}).filter(Boolean);
        if(my.length){
          days=my[0].time;
          var keys=MODELS.map(function(m){return 'precipitation_sum_'+m[0];}).concat(['precipitation_sum']);
          keys.forEach(function(key){
            var ptsR=my.map(function(d){return d[key];}).filter(function(a){return a&&a.some(function(v){return v!=null;});});
            if(ptsR.length!==my.length)return;
            models.push({pts:ptsR,avg:days.map(function(_,k){var v=ptsR.map(function(a){return a[k];}).filter(function(z){return z!=null;});return v.length?v.reduce(function(a,b){return a+b;},0)/v.length:null;})});
          });
        }
      }
      if(!models.length)days=[];
      var mid=days.map(function(_,k){return median(models.map(function(m){return m.avg[k];}).filter(function(v){return v!=null;}))||0;});
      var top=days.map(function(_,k){return Math.max.apply(null,models.map(function(m){return m.avg[k]||0;}));});
      top.forEach(function(v){if(v>maxR)maxR=v;});
      /* river: past week and deterministic forecast */
      var d=flow&&flow[i]&&flow[i].daily, t=[], q=[];
      if(d&&!d.river_discharge)d=null;
      if(d)d.time.forEach(function(x,k){if(d.river_discharge[k]!=null){t.push(x);q.push(d.river_discharge[k]);}});
      var today=Math.max(0,Math.min(PAST,q.length-1)), c=null;
      if(cl)cl.sites.forEach(function(x){if(x.name===s.n)c={p10:x.p10,p50:x.p50,p90:x.p90,max:x.max,flood:x.flood,step:cl.step_days,from:from};});
      /* Ensemble: per forecast day, [p25, p75, p10, p90] of the members, and each member's peak.
         Its dates extend the time axis, so the forecast still shows if the main forecast is short or missing. */
      var ed=ens&&ens[i]&&ens[i].daily, e=[], peaks=null;
      if(ed&&ed.time){
        var keys=Object.keys(ed).filter(function(k){return k.indexOf('river_discharge')===0;}), pos={};
        if(!t.length)today=0;
        t.forEach(function(x,k){pos[x]=k;});
        ed.time.forEach(function(x){if(pos[x]==null&&(!t.length||x>t[t.length-1])){t.push(x);q.push(null);pos[x]=t.length-1;}});
        ed.time.forEach(function(x,k){
          var j=pos[x]; if(j==null||j<today)return;
          var v=keys.map(function(kk){return ed[kk][k];}).filter(function(z){return z!=null;});
          if(v.length<10)return;
          e[j]=[quant(v,.25),quant(v,.75),quant(v,.1),quant(v,.9)];
          if(j>today||q[j]==null)q[j]=median(v); /* today keeps the main forecast's value, the one shown in the table */
        });
        peaks=[]; keys.forEach(function(kk){var mx=null;ed.time.forEach(function(x,k){if(pos[x]!=null&&pos[x]>=today&&ed[kk][k]!=null&&(mx==null||ed[kk][k]>mx))mx=ed[kk][k];});if(mx!=null)peaks.push(mx);});
        if(peaks.length<10)peaks=null;
        if(e.length)anyEns=Math.max(anyEns,keys.length);
      }
      var k2=0; while(k2<q.length&&q[k2]==null)k2++; /* drop leading gaps */
      if(k2){t=t.slice(k2);q=q.slice(k2);e=e.slice(k2);today=Math.max(0,today-k2);}
      var R={t:t,q:q,today:today,e:e.length?e:null,peaks:peaks,rain:{t:days,models:models}};
      return {s:s,R:R,c:c,mid:mid,top:top};
    });
    var basin=!!(rain&&rain.basins);
    var h='<table class="sites"><thead><tr><th>Place</th><th class="hide-s hide-m">Daily rain'+(basin?' upstream':'')+'</th><th class="num">'+(basin?'Rain upstream, 7 days':'Rain, 7 days')+'</th><th>River, past week and next 10 days</th><th class="num">River today</th></tr></thead><tbody>';
    rows.forEach(function(o){
      var R=o.R,q=R.q;
      h+='<tr><td class="place"><b>'+esc(o.s.n)+'</b><i>'+esc(o.s.r)+'</i>'+(o.s.note?'<span class="caveat">'+esc(o.s.note)+'</span>':'')+'</td>'
        +'<td class="hide-s hide-m">'+(o.mid.length?bars(o.mid,o.top,Math.max(maxR,10)):'')+'</td>'
        +'<td class="num rain" data-label="'+(basin?'Rain upstream, 7 days':'Rain, 7 days')+'">'+(R.rain.models.length?rainCell({t:R.rain.t,models:R.rain.models}):'<span class="lvl">Rain forecast unavailable right now</span>')+'</td>'
        +'<td class="chart">'+(q.length>1?riverLine(R,o.c):'<span class="muted">No data</span>')+'</td>'
        +'<td class="num flow">'+(q.length?'<b class="rt">'+Math.round(q[R.today])+' m³/s</b>'+status(R,o.c,opt.hindi):'')+'</td></tr>';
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
      +(anyEns?'<span><i class="k-ens"></i>Forecast range: the middle half of '+anyEns+' forecasts</span>':'')
      +(cl&&cl.sites[0].flood?'<span><i class="k-fl"></i>2-year flood level, drawn when flow comes near it</span>':'')
      +'</p>'
      +'<p class="sans note"><strong>Not a flash-flood warning.</strong> This model of large rivers misses floods from cloudbursts, debris flows and lake outbursts: during the 2013 Kedarnath disaster its flow at Rudraprayag stayed below its 2-year level. <a href="hazcade-methods.html#past-floods">How the outlook did in past disasters</a>. For warnings, follow IMD and the Uttarakhand State Disaster Management Authority.</p>'
      +'<details class="muted sans note credit"><summary data-track="How the outlook is made">How this outlook is made</summary><p>'
      +(basin?'Rain is averaged over the whole upstream basin of each place (HydroBASINS, Lehner and Grill 2013), sampled every 0.25°, because a river responds to rain over its whole basin. ':'')
      +'<span class="hide-s hide-m">Rain bars share one scale across places: dark is the middle of three weather models (ECMWF, GFS, ICON), pale the highest. </span>'
      +'Rain terms follow the India Meteorological Department\'s 24-hour categories, and its terms for how widespread rain is (isolated, scattered, fairly widespread, widespread), applied here to the share of forecast points in the basin rather than of rain gauges; IMD counts days to 08:30 IST, these are calendar days. '
      +'Model rain is an average over each grid cell (about 10 to 25 km), so it can understate local downpours. '
      +'River flow is modelled by GloFAS for the nearest main-river grid cell (about 5 km), not measured at a gauge. Flood levels are the flows the same model reaches on average once in 2, 5 and 20 years, '
      +'estimated from its 1997 to 2025 record; they are not official danger levels. '
      +'GloFAS issues one forecast a day; when each forecast was issued and fetched is under Data status. <a href="hazcade-methods.html#outlook">Full method and limits</a>.</p></details>'
      +(bas&&bas.notice?'<details class="muted sans note credit"><summary>Basin data licence</summary><p>'+esc(bas.notice)+'</p></details>':'');
  }).catch(function(){
    if(window.siteTrack)siteTrack('action','Live feed','Forecast unavailable');
    el.innerHTML='<p class="state-msg">The forecast services (Open-Meteo for rain, GloFAS for river flow) did not answer just now, so the outlook cannot be shown. This says nothing about current conditions. Reload the page to try again. For warnings, follow <a href="https://mausam.imd.gov.in/" target="_blank" rel="noopener">IMD</a>, the Uttarakhand State Disaster Management Authority and <a href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener">SACHET</a>.</p>';
  });
}
window.RiverOutlook=render;
})();
