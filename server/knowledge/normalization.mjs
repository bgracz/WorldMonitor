import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DAY } from './storage.mjs';

export const clean=(value,max=220)=>String(value??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,max);
export const normalize=value=>clean(value,1200).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ł/g,'l').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const key=(prefix,...parts)=>prefix+':'+createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
export function link(value) {
  try {
    const url=new URL(value);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
    url.hash='';
    for(const param of [...url.searchParams.keys()])if(/^utm_|^(fbclid|gclid)$/i.test(param))url.searchParams.delete(param);
    return url.href.length<=700?url.href:null;
  }catch{return null;}
}
export const stamp=value=>Number.isSafeInteger(value)&&value>=0&&value<=8.64e15?value:null;
const referenceUrl='https://www.iso.org/iso-3166-country-codes.html';
const ref=JSON.parse(readFileSync(new URL('../../reference/countries.json',import.meta.url)));
const aliases={US:['USA','United States','United States of America','Stany Zjednoczone'],GB:['UK','United Kingdom','Wielka Brytania'],
  PL:['Polska','Poland'],DE:['Niemcy','Germany'],UA:['Ukraina','Ukraine'],CN:['Chiny','China'],RU:['Rosja','Russia']};
export const countries=new Map(ref.map(row=>[row.code,row]));
export const node=(type,id,name,extra={})=>({id,type,name:clean(name,160),confidence:100,aliases:[],...extra});
export function country(code) {
  const x=countries.get(code);
  return x&&node('COUNTRY','country:'+code,x.name,{country:code,region:x.region,namespace:'ISO-3166-1',external:code,
    aliases:[code,x.code3,...(aliases[code]||[])],url:referenceUrl});
}
export function identify(label,type,code) {
  if(type!=='COUNTRY')return {status:'unresolved'};
  if(code)return country(code)?{status:'resolved',entity:country(code)}:{status:'unresolved'};
  const n=normalize(label);
  if(['georgia','congo','kongo','korea'].includes(n))return {status:'ambiguous'};
  const matching=ref.filter(row=>[row.code,row.code3,row.name,...(aliases[row.code]||[])].some(a=>normalize(a)===n));
  return matching.length===1?{status:'resolved',entity:country(matching[0].code)}:{status:matching.length?'ambiguous':'unresolved'};
}

