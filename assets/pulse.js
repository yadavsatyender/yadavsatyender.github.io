/* Global hazard pulse for hub.html.
   Live feeds: GDACS (floods, droughts, tropical cyclones), NASA EONET (floods, landslides, storms),
   USGS (earthquakes M4.5+), BIPAD, NVE and NWS via IEM (landslide reports), IFRC GO (context only). Drawn on the site's own SVG world map: no tiles, no map library. */
(function(){
'use strict';
var card=document.getElementById('pulse-card'); if(!card)return;
var svg=document.getElementById('pulse'), box=document.getElementById('pz-mapbox'), g=document.getElementById('pulse-pts'),
    tip=document.getElementById('pz-tip'), sumEl=document.getElementById('pz-sum'), listEl=document.getElementById('evlist'),
    lh=document.getElementById('pz-lh'), more=document.getElementById('pz-more'), det=document.getElementById('pz-detail'),
    typesEl=document.getElementById('pz-types'), sigEl=document.getElementById('pz-sig'), regEl=document.getElementById('pz-reg'),
    expBtn=document.getElementById('pz-exp'), msg=document.getElementById('pulse-msg');
var RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function track(a,b){if(window.siteTrack)siteTrack('action',a,b);}

/* ---------- Hazard kinds ---------- */
var K={
  flood:{one:'Flood',many:'Floods',col:'--hz-water',shape:'circle',find:{hazard:'flood',label:'Find flood datasets'}},
  storm:{one:'Tropical cyclone or storm',many:'Storms',col:'--hz-water',shape:'diamond',find:{hazard:'flood',label:'Find flood and rainfall datasets'}},
  landslide:{one:'Landslide report',many:'Landslide reports',col:'--hz-ground',shape:'triangle',find:{hazard:'landslide',label:'Find landslide datasets'}},
  drought:{one:'Drought',many:'Droughts',col:'--hz-ground',shape:'square',find:{hazard:'drought',label:'Find drought datasets'}},
  quake:{one:'Earthquake',many:'Earthquakes',col:'--hz-quake',shape:'ring',find:{q:'earthquake',label:'Find earthquake datasets'}},
  past:{one:'Past disaster',many:'Past disasters',col:'--hz-ground',shape:'circle',find:null}
};
var ORDER=['flood','storm','landslide','drought','quake'];
function icon(kind,size){
  size=size||14;var c='var('+K[kind].col+')',h=size/2,s='';
  switch(K[kind].shape){
    case 'circle':s='<circle cx="'+h+'" cy="'+h+'" r="'+(h-2)+'" fill="'+c+'"/>';break;
    case 'diamond':s='<path d="M'+h+' 1L'+(size-1)+' '+h+'L'+h+' '+(size-1)+'L1 '+h+'Z" fill="'+c+'"/>';break;
    case 'triangle':s='<path d="M'+h+' 1.5L'+(size-1.5)+' '+(size-2)+'H1.5Z" fill="'+c+'"/>';break;
    case 'square':s='<rect x="2" y="2" width="'+(size-4)+'" height="'+(size-4)+'" fill="'+c+'"/>';break;
    case 'ring':s='<circle cx="'+h+'" cy="'+h+'" r="'+(h-2.5)+'" fill="'+c+'" fill-opacity=".3" stroke="'+c+'" stroke-width="1.6"/>';break;
  }
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'" aria-hidden="true" focusable="false">'+s+'</svg>';
}

/* ---------- State ---------- */
var EV=[], on={flood:1,storm:1,landslide:1,drought:1,quake:1}, sigOnly=false, sel=null, showAll=false, full=false, fallback=false;
var view={x:0,y:0,w:1000}, A=0.5;
function P(lat,lng){return [(lng+180)/360*1000,(90-lat)/180*500];}
function visible(){return EV.filter(function(e){return (fallback||on[e.kind])&&(!sigOnly||e.sig);});}

/* ---------- Dates ---------- */
function d(iso){var t=new Date(iso);return isNaN(t)?'':t.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});}
function dShort(iso){var t=new Date(iso);return isNaN(t)?'':t.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});}
function ago(iso){var h=(Date.now()-new Date(iso))/36e5;if(!(h>=0))return '';if(h<1)return 'less than an hour ago';if(h<24)return Math.round(h)+(Math.round(h)===1?' hour ago':' hours ago');var n=Math.round(h/24);return n+(n===1?' day ago':' days ago');}
function utc(iso){var t=new Date(iso);return d(iso)+', '+String(t.getUTCHours()).padStart(2,'0')+':'+String(t.getUTCMinutes()).padStart(2,'0')+' UTC';}
function ll(lat,lng){return Math.abs(lat).toFixed(2)+'° '+(lat>=0?'N':'S')+', '+Math.abs(lng).toFixed(2)+'° '+(lng>=0?'E':'W');}
function ymd(t){return t.toISOString().slice(0,10);}
/* GDACS gives times without a zone (they are UTC); without the Z, browsers would read them as local time */
function z(s){return s&&typeof s==='string'&&!/(Z|[+-]\d\d:?\d\d)$/.test(s)?s+'Z':s;}

