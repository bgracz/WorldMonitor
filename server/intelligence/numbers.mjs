export const VALIDATOR='brief-1';
const currencies={usd:'USD','us$':'USD','\$':'dolar',eur:'EUR','€':'EUR',pln:'PLN','zł':'PLN','złotych':'PLN','złote':'PLN','dolarów amerykańskich':'USD','dolarów':'dolar',gbp:'GBP','£':'GBP',chf:'CHF',jpy:'JPY',cny:'CNY',cad:'CAD',aud:'AUD'};
const units=[
  [/^(?:p\.?\s*p\.?|pkt\.?\s*proc\.?|punkty? procentowe|punktów procentowych|percentage points?)$/i,'p.p.',1],
  [/^(?:%|proc\.?|procent\p{L}*|percent)$/iu,'%',1],
  [/^(?:km\/h|kph)$/i,'m/h',1000], [/^m\/s$/i,'m/h',3600], [/^mph$/i,'m/h',1609.344],
  [/^(?:km|kilometr\p{L}*|kilometer\p{L}*)$/iu,'m',1000], [/^(?:m|metr\p{L}*|meter\p{L}*)$/iu,'m',1],
  [/^(?:cm|centymetr\p{L}*)$/iu,'m',.01], [/^(?:mm|milimetr\p{L}*)$/iu,'m',.001],
  [/^(?:mi|mile[s]?)$/iu,'m',1609.344],
  [/^(?:kg|kilogram\p{L}*)$/iu,'kg',1], [/^(?:t|ton\p{L}*)$/iu,'kg',1000], [/^g$/i,'kg',.001],
  [/^GW$/,'W',1e9], [/^MW$/,'W',1e6], [/^kW$/i,'W',1e3], [/^W$/,'W',1],
  [/^GWh$/i,'Wh',1e9], [/^MWh$/i,'Wh',1e6], [/^kWh$/i,'Wh',1e3], [/^Wh$/i,'Wh',1],
  [/^(?:h|godz\.?|godzin\p{L}*|hours?)$/iu,'s',3600], [/^(?:min\.?|minut\p{L}*)$/iu,'s',60], [/^(?:s|sek\.?|sekund\p{L}*|seconds?)$/iu,'s',1],
  [/^(?:°C|stopni Celsjusza)$/i,'°C',1], [/^°F$/i,'°F',1],
  [/^(?:osób|osoby|osoba|people|persons?)$/iu,'osoby',1],
  [/^(?:pb|bps|punktów bazowych|basis points?)$/iu,'p.p.',.01],
  [/^(?:pkt\.?|punkty|punktów|points?)$/iu,'pkt',1]
];
const scales={tys:1e3,thousand:1e3,k:1e3,mln:1e6,million:1e6,M:1e6,mld:1e9,bn:1e9,billion:1e9,B:1e9};
const currencyPattern='US\\$|USD|EUR|GBP|PLN|CHF|JPY|CNY|CAD|AUD|dolarów amerykańskich|dolarów|złotych|złote|zł|€|£|\\$';
const unitPattern=String.raw`punkty? procentowe|punktów procentowych|percentage points?|punkty bazowe|punktów bazowych|basis points?|pkt\.?\s*proc\.?|p\.?\s*p\.?|stopni Celsjusza|km/h|m/s|bps|mph|kph|GWh|MWh|kWh|Wh|GW|MW|kW|W|kilometr\p{L}*|kilometer\p{L}*|centymetr\p{L}*|milimetr\p{L}*|metr\p{L}*|meter\p{L}*|kilogram\p{L}*|godzin\p{L}*|minut\p{L}*|sekund\p{L}*|hours?|seconds?|ton\p{L}*|osób|osoby|osoba|people|persons?|mil(?:e|es)|procent\p{L}*|percent|proc\.?|pkt\.?|punkty|punktów|points?|godz\.?|sek\.?|min\.?|kg|km|cm|mm|mi|°C|°F|pb|m|g|t|h|s|%`;
const countPattern=new RegExp(String.raw`(?<![\p{L}\p{N}.,])(?:(${currencyPattern})\s*)?([+-]?\s*(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*))(?:\s*(tys\.?|mln\.?|mld\.?|thousand|million|billion|bn|[kMB])(?![\p{L}/]))?(?:\s*(${currencyPattern}|${unitPattern})(?![\p{L}]))?(?:\s*(?:za|per|/)\s*(baryłk\p{L}*|barrels?|ton\p{L}*|kilogram\p{L}*|kg|mwh|litr\p{L}*)(?![\p{L}]))?`,'giu');

