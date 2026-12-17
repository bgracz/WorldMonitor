import {portWatchPage} from './data/portwatch.mjs';
import {hubRows} from './maritime-sources.mjs';

const dayMs=86_400_000;
const routeLayer='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';
const hub='https://hub.arcgis.com/api/v3/datasets/3da2b9ca97684916b75c4013f95d18ab_0/downloads/data';
export const transitSource='portwatch-bottlenecks';
export const transitCredit='IMF PortWatch · dane AIS UN Global Platform';
export const transitRoutes=[
  ['chokepoint1','Suez',30.59334599,32.43688221],
  ['chokepoint6','Ormuz',26.29685349,56.85984844],
  ['chokepoint5','Malakka',1.516954817,102.6651061],
  ['chokepoint4','Bab el-Mandeb',12.78859715,43.34954476],
  ['chokepoint2','Panama',9.120512367,-79.76723825],
];
const routeIds=new Set(transitRoutes.map(([id])=>id));
const iso=t=>new Date(t).toISOString().slice(0,10);
const stamp=d=>Date.parse(d+'T00:00:00Z');
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(stamp(d))&&iso(stamp(d))===d;
const before=(d,days)=>iso(stamp(d)-days*dayMs);
function previousYear(d) {
  const prior=String(Number(d.slice(0,4))-1)+d.slice(4);
  return validDate(prior)?prior:prior.slice(0,-2)+'28'; // UTC leap-day anniversary.
}

export function parseTransitRows(rows,from,to,seen=new Set()) {
  return rows.flatMap(row=>{
    if(!row||!routeIds.has(row.portid)||!validDate(row.date)||row.date<from||row.date>to||
      !(row.n_total===null||Number.isSafeInteger(row.n_total)&&row.n_total>=0))
      throw Error('PortWatch · niespójny tranzyt');
    const key=row.portid+':'+row.date;
    if(seen.has(key))throw Error('PortWatch · powtórzona strona tranzytów');
    seen.add(key);
    return row.n_total===null?[]:[{route:row.portid,date:row.date,value:row.n_total}];
  });
}
const query=(value,params)=>value(routeLayer+'?'+new URLSearchParams({f:'json',returnGeometry:'false',...params}))().then(portWatchPage);
export async function transitWindow(value,from,to,size=1000) {
  if(!validDate(from)||!validDate(to)||from>to||!Number.isInteger(size)||size<1||size>1000)throw Error('PortWatch · niespójny tranzyt');
  const ids=[...routeIds].map(id=>"'"+id+"'").join(',');
  const where="date >= '"+from+"' AND date <= '"+to+"' AND portid IN ("+ids+")";
  const seen=new Set(),rows=[];
  for(let offset=0;offset<(stamp(to)-stamp(from))/dayMs*5+5;){
    const page=await query(value,{where,outFields:'date,portid,n_total',orderByFields:'date ASC,portid ASC,ObjectId ASC',
      resultOffset:String(offset),resultRecordCount:String(size)});
    if(page.features.length>size||page.exceededTransferLimit&&!page.features.length)
      throw Error('PortWatch · niekompletna strona tranzytów');
    rows.push(...parseTransitRows(page.features.map(f=>f.attributes),from,to,seen));
    if(!page.exceededTransferLimit&&page.features.length<size)return rows;
    if(!page.exceededTransferLimit&&seen.size===((stamp(to)-stamp(from))/dayMs+1)*routeIds.size)return rows;
    offset+=page.features.length;
  }
  throw Error('PortWatch · niekompletna strona tranzytów');
}

export async function loadBottlenecks(value,lastDate,now=Date.now()) {
  let latest;
  try {
    const page=await query(value,{where:'1=1',outFields:'date',orderByFields:'date DESC,ObjectId ASC',resultRecordCount:'1'});
    latest=page.features[0]?.attributes?.date;
    if(!validDate(latest)||latest>iso(now))throw Error('PortWatch · brak daty tranzytów');
    const prior=previousYear(latest);
    const current=await transitWindow(value,before(latest,6),latest);
    if(!current.some(row=>row.date===latest))throw Error('PortWatch · brak danych najnowszej doby');
    const comparison=await transitWindow(value,before(prior,6),prior);
    return {transits:[...current,...comparison],transitTransport:'REST'};
  } catch(primary) {
    // Hub verifies only one previously known provider day. Prior REST
    // history remains available and missing periods remain null.
    const known=validDate(latest)?latest:lastDate;
    if(!validDate(known)||known>iso(now)||stamp(known)<now-8*dayMs)throw primary;
    try {
      const url=hub+'?'+new URLSearchParams({format:'csv',spatialRefId:'3857',where:"date = DATE '"+known+"'"});
      const csv=await value(url,'text')();
      const rows=hubRows(csv,['date','portid','n_total'],known).filter(row=>routeIds.has(row.portid));
      const transits=parseTransitRows(rows,known,known);
      if(transits.length!==routeIds.size)throw Error('PortWatch · niepełny eksport CSV');
      return {transits,transitTransport:'CSV Hub'};
    } catch {throw primary;}
  }
}

function week(byDate,end) {
  let sum=0;
  for(let offset=0;offset<7;offset++){
    const value=byDate.get(before(end,offset));
    if(value===undefined)return null;
    sum+=value;
  }
  return sum/7;
}

export function bottleneckReport(rows,status,now=Date.now()) {
  const latest=rows[0]?.date??null;
  const previous=latest?previousYear(latest):null;
  const items=transitRoutes.map(([id,title,lat,lon])=>{
    const route=rows.filter(row=>row.route===id);
    const byDate=new Map(route.map(row=>[row.date,row.value]));
    const average=latest?week(byDate,latest):null;
    const past=previous?week(byDate,previous):null;
    const latestValue=latest?byDate.get(latest)??null:null;
    return {id,title,lat,lon,value:latestValue,average,previousAverage:past,
      change:past>0&&average!==null?(average/past-1)*100:null,source:transitCredit,
      transport:route.find(r=>r.date===latest)?.transport??null};
  });
  return {latest,previous,items,source:transitCredit,url:'https://portwatch.imf.org/',received:status?.last??null,
    error:status?.error??null,stale:!!status?.error||!!latest&&now-stamp(latest)>4*dayMs};
}
