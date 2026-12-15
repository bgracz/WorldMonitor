import {auditWindows,reliability} from './outcomes.mjs';
import {classifyResult} from './quality.mjs';
import {assessment} from './alerts.mjs';
import {pool,relevance} from './relevance.mjs';
import {picks,changes} from '../data/context.mjs';
import {buildBriefing,indicators} from './briefing.mjs';
import { AI_LIMITS } from './budget.mjs';
import { retention as dataRetention } from '../knowledge/resources.mjs';
import { randomUUID } from 'node:crypto';
import { countries } from '../reference.mjs';
import { initIntelligence, DAY,HOUR,hash,encode,decode,cleanSettings } from './storage.mjs';
import { makeProcessing,tokens } from './events.mjs';
import { makeRouter,redact,MODEL } from './router.mjs';
import { makeSelection,related } from './selection.mjs';
import { safeGraphContext,graphConnections } from '../knowledge/context.mjs';
import { intelligenceFlags } from '../statistics/policy.mjs';
import { evidenceFromPacket,packetDecision,reasoningPacket } from '../reasoning/packet.mjs';
import { briefingPacket } from '../reasoning/briefings.mjs';

const windows={ECO:{processing:15,analysis:60,regions:360,n:1},BALANCED:{processing:10,analysis:30,regions:180,n:3},INTENSIVE:{processing:5,analysis:15,regions:120,n:5}};
const tz=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',
  minute:'2-digit',hourCycle:'h23',weekday:'short'});
const layout={morning:{hour:7,title:'Morning Briefing',duration:DAY},
  evening:{hour:21,title:'Evening Briefing',duration:DAY},weekly:{hour:20,title:'Weekly Intelligence Report',duration:7*DAY}};
