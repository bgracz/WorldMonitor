import { parentPort,workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { migrate,registerInputs,transaction } from './storage.mjs';
import { enforcePageBudget } from './resources.mjs';
import { reviseTradeMentions } from './corrections.mjs';
import { knowledgeScheduler } from './scheduler.mjs';

const db=new DatabaseSync(workerData.path);
db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=350; PRAGMA cache_size=-4500; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=1048576; PRAGMA temp_store=MEMORY');
enforcePageBudget(db);
transaction(db,()=>{migrate(db);registerInputs(db);});
reviseTradeMentions(db);
const scheduler=knowledgeScheduler(db,workerData.path);
parentPort.postMessage({ready:true});
parentPort.on('message',options=>{
  try{parentPort.postMessage({result:scheduler.cycle(options)});}
  catch(error){parentPort.postMessage({error:error.errcode===5?'sqlite-zajęty':error.code||error.name});}
});
