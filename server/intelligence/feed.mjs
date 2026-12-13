import { MODEL } from './router.mjs';
import { DAY,nextReport } from './scheduling.mjs';
import { decode } from './storage.mjs';

const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'});
const kinds=['analysis','country','connection','brief'];
const premium="d.model=? AND json_extract(d.body,'$.mode')='llm'";
const fresh=premium+" AND coalesce(json_extract(d.body,'$.cached'),0)=0";
const priority=`coalesce(json_extract(d.body,'$.sections.priority'),
  (SELECT max(json_extract(member.value,'$.level')) FROM json_each(d.body,'$.sections.group') member),g.level)`;
const documentQuery=`SELECT d.*, ${priority} AS level, coalesce(json_extract(d.body,'$.sections.region'),g.region,
  CASE WHEN d.kind='country' AND d.country='' THEN d.scope END,'') AS region, g.verification
  FROM intel_document d LEFT JOIN intel_groups g ON d.kind='analysis' AND g.id=d.scope`;
const sort=' ORDER BY d.created DESC,d.id DESC';
const connectionQuery=`SELECT c.id,c.a,c.b,c.created,c.basis,c.body,c.certainty,
  a.title titleA,b.title titleB,a.country countryA,b.country countryB,a.cat catA,b.cat catB
  FROM intel_connections c JOIN intel_groups a ON a.id=c.a JOIN intel_groups b ON b.id=c.b`;

