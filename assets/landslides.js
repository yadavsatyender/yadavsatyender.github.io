/* Report counts, not occurrence estimates. Pure adapters shared by the map and tests. */
(function(root){
'use strict';
function point(x,y){
  return Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90;
}
function minute(t){return new Date(t).toISOString().slice(0,16)+'Z';}
function query(start,end){
  return 'https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?wfo=ALL&type=LANDSLIDE&fmt=csv&sts='+minute(start)+'&ets='+minute(end);
}
// IEM emits comma-delimited rows with commas in remarks replaced by underscores.
// Also accept quoted fields and escaped quotes. A quote mark inside an unquoted field is text, as in 1.37" of rain.
// Broken rows end up with the wrong number of fields, and the caller rejects them instead of shifting coordinates.
function fields(line){
  var result=[], re=/(?:^|,)("(?:[^"]|"")*"|[^,]*)(?=,|$)/gy;
  // Prefix a field to handle empty first and last values consistently.
  var input='x,'+line;
  while(re.lastIndex<input.length){
    var m=re.exec(input);
    if(!m)throw Error('Invalid CSV');
    result.push(/^"(?:[^"]|"")*"$/.test(m[1])?m[1].slice(1,-1).replace(/""/g,'"'):m[1]);
  }
  return result.slice(1);
}
function nws(text,start,end){
  var lines=text.trim().split(/\r?\n/), header=fields(lines.shift());
  if(!['VALID','LAT','LON','WFO','TYPETEXT','CITY','STATE','SOURCE','REMARK'].every(k=>header.includes(k)))throw Error('Unexpected IEM schema');
  var records=[], seen=new Set(), excluded=0, duplicates=0;
  lines.forEach(function(line){
    if(!line.trim())return;
    var row=fields(line), value=k=>row[header.indexOf(k)].trim();
    if(row.length!==header.length||value('TYPETEXT')!=='LANDSLIDE')throw Error('Unexpected IEM row');
    var stamp=value('VALID'), office=value('WFO'), x=Number(value('LON')), y=Number(value('LAT'));
    if(!/^\d{12}$/.test(stamp)||!value('LAT')||!value('LON')||!point(x,y)||!/^[A-Z0-9]{3}$/.test(office))throw Error('Invalid report');
    var t=Date.UTC(+stamp.slice(0,4),stamp.slice(4,6)-1,+stamp.slice(6,8),+stamp.slice(8,10),+stamp.slice(10));
    if(minute(t).replace(/\D/g,'')!==stamp)throw Error('Invalid time');
    if(t<start||t>end)return;
    var note=value('REMARK').replace(/_/g,',');
    var movement=/\b(?:(?:land|rock|mud|debris|earth|hill\s*side|mountain)\s*[- ]?slides?|(?:debris|mud)\s*[- ]?flows?|rock\s*falls?|(?:rocks?|boulders?)\s+(?:fell|falling)|slope\s+failure)\b/i;
    if(!movement.test(note)||/\b(?:no|not|possible|potential|risk|threat|forecast|warning|suspected|unconfirmed|drill|test)\b/i.test(note)){excluded++;return;}
    var id=['lsr',office,stamp,x,y].join('-');
    if(seen.has(id)){duplicates++;return;}
    seen.add(id);
    records.push({id:id,kind:'landslide',title:[value('CITY'),value('STATE')].filter(Boolean).join(', ')||office,
      lat:y,lng:x,date:new Date(t).toISOString(),src:'NWS via Iowa Environmental Mesonet',sig:false,
      office:office,reporter:value('SOURCE'),note:note,
      url:'https://mesonet.agron.iastate.edu/geojson/lsr.php?wfos='+office+'&sts='+minute(t-60000).replace(/\D/g,'')+'&ets='+minute(t+60000).replace(/\D/g,'')});
  });
  return {records:records,excluded:excluded,duplicates:duplicates};
}
function isSlide(e){return Array.isArray(e.categories)&&e.categories.some(c=>c&&c.id==='landslides');}
function nasa(j,start,end){
  if(!j||!Array.isArray(j.events))throw Error('Unexpected EONET schema');
  var records=[],seen=new Set(),excluded=0;
  for(var e of j.events){
    if(!e||!isSlide(e)||!e.id||!Array.isArray(e.geometry))throw Error('Invalid EONET event');
    if(seen.has(e.id))continue;
    // Use the first observation, never the date a long-running event was closed.
    var geo=e.geometry[0], t=Date.parse(geo&&geo.date);
    if(!Number.isFinite(t))throw Error('Missing EONET date');
    if(t<start||t>end)continue;
    if(geo.type!=='Point'||!Array.isArray(geo.coordinates)||!point(...geo.coordinates)){excluded++;continue;}
    seen.add(e.id);
    records.push({id:'e'+e.id,kind:'landslide',title:e.title||'Landslide report',lat:geo.coordinates[1],
      lng:geo.coordinates[0],date:new Date(t).toISOString(),src:'NASA EONET',sig:false,
      url:'https://eonet.gsfc.nasa.gov/api/v3/events/'+encodeURIComponent(e.id)});
  }
  return {records:records,excluded:excluded};
}
function emergencies(j,start,end){
  if(!j||!Array.isArray(j.results))throw Error('Unexpected GO schema');
  var rows=[],seen=new Set();
  for(var r of j.results){
    var t=Date.parse(r.disaster_start_date);
    if(!r.dtype||r.dtype.id!==24||!Number.isSafeInteger(r.id)||!Number.isFinite(t))throw Error('Invalid GO record');
    if(t<start||t>end||seen.has(r.id))continue;
    seen.add(r.id);
    rows.push({id:r.id,date:new Date(t).toISOString(),place:r.countries.map(c=>c.name).join(', ')||'Emergency '+r.id});
  }
  return rows;
}
function label(count,pending,missing){
  if(pending)return '…';
  if(missing)return count?count+' (partial)':'—';
  return count||'None listed';
}
const bp='https://bipadportal.gov.np/api/v1/incident/';
const bpFields='fields=id,incident_on,hazard,point,verified,approved';
const nve='https://gis3.nve.no/map/rest/services/Mapservices/SkredHendelser/MapServer/1/query?';
const nveFields='&outFields=skredID,skredType,skredTidspunkt,noyPosisjon,regStatus,noySkredTidspunkt&outSR=4326&f=json';
const nveCodes={110:'Rock slide',111:'Rock slope failure',112:'Rock slide',113:'Rock slide',
  140:'Loose material slide',141:'Clay slide',142:'Debris flow',143:'Clay slide',
  144:'Soil slide',145:'Soil slide',160:'Slope slip'};