const iso=t=>new Date(t).toISOString();
const countriesByQuery=[
  [/\b(polsk|polsce|poland)\p{L}*/u,'PL'],[/\b(chin|china)\p{L}*/u,'CN'],[/\b(ukrain|ukraine)\p{L}*/u,'UA'],
  [/\b(usa|stanach zjednoczonych|united states)\b/u,'US'],[/\b(niemiec|niemczech|niemcy|germany)\b/u,'DE'],
  [/\b(rosj|russia)\p{L}*/u,'RU']
];
const markets={
  'S&P 500':'https://fred.stlouisfed.org/series/SP500','Nasdaq Composite':'https://fred.stlouisfed.org/series/NASDAQCOM',
  'Brent USD':'https://fred.stlouisfed.org/series/DCOILBRENTEU','WTI USD':'https://fred.stlouisfed.org/series/DCOILWTICO',
  'Gaz Henry Hub USD':'https://fred.stlouisfed.org/series/DHHNGSP','Dow Jones':'https://fred.stlouisfed.org/series/DJIA',
  'EUR/PLN':'https://api.nbp.pl/api/exchangerates/rates/a/eur/','USD/PLN':'https://api.nbp.pl/api/exchangerates/rates/a/usd/',
  'BTC/USD':'https://exchange.coinbase.com/trade/BTC-USD','VIX':'https://fred.stlouisfed.org/series/VIXCLS'
};
const rank={cluster:98,analyst:90,brief:80,event:60,country:45,connections:30};
const pairThemes=[
  [['geo','conflict','advisory','politics'],['energy','maritime','trade','economy','finance'],'Sytuacja międzynarodowa i gospodarka'],
  [['maritime','aviation','transport'],['trade','energy','economy'],'Transport i gospodarka'],
  [['fire','flood','earthquake','cyclone','warning','storm'],['maritime','energy','economy','transport'],'Zjawiska naturalne i infrastruktura'],
  [['cyber','security'],['tech','transport','energy'],'Usługi cyfrowe i infrastruktura'],
  [['ai','tech'],['finance','economy'],'Technologia i rynki']
];
export function warsawSlot(now,key) {
  const {hour}=layout[key],count=key==='weekly'?7*24*60:24*60;
  const minute=60_000,tick=Math.floor(now/minute)*minute;
  // UTC minutes are mapped to local wall time, so days with DST remain calendar days.
  for(let offset=0;offset<=count;offset+=15) {
    const t=tick-offset*minute;
    const value=Object.fromEntries(tz.formatToParts(t).map(p=>[p.type,p.value]));
    if(Number(value.hour)!==hour||(key==='weekly'&&value.weekday!=='Sun'))continue;
    return {key:key+':'+value.year+'-'+value.month+'-'+value.day,at:t-Number(value.minute)*minute};
  }
  return null;
}
const durationFor=q=>{
  const num=Number(q.match(/(\d{1,2})\s*(?:h\b|godz)/i)?.[1]);
  return num?Math.min(num,168)*HOUR:/tygod|\b7 dni|week/i.test(q)?7*DAY:DAY;
};
function uniqEvidence(items,max=AI_LIMITS.evidence) {
  const out=[],terms=new Set();
  for(const item of items) {
    const key=item.key||item.url+'|'+item.title;
    if(terms.has(key)||!item.url)continue;
    terms.add(key);out.push({...item,id:'E'+(out.length+1)});
    if(out.length>=max)break;
  }
  return out;
}
const percentage=n=>new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2}).format(n);
export function createAgent(store,{now=Date.now,fetcher,env=process.env,auto=true,liveReadings=()=>[]}={}) {
  const memory=initIntelligence(store.db);
  const {db}=memory;
  const process=makeProcessing(memory);
  const canWrite=()=>store.canWrite();
  const router=makeRouter(db,{env,fetcher,now,canWrite});
  router.backfill();
  const selection=makeSelection(memory);
  const flags=intelligenceFlags(env);
  const retention=Math.max(14,Math.min(dataRetention.analyses,Number(env.GP_AI_RETENTION_DAYS)||dataRetention.analyses));
  let running=false,stopped=false,lastPrune=0,lastBriefPlan=0;
  if(auto) db.exec("UPDATE intel_jobs SET state='waiting',started=NULL WHERE state='running';");
  const count=(table)=>db.prepare('SELECT count(*) n FROM '+table).get().n;
  const job=(job)=>memory.enqueue({...job,priority:job.priority??rank[job.kind]??20,now:now(),due:job.due??now()});
  const done=(kind,scope)=>memory.documents({kind,scope,limit:1})[0];
  const scopeEvidence=(groups,max=18)=>uniqEvidence(groups.flatMap(g=>g.evidence.slice(0,groups.length>10?1:3)),max);
  const structuredEvidence=items=>items.filter(e=>e.fact).map(e=>({...e,id:e.fact.id}));
  function enrich(spec,at) {
    if(!flags.reasoning||spec.packet)return spec;
    if(spec.kind==='brief'){
      if(!flags.briefing)return spec;
      try{return briefingPacket(db,spec,flags.statisticalEvidence);}
      catch{return {...spec,packet:{useful:false,error:true,gaps:['Brak gotowego materiału analitycznego.']}};}
    }
    let packet;
    try {
      packet=reasoningPacket(db,{scope:spec.scope,groups:spec.sections?.group,
        question:spec.job.payload.question??spec.title,cutoff:at,statisticalEvidence:flags.statisticalEvidence});
    }catch{
      packet={version:'reasoning-v1',cutoff:at,facts:[],useful:false,error:true,gaps:['Brak gotowego materiału analitycznego.']};
    }
    const derived=evidenceFromPacket(packet).slice(0,6);
    const evidence=uniqEvidence([...derived,...spec.evidence]);
    return {...spec,packet,evidence,sections:{...spec.sections,reasoning:{...packet,facts:packet.facts.map(({detail,...fact})=>fact)}}};
  }
  function quoteRows(end,start=end-2*DAY) {
    return Object.entries(markets).flatMap(([symbol,url])=>{
      const last=db.prepare('SELECT ts,value,source FROM quotes WHERE symbol=? AND ts<=? AND fetched<=? ORDER BY ts DESC LIMIT 1').get(symbol,end,end);
      const old=db.prepare('SELECT ts,value FROM quotes WHERE symbol=? AND ts<? AND fetched<=? ORDER BY ts DESC LIMIT 1').get(symbol,Math.min(start,last?.ts??start),end);
      if(!last||last.ts<end-4*DAY||!old?.value) return [];
      const move=(last.value/old.value-1)*100;
      const unit=/^(?:Brent|WTI) USD$/.test(symbol)?'USD za baryłkę':symbol.endsWith('/PLN')?'PLN':symbol.endsWith('USD')?'USD':'pkt';
      return [{key:'quote:'+symbol+':'+last.ts,title:symbol,ts:last.ts,source:last.source,url,category:'economy',verification:'official',
        detail:percentage(last.value)+' '+unit+' · zmiana '+(move>=0?'+':'')+percentage(move)+'% względem '+iso(old.ts).slice(0,10),move,symbol}];
    });
  }
  function rawEvidence(since,end,expression='',categories=[],geo='') {
    const fts=tokens(expression).slice(0,8).map(x=>'"'+x+'"*').join(' OR ');
    const part=categories.length?' AND cat IN ('+categories.map(()=>'?').join(',')+')':'';
    const rows=db.prepare(`SELECT key,source,url,title,ts,detail,location,summary,verification,country,cat AS category,lat,lon
      FROM events WHERE ts BETWEEN ? AND ? ${part}${geo?' AND country=?':''}
      ${fts?' AND rowid IN (SELECT rowid FROM search WHERE search MATCH ?)':''}
      ORDER BY high DESC,ts DESC LIMIT 16`).all(since,end,...categories,...(geo?[geo]:[]),...(fts?[fts]:[]));
    return rows.map(({location,summary,...r})=>({...r,detail:[location,r.detail,summary].filter(Boolean).join(' · ').slice(0,260)}));
  }
  function postponement(j,ai) {
    if(ai.id||!ai.until||!j.created||j.kind==='analyst')return null;
    if(j.kind==='brief'&&j.payload.manual)return null;
    const dayEnd=(Math.floor(j.created/DAY)+1)*DAY;
    const limit=j.kind==='brief'?Math.min(dayEnd,(j.payload.at||j.created)+4*HOUR):j.created+5*HOUR;
    const due=Math.max(now()+15_000,ai.until);
    return due<limit?{due,reason:ai.reason}:null;
  }
  function saveDocument(spec,ai,j=spec.job) {
    const {kind,scope,title,cat,country,start,end,evidence,summary,sections,cacheKey,review}=spec;
    const body={summary,evidence,sections,quality:ai.result?ai.quality:'rules',omitted:ai.omitted,contract:ai.contract,call:ai.id,retryOf:j.payload.retryOf,
      developments:ai.result?.developments,watchlist:ai.result?.watchlist,mode:ai.result?'llm':'rules',reason:ai.reason??null,
      interpretation:ai.result?.interpretation??ai.result?.summary??[],hypotheses:ai.result?.hypotheses??[],uncertainties:ai.result?.uncertainties??[]};
    body.assessment=classifyResult(body);
    if(!ai.result&&kind==='analysis'&&evidence.length){
      body.summary=[evidence[0].detail||title,summary,'Źródła w zestawie: '+new Set(evidence.map(e=>e.source)).size,
        'Skutki wymagają odrębnego potwierdzenia.'].join(' · ');
    }
    memory.putDocument({id:j.id,kind,scope,title,cat,country,created:now(),start,end,model:ai.model||'rules',body,elapsed:ai.elapsed||0,cacheKey});
    if(ai.result)router.publish(ai.id,scope,j.id,title);
    if(kind==='brief'){
      const fallback=db.prepare("UPDATE intel_call_results SET document_id=? WHERE call_id=? AND status='rejected' AND document_id IS NULL");
      // A retry shares the same final document. Link the first attempt through retry_of, never mark fallback as AI.
      if(!ai.result&&(ai.id||j.payload.retryOf))fallback.run(j.id,ai.id||j.payload.retryOf);
    }
    if(review&&ai.id)selection.attempt(review,now(),!!ai.result,ai.result?review.reason:ai.reason);
    if(!ai.result&&evidence.length)memory.stats('deferred',1,now());
    memory.stats(kind==='brief'?'briefs':'analyses',1,now());
  }
  async function completeDocument(spec) {
    spec=enrich(spec,now());
    const {job:j,kind,scope,title,cat,country,start,end,context=[],cacheKey,review}=spec;
    if(db.prepare('SELECT 1 FROM intel_document WHERE id=?').get(j.id))return;
    if(cacheKey&&kind==='answer') {
      const cached=db.prepare('SELECT * FROM intel_document WHERE cache_key=? AND model=? ORDER BY created DESC LIMIT 1').get(cacheKey,MODEL);
      if(cached) {
        memory.putDocument({id:j.id,kind,scope,title,cat,country,created:now(),start,end,model:cached.model,
          body:{...decode(cached.body,{}),cached:true},cacheKey});
        memory.stats('cache',1,now());
        return;
      }
    }
    const briefing=kind==='brief';
    const available=briefing||spec.exact||spec.packet?spec.evidence:safeGraphContext(db,spec,now());
    const structured=flags.evidence&&(!briefing||flags.briefing);
    const evidence=structured?structuredEvidence(available):available;
    const retryOf=j.payload.retryOf;
    const callKind=kind==='analysis'?'event':kind==='country'?'country':j.kind;
    const report=j.kind==='brief'&&!j.payload.manual&&!retryOf?j.payload.mode:undefined;
    const expired=report&&j.payload.at&&Math.floor(j.payload.at/DAY)!==Math.floor(now()/DAY);
    const assessment=packetDecision(spec.packet,{kind,interactive:j.payload.manual,
      important:review?.change&&(review.critical||spec.sections?.group?.[0]?.level>=3)});
    const ai=expired?{reason:'okno-briefingu-minęło'}:!assessment.allowed?{reason:assessment.reason}:await router.analyze({kind:callKind,
      task:j.kind==='brief'?j.payload.mode:callKind,job:retryOf?(j.payload.original||j.id)+':retry':j.id,retryOf,retryReason:j.payload.retryReason,reportAt:end,scheduled:!j.payload.manual,critical:review?.critical,report,
      groupId:review?.scope,target:{scope,title},question:j.payload.question??title,evidence,recent:context,structured});
    if(report&&ai.id&&ai.cost!=null&&['błędny-schemat','odpowiedź-ucięta','pusta-odpowiedź','błędny-json'].includes(ai.reason)&&
      ai.until&&ai.until<end+3600000&&Math.floor(ai.until/DAY)===Math.floor(end/DAY)&&
      (report==='weekly'||router.overview().scheduler.pools.find(x=>x.pool==='brief')?.left>0&&new Date(end).getUTCDay()!==0)){
      db.prepare('UPDATE intel_jobs SET payload=? WHERE id=?').run(encode({...j.payload,retryOf:ai.id,retryReason:ai.reason}),j.id);
      return {due:ai.until,reason:'ponowienie-formatu'};
    }
    if(retryOf&&j.payload.mode==='weekly'&&!ai.id&&!j.payload.manual&&ai.until&&ai.until<end+4*HOUR)
      return {due:Math.max(now()+15_000,ai.until),reason:ai.reason};
    if(j.payload.original&&!ai.result)return {skip:ai.reason||'brak-wyniku-rewizji'};
    const transient=['trwa-wywołanie','limit-minutowy','przerwa-dostawcy'];
    const pending=retryOf||briefing&&!transient.includes(ai.reason)?null:postponement(j,ai);
    if(pending)return pending;
    if(review&&j.kind==='rank'&&!ai.id) {
      selection.record(review,now(),ai.reason);
      return {skip:ai.reason||'brak-danych'};
    }
    const sent=evidence.slice(0,ai.evidenceCount??evidence.length);
    const preserved=briefing&&structured?[...spec.evidence,...sent.filter(e=>!spec.evidence.some(x=>x.id===e.id))]:
      briefing?available:ai.result?sent:available.slice(0,AI_LIMITS.evidence);
    memory.transaction(()=>saveDocument({...spec,evidence:preserved},ai));
  }
  function eventSpec(j,g,review) {
    const earlier=memory.documents({kind:'analysis',scope:g.id,limit:2}).map(d=>d.body.summary);
    return {job:j,kind:'analysis',scope:g.id,title:g.title,cat:g.cat,country:g.country,start:g.first,end:g.last,
      evidence:uniqEvidence(g.evidence),summary:g.rationale,sections:{group:[{id:g.id,title:g.title,level:g.level}],region:g.region,verification:g.verification,
        selection:{reason:review.reason,score:review.score,factors:review.factors}},
      context:earlier,review};
  }
  async function rankEvents(j,t,settings) {
    const candidates=pool(db,t,settings);
    const recent=new Set(db.prepare("SELECT DISTINCT cat FROM intel_document WHERE kind='analysis' AND created>? AND model LIKE '%gpt%'").all(t-6*HOUR).map(r=>r.cat));
    const checked=candidates.filter(g=>g.signal.eligible&&(settings.profile!=='ECO'||g.level>=3||g.signal.urgent)).map(g=>{
      const x=selection.evaluate(g.id,g,t,settings);
      x.score+=g.signal.impact+(recent.has(g.cat)?0:7)+(g.signal.urgent?100:0);
      x.factors.kontekst=g.signal.impact;
      return x;
    });
    selection.screen(checked,t);
    const ready=checked.filter(x=>x.change&&x.group.evidence.length).sort((a,b)=>b.score-a.score||b.group.last-a.group.last||a.scope.localeCompare(b.scope));
    const stats=new Map();
    for(const g of candidates){
      const reason=g.signal.eligible?'kwalifikacja':g.signal.reason;
      const key=JSON.stringify([g.cat,reason]);
      stats.set(key,(stats.get(key)||0)+1);
    }
    memory.setMeta('screening',{at:t,rows:[...stats].map(([key,n])=>[...JSON.parse(key),n])});
    const constrained=router.gate('event')?.reason==='okno-harmonogramu';
    if(constrained)ready.sort((a,b)=>Number(b.critical)-Number(a.critical)||b.score-a.score);
    let qualified=ready;
    if(flags.reasoning){
      qualified=ready.slice(0,8).flatMap(item=>{
        const spec=enrich(eventSpec(j,item.group,item),t);
        const verdict=packetDecision(spec.packet,{kind:'analysis',important:item.change&&(item.critical||item.group.level>=3)});
        if(!verdict.allowed){selection.record(item,t,verdict.reason);return [];}
        const bonus=spec.packet.links.length+spec.packet.issues.length*3;
        item.factors.kontekst+=bonus;
        return [{...item,score:item.score+bonus,spec}];
      }).sort((a,b)=>(constrained?Number(b.critical)-Number(a.critical):0)||b.score-a.score);
    }
    const head=qualified[0];
    if(!head)return {skip:'brak-istotnych-zmian'};
    const gate=router.gate('event',{critical:head.critical});
    if(gate) {
      selection.record(head,t,gate.reason);
      return postponement(j,gate)??{skip:gate.reason};
    }
    const batch=[head,...qualified.slice(1).filter(x=>related(head.group,x.group)).slice(0,2)];
    if(batch.length===1)return completeDocument(head.spec??eventSpec(j,head.group,head));
    const specs=batch.map(item=>{
      if(item.spec&&flags.evidence)return {...item.spec,evidence:structuredEvidence(item.spec.evidence)};
      if(item.spec)return item.spec;
      const spec=eventSpec(j,item.group,item);
      return {...spec,evidence:safeGraphContext(db,spec,t)};
    });
    const ai=await router.analyze({kind:'event',task:'event',job:j.id,scheduled:!j.payload.manual,critical:head.critical,structured:flags.evidence,
      question:'Oceń każdą grupę z osobna i uzasadnij znaczenie na podstawie jej dowodów.',
      groups:specs.map(s=>({id:s.scope,title:s.title,evidence:s.evidence}))});
    const pending=postponement(j,ai);
    if(pending)return pending;
    if(!ai.id) {
      selection.record(head,t,ai.reason);
      return {skip:ai.reason};
    }
    memory.transaction(()=>{
      for(const spec of specs.filter(s=>ai.batchIds?.includes(s.scope))) {
        const accepted=ai.results?.find(x=>x.group===spec.scope);
        if(accepted) {
          const evidence=accepted.evidence.map((e,i)=>({...spec.evidence[i],id:e.id}));
          saveDocument({...spec,evidence}, {...ai,result:accepted.result,quality:accepted.issues.length?"partial":ai.quality==="normalized"?"normalized":"full",omitted:accepted.issues.map(x=>x.path)},{...j,id:j.id+':'+spec.scope});
        } else {
          const rejection=ai.rejected?.find(x=>x.group===spec.scope)?.code??ai.reason??'batch-odrzucony';
          selection.attempt(spec.review,now(),false,rejection);
        }
      }
    });
  }
  function alerts(now,settings) {
    const capacity=Math.max(0,14-db.prepare('SELECT count(*) n FROM intel_alerts WHERE created>=?').get(now-6*HOUR).n);
    const products=(env.GP_WATCH_PRODUCTS||'').split(',').map(p=>p.trim()).slice(0,40);
    const rows=[];
    for(const g of pool(db,now,settings,now-2*DAY)){
      if(settings.muted.includes(g.cat)||g.level<settings.alertLevel&&!g.signal.urgent)continue;
      const info=assessment(g,now,settings,products);
      if(!info)continue;
      rows.push({id:'group:'+g.id,g,cat:g.cat,country:g.country,level:g.level,revision:g.revision,
        body:{...info,rationale:g.rationale,certainty:g.verification==='official'?'wysoki':'umiarkowany',
          location:g.country||g.region,group:g.id,eventKey:g.event_key,evidence:g.evidence.slice(0,5)}});
    }
    if(settings.alertLevel<=3&&!settings.muted.includes('economy'))for(const q of quoteRows(now,now-DAY)) {
      if(Math.abs(q.move)<4)continue;
      rows.push({id:'market:'+q.symbol+':'+iso(q.ts).slice(0,10),cat:'economy',country:'',level:3,revision:hash(encode(q)),
        body:{action:'Sprawdź kolejny porównywalny odczyt i jednostkę.',expires:q.ts+DAY,title:'Zmiana odczytu · '+q.symbol,summary:q.detail,rationale:'Zmiana co najmniej 4% względem poprzedniego dostępnego okresu',
          certainty:'wysoki',evidence:[q]}});
    }
    let fresh=0;
    for(const a of rows) {
      const old=db.prepare('SELECT revision,updated,level FROM intel_alerts WHERE id=?').get(a.id);
      if(old) {
        if(old.revision!==a.revision&&(old.updated<now-2*HOUR||a.level>old.level))
          db.prepare('UPDATE intel_alerts SET updated=?,seen=0,level=?,body=?,revision=? WHERE id=?')
            .run(now,a.level,encode(a.body),a.revision,a.id);
      } else if(a.body.urgent||fresh<Math.min(7,capacity)) {
        db.prepare('INSERT INTO intel_alerts(id,group_id,cat,country,created,updated,seen,level,body,revision) VALUES(?,?,?,?,?,?,0,?,?,?)')
          .run(a.id,a.g?.id??null,a.cat,a.country,now,now,a.level,encode(a.body),a.revision);
        fresh++;
      }
    }
    if(fresh)memory.stats('alerts',fresh,now);
  }
  function connections(t,settings) {
    const primary=pool(db,t,settings,t-48*HOUR).filter(g=>g.signal.eligible).slice(0,100);
    let added=0;
    const linked=graphConnections(db,t);
    for(const a of primary) {
      if(!a.country||added>=8)continue;
      for(const b of primary) {
        if(a.id>=b.id||a.country!==b.country||a.cat===b.cat||Math.abs(a.last-b.last)>30*HOUR)continue;
        if(linked!==null&&!linked.some(x=>x.a===a.id&&x.b===b.id||x.a===b.id&&x.b===a.id))continue;
        const rule=pairThemes.find(([lhs,rhs])=>(lhs.includes(a.cat)&&rhs.includes(b.cat))||(lhs.includes(b.cat)&&rhs.includes(a.cat)));
        if(!rule)continue;
        const [earlier,later]=a.last<=b.last?[a,b]:[b,a], shared=tokens(a.title).filter(x=>tokens(b.title).includes(x));
        if(!shared.length&&Math.min(a.level,b.level)<2)continue;
        const id=hash(a.id+b.id);
        const body={summary:'Wspólne państwo i bliskie czasy publikacji. Potencjalny związek wymaga weryfikacji.',
          ordering:[{id:earlier.id,ts:earlier.last},{id:later.id,ts:later.last}],
          alternative:'Możliwe zdarzenia niezależne, zbieżny harmonogram publikacji lub wspólna przyczyna.',
          evidence:scopeEvidence([earlier,later],5)};
        if(db.prepare('INSERT OR IGNORE INTO intel_connections VALUES(?,?,?,?,?,?,?)').run(id,a.id,b.id,t,rule[2],encode(body),'niski').changes) {
          added++;

        }
        if(added>=8)break;
      }
    }
    for(const edge of linked||[]) {
      if(added>=8)break;
      const a=memory.group(edge.a),b=memory.group(edge.b);
      if(!a||!b)continue;
      const body={summary:edge.reason,ordering:[a,b].sort((x,y)=>x.last-y.last).map(x=>({id:x.id,ts:x.last})),
        alternative:'Wspólna tematyka może wynikać z niezależnych zdarzeń.',evidence:scopeEvidence([a,b],5),graph:edge.id};
      added+=db.prepare('INSERT OR IGNORE INTO intel_connections VALUES(?,?,?,?,?,?,?)')
        .run(hash([a.id,b.id].sort().join('')),a.id,b.id,t,edge.reason,encode(body),'niski').changes;
      if(added>=8)break;
    }
    if(added)memory.stats('connections',added,t);
    if(settings.profile==='ECO'||!router.ready()||pendingJob('pair'))return;
    const proposals=db.prepare("SELECT * FROM intel_connections WHERE created>=? AND json_extract(body,'$.graph') IS NULL ORDER BY created DESC LIMIT 20").all(t-2*DAY);
    const candidates=proposals.flatMap(pair=>{
      const spec=connectionCandidate(pair,t,settings);
      return spec?.review.change?[{pair,review:spec.review}]:[];
    }).sort((a,b)=>b.review.score-a.review.score||b.pair.created-a.pair.created);
    const next=candidates[0];
    if(next)job({id:'pair:'+next.pair.id+':'+next.review.current.key,kind:'pair',scope:next.pair.id,priority:25});
  }
  function connectionCandidate(pair,t,settings) {
    const body=decode(pair.body,{});
    const sources=[pair.a,pair.b].map(id=>memory.group(id)).filter(Boolean);
    if(sources.length!==2)return null;
    const evidence=scopeEvidence(sources,6);
    const aggregate={...sources[0],last:Math.max(...sources.map(g=>g.last)),level:Math.max(...sources.map(g=>g.level)),evidence};
    const review=selection.evaluate('pair:'+pair.id,aggregate,t,settings,'connection',pair.id);
    return {kind:'connection',scope:pair.id,title:pair.basis,start:t-2*DAY,end:t,evidence,review,
      summary:body.summary,sections:{group:sources.map(({id,title})=>({id,title})),
        selection:{reason:review.reason,score:review.score,factors:review.factors}}};
  }
  const diversify=(items,max=10)=>{
    const seen=new Set(),first=[];
    for(const g of items)if(!seen.has(g.cat)){seen.add(g.cat);first.push(g);}
    return [...new Map([...first,...items].map(g=>[g.id,g])).values()].slice(0,max);
  };
  function wakeCritical(t,settings) {
    if(!settings.active||!router.status().automatic||router.gate('event',{critical:true}))return;
    const fresh=memory.groups({since:t-6*HOUR,priority:4,limit:10}).find(g=>g.updated===t&&
      selection.evaluate(g.id,g,t,settings).critical);
    if(!fresh)return;
    const waiting=db.prepare("UPDATE intel_jobs SET due=?,priority=max(priority,92),error=NULL WHERE kind='rank' AND state='waiting' AND due>?")
      .run(t,t);
    if(!waiting.changes&&!pendingJob('rank'))job({id:'rank:critical:'+fresh.id+':'+fresh.revision,kind:'rank',priority:92});
  }
  async function execute(j) {
    const t=now(),settings=memory.settings();
    if(j.kind==='cluster') {
      const {n,backlog}=process.batch(t,settings);
      if(n){alerts(t,settings);wakeCritical(t,settings);}
      if(backlog)job({id:j.id+':'+memory.metadata('cursor',['',''])[1],kind:'cluster',due:t});
      return;
    }
    if(j.kind==='connections'){connections(t,settings);return;}
    if(j.kind==='rank')return rankEvents(j,t,settings);
    if(j.kind==='region') {
      const activeRegions=settings.regions.length?settings.regions:db.prepare(`SELECT region,sum(score) weight FROM intel_groups
        WHERE last>=? AND region!='' AND level>=2 GROUP BY region ORDER BY weight DESC LIMIT 2`).all(t-DAY).map(x=>x.region);
      const areas=[...settings.watches.slice(0,6).map(code=>({scope:code,region:false})),
        ...activeRegions.slice(0,3).map(region=>({scope:region,region:true}))];
      const candidates=areas.map(area=>countryCandidate({...j,scope:area.scope,payload:{...j.payload,region:area.region}},t,settings))
        .filter(spec=>spec.evidence.length);
      selection.screen(candidates.map(x=>x.review),t);
      const head=candidates.filter(x=>x.review.change).sort((a,b)=>b.review.score-a.review.score||a.scope.localeCompare(b.scope))[0];
      return head?completeDocument(head):{skip:'brak-istotnych-zmian'};
    }
    if(j.kind==='event') {
      const g=memory.group(j.scope);
      if(!g||g.last<t-3*DAY)return {skip:'wydarzenie-przeterminowane'};
      const item=selection.evaluate(g.id,g,t,settings);
      if(!j.payload.manual&&!item.change){selection.record(item,t);return {skip:item.reason};}
      return completeDocument(eventSpec(j,g,j.payload.manual?{...item,reason:'wybór-ręczny'}:item));
    }
    if(j.kind==='pair') {
      const pair=db.prepare('SELECT * FROM intel_connections WHERE id=?').get(j.scope);
      if(!pair||pair.created<t-2*DAY)return {skip:'powiązanie-przeterminowane'};
      const spec=connectionCandidate(pair,t,settings);
      if(!spec)return {skip:'brak-dowodów-powiązania'};
      if(!spec.review.change){selection.record(spec.review,t);return {skip:spec.review.reason};}
      return completeDocument({...spec,job:j});
    }
    if(j.kind==='brief') {
      if(db.prepare('SELECT 1 FROM intel_document WHERE id=?').get(j.id))return;
      if(j.payload.original){
        const original=db.prepare("SELECT * FROM intel_document WHERE id=? AND scope='weekly' AND kind='brief' AND model='rules'").get(j.payload.original);
        if(!original||original.period_end!==j.payload.at)return {skip:'brak-oryginału'};
        const body=decode(original.body,{});
        return completeDocument({job:j,kind:'brief',scope:'weekly',title:original.title+' · Wersja AI',
          start:original.period_start,end:original.period_end,evidence:body.evidence,summary:body.summary,
          sections:{...body.sections,retrospective:true,previousReports:[original.id,...(body.sections?.previousReports||[])]},
          context:[]});
      }
      const spec=await buildBriefing(memory,j,j.payload.at||t,settings);
      if(j.payload.localOnly)return memory.transaction(()=>saveDocument(enrich(spec,t),{}));
      return completeDocument(spec);
    }
    if(j.kind==='country') {
      const spec=countryCandidate(j,t,settings);
      if(!j.payload.manual&&!spec.review.change){selection.record(spec.review,t);return {skip:spec.review.reason};}
      return completeDocument(spec);
    }
    if(j.kind==='analyst') {
      const message=db.prepare('SELECT * FROM intel_messages WHERE id=?').get(j.scope);
      if(!message)return;
      const q=message.question.toLowerCase(),end=t,start=end-durationFor(q);
      const code=countriesByQuery.find(([r])=>r.test(q))?.[1]||[...countries.values()].find(c=>c.name.length>4&&q.includes(c.name.toLowerCase()))?.code||'';
      const marketQuestion=/cen|rop|ryn|kurs|gospod|handel|indeks/i.test(q);
      const requested=/\bai\b|model|openai|gemini|llm/.test(q)?['ai','tech','science']:[];
      const mena=/bliskim wsch|bliski wsch|middle east/.test(q);
      const sinceBrief=/porann|briefing/.test(q)?done('brief','morning'):null;
      const begin=sinceBrief?.created&&/od porann/.test(q)?sinceBrief.created:start;
      const queryGroups=memory.groups({since:begin,until:end,country:code,limit:100});
      const filtered=queryGroups.filter(x=>(!requested.length||requested.includes(x.cat))&&(!mena||'AE BH EG IL IQ IR JO KW LB OM PS QA SA SY TR YE'.split(' ').includes(x.country)));
      const topical=rawEvidence(begin,end,message.question,requested,code);
      const selected=diversify(filtered.sort((a,b)=>relevance(b,settings).rank-relevance(a,settings).rank),7);
      const prior=db.prepare(`SELECT d.* FROM intel_messages m JOIN intel_document d ON d.id=m.doc
        WHERE m.thread=? AND m.id!=? ORDER BY m.created DESC LIMIT 2`).all(message.thread,message.id)
        .map(row=>({...row,body:decode(row.body,{})}));
      const relatedDocs=[...memory.documents({query:message.question,country:code,limit:3}),...prior].slice(0,4);
      const trade=/eksport|import|\bhs\s*\d/i.test(q);
      const period=trade?q.match(/\b20\d\d(?:-\d\d)?\b/)?.[0]:null;
      const targets=picks(db,end,q,code);
      const extra=targets.length?indicators(db,end,false,targets,period).map(m=>m.proof):[];
      if(/sankcj|ofac/i.test(q))extra.push(...changes(db,end,begin));
      const liveProofs=trade||period?[]:liveReadings().filter(x=>x.ts<=end&&x.freshness.state==='aktualne'&&
        (q.includes(x.symbol.toLowerCase())||({BTC:/bitcoin|\bbtc\b/,ETH:/ethereum|\beth\b/,SOL:/solana|\bsol\b/,XRP:/ripple|\bxrp\b/,ADA:/cardano|\bada\b/})[x.symbol.split('/')[0]]?.test(q)))
        .map(x=>({key:x.symbol+':trade:'+x.ts,title:x.symbol+' · Ostatnia transakcja',ts:x.ts,measured:x.ts,
          source:x.source,verification:'official',url:'https://exchange.coinbase.com/trade/'+x.symbol.replace('/','-'),
          detail:new Intl.NumberFormat('pl-PL',{maximumFractionDigits:8}).format(x.value)+' USD · Ostatnia transakcja'}));
      const evidence=uniqEvidence(trade?extra:[...liveProofs,...extra.slice(0,4),...(marketQuestion?quoteRows(end,begin).slice(0,5):[]),...scopeEvidence(selected,15),
        ...(!mena?topical.slice(0,5):[]),...relatedDocs.flatMap(x=>x.body.evidence?.slice(0,1)||[])],AI_LIMITS.evidence);
      const cacheKey=hash(encode(flags.evidence?[q,evidence.map(x=>x.key),'facts-v1',Math.floor(t/HOUR)]:[q,evidence.map(x=>x.key)]));
      await completeDocument({job:{...j,payload:{...j.payload,question:message.question}},kind:'answer',scope:message.thread,exact:trade,
        title:message.question.slice(0,150),country:code,start:begin,end,evidence,
        summary:evidence.length?'Poniżej dowody znalezione w GlobalPulse dla wybranego okresu, wraz z datą i źródłem.':
          'Nie znaleziono pasujących dowodów w zapisanych danych.',
        sections:trade?{group:[],previousReports:[]}:{group:selected.map(g=>({id:g.id,title:g.title})),previousReports:relatedDocs.map(d=>d.id)},
        context:trade?[]:relatedDocs.map(x=>x.title+' · '+x.body.summary),cacheKey});
      db.prepare('UPDATE intel_messages SET doc=? WHERE id=?').run(j.id,message.id);
    }
  }
  function countryCandidate(j,t,settings) {
    const start=t-7*DAY,code=j.payload.region?'':j.scope,region=j.payload.region?j.scope:'';
    const g=memory.groups({since:start,until:t,country:code,region,limit:180}),select=diversify(g.filter(x=>relevance(x,settings).eligible),9);
    const name=countries.get(code)?.name||j.scope;
    const previous=done('country',j.scope), evidence=scopeEvidence(select);
    const dayCount=memory.groups({since:t-DAY,country:code,region,limit:500}).length;
    const aggregate={cat:'geo',country:code,region,last:Math.max(0,...select.map(x=>x.last)),
      first:Math.min(t,...select.map(x=>x.first)),level:Math.max(0,...select.map(x=>x.level)),
      verification:select.some(x=>x.verification==='official')?'official':'unconfirmed',evidence};
    const review=selection.evaluate('country:'+j.scope,aggregate,t,settings,'country',j.scope);
    return {job:j,kind:'country',scope:j.scope,title:'Analiza · '+name,country:code,start,end:t,evidence,review,
      summary:select.length?'Wybrano '+select.length+' grup z siedmiu dni.':'Brak wystarczającego pokrycia geograficznego dla tego okresu.',
      sections:{group:select.map(x=>({id:x.id,title:x.title,level:x.level})),dayCount,weekShown:g.length,previousReports:previous?[previous.id]:[],
        selection:{reason:review.reason,score:review.score,factors:review.factors}},
      context:previous?[previous.body.summary]:[]};
  }
  const pendingJob=kind=>db.prepare("SELECT 1 FROM intel_jobs WHERE kind=? AND state IN ('waiting','running') LIMIT 1").get(kind);
  function plan(t) {
    const settings=memory.settings();
    if(!settings.active)return;
    const profile=windows[settings.profile];
    const periodic=(kind,minutes)=>job({id:kind+':'+Math.floor(t/(minutes*60_000)),kind});
    periodic('cluster',profile.processing);
    if(!pendingJob('rank'))periodic('rank',settings.interval||profile.analysis);
    periodic('connections',60);
    if(!pendingJob('region'))periodic('region',profile.regions);
    if(t-lastBriefPlan<45_000)return;
    lastBriefPlan=t;
    for(const mode of Object.keys(layout)) {
      const slot=warsawSlot(t,mode);
      if(slot&&t-slot.at<=(mode==='weekly'?36:14)*HOUR)
        job({id:'brief:'+slot.key,kind:'brief',scope:mode,priority:mode==='weekly'?100:rank.brief,payload:{mode,at:slot.at}});
    }
  }
  async function tick({scheduler=true}={}) {
    if(stopped||running||!canWrite())return false;
    running=true;
    try {
      const t=now();
      // This tick holds the exclusive local agent lock. A cluster lease this old
      // cannot belong to another active tick, and clustering uses a durable cursor.
      db.prepare(`UPDATE intel_jobs SET state=CASE WHEN attempts<3 THEN 'waiting' ELSE 'failed' END,
        due=?,finished=CASE WHEN attempts<3 THEN NULL ELSE ? END,
        started=NULL,error='wygasłe wykonanie grupowania'
        WHERE kind='cluster' AND state='running' AND started<=?`).run(t,t,t-5*60_000);
      if(t-lastPrune>6*HOUR){memory.prune(t,retention);router.prune(t);lastPrune=t;}
      await router.reconcile();
      if(scheduler)plan(t);
      for(let i=0;i<4;i++) {
        const j=memory.claim(now(),memory.settings().active);
        if(!j)break;
        try {
          const result=await execute(j);
          if(result?.due)memory.defer(j.id,result.reason,result.due);
          else if(result?.skip)memory.skip(j.id,result.skip,now());
          else memory.complete(j.id,null,now());
        } catch(e) {
          memory.complete(j.id,e.code||'Błąd przetwarzania zadania',now());
          memory.stats('failures');
          console.error('Intelligence:',j.kind,e.code||e.name,Number(e.errcode)||'');
        }
        memory.setMeta('lastActivity',now());
        await new Promise(resolve=>setImmediate(resolve));
      }
      return true;
    }finally{running=false;}
  }
  const wake=()=>void tick().catch(e=>console.error('Intelligence scheduler:',e.code||e.name));
  const timer=auto?setInterval(wake,15_000):null;
  const startup=auto?setTimeout(wake,1300):null;
  let qualityWindow;
  function operations() {
    const t=now(),settings=memory.settings();
    const current=db.prepare("SELECT id,kind,scope,priority,started FROM intel_jobs WHERE state='running' LIMIT 1").get();
    const jobs=db.prepare(`SELECT id,kind,scope,state,created,started,finished,error,priority,due,attempts FROM intel_jobs
      ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,
        CASE WHEN state='waiting' THEN priority END DESC, coalesce(finished,created) DESC LIMIT 26`).all();
    const daily=db.prepare('SELECT * FROM intel_daily ORDER BY day DESC LIMIT 28').all().reverse();
    const categories=db.prepare('SELECT cat,count(*) n FROM intel_groups GROUP BY cat ORDER BY n DESC LIMIT 12').all();
    const aggregate=db.prepare('SELECT coalesce(sum(processed),0) processed,coalesce(sum(merged),0) merged,coalesce(sum(deferred),0) deferred,coalesce(sum(cache),0) cache,coalesce(sum(failures),0) failures FROM intel_daily').get();
    const waiting=db.prepare(`SELECT kind,scope,due,error FROM intel_jobs
      WHERE state='waiting' AND error IS NOT NULL ORDER BY due,priority DESC LIMIT 16`).all();
    const planned=db.prepare(`SELECT kind,scope,due,error,priority FROM intel_jobs WHERE state='waiting'
      AND kind IN ('rank','event','region','country','pair','brief','analyst') ORDER BY due,priority DESC LIMIT 1`).get()??null;
    const processed=daily.find(x=>x.day===Math.floor(t/DAY))?.processed??0;
    if(!qualityWindow||t-qualityWindow.to>60000)qualityWindow={
      ...reliability(db,t-DAY,t+1),windows:auditWindows(db,t,Date.parse(env.GP_V031_EVIDENCE_AT??''))
    };
    return {qualityWindow,screening:memory.metadata('screening',null),settings,current,jobs,daily,categories,premium:router.overview(),
      scheduling:{...selection.overview(t),waiting,planned,processed},
      lastActivity:memory.metadata('lastActivity',null),lastProcessing:memory.metadata('lastProcessing',null),
      available:canWrite(),metrics:{...aggregate,groups:count('intel_groups'),analyses:count('intel_document'),connections:count('intel_connections'),
        briefs:db.prepare("SELECT count(*) n FROM intel_document WHERE kind='brief'").get().n,alerts:count('intel_alerts'),
        received:count('events'),meanElapsed:db.prepare('SELECT coalesce(round(avg(elapsed)),0) n FROM intel_document WHERE elapsed>0').get().n},
      resetTimezone:'UTC',retention,mode:'PREMIUM',now:t};
  }
  return {memory,router,tick,wake,job,operations,settings:()=>memory.settings(),canWrite,
    configure:input=>memory.setMeta('settings',cleanSettings({...memory.settings(),...input})),
    stop(){stopped=true;clearInterval(timer);clearTimeout(startup);}};
}
export const newId=()=>randomUUID();
export const cleanQuestion=q=>redact(q).trim().slice(0,420);
