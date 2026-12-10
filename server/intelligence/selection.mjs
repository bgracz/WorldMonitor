import { hash,encode,decode,HOUR,DAY } from './storage.mjs';
import { tokens } from './events.mjs';
import { quantities,measureKey } from './numbers.mjs';

const canonical=text=>text.normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/g,'').trim();
const unique=items=>[...new Set(items)].sort();
const terms=text=>unique(tokens(text)).slice(0,32);
function overlap(a,b) {
  const members=new Set(b);
  return a.filter(x=>members.has(x)).length/Math.max(1,new Set([...a,...b]).size);
}
function fact(e) {
  const text=canonical([e.title,e.detail].filter(Boolean).join(' · ').slice(0,460));
  const significant=text.replace(/\b\d{4}-\d{2}-\d{2}\b|\bCVE-\d{4}-\d+\b/gi,' ');
  const numbers=quantities(significant).map(measureKey).filter(Boolean);
  return {id:hash(text),terms:terms(significant),numbers:unique(numbers),official:e.verification==='official',
    source:e.source||'',opposition:/\b(?:zaprzecz\p{L}*|sprostowan\p{L}*|denied|disputes?|contradicts?)\b/iu.test(text)};
}
export function snapshot(group,links=[]) {
  const facts=[...new Map(group.evidence.slice(0,10).map(e=>{const f=fact(e);return [f.id,f];})).values()];
  const state={facts,level:group.level??0,verified:group.verification||'',links:unique(links).slice(0,6)};
  return {...state,key:hash(encode([facts.map(x=>x.id).sort(),state.level,state.verified,state.links]))};
}
export function material(previous,next) {
  if(!previous)return {reason:'pierwsza-analiza',change:24};
  if(next.level!==previous.level)return {reason:next.level>previous.level?'eskalacja':'zmiana-priorytetu',change:30,urgent:next.level>previous.level};
  if(next.verified==='official'&&previous.verified!=='official')return {reason:'potwierdzenie-urzędowe',change:26};
  if(next.links.some(link=>!previous.links.includes(link)))return {reason:'istotne-powiązanie',change:17};
  const knownNumbers=new Set(previous.facts.flatMap(x=>x.numbers));
  const added=next.facts.filter(f=>!previous.facts.some(old=>old.id===f.id));
  if(added.some(f=>f.opposition&&!previous.facts.some(old=>old.opposition&&overlap(f.terms,old.terms)>.44)))
    return {reason:'sprzeczność-źródeł',change:26};
  if(added.some(f=>(f.official||previous.facts.some(old=>overlap(old.terms,f.terms)>=.40))&&
      f.numbers.some(n=>!knownNumbers.has(n))))return {reason:'zmiana-udokumentowanej-wartości',change:24};
  const uniqueFacts=added.filter(f=>f.terms.length>=3&&!previous.facts.some(old=>overlap(f.terms,old.terms)>=.42));
  if(uniqueFacts.some(f=>f.official)||new Set(uniqueFacts.map(f=>f.source)).size>=2)
    return {reason:'nowe-fakty',change:22};
  return {reason:'brak-istotnej-zmiany',change:0};
}

export function priority(group,settings,t,evaluation,last=0) {
  const freshness=Math.max(0,12-Math.floor((t-group.last)/HOUR));
  const oversight=settings.watches.includes(group.country)||settings.regions.includes(group.region);
  const confidence=group.verification==='official'?9:group.verification==='multiple'?5:0;
  const independent=Math.min(5,Math.max(0,(group.independent||1)-1)*2);
  const impact=/^(conflict|geo|energy|economy|finance|trade|humanitarian|earthquake|warning)$/.test(group.cat)?8:0;
  const waited=Math.min(12,Math.max(0,Math.floor((t-(last||group.first||t))/HOUR)));
  const cost=Math.min(8,Math.ceil(Buffer.byteLength(JSON.stringify(group.evidence.slice(0,4).map(e=>[e.title,e.detail])))/280));
  const factors={ważność:(group.level||0)*13,świeżość:freshness,wpływ:impact,zaufanie:confidence,potwierdzenia:independent,
    obserwowane:oversight?12:0,zmiana:evaluation.change,oczekiwanie:waited,koszt:-cost};
  return {score:Object.values(factors).reduce((a,b)=>a+b,0),factors};
}
const sectors=[['geo','politics','conflict','advisory','humanitarian'],
  ['energy','economy','finance','trade','maritime'],['tech','ai','science','cyber','security'],
  ['flood','storm','cyclone','warning','disaster','fire','earthquake']];
