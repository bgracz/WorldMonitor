import { performance } from 'node:perf_hooks';
import { DAY,types } from './storage.mjs';
import { graphLimits,retention } from './resources.mjs';
import { normalize } from './normalization.mjs';

export const cases={
  energy:{title:'Energetyka, gospodarka i transport',seeds:['fred:DCOILBRENTEU','fred:DCOILWTICO','sector:shipping','topic:tankers'],
    note:'Odczyty cen spot, zawinięcia i wzmianki. Wspólny temat lub okres daje kontekst do dalszej analizy.'},
  trade:{title:'Handel międzynarodowy i infrastruktura',seeds:['topic:trade','sector:shipping','topic:tankers'],
    note:'Źródła opisują porty i zawinięcia. Pokrycie kierunków dostaw i wolumenów handlowych zależy od danych źródłowych.'},
  policy:{title:'Geopolityka i gospodarka',seeds:['topic:sanctions','topic:trade','org:ec','org:wto'],
    note:'Wspólne tematy i instytucje porządkują materiały z różnych krajów. Zmiany cen wymagają odrębnej analizy.'}
};
const idPattern=/^[\w:/.-]{1,140}$/;
export const validId=value=>typeof value==='string'&&idPattern.test(value);
const bounded=(value,min,max,fallback)=>{
  const n=Number(value);
  return value!==''&&Number.isFinite(n)?Math.min(max,Math.max(min,Math.trunc(n))):fallback;
};
const asNumber=value=>typeof value==='string'&&value.length<=16&&/^\d+$/.test(value)?bounded(value,0,8.64e15,null):null;
const allowedEntity=new Set(['COUNTRY','REGION','CITY','LOCATION','ORGANIZATION','COMPANY','SECTOR','COMMODITY','MARKET_INSTRUMENT',
  'ECONOMIC_INDICATOR','PORT','TRANSPORT_ROUTE','INFRASTRUCTURE','EVENT_GROUP','EVENT','TOPIC','OBSERVATION','CLAIM']);
