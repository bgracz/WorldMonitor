import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStore } from '../server/store.mjs';
import { initIntelligence } from '../server/intelligence/storage.mjs';
import { migrate,registerInputs,transaction } from '../server/knowledge/storage.mjs';
import { graphQueries,graphFilters } from '../server/knowledge/queries.mjs';
import { knowledgeScheduler } from '../server/knowledge/scheduler.mjs';
import { profiles } from '../server/knowledge/resources.mjs';

const path=process.argv[2];
if(!path)throw Error('Podaj ścieżkę bazy źródłowej. Zostanie otwarta w trybie odczytu.');
const source=new DatabaseSync(path,{readOnly:true});
const {now}=source.prepare('SELECT max(fetched) now FROM events').get();
if(!now)throw Error('Brak zdarzeń do porównania');
const events=source.prepare(`SELECT * FROM events WHERE cat IN ('geo','energy','economy','finance','maritime','trade','conflict')
  AND ts>? ORDER BY ts DESC LIMIT 1000`).all(now-30*86_400_000);
const pendingIds=new Set(events.map(e=>e.key));
const groups=source.prepare('SELECT * FROM intel_groups ORDER BY last DESC LIMIT 20000').all().filter(g=>pendingIds.has(g.event_key));
const quotes=source.prepare('SELECT * FROM quotes WHERE ts>? ORDER BY ts DESC LIMIT 600').all(now-30*86_400_000);
source.close();
const previous=process.argv[3]?await import(pathToFileURL(resolve(process.argv[3],'server/knowledge/scheduler.mjs'))):null;
const previousQueries=process.argv[3]?await import(pathToFileURL(resolve(process.argv[3],'server/knowledge/queries.mjs'))):null;

function evaluate(name,limit,scheduler,api) {
  const {db,close}=openStore(':memory:');
  initIntelligence(db);migrate(db);registerInputs(db);
  transaction(db,()=>{
    for(const [table,rows] of Object.entries({events,intel_groups:groups,quotes})){
      if(!rows.length)continue;
      const keys=Object.keys(rows[0]);
      const insert=db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(()=>'?').join(',')})`);
      for(const row of rows)insert.run(...Object.values(row));
    }
  });
  const reader=scheduler(db,':memory:',{now:()=>now});
  const started=performance.now(),cpu=process.cpuUsage();
  let processed=0,steps=0,maxMs=0;
  const times=[];
  while(true){
    const t=performance.now();
    const n=reader.live(limit,now);
    if(!n)break;
    processed+=n;steps++;
    const time=performance.now()-t;
    maxMs=Math.max(maxMs,time);times.push(time);
  }
  const elapsed=performance.now()-started;
  const use=process.cpuUsage(cpu);
  const kg=api.graphQueries(db),opts=api.graphFilters({depth:'2'},now);
  const selections=['commodity:crude','topic:trade','sector:shipping'].filter(id=>db.prepare('SELECT id FROM kg_entities WHERE id=?').get(id));
  const reads=[];
  for(let i=0;i<60&&selections.length;i++){
    const t=performance.now();kg.traverse(selections[i%selections.length],null,opts);reads.push(performance.now()-t);
  }
  const pct=(nums,p)=>nums.sort((a,b)=>a-b)[Math.floor((nums.length-1)*p)]??null;
  const metrics={name,limit,processed,steps,elapsed,perSec:processed*1000/elapsed,writeP95:pct(times,.95),maxMs,readP95:pct(reads,.95),
    cpuMs:(use.user+use.system)/1000,rss:process.memoryUsage().rss,
    graph:db.prepare('SELECT count(*) n FROM kg_relations').get().n};
  close();
  return metrics;
}
const current={graphQueries,graphFilters};
console.log(JSON.stringify({input:{events:events.length,groups:groups.length,quotes:quotes.length},runs:[
  evaluate('v0.3.0',40,previous?.knowledgeScheduler||knowledgeScheduler,previousQueries||current),
  evaluate('BALANCED',profiles.BALANCED.batch,knowledgeScheduler,current),
  evaluate('PERFORMANCE',profiles.PERFORMANCE.batch,knowledgeScheduler,current)
]},null,2));
