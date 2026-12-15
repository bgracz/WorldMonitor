import {relevance as signal} from './relevance.mjs';
import {picks,changes as listChanges} from '../data/context.mjs';
import {setImmediate as yieldLoop} from 'node:timers/promises';
import {DAY,decode} from './storage.mjs';
import {tokens} from './events.mjs';

export const domains={
  'Geopolityka':['geo','conflict','politics','security','advisory','humanitarian','world','europe','poland'],
  'Gospodarka i rynki':['economy','finance'],
  'Energia i surowce':['energy'],
  'Handel i transport':['trade','transport','maritime','aviation'],
  'Technologia i AI':['tech','ai','science','space'],
  'Cyberbezpieczeństwo':['cyber'],
  'Środowisko i infrastruktura':['climate','earthquake','disaster','cyclone','tsunami','flood','fire','storm','warning','volcano','temperature','drought','health']
};
const byCat=new Map(Object.entries(domains).flatMap(([name,cats])=>cats.map(c=>[c,name])));
const day=t=>new Date(t).toISOString().slice(0,10);
const number=n=>new Intl.NumberFormat('pl-PL',{maximumFractionDigits:6,useGrouping:false}).format(n);
const validUrl=s=>/^https?:\/\//i.test(s);
const rules=[
  [/(?:sanctions?|sankcj|ceasefire|rozejm|treaty|wybor|election|embargo|regulat|central bank|interest rate|stóp procent|taryf|tariffs?|government|parliament|european union)/iu,'decyzje polityczne lub gospodarcze'],
  [/(?:supply|shortage|prices?|exports?|imports?|\boil\b|\bgas\b|energy|dostaw|handel|trading|inflation|inflac|ropa|gazu)/iu,'rynek lub podaż'],
  [/(?:closure|disrupt|blockade|shut down|outage|zamkni|zakłóc|strajk|strike|evacuat|ewakuac|blackout)/iu,'zakłócenie lub działania ochronne']
];
const crisis=/\b(?:catastrophic|tsunami warning|extreme|mass evacuation|state of emergency|major disaster|disaster declaration|klęski żywiołowej|stan wyjątkowy|red alert)\b/iu;
export function relevance(g,end,settings,previous,linked) {
  const e=g.evidence[0],text=g.title+' '+e.detail;
  if(e.expires<=end||(g.cat==='earthquake'||e.source==='nws')&&!signal(g,settings).eligible)return null;
  const signals=rules.filter(([re])=>re.test(text)).map(x=>x[1]);
  const hazard=g.verification==='official'&&(crisis.test(text)||e.source==='gdacs'&&/\bred\b/i.test(text)||
    g.cat==='earthquake'&&/\bM(?:agnitude)?\s*[789](?:\.|\b)/i.test(text));
  const limitedWarning=g.cat==='warning'&&e.source==='nws'&&
    !/\b(?:mass evacuation|state of emergency|disaster declaration|confirmed catastrophic damage)\b/i.test(e.detail||'');
  const disaster=hazard&&!limitedWarning;
  const exploited=e.source==='kevcisa'||/actively exploited|exploited in the wild|aktywne wykorzyst|masowo wykorzystywan/iu.test(text);
  if(g.cat==='cyber'&&/\bCVE[ -]/i.test(text)&&!exploited&&!signals.includes(rules[2][1]))return null;
  if(g.cat==='aviation'&&e.source==='faastatus'){
    // FAA "Airport Closures" also contains restrictions on selected flights.
    // The airport name alone says nothing about the scale of disruption.
    const notice=e.detail||'';
    const restricted=/\b(?:PPR|TRANSIENT|NON SKED|GENERAL AVIATION|DLY|DAILY)\b|\b(?:CLSD|CLOSED) TO (?!ALL\b)/i.test(notice);
    const broad=/\b(?:nationwide|widespread|ground stop|all flights|all traffic|all aircraft|all acft|all operations)\b/i.test(notice);
    const closed=/international airport/i.test(notice)&&/\b(?:AP CLSD|airport closed)\b(?! (?:EXC|TO|FOR|BTN)\b)/i.test(notice);
    if(restricted||!(broad||closed))return null;
  }
  if(g.cat==='warning'&&!hazard&&!signals.includes(rules[2][1]))return null;
  if(g.cat==='earthquake'&&!disaster&&g.level<3||['github','huggingface','hf'].includes(e.source)&&!signals.length)return null;
  if(['world','europe','poland','ai','science','space'].includes(g.cat)&&!signals.length&&g.independent<2&&!g.level)return null;
  const reasons=[...signals];
  let score=Math.min(g.score,70)*.36+Math.max(0,14-(end-g.last)/DAY*5)+signals.length*10;
  if(['energy','economy','trade','finance','geo','politics','conflict'].includes(g.cat)){score+=11;reasons.push('znaczenie przekrojowe');}
  if(['maritime','trade','transport'].includes(g.cat)&&/\b(?:loading|shipping|exports?|cargo|tankers?|container ports?|imports?|freight)\b/i.test(text)){
    score+=15;reasons.push('przepływ towarów');
  }
  if(g.verification==='official'){score+=8;reasons.push('źródło urzędowe');}
  if(g.independent>1){score+=Math.min(10,3*g.independent);reasons.push('różni wydawcy');}
  if(disaster||exploited){score+=disaster?(g.cat==='warning'?17:80):25;reasons.push(disaster?'wysoka skala w komunikacie':'udokumentowane wykorzystanie');}
  if(settings.watches.includes(g.country)||settings.regions.includes(g.region)){score+=10;reasons.push('obserwowany obszar');}
  if(limitedWarning){score-=24;reasons.push('lokalne ostrzeżenie bez potwierdzonego wpływu przekrojowego');}
  if(linked.has(g.id)){score+=9;reasons.push('wspólny podmiot z inną domeną');}
  const prior=previous?.get(g.id);
  const change=!previous?'':!prior?'nowy w wyborze':prior.title!==g.title||prior.level!==g.level?'aktualizacja materiału':'kontynuacja';
  if(prior)score+=change==='kontynuacja'?-14:7;
  if(!reasons.length&&score<21)return null;
  return {...g,theme:byCat.get(g.cat),relevance:Math.round(score),reasons,change,disaster};
}
function crossDomain(db,start,end) {
  // The actual shared entity and two source records are required. No free-text edge rationale.
  const rows=db.prepare(`SELECT r.id,r.type,r.quality,r.status,substr(r.a,7) x,substr(r.b,7) y,n.name,n.type entityType
    FROM kg_relations r INDEXED BY kg_edge_recent
    CROSS JOIN kg_mentions m INDEXED BY kg_mentions_subject ON m.subject=r.a CROSS JOIN kg_mentions z ON z.subject=r.b AND z.entity=m.entity
    JOIN kg_entities n ON n.id=m.entity
    WHERE r.updated BETWEEN ? AND ? AND r.type IN ('SAME_TOPIC','RELATED_TO')
    AND r.status IN ('udokumentowana','ograniczona') AND r.a LIKE 'group:%' AND r.b LIKE 'group:%' AND r.quality>=60 AND m.seen<=? AND z.seen<=?
    AND n.type IN ('COMPANY','ORGANIZATION','PORT','COMMODITY','TRANSPORT_ROUTE','MARKET_INSTRUMENT')
    ORDER BY r.updated DESC LIMIT 80`).all(start,end,end,end);
  return rows.sort((a,b)=>b.quality-a.quality);
}

