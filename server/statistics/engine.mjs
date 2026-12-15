import {catalogProfileFacets,openCatalog} from './catalog.mjs';
import {createHash} from 'node:crypto';
import {catalog,DAY,dimensions,STAT_VERSION} from './policy.mjs';
import {historyReader,HISTORY_DAYS,qualify,methodQualifications} from './history.mjs';
import {analyzeSeries} from './methods.mjs';
import {transaction} from '../knowledge/storage.mjs';

export function statisticsEngine(db,{series=catalog,dynamic=false}={}){
  const read=historyReader(db);
  const state=db.prepare('SELECT revision,stamp,profile FROM si_state WHERE series=?');
  const sourceName=db.prepare('SELECT name FROM kg_entities WHERE id=?');
  const revisions=db.prepare(`SELECT count(*) n,max(o.rowid) ordinal,max(o.indexed_at) time
    FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
    WHERE ${dimensions.map(k=>'o.'+k+' IS ?').join(' AND ')}
    AND o.period_start>=? AND o.period_end<=? AND o.indexed_at<=?
    AND coalesce(o.available_at,o.indexed_at)<=? AND coalesce(o.fetched_at,o.indexed_at)<=?
    AND (e.published_at IS NULL OR e.published_at<=?)`);
  const save=db.prepare(`INSERT INTO si_state(series,target,stamp,revision,configuration,profile,result) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(series) DO UPDATE SET stamp=excluded.stamp,revision=excluded.revision,
    configuration=excluded.configuration,profile=excluded.profile,result=excluded.result`);
  const expire=db.prepare("UPDATE si_signals SET status='expired' WHERE status='active' AND expires<=?");
  const replace=db.prepare("UPDATE si_signals SET status='superseded' WHERE series=? AND id<>? AND status='active'");
  const signal=db.prepare(`INSERT INTO si_signals(id,series,evidence,period,observed,expires,status,method,detail)
    VALUES(?,?,?,?,?,?,'active',?,?)
    ON CONFLICT(id) DO UPDATE SET status='active',expires=excluded.expires,detail=excluded.detail`);
  const trim=db.prepare(`DELETE FROM si_signals WHERE id IN (SELECT id FROM si_signals WHERE observed<? ORDER BY observed LIMIT 64)`);
  let cursor=0,next=0,lane=0,profileLane=0;
  const registry=dynamic?openCatalog(db):null;
  const updateFacets=dynamic?catalogProfileFacets(db):null;
  const previousProfile=dynamic?db.prepare('SELECT payload FROM si_profile_history WHERE series=? ORDER BY day DESC LIMIT 1'):null;
  const saveProfile=dynamic?db.prepare(`INSERT INTO si_profile_history VALUES(?,?,?,?)
    ON CONFLICT(series,day) DO UPDATE SET stamp=excluded.stamp,payload=excluded.payload`):null;
  function tick(now){
    if(now<next)return 0;
    if(registry){
      // Three independent lanes prevent a persistent incoming stream from
      // starving the historical cursor or profiles waiting to be computed.
      const current=lane++%3;
      if((current===0&&registry.refresh(now))||(current===1&&registry.discover(now))){
        next=now+8000;
        return 1;
      }
    }
    const def=registry?registry.next(now,profileLane++%2===0):series[cursor];
    if(!def)return 0;
    const existing=state.get(def.id);
    const input=revisions.get(...dimensions.map(k=>def[k]??null),now-HISTORY_DAYS*DAY,now,now,now,now,now);
    const revision=[STAT_VERSION,registry?'dynamic-v6':'legacy',input.n,input.ordinal,input.time].join(':');
    const profileBefore=existing?JSON.parse(existing.profile):null;
    const freshUntil=profileBefore?.lastEnd==null?Infinity:profileBefore.lastEnd+def.freshDays*DAY;
    const freshnessChanged=existing&&existing.stamp<=freshUntil&&now>freshUntil;
    if(existing?.revision===revision&&!freshnessChanged){
      if(registry)registry.defer(def.id,now+6*3600000);else cursor=(cursor+1)%series.length;
      next=now+8000;
      return 0;
    }
    const rows=read(def,now),profile=qualify(def,rows,now);
    const result=analyzeSeries(def,rows,profile,now);
    const name=sourceName.get(def.target)?.name??def.metric;
    const qualification=registry?methodQualifications(def,profile,rows,now):null;
    transaction(db,()=>{
      save.run(def.id,def.target,now,revision,JSON.stringify({...def,name}),JSON.stringify(registry?{...profile,qualification}:profile),result?JSON.stringify(result):null);
      if(registry){
        registry.defer(def.id,now+6*3600000);
        const methods=Object.fromEntries(Object.entries(qualification.methods).map(([m,v])=>[m,v.status]));
        updateFacets(def.id,methods);
        const summary=JSON.stringify({status:profile.status,periods:profile.count,coverage:profile.completeness??null,methods});
        if(previousProfile.get(def.id)?.payload!==summary)
          saveProfile.run(def.id,Math.floor(now/DAY),now,summary);
      }
      expire.run(now);
      trim.run(now-180*DAY);
      const item=result?.signal;
      const id=item?'signal:'+createHash('sha256').update(JSON.stringify([def.id,result.period,result.evidence,item.method,
        item.direction,STAT_VERSION])).digest('hex').slice(0,32):'';
      replace.run(def.id,id);
      if(item){
        const expires=result.periodEnd+def.freshDays*DAY;
        signal.run(id,def.id,result.evidence,result.period,now,expires,item.method,
          JSON.stringify({...item,version:STAT_VERSION,value:result.value,quality:profile.status,unit:def.unit}));
      }
    });
    if(!registry)cursor=(cursor+1)%series.length;
    next=now+15_000;
    return 1;
  }
  return {tick};
}
