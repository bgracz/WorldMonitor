import {hubFallback,ngaUrl,ngaWarnings} from './maritime-sources.mjs';
import {portWatchPage} from './data/portwatch.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countries, within, world } from './reference.mjs';

const day=86_400_000;
const portApi='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/';
const iso3=new Map([...countries.values()].map(x=>[x.code3,x.code]));
const worldByCountry=new Map((world?.features||[]).map(x=>[x.properties.country,x]));
function readConflicts() {
  try {return JSON.parse(readFileSync(join(process.env.GP_REFERENCE||'reference','conflicts.json'),'utf8'));}
  catch (error) {if (error.code==='ENOENT') return null; throw error;}
}
export const conflicts=readConflicts();
const areas={
  'conflict-areas':{color:'#e88179',source:'UCDP GED',width:1.2},
  displacement:{color:'#c6a5ff',source:'UNHCR',width:1.2}
};
const geometryBounds=shape=>{
  const box=[180,90,-180,-90];
  const walk=points=>{
    if (typeof points[0]==='number') {
      box[0]=Math.min(box[0],points[0]);box[1]=Math.min(box[1],points[1]);
      box[2]=Math.max(box[2],points[0]);box[3]=Math.max(box[3],points[1]);
    } else for (const point of points) walk(point);
  };
  walk(shape.coordinates);return box;
};
const areaBoxes=new Map([...worldByCountry].map(([code,f])=>[code,geometryBounds(f.geometry)]));
const conflictSummaries=rows=>Object.entries(rows||{}).flatMap(([code,history])=>{
  const current=history.find(x=>x.year===conflicts.year);
  return current?[{country:code,title:countries.get(code)?.name||code,value:current.n,ts:Date.UTC(conflicts.year,11,31),
    detail:current.n+' zdarzeń GED · '+conflicts.year+' · '+current.label,history,url:conflicts.source}]:[];
});
const conflictRows=conflictSummaries(conflicts?.country);
let areaCache;
export function areaLayer(id,store,viewport) {
  if (!areas[id]) return null;
  const rows=id==='conflict-areas'?conflictRows:store.snapshots('displacement');
  return rows.flatMap(row=>{
    const f=worldByCountry.get(row.country);
    if (!f||!within(areaBoxes.get(row.country),viewport)) return [];
    return [{...f,properties:{...f.properties,...row,source:areas[id].source,color:areas[id].color}}];
  });
}
export function areaCounts(store) {
  if (!areaCache||Date.now()-areaCache.at>30_000) {
    areaCache={at:Date.now(),counts:Object.keys(areas).map(id=>{
      const rows=areaLayer(id,store);
      return {id,n:rows.length,updated:Math.max(0,...rows.map(x=>x.properties.ts))};
    })};
  }
  return areaCache.counts;
}
export function countryArea(code,store) {
  const displacement=store.snapshots('displacement').find(x=>x.country===code);
  return {conflict:conflicts?.country[code],conflictCitation:conflicts?.citation,
    conflictSource:conflicts?.source,displacement};
}