/* ---------- Feeds ---------- */
var Q=window.HazQuality, get=Q.read, historyBySource=Q.snapshot();
function gdacs(from,now){
  return 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=FL;DR;TC&alertlevel=Green;Orange;Red&fromdate='+ymd(from)+'&todate='+ymd(now);
}
var EO='https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&category=floods,severeStorms&limit=120';
var US='https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson';
var GMAP={FL:'flood',TC:'storm',DR:'drought'}, EMAP={floods:'flood',severeStorms:'storm'};
var slides=window.HazcadeSlides;
var NASA_SLIDES='https://eonet.gsfc.nasa.gov/api/v3/events?category=landslides&status=all&days=30';
var GO='https://goadmin.ifrc.org/api/v2/event/?dtype=24&ordering=-disaster_start_date&limit=10';
var srcOK={}, sourceNames={g:'GDACS',e:'NASA EONET',u:'USGS',l:'NASA landslides',i:'NWS via IEM',b:'Nepal BIPAD',v:'Norway NVE'};
var slideSources=['b','v','i','l'];
var slideLine=document.getElementById('pz-coverage'), isolate=document.getElementById('pz-isolate');
var SS=window.SourceStatus&&document.getElementById('pz-status')?SourceStatus(document.getElementById('pz-status'),{id:'pulse'}):null;
var MIN=6e4;
function latest(a){var m=null;a.forEach(function(x){var t=Date.parse(x);if(!isNaN(t)&&(m==null||t>m))m=t;});return m==null?null:new Date(m).toISOString();}
function plural(n,one,many){return n+' '+(n===1?one:many);}
function status(k,j,at,error){
  if(!SS)return;
  var name=sourceNames[k];
  var what={g:'Floods, droughts, tropical cyclones; last 30 days',e:'Open floods and storms; last 30 days',l:'EONET landslide points, open and closed; 30 days',i:'U.S. NWS local storm reports; 30 days',b:'Verified and approved Nepal landslide reports; 30 days',v:'Registered mainland release points with exact time; 30 days',u:'Earthquakes M4.5+; last 7 days'}[k];
  if(pending[k]){SS.set(k,{name:name,what:what,state:'loading'});return;}
  if(!j){
    const message=error?.message||'Request failed';
    const unavailable=/^(HTTP|Rate limited)/.test(message)||error?.name==='AbortError'||error instanceof TypeError;
    SS.set(k,{name,what,state:unavailable?'failed':'invalid',checked_at:at,
      note:unavailable?'Request unavailable. This source is excluded from current counts.':'Rejected response. '+message});
    return;
  }
  var r={name:name,what:what,state:'ok'};
  if(slideSources.includes(k)){
    r.via={i:'Iowa Environmental Mesonet archive',l:'NASA EONET',b:'BIPAD public incident API',v:'NVE Skredhendelser'}[k];
    if(j.partial)r.note='Incomplete response. Only the records received are shown.';
    r.count=j.records.length+' mapped · '+j.excluded+' excluded'+(j.duplicates?' · '+j.duplicates+' repeated':'');
    r.times=[['Retrieved',at,'retrieved'],['Latest mapped report',latest(j.records.map(e=>e.date)),'observed']];
    r.basis=k==='b'?'BIPAD verification and approval flags are required. Dates are displayed in Nepal time. The UTC timestamp can represent local midnight.':
      k==='v'?'Registered rock and soil movements with exact time codes. Snow and ice events are excluded.':
      k==='i'?'Preliminary U.S. reports coded LANDSLIDE with explicit movement in the remarks. This screen can miss reports or retain errors.':'First observation must be a point in the time window. Reporting is sparse worldwide.';
  } else if(k==='g'){
    var f=(j.features).filter(function(x){return x.properties&&GMAP[x.properties.eventtype];});
    r.count=f.length?plural(f.length,'event','events')+' in the list':'No events in the list: a successful, empty answer';
    var obs=latest(f.map(function(x){return z(x.properties.todate);}));
    if(j===viaRelay){
      r.via='Copy kept by the Hazcade relay';
      if(j.fetched){r.ageFrom=j.fetched;r.maxAge=90*MIN;}else r.note='This copy carries no fetch time, so its age is unknown.';
      r.times=[['Copy fetched from GDACS',j.fetched,'retrieved'],['Latest event update in the list',obs,'observed']];
      r.basis='The relay fetches GDACS every 30 minutes and keeps the last good copy, so this copy is marked stale after 90 minutes. GDACS publishes no update schedule of its own.';
    } else {
      r.via='Direct from GDACS';
      r.times=[['Retrieved',at,'retrieved'],['Latest event update in the list',obs,'observed']];
      r.basis='Read live from GDACS. GDACS publishes no update schedule or feed timestamp, so its freshness cannot be judged.';
    }
  } else if(k==='e'){
    var ev=j.events;
    r.via='Direct from NASA EONET';
    r.count=ev.length?plural(ev.length,'open event','open events'):'No open events: a successful, empty answer';
    r.times=[['Retrieved',at,'retrieved'],['Latest event observation',latest(ev.map(function(e){var g=e.geometry||[];return g.length?g[g.length-1].date:null;})),'observed']];
    r.basis='Read live from NASA EONET, which publishes no update schedule or feed timestamp, so its freshness cannot be judged. EONET compiles events from other sources and lists them while they stay open.';
  } else {
    var fs=j.features, gen=j.metadata&&j.metadata.generated?new Date(j.metadata.generated).toISOString():null;
    r.via='Direct from USGS';
    r.count=fs.length?plural(fs.length,'earthquake','earthquakes'):'No earthquakes of M4.5 or more: a successful, empty answer';
    if(gen){r.ageFrom=gen;r.maxAge=15*MIN;}
    r.times=[['Retrieved',at,'retrieved'],['Feed generated by USGS',gen,'generated'],['Latest earthquake in the feed',latest(fs.map(function(q){return q.properties&&q.properties.time?new Date(q.properties.time).toISOString():null;})),'observed']];
    r.basis='USGS updates this feed every minute, so it is marked stale if it was generated more than 15 minutes ago.';
  }
  r.partial=!!j.partial;
  r.empty=!(j.records||j.events||j.features).length;
  r.received=at;
  if(r.partial)r.note='Incomplete source coverage. Counts cover only usable records.';
  SS.set(k,r);
}

