const day=86400000;
export function nvdRequest(cursor,now=Date.now()){
 const from=Math.max(cursor?.from??now-day,now-119*day);
 const to=cursor?.to??Math.min(now,from+day);
 const start=cursor?.start||0;
 const query=new URLSearchParams({lastModStartDate:new Date(from).toISOString(),lastModEndDate:new Date(to).toISOString(),
   resultsPerPage:'100',startIndex:String(start)});
 return {from,to,start,url:'https://services.nvd.nist.gov/rest/json/cves/2.0?'+query};
}
export function nvdPage({from,to,start},data){
 const rows=data.vulnerabilities,total=data.totalResults;
 if(!Array.isArray(rows)||data.startIndex!==start||!Number.isSafeInteger(total)||rows.length>100||
   total<start+rows.length||(!rows.length&&start<total))throw Error('NVD · niespójna strona');
 const events=rows.map(({cve:v})=>{
  if(!/^CVE-\d{4}-\d{4,}$/.test(v.id)||!Number.isFinite(Date.parse(v.published))||!Number.isFinite(Date.parse(v.lastModified)))
   throw Error('NVD · brak ID lub daty');
  const cvss=(v.metrics?.cvssMetricV40||v.metrics?.cvssMetricV31)?.[0]?.cvssData;
  const product=v.configurations?.flatMap(c=>c.nodes||[]).flatMap(n=>n.cpeMatch||[]).find(m=>m.vulnerable);
  const cpe=product?.criteria?.split(':').slice(3,6).join(' ');
  const ref=v.references?.find(r=>r.tags?.some(tag=>tag==='Patch'||tag==='Vendor Advisory')&&/^https:\/\//.test(r.url));
  const summary=[cpe,product?.versionStartIncluding&&'od '+product.versionStartIncluding,product?.versionEndExcluding&&'poniżej '+product.versionEndExcluding,
    ref?.url,v.descriptions?.find(x=>x.lang==='en')?.value].filter(Boolean).join(' · ');
  return {id:v.id,title:v.id+(v.cveTags?.some(x=>x.tags?.includes('disputed'))?' · sporna':''),cat:'cyber',subcategory:'cve',
    ts:Date.parse(v.published),published:Date.parse(v.published),summary,url:'https://nvd.nist.gov/vuln/detail/'+v.id,
    detail:[cvss?'CVSS '+cvss.version+' · '+cvss.baseScore:'Biuletyn NVD',v.vulnStatus,v.lastModified].filter(Boolean).join(' · '),high:cvss?.baseScore>=9};
 });
 const next=start+rows.length;
 return {events,nvd:next<total?{from,to,start:next}:{from:to-60000},more:next<total};
}