const series=['fred:SP500','fred:NASDAQCOM','nbp:EUR/PLN','nbp:USD/PLN','ecb:EUR/USD','fred:DCOILBRENTEU','fred:DCOILWTICO','fred:DHHNGSP',
 'fred:DFF','fred:DGS10','fred:CPIAUCSL','fred:UNRATE','fred:DJIA','fred:VIXCLS','fred:NIKKEI225','coinbase:BTC/USD'];
export function indicators(db,end,weekly,only=null,period=null) {
  const ports=db.prepare("SELECT target FROM kg_observations WHERE metric='calls' AND indexed_at<=? AND period_start<=? AND period_start>=?-14*86400000 ORDER BY period_start DESC,value DESC LIMIT 5").all(end,end,end);
  const get=db.prepare(`SELECT o.*,e.url,e.title FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
    WHERE o.target=? AND o.metric=coalesce(?,o.metric) AND o.period_start<=? AND o.indexed_at<=?
    AND coalesce(o.available_at,o.indexed_at)<=? ORDER BY o.period_start DESC,o.fetched_at DESC,o.indexed_at DESC,o.rowid DESC LIMIT 18`);
  const result=[];
  for(const key of new Set(only??[...series,...picks(db,end),...ports.map(x=>x.target)])) {
    const [a,...rest]=get.all(key,key.startsWith('port:')?'calls':null,period?Date.parse(period+(period.length===4?'-01-01':'-01')+'T00:00:00Z'):end,end,end);
    if(!a||period&&!new Date(a.period_start).toISOString().startsWith(period)||!validUrl(a.url))continue;
    const b=rest.find(r=>r.period_start<a.period_start&&(!weekly||a.frequency!=='daily'||r.period_start<=a.period_start-7*DAY)&&
      ['unit','currency','metric','frequency','source'].every(k=>r[k]===a[k]));
    const stale=end-a.period_start>DAY*({annual:730,monthly:100,quarterly:185,weekly:23}[a.frequency]||(key.startsWith('dx:')?15:4));
    const unit=({'index-point':'pkt',percent:'%','USD/bbl':'USD za baryłkę','port-call':'zawinięć'})[a.unit]||a.unit;
    const diff=b?Number((a.value-b.value).toFixed(8)):null;
    const deltaUnit=unit==='%'?'p.p.':unit;
    const calc=b?{id:a.id+'-'+b.id,operation:'difference',a:a.value,b:b.value,unit:deltaUnit,value:diff}:null;
    const detail=number(a.value)+' '+unit+' · pomiar '+day(a.period_start)+(b?' · zmiana '+number(diff)+' '+deltaUnit+' względem '+day(b.period_start):'')+(stale?' · historyczny':'');
    result.push({target:key,title:a.title,source:a.source,ts:a.period_start,available:a.available_at,indexed:a.indexed_at,frequency:a.frequency,
      unit,value:a.value,prior:b?.value,priorAt:b?.period_start,priorUrl:b?.url,calc,stale,
      proof:{title:a.title,source:a.source,url:a.url,key:a.id,detail,ts:a.period_start,measured:a.period_start,verification:key.startsWith('dx:')?a.quality:'official',calc}});
  }
  return result;
}
function similar(a,b) {
  if(a.id===b.id)return true;
  if(a.cat==='warning'&&b.cat==='warning'){
    const area=g=>g.evidence[0].detail?.split(' · ')[0]||'';
    const states=g=>g.evidence[0].source==='nws'?[...area(g).matchAll(/, ([A-Z]{2})(?=;|$)/g)].map(m=>m[1]):[];
    const overlap=area(a)&&area(a)===area(b)||states(a).some(state=>states(b).includes(state));
    return a.country===b.country&&overlap&&a.title===b.title&&Math.abs(a.last-b.last)<DAY;
  }
  const terms=tokens(a.title),other=new Set(tokens(b.title));
  return a.title===b.title||terms.length>=4&&terms.filter(x=>other.has(x)).length>=Math.max(4,.59*Math.min(terms.length,other.size));
}
export async function buildBriefing(memory,j,end,settings=memory.settings()) {
  const db=memory.db,mode=j.payload.mode||'morning',weekly=mode==='weekly',start=end-(weekly?7:1)*DAY;
  const base=mode==='morning'?'evening':weekly?'weekly':'morning';
  const prev=db.prepare("SELECT * FROM intel_document WHERE kind='brief' AND scope=? AND period_end<? AND created<=? AND coalesce(json_extract(body,'$.sections.retrospective'),0)=0 ORDER BY created DESC LIMIT 1").get(base,end,end);
  const past=prev&&decode(prev.body,{}).sections;
  const previous=prev?new Map((past?.group||[]).map(g=>[g.id,g])):null;
  const hasGraph=!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='kg_relations'").get();
  const links=hasGraph?crossDomain(db,start,end):[],linked=new Set(links.flatMap(x=>[x.x,x.y]));
  await yieldLoop();
  const pool=new Map();
  const add=rows=>{
    for(const row of rows){
      if(pool.has(row.id)||!byCat.has(row.cat))continue;
      const evidence=decode(row.evidence,[]).filter(e=>validUrl(e.url)&&e.ts<=end&&(!e.published||e.published<=end));
      if(!evidence.length)continue;
      const scored=relevance({...row,evidence},end,settings,previous,linked);
      if(scored)pool.set(row.id,scored);
    }
  };
  const query=db.prepare('SELECT * FROM intel_groups WHERE cat=? AND last BETWEEN ? AND ? AND updated<=? ORDER BY last DESC LIMIT 24');
  const regional=db.prepare('SELECT * FROM intel_groups WHERE region=? AND last BETWEEN ? AND ? AND updated<=? ORDER BY last DESC LIMIT 18');
  for(const cats of Object.values(domains)){
    for(const cat of cats) {
      // Weekly samples cover the whole period instead of just the final news cycle.
      for(let t=start;t<end;t+=DAY)add(query.all(cat,t,t+DAY,end));
      await yieldLoop();
    }
    await yieldLoop();
  }
  for(const region of ['Europe','Asia','Americas','Africa','Oceania'])add(regional.all(region,start,end,end));
  add(db.prepare('SELECT * FROM intel_groups WHERE level=4 AND last BETWEEN ? AND ? AND updated<=? ORDER BY last DESC LIMIT 80').all(start,end,end));
  const lookup=db.prepare('SELECT * FROM intel_groups WHERE id=? AND last BETWEEN ? AND ? AND updated<=?');
  for(const id of linked)add(lookup.all(id,start,end,end));
  const ranked=[...pool.values()].sort((a,b)=>b.relevance-a.relevance||b.last-a.last||a.id.localeCompare(b.id));
  const selected=[],limit=weekly?22:mode==='morning'?11:14;
  function pick(g) {
    if(!g||selected.length>=limit)return;
    const match=selected.find(x=>similar(g,x));
    if(match){
      if(match.id!==g.id&&g.cat==='warning'&&match.evidence.length<3&&!match.evidence.some(e=>e.key===g.evidence[0].key))match.evidence.push(g.evidence[0]);
      return;
    }
    // A warning severity describes the hazard, not measured damage. Keep individual alerts in Natural Events.
    if(g.cat==='warning'&&selected.some(x=>x.cat===g.cat&&x.title===g.title&&x.country===g.country)&&!/(?:mass evacuation|state of emergency|disaster declaration)/i.test(g.evidence[0].detail))return;
    if(g.evidence[0].source==='faastatus'&&selected.some(x=>x.evidence[0].source==='faastatus'))return;
    if(!g.disaster&&selected.filter(x=>x.theme===g.theme).length>=(weekly?5:3))return;
    selected.push(g);
  }
  ranked.filter(x=>x.disaster).slice(0,4).forEach(pick);
  for(const name of Object.keys(domains))pick(ranked.find(x=>x.theme===name));
  const connections=[];
  for(const link of links){
    const a=pool.get(link.x),b=pool.get(link.y);
    if(!a||!b||a.theme===b.theme||connections.some(c=>c.name===link.name||c.id===link.id))continue;
    pick(a);pick(b);
    if(selected.includes(a)&&selected.includes(b))connections.push(link);
    if(connections.length>=3)break;
  }
  const diverse=new Set(selected.map(g=>g.region));
  for(const g of ranked)if(g.region&&!diverse.has(g.region)){pick(g);diverse.add(g.region);}
  for(const g of ranked){if(selected.length>=limit)break;pick(g);}
  selected.sort((a,b)=>b.relevance-a.relevance);
  // Lead with different domains while keeping each exceptional catastrophe visible.
  const fronts=new Set();
  for(let i=0;i<Math.min(3,selected.length);i++){
    if((!selected[i].disaster||selected[i].cat==='warning')&&fronts.has(selected[i].theme)){
      const next=selected.findIndex((g,k)=>k>i&&!fronts.has(g.theme));
      if(next>i)selected.splice(i,0,...selected.splice(next,1));
    }
    fronts.add(selected[i].theme);
  }
  await yieldLoop();
  const metrics=hasGraph?indicators(db,end,weekly):[];
  // Put representative themes and key metrics into the first 24 IDs.
  // Never renumber a citation between the full local paper and the wire prefix.
  const proofs=[];
  function register(e){
    const item={...e,id:'E'+(proofs.length+1)};
    proofs.push(item);
    return item.id;
  }
  const group=selected.map(({id,title,cat,country,region,level,relevance,reasons,change,revision,last,event_key})=>({
    id,title,cat,country,region,level,relevance,reasons,change,revision,ts:last,eventKey:event_key
  }));
  const quotes=metrics.map(({proof,...m})=>m);
  const leads=[...new Set([...group.slice(0,3),...Object.keys(domains).map(name=>group.find(g=>byCat.get(g.cat)===name)).filter(Boolean)])];
  for(const g of leads)g.ref=register(pool.get(g.id).evidence[0]);
  for(const proof of listChanges(db,end,start))register(proof);
  const indicatorsFirst=[0,1,2,3,5,6,...metrics.flatMap((m,i)=>m.target.startsWith('dx:')?[i]:[]).slice(0,4),7,8,9,16].filter(i=>metrics[i]);
  for(const i of indicatorsFirst)quotes[i].ref=register(metrics[i].proof);
  for(const g of group)g.ref??=register(pool.get(g.id).evidence[0]);
  quotes.forEach((q,i)=>{q.ref??=register(metrics[i].proof);});
  selected.forEach((g,i)=>{group[i].more=g.evidence.slice(1,3).map(register);});
  const updates=group.filter(g=>prev&&g.ts>prev.period_end&&g.change!=='kontynuacja').map(g=>g.ref);
  const changes=quotes.filter(q=>prev&&past?.quotes?.some(old=>old.target===q.target&&old.ts<q.ts)).map(q=>q.ref);
  const context=connections.filter(link=>[link.x,link.y].every(id=>Number(group.find(g=>g.id===id).ref.slice(1))<=24)).map(link=>link.name+' · '+link.type+' · '+link.status+' · wspólny podmiot materiałów '+group.find(g=>g.id===link.x).ref+' i '+group.find(g=>g.id===link.y).ref+'. Bez potwierdzenia wpływu.');
  if(prev)context.push('Porównanie z '+prev.title+' ('+day(prev.period_end)+'). Późniejsze materiały w wyborze: '+updates.join(', '));
  const prior=db.prepare("SELECT body FROM intel_document WHERE kind='analysis' AND scope=? AND model='openai/gpt-oss-120b' AND created<=? AND created>=? ORDER BY created DESC LIMIT 1");
  for(const g of selected){
    const d=decode(prior.get(g.id,end,end-7*DAY)?.body,{});
    const p=d.interpretation?.find(x=>x.refs?.length&&x.refs.every(ref=>{
      const old=d.evidence?.find(e=>e.id===ref);
      return old&&g.evidence.some(e=>e.key===old.key&&e.title===old.title&&e.detail===old.detail);
    }));
    if(p)context.push('Poprzednia interpretacja, bez niezależnej weryfikacji: '+p.text);
    if(context.length>=3)break;
  }
  const movers=quotes.filter(q=>!q.stale&&q.calc&&q.ts>=start&&q.calc.value!==0&&q.unit!=='zawinięć').slice(0,3);
  const lead=group.slice(0,2).map(g=>g.title+' ['+g.ref+']').join(' • ');
  const moves=movers.map(q=>q.title+' '+(q.calc.value>0?'+':'')+number(q.calc.value)+' '+q.calc.unit+' ('+day(q.ts)+') ['+q.ref+']').join(', ');
  const summary=group.length?lead+(moves?' · Zmiany dostępnych odczytów względem wcześniejszych pomiarów — '+moves+'.':''):'Brak wystarczającego pokrycia tematów w tym okresie.';
  const coverage=Object.entries(domains).map(([name,cats])=>({name,refs:group.filter(g=>cats.includes(g.cat)).map(g=>g.ref)}));
  return {job:j,kind:'brief',scope:mode,title:j.payload.title||({morning:'Morning Briefing',evening:'Evening Briefing',weekly:'Weekly Intelligence Report'})[mode],
    start,end,evidence:proofs,summary,context,sections:{version:'brief-1',group,quotes,connections,updates,changes,
      comparison:prev?{id:prev.id,title:prev.title,end:prev.period_end}:null,
      previousReports:prev?[prev.id]:[],domains:coverage,
      watch:group.filter(g=>g.level>=3||g.reasons.length>1).slice(0,4).map(g=>({ref:g.ref,reason:g.reasons.join(', ')})),
      retrospective:!!j.payload.retrospective}};
}