function fromGdacs(j){
  var out=[],seen={};
  ((j&&j.features)||[]).forEach(function(f){
    var p=f.properties||{},kind=GMAP[p.eventtype],c=f.geometry&&f.geometry.coordinates;
    if(!kind||!c||c.length<2)return; var key=p.eventtype+p.eventid; if(seen[key])return; seen[key]=1;
    var title=p.name||'';
    if(kind==='drought'&&p.eventname)title='Drought, '+p.eventname.replace(/-\d{4}$/,'');
    var sev=(p.severitydata&&p.severitydata.severitytext||'').trim(); if(/^Magnitude 0\b/.test(sev))sev=''; sev=sev.replace(/\d{4,}/g,function(x){return (+x).toLocaleString('en-GB');}).replace(/km2\b/g,'km²');
    var lvl=(p.alertlevel||'').toLowerCase();
    out.push({id:'g'+key,kind:kind,title:title,lat:c[1],lng:c[0],date:z(p.todate),from:z(p.fromdate),src:'GDACS',
      url:p.url&&p.url.report,level:lvl,sev:sev,where:(p.country||'').split(',').map(function(s){return s.trim();}).filter(Boolean).join(', '),
      sig:lvl==='orange'||lvl==='red',current:p.iscurrent==='true'});
  });
  return out;
}
function fromEonet(j,tcNames){
  var out=[];
  ((j&&j.events)||[]).forEach(function(e){
    if(slides&&slides.isSlide(e))return;
    var geo=e.geometry&&e.geometry[e.geometry.length-1]; if(!geo)return;
    var c=geo.type==='Point'?geo.coordinates:(geo.coordinates&&geo.coordinates[0]&&geo.coordinates[0][0]); if(!c)return;
    var kind=EMAP[e.categories&&e.categories[0]&&e.categories[0].id]; if(!kind)return;
    if(kind==='storm'){var w=(e.title||'').toLowerCase().split(/\s+/).pop(); if(w&&tcNames.some(function(n){return n.indexOf(w)>=0;}))return;}
    var src=e.sources&&e.sources[0];
    out.push({id:'e'+e.id,kind:kind,title:e.title,lat:c[1],lng:c[0],date:geo.date,from:e.geometry[0]&&e.geometry[0].date,src:'NASA EONET',
      url:(src&&src.url)||e.link,wind:geo.magnitudeValue&&geo.magnitudeUnit==='kts'?geo.magnitudeValue:null,sig:false,feed:src&&src.id});
  });
  return out;
}
function fromUsgs(j){
  return ((j&&j.features)||[]).map(function(q){
    var p=q.properties||{},c=q.geometry.coordinates,al=(p.alert||'').toLowerCase();
    return {id:'u'+q.id,kind:'quake',title:'M'+(+p.mag).toFixed(1)+', '+(p.place||'Earthquake'),place:p.place,lat:c[1],lng:c[0],depth:c[2],date:new Date(p.time).toISOString(),
      src:'USGS',url:p.url,mag:+p.mag,pager:al,tsunami:p.tsunami===1,sig:p.mag>=6||al==='yellow'||al==='orange'||al==='red'};
  });
}