function portQuery(value,name,params) {
  return value(portApi+name+'/FeatureServer/0/query?'+new URLSearchParams({f:'json',returnGeometry:'false',...params}))().then(portWatchPage);
}
async function pages(value,name,params,size=1_000,max=4) {
  const rows=[];
  for (let i=0;i<max;i++) {
    const data=await portQuery(value,name,{...params,resultOffset:String(i*size),resultRecordCount:String(size)});
    if (!Array.isArray(data.features)) throw new Error('Nieprawidłowy wynik IMF PortWatch');
    rows.push(...data.features.map(x=>x.attributes));
    if (data.features.length<size&&!data.exceededTransferLimit) return rows;
  }
  throw new Error('Niekompletny zbiór IMF PortWatch');
}
let portsCache;
const referenceFields=['portid','portname','ISO3','lat','lon','pageid'];
const portFields=['date','portid','portcalls','portcalls_container','portcalls_tanker','portcalls_dry_bulk','portcalls_general_cargo','portcalls_roro'];
async function portRows(value) {
  const latest=await portQuery(value,'Daily_Ports_Data',{where:'1=1',outFields:'date',orderByFields:'date DESC',resultRecordCount:'1'});
  const date=latest.features?.[0]?.attributes?.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Brak daty zbioru IMF PortWatch');
  if (!portsCache || Date.now()-portsCache.ts>7*day) {
    portsCache={ts:Date.now(),rows:await pages(value,'PortWatch_ports_database',{where:'1=1',outFields:referenceFields.join(','),orderByFields:'ObjectId ASC'})};
  }
  const joined=await pages(value,'Daily_Ports_Data',{where:"date = DATE '"+date+"'",
    outFields:portFields.join(','),orderByFields:'ObjectId ASC'});
  return {refs:portsCache.rows,rows:joined,date};
}
async function ports(value) {
  let exported=false;
  const {refs,rows:joined,date}=await portRows(value).catch(error=>{
    exported=true;
    return hubFallback(value,'PortWatch_ports_database','Daily_Ports_Data',referenceFields,portFields,error);
  });
  const calls=new Map(joined.map(row=>[row.portid,row]));
  if(joined.some(row=>row.date!==date)||calls.size!==joined.length)throw Error('Niespójna doba IMF PortWatch');
  const snapshots=refs.flatMap(p=>{
    const row=calls.get(p.portid);
    if (!row||!Number.isFinite(row.portcalls)||row.portcalls<0||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)) return [];
    const detail=[['Kontenerowce',row.portcalls_container],['Tankowce',row.portcalls_tanker],['Masowce',row.portcalls_dry_bulk],
      ['Drobnica',row.portcalls_general_cargo],['Ro-Ro',row.portcalls_roro]].filter(([,n])=>Number.isFinite(n)).map(([label,n])=>label+' '+n).join(' · ');
    return [{layer:'port-activity',lat:p.lat,lon:p.lon,title:p.portname+' · '+p.ISO3,ts:Date.parse(date),country:iso3.get(p.ISO3),
      value:row.portcalls,detail:'Zawinięcia w ciągu doby · '+detail+(exported?' · CSV Hub':''),url:'https://portwatch.imf.org/pages/'+encodeURIComponent(p.pageid),expires:3*day}];
  });
  if (!snapshots.length) throw new Error('Brak opublikowanych zawinięć w dacie '+date);
  return {snapshots};
}

async function disruptions(value,text) {
  const cutoff=new Date(Date.now()-90*day).toISOString().slice(0,10);
  const data=await pages(value,'portwatch_disruptions_database',{where:"fromdate >= TIMESTAMP '"+cutoff+" 00:00:00'",
    outFields:'eventid,htmlname,htmldescription,alertlevel,country,fromdate,lat,long,n_affectedports,pageid',
    orderByFields:'fromdate DESC'},300,1);
  return {events:data.map(x=>({id:String(x.eventid),title:text(x.htmlname),summary:text(x.htmldescription),cat:'maritime',
    subcategory:'disruption',location:x.country,ts:x.fromdate,lat:x.lat,lon:x.long,accuracy:'Punkt referencyjny zdarzenia PortWatch',
    high:x.alertlevel==='RED',detail:x.n_affectedports+' portów · '+x.alertlevel,
    url:'https://portwatch.imf.org/pages/'+encodeURIComponent(x.pageid)}))};
}

async function displacement(value) {
  const year=new Date().getUTCFullYear()-1;
  const base='https://api.unhcr.org/population/v1/population/?yearFrom='+year+'&yearTo='+year+'&coo_all=true&coa_all=true&limit=10000';
  const data=await value(base)();
  if (!Array.isArray(data.items)||data.maxPages!==1) throw new Error('Niekompletny zbiór UNHCR');
  const sums=new Map();
  const number=x=>/^\d+$/.test(String(x))?Number(x):0;
  for (const row of data.items) {
    const code=iso3.get(row.coo_iso);
    if (!code) continue;
    const counts=sums.get(code)||[0,0,0];
    counts[0]+=number(row.refugees);
    counts[1]+=number(row.asylum_seekers);
    if (row.coa_iso===row.coo_iso) counts[2]+=number(row.idps);
    sums.set(code,counts);
  }
  return {snapshots:[...sums].flatMap(([country,[refugees,asylum,idp]])=>{
    const value=refugees+asylum+idp;
    return value?[{layer:'displacement',country,title:countries.get(country).name,value,ts:Date.UTC(year,11,31),expires:4*day,
      detail:'UNHCR · '+year+' · uchodźcy '+refugees+' · wnioskujący o azyl '+asylum+' · przesiedleni wewnętrznie '+idp,
      url:'https://www.unhcr.org/refugee-statistics/'}]:[];
  })};
}

