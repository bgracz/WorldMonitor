import { DAY,HOUR,decode } from './storage.mjs';
import { makeFeed } from './feed.mjs';
import { newId,cleanQuestion } from './agent.mjs';

const str=(x,n=120)=>typeof x==='string'?x.slice(0,n):'';
const iso=x=>typeof x==='string'&&/^[A-Z]{2}$/.test(x)?x:'';
const categories=x=>typeof x==='string'&&/^[a-z]{2,20}$/.test(x)?x:'';
const limit=(x,max=40)=>Math.min(max,Math.max(1,Math.floor(Number(x)||22)));
const error=(res,status,message)=>res.status(status).json({error:message});
const before=(x)=>Number.isFinite(Number(x))&&Number(x)>0?Number(x):Date.now()+1;
export function intelligenceApi(app,agent) {
  const {memory}=agent,{db}=memory;
  const results=makeFeed(agent);
  const prefix='/api/intelligence';
  const get=(path,fn)=>app.get(prefix+path,fn);
  const post=(path,fn)=>app.post(prefix+path,(req,res)=>{
    if(!agent.canWrite())return error(res,503,'Zapisy analityczne są wstrzymane z powodu wolnego miejsca.');
    return fn(req,res);
  });
  const doc=(id)=>db.prepare('SELECT * FROM intel_document WHERE id=?').get(id);
  const unpack=(x)=>x?{...x,body:decode(x.body,{})}:null;
  const graph=()=>db.prepare(`SELECT c.id,c.a,c.b,c.created,c.basis,c.body,c.certainty,
      a.title titleA,b.title titleB,a.country countryA,b.country countryB
      FROM intel_connections c JOIN intel_groups a ON a.id=c.a JOIN intel_groups b ON b.id=c.b
     ORDER BY c.created DESC LIMIT 32`).all().map(row=>({...row,body:decode(row.body,{})}));
  const alertCount=()=>db.prepare('SELECT count(*) n FROM intel_alerts WHERE seen=0 AND archived=0').get().n;
  const alerts=(mode,cat,cutoff,n)=>db.prepare(`SELECT * FROM intel_alerts WHERE (COALESCE(archived,0)=? OR ?=1)
    AND (?='' OR cat=?) AND updated<? ${mode==='new'?'AND seen=0':''} ORDER BY updated DESC LIMIT ?`)
    .all(mode==='archived'?1:0,mode==='all'?1:0,cat,cat,cutoff,n).map(x=>({...x,body:decode(x.body,{})}));
  get('/feed',(_,res)=>res.json(results.feed()));
  get('/results',(req,res)=>{
    const rows=results.list(req.query);
    return rows?res.json(rows):error(res,400,'Nieprawidłowe filtry analiz.');
  });
  get('/connection/:id',(req,res)=>{
    const item=results.connection(str(req.params.id,40));
    return item?res.json(item):error(res,404,'Powiązanie jest niedostępne.');
  });
  get('/summary',(req,res)=>{
    const groups=memory.groups({since:Date.now()-3*DAY,limit:8});
    const latest=memory.documents({kind:'brief',limit:1})[0]??null;
    const queue=db.prepare("SELECT count(*) n FROM intel_jobs WHERE state='waiting'").get().n;
    res.json({groups,latest,alerts:alerts('new','',Date.now()+1,4),unread:alertCount(),connections:graph().slice(0,4),
      status:{active:agent.settings().active,last:memory.metadata('lastActivity',null),queue,
        mode:'PREMIUM',providers:[{id:'openrouter',status:agent.router.status().status}]}});
  });
  get('/groups',(req,res)=>{
    const days=Math.min(90,Math.max(1,Number(req.query.days)||7));
    res.json(memory.groups({since:Date.now()-days*DAY,until:before(req.query.before),country:iso(req.query.country),
      region:str(req.query.region,30),cat:categories(req.query.cat),limit:limit(req.query.limit,75)}));
  });
  get('/group/:id',(req,res)=>{
    const g=memory.group(str(req.params.id,40));
    if(!g)return error(res,404,'Grupa nie jest dostępna.');
    const history=db.prepare('SELECT revision,ts,body FROM intel_changes WHERE group_id=? ORDER BY ts DESC LIMIT 12').all(g.id)
      .map(x=>({...x,body:decode(x.body,{})}));
    res.json({group:g,history,analysis:memory.documents({kind:'analysis',scope:g.id,limit:1})[0]??null,
      connections:graph().filter(x=>x.a===g.id||x.b===g.id)});
  });
  get('/event/:key',(req,res)=>{
    const row=db.prepare('SELECT group_id FROM intel_members WHERE event_key=?').get(str(req.params.key,70));
    if(!row)return res.json(null);
    const group=memory.group(row.group_id);
    res.json({group,analysis:memory.documents({kind:'analysis',scope:group?.id||'-',limit:1})[0]??null});
  });
  get('/map-event/:key',(req,res)=>{
    const key=str(req.params.key,70);
    const row=db.prepare(`SELECT key,source,ts,cat,title,url,summary,location,lat,lon,accuracy,detail,high,
      country,region,language,publisher,verification,1 sourceCount FROM events WHERE key=?`).get(key);
    res.json(row??null);
  });
  get('/memory',(req,res)=>{
    const kind=str(req.query.kind,16);
    if(!['','analysis','brief','country','connection'].includes(kind))return error(res,400,'Nieznany typ pamięci.');
    res.json(memory.documents({kind,query:str(req.query.q),country:iso(req.query.country),cat:categories(req.query.cat),
      limit:limit(req.query.limit),before:before(req.query.before)}).filter(d=>d.kind!=='answer'));
  });
  get('/document/:id',(req,res)=>{
    const row=doc(str(req.params.id,160));
    if(!row)return error(res,404,'Zapis jest niedostępny.');
    res.json({...unpack(row),feedback:db.prepare('SELECT value FROM intel_feedback WHERE doc=?').get(row.id)?.value??null});
  });
  get('/connections',(_,res)=>res.json(graph().map(x=>({...x,analysis:memory.documents({kind:'connection',scope:x.id,limit:1})[0]??null}))));
  get('/alerts',(req,res)=>res.json({unread:alertCount(),items:alerts(str(req.query.mode,12),categories(req.query.cat),before(req.query.before),limit(req.query.limit,50))}));
  post('/alerts/:id',(req,res)=>{
    const id=str(req.params.id,100),action=req.body?.action;
    if(!['read','archive','restore'].includes(action))return error(res,400,'Nieznana czynność.');
    const n=action==='read'?db.prepare('UPDATE intel_alerts SET seen=1 WHERE id=?').run(id):
      db.prepare('UPDATE intel_alerts SET archived=?,seen=1 WHERE id=?').run(action==='archive'?1:0,id);
    res.status(n.changes?200:404).json({ok:!!n.changes});
  });
  get('/country/:code',(req,res)=>{
    const code=iso(req.params.code);
    if(!code)return error(res,400,'Nieprawidłowy kod państwa.');
    res.json({report:memory.documents({kind:'country',scope:code,limit:1})[0]??null,
      groups:memory.groups({country:code,since:Date.now()-7*DAY,limit:6}),watched:agent.settings().watches.includes(code)});
  });
  post('/watch',(req,res)=>{
    const code=iso(req.body?.code),value=req.body?.value;
    if(!code||typeof value!=='boolean')return error(res,400,'Nieprawidłowa obserwacja.');
    const old=agent.settings().watches;
    if(value&&!old.includes(code)&&old.length>=12)return error(res,429,'Limit 12 obserwowanych państw.');
    agent.configure({watches:value?[...old,code]:old.filter(x=>x!==code)});
    return res.json({ok:true});
  });
  post('/feedback/:id',(req,res)=>{
    const row=doc(str(req.params.id,160)),value=req.body?.value;
    if(!row||!['helpful','unhelpful','incorrect'].includes(value))return error(res,400,'Nieprawidłowa ocena.');
    db.prepare('INSERT OR REPLACE INTO intel_feedback VALUES(?,?,?,?,?)').run(row.id,value,Date.now(),row.model,row.kind);
    return res.json({ok:true});
  });
  get('/operations',(_,res)=>res.json(agent.operations()));
  post('/test-connection',async(req,res)=>{
    if(!req.body||Array.isArray(req.body)||Object.keys(req.body).length)return error(res,400,'Test nie przyjmuje parametrów.');
    const {result,...test}=await agent.router.test();
    return res.json({...test,accepted:!!result});
  });
  post('/settings',(req,res)=>{
    if(!req.body||Array.isArray(req.body)||typeof req.body!=='object')return error(res,400,'Nieprawidłowe ustawienia.');
    const allowed=['active','profile','watches','regions','muted','alertLevel','interval'];
    if(Object.keys(req.body).some(x=>!allowed.includes(x)))return error(res,400,'Ustawienie jest niedostępne.');
    agent.configure(req.body);
    return res.json({ok:true,settings:agent.settings()});
  });
  post('/run',(req,res)=>{
    const kind=str(req.body?.kind,12),scope=str(req.body?.scope,35);
    if(!['brief','cluster','event','country','connections','rank'].includes(kind)||
      (kind==='country'&&!iso(scope))||(kind==='event'&&!memory.group(scope)))return error(res,400,'Nieprawidłowe zadanie.');
    const t=Date.now(),last=memory.metadata('manual:'+kind,0);
    if(t-last<20_000)return error(res,429,'Poczekaj chwilę przed ponowieniem.');
    const id='manual:'+kind+':'+newId();
    if(!agent.job({id,kind,scope,priority:99,payload:{manual:true,at:t,mode:['morning','evening','weekly'].includes(scope)?scope:'morning'}}))
      return error(res,429,'Kolejka zadań jest pełna.');
    memory.setMeta('manual:'+kind,t);
    setImmediate(agent.wake);
    return res.status(202).json({id});
  });
  get('/threads',(req,res)=>res.json(db.prepare('SELECT id,created,title FROM intel_threads ORDER BY created DESC LIMIT 50').all()));
  get('/threads/:id',(req,res)=>{
    const id=str(req.params.id,80);
    const thread=db.prepare('SELECT id,created,title FROM intel_threads WHERE id=?').get(id);
    if(!thread)return error(res,404,'Rozmowa jest niedostępna.');
    const messages=db.prepare('SELECT id,created,question,doc FROM intel_messages WHERE thread=? ORDER BY created LIMIT 70').all(id)
      .map(x=>({...x,answer:x.doc?unpack(doc(x.doc)):null,job:db.prepare('SELECT state,error FROM intel_jobs WHERE scope=? AND kind=? ORDER BY created DESC LIMIT 1').get(x.id,'analyst')}));
    res.json({thread,messages});
  });
  post('/threads',(req,res)=>{
    const question=cleanQuestion(str(req.body?.question,420)),threadId=str(req.body?.thread,80),t=Date.now();
    if(question.length<5)return error(res,400,'Pytanie musi zawierać co najmniej 5 znaków.');
    if(db.prepare('SELECT count(*) n FROM intel_messages WHERE created>=?').get(t-60_000).n>=4)
      return error(res,429,'Limit 4 pytań na minutę.');
    if(threadId&&!db.prepare('SELECT id FROM intel_threads WHERE id=?').get(threadId))return error(res,404,'Brak rozmowy.');
    if(threadId&&db.prepare('SELECT count(*) n FROM intel_messages WHERE thread=?').get(threadId).n>=70)
      return error(res,429,'Rozpocznij nową rozmowę.');
    const thread=threadId||newId(),message=newId(),id='analyst:'+message;
    const queued=memory.transaction(()=>{
      if(!agent.job({id,kind:'analyst',scope:message,priority:95,payload:{manual:true}}))return false;
      db.prepare('INSERT OR IGNORE INTO intel_threads VALUES(?,?,?)').run(thread,t,question.slice(0,85));
      db.prepare('INSERT INTO intel_messages VALUES(?,?,?,?,NULL)').run(message,thread,t,question);
      return true;
    });
    if(!queued)return error(res,429,'Kolejka zadań jest pełna.');
    setImmediate(agent.wake);
    return res.status(202).json({thread,message,id});
  });
}

export function intelligenceLayer(agent,id,area,hours=72) {
  if(!['intel-events','intel-alerts'].includes(id))return null;
  const since=Date.now()-Math.min(90*DAY,Math.max(1,hours||72)*HOUR);
  const {db}=agent.memory;
  const filters=area?['lat BETWEEN ? AND ?',area[0]<=area[2]?'lon BETWEEN ? AND ?':'(lon>=? OR lon<=?)']:[];
  const args=area?[area[1],area[3],area[0],area[2]]:[];
  const rows=db.prepare(`SELECT g.* FROM intel_groups g WHERE last>=? AND level>=2 AND lat IS NOT NULL
    ${filters.length?' AND '+filters.join(' AND '):''}
    ${id==='intel-alerts'?" AND EXISTS (SELECT 1 FROM intel_alerts a WHERE a.group_id=g.id AND a.archived=0 AND a.seen=0)":''}
    ORDER BY score DESC,last DESC LIMIT 200`).all(since,...args);
  return rows.map(({id,title,country,last,lat,lon,level,rationale,evidence,event_key})=>({title,country,ts:last,lat,lon,value:level,
    detail:rationale,url:decode(evidence,[])[0]?.url||'',groupId:id,eventKey:event_key}));
}
