import {englishArticle} from './news-language.mjs';
import {fetchSource} from './boundaries.mjs';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

const xml = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: false });
const minute = 60_000;
const array = (value) => value == null ? [] : Array.isArray(value) ? value : [value];
const text = (value) => String(value?.['#text'] ?? value ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&#(x[0-9a-f]+|[0-9]+);|&(amp|quot|apos|lt|gt|nbsp);/gi, (original, number, name) => {
    if (name) return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[name.toLowerCase()];
    const cp = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1),16) : Number(number);
    return cp <= 0x10ffff ? String.fromCodePoint(cp) : original;
  }).replace(/\s+/g,' ').trim();
const validators=new Map();
const value = (url, kind = 'json', conditional=false) => async () => {
  const previous=conditional?validators.get(url):null;
  const response = await fetchSource(url,{'User-Agent':'GlobalPulse/0.1.5 (personal source monitor)', Accept:'*/*',...previous});
  if (response.status===304 && previous) return null;
  if (!response.ok) {
    const error = new Error('HTTP ' + response.status);
    const retry = response.headers.get('retry-after');
    if (retry) error.retryAfter = /^\d+$/.test(retry) ? Number(retry)*1000 : Date.parse(retry)-Date.now();
    throw error;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 5_000_000) throw new Error('Przekroczony limit odpowiedzi');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  const charset=kind==='xml'?(response.headers.get('content-type')||'').match(/charset=["']?([\w-]+)/i)?.[1]||bytes.subarray(0,140).toString().match(/encoding=["']([\w-]+)/i)?.[1]:null;
  const body = new TextDecoder(charset||'utf-8').decode(bytes);
  if (conditional&&/<(?:rss|feed|(?:rdf:)?RDF)(?: |>|\r|\n)/i.test(body)) {
    const etag=response.headers.get('etag'), modified=response.headers.get('last-modified');
    if (etag||modified) validators.set(url,{...(etag?{'If-None-Match':etag}:{}),...(modified?{'If-Modified-Since':modified}:{})});
  }
  if (kind === 'xml') {
    if (/<!DOCTYPE[^>]*\[/i.test(body)) throw new Error('Niedozwolona deklaracja encji XML');
    const parsed=xml.parse(body);
    if(conditional&&parsed.rss?.channel&&!parsed.rss.channel.item&&XMLValidator.validate(body)!==true){
      validators.delete(url);
      throw new Error('Nieprawidłowy RSS/Atom');
    }
    return parsed;
  }
  return kind === 'text' ? body : JSON.parse(body);
};
const classify = (title, fallback) => {
  if (/^(health|climate|aviation|maritime|energy|cyber|science|space|ai|trade|finance|transport|humanitarian)$/.test(fallback)) return fallback;
  if (/ceasefire|military|missile|invasion|armed conflict|zawieszenie broni|wojsk|rakiet|wojna/i.test(title)) return 'conflict';
  if (/sanction|diploma|nato|united nations|election|sankcj|dyploma|wybor|wybór/i.test(title)) return 'geo';
  if (/cyber|ransomware|data breach/i.test(title)) return 'security';
  if (/\bAI\b|artificial intelligence|openai|machine learning/i.test(title)) return 'ai';
  if (/econom|stock market|inflation|gospodar|inflacj|giełd/i.test(title)) return 'economy';
  return fallback;
};
const rss = (url, fallback, meta={}) => async () => {
  const data = await value(url,'xml',true)();
  if (data===null) return {unchanged:true};
  const channel=data.rss?.channel||data.feed||data['rdf:RDF'];
  // RSS 2.0 permits zero items. Only accept a complete, identified channel.
  if(data.rss?.channel&&!channel.item&&channel.title&&channel.link&&channel.description)return {events:[]};
  if (!channel||!(channel.item||channel.entry)) {
    validators.delete(url);
    throw new Error(data.html?'RSS · HTML zamiast kanału':'Nieprawidłowy RSS/Atom');
  }
  const channelLanguage=text(channel.language||channel['@_xml:lang']);
  return {events: array(channel.item||channel.entry).slice(0,120).flatMap(item => {
    const title = text(item.title);
    const link=array(item.link).find(x=>(!x?.['@_rel']||x['@_rel']==='alternate')&&x?.['@_href'])?.['@_href']||text(array(item.link)[0]);
    const published=Date.parse(text(item.pubDate||item.published||item.updated||item['dc:date']));
    const summary=text(item.description||item.summary);
    if(!englishArticle(title,summary,text(item['dc:language']||item['@_xml:lang'])||channelLanguage||meta.language||'en'))return [];
    return [{title, url:link, ts:published, published, summary,
      cat:classify(title,fallback), news:true, verification:'media', ...meta,language:'en'}];
  })};
};
const featureFeed = (url) => value(url);
const earthquakes = async () => {
  const data = await featureFeed('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson')();
  return {events:data.features.map(({id,properties:p,geometry:g})=>({
    id, cat:'earthquake', title:'Trzęsienie ziemi · M ' + (p.mag ?? '—'), url:p.url, ts:p.time,
    location:p.place, lon:g.coordinates[0],lat:g.coordinates[1],summary:JSON.stringify({depth:g.coordinates[2],ids:p.ids?.split(',').filter(Boolean).slice(0,12),alert:p.alert,scale:p.magType||p.magtype,error:p.horizontalError}),accuracy:'Epicentrum wg USGS',
    detail:p.mag == null ? '' : 'M ' + p.mag, high:p.mag >= 6 || ['orange','red'].includes(p.alert)
  }))};
};
const natural = ['earthquake','fire','flood','volcano','storm','disaster'];
const eonetCats = {wildfires:'fire',floods:'flood',volcanoes:'volcano',severeStorms:'storm',earthquakes:'earthquake',landslides:'landslide',drought:'drought',snow:'snow',seaLakeIce:'snow'};
const eonet = async () => {
  const data=await value('https://eonet.gsfc.nasa.gov/api/v3/events?days=30&limit=250')();
  return {events:data.events.map(event => {
    const point=[...event.geometry].filter(g=>g.type==='Point').sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
    const latest=event.geometry.reduce((time,g)=>Math.max(time,Date.parse(g.date)||0),0);
    return {id:event.id,title:event.title,cat:eonetCats[event.categories[0]?.id]||'disaster',ts:point?Date.parse(point.date):latest,
      url:event.sources[0]?.url ?? 'https://eonet.gsfc.nasa.gov/api/v3/events/'+event.id,
      lon:point?.coordinates[0],lat:point?.coordinates[1],accuracy:'Punkt obserwacji wg NASA EONET',
      detail:point?.magnitudeValue==null?'':point.magnitudeValue+' '+(point.magnitudeUnit||'')};
  })};
};
const gdacs = async () => {
  const data=await value('https://www.gdacs.org/xml/rss.xml','xml')();
  if (!data.rss?.channel) throw new Error('Nieprawidłowy GDACS RSS');
  return {events:array(data.rss.channel.item).map(item=>{
    const point=text(item['georss:point']).split(/\s+/).map(Number);
    const cat={EQ:'earthquake',WF:'fire',FL:'flood',VO:'volcano',TC:'cyclone',DR:'drought'}[text(item['gdacs:eventtype'])] || 'disaster';
    return {id:text(item['gdacs:eventid']) ? cat+':'+text(item['gdacs:eventid']) : undefined,
      title:text(item.title),summary:text(item.description),url:text(item.link),ts:Date.parse(text(item.pubDate)),
      cat,location:text(item['gdacs:country']),high:/^(Red|Orange)$/i.test(text(item['gdacs:alertlevel'])),
      detail:text(item['gdacs:alertlevel']),lat:point.length===2?point[0]:undefined,lon:point.length===2?point[1]:undefined,
      accuracy:'Punkt referencyjny wg GDACS'};
  })};
};
const gdelt = async () => {
  const data=await value('https://api.gdeltproject.org/api/v2/doc/doc?query=%28sanctions%20OR%20geopolitics%20OR%20ceasefire%29%20sourcelang%3Aenglish&mode=artlist&format=json&maxrecords=75&timespan=24h')();
  if (!Array.isArray(data.articles)) throw new Error('Brak listy artykułów');
  return {events:data.articles.filter(a=>/^english$/i.test(a.language)&&englishArticle(a.title)).map(a=>({title:a.title,url:a.url,ts:Date.parse(String(a.seendate||'').replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,'$1-$2-$3T$4:$5:$6Z')),
    cat:classify(a.title,'geo'),detail:a.domain,news:true,verification:'media',language:'en'}))};
};
const nbp = (symbol) => async () => {
  const data=await value('https://api.nbp.pl/api/exchangerates/rates/a/'+symbol.toLowerCase()+'/last/252/?format=json')();
  return {quotes:data.rates.map(r=>({symbol:symbol+'/PLN',ts:Date.parse(r.effectiveDate),value:r.mid}))};
};
const ecb = async () => {
  const data=await value('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml','xml')();
  return {quotes:array(data['gesmes:Envelope']?.Cube?.Cube).flatMap(day=>array(day.Cube)
    .filter(r=>['USD','GBP','CHF','JPY','CNY','SEK','NOK','CZK','HUF','AUD','CAD','KRW','INR','ZAR','BRL','MXN'].includes(r['@_currency'])).map(r=>({symbol:'EUR/'+r['@_currency'],ts:Date.parse(day['@_time']),value:Number(r['@_rate'])})))};
};
const coinbase = (asset) => async () => {
  const end=new Date(),start=new Date(end.getTime()-290*86400_000);
  const rows=await value('https://api.exchange.coinbase.com/products/'+asset+'-USD/candles?granularity=86400&start='+start.toISOString()+'&end='+end.toISOString())();
  return {quotes:rows.filter(r=>r[0]*1000+86400_000 <= Date.now()).map(r=>({symbol:asset+'/USD',ts:r[0]*1000,value:r[4]}))};
};
const fred = (series,symbol,days=365) => async () => {
  const start=new Date(Date.now()-days*86400_000).toISOString().slice(0,10);
  const body=await value('https://fred.stlouisfed.org/graph/fredgraph.csv?id='+series+'&cosd='+start,'text')();
  const [header,...lines]=body.trim().split(/\r?\n/);
  if (header.split(',')[1]!==series) throw new Error('Nieprawidłowy CSV FRED');
  return {quotes:lines.flatMap(line=>{
    const [day,quote]=line.split(',');
    return !quote||quote==='.'?[]:[{symbol,ts:Date.parse(day),value:Number(quote)}];
  })};
};
const hn = async () => {
  const data=await value('https://hn.algolia.com/api/v1/search_by_date?tags=front_page&hitsPerPage=50')();
  return {events:data.hits.filter(item=>englishArticle(item.title)).map(item=>({id:item.objectID,title:item.title,url:item.url||('https://news.ycombinator.com/item?id='+item.objectID),ts:item.created_at_i*1000,
    cat:classify(item.title,'tech'),detail:item.points+' pkt HN'}))};
};
const github = async () => {
  const cutoff=new Date(Date.now()-7*86400_000).toISOString().slice(0,10);
  const data=await value('https://api.github.com/search/repositories?q=stars%3A%3E100+created%3A%3E'+cutoff+'&sort=stars&per_page=25')();
  return {events:data.items.map(item=>({id:String(item.id),title:item.full_name,url:item.html_url,ts:Date.parse(item.created_at),
    cat:classify(item.description||'','tech'),summary:item.description,detail:item.stargazers_count+' ★'}))};
};
const openMeteo = async () => {
  const cities=[['Warszawa',52.23,21.01],['Londyn',51.51,-0.13],['Nowy Jork',40.71,-74.01],['Tokio',35.68,139.69],['Sydney',-33.87,151.21],['Kapsztad',-33.92,18.42],['São Paulo',-23.55,-46.63],['Delhi',28.61,77.21]];
  const lat=cities.map(c=>c[1]).join(','), lon=cities.map(c=>c[2]).join(',');
  const data=await value('https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lon+'&current=weather_code,wind_gusts_10m,temperature_2m&timeformat=unixtime')();
  if (!Array.isArray(data) || data.length!==cities.length) throw new Error('Nieprawidłowe dane pogodowe');
  return {events:data.flatMap(({current:c},i)=>{
    const [location,lat,lon]=cities[i];
    const conditions=[[c.weather_code>=95,'Burza'],[c.wind_gusts_10m>=90,'Silne porywy'],[c.temperature_2m>=40,'Upał'],[c.temperature_2m<=-25,'Silny mróz']].filter(([active])=>active).map(([,label])=>label);
    if (!conditions.length) return [];
    return [{id:location+':'+new Date(c.time*1000).toISOString().slice(0,13),title:conditions.join(' · '),ts:c.time*1000,cat:'storm',
      location,lat,lon,accuracy:'Punkt modelu pogodowego dla miasta',detail:c.temperature_2m+' °C · '+c.wind_gusts_10m+' km/h',high:c.weather_code>=96||c.wind_gusts_10m>=110,
      url:'https://open-meteo.com/'}];
  })};
};
export { natural,value,array,text,rss,fred,nbp,coinbase };
const base = [
  ['usgs','USGS',5,earthquakes],['eonet','NASA EONET',20,eonet],['gdacs','GDACS',15,gdacs],
  ['bbc','BBC World',8,rss('https://feeds.bbci.co.uk/news/world/rss.xml','world')],
  ['bbceu','BBC Europe',10,rss('https://feeds.bbci.co.uk/news/world/europe/rss.xml','europe')],
  ['un','UN News',12,rss('https://news.un.org/feed/subscribe/en/news/all/rss.xml','geo')],
  ['nasa','NASA News',30,rss('https://www.nasa.gov/news-release/feed/','science')],
  ['gdelt','GDELT',20,gdelt],['weather','Open-Meteo',60,openMeteo],
  ['nbp-usd','NBP · USD',60,nbp('USD')],['nbp-eur','NBP · EUR',60,nbp('EUR')],['ecb','ECB',60,ecb],
  ['fred-sp','FRED · S&P 500',120,fred('SP500','S&P 500')],
  ['fred-nasdaq','FRED · Nasdaq',120,fred('NASDAQCOM','Nasdaq Composite')],
  ['fred-brent','FRED · Brent',120,fred('DCOILBRENTEU','Brent USD')],['bitcoin','Coinbase · BTC',60,coinbase('BTC')],
  ['hn','Hacker News',30,hn],['github','GitHub',60,github]
].map(([id,name,interval,load])=>({id,name,interval:interval*minute,load}));

import { readFileSync } from 'node:fs';
import { countries } from './reference.mjs';
import { expansion } from './expansion.mjs';
import { situational } from './situational.mjs';
const seedFeeds=new Set(['bbc','bbceu','un','nasa']);
const regionalFeeds=readFileSync(new URL('../data/feeds.txt',import.meta.url),'utf8').trim().split('\n').filter(Boolean).map(line=>{
  const [id,name,country,cat,language,url]=line.split('|');
  const interval=(cat==='tech'||cat==='science'?15:12)*minute;
  return {id,name,interval,url,kind:'rss',country,cat,language,region:countries.get(country)?.region||'',load:rss(url,cat,{publisherCountry:country,language})};
});
export const sources=[
  ...base.map(s=>({...s,kind:seedFeeds.has(s.id)?'rss':'periodic'})),
  ...[...expansion({value,array,text,fred,nbp,coinbase}),...situational({value,text})].map(s=>({...s,interval:s.interval*minute})),
  ...regionalFeeds
];
