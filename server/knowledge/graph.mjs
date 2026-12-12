import { clean,normalize,key,country,reg,node,quote,snapshot,eventEvidence,mentions,structuredEvent,themes } from './normalization.mjs';
import { DAY,VERSION,types,transaction } from './storage.mjs';
import { graphLimits } from './resources.mjs';

const symmetric=new Set(['RELATED_TO','SAME_TOPIC']);
const flags=(support,opposition,options)=>({
  sourceQuality:Math.max(0,...support.map(x=>x.quality)),
  independentOrigins:new Set(support.filter(x=>x.origin!=='media-origin-undetermined').map(x=>x.origin)).size,
  corroborating:Math.min(3,new Set(support.map(x=>x.fingerprint)).size),
  identity:options.identity??100,temporal:options.temporal??null,geography:options.geography??null,
  mechanism:options.mechanism??null,units:options.units??null,opposition:opposition.length,
  complete:support.every(x=>x.url&&x.excerpt),available:Math.max(0,...support.map(x=>x.available_at??x.indexed_at))
});
export function assess(support,opposition,options={}) {
  const components=flags(support,opposition,options);
  const score=Math.max(0,Math.min(options.origin==='deterministic'?79:100,Math.round(
    .62*components.sourceQuality+.28*components.identity+Math.min(4,components.independentOrigins)*2+
    (components.complete?3:0)+(components.units?2:0)-(components.opposition*28))));
  const status=opposition.length?'sporna':score>=75?'udokumentowana':score>=50?'ograniczona':'niepotwierdzona';
  return {quality:score,status,components};
}
const words=(value,excluded)=>new Set(normalize(value).split(' ').filter(x=>x.length>=4&&
  !excluded.has(x)&&!['says','said','from','with','that','this','global','latest','after','before','over','sankcje','handel'].includes(x)));
export function candidate(left,right,shared,days,originalDays=days) {
  if(left.id===right.id||Math.abs(left.seen-right.seen)>days*DAY)return null;
  if(left.fingerprint===right.fingerprint||shared.type==='COUNTRY'||shared.type==='REGION')return null;
  if(Math.abs(left.seen-right.seen)>originalDays*DAY) {
    // Older matches require additional shared context beyond the topic/organization name.
    const excluded=words([shared.name,...shared.aliases||[]].join(' '),new Set());
    const a=words(left.title,excluded),b=words(right.title,excluded);
    const overlap=[...a].filter(word=>b.has(word)).length;
    if(overlap<2||overlap/(a.size+b.size-overlap)<.35)return null;
  }
  const type=['TOPIC','SECTOR'].includes(shared.type)?'SAME_TOPIC':'RELATED_TO';
  if(type==='SAME_TOPIC'&&left.category===right.category&&left.country===right.country)return null;
  return {type,reason:'Oba materiały jawnie wskazują: '+shared.name+'.',options:{origin:'deterministic',temporal:true,
    geography:left.country&&right.country?left.country===right.country:null,identity:shared.confidence}};
}

