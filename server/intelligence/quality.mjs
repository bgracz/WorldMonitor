// Exclusion tests on cited material. Passing them never proves factual correctness.
const claims=[
 [/typow[aeąy]|anomal(?:na|ny|ię)|nietypow/iu,/baseline|norm[ay]|średni[ae].{0,15}(?:lat|dni)|usual range/iu],
 [/odczuwal|odczut/iu,/\bfelt\b|odczuwal|odczut/iu],
 [/potwierdzon[ao] przyczyn|spowodowa|doprowadził/iu,/caused by|resulted in|spowodowa|doprowadził/iu],
 [/aktywn\w* wykorzyst|wykorzystywan\w* w atak/iu,/CISA KEV|known exploited|exploited in the wild/iu],
 [/strat[yę] (?:gospodar|finans)|wpływ na gospodark/iu,/economic (?:loss|impact)|straty gospodar|wpływ na gospodark/iu],
 [/całkowite zamknięcie lotniska|wszystkie loty/iu,/all flights|all aircraft|all traffic/iu]
];
export function unsupported(text,support){
  for(const zone of text.match(/\b(?:[PMCE][DS]T|CEST|CET|UTC|GMT)\b/g)||[])
    if(!new RegExp('\\b'+zone+'\\b').test(support))return 'strefa';
  const claim=text.split(/[.!?]/).filter(s=>!/(?:brak (?:danych|podstaw|potwierdzenia)|nie wiadomo|nie potwierdz|nie ma dowod|nie ustalono)/iu.test(s)).join(' ');
  return claims.some(([pattern,basis])=>pattern.test(claim)&&!basis.test(support))?'brak-podstawy':null;
}
export function classifyResult(body){
  if(body.mode!=='llm')return body.evidence.length>1?'streszczenie źródeł':'obserwacja';
  if(!body.interpretation.length)return body.hypotheses.length?'hipoteza':'obserwacja';
  const comparison=body.interpretation.some(x=>/względem|w porównaniu|różni|rozbież|w odróżnieniu/i.test(x.text)&&
    (x.refs.length>1||x.refs.some(id=>body.evidence.find(e=>e.id===id)?.calc))&&
    !body.evidence.some(e=>[e.title,e.detail].join(' ').toLowerCase().includes(x.text.toLowerCase())));
  if(!comparison)return 'streszczenie źródeł';
  return body.quality!=='partial'&&body.uncertainties.length&&body.watchlist?.length?'analiza z kontekstem':'analiza ograniczona';
}