function dayStart(t) {
  const local=clock.format(t);
  const mid=Date.parse(local+'T00:00:00Z');
  return clock.format(mid-2*3_600_000)===local?mid-2*3_600_000:mid-3_600_000;
}
const entries=(body,key)=>Array.isArray(body[key])?body[key].filter(x=>typeof x?.text==='string'&&x.text.trim()):[];
const context=body=>(body.evidence??[]).some(e=>e.verification==='official');
function card(row) {
  const body=decode(row.body,{});
  return {id:row.id,title:row.title,kind:row.kind,scope:row.scope,cat:row.cat,country:row.country,region:row.region,
    level:row.level??null,created:row.created,periodEnd:row.period_end,model:row.model,quality:body.quality,assessment:body.assessment,accepted:body.mode==='llm'&&row.model===MODEL,
    evidenceCount:body.evidence?.length??0,excerpt:entries(body,'interpretation')[0]?.text??body.summary??'',
    significance:body.sections?.selection?.reason,consequence:body.hypotheses?.[0]?.text,
    visitedCountry:row.country||((body.evidence||[]).find(e=>/^[A-Z]{2}$/.test(e.country||''))?.country??'')};
}
function signature(text) {return text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');}
function uniqueStatements(items) {
  const seen=new Set();
  return items.filter(({text})=>{
    const key=signature(text);
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  });
}
function dateInput(input) {
  if(typeof input!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input))return null;
  const t=Date.parse(input+'T12:00:00Z');
  return Number.isFinite(t)&&clock.format(t)===input?dayStart(t):null;
}
function cursorInput(input) {
  const match=typeof input==='string'&&/^(\d{10,15}):([\w:.\-]{1,160})$/.exec(input);
  return match?[Number(match[1]),match[2]]:null;
}
export function makeFeed(agent,now=Date.now) {
  const {db}=agent.memory;
  let cache=null;
  const read=(query,...args)=>db.prepare(query).all(...args);
  const one=(query,...args)=>db.prepare(query).get(...args);
  function connections(id) {
    const rows=id?read(connectionQuery+' WHERE c.id=?',id):read(connectionQuery+' ORDER BY c.created DESC LIMIT 4');
    const latest=rows.length?read(`${documentQuery} WHERE d.kind='connection' AND ${premium} AND d.scope IN
      (${rows.map(()=>'?').join(',')}) AND d.id=(SELECT x.id FROM intel_document x WHERE x.kind='connection' AND x.scope=d.scope
        AND x.model=d.model AND json_extract(x.body,'$.mode')='llm' ORDER BY x.created DESC,x.id DESC LIMIT 1)`,MODEL,...rows.map(row=>row.id)):[];
    const byId=new Map(latest.map(x=>[x.scope,x]));
    return rows.map(({body,...row})=>{
      const source=decode(body,{}), ai=byId.get(row.id);
      return {...row,summary:source.summary??row.basis,analysis:ai?card(ai):null,...(id?{body:source}:{})};
    });
  }
  function list(query={}) {
    const {kind,model='llm',cat,country,level,q,from,to,after}=query;
    const min=dateInput(from),max=dateInput(to),cursor=cursorInput(after);
    if((kind&&!kinds.includes(kind))||!['llm','rules','all'].includes(model)||
      (cat&&(typeof cat!=='string'||!/^[a-z]{2,20}$/.test(cat)))||
      (country&&(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)))||
      (level!==undefined&&level!==''&&(typeof level!=='string'||!/^[0-4]$/.test(level)))||
      (q!==undefined&&typeof q!=='string')||(from&&min===null)||(to&&max===null)||(min!==null&&max!==null&&min>max)||
      (after&&!cursor))return null;
    const conditions=["d.kind IN ('analysis','country','connection','brief')"], values=[];
    const filter=(clause,...args)=>{conditions.push(clause);values.push(...args);};
    if(kind)filter('d.kind=?',kind);
    if(model==='llm')filter(premium,MODEL);
    if(model==='rules')filter("d.model='rules'");
    if(cat)filter('d.cat=?',cat);
    if(country)filter('d.country=?',country);
    if(level!==undefined&&level!=='')filter(priority+'=?',Number(level));
    if(min!==null)filter('d.created>=?',min);
    if(max!==null)filter('d.created<?',dayStart(max+30*3_600_000));
    if(cursor)filter('(d.created,d.id)<(?,?)',...cursor);
    const terms=q?.slice(0,120).match(/[\p{L}\p{N}]+/gu)?.slice(0,8)||[];
    if(terms.length)filter('d.rowid IN (SELECT rowid FROM intel_fts WHERE intel_fts MATCH ?)',terms.map(term=>'"'+term+'"*').join(' OR '));
    const maxRows=18;
    const rows=read(documentQuery+' WHERE '+conditions.join(' AND ')+sort+' LIMIT ?',...values,maxRows+1);
    const page=rows.slice(0,maxRows), last=page.at(-1);
    return {items:page.map(card),after:rows.length>maxRows?last.created+':'+last.id:null};
  }
  function feed() {
    const t=now(),start=dayStart(t),settings=agent.settings();
    const cacheKey=JSON.stringify([start,settings.active,settings.watches,settings.regions]);
    if(cache?.key===cacheKey&&cache.until>t)return cache.value;
    const today=read(documentQuery+` WHERE d.created>=? AND d.created<=? AND ${fresh} AND d.kind IN ('analysis','country','connection','brief')`+sort,
      start,t,MODEL);
    const latest=read(documentQuery+` WHERE ${fresh} AND d.kind IN ('analysis','country','connection')`+sort+' LIMIT 15',MODEL);
    const regions=read(documentQuery+` WHERE d.kind='country' AND d.id=(SELECT r.id FROM intel_document r WHERE r.kind='country' AND r.scope=d.scope
        ORDER BY r.created DESC,r.id DESC LIMIT 1) ORDER BY
      (d.country IN (SELECT value FROM json_each(?)) OR d.scope IN (SELECT value FROM json_each(?))) DESC,d.created DESC,d.id DESC LIMIT 4`,
      JSON.stringify(settings.watches),JSON.stringify(settings.regions));
    const briefing=one(documentQuery+" WHERE d.kind='brief' AND NOT (d.model='rules' AND d.id LIKE '%:revision-ai')"+sort+' LIMIT 1');
    const rank=row=> (row.level??0)*12+Number(row.verification==='official'||context(decode(row.body,{})))*11+
      Number(settings.watches.includes(row.country)||settings.regions.includes(row.region))*10+
      Math.max(0,12-(t-row.created)/3_600_000);
    const findings=uniqueStatements(today.filter(row=>{
      const a=decode(row.body,{}).assessment;
      return !a||a.startsWith('analiza');
    }).sort((a,b)=>rank(b)-rank(a)||b.created-a.created)
      .flatMap(row=>entries(decode(row.body,{}),'interpretation').map(({text},index)=>({
        text,index,documentId:row.id,title:row.title,level:row.level??null,created:row.created
      }))));
    const relevant=uniqueStatements(today.filter(row=>row.level>=3||context(decode(row.body,{}))).flatMap(row=>entries(decode(row.body,{}),'interpretation')));
    const watchCandidates=[...latest.slice(0,9),...today.filter(row=>row.kind==='brief').slice(0,2)];
    const watchlist=uniqueStatements(watchCandidates.flatMap(row=>{
      const body=decode(row.body,{});
      return ['uncertainties','hypotheses'].flatMap(kind=>entries(body,kind).slice(0,1).map(({text})=>({kind,text,documentId:row.id,title:row.title})));
    })).slice(0,5);
    const latestAccepted=one(`SELECT d.created FROM intel_document d WHERE ${fresh}
      AND d.kind IN ('analysis','country','connection','brief') ORDER BY d.created DESC LIMIT 1`,MODEL);
    const provider=agent.router.status();
    const ready=provider.status==='Połączenie zweryfikowane'?'Model gotowy':provider.status;
    const running=one("SELECT 1 n FROM intel_jobs WHERE state='running' AND kind IN ('event','rank','region','country','pair','brief','analyst') LIMIT 1");
    const connectionsToday=one('SELECT count(*) n FROM intel_connections WHERE created>=? AND created<=?',start,t).n;
    const value={counts:{accepted:today.filter(row=>decode(row.body,{}).quality!=='partial').length,groups:new Set(today.filter(row=>row.kind==='analysis').map(row=>row.scope)).size,
      connections:connectionsToday,findings:relevant.length},
      lastAccepted:latestAccepted?.created??null,status:!settings.active?'Wstrzymany':running?'Przetwarza zadanie':provider.automatic?ready:'Tryb reguł',
      nextBriefing:nextReport(t),highlights:findings.slice(0,5),latest:latest.map(card),
      connections:connections(),regions:regions.map(card),watchlist,
      briefing:briefing?{...card(briefing),interpretations:entries(decode(briefing.body,{}),'interpretation').slice(0,3).map(x=>x.text)}:null};
    cache={key:cacheKey,value,until:t+45_000};
    return value;
  }
  return {feed,list,connection:id=>connections(id)[0]??null};
}
