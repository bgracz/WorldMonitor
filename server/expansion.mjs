import {freightSource} from './freight-csv.mjs';
import {freight,hubFallback} from './maritime-sources.mjs';
import {portWatchPage} from './data/portwatch.mjs';
import {nvdPage,nvdRequest} from './nvd.mjs';
import { countries, features, weatherPoints } from './reference.mjs';
import { json2satrec, propagate, gstime, eciToGeodetic, degreesLat, degreesLong } from 'satellite.js';

const hour=3_600_000, day=24*hour;
const iso3=new Map([...countries.values()].map(c=>[c.code3,c.code]));
const byName=new Map([...countries.values()].map(c=>[c.name.toLowerCase(),c.code]));
const properCountry={ 'united states':'US','czech republic':'CZ','czechia':'CZ','turkiye':'TR','turkey':'TR','south korea':'KR','north korea':'KP','united kingdom':'GB','democratic republic of the congo':'CD','republic of the congo':'CG','burma':'MM','eswatini':'SZ','cabo verde':'CV'};
const findCountry=name=>byName.get(String(name).toLowerCase())||properCountry[String(name).toLowerCase()]||'';
const mapCountry=(code)=> {
  const point=countries.get(code)?.center;
  return point?.length===2?{country:code,lat:point[0],lon:point[1],accuracy:'Poziom państwa · punkt orientacyjny'}:{country:code};
};
const worldBankIndicators={
  'SP.POP.TOTL':'Populacja', 'NY.GDP.MKTP.CD':'PKB · USD', 'NY.GDP.PCAP.CD':'PKB per capita · USD',
  'FP.CPI.TOTL.ZG':'Inflacja · %','SL.UEM.TOTL.ZS':'Bezrobocie · %','NY.GDP.MKTP.KD.ZG':'Wzrost PKB · %',
  'NE.TRD.GNFS.ZS':'Handel · % PKB'
};
const indicatorsCache=new Map();
export async function countryEconomy(code,fetchValue) {
  const cached=indicatorsCache.get(code);
  if (cached&&cached.until>Date.now()) return cached.promise;
  if (indicatorsCache.size>=40) indicatorsCache.delete(indicatorsCache.keys().next().value);
  const promise=Promise.allSettled(Object.entries(worldBankIndicators).map(async([id,name])=>{
    const rows=await fetchValue('https://api.worldbank.org/v2/country/'+code+'/indicator/'+id+'?format=json&mrv=8')();
    const latest=rows[1]?.find(r=>r.value!==null);
    return latest?{name,year:latest.date,value:latest.value,url:'https://data.worldbank.org/indicator/'+id+'?locations='+code}:null;
  })).then(rows=>{
    const values=rows.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value);
    if (!values.length) indicatorsCache.delete(code);
    return values;
  });
  indicatorsCache.set(code,{promise,until:Date.now()+day});
  return promise;
}

