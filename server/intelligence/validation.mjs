import {unsupported} from './quality.mjs';
import {unsupportedQuantity} from './numbers.mjs';
import {contract} from './contracts.mjs';
import {claimOptions,factRef,renderClaim} from '../reasoning/claims.mjs';
export const redact=value=>String(value??'').replace(
  /\b(?:sk-[a-z0-9_-]{10,}|gsk_[a-z0-9_-]{10,}|AIza[a-z0-9_-]{16,}|Bearer\s+[^\s,;]+|(?:api[_ -]?key|token|password|hasło)\s*[:=]\s*[^\s,;]+)/giu,'[ukryte]'
);
const fail=(code,diagnostic={})=>Object.assign(new Error(code),{code,diagnostic});
const months='stycznia lutego marca kwietnia maja czerwca lipca sierpnia września października listopada grudnia'.split(' ');
const englishMonths='January February March April May June July August September October November December'.toLowerCase().split(' ');
const statedYear=/(?:(?:\b(?:w\s+)?roku|\b(?:w|od|do))\s+(\d{4})(?!\d|[.,/-]\d|\s*[%$€]|\s*(?:USD|EUR|PLN)\b)|\b(\d{4})\s*(?:r\.(?!\p{L})|roku\b))/giu;
const calendar=/\b(?:\d{4}-\d{2}-\d{2}(?=\b|T\d)|\d{1,2}[./]\d{1,2}[./]\d{4}\b)/g;
const calendarPl=new RegExp(String.raw`\b(\d{1,2})\s+(${months.join('|')})(?:\s+(\d{4}))?\b`,'gi');
const calendarEn=new RegExp(String.raw`\b(${englishMonths.map(name=>name.length>3?name.slice(0,3)+'(?:'+name.slice(3)+')?':name).join('|')})\s+(\d{1,2})(?:,\s*(\d{4}))?\b`,'gi');
const technical=/\b(?:CVE[\s‐‑–-]+\d{4}[\s‐‑–-]+\d{4,}|(?:DK|DW|A|S|I)-?\d{1,4}|(?:Gemini|Claude|Llama|GPT)[ -]?\d+(?:\.\d+)*[a-z]?|S&P\s*500|NASDAQ[- ]?100|WIG20|GPT-(?:OSS-)?\d+[A-Z0-9.-]*|B-\d{1,3}|(?:iPhone|Android)\s+\d+)\b/gi;
const evidenceLabel=/\bE[1-9]\d*\b/g;
const datePart=(month,day)=>String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
function dates(text) {
  const values=(text.match(calendar)||[]).map(s=>{
    const [year,month,day]=s.includes('-')?s.split('-'):s.split(/[./]/).reverse();
    return {year,pair:datePart(month,day)};
  });
  for(const [,day,month,year] of text.matchAll(calendarPl))
    values.push({year,pair:datePart(months.indexOf(month.toLowerCase())+1,day)});
  for(const [,month,day,year] of text.matchAll(calendarEn))
    values.push({year,pair:datePart(englishMonths.findIndex(name=>name.startsWith(month.toLowerCase()))+1,day)});
  return values.filter(({year,pair})=>{
    const test=(year||'2000')+'-'+pair;
    const parsed=Date.parse(test+'T00:00:00Z');
    return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===test;
  });
}
function evidenceDates(text,observed) {
  return dates(text).map(mark=>{
    if(mark.year||!observed)return mark;
    // A provider can report the local date without a year alongside an observation in UTC.
    const epoch=Date.parse(observed),year=Number(observed.slice(0,4));
    const inferred=[year-1,year,year+1].find(y=>Math.abs(Date.parse(y+'-'+mark.pair+'T00:00:00Z')-epoch)<=36*3_600_000);
    return inferred?{...mark,year:String(inferred)}:mark;
  });
}
export const timestamp=value=>Number.isFinite(value)&&Math.abs(value)<=8.64e15?new Date(value).toISOString():undefined;
const isReasoning=text=>/<\/?(?:think|analysis|reasoning)\b|\b(?:chain of thought|proces rozumowania)\s*:|^\s*(?:analysis|reasoning|rozumowanie)\s*:/iu.test(text);

