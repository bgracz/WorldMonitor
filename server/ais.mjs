import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createConnection} from 'node:net';
import {fetchSource} from './boundaries.mjs';
import {within} from './reference.mjs';

const hour=3_600_000, ttl=8*60_000, limit=1500, sampleMs=8000;
const openUrl='https://openwaters.io/api/ais/';
const norwayUrl='https://www.kystverket.no/en/sea-transport-and-ports/ais/access-to-ais-data/';
const finlandUrl='https://www.digitraffic.fi/en/marine-traffic/';
const areas={
  channel:['Kanał La Manche i Rotterdam',[50.8,1,52.3,5.1]],
  skagerrak:['Skagerrak',[57,8,59,12]],
  baltic:['Bałtyk i Zatoka Fińska',[55,17,66.1,32]],
  norway:['Norwegia, Svalbard i Jan Mayen',[57,-11,82,37]],
  suez:['Suez i północ Morza Czerwonego',[27,31,32,35]],
  hormuz:['Cieśnina Ormuz',[24,54,27,58]],
  malacca:['Cieśnina Malakka i Singapur',[1,101.5,4.5,105]],
  panama:['Kanał Panamski',[7,-82,11,-77]],
  shanghai:['Szanghaj i ujście Jangcy',[29,120,33,124]]
};
const strategic=['channel','skagerrak','suez','hormuz','malacca','panama','shanghai']; // <100 square degrees.
export const aisProviders=[
  {id:'ais-openwaters',label:'Open Waters',interval:4,areas:strategic,url:openUrl,
    credit:'Open Waters AIS volunteer database (ODbL 1.0), otwarte dane i agregaty AISHub contributors',license:'https://openwaters.io/ais/faq/license/'},
  {id:'ais-kystverket',label:'Kystverket',interval:5,areas:['norway'],url:norwayUrl,
    credit:'Norwegian Coastal Administration · NLOD 2.0',license:'https://data.norge.no/nlod/en/2.0/'},
  {id:'ais-digitraffic',label:'Digitraffic',interval:4,areas:['baltic'],url:finlandUrl,
    credit:'Fintraffic / digitraffic.fi · CC BY 4.0',license:'https://creativecommons.org/licenses/by/4.0/'}
];

function credential() {
  const name='GP_OPENWATERS_KEY',directory=process.env.CREDENTIALS_DIRECTORY;
  if(directory) {
    try{return readFileSync(join(directory,name),'utf8').trim();}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return process.env[name]?.trim()||'';
}
const boxContains=([s,w,n,e],lat,lon)=>lat>=s&&lat<=n&&lon>=w&&lon<=e;
function position(mmsi,lat,lon,ts,now) {
  if(!/^[2-7]\d{8}$/.test(String(mmsi))||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||
    Math.abs(lon)>180||(lat===0&&lon===0)||!Number.isFinite(ts)||ts<now-ttl||ts>now+15000)return null;
  return {mmsi:String(mmsi),lat,lon,ts:Math.min(ts,now)};
}

export function openWatersPosition(event,now=Date.now()) {
  if(event?.type!=='event'||!['PositionReport','StandardClassBPositionReport','ExtendedClassBPositionReport'].includes(event.msg_type))
    return null;
  // Accept individually licensed volunteer receptions. Do not use
  // reconstructed volunteer database entries or undocumented upstream feeds.
  const volunteer=event.license==='CC0-1.0'&&event.synthesized===false&&/^(station|udp):/.test(event.source);
  if(!volunteer&&!['kystverket','digitraffic','aishub'].includes(event.source))return null;
  return position(event.mmsi,event.lat,event.lon,Date.parse(event.time),now);
}

export function digitrafficPositions(data,now=Date.now()) {
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.length>5000)
    throw Error('AIS · Nieprawidłowy zbiór Digitraffic');
  return data.features.flatMap(item=>{
    if(item?.geometry?.type!=='Point'||!Array.isArray(item.geometry.coordinates))return [];
    const [lon,lat]=item.geometry.coordinates;
    const p=position(item.properties?.mmsi,lat,lon,item.properties?.timestampExternal,now);
    return p&&item.mmsi===item.properties.mmsi?[p]:[];
  });
}