/* Keep provider refreshes independent. Only a validated direct response can supersede a relay copy. */
var RAW={}, pending={g:1,e:1,u:1,l:1,i:1,b:1,v:1}, loaded=false, viaRelay=null;
Object.keys(pending).forEach(k=>status(k));
function busy(){return Object.values(pending).some(Boolean);}
function coverage(){
  if(!slideLine||!isolate)return;
  function number(k){return pending[k]?'…':RAW[k]?RAW[k].records.length+(RAW[k].partial?' (partial)':''):'unavailable';}
  slideLine.textContent='30 days · Nepal '+number('b')+' · Norway '+number('v')+' · U.S. '+number('i')+' · NASA global '+number('l')+'. No dedicated India feed connected.';
  isolate.hidden=!onlySlides()&&!EV.some(e=>e.kind==='landslide');
}
function rebuild(){
  if(fallback&&Object.values(srcOK).some(Boolean)){
    fallback=false; msg.textContent=''; typesEl.hidden=false; sigEl.parentNode.hidden=false;
    if(slideLine)slideLine.parentNode.hidden=false;
  }
  var gd=fromGdacs(RAW.g);
  var tc=gd.filter(function(e){return e.kind==='storm';}).map(function(e){return e.title.toLowerCase();});
  EV=gd.concat(fromEonet(RAW.e,tc),fromUsgs(RAW.u), slideSources.flatMap(k=>RAW[k]?RAW[k].records:[]));
  coverage();
  if(sel){
    const revised=byId(sel.id);
    if(!revised)closeDetail(true);
    else if(JSON.stringify(revised)!==JSON.stringify(sel))select(revised,true,true);
  }
  if(EV.length){if(!loaded){loaded=true;track('Live feed','Events loaded');}chips();summary();draw();list();}
  else if(!busy()){
    if(!Object.values(srcOK).some(Boolean))showFallback();
    else{chips();summary();draw();list();} // the feeds answered, with no events: not a failure
  }
  else summary();
}
async function receive(k,start,end){
  if(k==='u')return Q.events(k,await get(US));
  if(k==='e')return Q.events(k,await get(EO,45000));
  if(k==='g'){
    const relay='https://himalaya-alerts.yadavsatyender.workers.dev/gdacs';
    try{
      const direct=Q.events(k,await get(gdacs(new Date(start),new Date(end)),45000));
      viaRelay=null;
      return direct;
    }catch(primary){
      let data;
      try{data=await get(relay,45000);}catch(other){throw primary;}
      const copy=Q.events(k,data);
      if(!Q.timestamp(copy.fetched))throw Error('Missing GDACS copy time');
      viaRelay=copy;
      return copy;
    }
  }
  if(k==='b')return slides.loadNepal(get,start,end);
  if(k==='v')return slides.norway(await get(slides.norwayQuery(start)),start,end);
  if(k==='l')return slides.nasa(await get(NASA_SLIDES,45000),start,end);
  if(k==='i')return slides.nws(await get(slides.query(start,end),20000,true),start,end);
}
async function refresh(k){
  const end=Date.now(), start=end-30*864e5;
  let value=null,error;
  try{
    const j=await receive(k,start,end);
    const t=k==='u'?j.metadata.generated:k==='g'&&j===viaRelay?Date.parse(j.fetched):end;
    const stale=k==='u'&&Date.now()-t>15*MIN||k==='g'&&j===viaRelay&&Date.now()-t>90*MIN;
    if(!stale&&!historyBySource.put(k,j,t))throw Error('Out-of-order source timestamp');
    value=j;
  }catch(e){error=e;}
  pending[k]=0;
  status(k,value,new Date().toISOString(),error);
  RAW[k]=SS?.judge(k)==='stale'?null:value;
  srcOK[k]=!!RAW[k];
  rebuild();
}
const intervals={u:5,g:30,e:60,l:60,i:60,b:180,v:180};
Object.keys(intervals).forEach(k=>Q.poll(()=>refresh(k),intervals[k]*MIN));
function expire(){
  let changed=false;
  for(const k of Object.keys(RAW)){
    if(RAW[k]&&SS?.judge(k)==='stale'){RAW[k]=null;srcOK[k]=false;changed=true;}
  }
  if(changed)rebuild();
}
setInterval(expire,MIN);
document.addEventListener('visibilitychange',expire);
const context=document.getElementById('pz-go');
if(context&&slides)Q.poll(async()=>{
  try{
    const end=Date.now(),rows=slides.emergencies(await get(GO,45000),end-30*864e5,end);
    context.textContent=rows.length?'Recent IFRC GO landslide emergencies (separate from map counts) · ':'No matches among the ten latest IFRC GO landslide emergencies in this 30-day window.';
    rows.forEach(function(r,i){
      var link=document.createElement('a');
      link.href='https://go.ifrc.org/emergencies/'+r.id+'/overview';
      link.textContent=r.place+' · '+d(r.date);
      link.target='_blank';link.rel='noopener';
      if(i)context.append(' / ');
      context.append(link);
    });
  }catch(e){context.textContent='IFRC GO emergency records unavailable.';}
},60*MIN);
function showFallback(){
  if(fallback)return;
  if(sel)closeDetail(true);
  EV=[]; draw(); list();
  track('Live feed','Events unavailable');
  fallback=true; if(slideLine)slideLine.parentNode.hidden=true; typesEl.hidden=true; sigEl.parentNode.hidden=true;
  msg.innerHTML='<p class="state-msg">None of the map feeds supplied usable current data, so current events cannot be shown. This does not mean there are none. Automatic retries are scheduled, or see <a href="https://www.gdacs.org/" target="_blank" rel="noopener">GDACS</a> and <a href="https://earthquake.usgs.gov/earthquakes/map/" target="_blank" rel="noopener">USGS</a> directly. Shown instead: selected past disasters from my research reading, not current events.</p>';
  sumEl.textContent='';
  fetch('assets/data/events.json').then(function(r){return r.json();}).then(function(dd){
    if(!fallback)return;
    EV=dd.events.map(function(e,i){return {id:'p'+i,kind:'past',title:e.name,lat:e.lat,lng:e.lng,year:e.year,what:e.kind,date:String(e.year),sig:false};});
    draw();list();
  }).catch(function(){});
}
fetch('assets/data/land-path.txt').then(function(r){return r.text();}).then(function(t){document.getElementById('landpath').setAttribute('d',t);}).catch(function(){});

/* ---------- Summary ---------- */
function joinList(a){return a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];}
function n(x,one,many){return '<b>'+x+'</b> '+(x===1?one:many);}
function summary(){
  var c=function(k,src){return EV.filter(function(e){return e.kind===k&&(!src||e.src===src);}).length;};
  var parts=[];
  if(srcOK.g&&!RAW.g.partial){
    var g=[];
    if(c('flood','GDACS'))g.push(n(c('flood','GDACS'),'flood','floods'));
    if(c('drought','GDACS'))g.push(n(c('drought','GDACS'),'drought','droughts'));
    if(c('storm','GDACS'))g.push(n(c('storm','GDACS'),'tropical cyclone','tropical cyclones'));
    var hi=EV.filter(function(e){return e.src==='GDACS'&&e.sig;}).length;
    if(g.length)parts.push('In the last 30 days GDACS flagged '+joinList(g)+'; '+(hi?'<b>'+hi+'</b> '+(hi===1?'is':'are')+' at Orange or Red alert.':'none rose above Green alert.'));
    else parts.push('GDACS flagged no floods, droughts or tropical cyclones in the last 30 days.');
  }
  if(srcOK.u&&!RAW.u.partial){
    var qs=EV.filter(function(e){return e.kind==='quake';});
    if(qs.length){
      var big=qs.reduce(function(a,b){return b.mag>a.mag?b:a;});
      parts.push('In the last 7 days USGS recorded '+n(qs.length,'earthquake','earthquakes')+' of magnitude 4.5 or more; the largest was <b>M'+big.mag.toFixed(1)+'</b>, '+esc(big.place||'')+'.');
    } else parts.push('USGS recorded no earthquakes of magnitude 4.5 or more in the last 7 days.');
  }
  const incomplete=Object.keys(RAW).filter(k=>RAW[k]?.partial).map(k=>sourceNames[k]);
  if(incomplete.length)parts.push('Partial coverage from '+joinList(incomplete)+'.');
  var wait=[],down=[];
  Object.keys(pending).forEach(function(k){
    if(pending[k])wait.push(sourceNames[k]);else if(!srcOK[k])down.push(sourceNames[k]);
  });
  var old=SS?[['g','GDACS'],['u','USGS']].filter(function(x){return SS.judge(x[0])==='stale';}).map(function(x){return x[1];}):[];
  if(old.length)parts.push('The '+joinList(old)+' '+(old.length>1?'lists are':'list is')+' older than usual; see Data status below.');
  if(wait.length)parts.push('Still loading: '+joinList(wait)+'.');
  if(down.length)parts.push(joinList(down)+' returned no usable data, so '+(down.length>1?'their':'its')+' events are missing. Automatic retries are scheduled.');
  if(!EV.length){sumEl.innerHTML=parts.join(' ')||'Loading current events…';return;}
  var hm=EV.filter(function(e){return e.lat>=26&&e.lat<=38&&e.lng>=70&&e.lng<=100;}).length;
  if(hm)parts.push('Himalayan region: '+n(hm,'record','records')+' on the map now. For official alerts, see the <a href="himalaya.html">Indian Himalaya page</a>.');
  sumEl.innerHTML=parts.join(' ');
}