const roles=[
  ['magnituda',/magnitud|magnitude|\bm\s*[+-]?\d/i],
  ['cvss',/\bcvss\b/i],
  ['brent',/\bbrent\b/i],['wti',/\bwti\b/i],
  ['eur-pln',/\beur\/pln\b/i],['usd-pln',/\busd\/pln\b/i],['eur-usd',/\beur\/usd\b/i],
  ['ropa',/\b(?:rop\p{L}*|oil|brent|wti)\b/iu],
  ['ruch-statków',/statk|vessels?|shipping|port calls/i],
  ['inflacja',/inflac|inflation|\bcpi\b/i],
  ['ofiary',/ofiar|zginę|zabici|zabity|deaths|fatalit/i],
  ['ludność',/ludno|mieszkańc|population/i],
  ['wiatr',/wiatr|wind/i],
  ['temperatura',/temperatur|temperature/i],
  ['dystans',/oddalon|odległo|distance/i]
];
const change=/\b(?:wzros\p{L}*|spad\p{L}*|zmian\p{L}*|up|down|rose|fell|change\p{L}*)\b/iu;
const normalize=text=>text.replace(/[−﹣]/g,'-').replace(/(?<=\d)[–—-](?=\s*[+−-]?\d)/g,' – ');
const compact=word=>word.toLowerCase().replace(/\.$/,'');
const fixed=raw=>raw.replace(/^[+ ]+/,'').replace(/^-0+(?=\d)/,'-').replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
function decimal(raw) {
  const clean=raw.replace(/[ \u00a0\u202f]/g,'');
  if(raw.trim().replace(/^[+-]\s*/,'').includes(' ' )&&!/^[-+]?\s*\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(raw.trim()))return null;
  if(/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(clean))return {value:fixed(clean.replaceAll(',',''))};
  if(/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(clean))return {value:fixed(clean.replaceAll('.','').replace(',','.'))};
  if(/^[+-]?\d{1,3}(?:([.,])\d{3})(?:\1\d{3})+$/.test(clean))return {value:fixed(clean.replace(/[.,]/g,''))};
  if(!/^[+-]?\d+(?:[.,]\d+)?$/.test(clean))return null;
  if(/^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(clean))return {ambiguous:clean};
  return {value:fixed(clean.replace(',','.'))};
}
function rational(value) {
  const [whole,fraction='']=String(value).split('.');
  return [BigInt(whole+fraction),10n**BigInt(fraction.length)];
}
function product(...values) {
  return values.map(rational).reduce(([n,d],[a,b])=>[n*a,d*b],[1n,1n]);
}
function lookupUnit(prefix,suffix) {
  const key=suffix?.trim()||'';
  const p=prefix?currencies[prefix.toLowerCase()]:null;
  const s=currencies[key.toLowerCase()];
  if(p&&s&&p!==s)return ['niejednoznaczna-waluta',1];
  if(s||p)return [s||p,1];
  if(!key)return ['',1];
  const found=units.find(([rule])=>rule.test(key));
  return found?found.slice(1):['niejednoznaczna-jednostka',1];
}
function roleOf(context,unit) {
  return roles.find(([name,rule])=>rule.test(context)&&!(name==='magnituda'&&unit==='m'))?.[0]||
    (unit==='%'&&change.test(context)?'zmiana':'');
}