export function nmeaPosition(line,now=Date.now()) {
  const m=/!(?:AI|BS)VDM,1,1,[^,]*,[AB12]?,([0-9:;<=>?@A-W`a-w]+),([0-5])\*([0-9a-f]{2})$/i.exec(line);
  if(!m||m[1].length!==28||Number(m[2])!==0)return null;
  let checksum=0;
  for(let i=1;i<m[0].length-3;i++)checksum^=m[0].charCodeAt(i);
  if(checksum!==parseInt(m[3],16))return null;
  const bits=[...m[1]].map(c=>{
    const value=c.charCodeAt(0)-48;
    return (value>40?value-8:value).toString(2).padStart(6,'0');
  }).join('');
  const read=(offset,width,signed=false)=>{
    const value=parseInt(bits.slice(offset,offset+width),2);
    return signed&&bits[offset]==='1'?value-2**width:value;
  };
  const type=read(0,6);
  if(![1,2,3,18].includes(type))return null;
  const offset=type===18?57:61;
  // NMEA reception time is local. The message's seconds field alone
  // cannot establish a full source timestamp.
  return position(read(8,30),read(offset+28,27,true)/600000,read(offset,28,true)/600000,now,now);
}

const openPositionTypes=['PositionReport','StandardClassBPositionReport','ExtendedClassBPositionReport'];
export function openWatersSubscription(mode,key,boxes) {
  if(mode==='v0')return {APIKey:key,BoundingBoxes:boxes.map(([south,west,north,east])=>[[south,west],[north,east]]),
    FilterMessageTypes:openPositionTypes};
  return {type:'subscribe',bbox:boxes};
}

export function openWatersCompatFrame(frame,now=Date.now()) {
  const type=frame?.MessageType;
  if(type==='SubscriptionConfirmation')return {ready:true};
  if(frame?.error)return {error:true};
  if(!openPositionTypes.includes(type))return {};
  const data=frame.Message?.[type],meta=frame.MetaData;
  const time=/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?) \+0000 UTC$/.exec(meta?.time_utc||'');
  if(!data||data.Valid!==true||!time||String(data.UserID)!==String(meta.MMSI))return {};
  const timestamp=time[1]+'T'+time[2]+'Z';
  if(!position(meta.MMSI,data.Latitude,data.Longitude,Date.parse(timestamp),now))return {};
  // Documented v0 frames have no per-record attribution. Honor it only
  // if the provider supplies the same provenance fields as the native feed.
  const source=meta.source;
  const point=openWatersPosition({type:'event',source,license:meta.license,synthesized:meta.synthesized,
    msg_type:type,mmsi:meta.MMSI,lat:data.Latitude,lon:data.Longitude,time:timestamp},now);
  return point?{point,source}:{unattributed:true};
}

export function collectOpen(key,consume,{mode='v1',Socket=WebSocket,duration=sampleMs}={}) {
  if(mode==='v0'&&!key)return Promise.reject(Error('AIS · Open Waters v0 wymaga tokenu'));
  const url=new URL('wss://ais.openwaters.io/'+mode+'/stream');
  if(key&&mode==='v1')url.searchParams.set('key',key);
  return new Promise((resolve,reject)=>{
    const ws=new Socket(url);
    let done=false,ready=false,frames=0,unattributed=false,credited=false;
    const finish=(error=null,truncated=false)=>{
      if(done)return;
      done=true;clearTimeout(timer);
      if(ws.readyState<2)ws.close();
      if(error)reject(Error(error));else resolve(truncated);
    };
    const timer=setTimeout(()=>finish(!ready?'AIS · Timeout Open Waters':
      unattributed&&!credited?'AIS · Open Waters v0 bez atrybucji rekordu':null),duration);
    ws.addEventListener('open',()=>ws.send(JSON.stringify(openWatersSubscription(mode,key,strategic.map(id=>areas[id][1])))));
    ws.addEventListener('message',e=>{
      if(done)return;
      if(++frames>1300)return finish(unattributed&&!credited?'AIS · Open Waters v0 bez atrybucji rekordu':null,true);
      if(typeof e.data!=='string'||e.data.length>16000)return;
      let event;try{event=JSON.parse(e.data);}catch{return;}
      if(mode==='v0'){
        const result=openWatersCompatFrame(event);
        if(result.error)return finish('AIS · Open Waters odrzucił subskrypcję');
        if(result.ready)ready=true;
        if(!ready)return;
        if(result.unattributed)unattributed=true;
        if(result.point){credited=true;consume(result.point,result.source);}
        return;
      }
      if(event?.type==='welcome')ready=true;
      if(event?.type==='error')return finish('AIS · Open Waters odrzucił subskrypcję');
      const p=openWatersPosition(event);
      if(p)consume(p,event.source);
    });
    ws.addEventListener('error',()=>finish('AIS · Błąd połączenia Open Waters'));
    ws.addEventListener('close',()=>finish('AIS · Open Waters zamknął sesję'));
  });
}

function collectKyst(consume) {
  return new Promise((resolve,reject)=>{
    const socket=createConnection({host:'153.44.253.27',port:5631});
    socket.setEncoding('ascii');
    let done=false,received=false,rest='',bytes=0;
    const finish=(error=null,truncated=false)=>{
      if(done)return;
      done=true;clearTimeout(timer);socket.destroy();
      if(error)reject(Error(error));else resolve(truncated);
    };
    const timer=setTimeout(()=>finish(received?null:'AIS · Timeout Kystverket'),sampleMs);
    socket.on('error',()=>finish('AIS · Błąd połączenia Kystverket'));
    socket.on('end',()=>finish(received?null:'AIS · Pusta sesja Kystverket'));
    socket.on('data',chunk=>{
      received=true;
      if((bytes+=chunk.length)>192000)return finish(null,true);
      const lines=(rest+chunk).split('\n');
      rest=lines.pop();
      if(rest.length>512)return finish('AIS · Nieprawidłowy format Kystverket');
      for(const line of lines){
        if(line.length>512)continue;
        const p=nmeaPosition(line.trim());
        if(p)consume(p,'kystverket');
      }
    });
  });
}

async function collectDigitraffic(consume) {
  const response=await fetchSource('https://meri.digitraffic.fi/api/ais/v1/locations',
    {'Digitraffic-User':'GlobalPulse','Accept-Encoding':'gzip',Accept:'application/geo+json, application/json'});
  if(!response.ok){
    await response.body?.cancel();
    const error=Error('HTTP '+response.status);
    const retry=response.headers.get('retry-after');
    if(retry)error.retryAfter=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now();
    throw error;
  }
  let bytes=0;
  const chunks=[];
  for await (const chunk of response.body) {
    if((bytes+=chunk.length)>3_000_000)throw Error('Przekroczony limit odpowiedzi');
    chunks.push(chunk);
  }
  for(const p of digitrafficPositions(JSON.parse(Buffer.concat(chunks).toString('utf8'))))consume(p,'digitraffic');
  return false;
}

export function createAisCache(now=Date.now) {
  const cache=new Map(aisProviders.map(p=>[p.id,new Map()]));
  const prune=(entries,t)=>{
    for(const [id,p] of entries)if(p.ts<t-ttl)entries.delete(id);
  };
  function commit(id,points){
    const t=now(),entries=cache.get(id);
    prune(entries,t);
    for(const point of points){
      if(point.ts<(entries.get(point.mmsi)?.ts??0)||point.ts<t-ttl)continue;
      entries.delete(point.mmsi);
      entries.set(point.mmsi,point);
    }
    while(entries.size>limit/aisProviders.length)entries.delete(entries.keys().next().value);
  }
  function providers(){
    const t=now();
    return aisProviders.map(p=>{
      const entries=cache.get(p.id);
      prune(entries,t);
      const points=[...entries.values()];
      return {id:p.id,label:p.label,credit:p.credit,license:p.license,url:p.url,
        at:points.reduce((last,x)=>Math.max(last,x.ts),0)||null,
        coverage:p.areas.map(id=>({name:areas[id][0],count:points.filter(x=>x.area===id).length}))};
    });
  }
  function grid(view){
    const t=now(),unique=new Map();
    for(const [id,entries] of cache) {
      prune(entries,t);
      for(const [mmsi,p] of entries){
        const previous=unique.get(mmsi);
        if(!previous||p.ts>previous.ts)unique.set(mmsi,{...p,id});
      }
    }
    const cells=new Map();
    for(const p of unique.values()){
      const lat=(Math.floor(p.lat*10)+.5)/10,lon=(Math.floor(p.lon*10)+.5)/10,key=lat+':'+lon;
      if(!within([lon,lat,lon,lat],view))continue;
      const cell=cells.get(key)||{key,lat,lon,ts:0,value:0,providers:new Set(),title:'Siatka AIS · '+lat.toFixed(2)+'° / '+lon.toFixed(2)+'°'};
      cell.ts=Math.max(cell.ts,p.ts);cell.value++;cell.providers.add(p.id);cells.set(key,cell);
    }
    return [...cells.values()].filter(x=>x.value>=3).map(({providers,...row})=>{
      const sources=aisProviders.filter(x=>providers.has(x.id));
      return {...row,detail:sources.map(x=>x.label).join(', ')+' · próbka 0,1°',
        url:sources[0].url};
    }).sort((a,b)=>b.value-a.value);
  }
  return {commit,providers,grid};
}

const cache=createAisCache();
export const aisData=cache.grid;
export const aisCoverage=cache.providers;
export function openWatersMode(){
  const mode=process.env.GP_OPENWATERS_MODE;
  return mode==='v0'||mode==='off'?mode:'v1';
}
export function openWatersStatus(){
  const mode=openWatersMode();
  return {mode,available:mode!=='off'&&(mode!=='v0'||!!credential())};
}

export function aisSources() {
  const key=credential(),mode=openWatersMode();
  const collectors=[consume=>collectOpen(key,consume,{mode}),collectKyst,collectDigitraffic];
  return aisProviders.flatMap((p,index)=>index===0&&(mode==='off'||mode==='v0'&&!key)?[]:[{...p,name:p.label+' · AIS',kind:'periodic',provider:p.label,ais:true,
    async load(){
      const unique=new Map();
      let full=false;
      const truncated=await collectors[index]((point,origin)=>{
        const area=p.areas.find(id=>boxContains(areas[id][1],point.lat,point.lon));
        if(!area)return;
        if(!unique.has(point.mmsi)&&unique.size>=1200){full=true;return;}
        if(point.ts>=(unique.get(point.mmsi)?.ts??0))unique.set(point.mmsi,{...point,area,origin});
      });
      const positions=[...unique.values()];
      cache.commit(p.id,positions.sort((a,b)=>a.ts-b.ts));
      const ts=Date.now();
      // Retain one sampled area count per clock hour, with no synthetic
      // zero or inference from a truncated feed. Suppress sparse samples.
      const snapshots=truncated||full?[]:p.areas.flatMap(id=>{
        const count=positions.filter(x=>x.area===id).length;
        return count>=3?[{layer:'ais-area-sample',title:areas[id][0],ts,value:count,url:p.url,
          detail:'Unikatowe MMSI w próbce dostawcy · '+p.credit,expires:100*365*24*hour}]:[];
      });
      return {snapshots};
    }
  }]);
}
