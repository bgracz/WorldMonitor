import {createHash} from 'node:crypto';
import {publishedAssociations} from '../statistics/publication.mjs';
import {DAY} from '../statistics/policy.mjs';

export const PACK_VERSION='reasoning-v1';
const safeId=value=>typeof value==='string'&&/^[\w:/.-]{1,140}$/u.test(value);
const factId=(id,entity,predicate)=>'F'+createHash('sha256').update(JSON.stringify([id,entity,predicate])).digest('hex').slice(0,20);
function url(value){
  try{
    const destination=new URL(value);
    return destination.protocol==='https:'&&!destination.username&&!destination.password?destination.href:null;
  }catch{return null;}
}
const comparable=['entity','predicate','period','periodEnd'];
const unknownOrigin='media-origin-undetermined';
const originOf=f=>f.origin&&f.origin!==unknownOrigin?f.origin:null;

export function assessEvidence(facts) {
  const identities=new Set(),origins=new Set(),issues=[];
  for(const fact of facts){
    if(fact.fingerprint&&identities.has(fact.fingerprint))continue;
    if(fact.fingerprint)identities.add(fact.fingerprint);
    if(originOf(fact))origins.add(fact.origin);
  }
  for(const [i,a] of facts.entries())for(const b of facts.slice(i+1)){
    if(issues.length>=6||!originOf(a)||!originOf(b)||a.origin===b.origin||
      a.fingerprint&&a.fingerprint===b.fingerprint||!comparable.every(k=>a[k]!=null&&a[k]===b[k]))continue;
    let kind=null;
    if(a.unit!==b.unit||a.currency!==b.currency)kind='incompatible-units';
    else if(a.value!=null&&b.value!=null&&a.value!==b.value)kind='different-values';
    else if(a.status&&b.status&&a.status!==b.status)kind='different-statuses';
    else if(a.eventAt&&b.eventAt&&a.eventAt!==b.eventAt)kind='different-event-times';
    else if(a.place&&b.place&&a.place!==b.place)kind='different-locations';
    else if(a.cause&&b.cause&&a.cause!==b.cause)kind='different-reported-causes';
    if(kind)issues.push({kind,facts:[a.id,b.id],resolved:false});
  }
  return {distinctFingerprints:identities.size,knownOrigins:[...origins],issues};
}

function eventFact(row,entity,predicate='source-report'){
  if(!url(row.url))return null;
  return {id:factId(row.id,entity,predicate),evidence:row.id,entity,predicate,kind:'source-report',
    label:row.title,detail:row.excerpt,source:row.source,url:url(row.url),
    origin:row.origin,fingerprint:row.fingerprint,published:row.published_at,observed:row.measured_at,
    eventAt:row.event_at,fetched:row.fetched_at,available:row.available_at,indexed:row.indexed_at,
    quality:row.quality,revision:row.version,scope:'twierdzenie źródła'};
}

function observationFact(row,config,result,profile,weekly){
  if(!url(row.url)||!Number.isFinite(result.value))return null;
  const fact=eventFact(row,config.target,config.metric);
  const change=weekly?result.weeklyChange:result.change;
  return {...fact,kind:'measurement',label:config.name,scope:config.calendar,value:result.value,
    currency:config.currency,unit:config.unit,observed:result.period,
    period:result.period,periodEnd:result.periodEnd,qualification:profile.status,revision:row.supersedes,
    comparison:{baseline:result.baseline.median,window:result.baseline.count,
      periodStart:result.baseline.from,periodEnd:result.baseline.to,reference:result.baseline.latestEvidence,
      change:change?.absolute??null,previous:change?.previous??null,
      pp:change?.percentagePoints??null,slopePerDay:result.trend.slopePerDay,rSquared:result.trend.rSquared,anomaly:result.signal?.method??null},
    limits:profile.issues};
}

const eligible='e.indexed_at<=? AND coalesce(e.available_at,e.indexed_at)<=? AND (e.published_at IS NULL OR e.published_at<=?)';
const timeArgs=at=>[at,at,at];
const normalize=value=>value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');
const mentionsName=(question,config)=>{
  const candidates=[config.name?.split(' · ')[0],config.target.split(':')[1]].filter(s=>s&&s.length>=4&&!/^[a-f0-9]{32}$/i.test(s));
  const words=' '+normalize(question).replace(/[^\p{L}\p{N}/-]+/gu,' ')+' ';
  return candidates.some(s=>words.includes(' '+normalize(s)+' '))||
    config.target==='fred:DCOILBRENTEU'&&/\bbrent\b/i.test(question)||
    config.target==='fred:DCOILWTICO'&&/\bwti\b/i.test(question);
};

