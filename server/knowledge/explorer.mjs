import {normalize} from './normalization.mjs';
import {DAY,types,state} from './storage.mjs';
import {totals,history} from './monitor.mjs';

const domains={
  'Klimat':"namespace='dx:climate'", 'Sankcje':"id GLOB 'OFAC:*' OR id GLOB 'EU-FSF:*'",
  'Energia i surowce':"namespace='dx:energy' OR type='COMMODITY' OR id IN ('sector:energy','fred:DCOILBRENTEU','fred:DCOILWTICO','fred:DHHNGSP')",
  'Gospodarka i rynki':"type IN ('MARKET_INSTRUMENT','ECONOMIC_INDICATOR')",
  'Transport morski':"namespace='dx:shipping' OR type IN ('PORT','TRANSPORT_ROUTE') OR id IN ('sector:shipping','topic:tankers')",
  'Handel':"namespace='dx:trade' OR id IN ('topic:trade','sector:shipping','topic:tankers')",
  'Waluty i krypto':"type='MARKET_INSTRUMENT' AND instr(id,'/')>0",
  'Państwa i regiony':"type IN ('COUNTRY','REGION')",
  'Organizacje':"type IN ('ORGANIZATION','COMPANY')",
  'Miasta i lokalizacje':"type IN ('CITY','LOCATION','INFRASTRUCTURE')",
  'Tematy i sektory':"type IN ('TOPIC','SECTOR')",
  'Wydarzenia':"type IN ('EVENT','EVENT_GROUP')"
};
const visible="merged_into IS NULL AND type NOT IN ('CLAIM','OBSERVATION')";
const sorts={name:'norm',recent:'last_seen DESC',first:'first_seen DESC',links:'links DESC',proofs:'proofs DESC',samples:'samples DESC'};
const allowed={overview:[],growth:['days'],domains:[],entities:['q','domain','type','region','country','sort','page','since','first','links','samples','proofs'],activity:['days'],discoveries:['type','page','all']};
export function validQuery(path,q){
  return Object.hasOwn(allowed,path)&&Object.entries(q).every(([k,v])=>allowed[path].includes(k)&&typeof v==='string'&&v.length<=100&&(
    k==='days'?(path==='activity'?['1','7','30']:['1','7','30','90','365','730']).includes(v):
    k==='sort'?Object.hasOwn(sorts,v):k==='domain'?Object.hasOwn(domains,v):
    k==='type'?(path==='discoveries'?types.includes(v):/^[A-Z_]{1,32}$/.test(v)):
    k==='country'?/^[A-Z]{2}$/.test(v):k==='all'?v==='1':
    ['links','samples','proofs','page'].includes(k)?/^\d{1,5}$/.test(v):
    ['first','since'].includes(k)?/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v)):true));
}
const sides=select=>['a','b'].map(c=>select(c)).join(' UNION ALL ');
const counts=`(SELECT count(*) FROM kg_relations WHERE a=e.id)+(SELECT count(*) FROM kg_relations WHERE b=e.id) links,
 (SELECT count(*) FROM kg_observations WHERE target=e.id) samples,
 (SELECT count(DISTINCT l.evidence) FROM kg_relations r JOIN kg_relation_evidence l ON l.relation=r.id WHERE (r.a=e.id OR r.b=e.id) AND l.polarity='support') proofs`;
