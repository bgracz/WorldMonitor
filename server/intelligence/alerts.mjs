import {relevance} from './relevance.mjs';
const DAY=86400000;
export function assessment(g,now,settings={},products=[]){
  const first=g.evidence[0];
  if(!first?.url)return null;
  const signal=g.signal??relevance(g,settings);
  const cve=g.title.match(/\bCVE-\d{4}-\d{4,}\b/i)?.[0]?.toUpperCase();
  const kev=cve&&g.evidence.find(x=>x.source==='kevcisa'&&x.title.split(' ')[0]===cve);
  const watch=kev&&products.some(p=>p.length>2&&kev.title.toLowerCase().includes(p.toLowerCase()));
  const expiry=first.expires??(g.last+(first.source==='nws'?6:24)*3600000);
  if(!signal.eligible||expiry<=now||cve&&!kev||!signal.verified||!signal.urgent&&!kev&&!first.detail)return null;
  if(kev&&!kev.title.includes(' · '))return null;
  const action=kev?'Porównaj produkt i wersję z wykazem oprogramowania oraz komunikatem producenta. Ekspozycja nieustalona.':
    g.cat==='earthquake'?'Sprawdź komunikaty lokalnych służb. Sama magnituda nie przesądza o stratach.':
    'Sprawdź zakres i aktualność ograniczeń w komunikacie źródłowym dla wskazanego obszaru.';
  return {expires:expiry,urgent:signal.urgent,scope:watch?'obserwowany produkt':kev?'sektor':signal.watched?'obserwowany obszar':g.country?'region':'komunikat źródłowy',
    action,impact:kev?'CISA potwierdza wykorzystanie podatności. Zasięg lokalny wymaga sprawdzenia.':signal.reason,
    title:kev?.title??g.title,summary:kev?.detail||first.detail||g.title};
}
// Legacy records keep original timestamps, body, seen and archive flags.
export const expirySQL=`coalesce(json_extract(body,'$.expires'),CASE
 WHEN json_extract(body,'$.evidence[0].source')='nvd' OR json_extract(body,'$.title') GLOB 'CVE-????-[0-9]*' AND json_extract(body,'$.evidence[0].source') IS NOT 'kevcisa' THEN 0
 ELSE coalesce(json_extract(body,'$.evidence[0].ts'),updated)+CASE WHEN cat='warning' THEN 21600000 ELSE 86400000 END END)`;
export function page(db,mode,cat,cutoff,n,id='',now=Date.now()){
 const filter=mode==='all'?'1':mode==='archived'?'archived=1':
  'archived=0 AND '+expirySQL+(mode==='history'?' <= ':' > ')+String(Math.floor(now))+(mode==='new'?' AND seen=0':'');
 return db.prepare(`SELECT * FROM intel_alerts WHERE (${filter}) AND (?='' OR cat=?) AND (updated,id)<(?,?)
   ORDER BY updated DESC,id DESC LIMIT ?`).all(cat,cat,cutoff,id,n).map(x=>({...x,body:JSON.parse(x.body)}));
}