export function reasoningPacket(db,{scope,entity,groups=[],question='',cutoff=Date.now(),overview=false,weekly=false,statisticalEvidence=false}={}){
  const subjects=[...new Set([scope,...groups.map(g=>g.id)].filter(safeId))].slice(0,5).map(x=>'group:'+x);
  const related=db.prepare(`SELECT e.*,e.id AS proof,n.id,n.name FROM kg_mentions m
    JOIN kg_entities n ON n.id=m.entity JOIN kg_evidence e ON e.id=m.evidence
    WHERE m.subject=? AND m.seen<=? AND ${eligible}
    AND n.type NOT IN ('OBSERVATION','EVENT_GROUP','CLAIM','TOPIC')
    ORDER BY n.confidence DESC,m.entity LIMIT 12`);
  const anchors=new Map(),reports=[],historical=[],links=[];
  if(safeId(entity))anchors.set(entity,entity);
  for(const subject of subjects){
    for(const row of related.all(subject,cutoff,...timeArgs(cutoff))){
      // Evidence id and resolved subject id are separate names in this query.
      if(anchors.size>=12)break;
      anchors.set(row.id,row.name);
      const event=eventFact({...row,id:row.proof},row.id);
      if(event)reports.push(event);
    }
  }
  const earlier=db.prepare(`SELECT m.subject,e.* FROM kg_mentions m INDEXED BY kg_mentions_recent
    JOIN kg_evidence e ON e.id=m.evidence
    WHERE m.entity=? AND m.seen<? AND m.seen>=? AND ${eligible}
    ORDER BY m.seen DESC LIMIT 10`);
  const validPrevious=new Set(subjects);
  for(const anchor of [...anchors.keys()].slice(0,6)){
    for(const row of earlier.all(anchor,cutoff,cutoff-90*DAY,...timeArgs(cutoff))){
      if(historical.length>=6)break;
      if(validPrevious.has(row.subject)||!row.subject.startsWith('group:'))continue;
      validPrevious.add(row.subject);
      const event=eventFact(row,anchor);
      if(!event)continue;
      historical.push(event);
      const shared=reports.find(r=>r.entity===anchor&&r.evidence!==event.evidence&&originOf(r)&&originOf(event)&&
        r.origin!==event.origin&&(!r.fingerprint||r.fingerprint!==event.fingerprint));
      if(shared)links.push({entity:anchor,kind:'shared-entity',supports:[shared.id,event.id],causal:false});
    }
  }
  const readStats=db.prepare(`SELECT configuration,profile,result FROM si_state
    WHERE result IS NOT NULL AND stamp<=? ORDER BY (json_extract(result,'$.signal.method') IS NOT NULL) DESC,stamp DESC LIMIT 64`);
  const proof=db.prepare(`SELECT e.*,o.supersedes FROM kg_evidence e JOIN kg_observations o ON o.evidence=e.id
    WHERE e.id=? AND ${eligible} AND o.indexed_at<=? AND o.period_end<=?
    AND coalesce(o.fetched_at,o.indexed_at)<=? AND coalesce(o.available_at,o.indexed_at)<=? LIMIT 1`);
  const separate=db.prepare(`SELECT e.*,o.value,o.unit,o.currency,o.period_start,o.period_end,o.supersedes FROM kg_observations o
    JOIN kg_evidence e ON e.id=o.evidence WHERE o.target=? AND o.metric=? AND o.source<>?
    AND o.period_start=? AND o.period_end=? AND o.frequency=? AND ${eligible}
    AND o.indexed_at<=? AND coalesce(o.fetched_at,o.indexed_at)<=? AND coalesce(o.available_at,o.indexed_at)<=?
    ORDER BY coalesce(o.fetched_at,-1) DESC,o.indexed_at DESC,o.rowid DESC LIMIT 8`);
  const statistics=[];
  const opposing=[];
  for(const row of readStats.all(cutoff)){
    if(statistics.length>=6)break;
    const cfg=JSON.parse(row.configuration),result=JSON.parse(row.result),profile=JSON.parse(row.profile);
    if(!anchors.has(cfg.target)&&!mentionsName(question,cfg)&&!overview)continue;
    if(cutoff-result.periodEnd>cfg.freshDays*DAY)continue;
    const record=proof.get(result.evidence,...timeArgs(cutoff),cutoff,cutoff,cutoff,cutoff);
    if(record){
      const fact=observationFact(record,cfg,result,profile,weekly);
      if(!fact)continue;
      statistics.push(fact);
      const seen=new Set([fact.origin]);
      for(const row of separate.all(cfg.target,cfg.metric,cfg.source,result.period,result.periodEnd,cfg.frequency,
        ...timeArgs(cutoff),cutoff,cutoff,cutoff)){
        if(opposing.length>=4||!row.origin||row.origin===unknownOrigin||seen.has(row.origin))continue;
        const extra=eventFact(row,cfg.target,cfg.metric);
        if(!extra)continue;
        seen.add(row.origin);
        opposing.push({...extra,kind:'measurement',period:row.period_start,periodEnd:row.period_end,
          value:row.value,unit:row.unit,currency:row.currency,scope:'odczyt innego dostawcy. Zgodność metodologii niepotwierdzona'});
      }
    }
  }
  const associations=statisticalEvidence?publishedAssociations(db,cutoff,configs=>overview||configs.some(cfg=>
    anchors.has(cfg.target)||mentionsName(question,cfg))).flatMap(item=>{
    const {test,result}=item;
    const link=url(item.evidence.at(-1)?.url);
    if(!link)return [];
    return [{id:factId(item.id,item.target_a,'statistical-association'),evidence:item.id,entity:item.target_a,
      predicate:'statistical-association',kind:'statistical-association',label:item.name,detail:'Zwalidowane powiązanie statystyczne',
      source:'GlobalPulse Statistical Intelligence',url:link,indexed:item.created,scope:'wynik statystyczny',
      period:test.validation.first,periodEnd:test.validation.last,method:test.method,lag:test.lag,
      frequency:result.frequency,transformation:result.transformation,coefficient:test.validation.r,
      sample:test.validation.n,adjusted:test.admission.adjusted,knowledgeId:item.id,study:item.study,proofs:item.evidence.length,
      limits:result.limitations}];
  }):[];
  const unique=new Map();
  const materials=new Set();
  for(const f of [...associations,...statistics,...opposing,...reports,...historical]){
    const signature=f.fingerprint||f.evidence;
    if(unique.size>=14)break;
    if(unique.has(f.id)||materials.has(signature))continue;
    unique.set(f.id,f);
    materials.add(signature);
  }
  const facts=[...unique.values()];
  const assessment=assessEvidence(facts);
  const aligned=links.filter(link=>link.supports.every(id=>unique.has(id))).slice(0,5);
  const useful=facts.some(f=>f.comparison?.previous||f.kind==='statistical-association')||aligned.length>0||assessment.issues.length>0;
  return {version:PACK_VERSION,cutoff,question,facts,entities:[...anchors].map(([id,name])=>({id,name})),
    changes:statistics.filter(f=>f.comparison.change!==null&&unique.has(f.id)).map(f=>f.id),
    historical:historical.filter(f=>unique.has(f.id)).map(f=>f.id),
    ...assessment,links:aligned,useful,associations,statisticalEvidence,opposing:opposing.filter(f=>unique.has(f.id)).map(f=>f.id),
    alternatives:aligned.length?['Wspólna encja może występować w niezależnych kontekstach.']:[],
    gaps:[...(!useful?['Brak zweryfikowanego odniesienia, odchylenia lub nowego powiązania.']:[]),
      ...(assessment.knownOrigins.length<2?['Brak dwóch potwierdzonych niezależnych źródeł.']:[])],
    limit:'Powiązanie czasowe ani wspólna encja nie wykazują przyczynowości.'};
}

