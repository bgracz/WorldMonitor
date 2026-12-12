// Pick at most one series per source. Only measurements known by the cutoff qualify.
export function picks(db,end,question='',country=''){
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='dx_series'").get())return [];
 const rules=[
  ['NY Fed',/gscpi|łańcuch|logist|dostaw/i,'GSCPI'],
  ['Eurostat',/pkb|gospod|bezrob|hicp|inflac|eurostat/i,/pkb/i.test(question)?'PKB realny kw/kw SCA':/bezrob/i.test(question)?'Bezrobocie SA':'HICP r/r'],
  ['IMF PortWatch',/morsk|port|statk|tranzyt/i,'portcalls'],
  ['EIA WPSR',/rop|zapasy/i,'Ropa komercyjna'],['EIA',/gaz|lng/i,'Gaz w magazynach'],['GIE AGSI',/gaz/i,'AGSI full'],['GIE ALSI',/lng/i,'ALSI lngInventory.energy'],
  ['ENTSO-E',/energ|prąd/i,'Day-ahead'],['UN Comtrade',/eksport|import|handel/i,'%'],
  ['Open-Meteo',/pogo|temperatur|klimat/i,'temperature_2m_mean']
 ];
 const find=db.prepare(`SELECT s.id FROM dx_series s JOIN dx_jobs j ON j.id=s.job WHERE j.source=? AND s.label LIKE ?
  AND (?='' OR s.geo=?) AND EXISTS(SELECT 1 FROM kg_observations o WHERE o.target=s.id AND o.indexed_at<=? AND o.period_start<=?)
  ORDER BY s.geo IN ('PL','Gdańsk','Warszawa') DESC,s.id LIMIT 1`);
 return rules.flatMap(([source,re,label])=>{
  if(question&&!re.test(question))return [];
  const geo=source==='Eurostat'?country:'';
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
