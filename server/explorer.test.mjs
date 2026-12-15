import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate,DAY} from './knowledge/storage.mjs';
import {monitor,history,totals,localDay} from './knowledge/monitor.mjs';
import {validQuery,explore} from './knowledge/explorer.mjs';

const now=Date.parse('2026-03-28T22:59:55Z');
function setup(){
 const db=new DatabaseSync(':memory:');migrate(db);
 for(let i=0;i<32;i++)db.prepare('INSERT INTO kg_entities(id,name,norm,type,first_seen,last_seen,confidence,country,region) VALUES(?,?,?,?,?,?,?,?,?)')
   .run('port:'+i,'P'+i,'p'+i,'PORT',now-i,now-i,98,'PL','Europe');
 db.exec("INSERT INTO kg_aliases VALUES('gdansk','port:1','Gdańsk','source',100)");
 for(const [i,status] of ['sporna','nieaktualna','udokumentowana'].entries())
   db.prepare("INSERT INTO kg_relations VALUES(?,?,?,'RELATED_TO',1,?,?,NULL,NULL,?,80,'text','{}','v1','direct')").run('r'+i,'port:0','port:'+(i+1),now-2*DAY,now-i*DAY,status);
 return db;
}
const sample=(n)=>({disk:{total:0,free:2e9},queue:n,lag:n*1000});
test('Flow and negative net survive restart, rollback and cascading deletion',()=>{
 const db=setup();migrate(db);
 db.exec("BEGIN; DELETE FROM kg_entities WHERE id='port:0'; ROLLBACK;");
 assert.equal(totals(db).values.relations,3);
 db.exec("DELETE FROM kg_entities WHERE id='port:0'");
 const x=totals(db);assert.equal(x.values.entities,31);assert.equal(x.removed.relations,3);
 assert.equal(x.created.relations,3);assert.equal(x.values.relations,0);db.close();
});
test('Actual queue samples, paused history and local DST boundary, no fake prior baseline',()=>{
 const db=setup(),tick=monitor(db);
 const guard={resource:'normal',pause:false};
 tick(now,sample(4),'nowe dane',4,guard,false,1);
 assert.equal(history(db,7,now).daily.length,1);
 tick(now+2000,sample(8),'historia',2,guard,false,2);
 tick(now+8000,sample(0),'',0,guard,true,0);
 const days=history(db,7,now+8000).daily;
 assert.equal(days.length,2);assert.equal(days[0].sum/days[0].n,6);assert.equal(days[0].peak,8);
 assert.equal(days[0].live,4);assert.equal(days[0].history,2);assert.equal(days[1].pauses,1);
 assert.equal(localDay(now+DAY),'2026-03-30');
 assert.equal(localDay(Date.parse('2026-10-25T22:30Z')),'2026-10-25');
 monitor(db)(now+9000,sample(2),'',0,guard,false,0);
 assert.equal(history(db,7,now+9000).daily[1].n,2);
 tick(now+731*DAY,sample(0),'',0,guard,false,0);
 assert.equal(db.prepare('SELECT count(*) n FROM kg_rollup').get().n,2);
 db.close();
});
test('Dynamic domains, alias, pagination, sorting and activity windows',()=>{
 const db=setup();
 const get=(path,q)=>explore(db,path,q,now);
 assert.equal(get('domains').rows[0].n,32);
 assert.equal(get('entities',{q:'Gdańsk'}).rows[0].id,'port:1');
 assert.equal(get('entities',{country:'PL',region:'Europe',page:'1'}).rows.length,7);
 assert.equal(get('entities',{sort:'links',domain:'Transport morski'}).rows[0].links,3);
 assert.equal(get('activity',{days:'1'}).rows[0].n,2);
 assert.equal(get('activity',{days:'30'}).rows[0].n,3);
 assert.equal(get('discoveries',{type:'RELATED_TO'}).rows[0].status,'sporna');
 db.close();
});
test('Quality measures unsupported edges, missing metrics and actual statuses',()=>{
 const db=setup();assert.equal(explore(db,'overview').quality,null);
 const update=monitor(db);
 update(now,sample(0),'',0,{pause:false,backfill:false,resource:'spowolnienie'},false,0);
 assert.equal(explore(db,'overview').quality,null);
 update(now+1000,sample(0),'',0,{pause:false,backfill:true,resource:'normal'},false,0);
 const q=explore(db,'overview').quality;
 assert.equal(q.distribution[0].proofs,0);assert.equal(q.distribution[0].n,3);
 assert.equal(q.status.sporna,1);assert.equal(q.status.nieaktualna,1);db.close();
});
test('No dynamic SQL names, oversized input or unbounded calendars',()=>{
 for(const q of [{sort:'name;DROP TABLE kg_entities'},{sort:'constructor'},{page:'-1'},{q:'a'.repeat(101)},{page:['2']},{domain:'fake'}])
   assert.equal(validQuery('entities',q),false);
 assert.equal(validQuery('growth',{days:'731'}),false);
});