function nepalQuery(start,offset=0){
  // Fetch an extra calendar day, then compare incident timestamps locally.
  const day=new Date(start-86400000).toISOString().slice(0,10);
  return bp+'?hazard=17&incident_on__gt='+day+'&ordering=-incident_on&limit=500&'+bpFields+'&offset='+offset;
}
function norwayQuery(start){
  return nve+'where=skredTidspunkt%20%3E%3D%20DATE%20%27'+new Date(start).toISOString().slice(0,10)+'%27'+nveFields;
}
function nepal(j,start,end){
  if(!j||!Array.isArray(j.results))throw Error('Invalid BIPAD response');
  const records=[],seen=new Set();
  let excluded=0,duplicates=0;
  for(const r of j.results){
    if(!r||r.hazard!==17||!Number.isSafeInteger(r.id)||typeof r.verified!=='boolean'||typeof r.approved!=='boolean')
      throw Error('Unexpected BIPAD record');
    const t=Date.parse(r.incidentOn),xy=r.point?.coordinates;
    if(!r.verified||!r.approved||!Number.isFinite(t)||t<start||t>end||
      r.point?.type!=='Point'||!Array.isArray(xy)||!point(...xy)||xy[0]<80||xy[0]>88.3||xy[1]<26.3||xy[1]>30.6){
      excluded++;continue;
    }
    if(seen.has(r.id)){duplicates++;continue;}
    seen.add(r.id);
    const day=new Date(t+345*60000).toISOString().slice(0,10);
    records.push({id:'bp'+r.id,kind:'landslide',title:'Nepal · BIPAD #'+r.id,lat:xy[1],lng:xy[0],
      date:new Date(t).toISOString(),localDay:day,src:'Nepal BIPAD',sig:false,
      evidence:'Verified and approved in BIPAD. A reported point may represent a locality. Time of failure is uncertain.',
      url:bp+r.id+'/?'+bpFields});
  }
  return {records,excluded,duplicates,partial:!!j.partial};
}
async function loadNepal(get,start,end){
  // The API may return a next link even on an empty final page. Never follow arbitrary response URLs.
  const results=[];
  for(let page=0;page<5;page++){
    let data;
    try{data=await get(nepalQuery(start,results.length),20000);}
    catch(error){if(!results.length)throw error;break;}
    if(!Array.isArray(data?.results)){
      if(!results.length)throw Error('Invalid BIPAD response');
      break;
    }
    // BIPAD may advertise a sentinel count greater than MAX_SAFE_INTEGER.
    // Confirm an empty final page instead of treating this as a real total.
    const known=Number.isSafeInteger(data.count)&&data.count>=0;
    if(results.length&&data.results.length&&data.results.every(r=>results.some(x=>x.id===r.id)))break;
    results.push(...data.results);
    if(!data.next||!data.results.length||(known&&results.length>=data.count)){
      return nepal({results,partial:known&&data.count>results.length},start,end);
    }
  }
  return nepal({results,partial:true},start,end);
}
function norway(j,start,end){
  if(!j||!Array.isArray(j.features)||j.spatialReference?.wkid!==4326||j.geometryType!=='esriGeometryPoint')
    throw Error('Invalid NVE response');
  const records=[],seen=new Set();
  let excluded=0,duplicates=0;
  for(const f of j.features){
    const a=f.attributes,g=f.geometry;
    if(!a||!Number.isInteger(a.skredType))throw Error('Missing NVE type');
    const t=a.skredTidspunkt;
    if(!nveCodes[a.skredType]||a.regStatus!=='Registrert'||a.noySkredTidspunkt!=='Eksakt'||
      !Number.isFinite(t)||t<start||t>end||!point(g?.x,g?.y)||g.x<3||g.x>34||g.y<57||g.y>72||
      !/^\{[a-f0-9-]{36}\}$/i.test(a.skredID)){excluded++;continue;}
    if(seen.has(a.skredID)){duplicates++;continue;}
    seen.add(a.skredID);
    records.push({id:'nve'+a.skredID,kind:'landslide',title:nveCodes[a.skredType]+' · Norway',
      lat:g.y,lng:g.x,date:new Date(t).toISOString(),src:'Norway NVE',sig:false,
      evidence:'Registered release point, NVE type '+a.skredType+'. Positional accuracy may be unknown. Registration does not imply field verification.',
      url:nve+'where=skredID%3D%27'+encodeURIComponent(a.skredID)+'%27'+nveFields});
  }
  return {records,excluded,duplicates,partial:!!j.exceededTransferLimit};
}
var api={nepalQuery,nepal,loadNepal,norwayQuery,norway,query,nws,nasa,isSlide,emergencies,label};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.HazcadeSlides=api;
})(globalThis);
