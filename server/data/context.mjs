// Pick at most one series per source. Only measurements known by the cutoff qualify.
export function picks(db,end,question='',country=''){
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='dx_series'").get())return [];
 if(/eksport|import|\bhs\s*\d/i.test(question))return [tradeSeries(db,question,country,end)].flat();
 const rules=[
  ['US Treasury Fiscal Data',/dług|zadłuż|treasury|debt/i,'Dług federalny USA w rękach inwestorów'],
  ['NY Fed',/gscpi|łańcuch|logist|dostaw/i,'GSCPI'],
  ['Eurostat',/pkb|gospod|bezrob|hicp|inflac|eurostat/i,/pkb/i.test(question)?'PKB realny kw/kw SCA':/bezrob/i.test(question)?'Bezrobocie SA':'HICP r/r'],
  ['IMF PortWatch',/morsk|port|statk|tranzyt/i,'portcalls'],
  ['EIA WPSR',/rop|zapasy/i,'Ropa komercyjna'],['EIA',/gaz|lng/i,'Gaz w magazynach'],['GIE AGSI',/gaz/i,'AGSI full'],['GIE ALSI',/lng/i,'ALSI lngInventory.energy'],
  ['ENTSO-E',/energ|prąd/i,'Day-ahead'],
  ['Open-Meteo',/pogo|temperatur|klimat/i,'temperature_2m_mean']
 ];
 const find=db.prepare(`SELECT s.id FROM dx_series s JOIN dx_jobs j ON j.id=s.job WHERE j.source=? AND s.label LIKE ?
  AND (?='' OR s.geo=?) AND EXISTS(SELECT 1 FROM kg_observations o WHERE o.target=s.id AND o.indexed_at<=? AND o.period_start<=?)
  ORDER BY s.geo IN ('PL','Gdańsk','Warszawa') DESC,s.id LIMIT 1`);
 return rules.flatMap(([source,re,label])=>{
  if(question&&!re.test(question))return [];
  const geo=source==='Eurostat'||source.startsWith('GIE ')?country:'';
  return find.get(source,label,geo,geo,end,end)?.id||[];
 });
}
export function changes(db,end,start){
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='dx_changes'").get())return [];
 return db.prepare(`SELECT c.id,c.at,c.data,c.kind,j.source FROM dx_changes c JOIN dx_jobs j ON j.id=c.job WHERE c.at BETWEEN ? AND ? ORDER BY c.id DESC LIMIT 2`).all(start,end).map(c=>{
  const [,name,program,,,date,url]=JSON.parse(c.data);
  return {key:'change-'+c.id,ts:c.at,title:c.source+' · '+c.kind+' · '+name,detail:'Wykryto zmianę · '+program+(date?' · akt od '+date:''),source:c.source,
   url:/^https:\/\/eur-lex\.europa\.eu\//.test(url)?url:c.source==='OFAC'?'https://ofac.treasury.gov/sanctions-list-service':'https://finance.ec.europa.eu/eu-and-world/sanctions-restrictive-measures/overview-sanctions-and-related-resources_en',verification:'official'};
 });
}
export function tradeSeries(db,q,country,end){
 const reporter=({PL:616,US:842,CN:156,DE:276,FR:250,GB:826,JP:392,KR:410,IN:699})[country];
 const code=q.match(/\bhs\s*(\d{2,6})\b/i)?.[1]??[[/rop[yęa]|crude/i,'2709'],[/lng/i,'271111'],[/węgl/i,'2701'],[/miedz/i,'74'],[/stal/i,'72'],[/pojazd/i,'87'],[/zboż/i,'10']].find(([re])=>re.test(q))?.[1];
 const flow=/eksport/i.test(q)?'X':/import/i.test(q)?'M':'';
 if(!reporter||!code||!flow||q.match(/\bhs\s*\d+/ig)?.length>1||/partner|\b(?:do|z|ze)\s+\p{L}/iu.test(q))return [];
 const unit=/\bkg\b|mas[ay]/i.test(q)?'kg':/ton|eur|pln|ilość/i.test(q)?null:'USD';
 const period=q.match(/\b20\d\d(?:-\d\d)?\b/)?.[0];
 if(!unit||/import/i.test(q)&&/eksport/i.test(q)||period&&(!/^20\d\d(?:-(?:0[1-9]|1[012]))?$/.test(period)||q.match(/\b20\d\d\b/g)?.length!==1))return [];
 const at=period?Date.parse(period+'-01'+(period.length===4?'-01':'')+'T00:00:00Z'):null;
 const row=db.prepare(`SELECT s.id FROM dx_series s JOIN kg_observations o ON s.id=o.target
  WHERE s.job=? AND s.unit=? AND json_extract(dimensions,'$.code')=? AND json_extract(dimensions,'$.flow')=?
  AND json_extract(dimensions,'$.partner')=0 AND o.indexed_at<=? AND o.available_at<=? AND o.period_start<=? AND (? IS NULL OR o.period_start=?)
  ORDER BY o.period_start DESC LIMIT 1`).get('HS'+reporter+(period?.length===4?'A':'M'),unit,code,flow,end,end,end,at,at);
 // A historical period requires an exact observation, never substitute latest.

 return row?.id||[];
}
