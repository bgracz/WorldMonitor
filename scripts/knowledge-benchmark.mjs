import { mkdtempSync,rmSync,statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { openStore } from '../server/store.mjs';
import { initIntelligence } from '../server/intelligence/storage.mjs';
import { migrate,registerInputs,transaction,DAY,state } from '../server/knowledge/storage.mjs';
import { knowledgeScheduler } from '../server/knowledge/scheduler.mjs';
import { graphQueries,graphFilters } from '../server/knowledge/queries.mjs';

const directory=mkdtempSync(join(tmpdir(),'gp-kg-benchmark-'));
const path=join(directory,'main.sqlite');
const store=openStore(path);
const {db}=store;
const clock=Date.UTC(2026,11,10,12);
const n=100_000;
const pre=process.memoryUsage().rss,t0=performance.now(),cpu=process.cpuUsage();
let maxRss=pre,sumRss=0,samples=0;
try {
  initIntelligence(db);migrate(db);registerInputs(db);
  const event=db.prepare("INSERT INTO events(key,source,ts,fetched,cat,title,url,summary,location,accuracy,detail,high,country,published) VALUES (?,'test',?,?,'economy',?,?,'','', '',?,0,?,?)");
  const grouped=db.prepare('INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const locations=['PL','US','GB','SG','DE','BR','NL','JP'];
  for(let base=0;base<n;base+=500)transaction(db,()=>{
    for(let i=base;i<base+500;i++) {
      const t=clock-(i%69)*DAY-i*100,country=locations[i%locations.length];
      const title=i%13===0?(i%2===0?'Oil prices and shipping ':'Trade tariffs and crude oil ')+i:'Other record '+i;
      event.run('bench-'+i,t,t,' '+title,'https://example.test/events/'+i,'Fixture '+i,country,t);
      if(i%13===0)grouped.run('g'+i,title,i%2===0?'energy':'geopolitics',country,'',t,t,t,3,2,'','unconfirmed',
        JSON.stringify([{key:'bench-'+i}]),'v1',1,1,'bench-'+i,null,null);
    }
  });
  const seed=performance.now();
  const runner=knowledgeScheduler(db,path,{now:()=>clock});
  let batches=0,processed=0;
  while(true) {
    const n=runner.live(60,clock);
    if(!n)break;
    processed+=n;batches++;
    if(batches%25===0) {const rss=process.memoryUsage().rss;maxRss=Math.max(maxRss,rss);sumRss+=rss;samples++;}
  }
  const live=performance.now();
  const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
  const before=count('kg_relations'),beforeEvidence=count('kg_evidence');
  const cursor=state(db);
  const runner2=knowledgeScheduler(db,path,{now:()=>clock});
  let passes=0;
  while(cursor.get('backfill',{phase:0}).phase<3&&passes++<3300)runner2.history(60,clock);
  const replay=performance.now();
  const elapsed=[];
  const queries=graphQueries(db),opts=graphFilters({depth:'2'},clock);
  for(let i=0;i<200;i++){
    const start=performance.now();queries.traverse(i%2?'commodity:crude':'topic:trade',null,opts);elapsed.push(performance.now()-start);
  }
  elapsed.sort((a,b)=>a-b);
  const size=statSync(path).size;
  const countByType=db.prepare('SELECT type,count(*) n FROM kg_relations GROUP BY type').all();
  const after=count('kg_relations'),afterEvidence=count('kg_evidence');
  if(before!==after||beforeEvidence!==afterEvidence)throw new Error('Replay changed the number of edges or facts');
  console.log(JSON.stringify({events:n,queued:processed,batchCount:batches,seedMs:Math.round(seed-t0),indexMs:Math.round(live-seed),
    replayMs:Math.round(replay-live),p50:elapsed[100],p95:elapsed[190],eventsPerSecond:Math.round(processed/(live-seed)*1000),
    databaseBytes:size,rssStart:pre,rssMean:Math.round(sumRss/Math.max(1,samples)),rssPeakSampled:maxRss,cpu:process.cpuUsage(cpu),
    entities:count('kg_entities'),evidence:afterEvidence,edges:after,byType:countByType,backfill:cursor.get('backfill'),
    fk:db.prepare('PRAGMA foreign_key_check').all().length,quick:db.prepare('PRAGMA quick_check').get().quick_check},null,2));
}finally{
  store.close();rmSync(directory,{recursive:true,force:true});
}