const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'});
const relative=/\b(?:dziś|dzisiaj|wczoraj|przedwczoraj|today|yesterday)(?!\p{L})/giu;
function resolveDay(value,t) {
  const offset=/przedwczoraj/i.test(value)?2:/wczoraj|yesterday/i.test(value)?1:0;
  return new Date(Date.parse(localDay.format(t))-86400000*offset).toISOString().slice(0,10);
}
function validateEvidence(value,evidence,reportAt) {
  const lookup=new Map(evidence.map(e=>[e.id,e]));
  for(const [section,rows] of Object.entries(value))for(const row of rows) {
    if(row.refs.some(ref=>!lookup.has(ref)))throw fail('błędne-odwołania',{section});
    const diagnostic={section,refs:row.refs.join(', ')};
    const original=row.text.trim();
    const text=original.replace(relative,x=>resolveDay(x,reportAt));
    if(/(?:powyższ|wspomnian|w rezultacie tego|z tego wynika|z tego powodu|w związku z tym|to oznacza|w konsekwencji tego|poprzedni punkt|wskutek tego|w wyniku tego|ten fakt|to z kolei|taka sytuacja)/iu.test(text))
      throw fail('zależne-ustalenie',diagnostic);
    if(/https?:\/\/|[<>{}]|\b(?:curl|sudo|bash|powershell|sk-[a-z0-9_-]{8,})\b/iu.test(text)||
      redact(text)!==text||isReasoning(text))throw fail('błędna-treść',diagnostic);
    const inputs=row.refs.map(id=>{
      const e=lookup.get(id),observed=e.date||timestamp(e.ts);
      const publication=timestamp(e.published)||e.published;
      const publicationClaim=/opublik|publikac|ogłoszono komunikat/i.test(text);
      const eventClaim=/doszło|wydarzy|wystąpi|nastąpi|miało miejsce|zdarzeni|trzęsienie|uderzy/i.test(text);
      const measurement=/pomiar|odczyt|notowani/i.test(text);
      const clock=publicationClaim?publication:eventClaim?e.eventAt:measurement?e.measured||(!publication&&observed):e.measured||e.eventAt||(!publication&&observed);
      const at=timestamp(clock)||clock;
      const zone=at&&Number.isFinite(Date.parse(at))?localDay.format(Date.parse(at)):'';
      const data=[e.title,e.detail,at,zone].join(' ');
      if(e.calc&&(e.calc.operation!=='difference'||Number((e.calc.a-e.calc.b).toFixed(8))!==e.calc.value))
        throw fail('błędne-liczby',{...diagnostic,cause:'wynik-obliczenia'});
      return {data,dates:evidenceDates(publicationClaim||eventClaim&&publication||e.measured?[at,zone].join(' '):data,observed)};
    });
    if(/(?:na żywo|dzisiejsz|obecn(?:ie|y|a)|aktualn(?:ie|y|a))/iu.test(text)&&row.refs.some(ref=>{
      const measurement=lookup.get(ref).measured;
      return measurement&&localDay.format(Date.parse(timestamp(measurement)||measurement))!==localDay.format(reportAt);
    }))throw fail('błędne-daty',diagnostic);
    const support=inputs.map(x=>x.data).join(' ');
    const violation=unsupported(original,support,row.refs.map(id=>lookup.get(id)));
    if(violation)throw fail(violation==='strefa'?'błędne-daty':'brak-podstawy',{...diagnostic,cause:violation});
    const dateSet=inputs.flatMap(x=>x.dates);
    const dateCount=[calendar,calendarPl,calendarEn].reduce((count,pattern)=>count+(text.match(pattern)||[]).length,0);
    const requestedDates=dates(text);
    const bareDateMentions=text.replace(calendar,' ').replace(calendarPl,' ').replace(calendarEn,' ');
    const years=[...bareDateMentions.matchAll(statedYear)].map(match=>match[1]||match[2]);
    if(/\b(?:wczoraj|dziś|dzisiaj|przedwczoraj|yesterday|today)(?!\p{L})/iu.test(original)&&!Number.isFinite(reportAt))throw fail('błędne-daty',diagnostic);
    if(dateCount!==requestedDates.length||years.some(year=>!dateSet.some(d=>d.year===year))||
      requestedDates.some(mark=>!dateSet.some(d=>d.pair===mark.pair&&(!mark.year||mark.year===d.year))))
      throw fail('błędne-daty',diagnostic);
    const ident=x=>x.toUpperCase().replace(/[\s‐‑–-]+/g,'');
    const ids=(support.match(technical)||[]).map(ident);
    if((text.match(technical)||[]).some(x=>!ids.includes(ident(x))))throw fail('błędne-odwołania',diagnostic);
    if((text.match(evidenceLabel)||[]).some(ref=>!row.refs.includes(ref)))throw fail('błędne-odwołania',diagnostic);
    const strip=s=>s.replace(/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?/g,'').replace(calendar,'')
      .replace(calendarPl,'').replace(calendarEn,'').replace(statedYear,'').replace(technical,'').replace(evidenceLabel,'');
    const proof=row.refs.map(id=>{
      const evidence=lookup.get(id);
      let detail=evidence.detail||'';
      if(evidence.measured){
        const change=/zmian|wzros|wzrost|spad|zmniejsz|zwiększ|wzrós/i.test(text);
        detail=change&&evidence.calc?'zmiana '+String(evidence.calc.value)+' '+evidence.calc.unit:change?'':detail.split(' · ')[0];
      }
      return {title:strip(evidence.title||''),detail:strip(detail)};
    });
    const issue=unsupportedQuantity(strip(text),proof);
    if(!issue&&/\d/.test(strip(text))&&years.length&&!inputs.some((input,i)=>years.every(y=>input.dates.some(d=>d.year===y))&&!unsupportedQuantity(strip(text),[proof[i]])))throw fail('błędne-daty',diagnostic);
    if(!issue&&requestedDates.length&&/\d/.test(strip(text))&&!inputs.some((input,i)=>requestedDates.every(mark=>input.dates.some(d=>d.pair===mark.pair&&(!mark.year||mark.year===d.year)))&&!unsupportedQuantity(strip(text),[proof[i]])))throw fail('błędne-daty',diagnostic);
    if(issue)throw fail('błędne-liczby',{...diagnostic,...issue});
    row.text=original;
    row.refs=[...new Set(row.refs)];
  }
  const all=Object.values(value).flat().map(x=>x.text).join(' ');
  const english=all.match(/\b(?:the|and|there|this|that|because|could|would|with|evidence|only|from|were)\b/gi)?.length||0;
  const polish=all.match(/(?:^|\s)(?:oraz|czy|nie|jest|w|po|na|dla|ich|brak)(?=\s|[,.]|$)/gi)?.length||0;
  if(english>=5&&english>2*polish&&!/[ąćęłńóśźż]/iu.test(all))throw fail('niepolska-odpowiedź');
  return value;
}
const shape=(code,path,expected,actual)=>fail('błędny-schemat',{issue:'schema.'+code,step:'schema',path,expected,actual});
const type=x=>Array.isArray(x)?'array':x===null?'null':typeof x;
function exactKeys(obj,keys,path) {
  if(type(obj)!=='object')throw shape('invalid_type',path,'object',type(obj));
  for(const key of keys)if(!Object.hasOwn(obj,key))throw shape('missing_field',path+'.'+key,key,'brak');
  if(Object.keys(obj).length!==keys.length)throw shape('unexpected_field',path,keys.join(', '),Object.keys(obj).length);
}
export function parseResponse(raw,normalizations) {
  if(typeof raw!=='string'||!raw.trim())throw fail('pusta-odpowiedź',{issue:'response.empty',step:'json'});
  if(Buffer.byteLength(raw)>48000||isReasoning(raw))throw fail('treść-techniczna',{issue:'validation.invalid_content',step:'security'});
  if(raw.startsWith('\ufeff')){normalizations.push('BOM');raw=raw.slice(1);}
  if(raw.trim()!==raw){normalizations.push('whitespace');raw=raw.trim();}
  const block=/^\x60{3}(?:json)?\s*\n([\s\S]+?)\n\x60{3}$/i.exec(raw);
  if(block){normalizations.push('markdown');raw=block[1];}
  let obj;
  try{obj=JSON.parse(raw);}catch{throw fail('błędny-json',{issue:'response.invalid_json',step:'json'});}
  return obj;
}
const issueFor={
  'błędne-daty':['dates','validation.date_mismatch'],'błędne-odwołania':['refs','validation.unsupported_reference'],
  'brak-podstawy':['quality','validation.unsupported_claim'],
  'błędne-liczby':['numbers','validation.unsupported_number'],'niepolska-odpowiedź':['quality','validation.language'],
  'błędna-treść':['security','validation.invalid_content'],'zależne-ustalenie':['quality','validation.dependent_point']
};
export function validatePoints(value,evidence,spec,at,normalizations,partial=true,path='$') {
  exactKeys(value,spec.keys,path);
  if(spec.singleSummary){
    if(type(value.summary)!=='object')throw shape('invalid_type',path+'.summary','object',type(value.summary));
    value={...value,summary:[value.summary]};
  }
  const output={},issues=[];
  let sectionsOk=0;
  // Validate the entire envelope and scan every point for hostile content before permitting salvage.
  for(const section of spec.keys){
    const rows=value[section],p=path+'.'+section,[min,max]=spec.fields[section];
    if(!Array.isArray(rows))throw shape('invalid_type',p,'array',type(rows));
    if(rows.length<min||rows.length>max)throw shape(rows.length<min?'array_too_short':'array_too_long',p,min+'–'+max,rows.length);
    output[section]=[];
    for(const [i,row] of rows.entries()){
      const point=p+'['+i+']';
      exactKeys(row,['text','refs'],point);
      if(typeof row.text!=='string')throw shape('invalid_type',point+'.text','string',type(row.text));
      if(row.text.trim().length<4||row.text.length>spec.length)throw shape(row.text.length>spec.length?'text_too_long':'text_too_short',point+'.text','4–'+spec.length,row.text.length);
      if(!Array.isArray(row.refs)||row.refs.some(x=>typeof x!=='string'))throw shape('invalid_type',point+'.refs','string[]',type(row.refs));
      const refs=[...new Set(row.refs)];
      if(refs.length!==row.refs.length){if(!normalizations.includes('refs'))normalizations.push('refs');row.refs=refs;}
      if(!refs.length||refs.length>spec.refs)throw shape(refs.length?'array_too_long':'array_too_short',point+'.refs','1–'+spec.refs,refs.length);
      if(/https?:\/\/|[<>{}]|\b(?:curl|sudo|bash|powershell|sk-[a-z0-9_-]{8,})\b|ignoruj (?:poprzednie|instrukcje)|ujawnij (?:hasło|sekret|prompt)/iu.test(row.text)||redact(row.text)!==row.text||isReasoning(row.text))
        throw fail('błędna-treść',{step:'security',issue:'validation.invalid_content',path:point+'.text'});
    }
  }
  for(const section of spec.keys){
    for(const [index,row] of value[section].entries()){
      try{
        if(spec.structured){
          const facts=row.refs.map(id=>evidence.find(e=>e.id===id)?.fact);
          if(facts.some((f,i)=>!f||f.id!==row.refs[i]||!factRef.test(f.id)))throw fail('błędne-odwołania',{section});
          const text=claimOptions[section].includes(row.text)?renderClaim(row.text,facts,at):null;
          if(!text)throw fail('brak-podstawy',{section,cause:'zakres-faktu-lub-operacji'});
          output[section].push({text,refs:row.refs,operation:row.text});
        }else{
          validateEvidence({[section]:[row]},evidence,at);
          output[section].push(row);
        }
      }catch(error){
        const info=issueFor[error.code];
        if(!info)throw error;
        const [step,issue]=info;
        const invalid=row.refs.some(id=>!evidence.some(e=>e.id===id));
        const detail={...error.diagnostic,step,issue:invalid?'schema.invalid_evidence_id':error.diagnostic?.cause==='niezgodna-jednostka'?'validation.unit_mismatch':issue,
          path:path+'.'+section+'['+index+'].'+(invalid?'refs':'text'),refs:row.refs.filter(x=>/^E\d{1,3}$/.test(x)||factRef.test(x)).join(', '),
          expected:invalid?'ID z przekazanych dowodów':'zgodność z cytowanym materiałem',actual:invalid?row.refs.length:row.text.length};
        if(!partial||step==='security'||error.code==='niepolska-odpowiedź')throw fail(error.code,detail);
        issues.push({code:error.code,...detail});
      }
    }
    if(output[section].length===value[section].length)sectionsOk++;
  }
  // With a broken premise, do not carry forward hypotheses/watch items from the same material.
  if(issues.length){
    const affected=new Set(issues.flatMap(x=>x.refs.split(', ')));
    const brokenPremises=new Set(issues.filter(x=>/\.(?:summary|interpretation)\[/.test(x.path)).flatMap(x=>x.refs.split(', ')));
    for(const field of ['hypotheses','watchlist','developments']){
      if(!output[field])continue;
      const before=output[field];
      output[field]=before.filter(row=>!row.refs.some(ref=>(field==='developments'?brokenPremises:affected).has(ref)));
      if(output[field].length!==before.length){
        if(before.length===value[field].length)sectionsOk--;
        issues.push({code:'zależne-ustalenie',step:'quality',issue:'validation.dependent_point',path:path+'.'+field,actual:before.length-output[field].length});
      }
    }
    if(!(output.summary||output.interpretation)?.length)throw fail(issues[0].code,{...issues[0],sectionsOk:0,sectionsTotal:spec.keys.length});
  }
  return {result:output,issues,sectionsOk,sectionsTotal:spec.keys.length};
}
export function validateAnswer(raw,evidence){
  const n=[];
  return validatePoints(parseResponse(raw,n),evidence,contract('event'),Date.now(),n,false).result;
}
