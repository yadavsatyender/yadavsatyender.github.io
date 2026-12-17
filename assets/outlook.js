/* River outlook for six Uttarakhand places. Shared by hub.html and himalaya.html.
   Usage: RiverOutlook(element, {hindi: true})

   Rain: 7-day forecasts from three weather models (ECMWF, GFS, ICON via Open-Meteo), so readers can
   see when the models disagree; the wettest day is named with IMD's 24-hour rainfall terms.
   River: GloFAS river flow (via the Open-Meteo flood API): the past week, then the next 10 days from
   the 51-member ensemble. Flow is compared with the model's own 1997-2025 history: the normal range
   for the time of year, and flood levels reached on average once in 2, 5 and 20 years
   (assets/data/river-climate.json, built by tools/build_river_climate.py). */
(function(){
'use strict';
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
// Each place uses the nearest GloFAS grid cell on the main river (checked 16 Dec 2026).
// Keep in step with SITES in tools/build_river_climate.py.
var SITES=[
  {n:'Joshimath',r:'Alaknanda',lat:30.575,lng:79.525},
  {n:'Rudraprayag',r:'Alaknanda and Mandakini',lat:30.275,lng:78.925},
  {n:'Uttarkashi',r:'Bhagirathi',lat:30.725,lng:78.425},
  {n:'Devprayag',r:'Ganga',lat:30.125,lng:78.575},
  {n:'Bageshwar',r:'Saryu',lat:29.775,lng:79.775},
  {n:'Dharchula',r:'Kali',lat:29.875,lng:80.525}
];
var PAST=7, AHEAD=10;
var MODELS=[['ecmwf_ifs025','ECMWF'],['gfs_seamless','GFS'],['icon_seamless','ICON']];
/* IMD terminology for 24-hour rainfall, in mm (Forecasting SOP, IMD 2021, p. 25) */
var IMD=[[204.5,'Extremely heavy rain',3],[115.6,'Very heavy rain',2],[64.5,'Heavy rain',1],[15.6,'Moderate rain',0]];
function imd(v){for(var i=0;i<IMD.length;i++)if(v>=IMD[i][0])return IMD[i];return null;}
var FLOOD=['20','5','2'];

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
  var cls='lvl'+(strong||hiF?' hi':'');
  var html='<span class="'+cls+'">'+out+'</span>';
  if(hindi)html+='<span class="'+cls+'" lang="hi">'+hin+'</span>';
  if(count)html+='<span class="lvl">'+count+'</span>';
  if(pk>from&&peak>q[from]*1.1)html+='<span class="lvl">Rising to '+Math.round(peak)+' m³/s by '+day(t[pk],true)+'</span>';
  if(R.e&&R.e[pk]){var sp=(R.e[pk][3]-R.e[pk][2])/Math.max(peak,1);if(sp>0.5)html+='<span class="lvl">Forecasts differ widely</span>';}
  return html;
}

/* Rain cell: total for 7 days (one number if the models agree, else their range), and the
   wettest day named with IMD's term when at least moderate rain is forecast */
function rainCell(R){
  var tots=R.models.map(function(m){return m.reduce(function(a,b){return a+(b||0);},0);});
  var lo=Math.min.apply(null,tots),hi=Math.max.apply(null,tots),mid=median(tots);
  var agree=hi-lo<=Math.max(5,0.3*hi);
  var s='<b class="rt">'+(agree?Math.round(mid)+' mm':Math.round(lo)+'–'+Math.round(hi)+' mm')+'</b>';
  if(!agree)s+='<span class="lvl">Models differ</span>';
  var best=null,bi=0,bv=0;
  R.models.forEach(function(m){m.forEach(function(v,i){if(v!=null&&v>bv){bv=v;bi=i;}});});
  best=imd(bv);
  if(best){
    var count=R.models.filter(function(m){var c=imd(m[bi]||0);return c&&c[2]>=best[2];}).length;
    s+='<span class="lvl'+(best[2]>=1?' hi':'')+'">'+best[1]+' '+day(R.t[bi])+(count<R.models.length?' ('+count+' of '+R.models.length+' models)':'')+'</span>';
  }
  return s;
}

function render(el,opt){
  opt=opt||{};
  var lat=SITES.map(function(s){return s.lat;}).join(','), lng=SITES.map(function(s){return s.lng;}).join(',');
  el.innerHTML='<p class="state-msg">Loading the latest forecasts</p>';
  var J=function(r){if(!r.ok)throw 0;return r.json();};
  /* Rain from three models; if that request fails, one model; if that fails too, the river part still shows */
  var RAIN='https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lng+'&daily=precipitation_sum&forecast_days=7&timezone=Asia%2FKolkata';
  var A=fetch(RAIN+'&models='+MODELS.map(function(m){return m[0];}).join(',')).then(J)
    .catch(function(){return fetch(RAIN).then(J);}).catch(function(){return null;});
  var B=fetch('https://flood-api.open-meteo.com/v1/flood?latitude='+lat+'&longitude='+lng+'&daily=river_discharge&past_days='+PAST+'&forecast_days='+AHEAD).then(J).catch(function(){return null;});
  var E=fetch('https://flood-api.open-meteo.com/v1/flood?latitude='+lat+'&longitude='+lng+'&daily=river_discharge&forecast_days='+AHEAD+'&ensemble=true').then(J).catch(function(){return null;});
  var C=fetch('assets/data/river-climate.json?v=2').then(J).catch(function(){return null;});
  Promise.all([A,B,C,E]).then(function(res){
    if(!res[0]&&!res[1])throw 0;
    var rain=res[0]?[].concat(res[0]):null, flow=res[1]?[].concat(res[1]):null, cl=res[2], ens=res[3]?[].concat(res[3]):null, from=cl?cl.years[0]:'';
    var anyEns=0, maxR=0;
    var rows=SITES.map(function(s,i){
      /* rain: one array per model, nulls kept */
      var rd=rain&&rain[i]?rain[i].daily:{time:[]}, models=[];
      MODELS.forEach(function(m){var a=rd['precipitation_sum_'+m[0]];if(a&&a.some(function(v){return v!=null;}))models.push(a);});
      if(!models.length&&rd.precipitation_sum)models.push(rd.precipitation_sum);
      if(!models.length)rd.time=[];
      var mid=rd.time.map(function(_,k){return median(models.map(function(m){return m[k];}).filter(function(v){return v!=null;}))||0;});
      var top=rd.time.map(function(_,k){return Math.max.apply(null,models.map(function(m){return m[k]||0;}));});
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
      var R={t:t,q:q,today:today,e:e.length?e:null,peaks:peaks,rain:{t:rd.time,models:models}};
      return {s:s,R:R,c:c,mid:mid,top:top};
    });
    var h='<table class="sites"><thead><tr><th>Place</th><th class="hide-s hide-m">Daily rain</th><th class="num">Rain, 7 days</th><th>River, past week and next 10 days</th><th class="num">River today</th></tr></thead><tbody>';
    rows.forEach(function(o){
      var R=o.R,q=R.q;
      h+='<tr><td class="place"><b>'+esc(o.s.n)+'</b><i>'+esc(o.s.r)+'</i></td>'
        +'<td class="hide-s hide-m">'+(o.mid.length?bars(o.mid,o.top,Math.max(maxR,10)):'')+'</td>'
        +'<td class="num rain" data-label="Rain, 7 days">'+(R.rain.models.length?rainCell({t:R.rain.t,models:R.rain.models}):'<span class="lvl">Not available</span>')+'</td>'
        +'<td class="chart">'+(q.length>1?riverLine(R,o.c):'<span class="muted">No data</span>')+'</td>'
        +'<td class="num flow">'+(q.length?'<b class="rt">'+Math.round(q[R.today])+' m³/s</b>'+status(R,o.c,opt.hindi):'')+'</td></tr>';
    });
    if(window.siteTrack)siteTrack('action','Live feed','Forecast loaded');
    el.innerHTML=h+'</tbody></table>'
      +'<p class="key sans">'
      +(cl?'<span><i class="k-band"></i>Normal range: the middle 80% of flows on these dates, '+cl.years[0]+' to '+cl.years[1]+'</span><span><i class="k-med"></i>Median</span>':'')
      +'<span><i class="k-flow"></i>River flow, with a tick at today</span>'
      +(anyEns?'<span><i class="k-ens"></i>Forecast range: the middle half of '+anyEns+' forecasts</span>':'')
      +(cl&&cl.sites[0].flood?'<span><i class="k-fl"></i>2-year flood level, drawn when flow comes near it</span>':'')
      +'</p>'
      +'<p class="muted sans note"><span class="hide-s hide-m">Rain bars share one scale across places: dark is the middle of three weather models (ECMWF, GFS, ICON), pale the highest. </span>'
      +'Rain terms follow the India Meteorological Department\'s 24-hour categories (IMD counts days to 08:30 IST; these are calendar days). '
      +'River flow is modelled by GloFAS for the nearest main-river grid cell (about 5 km), not measured at a gauge. Flood levels are the flows the same model reaches on average once in 2, 5 and 20 years, '
      +'estimated from its 1997 to 2025 record; they are not official danger levels. '
      +'Fetched '+new Date().toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'; GloFAS issues one forecast a day. For warnings, follow IMD and the Uttarakhand State Disaster Management Authority.</p>';
  }).catch(function(){
    if(window.siteTrack)siteTrack('action','Live feed','Forecast unavailable');
    el.innerHTML='<p class="state-msg">Live forecasts appear when this page runs on the public website. This preview cannot reach outside data services.</p>';
  });
}
window.RiverOutlook=render;
})();
