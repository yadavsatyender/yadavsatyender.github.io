/* GSI bibliographic snapshot. No coordinates or event counts are inferred from titles. */
(function(){
  'use strict';
  const byId=id=>document.getElementById('gsi-'+id);
  const state=byId('state'),year=byId('year'),query=byId('query'),list=byId('list'),count=byId('count'),more=byId('more');
  fetch('assets/data/gsi-index.json?v=1').then(r=>{
    if(!r.ok)throw Error('Unavailable');
    return r.json();
  }).then(data=>{
    const entries=data.reports;
    const states=[...new Set(entries.map(r=>r[1]))].sort();
    states.forEach(s=>state.add(new Option(s,s)));
    [...new Set(entries.map(r=>r[0]))].forEach(y=>year.add(new Option(y,y)));
    byId('stamp').textContent=entries.length+' reports · '+states.length+' state and territory tags · indexed '+data.accessed;
    let limit=5;
    function render(){
      const terms=query.value.trim().toLowerCase().split(/\s+/);
      const matches=entries.filter(([y,s,t])=>(!year.value||String(y)===year.value)&&(!state.value||s===state.value)&&
        terms.every(term=>(s+' '+t).toLowerCase().includes(term)));
      count.textContent=matches.length?('Showing '+Math.min(limit,matches.length)+' of '+matches.length+' matching reports'):'No reports match. Try clearing a filter.';
      list.replaceChildren();
      matches.slice(0,limit).forEach(([y,s,t])=>{
        const li=document.createElement('li'),link=document.createElement('a'),tag=document.createElement('span');
        link.href='https://bhusanket.gsi.gov.in/Output/LS_Incidence_Report/'+y+'/'+encodeURIComponent(t)+'.pdf';
        link.textContent=t.trim();link.target='_blank';link.rel='noopener';
        tag.textContent=s+' · '+y+' · GSI PDF';
        li.append(tag,link);list.append(li);
      });
      more.hidden=limit>=matches.length;
    }
    [state,year,query].forEach(control=>control.addEventListener('input',()=>{limit=5;render();}));
    more.addEventListener('click',()=>{limit+=10;render();});
    byId('clear').addEventListener('click',()=>{state.value=year.value=query.value='';limit=5;render();query.focus();});
    byId('filters').hidden=false;
    render();
  }).catch(()=>{count.textContent='Index unavailable. Use the GSI catalogue link above.';});
})();