// Optional AIS in civilian zones. Positions are bounded, short-lived, and kept in RAM only.
const regions=[[[50.9,1.3],[52.1,4.7]],[[37.3,-123.0],[38.1,-121.9]],[[33.1,130.3],[34.6,132.5]]];
const aisBuffer=new Map();
function aisCredential() {
  const directory=process.env.CREDENTIALS_DIRECTORY;
  if(directory) {
    try{return readFileSync(join(directory,'GP_AISSTREAM_KEY'),'utf8').trim();}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return process.env.GP_AISSTREAM_KEY?.trim()||'';
}
const aisKey=aisCredential();
export const aisEnabled=Boolean(aisKey);
export function aisData(view) {
  const now=Date.now();
  for (const [key,x] of aisBuffer) if (now-x.ts>8*60_000) aisBuffer.delete(key);
  const groups=new Map();
  for(const position of aisBuffer.values()) {
    const lat=(Math.floor(position.lat*20)+.5)/20,lon=(Math.floor(position.lon*20)+.5)/20;
    if(!within([lon,lat,lon,lat],view))continue;
    const key=lat+':'+lon;
    const group=groups.get(key)||{key,lat,lon,ts:0,value:0,title:'Siatka AIS · '+lat.toFixed(3)+'° / '+lon.toFixed(3)+'°',
      url:'https://aisstream.io/'};
    group.value++;
    group.ts=Math.max(group.ts,position.ts);
    group.detail=group.value+' statków cywilnych · próbka 0,05°';
    groups.set(key,group);
  }
  return [...groups.values()].sort((a,b)=>b.value-a.value);
}
function collectAis() {
  const bounds=regions[Math.floor(Date.now()/240_000)%regions.length];
  const [[south,west],[north,east]]=bounds;
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket('wss://stream.aisstream.io/v0/stream');
    const types=new Map();
    const readings=new Map();
    let done=false,opened=false;
    const finish=(error)=>{
      if (done) return;done=true;clearTimeout(timer);
      if (ws.readyState===WebSocket.OPEN||ws.readyState===WebSocket.CONNECTING) ws.close();
      if (error) return reject(new Error(error));
      for (const [key,x] of readings) {
        const type=types.get(key);
        if (!type) continue;
        aisBuffer.set(key,x);
      }
      aisData();
      while(aisBuffer.size>1500)aisBuffer.delete(aisBuffer.keys().next().value);
      resolve({events:[]});
    };
    const timer=setTimeout(()=>finish(opened?null:'Brak sesji AIS'),24_000);
    ws.addEventListener('open',()=>{
      opened=true;
      ws.send(JSON.stringify({APIKey:aisKey,BoundingBoxes:[bounds],
        FilterMessageTypes:['PositionReport','ShipStaticData']}));
    });
    ws.addEventListener('error',()=>finish('Błąd połączenia AIS'));
    ws.addEventListener('close',()=>finish('Dostawca zamknął sesję AIS'));
    ws.addEventListener('message',e=>{
      if(typeof e.data!=='string'||e.data.length>24_000)return;
      let x;try{x=JSON.parse(e.data);}catch{return;}
      if (x.error) return finish('Odrzucona subskrypcja AIS');
      const meta=x.MetaData,p=x.Message?.PositionReport,s=x.Message?.ShipStaticData;
      const key=meta?.MMSI;
      if (!key||readings.size>=500||types.size>=500||/\b(navy|naval|military|HMS|HMCS|USS|USNS|coast guard)\b/i.test(meta.ShipName||s?.Name||'')) return;
      if (s?.Type>=60&&s.Type<=89) types.set(key,s.Type<70?'Pasażerski':s.Type<80?'Towarowy':'Tankowiec');
      if (!p||p.Latitude<south||p.Latitude>north||p.Longitude<west||p.Longitude>east||!Number.isFinite(p.Cog)||!Number.isFinite(p.Sog)||p.Sog<0||p.Sog>70||p.Cog<0||p.Cog>=360) return;
      const utc=meta.time_utc?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
      const ts=utc?Date.parse(utc[1]+'T'+utc[2]+'Z'):NaN;
      if (!Number.isFinite(ts)||Math.abs(Date.now()-ts)>6*60_000) return;
      readings.set(key,{lat:p.Latitude,lon:p.Longitude,ts});
    });
  });
}
export function situational({value,text}) {
  const sources=[
    {id:'port-activity',name:'IMF PortWatch · Zawinięcia',interval:180,kind:'delayed',provider:'IMF PortWatch',load:()=>ports(value)},
    {id:'port-disruptions',name:'IMF PortWatch · Zakłócenia',interval:240,kind:'delayed',provider:'IMF PortWatch',load:()=>disruptions(value,text)},
    {id:'nga-navigation',name:'NGA · Ostrzeżenia nawigacyjne',interval:180,kind:'delayed',provider:'NGA',url:ngaUrl,load:async()=>ngaWarnings(await value(ngaUrl)(),text)},
    {id:'unhcr',name:'UNHCR · Przesiedlenia',interval:1440,kind:'delayed',provider:'UNHCR',load:()=>displacement(value)}
  ];
  if (aisEnabled) sources.push({id:'aisstream',name:'AISStream · Cywilne strefy portowe',interval:4,kind:'periodic',provider:'AISStream',load:collectAis});
  return sources;
}
