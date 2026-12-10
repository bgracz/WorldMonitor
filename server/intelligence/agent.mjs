import { randomUUID } from 'node:crypto';
import { countries } from '../reference.mjs';
import { initIntelligence, DAY,HOUR,hash,encode,decode,cleanSettings } from './storage.mjs';
import { makeProcessing,tokens } from './events.mjs';
import { makeRouter,redact } from './router.mjs';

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
function uniqEvidence(items,max=14) {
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
export function createAgent(store,{now=Date.now,fetcher,env=process.env,auto=true}={}) {
  const memory=initIntelligence(store.db);
  const {db}=memory;
  const process=makeProcessing(memory);
  const canWrite=()=>store.canWrite();
  const router=makeRouter(db,{env,fetcher,now,canWrite});
  const retention=Math.max(14,Math.min(90,Number(env.GP_AI_RETENTION_DAYS)||90));
  let running=false,stopped=false,lastPrune=0,lastBriefPlan=0;
  if(auto) db.exec("UPDATE intel_jobs SET state='waiting',started=NULL WHERE state='running';");
  const count=(table)=>db.prepare('SELECT count(*) n FROM '+table).get().n;
  const job=(job)=>memory.enqueue({...job,priority:job.priority??rank[job.kind]??20,now:now(),due:job.due??now()});
  const done=(kind,scope)=>memory.documents({kind,scope,limit:1})[0];
  const scopeEvidence=(groups,max=12)=>uniqEvidence(groups.flatMap(g=>g.evidence.slice(0,groups.length>6?1:3)),max);
  function quoteRows(end,start=end-2*DAY) {
    return Object.entries(markets).flatMap(([symbol,url])=>{
      const last=db.prepare('SELECT ts,value,source FROM quotes WHERE symbol=? AND ts<=? ORDER BY ts DESC LIMIT 1').get(symbol,end);
      const old=db.prepare('SELECT ts,value FROM quotes WHERE symbol=? AND ts<? ORDER BY ts DESC LIMIT 1').get(symbol,Math.min(start,last?.ts??start));
      if(!last||last.ts<end-4*DAY||!old?.value) return [];
      const move=(last.value/old.value-1)*100;
      return [{key:'quote:'+symbol+':'+last.ts,title:symbol,ts:last.ts,source:last.source,url,category:'economy',verification:'official',
        detail:percentage(last.value)+' · '+(move>=0?'+':'')+percentage(move)+'% względem '+iso(old.ts).slice(0,10),move,symbol}];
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
  async function completeDocument({job:j,kind,scope,title,cat,country,start,end,evidence,summary,sections,context=[],cacheKey}) {
    if(db.prepare('SELECT 1 FROM intel_document WHERE id=?').get(j.id))return;
    if(cacheKey) {
      const cached=db.prepare("SELECT * FROM intel_document WHERE cache_key=? AND model!='rules' ORDER BY created DESC LIMIT 1").get(cacheKey);
      if(cached) {
        memory.putDocument({id:j.id,kind,scope,title,cat,country,created:now(),start,end,model:cached.model,
          body:{...decode(cached.body,{}),cached:true},cacheKey});
        memory.stats('cache');
        return;
      }
    }
    const ai=await router.analyze({kind:j.kind,task:j.kind==='brief'?j.payload.mode:j.kind,job:j.id,scheduled:!j.payload.manual,
      question:j.payload.question??title,evidence,recent:context});
    if(!ai.result&&evidence.length)memory.stats('deferred');
    const body={summary,evidence,sections,mode:ai.result?'llm':'rules',reason:ai.reason??null,
      interpretation:ai.result?.interpretation??[],hypotheses:ai.result?.hypotheses??[],uncertainties:ai.result?.uncertainties??[]};
    memory.transaction(()=>{
      memory.putDocument({id:j.id,kind,scope,title,cat,country,created:now(),start,end,model:ai.model||'rules',body,elapsed:ai.elapsed||0,cacheKey});
      if(ai.result)router.publish(ai.id);
      memory.stats(kind==='brief'?'briefs':'analyses');
    });
  }
  function alerts(now,settings) {
    const capacity=Math.max(0,14-db.prepare('SELECT count(*) n FROM intel_alerts WHERE created>=?').get(now-6*HOUR).n);
    const candidates=memory.groups({since:now-2*DAY,limit:30,priority:settings.alertLevel});
    const rows=candidates.filter(g=>!settings.muted.includes(g.cat)&&(g.verification==='official'||g.level>=4))
      .map(g=>({id:'group:'+g.id,g,cat:g.cat,country:g.country,level:g.level,revision:g.revision,
        body:{title:g.title,summary:g.evidence[0]?.detail,rationale:g.rationale,certainty:g.verification==='official'?'wysoki':'umiarkowany',
          location:g.country||g.region,group:g.id,eventKey:g.event_key,evidence:g.evidence.slice(0,5)}}));
    if(settings.alertLevel<=3&&!settings.muted.includes('economy'))for(const q of quoteRows(now,now-DAY)) {
      if(Math.abs(q.move)<4)continue;
      rows.push({id:'market:'+q.symbol+':'+iso(q.ts).slice(0,10),cat:'economy',country:'',level:3,revision:hash(encode(q)),
        body:{title:'Zmiana odczytu · '+q.symbol,summary:q.detail,rationale:'Zmiana co najmniej 4% względem poprzedniego dostępnego okresu',
          certainty:'wysoki',evidence:[q]}});
    }
    let fresh=0;
    for(const a of rows) {
      const old=db.prepare('SELECT revision,updated,level FROM intel_alerts WHERE id=?').get(a.id);
      if(old) {
        if(old.revision!==a.revision&&(old.updated<now-2*HOUR||a.level>old.level))
          db.prepare('UPDATE intel_alerts SET updated=?,seen=0,level=?,body=?,revision=? WHERE id=?')
            .run(now,a.level,encode(a.body),a.revision,a.id);
      } else if(fresh<Math.min(7,capacity)) {
        db.prepare('INSERT INTO intel_alerts(id,group_id,cat,country,created,updated,seen,level,body,revision) VALUES(?,?,?,?,?,?,0,?,?,?)')
          .run(a.id,a.g?.id??null,a.cat,a.country,now,now,a.level,encode(a.body),a.revision);
        fresh++;
      }
    }
    if(fresh)memory.stats('alerts',fresh,now);
  }
  function connections(t,settings) {
    const primary=memory.groups({since:t-48*HOUR,limit:settings.profile==='INTENSIVE'?100:65,priority:1});
    let added=0;
    for(const a of primary) {
      if(!a.country||added>=8)continue;
      for(const b of primary) {
        if(a.id>=b.id||a.country!==b.country||a.cat===b.cat||Math.abs(a.last-b.last)>30*HOUR)continue;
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
          if(added<=1&&settings.profile!=='ECO'&&router.ready())
            job({id:'pair:'+id,kind:'pair',scope:id,priority:25});
        }
        if(added>=8)break;
      }
    }
    if(added)memory.stats('connections',added,t);
  }
  const diversify=(items,max=10)=>{
    const seen=new Set(),first=[];
    for(const g of items)if(!seen.has(g.cat)){seen.add(g.cat);first.push(g);}
    return [...new Map([...first,...items].map(g=>[g.id,g])).values()].slice(0,max);
  };
  function outputSections(group,start,end) {
    const countsBefore=db.prepare('SELECT count(*) n FROM intel_groups WHERE last>=? AND last<?').get(start-(end-start),start).n;
    const countsNow=db.prepare('SELECT cat,count(*) n FROM intel_groups WHERE last>=? AND last<=? GROUP BY cat ORDER BY n DESC LIMIT 12').all(start,end);
    return {group:group.map(g=>({id:g.id,title:g.title,level:g.level,country:g.country,cat:g.cat,eventKey:g.event_key})),
      counts:countsNow,previous:countsBefore,coverage:'Liczby dotyczą danych zgromadzonych przez GlobalPulse.'};
  }
  async function execute(j) {
    const t=now(),settings=memory.settings();
    if(j.kind==='cluster') {
      const {n,backlog}=process.batch(t,settings);
      if(n)alerts(t,settings);
      if(backlog)job({id:j.id+':'+memory.metadata('cursor',['',''])[1],kind:'cluster',due:t});
      return;
    }
    if(j.kind==='connections'){connections(t,settings);return;}
    if(j.kind==='rank') {
      const candidates=memory.groups({since:t-2*DAY,priority:settings.profile==='ECO'?3:2,limit:18});
      for(const g of candidates.filter(g=>!db.prepare('SELECT 1 FROM intel_document WHERE id=?').get('event:'+g.revision+':'+g.id)).slice(0,windows[settings.profile].n))
        job({id:'event:'+g.revision+':'+g.id,kind:'event',scope:g.id,priority:g.level===4?97:rank.event});
      return;
    }
    if(j.kind==='region') {
      for(const code of settings.watches.slice(0,settings.profile==='INTENSIVE'?8:4)) {
        const g=memory.groups({since:t-7*DAY,country:code,limit:6});
        if(g.length)job({id:'country:'+code+':'+hash(encode(g.map(x=>x.revision))),kind:'country',scope:code});
      }
      const activeRegions=settings.regions.length?settings.regions:db.prepare(`SELECT region,sum(score) weight FROM intel_groups
        WHERE last>=? AND region!='' AND level>=2 GROUP BY region ORDER BY weight DESC LIMIT 2`).all(t-DAY).map(x=>x.region);
      for(const region of activeRegions.slice(0,3)) {
        const g=memory.groups({since:t-7*DAY,region,limit:6});
        if(g.length)job({id:'region:'+region+':'+hash(encode(g.map(x=>x.revision))),kind:'country',scope:region,payload:{region:true}});
      }
      return;
    }
    if(j.kind==='event') {
      const g=memory.group(j.scope);
      if(!g)return;
      const earlier=memory.documents({kind:'analysis',scope:g.id,limit:2}).map(d=>d.body.summary);
      return completeDocument({job:j,kind:'analysis',scope:g.id,title:g.title,cat:g.cat,country:g.country,start:g.first,end:g.last,
        evidence:uniqEvidence(g.evidence),summary:g.rationale,sections:{group:[{id:g.id,title:g.title}],verification:g.verification},
        context:earlier,cacheKey:'event:'+g.id+':'+g.revision});
    }
    if(j.kind==='pair') {
      const pair=db.prepare('SELECT * FROM intel_connections WHERE id=?').get(j.scope);
      if(!pair)return;
      const body=decode(pair.body,{});
      return completeDocument({job:j,kind:'connection',scope:pair.id,title:pair.basis,start:t-2*DAY,end:t,
        evidence:uniqEvidence(body.evidence||[]),summary:body.summary,sections:{group:[pair.a,pair.b].map(id=>({id,title:memory.group(id)?.title||''}))}});
    }
    if(j.kind==='brief') {
      const mode=layout[j.payload.mode]??layout.morning,key=j.payload.mode||'morning';
      const end=j.payload.at||t,start=end-mode.duration;
      const group=diversify(memory.groups({since:start,until:end,limit:40}),10);
      const quotes=quoteRows(end,end-mode.duration).slice(0,5);
      const earlier=memory.documents({kind:'brief',limit:3}).filter(d=>d.period_end<=end);
      const links=db.prepare('SELECT id,a,b,basis FROM intel_connections WHERE created BETWEEN ? AND ? ORDER BY created DESC LIMIT 4').all(start,end);
      return completeDocument({job:j,kind:'brief',scope:key,title:j.payload.manual?'Briefing na żądanie':mode.title,start,end,
        evidence:uniqEvidence([...scopeEvidence(group,10),...quotes],14),
        summary:group.length?'Wybrano '+group.length+' grup z okresu. Priorytety obliczono na podstawie metadanych i obserwowanych obszarów.':
          'Brak wystarczających zdarzeń w okresie raportu.',
        sections:{...outputSections(group,start,end),quotes,connections:links,previousReports:earlier.map(x=>x.id)},
        context:earlier.slice(0,2).map(d=>d.title+' · '+d.body.summary)});
    }
    if(j.kind==='country') {
      const end=t,start=end-7*DAY,code=j.payload.region?'':j.scope,region=j.payload.region?j.scope:'';
      const g=memory.groups({since:start,until:end,country:code,region,limit:32}),select=diversify(g,9);
      const name=countries.get(code)?.name||j.scope;
      const latest=done('country',j.scope),fingerprint=hash(encode(select.map(x=>x.revision)));
      if(latest?.cache_key===fingerprint&&latest.created>t-12*HOUR) {memory.stats('cache');return;}
      const dayCount=memory.groups({since:end-DAY,country:code,region,limit:500}).length;
      return completeDocument({job:j,kind:'country',scope:j.scope,title:'Analiza · '+name,country:code,start,end,
        evidence:scopeEvidence(select),summary:select.length?'Zarejestrowano '+dayCount+' grup w ostatnich 24 h. Wybrano '+select.length+' grup z siedmiu dni.':
          'Brak wystarczającego pokrycia geograficznego dla tego okresu.',
        sections:{group:select.map(x=>({id:x.id,title:x.title,level:x.level})),dayCount,weekShown:g.length,previousReports:latest?[latest.id]:[]},
        context:latest?[latest.body.summary]:[],cacheKey:fingerprint});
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
      const selected=diversify(filtered,7);
      const prior=db.prepare(`SELECT d.* FROM intel_messages m JOIN intel_document d ON d.id=m.doc
        WHERE m.thread=? AND m.id!=? ORDER BY m.created DESC LIMIT 2`).all(message.thread,message.id)
        .map(row=>({...row,body:decode(row.body,{})}));
      const relatedDocs=[...memory.documents({query:message.question,country:code,limit:3}),...prior].slice(0,4);
      const evidence=uniqEvidence([...(marketQuestion?quoteRows(end,begin).slice(0,5):[]),...scopeEvidence(selected,8),
        ...(!mena?topical.slice(0,5):[]),...relatedDocs.flatMap(x=>x.body.evidence?.slice(0,1)||[])],14);
      const cacheKey=hash(encode([q,evidence.map(x=>x.key)]));
      await completeDocument({job:{...j,payload:{...j.payload,question:message.question}},kind:'answer',scope:message.thread,
        title:message.question.slice(0,150),country:code,start:begin,end,evidence,
        summary:evidence.length?'Poniżej dowody znalezione w GlobalPulse dla wybranego okresu, wraz z datą i źródłem.':
          'Nie znaleziono pasujących dowodów w zapisanych danych.',
        sections:{group:selected.map(g=>({id:g.id,title:g.title})),previousReports:relatedDocs.map(d=>d.id)},
        context:relatedDocs.map(x=>x.title+' · '+x.body.summary),cacheKey});
      db.prepare('UPDATE intel_messages SET doc=? WHERE id=?').run(j.id,message.id);
    }
  }
  function plan(t) {
    const settings=memory.settings();
    if(!settings.active)return;
    const profile=windows[settings.profile];
    const periodic=(kind,minutes)=>job({id:kind+':'+Math.floor(t/(minutes*60_000)),kind});
    periodic('cluster',profile.processing);
    periodic('rank',settings.interval||profile.analysis);
    periodic('connections',60);
    periodic('region',profile.regions);
    if(t-lastBriefPlan<45_000)return;
    lastBriefPlan=t;
    for(const mode of Object.keys(layout)) {
      const slot=warsawSlot(t,mode);
      if(slot&&t-slot.at<=(mode==='weekly'?36:14)*HOUR)
        job({id:'brief:'+slot.key,kind:'brief',scope:mode,payload:{mode,at:slot.at}});
    }
  }
  async function tick({scheduler=true}={}) {
    if(stopped||running||!canWrite())return false;
    running=true;
    try {
      const t=now();
      if(t-lastPrune>6*HOUR){memory.prune(t,retention);router.prune(t);lastPrune=t;}
      await router.reconcile();
      if(scheduler)plan(t);
      for(let i=0;i<4;i++) {
        const j=memory.claim(now(),memory.settings().active);
        if(!j)break;
        try {
          await execute(j);memory.complete(j.id,null,now());
        } catch(e) {
          memory.complete(j.id,e.code||'Błąd przetwarzania zadania',now());
          memory.stats('failures');
          console.error('Intelligence:',j.kind,e.code||e.name);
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
  function operations() {
    const t=now(),settings=memory.settings();
    const current=db.prepare("SELECT id,kind,scope,priority,started FROM intel_jobs WHERE state='running' LIMIT 1").get();
    const jobs=db.prepare(`SELECT id,kind,scope,state,created,started,finished,error,priority,due,attempts FROM intel_jobs
      ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,
        CASE WHEN state='waiting' THEN priority END DESC, coalesce(finished,created) DESC LIMIT 26`).all();
    const daily=db.prepare('SELECT * FROM intel_daily ORDER BY day DESC LIMIT 28').all().reverse();
    const categories=db.prepare('SELECT cat,count(*) n FROM intel_groups GROUP BY cat ORDER BY n DESC LIMIT 12').all();
    const aggregate=db.prepare('SELECT coalesce(sum(processed),0) processed,coalesce(sum(merged),0) merged,coalesce(sum(deferred),0) deferred,coalesce(sum(cache),0) cache,coalesce(sum(failures),0) failures FROM intel_daily').get();
    return {settings,current,jobs,daily,categories,premium:router.overview(),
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
