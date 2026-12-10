import { readFileSync } from 'node:fs';
import { openStore } from '../server/store.mjs';
import { makeRouter } from '../server/intelligence/router.mjs';

if(process.getuid?.()!==0||process.argv[2]!=='--paid-test') {
  console.error('Uruchom jako root z opcją --paid-test. Wywołanie podlega limitowi GlobalPulse.');
  process.exit(2);
}
const settings=Object.fromEntries(readFileSync('/etc/globalpulse/settings','utf8').split(/\r?\n/)
  .filter(line=>/^GP_AI_[A-Z_]+=/.test(line)).map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
const store=openStore('/var/lib/globalpulse/globalpulse.sqlite');
try {
  const router=makeRouter(store.db,{env:{...settings,GP_AI_OPENROUTER_KEY_FILE:'/etc/globalpulse/ai-openrouter.key'},canWrite:store.canWrite});
  const result=await router.test();
  const report=router.overview();
  const call=report.history.find(x=>x.id===result.id);
  console.log(JSON.stringify({accepted:!!result.result,result,call,balance:report.balance,account:report.account,rates:report.rates,
    enabled:report.tested,diagnostic:report.error?.diagnostic},null,2));
  process.exitCode=result.result?0:1;
} finally {store.close();}