/* ---------- Chips ---------- */
function chips(){
  var focused=typesEl.contains(document.activeElement)&&document.activeElement.dataset.k;
  typesEl.innerHTML=ORDER.map(function(k){
    var c=EV.filter(function(e){return e.kind===k;}).length;
    const sources=k==='quake'?['u']:k==='drought'?['g']:['g','e'];
    if(k!=='landslide'&&sources.some(id=>!RAW[id]||RAW[id].partial))c=c?c+' (partial)':'—';
    if(k==='landslide')c=slides?slides.label(c,slideSources.some(id=>pending[id]),slideSources.some(id=>!RAW[id]||RAW[id].partial)):'—';
    return '<button type="button" data-k="'+k+'" aria-pressed="'+(on[k]?'true':'false')+'">'+icon(k,13)+K[k].many+' <span class="n">'+c+'</span></button>';
  }).join('');
  if(focused)typesEl.querySelector('[data-k="'+focused+'"]').focus({preventScroll:true});
}
function onlySlides(){return on.landslide&&!sigOnly&&ORDER.every(k=>k==='landslide'||!on[k]);}
function updateIsolate(){coverage();if(isolate)isolate.textContent=onlySlides()?'Show all hazards':'Only landslide reports';}
function focusReports(all,area){
  showAll=false;
  ORDER.forEach(k=>on[k]=all||k==='landslide');
  sigOnly=sigEl.checked=false;
  closeDetail(true);chips();updateIsolate();region(area);list();
}
if(isolate)isolate.addEventListener('click',()=>focusReports(onlySlides(),'world'));
var himButton=document.getElementById('pz-himalaya');
if(himButton)himButton.addEventListener('click',()=>focusReports(false,'himalaya'));
typesEl.addEventListener('click',function(e){
  var b=e.target.closest('button'); if(!b)return; var k=b.dataset.k; on[k]=!on[k];updateIsolate();
  b.setAttribute('aria-pressed',on[k]?'true':'false'); track('Hazard pulse','Layer '+K[k].many+(on[k]?' on':' off'));
  if(sel&&!on[sel.kind])closeDetail(true); draw();list();
});
sigEl.addEventListener('change',function(){sigOnly=sigEl.checked;updateIsolate();track('Hazard pulse',sigOnly?'Significant only':'All events');if(sel&&sigOnly&&!sel.sig)closeDetail(true);draw();list();});

/* ---------- View and zoom ---------- */
var REG={world:[-180,-90,180,90],himalaya:[70,26,100,38],sasia:[60,5,100,40],eap:[92,-48,180,52],am:[-170,-56,-30,72],eaf:[-25,-36,62,72]};
function measure(){var w=box.clientWidth,h=box.clientHeight;A=w&&h?h/w:0.5;}
function setView(x,y,w,keepReg){
  w=Math.max(30,Math.min(1000,w)); var h=w*A;
  x=w>=1000?(1000-w)/2:Math.max(0,Math.min(1000-w,x));
  y=h>=500?(500-h)/2:Math.max(0,Math.min(500-h,y));
  view={x:x,y:y,w:w}; svg.setAttribute('viewBox',x.toFixed(2)+' '+y.toFixed(2)+' '+w.toFixed(2)+' '+h.toFixed(2));
  svg.classList.toggle('grab',w<999||full);
  if(!keepReg)regEl.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed','false');});
  schedule();
}
function region(r){
  var b=REG[r],x0=(b[0]+180)/360*1000,x1=(b[2]+180)/360*1000,y0=(90-b[3])/180*500,y1=(90-b[1])/180*500;
  var w=Math.max(x1-x0,(y1-y0)/A); setView((x0+x1)/2-w/2,(y0+y1)/2-w*A/2,w,true);
  regEl.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.r===r?'true':'false');});
}
function upp(){return view.w/(box.clientWidth||1000);} // map units per screen pixel
function zoomAt(f,px,py){
  var u=upp(),mx=view.x+px*u,my=view.y+py*u,w=Math.max(30,Math.min(1000,view.w/f)),u2=w/(box.clientWidth||1000);
  setView(mx-px*u2,my-py*u2,w);
}
regEl.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;region(b.dataset.r);track('Hazard pulse','Region '+b.textContent);});
document.getElementById('pz-zin').addEventListener('click',function(){zoomAt(1.6,box.clientWidth/2,box.clientHeight/2);});
document.getElementById('pz-zout').addEventListener('click',function(){zoomAt(1/1.6,box.clientWidth/2,box.clientHeight/2);});
var raf=0;function schedule(){if(raf)return;raf=requestAnimationFrame(function(){raf=0;draw();list();});}

