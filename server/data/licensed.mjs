import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {check,num,point,iso,day} from './public.mjs';

const petroleum=[
 ['WCESTUS1','Ropa komercyjna','MBBL'],['W_EPC0_SAX_YCUOK_MBBL','Cushing','MBBL'],['WCSSTUS1','SPR','MBBL'],
 ['WCRFPUS2','Produkcja ropy','MBBL/D'],['WCRIMUS2','Import ropy','MBBL/D'],['WCREXUS2','Eksport ropy','MBBL/D'],
 ['WGTSTUS1','Benzyna','MBBL'],['WDISTUS1','Destylaty','MBBL'],['WPULEUS3','Wykorzystanie rafinerii','%'],
 ['WGFUPUS2','Benzyna dostarczona','MBBL/D']
];
export function eia(j,d){
 const rows=d.response?.data;check(Array.isArray(rows)&&!d.response.warning);
 return rows.map(r=>{
  const [code,label,u]=j.series.find(([code])=>code===r.series||code===r.seriesId)||[];
  const units={'THOUSAND BARRELS':'MBBL','THOUSAND BARRELS PER DAY':'MBBL/D','PERCENT':'%','BILLION CUBIC FEET':'BCF','MILLION CUBIC FEET':'MMCF'};
  const actual=r.units?.toUpperCase();
  check(code&&(units[actual]||actual)===u&&r.period.length===(j.month?7:10));
  const date=j.month?r.period+'-01':iso(Date.parse(r.period)-6*day);
  check(j.month||iso(Date.parse(r.period))===r.period);
  return point(j,date,label,r.value,u,'US',{code,route:j.route},'source',j.month?'monthly':'weekly');
 });
}
const gas={
 agsi:{full:'%',gasInStorage:'TWh',workingGasVolume:'TWh',injection:'GWh/day',withdrawal:'GWh/day'},
 alsi:{dtsc:{lng:'10³ m³',energy:'GWh'},lngInventory:{lng:'10³ m³',energy:'GWh'},sendOut:{gas:'10⁶ m³/d',energy:'GWh/d'},dtmi:{lng:'10³ m³/d',energy:'GWh/d'},dtrs:{gas:'10⁶ m³/d',energy:'GWh/d'},code:null}
};
export function gie(j,d){
 check(Array.isArray(d.data)&&!(+d.last_page>1));
 return d.data.flatMap(r=>{
  check(r.gasDayStart&&(!r.code||j.geo==='EU'||r.code.toUpperCase()===j.geo));
  const emit=(k,v,u)=>point(j,r.gasDayStart,j.site.toUpperCase()+' '+k,v==='-'?null:v,u,j.geo,{site:j.site},String(r.status??'unknown').slice(0,20)+' · '+String(r.info??'').slice(0,32));
  const out=[];
  for(const [k,u] of Object.entries(gas[j.site])){
   if(!u||r[k]==null)continue;
   if(typeof u==='string')out.push(emit(k,r[k],u));
   else for(const [f,unit] of Object.entries(u))if(r[k][f]!=null)out.push(emit(k+'.'+f,r[k][f],unit));
  }
  check(out.length);return out;
 });
}
const geoCodes={USA:842,China:156,Polska:616,Niemcy:276,Francja:250,UK:826,Japonia:392,Korea:410,Indie:699};
const products=['2709','271111','271121','27','2701','72','74','10','8541','8542','87','84'];
const tradePartners=j=>[0,j.partner];
export const tradeRecordLimit=500;
export function tradePeriods(j,from,to){
 const periods=[];
 const month=new Date(from);
 month.setUTCDate(1);
 if(j.year)month.setUTCMonth(0);
 for(;month<=new Date(to);month.setUTCMonth(month.getUTCMonth()+(j.year?12:1))) {
  periods.push(iso(+month).slice(0,j.year?4:7).replace('-',''));
 }
 return periods;
}
export class ComtradeError extends Error {}
const unitAliases=new Map([[2,['m2','m²']],[3,['1000 kwh']],[4,['m']],[5,['u']],[6,['pair']],[7,['l']],[9,['1000 u']],[10,['pack']],[11,['doz']],[12,['m3','m³']],[13,['carat','carats']]]);
function tradeDate(period,annual){
 if(!(annual?/^20\d{2}$/:/^20\d{2}(0[1-9]|1[0-2])$/).test(period))return null;
 return period.slice(0,4)+'-'+(annual?'01':period.slice(4))+'-01';
}
export function trade(j,d,from,to){
 if(!d||!Array.isArray(d.data))throw new ComtradeError('Comtrade · brak tablicy danych');
 if(d.error!==null&&d.error!==''&&d.error!==undefined)throw new ComtradeError('Comtrade · API zgłosiło błąd w treści');
 if(d.truncated===true||d.hasMore===true||d.nextLink||d.data.length>=tradeRecordLimit)
  throw new ComtradeError('Comtrade · odpowiedź ucięta lub limit 500 rekordów');
 if(!Number.isSafeInteger(d.count)||d.count!==d.data.length)
  throw new ComtradeError('Comtrade · licznik odpowiedzi niezgodny z liczbą rekordów');
 const periods=new Set(tradePeriods(j,from,to));
 const rejected=new Map();
 const excluded=new Map();
 const record=(map,key)=>map.set(key,(map.get(key)||0)+1);
 const records=new Map();
 const conflicts=new Set();
 const read=j.year?'A':'M';
 for(const r of d.data){
  if(!r||typeof r!=='object'){
   record(rejected,'błędny rekord');continue;
  }
  const period=String(r.period);
  const date=tradeDate(period,j.year);
  if(!date||!periods.has(period)){
   record(rejected,'okres poza zakresem');continue;
  }
  if(r.typeCode!=='C'||r.freqCode!==read||r.reporterCode!==j.reporter||!tradePartners(j).includes(r.partnerCode)||
    r.partner2Code!==0||r.customsCode!=='C00'||r.motCode!==0||r.mosCode!=='0'||!['M','X'].includes(r.flowCode)||!products.includes(r.cmdCode)){
   record(rejected,'wymiary poza zakresem');continue;
  }
  if(!/^H[0-6]$/.test(r.classificationCode)||r.classificationSearchCode!=='HS'||typeof r.isOriginalClassification!=='boolean'){
   record(rejected,'nieznana klasyfikacja HS');continue;
  }
  if(!r.isOriginalClassification){
   record(excluded,'konwersja HS');continue;
  }
  if(typeof r.isReported!=='boolean'||typeof r.isAggregate!=='boolean'){
   record(rejected,'brak flag pochodzenia');continue;
  }
  if(!r.isReported&&!r.isAggregate){
   record(excluded,'brak pochodzenia u reportera');continue;
  }
  const dim={reporter:j.reporter,partner:r.partnerCode,flow:r.flowCode,hs:r.classificationCode,code:r.cmdCode};
  const label=r.flowCode+' '+r.classificationCode+' '+r.cmdCode+' → partner '+r.partnerCode;
  const quality=r.isAggregate?'agregat UN Comtrade':'reported';
  const frequency=j.year?'annual':'monthly';
  const add=(value,unit,status)=>{
   const x=point(j,date,label,value,unit,j.name,dim,status,frequency);
   const id=x.entity.id+':'+x.ts;
   if(conflicts.has(id))return;
   const earlier=records.get(id);
   if(earlier&&(earlier.value!==x.value||earlier.quality!==x.quality)){
    conflicts.add(id);records.delete(id);record(rejected,'sprzeczny duplikat');return;
   }
   records.set(id,x);
  };
  const measure=(value,unit,estimate,omitZero=false)=>{
   if(value===null||value===undefined||omitZero&&value===0)return;
   if(!Number.isFinite(value)||value<0||typeof estimate!=='boolean'){
    record(rejected,'niepoprawna wartość lub flaga miary');return;
   }
   add(value,unit,estimate?(r.isAggregate?'agregat UN Comtrade · estimate':'estimate'):quality);
  };
  measure(r.primaryValue,'USD',false);
  // A zero mass or quantity can be a placeholder even for non-zero trade.
  measure(r.netWgt,'kg',r.isNetWgtEstimated,true);
  if(r.qty>0&&r.qtyUnitCode!==8&&r.qtyUnitCode!==-1){
   const abbr=typeof r.qtyUnitAbbr==='string'?r.qtyUnitAbbr.toLowerCase():null;
   const units=unitAliases.get(r.qtyUnitCode);
   if(!units?.includes(abbr))record(excluded,'ilość bez potwierdzonej jednostki');
   else measure(r.qty,units[0],r.isQtyEstimated,true);
  }
 }
 const describe=counts=>[...counts].map(([reason,n])=>reason+' '+n).join(', ');
 return {
  rows:[...records.values()],
  partial:rejected.size?'Comtrade · część odrzucona ('+describe(rejected)+')':null,
  note:[excluded.size?'Pominięto '+describe(excluded):'',...d.data.length?[]:['Brak rekordów w odpowiedzi']].filter(Boolean).join(' · ')||null
 };
}
const zones={PL:'10YPL-AREA-----S',DE_LU:'10Y1001A1001A82H',FR:'10YFR-RTE------C',CZ:'10YCZ-CEPS-----N',ES:'10YES-REE------0',NL:'10YNL----------L'};
const array=x=>Array.isArray(x)?x:x?[x]:[];
export function power(j,xml,a,b){
 check(xml.length<=2000000&&!/<!DOCTYPE|<!ENTITY/i.test(xml)&&XMLValidator.validate(xml)===true);
 const doc=Object.values(new XMLParser({processEntities:false,ignoreDeclaration:true,removeNSPrefix:true,parseTagValue:false}).parse(xml))[0];
 check(doc.type===j.type&&doc.TimeSeries);
 const price=j.type==='A44',gen=j.type==='A75',buckets=new Map();
 for(const series of array(doc.TimeSeries)){
  if(gen&&series['inBiddingZone_Domain.mRID'])continue;
  check(price?series['currency_Unit.name']==='EUR'&&series['price_Measure_Unit.name']==='MWH':series['quantity_Measure_Unit.name']==='MAW');
  const label=gen?series.MktPSRType?.psrType:j.type;check(label&&(!gen||/^B[0-9]{2}$/.test(label))&&(!series.curveType||['A01','A03'].includes(series.curveType)));
  for(const p of array(series.Period)){
   const mins=Number(/^PT(15|30|60)M$/.exec(p.resolution)?.[1]);check(mins);
   const from=Date.parse(p.timeInterval.start),end=Date.parse(p.timeInterval.end);
   const points=array(p.Point);
   check(points.length&&+points[0].position===1);
   points.forEach((v,i)=>{
    const value=num(v[price?'price.amount':'quantity']),t=from+(+v.position-1)*mins*60000;
    const stop=series.curveType==='A03'?(points[i+1]?from+(+points[i+1].position-1)*mins*60000:end):t+mins*60000;
    check(value!==null&&stop>t&&stop<=end&&stop-t<=day*2);
    for(let ms=t;ms<stop;ms+=900000){
     const date=iso(ms);if(date<a||date>b)continue;
     if(!buckets.has(date))buckets.set(date,new Map());
     const by=buckets.get(date);
     if(!by.has(label))by.set(label,new Map());
     check(!by.get(label).has(ms));by.get(label).set(ms,value);
    }
   });
  }
 }
 const out=[];
 for(const [date,by] of buckets){
  let total=0,renew=0;
  const emit=(k,v,u)=>out.push(point(j,date,k,v,u,j.zone,{eic:zones[j.zone],to:zones[j.to]||null,day:'UTC'},'reported'));
  for(const [k,slots] of by){
   check(slots.size===96);
   const sum=[...slots.values()].reduce((s,v)=>s+v,0)/4;
   total+=sum;if(/^B(01|09|11|12|13|15|16|18|19)$/.test(k))renew+=sum;
   emit(price?'Day-ahead':gen?'Produkcja '+k:j.to?'Przepływ do '+j.to:'Zużycie',price?sum/24:sum,price?'EUR/MWh':'MWh');
  }
  if(gen&&total>0){emit('Produkcja raportowana',total,'MWh');emit('OZE w raportowanej produkcji bez pompowych',100*renew/total,'%');}
 }
 return out;
}
export function privateJobs(){
 const jobs=[];
 for(const [route,series,month] of [
  ['petroleum/stoc/wstk',petroleum.filter(x=>x[2]==='MBBL')],['petroleum/sum/sndw',petroleum.filter(x=>x[2]!=='MBBL')],
  ['natural-gas/stor/wkly',[['NW2_EPG0_SWO_R48_BCF','Gaz w magazynach','BCF']]],
  ['natural-gas/prod/sum',[['N9050US2','Produkcja gazu','MMCF']],true],['natural-gas/move/expc',[['N9133US2','Eksport LNG','MMCF']],true]
 ])jobs.push({source:'EIA',key:'GP_EIA_API_KEY',id:route,route,series,month,hours:6,domain:'energy',url:'https://www.eia.gov/opendata/',parse:eia,
 request:(a,b,key)=>{
  const p=new URLSearchParams({frequency:month?'monthly':'weekly','data[0]':'value',start:month?a.slice(0,7):a,api_key:key});
  series.forEach(([s])=>p.append('facets[series][]',s));return ['https://api.eia.gov/v2/'+route+'/data/?'+p];
 }});
 for(const site of ['agsi','alsi'])for(const geo of ['EU','PL','DE','FR','IT','NL']){
  const url='https://'+site+'.gie.eu/';
  jobs.push({id:site+geo,source:'GIE '+site.toUpperCase(),site,geo,key:'GP_GIE_API_KEY',domain:'energy',url,chunk:15,lag:2,hours:6,parse:gie,
   request:(from,to,key)=>[url+'api?'+new URLSearchParams({...(geo==='EU'?{type:'eu'}:{country:geo}),from,to,size:100}),{'x-key':key}]});
 }
 for(const [name,reporter] of Object.entries(geoCodes))for(const year of [false,true]){
  const partner=reporter===156?842:156;
  jobs.push({id:'HS'+reporter+(year?'A':'M'),source:'UN Comtrade',key:'GP_COMTRADE_API_KEY',year,reporter,name,partner,domain:'trade',url:'https://comtrade.un.org/',parse:trade,
   chunk:year?undefined:120,lag:year?0:45,request:(a,b,key)=>{
    const periods=tradePeriods({year},a,b);
    return ['https://comtradeapi.un.org/data/v1/get/C/'+(year?'A':'M')+'/HS?'+new URLSearchParams({
     period:periods.join(','),reporterCode:reporter,partnerCode:'0,'+partner,partner2Code:'0',cmdCode:products.join(','),
     flowCode:'M,X',customsCode:'C00',motCode:0,maxRecords:tradeRecordLimit,includeDesc:true
    }),{'Ocp-Apim-Subscription-Key':key}];
   }});
 }
 for(const zone of Object.keys(zones))for(const type of ['A65','A75','A44','A11']){
  const to=type==='A11'?({PL:'CZ',CZ:'PL',NL:'DE_LU',DE_LU:'NL',FR:'ES',ES:'FR'})[zone]:null;
  jobs.push({id:type+zone,source:'ENTSO-E',key:'GP_ENTSOE_API_TOKEN',type,zone,to,url:'https://transparency.entsoe.eu/',hours:1,domain:'energy',chunk:3,lag:1,format:'text',parse:power,
   request:(a,b,key)=>['https://web-api.tp.entsoe.eu/api?'+new URLSearchParams({securityToken:key,documentType:type,
    ...type==='A44'||to?{out_Domain:zones[zone],in_Domain:zones[to||zone]}:{outBiddingZone_Domain:zones[zone],processType:'A16'},
    periodStart:a.replaceAll('-','')+'0000',periodEnd:iso(Date.parse(b)+day).replaceAll('-','')+'0000'})]});
 }
 return jobs;
}

