import { identify, instrument } from '../server/knowledge/normalization.mjs';
import { candidate } from '../server/knowledge/graph.mjs';
import { DAY } from '../server/knowledge/storage.mjs';

// Frozen expected values. Alpha-3 fixtures follow ISO 3166-1; lexical negative
// cases intentionally separate typed identifiers from conversational mentions.
const isoPairs=`ALB AL DZA DZ AND AD AGO AO ARG AR ARM AM AUS AU AUT AT AZE AZ BHS BS
BHR BH BGD BD BRB BB BEL BE BLZ BZ BEN BJ BTN BT BOL BO BIH BA BWA BW BRA BR
BRN BN BGR BG BFA BF BDI BI KHM KH CMR CM CAN CA CPV CV TCD TD CHL CL COL CO
COM KM CRI CR HRV HR CUB CU CYP CY CZE CZ DNK DK DJI DJ DMA DM ECU EC EGY EG
SLV SV EST EE ETH ET FJI FJ FIN FI FRA FR GAB GA GHA GH GRC GR GTM GT GIN GN
GUY GY HTI HT HND HN HUN HU ISL IS IND IN IDN ID IRQ IQ IRL IE ISR IL ITA IT
JAM JM JPN JP JOR JO KAZ KZ KEN KE KIR KI KWT KW LAO LA LVA LV LBN LB LSO LS
LBR LR LTU LT LUX LU MDG MG MWI MW MYS MY MDV MV MLI ML MLT MT MRT MR MUS MU`.split(/\s+/);
const names=[
  ['Stany Zjednoczone','US'],['Wielka Brytania','GB'],['POL','PL'],['Polska','PL'],['Rosja','RU'],
  ['Gèrmany','DE'],['JP','JP'],['Ukraina','UA'],['Chiny','CN'],['United States','US'],
  ['Georgia',null],['Congo',null],['Korea',null],['Mercury',null],['PRC / Taiwan',null],
  ['S&P 500',null],['France Télécom',null],['United Airlines',null],['Atlantic',null],['Europe',null],
];
const entities=[...Array.from({length:isoPairs.length/2},(_,i)=>isoPairs.slice(i*2,i*2+2)),...names]
  .map(([input,expected])=>({actual:identify(input,'COUNTRY').entity?.country??null,expected,input}));
for(const [source,symbol,expected] of [
  ['fred-brent','Brent USD','fred:DCOILBRENTEU'],['f-dcoilwtico','WTI USD','fred:DCOILWTICO'],
  ['fred-brent','Brent future',null],['nbp-usd','EUR/PLN',null],['ecb','USD/JPY',null],
  ['nbp-eur','EUR/PLN','nbp:EUR/PLN'],['nbp-usd','USD/PLN','nbp:USD/PLN'],['ecb','EUR/JPY','ecb:EUR/JPY'],
  ['f-dexjpus','USD/JPY','fred:DEXJPUS'],['bitcoin','BTC/USD','coinbase:BTC/USD'],['bitcoin','ETH/USD',null]
])entities.push({actual:instrument(source,symbol)?.entity.id??null,expected,input:symbol});

// Independent scenario labels for the candidate evaluator, with primary cases
// and temporal perturbations. They are contract fixtures, not a production audit.
const relationFixtures=[
  ['Brent i transport tankowców', 'COMMODITY', 'GB','SG','energy','transport',false, 'RELATED_TO'],
  ['Pszenica i międzynarodowy handel zbożem','COMMODITY','PL','UA','economy','transport',false,'RELATED_TO'],
  ['Miedź w produkcji i na rynku','COMMODITY','CL','DE','energy','finance',false,'RELATED_TO'],
  ['Kurs EUR i decyzja Europejskiego Banku Centralnego','ORGANIZATION','FR','DE','economy','geopolitics',false,'RELATED_TO'],
  ['OPEC w komunikacie i relacji rynkowej','ORGANIZATION','SA','GB','energy','finance',false,'RELATED_TO'],
  ['Komisja Europejska w dwóch krajach','ORGANIZATION','BE','PL','geopolitics','economy',false,'RELATED_TO'],
  ['Sankcje i handel','TOPIC','US','BR','geopolitics','economy',false,'SAME_TOPIC'],
  ['Transport morski i ceny frachtu','SECTOR','NL','CN','transport','economy',false,'SAME_TOPIC'],
  ['Ten sam sektor w różnych publikacjach','SECTOR','ZA','AU','economy','economy',false,'SAME_TOPIC'],
  ['Ten sam kraj i kategoria bez innej osi','TOPIC','PL','PL','economy','economy',false,null],
  ['Wspólna tylko Polska','COUNTRY','PL','PL','geopolitics','economy',false,null],
  ['Wspólna tylko Europa','REGION','PL','DE','geopolitics','economy',false,null],
  ['Przedruk o surowcach','COMMODITY','BR','BR','energy','economy',true,null],
  ['Kopia materiału o sankcjach','TOPIC','US','DE','economy','geopolitics',true,null],
  ['Powielony materiał prasowy OPEC','ORGANIZATION','AE','SA','energy','economy',true,null],
  ['Lotnictwo i logistyka cywilna','SECTOR','PT','ES','economy','transport',false,'SAME_TOPIC'],
  ['Surowiec w dwóch różnych państwach','COMMODITY','NO','GB','energy','energy',false,'RELATED_TO'],
  ['Udokumentowany temat w różnych kategoriach','TOPIC','BR','BR','economy','geopolitics',false,'SAME_TOPIC'],
  ['Powielenie o portach','SECTOR','SG','MY','economy','transport',true,null],
  ['Organizacja handlowa w dwóch różnych tematach','ORGANIZATION','CA','MX','economy','geopolitics',false,null],
];
const relationships=[];
for(const [label,type,country,other,category,otherCategory,copy,expect] of relationFixtures) {
  for(const days of [-8,-3,0,2,7,9]) {
    const shared={type,name:label,confidence:100};
    const a={id:'a',seen:30*DAY,fingerprint:'one',country,category};
    const b={id:'b',seen:(30+days)*DAY,fingerprint:copy?'one':'two',country:other,category:otherCategory};
    relationships.push({actual:candidate(a,b,shared,7)?.type??null,expected:days>=-7&&days<=7?expect:null,input:label});
  }
}
function score(records) {
  let tp=0,fp=0,fn=0,abstained=0,wrong=0;
  for(const {actual,expected} of records) {
    if(actual!==null&&actual===expected)tp++;
    if(actual!==null&&actual!==expected)fp++;
    if(expected!==null&&actual!==expected)fn++;
    if(actual===null)abstained++;
    if(actual!==expected)wrong++;
  }
  const precision=tp/Math.max(1,tp+fp),recall=tp/Math.max(1,tp+fn);
  return {n:records.length,tp,fp,fn,precision,recall,f1:2*precision*recall/Math.max(1e-10,precision+recall),abstained,wrong};
}
const byType=Object.fromEntries(['RELATED_TO','SAME_TOPIC'].map(type=>[type,score(relationships.map(row=>({
  expected:row.expected===type?type:null,actual:row.actual===type?type:null
})))]));
console.log(JSON.stringify({entities:score(entities),relationships:score(relationships),byType,
  errors:[...entities,...relationships].filter(row=>row.actual!==row.expected).map(x=>x.input)},null,2));