export function buildGraph(db,{windows=graphLimits.windows}={}) {
  const prepared=new Map();
  const stmt=sql=>{if(!prepared.has(sql))prepared.set(sql,db.prepare(sql));return prepared.get(sql);};
  const get=(sql,...args)=>stmt(sql).get(...args);
  const run=(sql,...args)=>stmt(sql).run(...args);
  const all=(sql,...args)=>stmt(sql).all(...args);
  const counters={added:0,updated:0,rejected:0,contested:0};

  function entity(value,now) {
    if(!value)return null;
    const existing=get('SELECT merged_into FROM kg_entities WHERE id=?',value.id);
    if(existing?.merged_into)return existing.merged_into;
    run(`INSERT INTO kg_entities(id,type,name,norm,country,region,namespace,external_id,lat,lon,first_seen,last_seen,confidence)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=max(last_seen,excluded.last_seen)
      WHERE excluded.last_seen>last_seen`,value.id,value.type,value.name,normalize(value.name),value.country??null,value.region??null,
    value.namespace??null,value.external??null,value.lat??null,value.lon??null,now,now,value.confidence);
    if(!existing) for(const alias of new Set([value.name,...value.aliases])) {
      const n=normalize(alias);
      if(n)run('INSERT OR IGNORE INTO kg_aliases VALUES(?,?,?,?,?)',n,value.id,alias,value.namespace||'kg',value.confidence);
    }
    return value.id;
  }
  function evidence(value) {
    if(!value?.url||!value.title||!value.source)return null;
    const fingerprint=key('fact',normalize(value.title),normalize(value.excerpt),value.measured??value.eventAt??null);
    const id=key('evidence',value.source,value.identity??value.url,fingerprint);
    if(get('SELECT id FROM kg_evidence WHERE id=?',id))return id;
    run(`INSERT INTO kg_sources VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=max(last_seen,excluded.last_seen)`,
      value.source,value.source,value.url,value.kind,value.indexed);
    run('INSERT INTO kg_evidence VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,value.source,value.origin??value.source,fingerprint,
      value.title,value.url,value.excerpt||value.title,value.kind,value.quality,value.eventAt??null,value.measured??null,
      value.published??null,value.fetched??null,value.available??null,value.indexed,value.precision,VERSION);
    return id;
  }
  function relation(a,b,type,ids,now,options={}) {
    if(!a||!b||a===b||!types.includes(type)||!ids.filter(Boolean).length)return null;
    if(symmetric.has(type)&&a>b)[a,b]=[b,a];
    const id=key('relation',type,a,b);
    const row=get('SELECT * FROM kg_relations WHERE id=?',id);
    const incoming=[...new Set(ids.filter(Boolean))].slice(0,4);
    const known=row?all(`SELECT e.*,l.polarity FROM kg_relation_evidence l JOIN kg_evidence e ON e.id=l.evidence
      WHERE l.relation=? ORDER BY l.polarity,e.quality DESC LIMIT ${2*graphLimits.evidence}`,id):[];
    const polarity=options.polarity||'support';
    const previous=known.filter(x=>x.polarity===polarity);
    const room=graphLimits.evidence-previous.length;
    if(room<=0)return id;
    const fingerprints=new Set(previous.map(x=>x.fingerprint));
    const novel=[];
    for(const id of incoming) {
      const fact=get('SELECT * FROM kg_evidence WHERE id=?',id);
      if(!fact||fingerprints.has(fact.fingerprint))continue;
      fingerprints.add(fact.fingerprint);
      novel.push(fact);
      if(novel.length>=room)break;
    }
    if(row&&!novel.length)return id;
    const facts=[...known,...novel.map(x=>({...x,polarity}))];
    if(!facts.some(x=>x.polarity==='support'))return null;
    const support=facts.filter(x=>x.polarity==='support');
    const opposition=facts.filter(x=>x.polarity==='oppose');
    const {quality,status,components}=assess(support,opposition,options);
    const reason=clean(options.reason,300)||type;
    const origin=options.origin||'source';
    const from=options.from??null,to=options.to??null;
    const updated=row?Math.max(now,row.updated+1):now;
    if(!row) {
      run('INSERT INTO kg_relations VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,a,b,type,Number(symmetric.has(type)),now,now,
        from,to,status,quality,reason,JSON.stringify(components),VERSION,origin);
      counters.added++;
    } else {
      run(`UPDATE kg_relations SET updated=?,status=?,quality=?,components=?,valid_from=COALESCE(valid_from,?),
        valid_to=CASE WHEN valid_to IS NULL THEN NULL WHEN ? IS NULL THEN valid_to ELSE max(valid_to,?) END WHERE id=?`,
      updated,status,quality,JSON.stringify(components),from,to,to,id);
      counters.updated++;
      if(row.status!=='sporna'&&status==='sporna')counters.contested++;
    }
    for(const fact of novel)run('INSERT OR IGNORE INTO kg_relation_evidence VALUES(?,?,?)',id,fact.id,polarity);
    if(!row||row.status!==status||Math.abs(row.quality-quality)>=8) {
      run('INSERT OR IGNORE INTO kg_revisions VALUES(?,?,?,?,?,?)',id,updated,status,quality,JSON.stringify(components),VERSION);
      if(row)run(`DELETE FROM kg_revisions WHERE relation=? AND updated NOT IN
        (SELECT updated FROM kg_revisions WHERE relation=? ORDER BY updated DESC LIMIT ${graphLimits.revisions})`,id,id);
    }
    return id;
  }
  function place(id,iso,ev,now) {
    if(!iso||id===iso.id)return;
    relation(id,entity(iso,now),'LOCATED_IN',[ev],now,{reason:'Kod kraju pochodzi z rekordu źródłowego.',geography:true});
    const region=reg(iso.region);
    const refId=evidence({source:'country-reference',url:iso.url,kind:'reference',quality:94,indexed:now,precision:'reference',
      title:iso.name,excerpt:'Kod '+iso.country+' · region '+iso.region,identity:iso.id});
    if(region&&refId)relation(iso.id,entity(region,now),'PART_OF',[refId],now,
      {reason:'Przypisanie kraju do regionu w katalogu referencyjnym GlobalPulse.',origin:'reference',geography:true});
  }
  function observe(item,now) {
    const target=entity(item.entity,now);
    const identity=['observation',target,item.source,item.metric,item.unit,item.ts,item.value];
    if(item.domain){
      const last=get('SELECT value,quality FROM kg_observations WHERE target=? AND metric=? AND source=? AND period_start=? AND current=1',target,item.metric,item.source,item.ts);
      if(last?.value===item.value&&last.quality===item.quality)return false;
      identity.push(item.quality,item.fetched);
    }
    const id=key(...identity);
    const exists=get('SELECT id,current FROM kg_observations WHERE id=?',id);
    if(exists)return false;
    const valueText=item.detail+' · '+item.metric+': '+item.value+' '+item.unit;
    const ev=evidence({source:item.source,url:item.url,kind:'measurement',quality:92,measured:item.ts,
      fetched:item.fetched,available:item.fetched,indexed:now,precision:item.frequency,
      identity:key('series',target,item.metric,item.ts),title:item.entity.name,excerpt:clean(valueText,250)});
    if(!ev)return false;
    const findPrevious=`SELECT id,evidence,period_start,period_end,fetched_at
      FROM kg_observations WHERE target=? AND metric=? AND source=? AND unit=? AND current=1`;
    const same=get(findPrevious+' AND period_start=? ORDER BY indexed_at DESC LIMIT 1',target,item.metric,item.source,item.unit,item.ts);
    const older=get(findPrevious+' AND period_start<? ORDER BY period_start DESC LIMIT 1',target,item.metric,item.source,item.unit,item.ts);
    const newer=get(findPrevious+' AND period_start>? ORDER BY period_start ASC LIMIT 1',target,item.metric,item.source,item.unit,item.ts);
    const current=!same||item.fetched!==null&&(same.fetched_at===null||item.fetched>=same.fetched_at);
    if(same&&current)run('UPDATE kg_observations SET current=0 WHERE id=?',same.id);
    entity(node('OBSERVATION',id,item.value+' '+item.unit,{country:item.entity.country}),now);
    run('INSERT INTO kg_observations VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,target,item.source,item.metric,item.value,item.unit,
      item.currency,item.frequency,item.ts,item.end,item.fetched,item.fetched,now,ev,item.quality,VERSION,Number(current),same?.id??null);
    relation(id,target,'OBSERVED_FOR',[ev],now,{from:item.ts,to:item.end,units:true,reason:'Odczyt źródłowy przypisany do zdefiniowanego szeregu.'});
    if(!item.domain){
    const claim=entity(node('CLAIM',key('claim',id),'Odczyt · '+item.entity.name+' · '+item.value+' '+item.unit),now);
    relation(id,claim,'SUPPORTS',[ev],now,{from:item.ts,to:item.end,units:true,reason:'Opublikowana wartość źródłowa wspiera to twierdzenie o odczycie.'});
    if(same&&current) {
      const oldClaim=key('claim',same.id);
      if(get('SELECT id FROM kg_entities WHERE id=?',oldClaim)) {
        relation(id,oldClaim,'CONTRADICTS',[ev,same.evidence],now,{from:item.ts,to:item.end,units:true,
          reason:'Źródło zrewidowało odczyt tego samego szeregu i okresu.',mechanism:'revised-source-reading'});
        relation(same.id,oldClaim,'SUPPORTS',[ev],now,{polarity:'oppose',units:true,reason:'Nowszy odczyt tego samego szeregu podważa poprzedni.'});
      }
    }
    const before=(first,second)=>relation(first.id,second.id,'PRECEDES',[first.evidence,second.evidence],now,{
      origin:'deterministic',temporal:true,units:true,from:first.period_start,to:second.period_end,
      reason:'Wcześniejszy rozłączny okres pomiaru tego samego szeregu.'});
    const here={id,evidence:ev,period_start:item.ts,period_end:item.end};
    if(current&&older&&older.period_end<=item.ts)before(older,here);
    if(current&&newer&&item.end<=newer.period_start)before(here,newer);
    }else if(item.dimensions.portid||item.lat||item.entity.lat!=null){
      const port=item.dimensions.portid;
      const ref=node(port?(port.startsWith('port')?'PORT':'TRANSPORT_ROUTE'):'CITY',key('site',item.source,port||item.geo),item.geo,{lat:item.entity.lat,lon:item.entity.lon,country:item.entity.country});
      relation(target,entity(ref,now),'RELATED_TO',[ev],now,{reason:'Zakres przestrzenny szeregu podany przez dostawcę.'});
    }
    place(target,country(item.entity.country),ev,now);
    for(const topic of item.themes) {
      const other=entity(topic,now),type=item.entity.type==='MARKET_INSTRUMENT'?'EXPOSED_TO':
        ['PORT','TRANSPORT_ROUTE'].includes(item.entity.type)&&topic===themes.shipping?'PART_OF':'RELATED_TO';
      const reason=type==='EXPOSED_TO'?'Definicja serii cenowej wskazuje mierzony surowiec.':
        topic===themes.goods?'Źródło raportuje osobną kategorię zawinięć tankowców.':'Klasyfikacja na podstawie definicji pomiaru źródłowego.';
      relation(target,other,type,[ev],now,{reason,origin:'reference',mechanism:'series-definition'});
    }
    if(item.denomination)relation(target,entity(item.denomination,now),'DEPENDS_ON',[ev],now,
      {reason:'Wartość notowania jest zdefiniowana w tej walucie kwotowanej.',origin:'reference',mechanism:'quote-currency'});
    return true;
  }
  function material(row,now,group=false) {
    const candidates=mentions(row);
    const iso=country(row.country);
    if(row.country&&!iso)run('INSERT OR IGNORE INTO kg_unresolved VALUES(?,?,?,?,?,?)',
      key('resolution',row.country),clean(row.country,30),'COUNTRY','Nieznany identyfikator ISO-3166-1',null,now);
    const trueGroup=group?'group:'+row.id:'event:'+row.key;
    // Keep source metadata for events of interest, and avoid generating nodes for news with only generic country labels.
    if(!candidates.length&&(!iso||!group||row.level<3))return false;
    const base=eventEvidence(row,now);
    if(!base)return false;
    const ev=evidence(base);
    if(!ev)return false;
    const currentEntity=node(group?'EVENT_GROUP':'EVENT',trueGroup,row.title,
      {country:iso?.country,region:row.region||iso?.region,confidence:100,namespace:group?'intel-group':'gp-event',external:group?row.id:row.key});
    const subject=entity(currentEntity,now);
    place(subject,iso,ev,now);
    const seen=base.eventAt??base.published??base.fetched;
    if(seen===null)return true;
    const fact=get('SELECT fingerprint FROM kg_evidence WHERE id=?',ev);
    const left={id:subject,seen,fingerprint:fact.fingerprint,country:iso?.country,category:row.cat,title:row.title};
    let remaining=graphLimits.candidates;
    for(const [index,item] of candidates.entries()) {
      const id=entity(item,now);
      const old=get('SELECT evidence FROM kg_mentions WHERE entity=? AND subject=?',id,subject);
      if(old?.evidence===ev)continue;
      run(`INSERT INTO kg_mentions VALUES(?,?,?,?) ON CONFLICT(entity,subject) DO UPDATE SET evidence=excluded.evidence,seen=excluded.seen`,
        id,subject,ev,seen);
      relation(id,subject,'MENTIONED_IN',[ev],now,{from:seen,to:seen+1,reason:'Jawne dopasowanie nazwy lub aliasu w nagłówku źródła.'});
      if(!group||remaining<=0||item.type==='SECTOR')continue;
      const window=item.id===themes.crude.id?'markets':item.id===themes.trade.id?'trade':'policy';
      const days=windows[window],originalDays={markets:3,trade:7,policy:10}[window];
      const matches=all(`SELECT m.subject AS id,m.seen,m.evidence,e.country,x.fingerprint,g.title,g.cat AS category
        FROM kg_mentions m JOIN kg_entities e ON m.subject=e.id JOIN kg_evidence x ON x.id=m.evidence
        JOIN intel_groups g ON g.id=e.external_id AND e.type='EVENT_GROUP'
        WHERE m.entity=? AND m.seen BETWEEN ? AND ? AND m.subject<>? ORDER BY m.seen DESC LIMIT ?`,
      id,seen-days*DAY,seen+days*DAY,subject,Math.ceil(remaining/(1+candidates.slice(index+1).filter(x=>x.type!=='SECTOR').length)));
      remaining-=matches.length;
      let added=0;
      for(const right of matches) {
        const c=candidate(left,right,item,days,originalDays);
        if(!c||added>=2){counters.rejected++;continue;}
        relation(subject,right.id,c.type,[ev,right.evidence],now,{...c.options,reason:c.reason,
          from:Math.min(seen,right.seen),to:Math.max(seen,right.seen)+1});
        added++;
      }
    }
    return true;
  }
  function ingest(kind,row,now,queued=null) {
    if(!row)return false;
    if(kind==='quote'){const data=quote(row);return data?observe(data,now):false;}
    if(kind==='snapshot')return snapshot(row,queued).map(x=>observe(x,now)).some(Boolean);
    if(kind==='event') {const reading=structuredEvent(row);return reading?observe(reading,now):material(row,now);}
    if(kind==='group') {
      let e;
      try{[e]=JSON.parse(row.evidence);}catch{return false;}
      const source=e?.key&&get('SELECT * FROM events WHERE key=?',e.key);
      return source?material({...source,...row,key:source.key,source:source.source,url:source.url,
        detail:source.detail,summary:source.summary,published:source.published,fetched:source.fetched,
        ts:source.ts,verification:source.verification},now,true):false;
    }
    if(kind==='pair') {
      const a='group:'+row.a,b='group:'+row.b;
      const shared=get(`SELECT m.entity FROM kg_mentions m JOIN kg_mentions n ON n.entity=m.entity
        WHERE m.subject=? AND n.subject=? LIMIT 1`,a,b);
      if(!shared){counters.rejected++;return false;}
      // Existing AI proposals do not become evidence. Use the same independently indexed sources.
      const entries=all('SELECT evidence FROM kg_mentions WHERE entity=? AND subject IN (?,?)',shared.entity,a,b);
      return Boolean(relation(a,b,'RELATED_TO',entries.map(e=>e.evidence),now,
        {origin:'deterministic',reason:'Wspólna jawnie wymieniona encja w materiałach obu grup.'}));
    }
    return false;
  }
  // Strong identifier only. Redirect aliases and preserve the original identifier and historical edges.
  function merge(from,to,now) {
    return transaction(db,()=>{
      const a=get('SELECT * FROM kg_entities WHERE id=?',from),b=get('SELECT * FROM kg_entities WHERE id=?',to);
      if(!a||!b||a.type!==b.type||from===to||a.merged_into||b.merged_into||!a.external_id||
        (a.namespace!==b.namespace||a.external_id!==b.external_id)&&
        !(a.type==='COUNTRY'&&a.country&&a.country===b.country))return false;
      run('INSERT OR IGNORE INTO kg_aliases SELECT norm,?,label,source,reliability FROM kg_aliases WHERE entity=?',to,from);
      run("UPDATE kg_entities SET status='merged',merged_into=?,last_seen=? WHERE id=?",to,now,from);
      return true;
    });
  }
  return {observe,ingest,relation,entity,evidence,merge,counters};
}
