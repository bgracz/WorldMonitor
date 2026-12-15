import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,scryptSync,createHash} from 'node:crypto';
import {readFileSync,realpathSync,statSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {DatabaseSync} from 'node:sqlite';

// Intended for a restored database inside a private, resource-limited unit.
const working=realpathSync(process.cwd());
const dbPath=realpathSync(process.argv[2]);
const old=realpathSync(process.argv[3]);
assert.equal(basename(dirname(dbPath)),'restore');
assert.ok(!dbPath.startsWith('/var/lib/'));
assert.ok(/^\/opt\/globalpulse\/(?:v0311-restore-review\/acceptance(?:-next)?|releases\/[0-9a-f]{40})$/.test(working));
const root='http://127.0.0.1:18829';
const salt=randomBytes(16),password=randomBytes(24).toString('hex');
const isolated=dirname(dbPath);
const release=process.argv[4]??'v0311-fixture';
const rollout=/^pre-v0311-rollout-\d{8}$/.test(basename(dirname(isolated)));
const credentials=join(rollout?dirname(isolated):working,'test-login.json');
writeFileSync(credentials,JSON.stringify({salt:salt.toString('hex'),hash:scryptSync(password,salt,64).toString('hex')}),{mode:0o600});
const ledger=()=>{
  const db=new DatabaseSync(dbPath,{readOnly:true});
  const hash=createHash('sha256');
  for(const row of db.prepare('SELECT * FROM intel_premium_calls ORDER BY id').iterate())hash.update(JSON.stringify(row));
  db.close();
  return hash.digest('hex');
};
const protectedBefore=ledger();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pct=(times,p)=>times.slice().sort((a,b)=>a-b)[Math.ceil(times.length*p)-1];
async function run(directory,enhanced,dynamic=enhanced){
  const child=spawn(process.execPath,['server/index.mjs'],{cwd:directory,stdio:['ignore','inherit','inherit'],env:{
    PATH:process.env.PATH,GP_DATA:dirname(dbPath),GP_CREDENTIAL:credentials,GP_ORIGIN:root,GP_PORT:'18829',
    GP_RELEASE:enhanced?release:'v031-fixture',GP_PAUSE_SOURCES:'1',GP_PAUSE_INTELLIGENCE:'1',GP_STATISTICS:'1',
    GP_DYNAMIC_STATISTICS:dynamic?'1':'0',GP_ADVANCED_STATISTICS:'0',GP_EVENT_STUDIES:'0',
    GP_STATISTICAL_PUBLICATION:'0',GP_AI_STATISTICAL_EVIDENCE:'0',GP_REASONING:'1',GP_STRUCTURED_EVIDENCE:'1',GP_BRIEFING_V031:'1'
  }});
  try{
    const unauth=async()=>await fetch(root+'/api/statistics',{signal:AbortSignal.timeout(3000)});
    let connected;
    for(let i=0;i<60&&!connected&&child.exitCode===null;i++){
      try{connected=await unauth();}catch{await delay(200);}
    }
    assert.equal(connected?.status,401);
    const login=await fetch(root+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:root},
      body:JSON.stringify({password}),signal:AbortSignal.timeout(8000)});
    assert.equal(login.status,200);
    const Cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).find(value=>/^gp=/.test(value));
    assert.ok(Cookie,'Missing session cookie');
    const read=path=>fetch(root+path,{headers:{Cookie},signal:AbortSignal.timeout(8000)});
    let workerReady=false;
    for(let i=0;i<60&&!workerReady;i++){
      const status=await read('/api/knowledge/operations');
      workerReady=status.ok&&(await status.json()).ready;
      if(!workerReady)await delay(400);
    }
    assert.equal(workerReady,true,'Isolated worker readiness');
    const overview=await read('/api/statistics');
    assert.equal(overview.status,200);
    const {flags}=await overview.json();
    assert.equal(!!flags.dynamicCatalog,dynamic);
    assert.equal(!!flags.advanced,false);
    assert.equal(!!flags.publication,false);
    if(rollout&&enhanced)assert.equal((await fetch(root)).status,200);
    const routes=['/api/statistics',...(dynamic?['/api/statistics/catalog','/api/statistics/catalog?sort=coverage','/api/knowledge/operations']:[])];
    const output={};
    for(const route of routes){
      const times=[];
      let bytes=0;
      for(let i=0;i<(rollout?40:8);i++){
        const t=performance.now(),resp=await read(route);
        assert.equal(resp.status,200,route);
        const body=await resp.text();
        assert.equal(JSON.parse(body)[route.startsWith('/api/knowledge/')?'ready':'enabled'],true,route);
        bytes=Math.max(bytes,Buffer.byteLength(body));
        times.push(performance.now()-t);
      }
      output[route]={first:times[0],p50:pct(times,.5),p95:pct(times,.95),bytes};
    }
    const batch=[];
    for(let i=0;i<(rollout?30:6);i++){
      const at=performance.now(),responses=await Promise.all(routes.map(read));
      assert.ok(responses.every(r=>r.status===200));
      await Promise.all(responses.map(r=>r.arrayBuffer()));
      batch.push(performance.now()-at);
    }
    const resources=await read('/api/knowledge/operations');
    assert.equal(resources.status,200);
    const samples=await resources.json();
    const processMemory=readFileSync('/proc/'+child.pid+'/status','utf8').match(/^Vm(?:RSS|HWM):.+$/gm);
    console.log(JSON.stringify({enhanced,output,parallelRequests:routes.length,parallelP95:pct(batch,.95),
      dynamic,processMemory,workerReady:samples.ready??null,guard:samples.latest?.guard?.reasons??null,bytes:statSync(dbPath).size}));
  }finally{
    if(child.exitCode===null){
      const exited=new Promise(resolve=>child.once('exit',resolve));
      child.kill('SIGTERM');
      await Promise.race([exited,delay(2000)]);
      if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
    }
  }
}
if(rollout)await run(working,true,false);
await run(working,true);
const db=new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON;DROP TRIGGER IF EXISTS si_observation_insert;DROP TRIGGER IF EXISTS si_observation_delete');
if(!rollout){
  assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
}
db.close();
await run(old,false);
assert.equal(ledger(),protectedBefore);
console.log('HTTP AND OLD RELEASE ROLLBACK PASS');
