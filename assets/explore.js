/* Hazcade catalogue: search, filters, comparison and export (hub.html).
   Everything here is worked out from two files: datasets.json (the catalogue) and datasets-meta.json (structured
   metadata, built by tools/build_dataset_meta.py). No value is guessed: a field nobody has checked says so.
   The functions take data and return data or HTML, so tests/explore.test.cjs can run them without a browser. */
(function(root){
'use strict';
var TOPICS={flood:'Flood',landslide:'Landslide',glof:'Glacial lake outburst flood',drought:'Drought',multi:'Multi-hazard',exposure:'Exposure',vulnerability:'Vulnerability'};
var ACCESS={gee:'Google Earth Engine',api:'API',download:'Download'};
/* Filters: key in the metadata, name on screen, name in the page address */
var FACETS=[{k:'type',name:'Product type',param:'type'},{k:'space',name:'Spatial resolution',param:'res'},{k:'time',name:'Time step',param:'step'},{k:'extent',name:'Coverage',param:'area'},{k:'terms',name:'Licence and access',param:'terms'}];
var MAX=4;
var UNVERIFIED='Not verified yet';
/* Words that mean the same thing to a researcher. A search for one also finds the others. */
var SAME=[['rain','rainfall','precipitation'],['dem','elevation'],['sar','radar'],['streamflow','discharge','river flow'],['glof','glacial lake outburst'],['population','residents'],['gee','earth engine'],['evaporation','evapotranspiration'],['landcover','land cover'],['swe','snow water equivalent']];

function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function lower(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}

/* ---------- Joining the two files ---------- */
function join(data,meta){
  var L=meta.labels;
  return data.map(function(d,i){
    var m=meta.datasets[d.name]||{};
    var x={d:d,m:m,i:i,id:m.id||d.slug||'d'+i};
    x.fields=[
      [10,lower(d.name)],
      [6,lower((m.vars||[]).map(function(v){return v[0]+' '+v[1];}).join(' '))],
      [4,lower(d.provider+' '+(d.keywords||[]).join(' '))],
      [4,lower(d.hazards.map(function(h){return TOPICS[h];}).join(' ')+' '+(m.type||[]).map(function(t){return L.type[t];}).join(' '))],
      [3,lower(d.desc+' '+d.group)],
      [1,lower([d.coverage,d.resolution,d.licence,d.usageNote,d.doi,d.gee,d.format,m.varsAll,d.access.map(function(a){return ACCESS[a];}).join(' ')].join(' '))]
    ];
    return x;
  });
}

/* ---------- Search ---------- */
var ABBR=['dem','sar','glof','gee','swe']; /* whole words only, so "glof" does not find GloFAS */
function rx(w){return new RegExp('(^|[^a-z0-9])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+(ABBR.indexOf(w)>=0?'s?($|[^a-z0-9])':''));} /* from the start of a word, so "rain" does not find "terrain" */
function parse(q){
  q=lower(q).trim().replace(/\s+/g,' ');
  if(!q)return {terms:[],also:[]};
  var also=[],terms=[],rest=' '+q+' ';
  function add(w,alts){alts.forEach(function(a){if(also.indexOf(a)<0)also.push(a);});terms.push([w].concat(alts).map(rx));}
  /* phrases first ("river flow", "land cover") */
  SAME.forEach(function(g){g.forEach(function(p){if(p.indexOf(' ')>0&&rest.indexOf(' '+p+' ')>=0){rest=rest.replace(' '+p+' ',' ');add(p,g.filter(function(o){return o!==p;}));}});});
  rest.trim().split(' ').filter(Boolean).forEach(function(w){
    var one=w.length>4&&/[^s]s$/.test(w)?w.slice(0,-1):w;
    var g=SAME.filter(function(s){return s.indexOf(w)>=0||s.indexOf(one)>=0;})[0];
    add(one,g?g.filter(function(o){return o!==w&&o!==one;}):[]);
  });
  return {terms:terms,also:also};
}
/* 0 when a word is missing; otherwise higher for matches in the name, then the variables. The typed word counts double. */
function score(x,p){
  var total=0;
  for(var i=0;i<p.terms.length;i++){
    var best=0;
    p.terms[i].forEach(function(r,j){x.fields.forEach(function(f){if(f[0]*(j?1:2)>best&&r.test(f[1]))best=f[0]*(j?1:2);});});
    if(!best)return 0;
    total+=best;
  }
  return total;
}

/* ---------- Filters ---------- */
function blank(){return {q:'',topic:'',access:'',type:[],space:[],time:[],extent:[],terms:[],from:null,to:null};}
function active(f){return !!(f.topic||f.access||f.from!=null||f.to!=null||FACETS.some(function(c){return f[c.k].length;}));}
function hasYears(x){return x.m.from!=null;}
/* true when the record covers every year asked for */
function covers(x,from,to){
  if(from==null&&to==null)return true;
  if(!hasYears(x))return false;
  var a=from==null?to:from,b=to==null?from:to;
  if(a>b){var t=a;a=b;b=t;}
  return x.m.from<=a&&(x.m.to==null||x.m.to>=b);
}
function passes(x,f,skip){
  if(skip!=='topic'&&f.topic&&x.d.hazards.indexOf(f.topic)<0)return false;
  if(skip!=='access'&&f.access&&x.d.access.indexOf(f.access)<0)return false;
  for(var i=0;i<FACETS.length;i++){
    var k=FACETS[i].k;
    if(k===skip||!f[k].length)continue;
    var have=x.m[k]||[];
    if(!f[k].some(function(v){return have.indexOf(v)>=0;}))return false;
  }
  return skip==='years'||covers(x,f.from,f.to);
}
function find(X,f){
  var p=parse(f.q);
  var out=X.filter(function(x){return passes(x,f);});
  if(!p.terms.length)return out;
  return out.map(function(x){return [score(x,p),x];}).filter(function(s){return s[0]>0;})
    .sort(function(a,b){return b[0]-a[0]||a[1].i-b[1].i;}).map(function(s){return s[1];});
}
/* For each choice: how many datasets it would show, given the search and every OTHER filter */
function counts(X,f){
  var p=parse(f.q),pool=p.terms.length?X.filter(function(x){return score(x,p)>0;}):X,out={};
  function tally(k,get){var c={},n=0,none=0;pool.forEach(function(x){if(!passes(x,f,k))return;n++;if(!(get(x)||[]).length)none++;(get(x)||[]).forEach(function(v){c[v]=(c[v]||0)+1;});});out[k]=c;out[k+'All']=n;out[k+'None']=none;}
  tally('topic',function(x){return x.d.hazards;});
  tally('access',function(x){return x.d.access;});
  FACETS.forEach(function(c){tally(c.k,function(x){return x.m[c.k];});});
  out.noYears=pool.filter(function(x){return passes(x,f,'years')&&!hasYears(x);}).length;
  return out;
}

/* ---------- Page address ---------- */
/* Choices go in the query. Search text goes after the # only when a visitor asks for a link: browsers never send that part to a server. */
function toUrl(f,cmp,withText){
  var u=[];
  function set(k,v){u.push(k+'='+encodeURIComponent(v).replace(/%2C/g,','));}
  if(f.topic)set('topic',f.topic);
  if(f.access)set('access',f.access);
  FACETS.forEach(function(c){if(f[c.k].length)set(c.param,f[c.k].join(','));});
  if(f.from!=null)set('from',f.from);
  if(f.to!=null)set('to',f.to);
  if(cmp&&cmp.length)set('compare',cmp.join(','));
  var text=withText&&f.q.trim();
  return (u.length?'?'+u.join('&'):'')+(u.length||text?'#catalogue':'')+(text?'&q='+encodeURIComponent(f.q.trim()):'');
}
function year(v){var n=/^\d{4}$/.test(String(v||'').trim())?+v:null;return n&&n>=1500&&n<=2100?n:null;}
/* Unknown choices in an address are ignored */
function fromUrl(search,hash,labels,ids){
  var u=new URLSearchParams(search),f=blank(),t=u.get('topic'),a=u.get('access');
  if(TOPICS[t])f.topic=t;
  if(ACCESS[a])f.access=a;
  FACETS.forEach(function(c){f[c.k]=(u.get(c.param)||'').split(',').filter(function(v,i,l){return labels[c.k]&&Object.prototype.hasOwnProperty.call(labels[c.k],v)&&l.indexOf(v)===i;});});
  f.from=year(u.get('from'));f.to=year(u.get('to'));
  var h=/[#&]q=([^&]*)/.exec(hash||'');
  if(h){try{f.q=decodeURIComponent(h[1].replace(/\+/g,' ')).slice(0,200);}catch(e){}}
  return {f:f,cmp:(u.get('compare')||'').split(',').filter(function(v,i,l){return ids.indexOf(v)>=0&&l.indexOf(v)===i;}).slice(0,MAX)};
}

/* ---------- What is known about a dataset ---------- */
/* Each field: {t: text, no: true when there is no value, src: link, read: date}. */
function names(x,k,L){var v=x.m[k];return v&&v.length?{t:v.map(function(c){return L[k][c];}).join('; ')}:{t:UNVERIFIED,no:true};}
function only(x,k,codes){var v=x.m[k]||[];return v.length>0&&v.every(function(c){return codes.indexOf(c)>=0;});}
function unit(v){return (v[2]||'unit not given in the record')+(v[3]!=null?', stored × '+v[3]+(v[4]?(v[4]<0?' − ':' + ')+Math.abs(v[4]):''):'');}
function num(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');}
function date(s){var p=s.split('-');return +p[2]+' '+['January','February','March','April','May','June','July','August','September','October','November','December'][p[1]-1]+' '+p[0];}
function facts(x,L){
  var d=x.d,m=x.m,docs=only(x,'type',['d']),o={};
  o.provider={t:d.provider};
  o.version=m.version?{t:m.version}:d.version?{t:d.version}:docs?{t:'Not applicable',no:true}:{t:UNVERIFIED,no:true};
  o.type=names(x,'type',L);
  o.resolution={t:d.resolution};
  o.step=names(x,'time',L);
  o.period={t:d.period};
  o.coverage={t:d.coverage};
  if(m.latency)o.latency={t:m.latency[0],src:m.latency[1],read:m.latency[2]};
  else if(docs)o.latency={t:'Not applicable',no:true};
  else if(only(x,'time',['st']))o.latency={t:'Not applicable: a fixed dataset',no:true};
  else if(m.to!=null)o.latency={t:'Not applicable: the listed record has an end date',no:true};
  else o.latency={t:UNVERIFIED,no:true};
  if(m.ee&&!only(x,'time',['st'])&&m.from!=null&&m.to==null)o.latency.ee='Earth Engine held data to '+date(m.ee[1])+' when read on '+date(m.ee[2]);
  o.vars=m.vars?{list:m.vars,more:Math.max(0,(m.varsTotal||0)-m.vars.length),src:m.varsFrom,read:m.varsRead}:docs?{t:'Not applicable',no:true}:{t:UNVERIFIED,no:true};
  o.access={t:d.access.map(function(a){return ACCESS[a];}).join('; ')};
  o.gee=d.gee?{t:d.gee}:{t:'Not listed in Earth Engine',no:true};
  o.licence=d.licence?{t:d.licence}:{t:UNVERIFIED,no:true};
  o.terms=names(x,'terms',L);
  var lim=[d.usageNote,d.restrictions,d.reviewStatus,m.limits&&m.limits[0]].filter(Boolean);
  o.limits=lim.length?{t:lim.join(' '),src:m.limits&&m.limits[1],read:m.limits&&m.limits[2]}:{t:'None recorded yet. Check the provider\'s documentation.',no:true};
  o.uses={t:d.hazards.map(function(h){return TOPICS[h];}).join('; ')};
  o.about={t:d.desc};
  o.status=d.status?{t:d.status}:{t:'No note',no:true};
  return o;
}
function varText(v){return v.map(function(x){return x[0]+(x[1]?' ['+x[1]+']':'')+' ('+unit(x)+')';}).join('; ');}
function plain(o){return o.list?varText(o.list)+(o.more?'; and '+o.more+' more':''):o.t+(o.ee?'. '+o.ee:'');}
function citeText(c){
  return (c.authors||[c.org]).join('; ')+' ('+c.year+'). '+c.title+(c.version?' ('+c.version+')':'')+(c.journal?'. '+c.journal+(c.volume?', '+c.volume+(c.issue?'('+c.issue+')':''):'')+(c.pages?', '+c.pages:''):' ['+(c.kind||'Dataset')+']. '+c.publisher)+'. https://doi.org/'+c.doi;
}

/* ---------- HTML ---------- */
function source(o){return o.src?' <a class="x-src" href="'+esc(o.src)+'">Source'+(o.read?', read '+esc(date(o.read)):'')+'</a>':'';}
function cell(o){
  if(o.list)return '<ul class="x-vars">'+o.list.map(function(v){return '<li>'+esc(v[0])+' <span class="x-u">'+esc(unit(v))+'</span>'+(v[1]?' <code>'+esc(v[1])+'</code>':'')+'</li>';}).join('')+'</ul>'+(o.more?'<span class="x-more">and '+num(o.more)+' more</span>':'')+source(o);
  return (o.no?'<span class="x-no">'+esc(o.t)+'</span>':esc(o.t))+(o.ee?'<span class="x-ee">'+esc(o.ee)+'.</span>':'')+source(o);
}
/* the fold-out on each entry: only what the entry does not already show */
function detailHtml(x,L){
  var o=facts(x,L);
  return '<dl class="x-dl">'+[['Product version','version'],['Time step','step'],['Data delay','latency'],['Variables and units','vars'],['Known limits','limits'],['Licence type','terms']].map(function(r){return '<dt>'+r[0]+'</dt><dd>'+cell(o[r[1]])+'</dd>';}).join('')+'</dl>';
}
var ROWS=[['Provider','provider'],['Product version','version'],['Product type','type'],['Resolution','resolution'],['Time step','step'],['Period','period'],['Coverage','coverage'],['Data delay','latency'],['Variables and units','vars'],['Access','access'],['Earth Engine ID','gee'],['Licence','licence'],['Known limits','limits'],['Topics it is listed for','uses'],['What it is','about'],['Provider notes','status']];
function links(x){
  var d=x.d,out=['<a href="'+esc(d.url)+'">Dataset page</a>'];
  if(d.metadataUrl)out.push('<a href="'+esc(d.metadataUrl)+'">Metadata (PDF)</a>');
  if(d.gee&&d.url.indexOf('developers.google.com/earth-engine')<0)out.push('<a href="https://developers.google.com/earth-engine/datasets/catalog/'+esc(d.gee.replace(/\//g,'_'))+'">Earth Engine page</a>');
  (d.cite||[]).forEach(function(c){out.push('<a href="https://doi.org/'+esc(c.doi)+'">'+(c.type==='dataset'?esc(c.kind||'Dataset')+' reference':'Paper')+', '+esc(c.year)+'</a>');});
  if(d.paper&&!(d.cite||[]).some(function(c){return d.paper.toLowerCase()===('https://doi.org/'+c.doi).toLowerCase();})&&d.paper!==d.url)out.push('<a href="'+esc(d.paper)+'">Paper</a>');
  return out.join('<br>');
}
function compareHtml(xs,L,diff){
  var F=xs.map(function(x){return facts(x,L);}),shown=0;
  /* explicit roles: the phone layout changes how rows are displayed, which would otherwise drop the table meaning */
  var h='<table class="x-tab" role="table" style="--n:'+xs.length+'"><caption class="vh">Comparison of '+esc(xs.map(function(x){return x.d.name;}).join(', '))+'</caption><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><span class="vh">Property</span></th>'
    +xs.map(function(x){return '<th role="columnheader" scope="col">'+esc(x.d.name)+'<button type="button" data-drop="'+esc(x.id)+'" aria-label="Remove '+esc(x.d.name)+' from the comparison">Remove</button></th>';}).join('')+'</tr></thead><tbody role="rowgroup">';
  ROWS.forEach(function(r){
    var t=F.map(function(o){return plain(o[r[1]]);});
    if(diff&&t.every(function(v){return v===t[0];}))return;
    shown++;
    h+='<tr role="row"><th role="rowheader" scope="row">'+r[0]+'</th>'+F.map(function(o){return '<td role="cell">'+cell(o[r[1]])+'</td>';}).join('')+'</tr>';
  });
  h+='<tr role="row"><th role="rowheader" scope="row">Documentation and references</th>'+xs.map(function(x){return '<td role="cell">'+links(x)+'</td>';}).join('')+'</tr></tbody></table>';
  return {html:h,hidden:ROWS.length-shown};
}

/* ---------- Export ---------- */
var COLS=['id','name','provider','product_version','product_type','topics','group','coverage','coverage_class','spatial_resolution','spatial_resolution_class','time_step','period','first_year','last_year','data_delay','data_delay_source','variables','variables_source','access','earth_engine_id','licence','licence_class','known_limits','known_limits_source','provider_notes','doi','references','url','hazcade_url'];
function record(x,L,base){
  var o=facts(x,L),d=x.d,m=x.m;
  return {id:x.id,name:d.name,provider:d.provider,product_version:plain(o.version),product_type:plain(o.type),topics:plain(o.uses),group:d.group,
    coverage:d.coverage,coverage_class:plain(names(x,'extent',L)),spatial_resolution:d.resolution,spatial_resolution_class:plain(names(x,'space',L)),
    time_step:plain(o.step),period:d.period,first_year:m.from!=null?m.from:'',last_year:m.from==null?'':m.to==null?'continuing':m.to,
    data_delay:plain(o.latency),data_delay_source:o.latency.src||'',variables:plain(o.vars),variables_source:o.vars.src||'',access:plain(o.access),earth_engine_id:d.gee||'',
    licence:plain(o.licence),licence_class:plain(o.terms),known_limits:plain(o.limits),known_limits_source:o.limits.src||'',provider_notes:d.status||'',
    doi:d.doi||'',references:(d.cite||[]).map(citeText).join(' | '),url:d.url,hazcade_url:base+'#'+x.id};
}
function csvCell(v){v=String(v);if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
function toCsv(xs,L,base){return '\ufeff'+[COLS.join(',')].concat(xs.map(function(x){var r=record(x,L,base);return COLS.map(function(c){return csvCell(r[c]);}).join(',');})).join('\r\n')+'\r\n';}
function toJson(xs,L,base,when){
  return JSON.stringify({source:'Hazcade, curated by Satyender Yadav',catalogue_doi:'https://doi.org/10.5281/zenodo.25413017',catalogue_licence:'CC BY 4.0. Each dataset keeps its own licence.',exported:when,
    note:'"'+UNVERIFIED+'" means Hazcade has not confirmed the value. Check the provider\'s documentation before relying on any field.',count:xs.length,
    datasets:xs.map(function(x){var r=record(x,L,base);r.references=(x.d.cite||[]).map(citeText);
      if(x.m.vars)r.variables=x.m.vars.map(function(v){return {name:v[0],id:v[1]||null,unit:v[2]||null,scale:v[3]!=null?v[3]:1,offset:v[4]||0};});return r;})},null,2)+'\n';
}

var api={TOPICS:TOPICS,ACCESS:ACCESS,FACETS:FACETS,MAX:MAX,UNVERIFIED:UNVERIFIED,ROWS:ROWS,COLS:COLS,join:join,parse:parse,score:score,blank:blank,active:active,covers:covers,find:find,counts:counts,toUrl:toUrl,fromUrl:fromUrl,year:year,facts:facts,detailHtml:detailHtml,compareHtml:compareHtml,record:record,toCsv:toCsv,toJson:toJson,esc:esc};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HazExplore=api;
})(typeof window!=='undefined'?window:this);
