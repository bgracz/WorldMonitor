import assert from 'node:assert/strict';
import {realpathSync,statSync} from 'node:fs';
import {openStore} from '../server/store.mjs';
import {createAgent} from '../server/intelligence/agent.mjs';
import {migrate,registerInputs,transaction} from '../server/knowledge/storage.mjs';
import {knowledgeScheduler} from '../server/knowledge/scheduler.mjs';
import {ready} from '../server/data/engine.mjs';
const path=realpathSync(process.argv[2]);
assert.ok(path.endsWith('/restore/globalpulse.sqlite')&&statSync(path).nlink===1);
const store=openStore(path),{db}=store;
const snapshot=()=>['intel_premium_calls','intel_alerts','intel_document','kg_state','dx_jobs'].map(k=>db.prepare('select * from '+k+' order by rowid').all());
const base=snapshot();
for(let i=0;i<2;i++){
 const agent=createAgent(store,{auto:false,env:{},fetcher:()=>{throw Error('Network forbidden')}});
 transaction(db,()=>{migrate(db);registerInputs(db)});ready(store);
 const ops=agent.operations();
 assert.equal(ops.premium.limits.budget,1e9);
 assert.deepEqual(snapshot(),base);
}
const scheduler=knowledgeScheduler(db,path);
console.log('reconciliation sample',scheduler.reconcile(100,Date.now()));
assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');
console.log('MIGRATION PASS',db.prepare('pragma page_count').get());
store.close();