export function expansion({value,array,text,fred,nbp,coinbase}) {
  const pair=(id,name,interval,load,provider,kind='periodic')=>({id,name,interval,load,provider,kind});
  const catalog=[
    pair('emsc','EMSC · Trzęsienia',10,async()=>{
      const data=await value('https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=200&minmag=4')();
      return {events:data.features.map(({id,properties:p,geometry:g})=>({
        id:String(id||p.unid),cat:'earthquake',title:'Trzęsienie ziemi · M '+p.mag,ts:Date.parse(p.time),location:p.flynn_region,
        lon:g.coordinates[0],lat:g.coordinates[1],summary:JSON.stringify({depth:p.depth,scale:p.magType||p.magtype,error:p.horizontalError}),accuracy:'Epicentrum wg EMSC',detail:'M '+p.mag,
        url:'https://www.emsc-csem.org/Earthquake_information/earthquake.php?id='+encodeURIComponent(p.unid||id),high:p.mag>=6
      }))};
    },'EMSC'),
    pair('nws','NOAA / NWS · Alerty USA',20,async()=>{
      const data=await value('https://api.weather.gov/alerts/active?status=actual&message_type=alert')();
      return {events:data.features.map(({id,properties:p,geometry:g})=>({
        id,cat:/Flood/i.test(p.event)?'flood':/Heat|Freeze|Cold/i.test(p.event)?'temperature':'warning',
        title:p.event,ts:Date.parse(p.sent),published:Date.parse(p.sent),country:'US',location:p.areaDesc,
        summary:p.headline,detail:p.severity,subcategory:'expires:'+Date.parse(p.expires),url:id,high:p.severity==='Extreme',
        ...shapePoint(g)
      }))};
    },'NOAA NWS'),
    pair('tsunami','NOAA · Tsunami',10,async()=>{
      const {feed}=await value('https://www.tsunami.gov/events/xml/PAAQAtom.xml','xml')();
      if (!feed) throw new Error('Nieprawidłowy biuletyn NOAA');
      return {events:array(feed.entry).map(x=>{
        const link=array(x.link).find(v=>v['@_rel']==='alternate')?.['@_href']||'https://www.tsunami.gov/';
        const status=text(feed.title),location=text(x.title);
        return {id:text(x.id)||text(feed.id),title:status+' · '+location,cat:'tsunami',ts:Date.parse(text(x.updated)),location,url:link,
          lat:parseFloat(text(x['geo:lat'])),lon:parseFloat(text(x['geo:long'])),accuracy:'Epicentrum podane w biuletynie, nie zasięg fali',
          high:/warning/i.test(status),detail:status};
      })};
    },'NOAA Tsunami'),
    pair('ioda','IODA · Internet',15,async()=>{
      const until=Math.floor(Date.now()/1000);
      const data=await value('https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts?entityType=country&from='+(until-86400)+'&until='+until+'&limit=250')();
      return {events:data.data.filter(x=>['warning','critical'].includes(x.level)).map(x=>({
        id:x.entity.code+':'+x.datasource+':'+Math.floor(x.time/1800),title:'Sygnał zakłócenia internetu · '+x.entity.name,cat:'cyber',subcategory:'routing',
        ts:x.time*1000,url:'https://ioda.inetintel.cc.gatech.edu/country/'+x.entity.code,detail:x.datasource+' · '+x.level,
        location:x.entity.name,...mapCountry(x.entity.code),verification:'signal'
      }))};
    },'IODA'),
    pair('kevcisa','CISA · Aktywnie wykorzystywane CVE',60,async()=>{
      const data=await value('https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json')();
      return {events:data.vulnerabilities.slice(0,250).map(x=>({
        id:x.cveID,title:x.cveID+' · '+x.vendorProject+' '+x.product,cat:'cyber',subcategory:'kev',ts:Date.parse(x.dateAdded),
        url:'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',high:true,detail:'Katalog CISA KEV',summary:[x.shortDescription,x.requiredAction].filter(Boolean).join(' · ')
      }))};
    },'CISA'),
    pair('nvd','NIST NVD · CVE',60,async cursor=>{
      const request=nvdRequest(cursor);
      return nvdPage(request,await value(request.url)());
    },'NIST NVD'),
    ...[['ghstatus','GitHub Status','https://www.githubstatus.com'],['cfstatus','Cloudflare Status','https://www.cloudflarestatus.com']].map(([id,name,host])=>pair(id,name,10,async()=>{
      const data=await value(host+'/api/v2/incidents.json')();
      return {events:data.incidents.map(x=>({
        id:x.id,title:x.name,cat:'cyber',subcategory:'service',ts:Date.parse(x.created_at),url:x.shortlink||host,
        detail:x.status+' · '+x.impact,high:x.impact==='critical'
      }))};
    },name)),
    pair('travel','U.S. State Department · Podróże',90,async()=>{
      const {rss}=await value('https://travel.state.gov/_res/rss/TAsTWs.xml','xml')();
      if (!rss?.channel) throw new Error('Nieprawidłowy rejestr ostrzeżeń');
      return {events:array(rss.channel.item).map(x=>{
        const url=text(x.link),title=text(x.title),code=iso3.get(url.match(/\.([a-z]{3})\.html/i)?.[1]?.toUpperCase())||findCountry(title.split(' - ')[0]);
        return {id:url+':'+text(x.pubDate),title,cat:'advisory',ts:Date.parse(text(x.pubDate||x['dc:date'])),url,location:countries.get(code)?.name,
          ...mapCountry(code),high:/Level 4:/i.test(title),detail:title.match(/Level [1-4]/)?.[0]||''};
      })};
    },'U.S. State Department'),
    pair('fcdo','FCDO · Komunikaty dla podróżnych',90,async()=>{
      const data=await value('https://www.gov.uk/api/content/foreign-travel-advice')();
      return {events:data.links.children.map(x=>{
        const code=findCountry(x.details?.country?.name||x.title);
        return {id:x.content_id,title:'FCDO · '+x.title,cat:'advisory',ts:Date.parse(x.public_updated_at),url:x.web_url,
          summary:text(x.details?.change_description),location:x.title,...mapCountry(code)};
      })};
    },'UK FCDO'),
    pair('hfmodels','Hugging Face · Nowe modele',30,async()=>{
      const data=await value('https://huggingface.co/api/models?sort=createdAt&direction=-1&limit=40')();
      return {events:data.map(x=>({id:x.id,title:x.id,ts:Date.parse(x.createdAt),cat:'ai',subcategory:'model',
        url:'https://huggingface.co/'+x.id.split('/').map(encodeURIComponent).join('/'),detail:x.pipeline_tag||'Nowy model'}))};
    },'Hugging Face'),
    pair('spaceweather','NOAA SWPC · Pogoda kosmiczna',30,async()=>{
      const data=await value('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')();
      const quotes=data.flatMap(row=>{
        const date=row.time_tag??row[0],value=Number(row.Kp??row[1]);
        if (typeof date!=='string'||!Number.isFinite(value)) return [];
        const ts=Date.parse(date.replace(' ','T')+(date.endsWith('Z')?'':'Z'));
        return Number.isFinite(ts)?[{symbol:'Indeks Kp',ts,value}]:[];
      }).sort((a,b)=>a.ts-b.ts);
      if (!quotes.length) throw new Error('Brak prawidłowych obserwacji Kp');
      return {quotes,events:quotes.filter(q=>q.value>=5).map(q=>({id:String(q.ts),title:'Burza geomagnetyczna · Kp '+q.value,
        cat:'space',ts:q.ts,url:'https://www.swpc.noaa.gov/products/planetary-k-index',detail:'Obserwacja NOAA',high:q.value>=7}))};
    },'NOAA SWPC'),
    pair('rocketlaunch','The Space Devs · Ostatnie starty cywilne',180,()=>launches(value,false),'The Space Devs'),
    pair('rocketnext','The Space Devs · Planowane starty cywilne',180,()=>launches(value,true),'The Space Devs','delayed'),
    pair('iss','CelesTrak · ISS',12,async()=>{
      const rows=await value('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON')();
      const x=rows[0], now=new Date();
      if (Date.now()-Date.parse(x.EPOCH+'Z')>3*day) throw new Error('Dane orbitalne ISS nieaktualne');
      const pos=propagate(json2satrec(x),now)?.position;
      if (!pos) throw new Error('Nie można obliczyć orbity ISS');
      const y=eciToGeodetic(pos,gstime(now));
      return {snapshots:[{layer:'iss',title:'ISS',lat:degreesLat(y.latitude),lon:degreesLong(y.longitude),
        value:y.height,detail:'Pozycja obliczona z danych orbitalnych, nie telemetria.',url:'https://celestrak.org/NORAD/elements/'}]};
    },'CelesTrak','model'),
    pair('faastatus','FAA · Lotniska USA',10,async()=>{
      const data=await value('https://nasstatus.faa.gov/api/airport-status-information','xml')();
      const report=data.AIRPORT_STATUS_INFORMATION;
      if (!report) throw new Error('Nieprawidłowy raport FAA');
      const events=[];
      function walk(value,label='') {
        if (!value||typeof value!=='object') return;
        if (value.ARPT) {
          const code=text(value.ARPT), issue=text(value.Reason||value.Avg||label);
          if (/military|\bUSAF\b|\bV-22\b/i.test(issue)) return;
          const feature=[...features('airports'),...features('regional')].find(x=>x.feature.properties.detail?.split(' · ')[0]===code)?.feature;
          events.push({id:code+':'+issue,cat:'aviation',subcategory:'airport',title:code+' · '+label,ts:Date.parse(report.Update_Time),location:feature?.properties.name,
            detail:issue,url:'https://nasstatus.faa.gov/',lat:feature?.geometry.coordinates[1],lon:feature?.geometry.coordinates[0],
            accuracy:'Referencyjny punkt lotniska OurAirports',country:'US'});
        }
        for (const [key,child] of Object.entries(value)) if (key!=='ARPT') walk(child,text(value.Name)||label);
      }
      walk(report);
      return {events};
    },'FAA'),
    pair('adsblol','adsb.lol · Zagęszczenie lotów',5,()=>airDensity(value),'adsb.lol','delayed'),
    pair('meteo-grid','Open-Meteo · Warstwy pogodowe',30,()=>weatherMap(value,false),'Open-Meteo','model'),
    pair('airquality','Open-Meteo / CAMS · PM2,5',60,()=>weatherMap(value,true),'Copernicus CAMS','model'),
    pair('portwatch','IMF PortWatch · Przepływy morskie',180,()=>portWatch(value),'IMF PortWatch','delayed'),
    pair('nhc','NOAA / NHC · Cyklony atlantyckie',30,async()=>{
      const {rss}=await value('https://www.nhc.noaa.gov/index-at.xml','xml')();
      if (!rss?.channel) throw new Error('Nieprawidłowy biuletyn NHC');
      return {events:array(rss.channel.item).filter(x=>x['georss:point']).map(x=>{
        const [lat,lon]=text(x['georss:point']).split(/\s+/).map(Number);
        return {id:text(x.guid||x.link),title:text(x.title),cat:'cyclone',ts:Date.parse(text(x.pubDate)),url:text(x.link),
          lat,lon,accuracy:'Pozycja raportowana przez NOAA NHC'};
      })};
    },'NOAA NHC'),
    pair('wbworld','Bank Światowy · Populacja państw',1_440,async()=>{
      const data=await value('https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrv=5&per_page=2000')();
      const latest=new Map();
      for (const x of data[1]) {
        const code=iso3.get(x.countryiso3code);
        if (!code||x.value===null||latest.has(code)) continue;
        latest.set(code,{title:code,value:x.value,detail:x.date,layer:'population'});
      }
      return {snapshots:[...latest.values()]};
    },'World Bank','delayed')
  ];
  for (const asset of ['ETH','SOL','XRP','ADA']) catalog.push(pair('coin-'+asset.toLowerCase(),'Coinbase · '+asset,90,coinbase(asset),'Coinbase','delayed'));
  for (const symbol of ['GBP','CHF','JPY','CNY','CZK','NOK']) catalog.push(pair('nbp-'+symbol.toLowerCase(),'NBP · '+symbol,120,nbp(symbol),'NBP','delayed'));
  for (const [code,name] of Object.entries({
    DJIA:'Dow Jones',VIXCLS:'VIX',NIKKEI225:'Nikkei 225',DCOILWTICO:'WTI USD',DHHNGSP:'Gaz Henry Hub USD',
    DEXJPUS:'USD/JPY',DEXCHUS:'USD/CNY',DGS10:'USA · Obligacje 10Y',DFF:'USA · Fed Funds',UNRATE:'USA · Bezrobocie',
    CPIAUCSL:'USA · CPI',PCOPPUSDM:'Miedź USD/t',PWHEAMTUSDM:'Pszenica USD/t',DCOILBRENTEU:'Ropa Brent · USD/bbl (EIA)',
    IPG2211A2N:'USA · Produkcja energii elektrycznej'
  })) if(code!=='DCOILBRENTEU') catalog.push(pair('f-'+code.toLowerCase(),'FRED · '+name,240,fred(code,name),'FRED','delayed'));
  for(const index of freight)catalog.push({...pair('f-'+index.id.toLowerCase(),'FRED · '+index.symbol,1440,
    freightSource(value,index),'FRED','delayed'),daily:true});
  if (process.env.GP_FIRMS_KEY) catalog.push(pair('firms','NASA FIRMS · VIIRS',60,()=>firms(value),'NASA FIRMS'));
  return catalog;
}