export function related(a,b) {
  if(Math.abs(a.last-b.last)>12*HOUR)return false;
  const local=(a.country&&a.country===b.country)||(a.region&&a.region===b.region);
  if(!local)return false;
  const common=terms(a.title).filter(token=>terms(b.title).includes(token));
  return a.cat===b.cat?common.length>=1:common.length>=2&&sectors.some(s=>s.includes(a.cat)&&s.includes(b.cat));
}

export function makeSelection(memory) {
  const {db}=memory;
  const read=db.prepare('SELECT * FROM intel_selection WHERE scope=?');
  const links=db.prepare('SELECT id FROM intel_connections WHERE (a=? OR b=?) AND created>=? ORDER BY created DESC LIMIT 6');
  const evidenceFrom=db.prepare('SELECT body,created FROM intel_document WHERE kind=? AND scope=? AND model!=\'rules\' ORDER BY created DESC LIMIT 1');
  const ledgerFrom=db.prepare(`SELECT ts FROM intel_premium_calls WHERE ts>=? AND
    EXISTS (SELECT 1 FROM json_each(intel_premium_calls.group_keys) WHERE value=?) ORDER BY ts DESC LIMIT 1`);
  function evaluate(scope,group,t,settings,kind='analysis',historicalScope=scope) {
    const row=read.get(scope), current=snapshot(group,kind==='analysis'?links.all(scope,scope,t-2*DAY).map(x=>x.id):[]);
    const prior=evidenceFrom.get(kind,historicalScope);
    const old=decode(row?.accepted)|| (prior?{...snapshot({...group,evidence:decode(prior.body,{evidence:[]}).evidence||[]}),links:current.links}:null);
    const attempted=decode(row?.attempted);
    const interrupted=ledgerFrom.get(t-6*HOUR,scope)?.ts??0;
    let change=material(old,current);
    const duplicateAttempt=attempted&&!material(attempted,current).change;
    if(change.change&&duplicateAttempt)change={reason:'wcześniejsza-próba-bez-zmiany',change:0};
    if(change.change&&((interrupted>(row?.attempted_at||0)&&!(prior?.created>=interrupted))||
      !change.urgent&&row?.attempted_at>t-45*60_000&&row.attempted!==row.accepted))
      change={reason:'przerwa-po-ostatniej-próbie',change:0};
    const ranking=priority(group,settings,t,change,prior?.created);
    return {scope,group,current,...change,...ranking,critical:group.level===4&&
      (change.urgent||change.reason==='pierwsza-analiza'||change.reason==='potwierdzenie-urzędowe')&&group.last>t-6*HOUR};
  }
  function record(item,t,reason=item.reason) {
    db.prepare(`INSERT INTO intel_selection(scope,touched,reason,score,factors) VALUES(?,?,?,?,?)
      ON CONFLICT(scope) DO UPDATE SET touched=excluded.touched,reason=excluded.reason,score=excluded.score,factors=excluded.factors`)
      .run(item.scope,t,reason,item.score,encode(item.factors));
  }
  function attempt(item,t,accepted,reason) {
    record(item,t,reason);
    const encoded=encode(item.current);
    db.prepare('UPDATE intel_selection SET attempted_at=?,attempted=?,accepted=CASE WHEN ? THEN ? ELSE accepted END WHERE scope=?')
      .run(t,encoded,Number(accepted),encoded,item.scope);
  }
  function overview(t) {
    const recent=db.prepare(`SELECT s.scope,s.reason,s.score,s.factors,s.touched,g.title FROM intel_selection s
      LEFT JOIN intel_groups g ON g.id=s.scope ORDER BY s.touched DESC,s.score DESC LIMIT 12`).all()
      .map(x=>({...x,factors:decode(x.factors,{})}));
    const day=Math.floor(t/DAY);
    const counters=db.prepare('SELECT candidates,unchanged FROM intel_screen_daily WHERE day=?').get(day)??{candidates:0,unchanged:0};
    const reasons=db.prepare('SELECT reason,count(*) n FROM intel_selection WHERE touched>=? GROUP BY reason ORDER BY n DESC LIMIT 10').all(day*DAY);
    return {...counters,recent,reasons};
  }
  function screen(items,t) {
    memory.transaction(()=>{
      for(const item of items)record(item,t);
      db.prepare(`INSERT INTO intel_screen_daily VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET
          candidates=candidates+excluded.candidates,unchanged=unchanged+excluded.unchanged`)
        .run(Math.floor(t/DAY),items.length,items.filter(x=>x.reason==='brak-istotnej-zmiany').length);
    });
  }
  return {evaluate,attempt,screen,record,overview};
}
