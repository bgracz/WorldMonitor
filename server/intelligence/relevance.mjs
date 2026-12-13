const magnitude=text=>Number(/\b(?:M|magnitude|magnitudzie)\s*(-?\d+(?:\.\d+)?)/i.exec(text)?.[1]);
const catalogs=new Set(['usgs','emsc']);
export function seismicMatch(a,b){
  if(a.source===b.source||![a,b].every(x=>catalogs.has(x.source)&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)))return;
  const seconds=Math.abs(a.ts-b.ts)/1000;
  const dist=111*Math.hypot(a.lat-b.lat,Math.cos((a.lat+b.lat)*Math.PI/360)*Math.min(Math.abs(a.lon-b.lon),360-Math.abs(a.lon-b.lon)));
  if(seconds>20||dist>55)return;
  const parse=x=>{try{return JSON.parse(x.summary||'{}')||{}}catch{return {}}};
  const x=parse(a),y=parse(b);
  if([x,y].some((v,i)=>Array.isArray(v.ids)&&v.ids.includes([b,a][i].ref)))return 'shared';
  const depth=Number.isFinite(x.depth)&&Number.isFinite(y.depth)&&Math.abs(x.depth-y.depth)<=12;
  const consistent=(!x.scale||!y.scale||x.scale===y.scale)&&Math.abs(magnitude(a.detail)-magnitude(b.detail))<=.3;
  return seconds<=2&&dist<=8&&depth&&consistent&&![x,y].some(v=>v.error>10)?'shared':'possible';
}

export function relevance(g,settings={}){
  const e=g.evidence?.[0]||g, text=[g.title,e.detail,e.summary].join(' ');
  const verified=g.verification==='official'||e.verification==='official';
  const watched=!!(g.country&&settings.watches?.includes(g.country)||g.region&&settings.regions?.includes(g.region));
  const effect=/\b(?:confirmed damage|fatalities reported|mass evacuation|tsunami warning|szkody potwierdzone|potwierdzone szkody|state of emergency|widespread outage|ewakuacja)\b|"alert":"(?:orange|red)"/i.test(text);
  const policy=/\b(?:tariffs?|embargo|sanctions?|inflation|exports?|interest rate|central bank|renewable energy|election|blackout|strike|closure|disruption|ceasefire|sankcje|inflacja|decyzja|blokada)\b/iu.test(text);
  const broad=/\b(?:nationwide|widespread|ground stop|all flights|all traffic|all aircraft|all acft|all operations|AP CLSD(?! (?:EXC|TO|FOR|BTN)))\b/i.test(text);
  const m=magnitude(text);
  let urgent=verified&&(effect||g.level===4),eligible=!!(g.level>=2||g.high||policy||watched&&g.independent>1),reason='Znaczenie i kontekst zdarzenia';
  if(g.cat==='earthquake'){
    urgent=verified&&(m>=7||effect);
    eligible=effect||m>=6||m>=5&&watched;
    reason=effect?'Skutki lub ostrzeżenie źródłowe':m>=6?'Skala wymaga oceny':m>=5?'Ocena ekspozycji':m>=3?'Zestawienie regionalne':'Pomiar katalogowy';
  }else if(e.source==='faastatus'){
    eligible=broad&&!/\b(PPR|TRANSIENT|NON SKED|GENERAL AVIATION|DLY|DAILY)\b/i.test(text);
    urgent=verified&&eligible&&effect;
    reason=eligible?'Rozległe ograniczenie ruchu':'Nie potwierdzono szerokich zakłóceń FAA';
  }else if(e.source==='nvd'||e.source==='kevcisa'){
    eligible=e.source==='kevcisa'||g.evidence?.some(x=>x.source==='kevcisa')||false;
    urgent=false;reason=eligible?'Wpis KEV, ekspozycja lokalna nieustalona':'Sama ocena CVSS nie potwierdza ekspozycji';
  }else if(g.cat==='warning'||e.source==='nws'){
    urgent=verified&&(effect||/tornado warning|\bextreme\b|evacuation/i.test(text));
    eligible=urgent||effect;
    reason=eligible?'Ostrzeżenie wymagające weryfikacji':'Ostrzeżenie lokalne';
  }else if(['hfmodels','github','huggingface'].includes(e.source)&&!effect&&!policy)eligible=false;
  const impact=effect?25:policy?18:eligible?6:0;
  return {eligible:eligible||urgent,urgent,impact,watched,verified,reason,
    confidence:g.verification||'unknown',complete:!!(e.url&&e.detail),
    rank:(urgent?200:0)+(eligible?50:0)+impact+(watched?8:0)+(verified?4:0)+Math.min(30,(g.score||0)/4)};
}

// Short indexed slices per category, plus a separate critical lane.
export function pool(db,t,settings={},since=t-36*3600000){
  const read=db.prepare('SELECT * FROM intel_groups WHERE cat=? AND last BETWEEN ? AND ? ORDER BY last DESC LIMIT 20');
  const cats=db.prepare('SELECT DISTINCT cat FROM intel_groups WHERE last>=? LIMIT 64').all(since);
  const rows=db.prepare('SELECT * FROM intel_groups WHERE level>=3 AND last BETWEEN ? AND ? ORDER BY last DESC LIMIT 150').all(since,t);
  rows.push(...db.prepare('SELECT * FROM intel_groups WHERE level=4 AND last BETWEEN ? AND ? ORDER BY last DESC LIMIT 100').all(since,t));
  for(const {cat} of cats)rows.push(...read.all(cat,since,t));
  return [...new Map(rows.map(g=>[g.id,g])).values()].map(g=>{
    g.evidence=JSON.parse(g.evidence);
    g.signal=relevance(g,settings);
    if(g.evidence[0]?.expires<=t)g.signal={...g.signal,eligible:false,urgent:false,reason:'Ostrzeżenie wygasło'};
    return g;
  }).sort((a,b)=>b.signal.rank-a.signal.rank||b.last-a.last);
}
