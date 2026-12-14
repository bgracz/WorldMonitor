// Exclusion tests on cited material. Passing them never proves factual correctness.
const claims=[
 [/typow[aeąy]|anomal(?:na|ny|ię)|nietypow/iu,/baseline|norm[ay]|średni[ae].{0,15}(?:lat|dni)|usual range/iu],
 [/odczuwal|odczut/iu,/\bfelt\b|odczuwal|odczut/iu],
 [/potwierdzon[ao] przyczyn|spowodowa|doprowadził/iu,/caused by|resulted in|spowodowa|doprowadził/iu],
 [/aktywn\w* wykorzyst|wykorzystywan\w* w atak/iu,/CISA KEV|known exploited|exploited in the wild/iu],
 [/strat[yę] (?:gospodar|finans)|wpływ na gospodark/iu,/economic (?:loss|impact)|straty gospodar|wpływ na gospodark/iu],
 [/całkowite zamknięcie lotniska|wszystkie loty/iu,/all flights|all aircraft|all traffic/iu]
];
const faaCauses={
  weather:/\b(?:thunderstorms?|weather|wind|snow|fog|burz\p{L}*|pogod\p{L}*|zjawisk atmosferyczn\p{L}*)\b/iu,
  staffing:/\bstaffing\b|\b(?:problem\p{L}*|brak\p{L}*|niedob\p{L}*)\s+(?:z\s+)?personel\p{L}*\b/iu
};
const statedCause=/\b(?:z powodu|z przyczyn|ze względu na|wskutek|w wyniku|due to|because of)\s+([^.;!?]+)/iu;
function contradictoryAirportCause(statements,evidence) {
  const airports=new Map();
  for(const item of evidence){
    if(item.source!=='faastatus')continue;
    const airport=/^([A-Z0-9]{3,4}) · Ground (?:Stop|Delay) Programs?\b/i.exec(item.title??'')?.[1];
    if(!airport)continue;
    const cause=(item.detail??'').split(' · ').at(-1);
    if(!airports.has(airport))airports.set(airport,[]);
    airports.get(airport).push(cause);
  }
  for(const sentence of statements){
    const claimed=statedCause.exec(sentence)?.[1];
    if(!claimed)continue;
    const reasons=Object.keys(faaCauses).filter(key=>faaCauses[key].test(claimed));
    if(reasons.length!==1)continue;
    const [reason]=reasons;
    const contrary=reason==='weather'?faaCauses.staffing:faaCauses.weather;
    // The presence of a different airport's evidence does not establish a shared cause.
    for(const [airport,causes] of airports){
      if(sentence.match(/\b[A-Z0-9]{3,4}\b/g)?.includes(airport)&&
        causes.length&&causes.every(x=>contrary.test(x)&&!faaCauses[reason].test(x)))return true;
    }
  }
  return false;
}
export function unsupported(text,support,evidence=[]){
  for(const zone of text.match(/\b(?:[PMCE][DS]T|CEST|CET|UTC|GMT)\b/g)||[])
    if(!new RegExp('\\b'+zone+'\\b').test(support))return 'strefa';
  const statements=text.split(/[.!?;]/).filter(s=>!/(?:brak (?:danych|podstaw|potwierdzenia)|nie wiadomo|nie potwierdz|nie ma dowod|nie ustalono)/iu.test(s));
  if(contradictoryAirportCause(statements,evidence))return 'sprzeczna-przyczyna-FAA';
  const claim=statements.join(' ');
  return claims.some(([pattern,basis])=>pattern.test(claim)&&!basis.test(support))?'brak-podstawy':null;
}
export function classifyResult(body){
  if(body.mode!=='llm')return body.evidence.length>1?'streszczenie źródeł':'obserwacja';
  if(!body.interpretation.length)return body.hypotheses.length?'hipoteza':'obserwacja';
  if(body.contract?.endsWith('-facts-v1')){
    const analysis=body.interpretation.some(x=>['zmiana','trend','anomalia','rozbieżność','wspólna-encja'].includes(x.operation));
    if(!analysis)return body.interpretation.some(x=>x.operation==='pomiar')?'obserwacja':'streszczenie źródeł';
    return body.quality!=='partial'&&body.uncertainties.length?'analiza z kontekstem':'analiza ograniczona';
  }
  const comparison=body.interpretation.some(x=>/względem|w porównaniu|różni|rozbież|w odróżnieniu/i.test(x.text)&&
    (x.refs.length>1||x.refs.some(id=>body.evidence.find(e=>e.id===id)?.calc))&&
    !body.evidence.some(e=>[e.title,e.detail].join(' ').toLowerCase().includes(x.text.toLowerCase())));
  if(!comparison)return 'streszczenie źródeł';
  return body.quality!=='partial'&&body.uncertainties.length&&body.watchlist?.length?'analiza z kontekstem':'analiza ograniczona';
}