/* ---------- Drawing ---------- */
function size(e){return e.kind==='quake'?2.6+Math.max(0,e.mag-4.5)*2.3:(e.sig?6.5:5);}
function shape(e,x,y,u){
  var s=size(e)*u,c='var('+K[e.kind].col+')',st=' stroke="var(--paper)" stroke-width="1" vector-effect="non-scaling-stroke"';
  switch(K[e.kind].shape){
    case 'circle':return '<circle cx="'+x+'" cy="'+y+'" r="'+s+'" fill="'+c+'"'+st+'/>';
    case 'diamond':var a=s*1.3;return '<path d="M'+x+' '+(y-a)+'L'+(x+a)+' '+y+'L'+x+' '+(y+a)+'L'+(x-a)+' '+y+'Z" fill="'+c+'"'+st+'/>';
    case 'triangle':return '<path d="M'+x+' '+(y-s*1.25)+'L'+(x+s*1.15)+' '+(y+s*.85)+'L'+(x-s*1.15)+' '+(y+s*.85)+'Z" fill="'+c+'"'+st+'/>';
    case 'square':return '<rect x="'+(x-s*.9)+'" y="'+(y-s*.9)+'" width="'+(s*1.8)+'" height="'+(s*1.8)+'" fill="'+c+'"'+st+'/>';
    case 'ring':return '<circle cx="'+x+'" cy="'+y+'" r="'+s+'" fill="'+c+'" fill-opacity=".28" stroke="'+c+'" stroke-width="1.4" vector-effect="non-scaling-stroke"/>';
  }
}
function ring(x,y,r,w){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="var(--ink)" stroke-width="'+w+'" vector-effect="non-scaling-stroke"/>';}
// Same reference towns as the Indian Himalaya page. Labels are never selectable reports.
function landmarks(u){
  if(view.w>120)return '';
  const small=box.clientWidth<550;
  const towns=[['Leh',34.16,77.58],['Dehradun',30.32,78.03],['Kathmandu',27.71,85.32],['Lhasa',29.65,91.17]];
  return towns.map(([town,lat,lon])=>{
    const [x,y]=P(lat,lon);
    const below=town==='Kathmandu';
    return '<g aria-hidden="true" transform="translate('+x+' '+y+') scale('+u+')" fill="var(--scree)"><circle r="1.7"/><text font-family="var(--sans)" font-size="'+(small?10:12)+'" text-anchor="middle" y="'+(below?20:-10)+'">'+town+'</text></g>';
  }).join('');
}
function draw(){
  var u=upp(),vs=visible().slice().sort(function(a,b){
    if(a.sig!==b.sig)return a.sig?1:-1;
    if(a.kind==='quake'&&b.kind==='quake')return b.mag-a.mag;
    return (a.kind==='quake'?0:1)-(b.kind==='quake'?0:1);
  }),s='';
  s=landmarks(u);
  vs.forEach(function(e){var p=P(e.lat,e.lng),x=+p[0].toFixed(2),y=+p[1].toFixed(2);s+=shape(e,x,y,u);if(e.sig)s+=ring(x,y,(size(e)+3.5)*u,1.3);});
  if(sel){var p=P(sel.lat,sel.lng);s+=ring(+p[0].toFixed(2),+p[1].toFixed(2),(size(sel)+7)*u,2.4)+shape(sel,+p[0].toFixed(2),+p[1].toFixed(2),u);}
  g.innerHTML=s;
}

/* ---------- Picking ---------- */
function local(ev){var r=box.getBoundingClientRect();return [ev.clientX-r.left,ev.clientY-r.top];}
function near(px,py,touch){
  var u=upp(),out=[];
  visible().forEach(function(e){
    var p=P(e.lat,e.lng),sx=(p[0]-view.x)/u,sy=(p[1]-view.y)/u,dd=Math.hypot(sx-px,sy-py),lim=Math.max(size(e)+4,touch?16:10);
    if(dd<=lim)out.push({e:e,d:dd,on:dd<=size(e)+1.5});
  });
  out.sort(function(a,b){return a.d-b.d;});
  var direct=out.filter(function(o){return o.on;}); // symbols actually under the pointer win
  return (direct.length?direct:out).map(function(o){return o.e;});
}

/* ---------- Pointer: hover, click, drag, pinch ---------- */
var pts={},drag=null,moved=false,pinch=null;
svg.addEventListener('pointerdown',function(ev){
  var touch=ev.pointerType==='touch';
  pts[ev.pointerId]=local(ev);
  var ids=Object.keys(pts);
  if(ids.length===2&&full){var a=pts[ids[0]],b=pts[ids[1]];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),w:view.w};drag=null;return;}
  moved=false;
  if(!touch||full){drag={p:local(ev),x:view.x,y:view.y};try{svg.setPointerCapture(ev.pointerId);}catch(e){}}
  else drag={p:local(ev),x:view.x,y:view.y,passive:true};
});
svg.addEventListener('pointermove',function(ev){
  var p=local(ev);
  if(pts[ev.pointerId])pts[ev.pointerId]=p;
  if(pinch){var ids=Object.keys(pts);if(ids.length===2){var a=pts[ids[0]],b=pts[ids[1]],dd=Math.hypot(a[0]-b[0],a[1]-b[1]);moved=true;zoomAt(view.w/(pinch.w*pinch.d/dd),(a[0]+b[0])/2,(a[1]+b[1])/2);}return;}
  if(drag){
    var dx=p[0]-drag.p[0],dy=p[1]-drag.p[1];
    if(Math.abs(dx)+Math.abs(dy)>5)moved=true;
    if(moved&&!drag.passive&&(view.w<999||full)){svg.classList.add('grabbing');var u=upp();setView(drag.x-dx*u,drag.y-dy*u,view.w);tip.hidden=true;return;}
  }
  if(ev.pointerType==='mouse'&&!drag){
    var hits=near(p[0],p[1],false);
    svg.classList.toggle('hit',hits.length>0);
    if(hits.length){tip.hidden=false;tip.style.left=p[0]+'px';tip.style.top=p[1]+'px';tip.textContent=hits[0].title+(hits.length>1?' (+'+(hits.length-1)+' more here)':'');}
    else tip.hidden=true;
  }
});
function up(ev){
  var p=local(ev),wasDrag=moved,touch=ev.pointerType==='touch';
  delete pts[ev.pointerId];
  if(pinch){if(Object.keys(pts).length<2)pinch=null;drag=null;moved=true;return;}
  svg.classList.remove('grabbing');
  if(drag&&!wasDrag&&ev.type==='pointerup'){var hits=near(p[0],p[1],touch);if(hits.length)pick(hits);}
  drag=null;
}
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',function(){tip.hidden=true;});
box.addEventListener('wheel',function(ev){if(!full)return;ev.preventDefault();var p=local(ev);zoomAt(Math.exp(-ev.deltaY*0.0022),p[0],p[1]);},{passive:false});