const num=x=>x==null||x===''?undefined:Number(x);
function shapePoint(geometry) {
  if (!geometry) return {};
  if (geometry.type==='Point') return {lon:geometry.coordinates[0],lat:geometry.coordinates[1],accuracy:'Punkt alertu NOAA'};
  return {};
}
const snapshotTypes=[
  ['temp','temperature_2m','°C'],['rain','precipitation','mm'],['windfield','wind_speed_10m','km/h'],
  ['cloud','cloud_cover','%'],['pressure','surface_pressure','hPa'],['pm25','pm2_5','µg/m³']
];
async function weatherMap(value,quality) {
  const fields=snapshotTypes.filter(t=>(t[0]==='pm25')===quality);
  if (!weatherPoints.length) throw new Error('Brak punktów referencyjnych pogody');
  const lat=weatherPoints.map(x=>x.geometry.coordinates[1]),lon=weatherPoints.map(x=>x.geometry.coordinates[0]);
  const path=quality?'air-quality-api.open-meteo.com/v1/air-quality':'api.open-meteo.com/v1/forecast';
  const data=await value('https://'+path+'?latitude='+lat+'&longitude='+lon+'&timeformat=unixtime&current='+fields.map(x=>x[1]).join(','))();
  return {snapshots:data.flatMap(({current},i)=>fields.flatMap(([layer,key,unit])=>Number.isFinite(current[key])?[{
    layer,title:weatherPoints[i].properties.name,country:weatherPoints[i].properties.country,lat:lat[i],lon:lon[i],ts:current.time*1000,
    value:current[key],detail:unit+' · próbka modelu dla miasta',url:'https://open-meteo.com/'
  }]:[]))};
}
const hubs=[['Londyn',51.47,-0.45],['Frankfurt',50.03,8.57],['Nowy Jork',40.64,-73.78],['Los Angeles',33.94,-118.4],['Singapur',1.36,103.99],['Tokio',35.55,139.78]];
const commercial=/^(?:BAW|EZY|RYR|DLH|AFR|KLM|UAL|AAL|DAL|SWA|JBU|FFT|SIA|ANA|JAL|QFA|CPA|UAE|QTR|ETD|THY|WZZ|LOT)\d[A-Z0-9 ]*$/;
async function airDensity(value) {
  const hub=hubs[Math.floor(Date.now()/300_000)%hubs.length], [name,lat,lon]=hub;
  const data=await value('https://api.adsb.lol/v2/lat/'+lat+'/lon/'+lon+'/dist/75')();
  const buckets=new Map();
  for (const x of data.ac) {
    if (!commercial.test(x.flight?.trim()||'')||x.alt_baro==='ground'||!Number.isFinite(x.lat)||!Number.isFinite(x.lon)||(x.dbFlags&1)) continue;
    const center=[Math.floor(x.lat*2)/2+.25,Math.floor(x.lon*2)/2+.25].join(',');
    buckets.set(center,(buckets.get(center)||0)+1);
  }
  return {snapshots:[...buckets].map(([point,n])=>{
    const [lat,lon]=point.split(',').map(Number);
    return {layer:'flightdensity',title:name,lat,lon,value:n,detail:'Loty wybranych linii cywilnych · obserwacja ADS-B w siatce 0,5°',
      url:'https://www.adsb.lol/',merge:true,expires:45*60_000};
  })};
}
async function firms(value) {
  const csv=await value('https://firms.modaps.eosdis.nasa.gov/api/area/csv/'+encodeURIComponent(process.env.GP_FIRMS_KEY)+'/VIIRS_NOAA20_NRT/world/1','text')();
  const [header,...lines]=csv.trim().split(/\r?\n/),cols=header.split(',');
  if (!cols.includes('latitude')||!cols.includes('frp')) throw new Error('Nieprawidłowa odpowiedź NASA FIRMS');
  const cells=new Map();
  for (const line of lines) {
    const row=Object.fromEntries(line.split(',').map((x,i)=>[cols[i],x]));
    if (row.confidence!=='h'&&row.confidence!=='n') continue;
    const time=row.acq_time?.padStart(4,'0'),ts=Date.parse(row.acq_date+'T'+time?.slice(0,2)+':'+time?.slice(2)+'Z');
    const key=[Math.round(Number(row.latitude)*10),Math.round(Number(row.longitude)*10),Math.floor(ts/(6*hour))].join(':');
    if (!cells.has(key)||Number(row.frp)>Number(cells.get(key).frp)) cells.set(key,{...row,ts});
  }
  return {events:[...cells.entries()].sort((a,b)=>Number(b[1].frp)-Number(a[1].frp)).slice(0,1800).map(([id,x])=>({
    id,title:'Detekcja termiczna VIIRS',ts:x.ts,cat:'fire',subcategory:'satellite',url:'https://firms.modaps.eosdis.nasa.gov/map/',
    lat:Number(x.latitude),lon:Number(x.longitude),accuracy:'Detekcja satelitarna NOAA-20 VIIRS (375 m)',detail:'FRP '+x.frp+' MW',verification:'signal'
  }))};
}