export const themes={
  energy:node('SECTOR','sector:energy','Energetyka'),
  shipping:node('SECTOR','sector:shipping','Transport morski'),
  trade:node('TOPIC','topic:trade','Handel międzynarodowy'),
  sanctions:node('TOPIC','topic:sanctions','Sankcje międzynarodowe'),
  crude:node('COMMODITY','commodity:crude','Ropa naftowa',{aliases:['crude oil','ropa naftowa']}),
  aviation:node('SECTOR','sector:aviation','Lotnictwo cywilne'),
  climate:node('TOPIC','topic:climate','Pogoda i środowisko'),
  connectivity:node('TOPIC','topic:internet-outages','Dostępność internetu'),
  goods:node('TOPIC','topic:tankers','Zawinięcia tankowców'),
};
const orgs=[
  ['ec','Komisja Europejska',['european commission','komisja europejska']],
  ['ecb','Europejski Bank Centralny',['european central bank','europejski bank centralny']],
  ['imf','Międzynarodowy Fundusz Walutowy',['international monetary fund','miedzynarodowy fundusz walutowy']],
  ['wto','Światowa Organizacja Handlu',['world trade organization','swiatowa organizacja handlu']],
  ['opec','OPEC',['opec','organization of the petroleum exporting countries']],
  ['iea','Międzynarodowa Agencja Energetyczna',['international energy agency','miedzynarodowa agencja energetyczna']],
];
export function tradeTopic(value) {
  const title=normalize(value);
  const external=/\b(trade policy|trade agreement|trade deals?|trade balance|imports?|exports?|cla importowe|handel miedzynarodowy)\b/;
  if(external.test(title))return true;
  if(/\b(kwh|mwh|electricity rates?|feed in tariff|solar tariff|power tariff)\b/.test(title))return false;
  return /\b(tariffs?|cla|clo)\b/.test(title)&&/\b(g20|customs|trade|customs duties|duties|retaliation|retaliatory|border tax|importow\w*)\b/.test(title);
}
const markers=[
  [themes.crude,/\b(crude oil|ropa naftowa|ropy naftowej|brent crude|wti crude|oil prices?)\b/],
  [themes.energy,/\b(energy prices?|electricity|gas supplies|energetyk\w*|dostaw\w* gazu)\b/],
  [themes.shipping,/\b(shipping|maritime transport|sea freight|port calls?|transport morski|zeglug\w*)\b/],
  [themes.trade,{test:tradeTopic}],
  [themes.sanctions,/\b(sanctions?|embargo|sankcj\w*)\b/],
  [themes.goods,/\b(oil tankers?|tanker traffic|tankowc\w*)\b/],
  [themes.connectivity,/\b(internet outages?|internet shutdowns?|internet disruptions?|awaria internetu)\b/],
  ...orgs.map(([id,name,labels])=>[node('ORGANIZATION','org:'+id,name,{aliases:labels,confidence:95}),
    new RegExp('\\b(?:'+labels.join('|')+')\\b')]),
];
const approved=new Set(['world','geopolitics','geo','politics','conflict','security','energy','economy','finance','transport','maritime','trade','poland','europe','cyber']);
export function mentions(row) {
  const text=normalize(row.title);
  if(!approved.has(row.cat))return [];
  return markers.filter(([,pattern])=>pattern.test(text)).slice(0,4).map(([entity])=>entity);
}
export function reg(name) {
  return name?node('REGION',key('region',normalize(name)),name,{namespace:'gp-reference',external:name}):null;
}
const instruments={
  SP500:['S&P 500','index','index-point','daily'],NASDAQCOM:['Nasdaq Composite','index','index-point','daily'],
  DJIA:['Dow Jones','index','index-point','daily'],VIXCLS:['VIX','volatility-index','index-point','daily'],
  NIKKEI225:['Nikkei 225','index','index-point','daily'],
  DCOILBRENTEU:['Brent USD','spot-price','USD/bbl','daily',themes.crude],
  DCOILWTICO:['WTI USD','spot-price','USD/bbl','daily',themes.crude],
  DHHNGSP:['Gaz Henry Hub USD','spot-price','USD/MMBtu','daily',themes.energy],
  DEXJPUS:['USD/JPY','fx-fixing','JPY/USD','daily'],DEXCHUS:['USD/CNY','fx-fixing','CNY/USD','daily'],
  DGS10:['USA · Obligacje 10Y','yield','percent','daily'],DFF:['USA · Fed Funds','rate','percent','daily'],
  UNRATE:['USA · Bezrobocie','unemployment-rate','percent','monthly'],CPIAUCSL:['USA · CPI','price-index','index-point','monthly'],
  PCOPPUSDM:['Miedź USD/t','reference-price','USD/t','monthly'],PWHEAMTUSDM:['Pszenica USD/t','reference-price','USD/t','monthly'],
  PCU483111483111:['USA · Ceny producentów frachtu oceanicznego','producer-price-index','index-point','monthly',themes.shipping],
  TSIFRGHT:['USA · Indeks usług transportu towarowego','freight-services-index','index-point','monthly',themes.shipping],
  IPG2211A2N:['USA · Produkcja energii elektrycznej','production-index','index-point','monthly',themes.energy]
};
const first={ 'fred-sp':'SP500','fred-nasdaq':'NASDAQCOM','fred-brent':'DCOILBRENTEU' };
export function instrument(source,symbol) {
  const series=first[source]||(/^f-[a-z0-9]+$/.test(source)?source.slice(2).toUpperCase():null);
  const x=instruments[series];
  if(x&&(x[0]===symbol||x[0].slice(0,40)===symbol)){
    const url='https://fred.stlouisfed.org/series/'+series;
    const entity=node(x[3]==='monthly'&&!x[1].endsWith('price')?'ECONOMIC_INDICATOR':'MARKET_INSTRUMENT',
      'fred:'+series,symbol,{namespace:'FRED',external:series,url,aliases:series==='DCOILBRENTEU'?['Brent spot','Brent']:series==='DCOILWTICO'?['WTI spot','WTI']:[]});
    return {entity,metric:x[1],unit:x[2],frequency:x[3],currency:x[2].includes('/')&&x[2].startsWith('USD/')?'USD':null,themes:x[4]?[x[4]]:[],url};
  }
  const codes=/^([A-Z]{3})\/([A-Z]{3})$/.exec(symbol);
  if(!codes)return null;
  const [,base,quote]=codes;
  let provider,metric,url;
  if(source==='nbp-'+base.toLowerCase()&&quote==='PLN') {
    provider='NBP';metric='fx-fixing';url='https://api.nbp.pl/api/exchangerates/rates/a/'+base.toLowerCase()+'/';
  } else if(source==='ecb'&&base==='EUR'){
    provider='ECB';metric='fx-fixing';url='https://www.ecb.europa.eu/stats/eurofxref/';
  } else if((source==='bitcoin'&&base==='BTC'||source==='coin-'+base.toLowerCase())&&quote==='USD'){
    provider='Coinbase';metric='daily-close';url='https://exchange.coinbase.com/trade/'+base+'-USD';
  } else return null;
  return {entity:node('MARKET_INSTRUMENT',provider.toLowerCase()+':'+base+'/'+quote,symbol,{namespace:provider,external:symbol,url}),
    metric,unit:quote+'/'+base,frequency:'daily',currency:quote,denomination:node('MARKET_INSTRUMENT','currency:'+quote,quote,
      {namespace:'ISO-4217',external:quote}),themes:[],url};
}
export function quote(row) {
  const def=instrument(row.source||'',row.symbol||''),ts=stamp(row.ts);
  if(!def||ts===null||!Number.isFinite(row.value))return null;
  const end=def.frequency==='monthly'?Date.UTC(new Date(ts).getUTCFullYear(),new Date(ts).getUTCMonth()+1,1):ts+DAY;
  const fetched=stamp(row.fetched);
  // NBP Table A defines EffectiveDate as the publication date. Midnight
  // represents the date label; availability remains bounded by capture.
  const dayPublication=def.entity.namespace==='NBP'&&ts%DAY===0&&fetched!==null&&ts<=fetched;
  return {...def,source:row.source,ts,end,value:row.value,fetched,quality:'source',
    ...(dayPublication?{published:ts,publicationPrecision:'day'}:{}),
    detail:row.symbol+' · '+row.value+' '+def.unit};
}

