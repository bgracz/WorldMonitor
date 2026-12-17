import {ngaUrl,ngaWarnings} from './maritime-sources.mjs';

export const ngaSource='nga-navigation';
export const ngaCredit='National Geospatial-Intelligence Agency · Maritime Safety Information';
const memoBase='https://msi.nga.mil/apology_objects/';
const memos=[
  ['IV','4','NAVAREA IV'],['XII','12','NAVAREA XII'],['LAN','A','HYDROLANT'],
  ['PAC','P','HYDROPAC'],['ARC','C','HYDROARC']
];
const hour=3_600_000;

function messageDate(match,year) {
  const [,day,time,month]=match;
  return day+time+'Z '+month+' '+year;
}
function dateInYear(match,year) {
  const [,day,time,month]=match;
  const ts=Date.parse(day+' '+month+' '+year+' '+time.slice(0,2)+':'+time.slice(2)+' UTC');
  return Number.isFinite(ts)&&new Date(ts).getUTCDate()===Number(day)?ts:NaN;
}

export function parseNgaMemo(content,config,now=Date.now()) {
  const [file,area,authority]=config;
  const url=memoBase+'DailyMem'+file+'.txt';
  const lines=content.replace(/\r/g,'').split('\n');
  const header=lines.map(line=>line.trim()).find(line=>line.startsWith(authority+' IN FORCE AS OF '));
  const reference=header?.match(/IN FORCE AS OF (\d{2})(\d{4})Z ([A-Z]{3})(?: (\d{2}))?\.$/);
  if(!reference)throw Error('NGA · niepełny biuletyn awaryjny');
  const year=new Date(now).getUTCFullYear();
  let asOf=dateInYear(reference,reference[4]?2000+Number(reference[4]):year);
  if(!reference[4]&&asOf>now)asOf=dateInYear(reference,year-1);
  if(!Number.isFinite(asOf)||asOf>now||now-asOf>96*hour||!content.includes('SOLAS'))
    throw Error('NGA · brak aktualnego biuletynu awaryjnego');
  const heading=new RegExp('^'+authority+' (\\d+)/(\\d{2})(?:\\((?:\\d+|GEN)\\))?\\.?$');
  const issue=/^(\d{2})(\d{4})Z ([A-Z]{3}) (\d{2})$/;
  const entries=[];
  for(const [index,line] of lines.entries()){
    const id=heading.exec(line.trim());
    if(id)entries.push({index,id,date:lines[index-1]?.trim().match(issue)});
  }
  if(!entries.length||entries.length>350)throw Error('NGA · niepełny biuletyn awaryjny');
  const notices=[];
  let undated=0;
  for(const [i,{index,id,date}] of entries.entries()){
    if(!date){undated++;continue;}
    const end=entries[i+1]?.index??lines.length;
    const message=lines.slice(index+1,end).join('\n').replace(/\n(?:MSGID\/.*|\d{6}Z [A-Z]{3} \d{2})[\s\S]*$/,'').trim();
    if(!message)throw Error('NGA · niepełny biuletyn awaryjny');
    notices.push({text:message,navArea:area,msgYear:2000+Number(id[2]),msgNumber:id[1],
      issueDate:messageDate(date,2000+Number(date[4]))});
  }
  if(!notices.length)throw Error('NGA · niepełny biuletyn awaryjny');
  return {notices,undated,asOf,url};
}

function archive(result,meta) {
  // The store replaces this bounded batch atomically. Keep it available
  // through outages, independently from its currentness.
  // The previous binary does not understand archived freshness. Keep
  // archive rows off its navigation-warnings map after a rollback.
  result.snapshots=result.snapshots.map(row=>({...row,layer:'nga-warning-archive',expires:100*365*24*hour}));
  return {...result,ngaBatch:meta};
}

export async function loadNavigationWarnings(value,text,now=Date.now()) {
  try {
    const data=await value(ngaUrl)();
    return archive(ngaWarnings(data,text,now),{asOf:now,transport:'JSON',undated:0});
  } catch(primary) {
    if(primary.message==='HTTP 429')throw primary;
    try {
      const results=await Promise.all(memos.map(async config=>{
        const url=memoBase+'DailyMem'+config[0]+'.txt';
        return parseNgaMemo(await value(url,'text')(),config,now);
      }));
      const byId=new Map(results.flatMap(result=>result.notices.map(n=>[
        'NGA · '+n.navArea+'-'+n.msgYear+'-'+n.msgNumber,result.url
      ])));
      const snapshot=ngaWarnings({'broadcast-warn':results.flatMap(x=>x.notices)},text,now);
      for(const row of [...snapshot.snapshots,...snapshot.events])row.url=byId.get(row.title)??row.url;
      return archive(snapshot,{asOf:Math.min(...results.map(x=>x.asOf)),transport:'biuletyny tekstowe',
        undated:results.reduce((n,x)=>n+x.undated,0)});
    } catch {throw primary;}
  }
}

// An explicit point can indicate proximity, not intersection with a route.
export const warningRadiusKm=100;
function distanceKm(a,b,c,d) {
  const rad=Math.PI/180;
  const delta=Math.sin((c-a)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,delta)));
}

export function warningCoverage(routes,rows,status,batch,now=Date.now()) {
  const asOf=batch?.asOf??status?.last??null;
  const stale=asOf!==null&&(!!status?.error||now-asOf>(batch?.transport==='biuletyny tekstowe'?96:12)*hour);
  const known=asOf!==null;
  return {asOf,stale,known,credit:ngaCredit,transport:batch?.transport??null,undated:batch?.undated??0,error:status?.error??null,
    radiusKm:warningRadiusKm,
    routes:Object.fromEntries(routes.map(([id,,lat,lon])=>[id,known?rows.filter(row=>Number.isFinite(row.lat)&&Number.isFinite(row.lon)&&
      distanceKm(lat,lon,row.lat,row.lon)<=warningRadiusKm).map(({title,ts,url})=>({title,ts,url})):null]))};
}