const marks=n=>Array(n).fill('?').join(',');
const parse=(text,fallback=null)=>{try{return JSON.parse(text);}catch{return fallback;}};
const edgeColumns='id,a,b,type,symmetric,first_seen,updated,valid_from,valid_to,status,quality,reason,origin,version';
export function graphFilters(q,now=Date.now(),automated=false) {
  const cutoff=asNumber(q.asOf)??now;
  const from=asNumber(q.from);
  const to=asNumber(q.to);
  return {depth:bounded(q.depth,1,automated?graphLimits.autoDepth:graphLimits.manualDepth,2),quality:bounded(q.quality,0,100,0),
    entity:allowedEntity.has(q.entity)?q.entity:null,relation:types.includes(q.type)?q.type:null,
    from,to,cutoff:Math.min(now,cutoff),historical:q.history==='1'||from!==null||to!==null||q.asOf!==undefined};
}
export function graphQueries(db) {
  const statements=new Map();
  const stmt=sql=>{
    if(!statements.has(sql)){
      if(statements.size>190)statements.clear();
      statements.set(sql,db.prepare(sql));
    }
    return statements.get(sql);
  };
  const all=(sql,...args)=>stmt(sql).all(...args);
  const get=(sql,...args)=>stmt(sql).get(...args);
  const rawEntity=id=>validId(id)?get('SELECT * FROM kg_entities WHERE id=?',id):null;
  const edgeFacts=(ids,cutoff,preview=false)=>{
    if(!ids.length)return [];
    const select=`SELECT l.relation,l.polarity,e.* ${preview?',row_number() OVER(PARTITION BY l.relation,l.polarity ORDER BY e.quality DESC,e.indexed_at DESC) AS position':''}
      FROM kg_relation_evidence l JOIN kg_evidence e ON e.id=l.evidence
      WHERE l.relation IN (${marks(ids.length)}) AND e.indexed_at<=? AND coalesce(e.available_at,e.indexed_at)<=?
      ORDER BY l.polarity,e.quality DESC,e.indexed_at DESC`;
    return all(preview?`SELECT * FROM (${select}) WHERE position=1`:select,...ids,cutoff,cutoff);
  };
  function search(query,type) {
    const n=normalize(typeof query==='string'?query.slice(0,100):'');
    if(!n)return [];
    const filter=allowedEntity.has(type)?' AND e.type=?':'';
    const upper=n+'\u{10ffff}';
    return all(`SELECT e.id,e.name,e.type,e.country,e.region,e.confidence,min(iif(a.norm=?,0,1)) AS rank
      FROM (SELECT * FROM kg_aliases WHERE norm>=? AND norm<? ORDER BY norm LIMIT 240) a
      JOIN kg_entities e ON e.id=a.entity WHERE e.status='active'${filter}
      GROUP BY e.id ORDER BY rank,e.confidence DESC,length(e.name),e.id LIMIT 30`,n,n,upper,...(filter?[type]:[]));
  }
  function adjacent(id,f) {
    const args=[f.quality,f.cutoff];
    let filter=' AND quality>=? AND first_seen<=?';
    if(f.relation){filter+=' AND type=?';args.push(f.relation);}
    if(f.from!=null){filter+=' AND (valid_to IS NULL OR valid_to>=?)';args.push(f.from);}
    if(f.to!=null){filter+=' AND (valid_from IS NULL OR valid_from<=?)';args.push(f.to);}
    if(!f.historical){filter+=" AND status<>'nieaktualna' AND (valid_to IS NULL OR valid_to>=?)";args.push(f.cutoff-retention.graphRelations*DAY);}
    else if(f.cutoff<Date.now()-5000){filter+=' AND updated<=?';args.push(f.cutoff);}
    const read=side=>all(`SELECT ${edgeColumns} FROM kg_relations WHERE ${side}=?${filter}
      ORDER BY quality DESC,updated DESC LIMIT 40`,id,...args);
    return [...read('a'),...read('b')].sort((a,b)=>b.quality-a.quality||b.updated-a.updated).slice(0,40);
  }
  function traverse(start,end,filters) {
    const anchor=rawEntity(start),dest=end?rawEntity(end):null;
    if(!anchor||anchor.first_seen>filters.cutoff||end&&!dest)return null;
    const origin=anchor.merged_into||anchor.id,target=dest?.merged_into||end;
    const subst=origin===anchor.id?anchor:rawEntity(origin);
    const visited=new Map([[origin,subst]]);
    const queue=[[origin,0]],edges=new Map(),parents=new Map();
    const before=performance.now();
    let truncated=false;
    for(let i=0;i<queue.length;i++) {
      if(visited.size>=graphLimits.nodes||edges.size>=graphLimits.edges||performance.now()-before>graphLimits.traversalMs*.8){truncated=true;break;}
      const [id,depth]=queue[i];
      if(depth>=filters.depth)continue;
      for(const row of adjacent(id,filters)) {
        const neighbor=row.a===id?row.b:row.a;
        if(!visited.has(neighbor)){
          if(visited.size>=graphLimits.nodes){truncated=true;break;}
          const entity=rawEntity(neighbor);
          if(!entity||entity.first_seen>filters.cutoff||filters.entity&&entity.type!==filters.entity&&neighbor!==target)continue;
          visited.set(neighbor,entity);queue.push([neighbor,depth+1]);parents.set(neighbor,{node:id,edge:row.id});
        }
        edges.set(row.id,row);
        if(edges.size>=graphLimits.edges){truncated=true;break;}
      }
      if(target&&visited.has(target))break;
    }
    let path=[];
    if(target&&visited.has(target)) {
      let at=target;
      while(at!==origin){const parent=parents.get(at);path.unshift(parent.edge);at=parent.node;}
    }
    const proof=edgeFacts([...edges.keys()],filters.cutoff,true);
    const groups=new Map();
    for(const fact of proof){if(!groups.has(fact.relation))groups.set(fact.relation,[]);groups.get(fact.relation).push(fact);}
    const supported=[...edges.values()].filter(e=>groups.get(e.id)?.some(x=>x.polarity==='support'));
    if(path.some(id=>!supported.some(x=>x.id===id)))path=[];
    return {start:origin,target:target||null,nodes:[...visited.values()],edges:supported.map(row=>({...row,proof:groups.get(row.id).slice(0,2)})),
      path,truncated};
  }
  function relation(id) {
    if(!validId(id))return null;
    const r=get('SELECT * FROM kg_relations WHERE id=?',id);
    if(!r)return null;
    const revisions=all('SELECT * FROM kg_revisions WHERE relation=? ORDER BY updated DESC LIMIT ' + graphLimits.revisions,id)
      .map(x=>({...x,components:parse(x.components)}));
    const nodes=[rawEntity(r.a),rawEntity(r.b)];
    const relatedDocs=nodes.filter(n=>n.type==='EVENT_GROUP').flatMap(n=>all(`SELECT id,title,kind,created,model
      FROM intel_document WHERE kind='event' AND scope=? ORDER BY created DESC LIMIT 3`,n.external_id));
    return {...r,components:parse(r.components),nodes,evidence:edgeFacts([id],Date.now()),revisions,relatedDocs};
  }
  function entity(id) {
    const n=rawEntity(id);
    if(!n)return null;
    return {...n,aliases:all('SELECT label,source,reliability FROM kg_aliases WHERE entity=? ORDER BY reliability DESC LIMIT 30',id),
      evidence:all(`SELECT DISTINCT e.* FROM kg_mentions m JOIN kg_evidence e ON e.id=m.evidence
        WHERE m.entity=? OR m.subject=? ORDER BY e.indexed_at DESC LIMIT 12`,id,id),
      observations:series(id,{}),relations:adjacent(id,graphFilters({history:'1'})).slice(0,12)};
  }
  function series(id,{from=0,to=Date.now(),cutoff=Date.now(),limit=32}={}) {
    if(!validId(id))return [];
    return all(`SELECT o.*,e.url,e.title,e.excerpt,e.published_at FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
      WHERE o.target=? AND o.period_start BETWEEN ? AND ? AND o.indexed_at<=? AND coalesce(o.available_at,o.indexed_at)<=?
      AND NOT EXISTS(SELECT 1 FROM kg_observations n WHERE n.target=o.target AND n.metric=o.metric AND n.source=o.source
       AND n.period_start=o.period_start AND n.unit=o.unit AND n.currency IS o.currency AND n.frequency=o.frequency
       AND n.indexed_at<=? AND coalesce(n.available_at,n.indexed_at)<=?
       AND (coalesce(n.fetched_at,-1),n.indexed_at,n.rowid)>(coalesce(o.fetched_at,-1),o.indexed_at,o.rowid))
      ORDER BY o.period_start DESC,o.indexed_at DESC LIMIT ?`,id,from,to,cutoff,cutoff,cutoff,cutoff,bounded(limit,1,graphLimits.series,32));
  }
  function timeline(ids,filters) {
    const rows=[];
    for(const id of ids.filter(validId).slice(0,4)) {
      rows.push(...series(id,{from:filters.from??0,to:filters.to??filters.cutoff,cutoff:filters.cutoff})
        .map(obs=>({kind:'pomiar',at:obs.period_start,entity:id,title:obs.title,evidence:obs,observation:obs.id})));
      const events=all(`SELECT x.*,n.name,n.id AS subject FROM kg_mentions m JOIN kg_evidence x ON x.id=m.evidence
        JOIN kg_entities n ON n.id=m.subject WHERE m.entity=? AND m.seen BETWEEN ? AND ?
        AND x.indexed_at<=? AND coalesce(x.available_at,x.indexed_at)<=? ORDER BY m.seen DESC LIMIT 28`,id,
      filters.from??0,filters.to??filters.cutoff,filters.cutoff,filters.cutoff);
      rows.push(...events.map(x=>({kind:x.event_at!=null?'zdarzenie':x.published_at!=null?'publikacja':'pozyskanie',
        at:x.event_at??x.published_at??x.fetched_at,entity:id,title:x.name,evidence:x,subject:x.subject})));
      rows.push(...adjacent(id,filters).filter(x=>x.updated>=(filters.from??0)&&x.updated<=(filters.to??filters.cutoff)).slice(0,6).map(x=>({kind:'aktualizacja relacji',at:x.updated,entity:id,title:x.type,relation:x.id})));
    }
    return rows.sort((a,b)=>b.at-a.at).slice(0,100);
  }
  function insights() {
    const work=all(`SELECT r.id,r.a,r.b,r.type,r.status,r.quality,r.updated,r.reason,a.name AS aName,b.name AS bName
      FROM kg_relations r JOIN kg_entities a ON a.id=r.a JOIN kg_entities b ON b.id=r.b
      WHERE r.type IN ('SAME_TOPIC','RELATED_TO','EXPOSED_TO','DEPENDS_ON','CONTRADICTS') AND r.quality>=55
      ORDER BY r.updated DESC LIMIT 12`);
    return work.slice(0,6);
  }
  function caseView(name) {
    if(!Object.hasOwn(cases,name))return null;
    const item=cases[name],settings=graphFilters({depth:'2',history:'1',from:String(Date.now()-30*DAY)});
    const list=item.seeds.map(rawEntity).filter(Boolean);
    const context=name==='policy'?[]:all(`SELECT n.* FROM kg_relations r JOIN kg_entities n ON n.id=r.a
      WHERE r.b=? AND r.type=? AND n.type IN ('PORT','TRANSPORT_ROUTE') ORDER BY r.updated DESC LIMIT 3`,
      name==='energy'?'topic:tankers':'sector:shipping',name==='energy'?'RELATED_TO':'PART_OF');
    const lanes=[...list,...context].slice(0,10).map(n=>timeline([n.id],settings).slice(0,4));
    return {...item,nodes:[...list,...context],timeline:lanes.flat().sort((a,b)=>b.at-a.at).slice(0,36)};
  }
  return {search,traverse,entity,relation,series,timeline,insights,caseView};
}
