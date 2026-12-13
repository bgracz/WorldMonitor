import {DatabaseSync} from 'node:sqlite';
import {makeBudget,CAPS,MAX_WIRE_BYTES,estimatePrice} from '../server/intelligence/budget.mjs';

const [path,date,apply]=process.argv.slice(2);
if(!path||!/^\d{4}-\d{2}-\d{2}$/.test(date)||apply!==undefined&&apply!=='--enqueue') {
  throw Error('Użycie: weekly-revision.mjs PLIK DATA [--enqueue]');
}
const db=new DatabaseSync(path,{readOnly:apply!=='--enqueue'});
try{
  const original='brief:weekly:'+date;
  const report=db.prepare("SELECT period_start,period_end,model,body FROM intel_document WHERE id=? AND kind='brief' AND scope='weekly'").get(original);
  const parent=db.prepare("SELECT id,status,cost,ts FROM intel_premium_calls WHERE job=? AND kind='brief' AND brief_slot='weekly'").get(original);
  if(!report||report.model!=='rules'||!JSON.parse(report.body).evidence?.length||parent?.cost==null)throw Error('Brak raportu z dowodami lub rozliczonego wywołania.');
  const id=original+':revision-ai',now=Date.now();
  const saved=db.prepare('SELECT state,error FROM intel_jobs WHERE id=?').get(id);
  if(saved)console.log(JSON.stringify({id,...saved}));
  else {
    const budget=apply==='--enqueue'?makeBudget(db,CAPS):null;
    const reservedPrice=estimatePrice(MAX_WIRE_BYTES,CAPS.output);
    const gate=budget?.check(now,'brief',reservedPrice,original+':retry',{retryOf:parent.id});
    if(gate)throw Error('Wstrzymano zadanie · '+gate.reason);
    if(apply==='--enqueue'){
      const payload={manual:true,at:report.period_end,mode:'weekly',original,retryOf:parent.id};
      const query=db.prepare(`INSERT OR IGNORE INTO intel_jobs(id,kind,scope,priority,created,due,state,payload)
        SELECT ?,'brief','weekly',100,?,?,'waiting',?
        WHERE (SELECT count(*) FROM intel_jobs WHERE state IN ('waiting','running'))<160`);
      if(!query.run(id,now,now,JSON.stringify(payload)).changes)throw Error('Brak miejsca w kolejce lub zadanie już istnieje.');
    }
    console.log(JSON.stringify({id,range:[report.period_start,report.period_end],parent:parent.id,queued:apply==='--enqueue'}));
  }
}finally{db.close();}
