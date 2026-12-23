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
// Also accept quoted fields and escaped quotes. Reject broken rows instead of shifting coordinates.
function fields(line){
  var result=[], re=/(?:^|,)("(?:[^"]|"")*"|[^",]*)(?=,|$)/gy;
  // Prefix a field to handle empty first and last values consistently.
  var input='x,'+line;
  while(re.lastIndex<input.length){
    var m=re.exec(input);
    if(!m)throw Error('Invalid CSV');
    result.push(m[1].startsWith('"')?m[1].slice(1,-1).replace(/""/g,'"'):m[1]);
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
var api={query,nws,nasa,isSlide,emergencies,label};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.HazcadeSlides=api;
})(globalThis);
