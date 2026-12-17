import {PortWatchError} from './data/portwatch.mjs';

const day=86_400_000;
const layers={
  Daily_Ports_Data:'83b1bbc7b3354c5fb1f40673bb8f852e',
  PortWatch_ports_database:'acc668d199d1472abaaf2467133d4ca4',
  Daily_Chokepoints_Data:'3da2b9ca97684916b75c4013f95d18ab',
  PortWatch_chokepoints_database:'fa9a5800b0ee4855af8b2944ab1e07af'
};
const numbers=new Set(['lat','lon','portcalls','portcalls_container','portcalls_tanker','portcalls_dry_bulk','portcalls_general_cargo','portcalls_roro','n_total']);
function csvCells(line) {
  const pattern=/(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/gy;
  const cells=[];
  for(let offset=0;;) {
    pattern.lastIndex=offset;
    const match=pattern.exec(line);
    if(!match)throw new PortWatchError('PortWatch · nieprawidłowy CSV Hub');
    cells.push(match[1]?.replaceAll('""','"')??match[2]);
    if(!match[3])return cells;
    offset=pattern.lastIndex;
  }
}
export function hubRows(body,fields,date) {
  const [header,...lines]=body.trimEnd().replace(/^\uFEFF/,'').split(/\r?\n/);
  const names=csvCells(header).map(x=>x==='date_'?'date':x);
  const columns=fields.map(name=>names.indexOf(name));
  if(columns.includes(-1)||!lines.length||lines.length>4000)throw new PortWatchError('PortWatch · niekompletny CSV Hub');
  const seen=new Set();
  return lines.map(line=>{
    const cells=csvCells(line);
    if(cells.length!==names.length)throw new PortWatchError('PortWatch · nieprawidłowy CSV Hub');
    const row=Object.fromEntries(fields.map((name,i)=>{
      const cell=cells[columns[i]].trim();
      if(name==='date' && /(?:^\d{4}-\d{2}-\d{2}$|^\d{4}-\d{2}-\d{2}[T ]00:00:00(?:\.0+)?Z?$)/.test(cell))return [name,cell.slice(0,10)];
      return [name,numbers.has(name)?(cell&&Number.isFinite(Number(cell))?Number(cell):null):cell];
    }));
    if(!row.portid||seen.has(row.portid)||(date&&row.date!==date))throw new PortWatchError('PortWatch · niekompletny CSV Hub');
    seen.add(row.portid);
    return row;
  });
}
const attempted=new Map();
export async function hubFallback(value,metadata,daily,fields,dailyFields,original,now=Date.now()) {
  const previous=attempted.get(daily);
  if(previous&&now-previous.at<3_600_000)throw original;
  const daysBack=previous&&now-previous.at<day?(previous.pending?previous.daysBack:previous.daysBack%6+1):2;
  attempted.set(daily,{at:now,daysBack});
  const date=previous?.pending&&now-previous.at<day?previous.date:new Date(now-daysBack*day).toISOString().slice(0,10);
  const query=(service,where)=>'https://hub.arcgis.com/api/v3/datasets/'+layers[service]+'_0/downloads/data?'+
    new URLSearchParams({format:'csv',spatialRefId:'4326',where});
  try {
    const body=await value(query(daily,"date = DATE '"+date+"'"),'text')();
    if(body.trimStart().startsWith('{')){
      const answer=JSON.parse(body);
      if(answer.status==='Processing'||answer.status==='Pending'||answer.status==='processing'){
        attempted.set(daily,{at:now,daysBack,date,pending:true});
        throw new PortWatchError('PortWatch · oczekiwanie na eksport CSV Hub');
      }
    }
    const rows=hubRows(body,dailyFields,date);
    const refs=hubRows(await value(query(metadata,'1=1'),'text')(),fields);
    // A provider returning some rows, or ignoring the SQL filter, must not
    // replace a complete day. Demand one valid observation per reference.
    const expected=new Set(refs.map(row=>row.portid));
    const metric=dailyFields.includes('portcalls')?'portcalls':'n_total';
    if(rows.length!==refs.length||rows.some(row=>!expected.has(row.portid)||!Number.isFinite(row[metric])||row[metric]<0))
      throw new PortWatchError('PortWatch · niekompletny CSV Hub');
    return {refs,rows,date};
  } catch(error) {
    if(original.message==='HTTP 429')throw original;
    throw error;
  }
}

export const ngaUrl='https://msi.nga.mil/api/publications/broadcast-warn?output=json&status=A';
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function ngaDate(value) {
  const match=String(value||'').trim().match(/^(\d\d)(\d\d)(\d\d)Z ([A-Z]{3}) (20\d\d)$/);
  if(!match)return NaN;
  const [,d,h,min,m,y]=match,month=months.indexOf(m);
  if(month<0||+d<1||+h>=24||+min>=60)return NaN;
  const ts=Date.UTC(+y,month,+d,+h,+min);
  return new Date(ts).getUTCDate()===+d?ts:NaN;
}
function ngaPoint(message) {
  // A single unambiguous DDM point. For area warnings preserve the text,
  // since one of several vertices is an unreliable map location.
  const positions=[...message.matchAll(/\b(\d{2})[-° ](\d{2}(?:\.\d+)?)['′]?\s*([NS])\s*[,/]?\s*(\d{3})[-° ](\d{2}(?:\.\d+)?)['′]?\s*([EW])\b/gi)];
  if(positions.length!==1)return {};
  const [ ,dlat,mlat,ns,dlon,mlon,ew]=positions[0];
  const lat=+dlat+mlat/60,lon=+dlon+mlon/60;
  if(+mlat>=60||+mlon>=60||lat>90||lon>180)return {};
  return {lat:ns.toUpperCase()==='N'?lat:-lat,lon:ew.toUpperCase()==='E'?lon:-lon,accuracy:'Punkt cytowany w ostrzeżeniu NGA'};
}
export function ngaWarnings(body,text,now=Date.now()) {
  const records=body?.['broadcast-warn'];
  if(!Array.isArray(records)||records.length>1500)throw new Error('NGA · niepełny wykaz aktywnych ostrzeżeń');
  const known=new Set(),events=[],snapshots=[];
  for(const item of records) {
    const area=String(item?.navArea??''),year=Number(item?.msgYear),no=String(item?.msgNumber??'');
    const message=typeof item?.text==='string'?text(item.text):'';
    const ts=ngaDate(item?.issueDate);
    if(!/^[A-Z0-9]{1,6}$/i.test(area)||!/^\d{1,7}$/.test(no)||!message||!Number.isFinite(ts)||ts>now||new Date(ts).getUTCFullYear()!==year)
      throw new Error('NGA · nieprawidłowy identyfikator lub data ostrzeżenia');
    if(item.status!=null&&!/^(A|ACTIVE)$/i.test(String(item.status).trim()))continue;
    const id=area+'-'+year+'-'+no,title='NGA · '+id,point=ngaPoint(message);
    if(known.has(id))throw new Error('NGA · duplikat identyfikatora ostrzeżenia');
    known.add(id);
    const url='https://msi.nga.mil/NavWarnings';
    events.push({id,title,summary:message,cat:'maritime',subcategory:'navigation-warning',verification:'official',ts,published:ts,url,...point});
    snapshots.push({layer:'navigation-warnings',title,ts,value:1,detail:message,url,expires:12*3_600_000,...point});
  }
  return {events,snapshots,completeNga:true};
}
export const freight=[
  {id:'PCU483111483111',symbol:'USA · Ceny producentów frachtu oceanicznego',unit:'pkt indeksu (VI 1988=100)',adjustment:'bez korekty sezonowej',credit:'U.S. Bureau of Labor Statistics · FRED'},
  {id:'TSIFRGHT',symbol:'USA · Indeks usług transportu towarowego',unit:'pkt indeksu (2000=100)',adjustment:'z korektą sezonową',credit:'U.S. Bureau of Transportation Statistics · FRED'}
];
