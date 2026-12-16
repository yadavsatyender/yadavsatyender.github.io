/* River outlook for six Uttarakhand places: 7-day rain, and GloFAS river flow
   against the 1997-2025 normal range. Shared by hub.html and himalaya.html.
   Usage: RiverOutlook(element, {hindi: true}) */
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
var PAST=7;
function bars(vals,max){
  var w=84,h=30,bw=w/vals.length; var s='<svg class="spark" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">';
  vals.forEach(function(v,i){var bh=max>0?Math.max(1,(v||0)/max*(h-2)):1;s+='<rect x="'+(i*bw+1).toFixed(1)+'" y="'+(h-bh).toFixed(1)+'" width="'+(bw-2).toFixed(1)+'" height="'+bh.toFixed(1)+'" rx="1" style="fill:var(--lake-fill)"/>';});
  return s+'</svg>';
}
/* Day of year 1..365 with 29 February folded into 28 February, as in the build tool */
function doyOf(t){
  var y=+t.slice(0,4),m=+t.slice(5,7),d=+t.slice(8,10); if(m===2&&d===29)return 59;
  var n=Math.round((Date.UTC(y,m-1,d)-Date.UTC(y,0,1))/864e5)+1, leap=(y%4===0&&y%100!==0)||y%400===0;
  return leap&&m>2?n-1:n;
}
function clim(c,key,t){var x=(doyOf(t)-1)/c.step,i=Math.floor(x),f=x-i,a=c[key][i%c[key].length],b=c[key][(i+1)%c[key].length];return a+(b-a)*f;}
/* River line: shaded normal band (10th to 90th percentile), dashed median, flow line, and a tick for today */
function riverLine(t,q,c,today){
  var w=132,h=34,n=q.length,lo=[],md=[],hi=[];
  if(c)t.forEach(function(d){lo.push(clim(c,'p10',d));md.push(clim(c,'p50',d));hi.push(clim(c,'p90',d));});
  var top=Math.max.apply(null,q.concat(hi))*1.08||1;
  function X(i){return (i/(n-1)*w).toFixed(1);} function Y(v){return (h-1-v/top*(h-3)).toFixed(1);}
  var s='<svg class="spark" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">';
  if(c){
    s+='<polygon points="'+hi.map(function(v,i){return X(i)+','+Y(v);}).concat(lo.map(function(v,i){return X(i)+','+Y(v);}).reverse()).join(' ')+'" style="fill:var(--lake-fill)" fill-opacity=".5"/>';
    s+='<polyline points="'+md.map(function(v,i){return X(i)+','+Y(v);}).join(' ')+'" fill="none" style="stroke:var(--scree)" stroke-width="1" stroke-dasharray="2 2"/>';
  }
  if(today>0)s+='<line x1="'+X(today)+'" x2="'+X(today)+'" y1="2" y2="'+h+'" style="stroke:var(--scree)" stroke-width="1"/>';
  s+='<polyline points="'+q.map(function(v,i){return X(i)+','+Y(v);}).join(' ')+'" fill="none" style="stroke:var(--silt)" stroke-width="1.8" stroke-linejoin="round"/>';
  return s+'</svg>';
}
function season(t){var d=+t.slice(8,10),m=new Date(t+'T00:00:00Z').toLocaleString('en-GB',{month:'long',timeZone:'UTC'});return (d<=10?'early ':d<=20?'mid\u2011':'late ')+m;}
/* Compare today and the next 10 days with the normal range for those dates */
/* Hindi lines (opt.hindi) for field users; wording checked by Satyender before publishing */
var HI={rec:'1997 \u0915\u0947 \u092c\u093e\u0926 \u0938\u092c\u0938\u0947 \u0905\u0927\u093f\u0915 \u092c\u0939\u093e\u0935',hi:'\u0907\u0938 \u0938\u092e\u092f \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u092e\u093e\u0928\u094d\u092f \u0938\u0947 \u0905\u0927\u093f\u0915',low:'\u0907\u0938 \u0938\u092e\u092f \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u092e\u093e\u0928\u094d\u092f \u0938\u0947 \u0915\u092e',ok:'\u0907\u0938 \u0938\u092e\u092f \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u092e\u093e\u0928\u094d\u092f'};
function status(t,q,c,today,hindi){
  if(!c)return '';
  var hi=false,rec=false,low=true;
  for(var i=today;i<q.length;i++){
    if(q[i]>c.max)rec=true;
    if(q[i]>clim(c,'p90',t[i]))hi=true;
    if(q[i]>=clim(c,'p10',t[i]))low=false;
  }
  var when=season(t[today]), k=rec?'rec':hi?'hi':low?'low':'ok';
  var h=hindi?'<span class="lvl'+(k==='rec'||k==='hi'?' hi':'')+'" lang="hi">'+HI[k]+'</span>':'';
  return (rec?'<span class="lvl hi">Above the highest flow since '+c.from+'</span>'
    :hi?'<span class="lvl hi">High for '+when+'</span>'
    :low?'<span class="lvl">Low for '+when+'</span>'
    :'<span class="lvl">Normal for '+when+'</span>')+h;
}
function render(el,opt){
  opt=opt||{};
  var lat=SITES.map(function(s){return s.lat;}).join(','), lng=SITES.map(function(s){return s.lng;}).join(',');
  el.innerHTML='<p class="state-msg">Loading the latest forecasts</p>';
  var A=fetch('https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lng+'&daily=precipitation_sum&forecast_days=7&timezone=Asia%2FKolkata').then(function(r){if(!r.ok)throw 0;return r.json();});
  var B=fetch('https://flood-api.open-meteo.com/v1/flood?latitude='+lat+'&longitude='+lng+'&daily=river_discharge&past_days='+PAST+'&forecast_days=10').then(function(r){if(!r.ok)throw 0;return r.json();}).catch(function(){return null;});
  var C=fetch('assets/data/river-climate.json?v=1').then(function(r){if(!r.ok)throw 0;return r.json();}).catch(function(){return null;});
  Promise.all([A,B,C]).then(function(res){
    var rain=[].concat(res[0]), flow=res[1]?[].concat(res[1]):null, cl=res[2], from=cl?cl.years[0]:'';
    var maxR=0; rain.forEach(function(x){x.daily.precipitation_sum.forEach(function(v){if(v>maxR)maxR=v;});});
    var h='<table class="sites"><thead><tr><th>Place</th><th class="hide-s hide-m">Daily rain</th><th class="num">Rain, 7 days</th><th class="hide-s">River, past week and next 10 days</th><th class="num">River today</th></tr></thead><tbody>';
    SITES.forEach(function(s,i){
      var r=rain[i].daily.precipitation_sum, tot=r.reduce(function(a,b){return a+(b||0);},0);
      var d=flow&&flow[i]&&flow[i].daily, t=[], q=[];
      if(d)d.time.forEach(function(x,k){if(d.river_discharge[k]!=null){t.push(x);q.push(d.river_discharge[k]);}});
      var today=Math.min(PAST,q.length-1), c=null;
      if(cl)cl.sites.forEach(function(x){if(x.name===s.n)c={p10:x.p10,p50:x.p50,p90:x.p90,max:x.max,step:cl.step_days,from:from};});
      h+='<tr><td class="place"><b>'+esc(s.n)+'</b><i>'+esc(s.r)+'</i></td><td class="hide-s hide-m">'+bars(r,Math.max(maxR,10))+'</td><td class="num">'+tot.toFixed(0)+' mm</td>'
        +'<td class="hide-s">'+(q.length>1?riverLine(t,q,c,today):'<span class="muted">No data</span>')+'</td>'
        +'<td class="num">'+(q.length?Math.round(q[today])+' m³/s'+status(t,q,c,today,opt.hindi):'')+'</td></tr>';
    });
    if(window.siteTrack)siteTrack('action','Live feed','Forecast loaded');
    el.innerHTML=h+'</tbody></table>'
      +'<p class="key sans hide-s">'+(cl?'<span><i class="k-band"></i>Normal range: the middle 80% of flows on these dates, '+cl.years[0]+' to '+cl.years[1]+'</span><span><i class="k-med"></i>Median</span>':'')+'<span><i class="k-flow"></i>River flow, with a tick at today</span></p>'
      +'<p class="muted sans" style="font-size:.82rem;margin-top:6px"><span class="hide-s hide-m">Rain bars share one scale across places. </span>River flow is modelled by GloFAS for the nearest main-river grid cell (about 5 km), not measured at a gauge. Fetched '+new Date().toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'; GloFAS issues one forecast a day. For warnings, follow IMD and the Uttarakhand State Disaster Management Authority.</p>';
  }).catch(function(){
    if(window.siteTrack)siteTrack('action','Live feed','Forecast unavailable');
    el.innerHTML='<p class="state-msg">Live forecasts appear when this page runs on the public website. This preview cannot reach outside data services.</p>';
  });
}
window.RiverOutlook=render;
})();