export function quantities(text,title='') {
  const input=normalize(text);
  const hits=[];
  for(const match of input.matchAll(countPattern)) {
    const [full,prefix,raw,magnitude,suffix,per]=match;
    if(!raw?.trim()||raw.replace(/\D/g,'').length>16)continue;
    const parsed=decimal(raw.trim());
    const scale=scales[magnitude?.replace(/\.$/,'')]??scales[compact(magnitude||'')]??1;
    const [baseUnit,factor]=lookupUnit(prefix,suffix|| (magnitude==='m'?'m':''));
    const denominator=per?.toLowerCase().replace(/^baryłk\p{L}*|^barrels?$/u,'baryłka')
      .replace(/^ton\p{L}*$/u,'tona').replace(/^kilogram\p{L}*$/u,'kg').replace(/^litr\p{L}*$/u,'litr');
    const unit=denominator?baseUnit+'/'+denominator:baseUnit;
    const start=match.index,end=start+full.length;
    const previous=hits.at(-1),separator=previous?input.slice(previous.end,start):'';
    const inRange=previous&&/^\s*(?:[–—-]|do|to)\s*$/.test(separator);
    const context=input.slice(Math.max(0,start-42),Math.min(input.length,end+18)).split(/[;·]/);
    const near=context[Math.min(context.length-1,input.slice(Math.max(0,start-42),start).split(/[;·]/).length-1)];
    const nearbyRole=roleOf(near,unit), titleRole=roleOf(title,unit);
    const role=!nearbyRole||nearbyRole==='zmiana'||nearbyRole==='ropa'&&['brent','wti'].includes(titleRole)?titleRole||nearbyRole:nearbyRole;
    const hit={parsed,raw:raw.trim(),scale,unit,factor,role,end};
    if(inRange&&unit&&!previous.unit)Object.assign(previous,{unit,factor,role:previous.role||role,scale:magnitude?scale:previous.scale});
    if(inRange&&!unit&&previous.unit)Object.assign(hit,{unit:previous.unit,factor:previous.factor,role:role||previous.role});
    hits.push(hit);
  }
  return hits;
}
function amount(q) {
  if(q.unit==='°F'){
    const [n,d]=product(q.parsed.value,q.scale);
    return [(n-32n*d)*5n,d*9n];
  }
  return product(q.parsed.value,q.scale,q.factor);
}
const gcd=(a,b)=>b===0n?(a<0n?-a:a):gcd(b,a%b);
const canonical=q=>q.unit==='°F'?'°C':q.unit;
export function measureKey(q) {
  if(q.parsed?.value===undefined)return null;
  const [n,d]=amount(q), divisor=gcd(n,d);
  return [n/divisor,d/divisor,canonical(q),q.role].join('|');
}
function sameValue(a,b) {
  if(!a.parsed||!b.parsed)return false;
  if(a.parsed.ambiguous||b.parsed.ambiguous)return a.parsed.ambiguous===b.parsed.ambiguous&&a.scale===b.scale&&a.factor===b.factor;
  const [x,y]=amount(a),[u,v]=amount(b);
  return x*v===u*y;
}
const shareRole=(a,b)=>a.role===b.role||a.role==='ropa'&&['brent','wti'].includes(b.role)||a.role==='zmiana'&&!!b.role&&b.unit==='%'||
  b.role==='zmiana'&&!!a.role&&a.unit==='%';
const safeNumber=q=>q.raw.replace(/[ \u00a0\u202f]/g,'').slice(0,20);
function show(q) {
  if(!q.parsed||q.raw.replace(/\D/g,'').length>9)return null;
  return {value:safeNumber(q),unit:q.unit||'—',scale:q.scale,context:q.role||'—'};
}
export function unsupportedQuantity(text,sourceTexts) {
  if(/\d{17,}/.test(text))return {validator:VALIDATOR,cause:'niejednoznaczny-format'};
  const requested=quantities(text);
  const source=sourceTexts.flatMap(proof=>typeof proof==='string'?quantities(proof):[
    ...quantities(proof.title),...quantities(proof.detail,proof.title)
  ]);
  for(const q of requested) {
    const currencyOnly=/^(?:[A-Z]{3}|dolar)$/.test(q.unit);
    const matches=source.filter(s=>(canonical(q)===canonical(s)||currencyOnly&&s.unit.startsWith(q.unit+'/'))&&sameValue(q,s));
    if(currencyOnly&&new Set(matches.map(s=>s.unit.split('/')[1]).filter(Boolean)).size>1)
      return {validator:VALIDATOR,cause:'niejednoznaczna-jednostka',number:show(q)?.value??null,unit:q.unit,sourceNumbers:matches.map(show).filter(Boolean).slice(0,5)};
    if(matches.some(s=>shareRole(q,s))||(!q.role&&matches.length&&new Set(matches.map(s=>s.role)).size===1))continue;
    const value=show(q);
    const comparable=source.filter(s=>canonical(s)===canonical(q)||sameValue(q,s));
    const cause=!q.parsed||q.parsed.ambiguous?'niejednoznaczny-format':
      source.some(s=>sameValue(q,s)&&canonical(q)!==canonical(s))?'niezgodna-jednostka':
      source.some(s=>sameValue(q,s))?'niezgodny-kontekst':'brak-wartości-w-dowodach';
    return {validator:VALIDATOR,cause,number:value?.value??null,unit:q.unit||'—',scale:q.scale,context:q.role||'—',
      sourceNumbers:(comparable.length?comparable:source).map(show).filter(Boolean).slice(0,5)};
  }
  return null;
}
