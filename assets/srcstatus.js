/* Data status for Hazcade's live views (hub.html pulse; outlook on hub.html and himalaya.html).
   Usage: var st = SourceStatus(element, {id: 'pulse'});
          st.set('usgs', {name, what, state, via, live, ageFrom, maxAge, times, count, basis, note});
     state:   'loading' | 'ok' (data received) | 'failed' (request failed or answer unusable)
     live:    true when the data came straight from the provider in this page view
     ageFrom: ISO time that sets the data's age (feed generation, relay fetch or forecast run);
              with maxAge (ms) it decides Available or Stale. Without either, a live answer is
              'Freshness unknown', because the provider publishes no update schedule.
     times:   [[label, ISO time or text, 'retrieved'|'generated'|'observed'|'issued'|'valid'], ...]
              Only times a source actually gives are listed; nothing is estimated.
   Relative times and freshness are re-checked every minute, so a page left open turns Stale.
   Nothing is stored in the browser and nothing is sent anywhere. */
(function(){
'use strict';
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function utc(iso){
  var t=new Date(iso); if(isNaN(t))return '';
  return t.getUTCDate()+' '+MON[t.getUTCMonth()]+' '+t.getUTCFullYear()+', '+String(t.getUTCHours()).padStart(2,'0')+':'+String(t.getUTCMinutes()).padStart(2,'0')+' UTC';
}
function rel(iso){
  var t=new Date(iso); if(isNaN(t))return '';
  var m=(Date.now()-t)/6e4, f=m<0; m=Math.abs(m);
  var s=m<1?(f?'in under a minute':'just now'):m<60?Math.round(m)+' min':m<48*60?Math.round(m/60)+' h':Math.round(m/1440)+' days';
  return m<1?s:(f?'in '+s:s+' ago');
}
var LABEL={loading:'Loading',available:'Available',stale:'Stale',unavailable:'Unavailable',unknown:'Freshness unknown'};
var ICON={
  loading:'<circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 2"/>',
  available:'<circle cx="6" cy="6" r="4.5" fill="currentColor"/>',
  stale:'<circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 2a4 4 0 0 1 0 8z" fill="currentColor"/>',
  unavailable:'<path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  unknown:'<circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6" cy="6" r="1.3" fill="currentColor"/>'
};
function ic(s){return '<svg class="ss-i" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">'+ICON[s]+'</svg>';}
/* The state shown: loading and failures as given; received data judged by its age where a schedule is known */
function judge(r){
  if(r.state==='loading')return 'loading';
  if(r.state!=='ok')return 'unavailable';
  if(r.ageFrom&&r.maxAge){var a=Date.now()-new Date(r.ageFrom);if(!isNaN(a))return a>r.maxAge?'stale':'available';}
  return 'unknown';
}
function make(el,opt){
  opt=opt||{};
  var rows={},order=[],open=false;
  el.classList.add('ss');
  function render(){
    var hadFocus=el.contains(document.activeElement);
    var any=order.length, worst=order.map(function(k){return judge(rows[k]);});
    var head=order.map(function(k,i){var s=worst[i];return '<span class="ss-c ss-'+s+'">'+ic(s)+esc(rows[k].short||rows[k].name)+': '+LABEL[s].toLowerCase()+'</span>';}).join('');
    var body=order.map(function(k,i){
      var r=rows[k],s=worst[i];
      var times=(r.times||[]).filter(function(x){return x&&x[1];}).map(function(x){
        var val=x[2]==='valid'||!/^\d{4}-\d\d-\d\d/.test(x[1])?esc(x[1]):esc(utc(x[1]))+' <span class="ss-rel">('+esc(rel(x[1]))+')</span>';
        return '<li><span class="ss-tl">'+esc(x[0])+'</span> '+val+'</li>';
      }).join('');
      return '<tr><th scope="row">'+esc(r.name)+(r.what?'<span class="ss-what">'+esc(r.what)+'</span>':'')+'</th>'
        +'<td><span class="ss-c ss-'+s+'">'+ic(s)+LABEL[s]+'</span>'+(r.via?'<span class="ss-via">'+esc(r.via)+'</span>':'')+(r.count?'<span class="ss-via">'+esc(r.count)+'</span>':'')+'</td>'
        +'<td>'+(times?'<ul class="ss-t">'+times+'</ul>':'<span class="ss-via">No times available</span>')
        +(r.note?'<p class="ss-note">'+esc(r.note)+'</p>':'')+(r.basis?'<p class="ss-basis">'+esc(r.basis)+'</p>':'')+'</td></tr>';
    }).join('');
    el.innerHTML='<details'+(open?' open':'')+'><summary data-track="Data status" data-track-detail="'+esc(opt.id||'')+'"><span class="ss-h">Data status</span><span class="ss-sum">'+(any?head:'')+'</span></summary>'
      +'<div class="ss-body"><table class="ss-tab"><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Times, in UTC</th></tr></thead><tbody>'+body+'</tbody></table>'
      +'<p class="ss-basis">Available: received, and newer than three of the provider\'s documented update cycles (never less than 15 minutes). Stale: older than that; reload the page to fetch again. Freshness unknown: received, but the provider publishes no update schedule or timestamp to judge it by. Unavailable: the request failed; this does not mean there is nothing to report. <a href="hazcade-methods.html#freshness">How freshness is judged</a></p></div></details>';
    var d=el.querySelector('details'); d.addEventListener('toggle',function(){open=d.open;});
    if(hadFocus)el.querySelector('summary').focus({preventScroll:true});
  }
  setInterval(function(){if(order.length&&!document.hidden)render();},60000);
  return {
    set:function(key,r){if(!rows[key])order.push(key);rows[key]=r;render();},
    get:function(key){return rows[key];},
    judge:function(key){return rows[key]?judge(rows[key]):null;}
  };
}
window.SourceStatus=make;
window.SourceStatus.utc=utc;
window.SourceStatus.rel=rel;
})();