const measurements={
  'port-activity':['PORT','calls','port-call','daily',themes.shipping],
  chokepoints:['TRANSPORT_ROUTE','transits','vessel-transit','daily',themes.shipping],
  'ais-area-sample':['LOCATION','sampled-ais-vessels','vessel','snapshot',themes.shipping],
  flightdensity:['LOCATION','aircraft-in-cell','aircraft','snapshot',themes.aviation],
  pm25:['CITY','pm2.5','µg/m³','snapshot',themes.climate],
  temp:['CITY','temperature','°C','snapshot',themes.climate],
  population:['COUNTRY','population','person','annual',null],
};
export const snapshotLayers=Object.keys(measurements);
export function snapshot(row,fetched=null) {
  const x=measurements[row.layer];
  const annual=row.layer==='population'&&row.source==='wbworld'&&/^20[0-9]{2}$/.test(row.detail);
  const ts=annual?Date.UTC(Number(row.detail),0,1):stamp(row.ts);
  const url=link(row.url)||(annual?'https://data.worldbank.org/indicator/SP.POP.TOTL':null);
  if(row.layer==='population'&&!annual)return [];
  if(!x||ts===null||!Number.isFinite(row.value)||!url)return [];
  const [type,metric,unit,frequency,theme]=x;
  const iso=country(row.country||(annual?row.title:''));
  const id=type==='PORT'?/^https:\/\/portwatch\.imf\.org\/pages\/([\w-]+)$/.exec(url)?.[1]:row.key;
  const label=clean(row.title,140);
  if(!label||(!id&&type!=='COUNTRY')||type==='COUNTRY'&&!iso)return [];
  const entity=type==='COUNTRY'?iso:node(type,type==='PORT'?'port:'+id:key(type.toLowerCase(),row.source,row.layer,id),
    label,{country:iso?.country,region:iso?.region,namespace:row.source,external:row.layer+':'+id,confidence:type==='PORT'?98:86,url});
  const end=frequency==='daily'?ts+DAY:frequency==='annual'?Date.UTC(new Date(ts).getUTCFullYear()+1,0,1):ts;
  const data={entity,metric,unit,frequency,currency:null,source:row.source,ts,end,value:row.value,fetched:stamp(fetched),
    quality:['pm25','temp'].includes(row.layer)?'modelled':'source',url,detail:clean(row.detail)||label+' · '+row.value+' '+unit,themes:theme?[theme]:[]};
  const tankers=row.layer==='port-activity'&&/Tankowce\s+(\d+)(?!\d)/i.exec(row.detail||'');
  return tankers?[data,{...data,metric:'tanker-calls',value:Number(tankers[1]),themes:[themes.shipping,themes.goods]}]:[data];
}

const exactEventSources=new Set(['usgs']);
export function eventEvidence(row,now) {
  const url=link(row.url);
  if(!url)return null;
  const official=row.verification==='official';
  const eventAt=exactEventSources.has(row.source)?stamp(row.ts):null;
  const published=stamp(row.published);
  return {source:row.source,origin:official?row.source:'media-origin-undetermined',url,title:clean(row.title,160),
    excerpt:clean(row.detail||row.summary),kind:official?'official':'media',quality:official?84:52,
    eventAt,published,fetched:stamp(row.fetched),available:stamp(row.fetched),indexed:now,
    precision:eventAt?'event':published?'published':'fetched',
    identity:row.key};
}

export function structuredEvent(row) {
  if(row.source!=='usgs'||row.cat!=='earthquake')return null;
  const magnitude=/^M (-?\d+(?:\.\d+)?)$/.exec(row.detail||'');
  const ts=stamp(row.ts),url=link(row.url);
  if(!magnitude||ts===null||!url||Number(magnitude[1])<4.5)return null;
  const iso=country(row.country);
  return {entity:node('EVENT','event:'+row.key,clean(row.location,100)||row.title,
    {country:iso?.country,namespace:'gp-event',external:row.key}),source:row.source,metric:'magnitude',
    unit:'magnitude (typ niepodany)',currency:null,frequency:'event',ts,end:ts,value:Number(magnitude[1]),
    fetched:stamp(row.fetched),quality:'source',url,detail:'Magnituda wg USGS · '+magnitude[1],themes:[]};
}