export function evidenceFromPacket(packet) {
  return packet.facts.map(f=>({key:f.evidence,graphFact:true,source:f.source,title:f.label,detail:f.detail,ts:f.observed??f.eventAt??f.published??f.indexed,
    published:f.published,eventAt:f.eventAt,measured:f.observed,url:f.url,verification:f.scope,fact:f}));
}

export function packetDecision(packet,{kind,important=false,interactive=false}={}){
  if(!packet)return {allowed:true,reason:null};
  if(packet.error)return {allowed:false,reason:'błąd-przygotowania-pakietu'};
  if(!packet.facts?.length)return {allowed:false,reason:'brak-danych-dowodowych'};
  if(packet.useful)return {allowed:true,reason:null};
  if(kind==='answer'&&interactive)return {allowed:true,reason:'materiał-do-pytania'};
  const freshReport=packet.facts.some(f=>f.kind==='source-report'&&f.quality>=75&&
    f.evidence&&f.url&&Number.isFinite(f.published)&&f.published<=packet.cutoff&&f.published>=packet.cutoff-DAY);
  if(kind==='analysis'&&important&&freshReport)return {allowed:true,reason:'istotne-nowe-doniesienie'};
  return {allowed:false,reason:packet.gaps?.some(g=>/niezależn/i.test(g))?'niepełny-materiał-dowodowy':'brak-nowej-wartości'};
}