export function explore(db,path,q={},at=Date.now()){
  if(!validQuery(path,q))throw Error('Niepoprawne parametry');
  const all=(sql,...p)=>db.prepare(sql).all(...p),one=(sql,...p)=>db.prepare(sql).get(...p);
  const offset=Number(q.page||0)*25;
  if(path==='overview'){
    const last=one('SELECT info FROM kg_resource_metrics ORDER BY hour DESC LIMIT 1');
    const usage=last&&JSON.parse(last.info);
    return {at,...totals(db),quality:state(db).get('quality-v1'),size:usage?.usage?.find(r=>r.area==='knowledge')?.bytes,sizeAt:usage?.at,
      utc:one('SELECT * FROM kg_daily_metrics WHERE day=?',Math.floor(at/DAY)),
      ...one('SELECT count(*) queue,min(queued) oldest FROM kg_inbox')};
  }
  if(path==='growth')return history(db,Number(q.days||7),at);
  if(path==='domains'){
    const rows=[];
    for(const [name,rule] of Object.entries(domains)){
      const members='SELECT id,name,last_seen FROM kg_entities INDEXED BY kg_catalog WHERE '+visible+' AND ('+rule+')';
      const x=one('SELECT count(*) n,max(last_seen) last FROM ('+members+')');
      if(!x.n)continue;
      const links=one('WITH members AS MATERIALIZED ('+members+') SELECT count(distinct edge) n FROM ('+sides(c=>'SELECT r.id edge FROM members m CROSS JOIN kg_relations r ON r.'+c+'=m.id')+')').n;
      rows.push({...x,name,links,examples:all(members+' ORDER BY length(name),name LIMIT 3')});
    }
    return {at,rows};
  }
  if(path==='entities'){
    const filters=['merged_into IS NULL'],params=[];
    if(q.domain)filters.push('('+domains[q.domain]+')');
    for(const k of ['country','type','region'])if(q[k]){filters.push(k+'=?');params.push(q[k]);}
    if(q.q){
      const n=normalize(q.q);
      filters.push('e.id IN (SELECT entity FROM kg_aliases WHERE norm>=? AND norm<? UNION SELECT id FROM kg_entities WHERE norm>=? AND norm<?)');
      params.push(n,n+'\uffff',n,n+'\uffff');
    }
    for(const [k,col] of [['first','first_seen'],['since','last_seen'],['links','links'],['samples','samples'],['proofs','proofs']])
      if(q[k]){filters.push(col+'>=?');params.push(k==='first'||k==='since'?Date.parse(q[k]):Number(q[k]));}
    const rows=all(`SELECT e.id,e.name,e.type,e.country,e.region,e.last_seen,e.first_seen,${counts}
      FROM kg_entities e WHERE ${filters.join(' AND ')} ORDER BY ${sorts[q.sort||'recent']},id LIMIT 26 OFFSET ?`,...params,offset);
    return {at,rows:rows.slice(0,25),more:rows.length>25};
  }
  if(path==='activity'){
    const start=at-Number(q.days||1)*DAY;
    const rows=all(`WITH changes AS MATERIALIZED (SELECT a,b,first_seen>=? fresh FROM kg_relations WHERE updated BETWEEN ? AND ?),
      ranked AS (SELECT id,count(*) n,sum(fresh) fresh FROM (SELECT a id,fresh FROM changes UNION ALL SELECT b,fresh FROM changes) GROUP BY id)
      SELECT r.*,e.name FROM ranked r JOIN kg_entities e ON e.id=r.id WHERE e.type NOT IN ('OBSERVATION','CLAIM') AND e.merged_into IS NULL ORDER BY n DESC,r.id LIMIT 12`,start,start,at);
    return {at,rows};
  }
  const main=q.type?[q.type]:q.all?[null]:['RELATED_TO','SAME_TOPIC','EXPOSED_TO','DEPENDS_ON','CONTRADICTS'];
  const list=main.flatMap(type=>all(`SELECT id,a,b,type,quality,status,reason,first_seen,updated,symmetric FROM kg_relations ${type?'WHERE type=?':''} ORDER BY updated DESC LIMIT 26 OFFSET ?`,...(type?[type]:[]),offset)).sort((a,b)=>b.updated-a.updated);
  const rows=list.slice(0,25).map(r=>{
    const previous=one('SELECT status FROM kg_revisions WHERE relation=? AND updated<? ORDER BY updated DESC LIMIT 1',r.id,r.updated);
    return {...r,aName:one('SELECT name FROM kg_entities WHERE id=?',r.a).name,bName:one('SELECT name FROM kg_entities WHERE id=?',r.b).name,
      proofs:one('SELECT count(*) n FROM kg_relation_evidence WHERE relation=?',r.id).n,
      change:previous&&previous.status!==r.status?'zmiana statusu':r.updated===r.first_seen?'nowa':'aktualizacja'};
  });
  return {at,rows,more:list.length>25};
}
