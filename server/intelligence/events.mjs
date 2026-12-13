import {createHash} from 'node:crypto';
import {seismicMatch,relevance} from './relevance.mjs';
import { DAY,HOUR,hash,encode } from './storage.mjs';

const skip=new Set('about after again against also been before being between during from have into more news over said some than that their them there they this those through under very what when where which while will with would świat world today oraz jako tego jest przez który które była była były tylko już nowe nowy więcej après avec dans pour'.split(' '));
const earth=new Set(['earthquake','fire','flood','volcano','disaster','storm','tsunami','warning','temperature','cyclone','drought','landslide','snow']);
const relatedCategories=[
  new Set(['world','europe','poland','geo','conflict','security','humanitarian','advisory','politics']),
  new Set(['tech','ai','science','cyber','space']),
  new Set(['economy','finance','trade','energy','transport','aviation','maritime'])
];
const official=new Set(['usgs','eonet','gdacs','emsc','nws','tsunami','kevcisa','nvd','faastatus','port-disruptions','travel','fcdo','nhc','spaceweather']);
const aliases=[
  [/reuters(:|\b)/i,'Reuters'],
  [/associated press|^AP\s+[-–|]|\s[-–|]\sAP$/i,'Associated Press'],
  [/agence france[- ]presse|\bAFP\s*[:|]/i,'AFP'],
  [/polska agencja prasowa|\bPAP\s*[:|]/i,'PAP']
];
const space=(x)=>String(x??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
export function tokens(x) {
  return [...new Set((space(x).match(/[\p{L}\p{N}]{4,}/gu)||[]).filter(v=>!skip.has(v)))].slice(0,20);
}
const domain=(url)=>{
  try {
    const parts=new URL(url).hostname.toLowerCase().split('.');
    return parts.slice(parts.at(-2)?.length<=3&&parts.at(-1)?.length===2?-3:-2).join('.');
  } catch{return '';}
};
export function publisherItem({title,summary,source,url}) {
  const name=[title,summary?.slice(0,94)].join(' ');
  for(const [pattern,agency] of aliases) if(pattern.test(name)) return agency;
  if (/^(bbc|guardian|france24|agbrasil|nytimes|rmf|cbc|dw|rfi|un)/i.test(source)) return source.match(/^(bbc|guardian|france24|agbrasil|nytimes|rmf|cbc|dw|rfi|un(?=africa|$))/i)?.[0].toLowerCase()||domain(url);
  return domain(url)||source;
}
function family(a,b) { return a===b||relatedCategories.some(group=>group.has(a)&&group.has(b)); }
export function similar(a,b) {
  if (!family(a.cat,b.cat)||Math.abs(a.ts-b.last)>36*HOUR||(a.country&&b.country&&a.country!==b.country)) return false;
  // Generic labels and same-category source records (e.g. seismic readings) are separate events.
  if (!a.language&&!a.publisher&&a.source===b.source&&!a.verification?.includes('media')) return false;
  if (earth.has(a.cat)&&a.verification!=='media') return false;
  const x=new Set(tokens(a.title)),y=new Set(tokens(b.title));
  if (x.size<5||y.size<5) return false;
  const shared=[...x].filter(k=>y.has(k)).length;
  return shared>=4&&shared/(x.size+y.size-shared)>=(a.country&&a.country===b.country?.trim()?0.62:0.72);
}
const trust=(row)=>official.has(row.source)||row.verification==='official';
const point=(row)=>Number.isFinite(row.lat)&&Number.isFinite(row.lon)&&Boolean(row.accuracy);
export function prioritize(event,publishers,settings,now=Date.now()) {
  const causes=[];
  let score=18;
  if (trust(event)) {score+=12;causes.push('Rejestr lub komunikat urzędowy');}
  if (event.high) {score+=38;causes.push('Podwyższony poziom w danych źródłowych');}
  if ((event.source==='usgs'&&Number(event.detail.match(/M\s*([0-9.]+)/)?.[1])>=7)||
     (event.source==='gdacs'&&/^red$/i.test(event.detail.trim()))||
     (event.source==='nws'&&event.detail==='Extreme'&&event.high)) {score+=24;causes.push('Znacząca skala lub alert najwyższego stopnia');}
  if (['conflict','health','advisory','cyber','flood','maritime'].includes(event.cat)) score+=8;
  if (event.ts>=now-12*HOUR) score+=7;
  if (point(event)) score+=4;
  if (publishers.size>1) {score+=Math.min(publishers.size-1,4)*2;causes.push('Różni wydawcy według dostępnych metadanych');}
  if(settings.watches.includes(event.country)||settings.regions.includes(event.region)) {score+=10;causes.push('Obserwowany obszar');}
  if(!causes.length) causes.push('Zarejestrowano sygnał źródłowy bez metadanych o wysokim wpływie');
  const signal=relevance({...event,verification:trust(event)?'official':event.verification,level:score>=92?4:score>=45?2:1},settings);
  if(signal.urgent)score=Math.max(92,score);
  if(!signal.eligible)score=Math.min(score,40);
  if(signal.impact>=18)score=Math.max(score,50);
  causes.push(signal.reason);
  const level=score>=92?4:score>=66?3:score>=45?2:score>=28?1:0;
  return {score:Math.min(score,100),level,rationale:causes.join(' · ')};
}

export function makeProcessing(memory) {
  const {db}=memory;
  db.exec('CREATE INDEX IF NOT EXISTS event_intelligence_cursor ON events(fetched,key);');
  const read=db.prepare('SELECT * FROM events WHERE (fetched,key)>(?,?) ORDER BY fetched,key LIMIT 650');
  const nearby=db.prepare(`SELECT e.*,m.group_id id FROM events e JOIN intel_members m ON e.key=m.event_key
    WHERE e.cat='earthquake' AND e.ts BETWEEN ? AND ? AND e.source<>? LIMIT 30`);
  function cyber(row){
    if(!['nvd','kevcisa'].includes(row.source)||!/^CVE-\d{4}-\d+$/.test(row.ref))return;
    const source=row.source==='nvd'?'kevcisa':'nvd';
    const key=createHash('sha256').update(source+':'+row.ref).digest('hex');
    const id=oldMember.get(key)?.group_id;
    return id?{id}:null;
  }
  function incident(row){
    const hits=nearby.all(row.ts-20000,row.ts+20000,row.source).map(b=>({...b,match:seismicMatch(row,b)})).filter(b=>b.match);
    if(hits.length===1&&hits[0].match==='shared'&&!byGroup.all(hits[0].id).some(e=>e.source===row.source))return hits[0];
    if(hits.length)row.possible=true;
  }
  const oldMember=db.prepare('SELECT group_id FROM intel_members WHERE event_key=?');
  const putMember=db.prepare('INSERT OR REPLACE INTO intel_members VALUES(?,?,?)');
  const byGroup=db.prepare(`SELECT e.* FROM intel_members m JOIN events e ON e.key=m.event_key WHERE m.group_id=?
    ORDER BY e.high DESC,e.ts DESC LIMIT 50`);
  const origins=db.prepare('SELECT source,url,publisher FROM event_sources WHERE key=? LIMIT 32');
  const putTerm=db.prepare('INSERT OR IGNORE INTO intel_terms VALUES(?,?)');
  const insert=db.prepare(`INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,country=excluded.country,region=excluded.region,first=excluded.first,
    last=excluded.last,updated=excluded.updated,score=excluded.score,level=excluded.level,rationale=excluded.rationale,
    verification=excluded.verification,evidence=excluded.evidence,revision=excluded.revision,articles=excluded.articles,
    independent=excluded.independent,event_key=excluded.event_key,lat=excluded.lat,lon=excluded.lon`);
  const safeEvidence=(row,links)=>{
    return {expires:/^expires:\d+$/.test(row.subcategory)?Number(row.subcategory.slice(8)):undefined,key:row.key,source:row.source,url:row.url,title:row.title.slice(0,220),detail:[row.location,row.detail,row.summary].filter(Boolean).join(' · ').slice(0,250),
      ts:row.ts,published:row.published??undefined,verification:trust(row)?'official':row.verification,
      country:row.country,category:row.cat,origins:links.slice(0,12).map(x=>({source:x.source,url:x.url})),
      lat:point(row)?row.lat:null,lon:point(row)?row.lon:null};
  };
  function refresh(id,event,now,settings) {
    const previous=memory.group(id);
    const rows=[event,...byGroup.all(id).filter(r=>r.key!==event.key)];
    rows.sort((a,b)=>Number(b.source==='kevcisa')-Number(a.source==='kevcisa')||(Number(trust(b))*4+Number(point(b))*2+b.high*3)-(Number(trust(a))*4+Number(point(a))*2+a.high*3)||b.ts-a.ts);
    const lead=rows[0],located=point(lead)?lead:rows.find(point);
    const publishers=new Set(),urls=new Set();
    const evidence=rows.map(row=>{
      const links=origins.all(row.key);
      for (const link of [{source:row.source,url:row.url},...links]) {
        urls.add(link.url);
        publishers.add(publisherItem({...row,...link}));
      }
      return safeEvidence(row,links);
    }).slice(0,10);
    const first=Math.min(previous?.first??event.ts,...rows.map(x=>x.ts)),last=Math.max(previous?.last??event.ts,...rows.map(x=>x.ts));
    const {score,level,rationale}=prioritize(lead,publishers,settings,now);
    const verification=trust(lead)?'official':publishers.size>1?'multiple':'unconfirmed';
    const revision=hash(encode([evidence,level,urls.size,publishers.size]));
    if (previous?.revision===revision) return previous;
    insert.run(id,lead.title,previous?.cat??lead.cat,lead.country||located?.country||previous?.country||'',
      lead.region||located?.region||previous?.region||'',first,last,now,score,level,event.possible?rationale+' · Możliwy duplikat':rationale,verification,
      encode(evidence),revision,urls.size,publishers.size,lead.key,located?.lat??null,located?.lon??null);
    db.prepare('INSERT OR IGNORE INTO intel_changes VALUES(?,?,?,?)').run(id,revision,now,encode({title:lead.title,level,articles:urls.size,independent:publishers.size,
      evidence:evidence.slice(0,4).map(x=>({key:x.key,title:x.title,url:x.url,source:x.source,ts:x.ts}))}));
    db.prepare('DELETE FROM intel_changes WHERE group_id=? AND revision IN (SELECT revision FROM intel_changes WHERE group_id=? ORDER BY ts DESC LIMIT -1 OFFSET 12)').run(id,id);
    for(const word of tokens(lead.title))putTerm.run(word,id);
    return memory.group(id);
  }
  function candidates(event,now) {
    const terms=tokens(event.title).slice(0,10);
    if(terms.length<5)return [];
    return db.prepare(`SELECT g.id,g.title,g.country,g.last,g.cat,
       (SELECT e.source FROM events e WHERE e.key=g.event_key) source
       FROM intel_terms t JOIN intel_groups g ON g.id=t.group_id
       WHERE t.term IN (${terms.map(()=>'?').join(',')}) AND g.last BETWEEN ? AND ?
       GROUP BY t.group_id HAVING count(*)>=3 ORDER BY count(*) DESC,g.last DESC LIMIT 24`)
      .all(...terms,event.ts-36*HOUR,Math.min(event.ts+36*HOUR,now+5*60_000));
  }
  function batch(now,settings) {
    const [ts,key]=memory.metadata('cursor',[now-3*DAY,'']);
    const rows=read.all(ts,key);
    if(!rows.length) return {n:0,backlog:false};
    memory.transaction(()=>{
      let merged=0;
      for(const row of rows) {
        const previous=oldMember.get(row.key)?.group_id;
        const match=previous?null:['nvd','kevcisa'].includes(row.source)?cyber(row):row.cat==='earthquake'?incident(row):(!earth.has(row.cat)||row.verification==='media')&&candidates(row,now).find(b=>similar(row,b));
        if(match) merged++;
        const id=previous||match?.id||hash('group:'+row.key);
        if (!previous) {
          if (!match) refresh(id,row,now,settings);
          putMember.run(row.key,id,row.fetched);
        }
        if (previous||match) refresh(id,row,now,settings);
      }
      memory.stats('processed',rows.length,now);
      memory.stats('merged',merged,now);
      memory.setMeta('cursor',[rows.at(-1).fetched,rows.at(-1).key]);
      memory.setMeta('lastProcessing',now);
    });
    return {n:rows.length,backlog:rows.length===650};
  }
  return {batch};
}