/* ---------- Details ---------- */
function byId(id){for(var i=0;i<EV.length;i++)if(EV[i].id===id)return EV[i];return null;}
function pick(hits){
  if(hits.length===1){select(hits[0],true);return;}
  sel=null;draw();
  det.hidden=false;
  det.innerHTML='<div class="pz-dh"><span class="k">'+hits.length+' events at this spot</span><button type="button" class="pz-x" data-close>Back to the list</button></div>'
    +'<h4 tabindex="-1">Choose an event</h4><ul class="pz-cl">'+hits.slice(0,12).map(function(e){
      return '<li><button type="button" data-id="'+esc(e.id)+'">'+icon(e.kind)+'<span>'+esc(e.title)+'</span></button></li>';}).join('')+'</ul>';
  det.querySelector('h4').focus({preventScroll:true});
}
function lvl(l){return l?'<span class="lvl '+esc(l)+'"><i aria-hidden="true"></i>'+esc(l.charAt(0).toUpperCase()+l.slice(1))+'</span>':'';}
function select(e,fromMap,quiet){
  sel=e; if(!quiet)track('Hazard pulse','Event '+K[e.kind].one);
  if(!fromMap){ // bring it into view if the map is zoomed away from it
    var p=P(e.lat,e.lng),h=view.w*A;
    if(p[0]<view.x||p[0]>view.x+view.w||p[1]<view.y||p[1]>view.y+h)setView(p[0]-view.w/2,p[1]-h/2,view.w);
  }
  var rows=[],k=K[e.kind];
  if(e.kind==='quake'){
    rows.push(['When',esc(utc(e.date))+' ('+ago(e.date)+')']);
    rows.push(['Where',esc(e.place||'')+'<br>'+ll(e.lat,e.lng)]);
    rows.push(['Magnitude','M'+e.mag.toFixed(1)+', depth '+Math.round(e.depth)+' km']);
    if(e.pager)rows.push(['USGS PAGER',lvl(e.pager)+' estimated impact']);
    if(e.tsunami)rows.push(['Tsunami','USGS flags this event for possible tsunami; check official tsunami centres']);
  } else if(e.kind==='landslide'){
    rows.push(e.localDay?['Incident date',d(e.localDay)+' (Nepal)']:[e.office?'Valid time':e.evidence?'Recorded time':'First observation',esc(utc(e.date))]);
    rows.push(['Approx. location',ll(e.lat,e.lng)]);
    if(e.office)rows.push(['Office',esc(e.office)],['Reported by',esc(e.reporter||'Unspecified')],['NWS remark',esc(e.note)]);
    rows.push(['Evidence',e.evidence?esc(e.evidence):e.office?'Preliminary local storm report. Automated text screen only.':'EONET point tagged as a landslide. May also describe another hazard.']);
  } else if(e.kind==='past'){
    rows.push(['Year',esc(e.year)]);rows.push(['Type',esc(e.what)]);rows.push(['Where',ll(e.lat,e.lng)]);
  } else {
    var span=e.from&&d(e.from)!==d(e.date)?d(e.from)+' to '+d(e.date):d(e.date);
    rows.push([e.src==='GDACS'?'Period':'Last update',esc(span)+(e.src==='GDACS'&&e.current?' (ongoing)':'')]);
    rows.push(['Where',(e.where?esc(e.where)+'<br>':'')+ll(e.lat,e.lng)]);
    if(e.level)rows.push(['GDACS alert',lvl(e.level)]);
    if(e.sev)rows.push(['Severity',esc(e.sev)]);
    if(e.wind)rows.push(['Wind','About '+Math.round(e.wind*1.852)+' km/h']);
  }
  rows.push(['Source',esc(e.src||'My research reading')]);
  var link=/^https?:\/\//i.test(e.url)?'<a href="'+esc(e.url)+'" target="_blank" rel="noopener">'+(e.office?'Source data (GeoJSON, ±1 minute)':e.src==='GDACS'?'Open the GDACS report':e.src==='USGS'?'Open the USGS event page':'Open the source')+'</a>':'';
  var find=k.find?'<button type="button" class="btn ghost" data-find="'+e.kind+'">'+k.find.label+'</button>':'';
  det.hidden=false;
  det.innerHTML='<div class="pz-dh">'+icon(e.kind)+'<span class="k">'+k.one+'</span><button type="button" class="pz-x" data-close>Back to the list</button></div>'
    +'<h4 tabindex="-1">'+esc(e.title)+'</h4><dl class="pz-dl">'+rows.map(function(r){return '<dt>'+r[0]+'</dt><dd>'+r[1]+'</dd>';}).join('')+'</dl>'
    +'<p class="pz-acts">'+link+find+'</p>';
  draw();
  if(quiet)return;
  if(!fromMap||full||window.innerWidth>960)det.querySelector('h4').focus({preventScroll:true});
  if(fromMap&&!full&&window.innerWidth<=960&&det.scrollIntoView)det.scrollIntoView({block:'nearest',behavior:RM?'auto':'smooth'});
}
var lastListBtn=null;
function closeDetail(quiet){
  det.hidden=true;det.innerHTML='';sel=null;draw();
  if(!quiet&&lastListBtn&&document.body.contains(lastListBtn))lastListBtn.focus();
}
det.addEventListener('click',function(ev){
  if(ev.target.closest('[data-close]')){closeDetail();return;}
  var b=ev.target.closest('[data-id]');if(b){var e=byId(b.dataset.id);if(e)select(e,true);return;}
  var f=ev.target.closest('[data-find]');if(f)findData(f.dataset.find);
});

