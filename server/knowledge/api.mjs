import { graphQueries,graphFilters,validId } from './queries.mjs';
import { state,VERSION } from './storage.mjs';
import { graphLimits,profiles,resourceLimits,retention,thresholds } from './resources.mjs';

export function knowledgeApi(app,store,engine) {
  const root='/api/knowledge';
  const db=store.db;
  const queries=graphQueries(db);
  let insightCache,overviewCache;
  app.use(root,(req,res,next)=>{
    if(!engine.status().ready)return res.status(503).json({error:'Knowledge Engine jeszcze się uruchamia.'});
    next();
  });
  const reply=(res,item)=>item==null?res.status(404).json({error:'Brak w grafie.'}):res.json(item);
  app.get(root+'/limits',(req,res)=>res.json(graphLimits));
  app.get(root+'/search',(req,res)=>res.json(queries.search(req.query.q,req.query.entity)));
  app.get(root+'/entity/:id',(req,res)=>reply(res,queries.entity(req.params.id)));
  app.get(root+'/relation/:id',(req,res)=>reply(res,queries.relation(req.params.id)));
  app.get(root+'/graph',(req,res)=>reply(res,queries.traverse(req.query.id,req.query.target,graphFilters(req.query))));
  app.get(root+'/timeline',(req,res)=>{
    const ids=typeof req.query.ids==='string'&&req.query.ids.length<=560?req.query.ids.split(',').filter(validId).slice(0,4):[];
    res.json(queries.timeline(ids,graphFilters(req.query)));
  });
  app.get(root+'/series/:id',(req,res)=>{
    const f=graphFilters(req.query);
    reply(res,validId(req.params.id)?queries.series(req.params.id,{from:f.from??0,to:f.to??f.cutoff,cutoff:f.cutoff,limit:req.query.limit===undefined?graphLimits.series:req.query.limit}):null);
  });
  app.get(root+'/cases/:name',(req,res)=>reply(res,queries.caseView(req.params.name)));
  app.get(root+'/insights',(req,res)=>{
    if(!insightCache||Date.now()-insightCache.at>60_000)insightCache={at:Date.now(),items:queries.insights()};
    res.json(insightCache);
  });
  app.get(root+'/operations',(req,res)=>{
    const now=Date.now();
    const status=engine.status();
    if(!overviewCache||now-overviewCache.at>=60_000) {
      const hour=db.prepare('SELECT info FROM kg_resource_metrics ORDER BY hour DESC LIMIT 1').get();
      const disk=db.prepare('SELECT day,info FROM kg_daily_resources ORDER BY day DESC LIMIT 35').all().reverse()
        .map(row=>{const x=JSON.parse(row.info);return {day:row.day,disk:x.sample.disk.total,rss:x.sample.rss,cpu:x.sample.cpuPercent,valuable:x.valuable};});
      const daily=db.prepare('SELECT * FROM kg_daily_metrics ORDER BY day DESC LIMIT 35').all().reverse();
      overviewCache={at:now,summary:hour?JSON.parse(hour.info):null,disk,daily};
    }
    res.json({...overviewCache,...status,settings:state(db).get('settings',{profile:'BALANCED',paused:false}),
      thresholds,profiles,resourceLimits,retention,graphLimits,revision:'Briefing Intelligence & AI Reliability',release:process.env.GP_RELEASE||'dev',version:VERSION,context:process.env.GP_KG_AI_CONTEXT==='1'});
  });
  app.post(root+'/control',(req,res)=>{
    if(!['pause','resume','maintenance','profile','report'].includes(req.body?.action))return res.sendStatus(400);
    if(!engine.change(req.body))return res.status(409).json({error:'Operacja niedostępna lub trwa. Sprawdź stan i limit zasobów.'});
    overviewCache=null;
    res.status(202).json({ok:true});
  });
}
