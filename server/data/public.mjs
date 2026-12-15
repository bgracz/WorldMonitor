import {portWatchPage,PortWatchError} from './portwatch.mjs';
import {key,node,themes} from '../knowledge/normalization.mjs';
export const day=86400000, iso=t=>new Date(t).toISOString().slice(0,10);
export function check(ok){if(!ok)throw Error('schema');}
export function num(v){
 if(v==null||v==='')return null;
 check(typeof v==='number'||typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v));
 check(Number.isFinite(+v));return +v;
}
export function point(job,date,label,value,unit,geo,dimensions={},quality='source',frequency='daily',extra={}){
 const ts=Date.parse(date);
 check(Number.isFinite(ts)&&iso(ts)===date&&unit&&label&&geo&&['annual','quarterly','monthly','weekly','daily'].includes(frequency));
 const d=new Date(ts);
 const end=frequency==='daily'?ts+day:frequency==='weekly'?ts+7*day:d.setUTCMonth(d.getUTCMonth()+({monthly:1,quarterly:3,annual:12})[frequency]);
 const id=key('dx',job.id,label,unit,geo,dimensions,frequency);
 const entity=node('ECONOMIC_INDICATOR',id,label+' · '+geo,{namespace:'dx:'+job.domain,country:/^[A-Z]{2}$/.test(geo)&&geo!=='EU'?geo:null,external:id,...extra});
 return {entity,metric:label,unit,source:job.source,domain:job.domain,geo,dimensions,frequency,quality,ts,end,value:num(value),
 currency:/\bUSD\b/.test(unit)?'USD':/\bEUR\b/.test(unit)?'EUR':null,url:job.url,detail:date+' · '+quality,themes:themes[job.domain]?[themes[job.domain]]:[]};
}
const euro=[
 ['prc_hicp_minr','HICP r/r','%',{unit:'RCH_A',coicop18:'TOTAL'}],
 ['prc_hicp_minr','HICP energia r/r','%',{unit:'RCH_A',coicop18:'NRG'}],
 ['prc_hicp_minr','HICP żywność i napoje bezalkoholowe r/r','%',{unit:'RCH_A',coicop18:'CP01'}],
 ['namq_10_gdp','PKB bieżący NSA','mln EUR',{unit:'CP_MEUR',s_adj:'NSA',na_item:'B1GQ'}],
 ['namq_10_gdp','PKB realny kw/kw SCA','%',{unit:'CLV_PCH_PRE',s_adj:'SCA',na_item:'B1GQ'}],
 ['sts_inpr_m','Produkcja przemysłowa SCA','2021=100',{unit:'I21',nace_r2:'B-D',indic_bt:'PRD',s_adj:'SCA'}],
 ['une_rt_m','Bezrobocie SA','%',{unit:'PC_ACT',s_adj:'SA',age:'TOTAL',sex:'T'}],
 ['sts_trtu_m','Sprzedaż detaliczna SCA','2021=100',{unit:'I21',nace_r2:'G47',indic_bt:'VOL_SLS',s_adj:'SCA'}],
 ['ei_etea_m','Saldo poza EA21 NSA','mln EUR',{unit:'MIO-EUR-NSA',stk_flow:'BAL_RT',indic:'ET-T',partner:'EXT_EA21'}],
 ['sts_inpp_m','Ceny producentów NSA','2021=100',{unit:'I21',nace_r2:'B-D',indic_bt:'PRC_PRR',s_adj:'NSA'}]
];
export function euroRows(j,d){
 const {filters,label,unit}=j,out=[];
 check(d.value&&Array.isArray(d.id)&&d.id.length===Object.keys(filters).length+2);
 const dims=d.id.map((k,i)=>{
  const codes=Object.entries(d.dimension[k].category.index).sort((a,b)=>a[1]-b[1]).map(([a])=>a);
  check(codes.length===d.size[i]&&(['geo','time'].includes(k)||codes.length===1&&codes[0]===filters[k]));return codes;
 });
 for(const [index,v] of Object.entries(d.value)){
  let n=+index;const row={};
  for(let i=dims.length-1;i>=0;i--){row[d.id[i]]=dims[i][n%dims[i].length];n=Math.floor(n/dims[i].length);}
  check(!n&&/^(EU27_2020|EA21|PL|DE|FR|IT|ES|CZ|NL)$/.test(row.geo));
  const month=row.time.replace(/Q([1-4])/,(_,q)=>String(3*q-2).padStart(2,'0'));
  out.push(point(j,month+'-01',label,v,unit,row.geo,filters,String(d.status?.[index]||'source').slice(0,12),filters.freq==='Q'?'quarterly':'monthly'));
 }
 return out;
}
export function fedRows(j,text){
 const [head,...rows]=text.trim().split(/\r?\n/).map(x=>x.split(','));
 check(head[0]==='Date'&&/^\d+\/1\/20\d\d$/.test(head.at(-1)));
 return rows.filter(x=>x.at(-1)!=='#N/A').map(x=>{
  check(x.length===head.length&&/^\d{1,2}-[A-Za-z]{3}-\d\d$/.test(x[0]));
  const t=Date.parse(x[0]+' UTC');check(Number.isFinite(t));
  return point(j,iso(t).slice(0,7)+'-01','GSCPI',x.at(-1),'σ','Global',{},'NY Fed','monthly');
 });
}
const fields={temperature_2m_mean:'°C',temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_sum:'mm',wind_speed_10m_max:'km/h',shortwave_radiation_sum:'MJ/m²'};
export function weatherRows(j,d){
 check(d.daily?.time?.length&&Object.keys(fields).every(k=>d.daily_units[k]===fields[k]&&d.daily[k].length===d.daily.time.length));
 return d.daily.time.flatMap((date,i)=>{
  const t=num(d.daily.temperature_2m_mean[i]);
  const emit=(k,v,u)=>point(j,date,k,v,u,j.city,{lat:j.lat,lon:j.lon,model:'ERA5',method:'UTC-18C-v1'},'reanalysis','daily',{lat:j.lat,lon:j.lon,country:j.country});
  return [...Object.entries(fields).map(([k,u])=>emit(k,d.daily[k][i],u)),...t===null?[]:[emit('HDD18',Math.max(0,18-t),'K·d'),emit('CDD18',Math.max(0,t-18),'K·d')]];
 });
}
const ports={port1114:'Rotterdam',port380:'Gdańsk',port381:'Gdynia',port1201:'Singapore',port1188:'Shanghai'};
const routes={chokepoint1:'Suez',chokepoint2:'Panama',chokepoint5:'Malakka',chokepoint6:'Ormuz'};
export function maritime(j,d,from,to){
 portWatchPage(d);
 if(d.exceededTransferLimit)throw new PortWatchError('PortWatch · niepełna strona ArcGIS');
 const seen=new Set();
 return d.features.flatMap(({attributes:r})=>{
  const id=JSON.stringify([r.portid,r.date]);
  if(!Object.hasOwn(j.places,r.portid)||typeof r.date!=='string'||
    from&&r.date<from||to&&r.date>to||seen.has(id)||!j.keys.every(k=>Object.hasOwn(r,k)))
   throw new PortWatchError('PortWatch · niespójny identyfikator, okres lub miara');
  seen.add(id);
  return j.keys.map(k=>point(j,r.date,k,r[k],['import','export'].includes(k)?'t':j.route?'tranzyty':'zawinięcia',
    j.places[r.portid],{portid:r.portid},'IMF estimate'));
 });
}
export const fiscalFields={
 debt_held_public_amt:'Dług federalny USA w rękach inwestorów',
 tot_pub_debt_out_amt:'Dług federalny USA ogółem'
};
export const fiscalJob={
 source:'US Treasury Fiscal Data',id:'treasury-debt-to-penny',domain:'economy',flag:'GP_TREASURY_DEBT',
 chunk:90,hours:24,cap:2,url:'https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/debt-to-the-penny',
 request:(from,to)=>['https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?'+
  new URLSearchParams({filter:'record_date:gte:'+from+',record_date:lte:'+to,sort:'record_date',
   fields:'record_date,'+Object.keys(fiscalFields).join(','),'page[size]':'100'})],
 parse:treasuryRows
};
export function treasuryRows(job,body,from,to){
 const {data,meta}=body??{};
 check(Array.isArray(data)&&data.length>0&&data.length<=90&&meta?.['total-pages']===1&&meta['total-count']===data.length&&
  meta['dataTypes']?.record_date==='DATE'&&Object.keys(fiscalFields).every(f=>meta['dataTypes']?.[f]==='CURRENCY'));
 const dates=new Set();
 return data.flatMap(row=>{
  check(typeof row.record_date==='string'&&row.record_date>=from&&row.record_date<=to&&!dates.has(row.record_date));
  dates.add(row.record_date);
  const amounts=Object.entries(fiscalFields).map(([field,label])=>{
   check(typeof row[field]==='string'&&/^\d{1,15}\.\d{2}$/.test(row[field]));
   return point(job,row.record_date,label,row[field],'USD','US',{field,valuation:'nominal'},'official');
  });
  check(amounts[1].value>=amounts[0].value);
  return amounts;
 });
}
export function publicJobs(){
 const jobs=euro.map(([code,label,unit,params])=>{
  const filters={freq:code.startsWith('namq')?'Q':'M',...params};
  const query=new URLSearchParams({...filters,lastTimePeriod:filters.freq==='Q'?9:25});
  for(const geo of 'PL DE FR IT ES CZ NL EU27_2020 EA21'.split(' '))query.append('geo',geo);
  const url='https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/'+code+'?'+query;
  return {source:'Eurostat',id:code+'-'+Object.values(filters).join('-'),label,unit,filters,domain:'economy',url,request:()=>[url],parse:euroRows};
 });
 const csv='https://www.newyorkfed.org/medialibrary/research/interactives/data/gscpi/gscpi_interactive_data.csv';
 jobs.push({source:'NY Fed',id:'gscpi',domain:'trade',url:csv,request:()=>[csv],format:'text',parse:fedRows});
 for(const [city,country,lat,lon] of [['Warszawa','PL',52.23,21.01],['Gdańsk','PL',54.35,18.65],['Rotterdam','NL',51.92,4.48],['Essen','DE',51.46,7.01],['Houston','US',29.76,-95.37],['Shanghai','CN',31.23,121.47]]){
  jobs.push({source:'Open-Meteo',id:'era5-'+country+lat,domain:'climate',city,country,lat,lon,lag:7,chunk:30,url:'https://open-meteo.com/en/docs/historical-weather-api',
   request:(start_date,end_date)=>['https://archive-api.open-meteo.com/v1/archive?'+new URLSearchParams({latitude:lat,longitude:lon,daily:Object.keys(fields).join(','),models:'era5',start_date,end_date})],parse:weatherRows});
 }
 for(const route of [false,true]){
  const places=route?routes:ports,keys=route?['n_total','n_container','n_tanker']:['portcalls','portcalls_container','portcalls_tanker','portcalls_dry_bulk','import','export'];
  const service='Daily_'+(route?'Chokepoints':'Ports')+'_Data';
  jobs.push({source:'IMF PortWatch',domain:'shipping',id:service,route,keys,places,hours:3,chunk:10,lag:1,url:'https://portwatch.imf.org/',
   request:(a,b)=>['https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/'+service+'/FeatureServer/0/query?'+new URLSearchParams({
    where:"date >= '"+a+"' AND date <= '"+b+"' AND portid IN ('"+Object.keys(places).join("','")+"')",returnGeometry:false,f:'json',outFields:'portid,date,'+keys.join(',')})],parse:maritime});
 }
 return [...jobs,fiscalJob];
}