/* ---------- List ---------- */
function inView(e){var p=P(e.lat,e.lng),h=view.w*A;return p[0]>=view.x&&p[0]<=view.x+view.w&&p[1]>=view.y&&p[1]<=view.y+h;}
function list(){
  var zoomed=view.w<999, vs=visible().filter(function(e){return !zoomed||inView(e);}).sort(function(a,b){
    if(a.sig!==b.sig)return a.sig?-1:1; return String(b.date||'').localeCompare(String(a.date||''));
  });
  if(!EV.length&&!fallback){lh.textContent=busy()?'Loading events…':'No mapped records';listEl.innerHTML=busy()?'':'<li class="empty">No mapped records from the available responses. Check coverage in Data status.</li>';more.hidden=true;return;}
  lh.textContent=(fallback?'Past disasters':onlySlides()?'Latest reports first':'Most significant first')+' · '+vs.length+(zoomed?' in this view':fallback?' events':' records');
  var cap=showAll||full?vs.length:8;
  listEl.classList.toggle('all',showAll);
  listEl.innerHTML=vs.length?vs.slice(0,cap).map(function(e){
    var meta=[K[e.kind].one];if(e.kind==='landslide')meta.push(e.office?'NWS':e.src);
    if(e.level&&e.level!=='green')meta.push(e.level.charAt(0).toUpperCase()+e.level.slice(1)+' alert');
    if(e.pager&&e.pager!=='green')meta.push('PAGER '+e.pager);
    meta.push(e.kind==='past'?e.year:e.src==='GDACS'&&e.current?'ongoing':dShort(e.localDay||e.date));
    return '<li><button type="button" data-id="'+esc(e.id)+'">'+icon(e.kind)+'<span class="t">'+esc(e.title)+'</span><span class="m">'+esc(meta.join(' · '))+'</span></button></li>';
  }).join(''):'<li class="empty">No events match. Turn on more hazard types, or zoom out.</li>';
  more.hidden=full||vs.length<=8;
  more.textContent=showAll?'Show fewer':'Show all '+vs.length;
}
listEl.addEventListener('click',function(ev){var b=ev.target.closest('[data-id]');if(!b)return;lastListBtn=b;var e=byId(b.dataset.id);if(e)select(e,false);});
more.addEventListener('click',function(){showAll=!showAll;list();});

/* ---------- Link to the catalogue ---------- */
function findData(kind){
  var f=K[kind].find; track('Hazard pulse','Find datasets '+K[kind].many);
  if(full)closeFull(true);
  var q=document.getElementById('q');
  var acc=document.querySelector('[data-filter="access"] button[data-v=""]'); if(acc&&acc.getAttribute('aria-pressed')!=='true')acc.click();
  if(f.q){
    var all=document.querySelector('[data-filter="hazard"] button[data-v=""]'); if(all)all.click();
    if(q){q.value=f.q;q.dispatchEvent(new Event('input',{bubbles:true}));}
  } else {
    if(q&&q.value){q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));}
    var hb=document.querySelector('[data-filter="hazard"] button[data-v="'+f.hazard+'"]'); if(hb)hb.click();
  }
  var cat=document.getElementById('catalogue'),h=document.getElementById('cat-h');
  if(cat)cat.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'});
  if(h){h.setAttribute('tabindex','-1');h.focus({preventScroll:true});}
}

/* ---------- Full view ---------- */
var expLabel=expBtn.querySelector('span');
function keepCentre(fn){var cx=view.x+view.w/2,cy=view.y+view.w*A/2,w=view.w;fn();measure();setView(cx-w/2,cy-w*A/2,Math.min(1000,w),true);}
function openFull(){
  if(full)return; full=true;
  keepCentre(function(){card.classList.add('pz-full');document.documentElement.classList.add('pz-lock');});
  card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','pz-h');
  expBtn.setAttribute('aria-expanded','true');expLabel.textContent='Close full view';
  try{history.pushState({pzFull:1},'');}catch(e){}
  list();expBtn.focus();track('Hazard pulse','Expand');
}
function closeFull(fromPop){
  if(!full)return; full=false;
  keepCentre(function(){card.classList.remove('pz-full');document.documentElement.classList.remove('pz-lock');});
  card.removeAttribute('role');card.removeAttribute('aria-modal');card.removeAttribute('aria-labelledby');
  expBtn.setAttribute('aria-expanded','false');expLabel.textContent='Expand map';
  if(!fromPop&&history.state&&history.state.pzFull){try{history.back();}catch(e){}}
  list();
  if(fromPop!==true)expBtn.focus();
}
expBtn.addEventListener('click',function(){full?closeFull():openFull();});
window.addEventListener('popstate',function(){if(full)closeFull(true);});
document.addEventListener('keydown',function(ev){
  if(!full)return;
  if(ev.key==='Escape'){ev.preventDefault();closeFull();return;}
  if(ev.key==='Tab'){ // keep focus inside the full view
    var f=[].slice.call(card.querySelectorAll('a[href],button:not([hidden]),input,[tabindex="0"]')).filter(function(x){return x.offsetParent!==null&&!x.closest('[hidden]');});
    if(!f.length)return; var a=f[0],z=f[f.length-1];
    if(ev.shiftKey&&document.activeElement===a){ev.preventDefault();z.focus();}
    else if(!ev.shiftKey&&document.activeElement===z){ev.preventDefault();a.focus();}
  }
});
var rz=0;window.addEventListener('resize',function(){clearTimeout(rz);rz=setTimeout(function(){keepCentre(function(){});},120);});

measure();setView(0,0,1000,true);
})();