const chokeMeta=['portid','portname','lat','lon','ISO3','pageid'];
const chokeData=['date','portid','n_total'];
async function chokeRows(value) {
  const base='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/';
  const query=(service,params)=>value(base+service+'/FeatureServer/0/query?'+new URLSearchParams({f:'json',returnGeometry:'false',...params}))().then(portWatchPage);
  const latest=await query('Daily_Chokepoints_Data',{where:'1=1',outFields:'date',orderByFields:'date DESC',resultRecordCount:'1'});
  const chokes=await query('PortWatch_chokepoints_database',{where:'1=1',outFields:chokeMeta.join(',')});
  const date=latest.features?.[0]?.attributes?.date;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Brak daty tranzytów IMF PortWatch');
  const flows=await query('Daily_Chokepoints_Data',{where:"date = DATE '"+date+"'",outFields:chokeData.join(','),resultRecordCount:'500'});
  if(!chokes.features?.length||!flows.features?.length||chokes.exceededTransferLimit||flows.exceededTransferLimit)throw Error('Niekompletny zbiór IMF PortWatch');
  return {refs:chokes.features.map(x=>x.attributes),rows:flows.features.map(x=>x.attributes),date};
}
async function portWatch(value) {
  let exported=false;
  const {refs,rows,date}=await chokeRows(value).catch(error=>{
    exported=true;
    return hubFallback(value,'PortWatch_chokepoints_database','Daily_Chokepoints_Data',chokeMeta,chokeData,error);
  });
  const reports=Map.groupBy(rows,x=>x.portid);
  return {snapshots:refs.flatMap(x=>{
    const report=reports.get(x.portid)?.[0];
    if (!report||report.date!==date||reports.get(x.portid).length!==1||!Number.isFinite(report.n_total)||report.n_total<0) return [];
    return [{layer:'chokepoints',title:x.portname,lat:x.lat,lon:x.lon,country:iso3.get(x.ISO3),
      value:report.n_total,ts:Date.parse(report.date),
      detail:report.date+' · '+report.n_total+' przejść wg IMF PortWatch'+(exported?' · CSV Hub':''),
      url:'https://portwatch.imf.org/',expires:3*day}];
  })};
}