// WPSR provides a small keyless current release. Reject schema drift, four-week averages and suppressed data.
export function wpsr(j,text){
 const [head,...lines]=text.trim().split(/\r?\n/);
 check(head==='Release_Date,Date,Description,Sourcekey,Frequency,Value,Units,Suppression_Flag');
 const out=[];
 for(const line of lines){
  const m=/^(\d{4}-\d\d-\d\d),(\d{4}-\d\d-\d\d),(?:"(?:[^"]|"")*"|[^,]*),([\w]+),Weekly,([^,]+),([^,]+),\s*$/.exec(line);
  if(!m)continue;
  const [code,label,u]=petroleum.find(x=>x[0]===m[3])||[];
  if(!code)continue;
  check(m[5]===({MBBL:'thousand barrels','MBBL/D':'thousand barrels per day','%':'percent'})[u]&&iso(Date.parse(m[2]))===m[2]&&iso(Date.parse(m[1]))===m[1]&&m[1]>=m[2]);
  const x=point(j,iso(Date.parse(m[2])-6*day),label,m[4],u,'US',{code},'source','weekly');
  x.published=Date.parse(m[1]);
  x.publicationPrecision='day';
  x.detail+=' · koniec tygodnia '+m[2]+' · publikacja '+m[1];
  out.push(x);
 }
 check(out.length);return out;
}
export const files=['psw02.2'].map(id=>{
 const url='https://ir.eia.gov/wpsr/'+id+'.csv';
 return {id,url,source:'EIA WPSR',domain:'energy',hours:6,format:'text',request:()=>[url],parse:wpsr};
});