async function launches(value,upcoming) {
  const civil=new Set(['Communications','Earth Science','Human Exploration','Tourism','Astrophysics','Planetary Science','Resupply']);
  const data=await value('https://ll.thespacedevs.com/2.3.0/launches/'+(upcoming?'upcoming':'previous')+'/?limit=18')();
  const next=data.results.filter(x=>civil.has(x.mission?.type)&&!/military|NROL|classified|defence|defense|国防/i.test(x.name)).map(x=>({
    id:x.id,cat:'space',subcategory:'launch',title:x.name,ts:Date.parse(x.net),location:x.pad?.location?.name,
    url:'https://ll.thespacedevs.com/2.3.0/launches/'+x.id+'/',detail:x.status?.name,
    country:iso3.get(x.pad?.country?.alpha_3_code),lat:num(x.pad?.latitude),lon:num(x.pad?.longitude),accuracy:'Stanowisko startowe wg The Space Devs'
  }));
  if (!upcoming) return {events:next};
  return {snapshots:next.filter(x=>Number.isFinite(x.ts)).map(x=>({...x,layer:'space-next',value:Math.max(0,Math.round((x.ts-Date.now())/hour)),
    detail:'godz. od pobrania do przewidywanego startu · '+new Date(x.ts).toISOString().slice(0,16)+' UTC · '+x.detail}))};
}
