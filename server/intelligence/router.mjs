import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CAPS,NANO,AI_LIMITS,MAX_WIRE_BYTES,compactRequest,estimatePrice,makeBudget,money } from './budget.mjs';


const HOST='https://openrouter.ai/api/v1';
export const MODEL='openai/gpt-oss-120b', PROVIDER='google-vertex';

import {contract,responseFormat,taskNames} from './contracts.mjs';
import {redact,timestamp,parseResponse,validatePoints} from './validation.mjs';
export {redact,validateAnswer} from './validation.mjs';
const fail=(code,diagnostic={})=>Object.assign(new Error(code),{code,diagnostic});
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const cap=(value,max,min=1)=>value===undefined?max:/^\d+$/.test(value)&&Number(value)>=min&&Number(value)<=max?Number(value):0;
function configuration(env) {
  const budget=env.GP_AI_MONTHLY_BUDGET_USD===undefined?NANO:money(env.GP_AI_MONTHLY_BUDGET_USD);
  const day=cap(env.GP_AI_DAILY_REQUEST_LIMIT,CAPS.day,CAPS.reserve);
  const month=cap(env.GP_AI_MONTHLY_REQUEST_LIMIT,CAPS.month);
  const enabled=env.GP_AI_PREMIUM_ENABLED==='1';
  const output=cap(env.GP_AI_MAX_OUTPUT_TOKENS,CAPS.output,compactRequest.output);
  const valid=budget>0&&budget<=NANO&&day&&month&&
    (env.GP_AI_OPENROUTER_MODEL??MODEL)===MODEL&&(env.GP_AI_OPENROUTER_PROVIDER??PROVIDER)===PROVIDER&&
    (env.GP_AI_REASONING_EFFORT??'medium')==='medium'&&
    output;
  const limits={budget:valid?budget:NANO,day:day||CAPS.day,month:month||CAPS.month,rpm:CAPS.rpm,reserve:CAPS.reserve,output:output||CAPS.output};
  const path=env.GP_AI_OPENROUTER_KEY_FILE||(env.CREDENTIALS_DIRECTORY&&join(env.CREDENTIALS_DIRECTORY,'ai-openrouter.key'));
  let key='';
  if(enabled&&valid&&path)try{key=readFileSync(path,'utf8').trim();}catch{}
  return {limits,key,reason:!enabled?'premium-wyłączony':!valid?'błędna-konfiguracja':!key?'brak-poświadczenia':null};
}
const token=v=>Number.isSafeInteger(v)&&v>=0?v:null;
function usageOf(usage) {
  return {input:token(usage?.prompt_tokens),output:token(usage?.completion_tokens),
    reasoning:token(usage?.completion_tokens_details?.reasoning_tokens),cached:token(usage?.prompt_tokens_details?.cached_tokens)};
}
function vertex(data) {
  if(data?.id!==MODEL||!Array.isArray(data.endpoints))return null;
  const endpoints=data.endpoints.filter(e=>e.tag===PROVIDER||e.tag?.startsWith(PROVIDER+'/'));
  if(!endpoints.length)return null;
  for(const e of endpoints) {
    const p=e.pricing,prompt=money(p?.prompt),completion=money(p?.completion),request=money(p?.request??0);
    if(!prompt||prompt>CAPS.inputPrice||!completion||completion>CAPS.outputPrice||request!==0||
      !['response_format','structured_outputs','reasoning','max_tokens'].every(x=>e.supported_parameters?.includes(x)))return null;
    if(Object.entries(p).some(([k,v])=>!['prompt','completion','request','discount'].includes(k)&&money(v)!==0))return null;
  }
  return endpoints[0];
}

export const testEvidence=[
  {id:'E1',title:'Cena ropy wzrosła o 4 procent.',source:'Scenariusz kontrolny'},
  {id:'E2',title:'Ruch statków spadł o 20 procent.',source:'Scenariusz kontrolny'},
  {id:'E3',title:'Przyczyna spadku ruchu jest nieznana.',source:'Scenariusz kontrolny'}
];
export function makeRouter(db,{env=process.env,fetcher=fetch,now=Date.now,jitter=Math.random,canWrite=()=>true}={}) {
  const {limits,key,reason:configError}=configuration(env);
  const automatic=env.GP_AI_AUTOMATION_ENABLED!=='0';
  const budget=makeBudget(db,limits);
  const fingerprint=createHash('sha256').update('globalpulse-premium-v021\0'+key).digest('hex');
  const tested=()=>!!key&&budget.meta('tested')===fingerprint;
  const safe=(v,n=240)=>['string','number'].includes(typeof v)?redact(String(v).split(key||'\0').join('[ukryte]'))
    .replace(/[\x00-\x1f\x7f]/g,' ').replace(/https?:\/\/\S+/gi,'[adres]').slice(0,n):null;
  const authorization={Authorization:'Bearer '+key};

  async function request(path,options={},timeout=9000) {
    const response=await fetcher(HOST+path,{...options,signal:AbortSignal.timeout(timeout),redirect:'error'});
    let bytes=0;
    const chunks=[];
    for await(const part of response.body??[]) {
      bytes+=part.length;
      if(bytes>1_000_000)throw fail('limit-odpowiedzi',{http:response.status});
      chunks.push(part);
    }
    let body;
    try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{}
    return {response,body};
  }
  const retryTime=header=>{
    if(!header)return 0;
    const ms=/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-now();
    return Number.isFinite(ms)?Math.max(0,ms):0;
  };
  function diagnose(response,body,phase) {
    const e=body?.error,code=safe(e?.code,60),m=e?.metadata;
    const status=response.status,description=safe(e?.message);
    const kind=status===401||status===403?'autoryzacja':status===402?'brak-środków':status===429?'limit-dostawcy':
      status>=500?'dostawca-niedostępny':status===413||/context|maximum.*tokens/i.test(description||'')?'limit-kontekstu':'błąd-api';
    return fail(kind,{phase,http:status,code,limitSource:safe(m?.limit_source,80),providerName:safe(m?.provider_name,80),
      providerCode:safe(m?.provider_error_code,80),description,retryAfter:retryTime(response.headers.get('retry-after'))});
  }
  function stop(e) {
    const t=now(),hits=Math.min(8,(budget.meta('backoff')?.hits||0)+1);
    const d=e.diagnostic||{};
    const retry=Math.max(d.retryAfter||0,Math.min(3_600_000,20_000*2**hits)*(1+jitter()*.25));
    const state={reason:e.code,diagnostic:d,at:t,hits,until:t+Math.ceil(retry)};
    budget.set('backoff',state);
    budget.set('lastError',state);
    return state;
  }
  const errorOf=e=>e.code&&e.diagnostic?e:fail(e.name==='TimeoutError'||e.name==='AbortError'?'timeout':'błąd-połączenia');
  async function preflight() {
    const get=async(path,phase)=>{
      const {response,body}=await request(path,{headers:authorization});
      if(!response.ok||body?.error)throw diagnose(response,body,phase);
      return body?.data;
    };
    const account=await get('/key','klucz');
    const limit=money(account?.limit), remaining=money(account?.limit_remaining,Math.floor);
    const monthly=money(account?.usage_monthly);
    if(!limit||limit>limits.budget||remaining===null||remaining>limit||monthly===null||
        account.limit_reset!=='monthly'||account.is_free_tier!==false)
      throw fail('limit-klucza-niezweryfikowany',{phase:'klucz'});
    const credits=await get('/credits','saldo');
    const credit=money(credits?.total_credits,Math.floor),used=money(credits?.total_usage);
    if(credit===null||used===null)throw fail('saldo-niezweryfikowane',{phase:'saldo'});
    const balance=credit-used;
    budget.set('account',{limit,remaining,monthly,balance,at:now()});
    const rate=vertex(await get('/models/'+MODEL+'/endpoints','cennik'));
    if(!rate)throw fail('cennik-lub-trasa-niezweryfikowana',{phase:'cennik'});
    budget.set('rates',{input:money(rate.pricing.prompt),output:money(rate.pricing.completion),at:now()});
    return {accountRemaining:remaining,accountBalance:balance};
  }
  async function reconcile() {
    if(!key||!canWrite())return;
    if(budget.meta('backoff')?.until>now())return;
    for(const {id,generation} of budget.pending(now())) {
      budget.touched(id,now());
      try {
        const {response,body}=await request('/generation?id='+encodeURIComponent(generation),{headers:authorization});
        const cost=money(body?.data?.total_cost);
        if(response.ok&&cost!==null)budget.reconcile(id,cost,now());
      } catch { /* The reservation continues to cover a charge that cannot yet be verified. */ }
    }
  }
  function build(task,question,evidence,recent,groups,compact=false,retryReason=null,structured=false) {
    const statistics=structured&&(groups?.flatMap(g=>g.evidence)??evidence).some(e=>e.fact?.kind==='statistical-association');
    const spec=contract(groups?'batch':task,{structured,retryReason,statistics});
    const repair={
      'błędny-json':'Zwróć dokładnie jeden obiekt JSON bez otoczki i komentarzy.',
      'błędny-schemat':'Uwzględnij wszystkie wymagane klucze i minima tablic.',
      'odpowiedź-ucięta':'Zwróć najkrótszy pełny obiekt i zakończ wszystkie pola.',
      'pusta-odpowiedź':'Zwróć pełny obiekt z co najmniej wymaganymi punktami.'
    };
    const prompt=retryReason?spec.prompt+' '+(repair[retryReason]??'Zwróć zwięzły, kompletny obiekt zgodny ze schematem.'):spec.prompt;
    function clean({id,title,source,detail,ts,published,verification,measured,eventAt,calc,fact}){
      if(structured){
        const {detail:fragment,url,limits,...fields}=fact;
        const cleanFact=Object.fromEntries(Object.entries(fields).map(([key,value])=>[
          key,typeof value==='string'?redact(value).slice(0,185):value
        ]));
        return {id:fact.id,fact:{...cleanFact,detail:redact(fragment).slice(0,170),limits:(limits||[]).map(s=>redact(s).slice(0,100))}};
      }
      return {id,title:redact(title).slice(0,185),source:redact(source).slice(0,80),detail:redact(detail).slice(0,210),
        date:timestamp(ts),measured:timestamp(measured),eventAt:timestamp(eventAt),calc,published:timestamp(published),verification:redact(verification).slice(0,32)};
    }
    const maxEvidence=retryReason?(structured?3:6):structured?(compact?5:10):(compact?12:AI_LIMITS.evidence);
    const n=Math.min(groups?.length??0,AI_LIMITS.groups);
    const batch=groups?.slice(0,n).map(group=>{
      const sourceCount=group.evidence.findIndex(e=>e.graphFact);
      const slice=Math.min(Math.floor(maxEvidence/n),structured||sourceCount<0?Infinity:sourceCount+Math.floor(AI_LIMITS.graphFacts/n));
      return {id:group.id,title:redact(group.title).slice(0,160),evidence:group.evidence.slice(0,slice).map(clean)};
    });
    const payload={task,question:redact(question).slice(0,420),
      evidence:batch?undefined:evidence.slice(0,maxEvidence).map(clean),groups:batch,
      memory:structured||retryReason?[]:recent.slice(0,3).map(x=>redact(x).slice(0,160))};
    const shrink=()=>{
      if(payload.memory.length){payload.memory.pop();return true;}
      if(!batch){if(payload.evidence.length===1)return false;payload.evidence.pop();return true;}
      const largest=batch.reduce((a,b)=>a.evidence.length>=b.evidence.length?a:b);
      if(largest.evidence.length>1){largest.evidence.pop();return true;}
      return false;
    };
    do {
      const blocks=batch?batch.map(g=>g.evidence):[payload.evidence];
      let serial=0;
      for(const rows of blocks)for(const e of rows){
        serial++;
        if(!structured)e.id='E'+serial;
      }
      const content=JSON.stringify({...payload,memory:payload.memory.filter(m=>!(m.match(/\bE[0-9]+\b/g)||[]).some(ref=>Number(ref.slice(1))>serial))}),context=Buffer.byteLength(prompt)+Buffer.byteLength(content);
      if(context>AI_LIMITS.context)continue;
      const maxTokens=Math.min(limits.output,compact?compactRequest.output:
        structured?blocks.length>1?2700:2048:task==='weekly'?CAPS.output:blocks.length>1?blocks.length*1200+400:serial>18||context>13_000?CAPS.output:serial>12?3072:2048);
      const body=JSON.stringify({model:MODEL,messages:[{role:'system',content:prompt},{role:'user',content}],
        max_tokens:maxTokens,reasoning:{effort:'medium'},stream:false,response_format:responseFormat(spec,payload.evidence,batch),
        provider:{only:[PROVIDER],allow_fallbacks:false,require_parameters:true,data_collection:'deny',max_price:{prompt:.10,completion:.40,request:0}}});
      const wire=Buffer.byteLength(body);
      if(wire>(compact?compactRequest.wire:MAX_WIRE_BYTES))continue;
      const prepared={contract:spec.version,pack:compact?"compact":"full",contextBytes:context,wireBytes:wire,maxTokens,evidenceCount:serial,
        structuredFacts:structured?serial:0,
        retryReason,graphFacts:(batch?groups.flatMap((g,i)=>g.evidence.slice(0,batch[i]?.evidence.length||0)):evidence.slice(0,serial))
          .filter(e=>e.graphFact).length};
      return {body,spec,amount:estimatePrice(wire,maxTokens),evidence:payload.evidence,batch,prepared};
    }while(shrink());
    return null;
  }
  async function analyze({kind,task,question,evidence=[],recent=[],job,scheduled=false,critical=false,report,groups,groupId,target,retryOf,retryReason,reportAt,structured=false}) {
    if(configError)return {reason:configError};
    if(!canWrite())return {reason:'limit-dysku'};
    if(kind!=='test'&&!tested())return {reason:'wymagany-test-połączenia'};
    if(scheduled&&!automatic)return {reason:'automatyzacja-premium-wstrzymana'};
    if(!evidence.length&&!groups?.length)return {reason:'brak dowodów'};
    if(groups?.some(g=>!/^[a-z0-9_-]{1,48}$/i.test(g.id)||!g.evidence?.length)||
      groups&&new Set(groups.map(g=>g.id)).size!==groups.length)return {reason:'błędne-grupy'};
    const taskName=taskNames.includes(task)?task:taskNames.includes(kind)?kind:'event';
    if(structured&&(groups?groups.flatMap(g=>g.evidence):evidence).some(e=>!/^F[a-f0-9]{20}$/.test(e.fact?.id||'')))
      return {reason:'brak-zweryfikowanych-faktów'};
    const make=compact=>build(taskName,question,evidence,recent,groups,compact,retryOf?(retryReason||'błąd-formatu'):null,structured);
    let payload=make(false);
    if(!payload)return {reason:'limit-kontekstu'};
    const preOptions={critical,report,retryOf};
    let blocked=budget.check(now(),kind,payload.amount,job,preOptions);
    const financial=reason=>['rezerwa-finansowa-briefingów-i-analyst','budżet-miesięczny','brak-środków','limit-klucza'].includes(reason);
    if(financial(blocked?.reason)) {
      const smaller=make(true);
      if(smaller&&smaller.amount<payload.amount) {
        payload=smaller;
        blocked=budget.check(now(),kind,payload.amount,job,preOptions);
      }
    }
    if(blocked)return blocked;
    let id,t,cost=null,stage=0,usage={},http=null,batchIds,finish;
    const normalizations=[];
    const diag=()=>({...payload.prepared,finish,normalizations,retryOf});
    try {
      const account=await preflight();
      const cash=Math.min(account.accountRemaining,account.accountBalance);
      const accountGate=budget.check(now(),kind,payload.amount,job,{...preOptions,...account});
      if(financial(accountGate?.reason)) {
        const smaller=make(true);
        if(smaller&&smaller.amount<payload.amount)payload=smaller;
      }
      if(!canWrite())return {reason:'limit-dysku'};
      t=now();
      batchIds=payload.batch?.map(g=>g.id);
      const targets=payload.batch?.map(({id,title})=>({scope:id,title}))??(target?[target]:[]);
      const options={...preOptions,groups:payload.batch?.length??(kind==='event'?1:null),keys:batchIds??(groupId?[groupId]:[]),targets};
      if(cash<payload.amount)throw fail(account.accountBalance<payload.amount?'brak-środków':'limit-klucza',{phase:'saldo'});
      const reservation=budget.reserve(t,kind,payload.amount,job,{...options,...account});
      if(!reservation.id)return reservation;
      id=reservation.id;
      const {response,body}=await request('/chat/completions',
        {method:'POST',headers:{...authorization,'Content-Type':'application/json'},body:payload.body},AI_LIMITS.timeout);
      stage=1;
      http=response.status;
      if(typeof body?.id==='string'&&/^gen-[\w-]{1,120}$/.test(body.id))budget.receive(id,body.id);
      cost=money(body?.usage?.cost);
      usage=usageOf(body?.usage);
      if(!response.ok||body?.error)throw diagnose(response,body,'generacja');
      if(!body)throw fail('błędny-json');
      if(body.model!==MODEL||!['Google','Google Vertex','google-vertex'].includes(body.provider))throw fail('model-lub-dostawca-niezgodny',{providerName:safe(body.provider,80)});
      const choice=body.choices?.[0];
      finish=safe(choice?.finish_reason,40);
      if(body.choices?.length!==1||choice.finish_reason!=='stop'||choice.message?.tool_calls?.length)
        throw fail(choice?.finish_reason==='length'?'odpowiedź-ucięta':'błędne-zakończenie',{finish:safe(choice?.finish_reason,40)});
      stage=2;
      const parsed=parseResponse(choice.message?.content,normalizations);
      const rejected=[], results=[];
      let result,validation;
      const validate=(value,evidence,path)=>validatePoints(value,evidence,payload.spec,reportAt||t,normalizations,kind!=='test',path);
      if(payload.batch) {
        if(!exact(parsed,['analyses'])||!parsed.analyses||typeof parsed.analyses!=='object'||Array.isArray(parsed.analyses)||
          Object.keys(parsed.analyses).some(group=>!batchIds.includes(group)))throw fail('błędny-schemat',{issue:'schema.invalid_batch',step:'schema',path:'$.analyses'});
        stage=3;
        for(const group of payload.batch) {
          try {
            const v=validate(parsed.analyses[group.id],group.evidence,'$.analyses.'+group.id);
            results.push({group:group.id,...v,evidence:group.evidence});
          } catch(e) {
            if(!e.diagnostic||e.diagnostic.step==='security')throw e;
            rejected.push({group:group.id,code:e.code,...e.diagnostic});
          }
        }
        if(!results.length)throw fail('batch-odrzucony',{groups:rejected,issue:rejected[0].issue,step:rejected[0].step});
        validation={issues:results.flatMap(x=>x.issues),sectionsOk:results.reduce((n,x)=>n+x.sectionsOk,0),sectionsTotal:payload.batch.length*payload.spec.keys.length};
      } else {
        validation=validate(parsed,payload.evidence,'$');
        result=validation.result;
        stage=3;
      }
      const {issues,sectionsOk,sectionsTotal}=validation;
      stage=4;
      if(cost===null)throw fail('koszt-nierozliczony');
      if(usage.output>payload.prepared.maxTokens)budget.set('stop',{reason:'odpowiedź-przekroczyła-limit-tokenów',id});
      if(cost>payload.amount||usage.output>payload.prepared.maxTokens)throw fail('koszt-lub-tokeny-poza-rezerwacją');
      const elapsed=now()-t, status=rejected.length||issues.length?'częściowa':'ok';
      const quality=status==='częściowa'?'partial':normalizations.length?'normalized':'full';
      const accepted=payload.batch?results:[{result,evidence:payload.evidence}];
      const findings={evidenced:0,hypotheses:0,measurements:0,associations:0};
      for(const doc of accepted){
        const byId=new Map(doc.evidence.map(e=>[e.id,e.fact?.kind]));
        for(const [section,points] of Object.entries(doc.result))for(const point of points){
          const kinds=point.refs.map(ref=>byId.get(ref));
          findings.evidenced+=Number(point.refs.length>0);
          findings.hypotheses+=Number(section==='hypotheses');
          findings.measurements+=Number(kinds.includes('measurement'));
          findings.associations+=Number(kinds.includes('statistical-association'));
        }
      }
      budget.settle(id,{status,cost,usage,stage,elapsed,acceptedGroups:payload.batch?results.length:kind==='event'?1:null,
        quality,retryOf,sectionsOk,sectionsTotal,
        diagnostic:{...diag(),findings,step:'accepted',issues:issues.slice(0,6),sectionsOk,sectionsTotal,phase:'generacja',http,providerName:safe(body.provider,80),finish:'stop',groups:rejected.length?rejected:undefined}},now());
      budget.set('backoff',null);
      if(kind==='test')budget.set('tested',fingerprint);
      return {id,result,quality,contract:payload.spec.version,omitted:issues.map(i=>i.path),results,batchIds,rejected,model:MODEL,provider:PROVIDER,elapsed,cost,usage,stage,evidenceCount:payload.prepared.evidenceCount};
    } catch (error) {
      const e=errorOf(error);
      const step=stage===0||http!==200||e.code==='model-lub-dostawca-niezgodny'?'http':stage===1?'finish':stage===2?'schema':stage===3?'validation':'settlement';
      const issue=({'odpowiedź-ucięta':'response.truncated','błędne-zakończenie':'response.finish','błędny-json':'response.invalid_json','model-lub-dostawca-niezgodny':'response.provider'})[e.code]||e.code;
      const diagnostic={...diag(),step,issue,...e.diagnostic,http:e.diagnostic.http??http};
      if(diagnostic.step==='refs'||diagnostic.step==='dates'||diagnostic.step==='numbers'||diagnostic.step==='quality')stage=3;
      if(!diagnostic.group&&typeof groupId==='string')diagnostic.group=groupId;
      if(id)budget.settle(id,{status:e.code,quality:"rejected",retryOf,sectionsTotal:stage>=2?payload.spec.keys.length*(batchIds?.length||1):null,sectionsOk:0,cost,usage,stage:Math.max(stage,Number(!!diagnostic.http)),diagnostic,elapsed:now()-t},now());
      const backoff=stop(fail(e.code,diagnostic));
      return {id,batchIds,issue:diagnostic.issue,contract:payload.spec.version,reason:e.code,until:backoff.until,cost,stage,usage,elapsed:id?now()-t:null};
    }
  }
  function status() {
    const backoff=budget.meta('backoff'),blocked=budget.meta('stop');
    return {id:'openrouter',model:MODEL,provider:PROVIDER,reasoning:'medium',configured:!!key,tested:tested(),automatic:automatic&&tested(),
      status:configError?'Wyłączony':blocked?'Blokada budżetu':backoff?.until>now()?'Wstrzymany':tested()?'Połączenie zweryfikowane':'Oczekuje na test',
      reason:configError??blocked?.reason??budget.meta('lastError')?.reason??null,until:backoff?.until??null,error:budget.meta('lastError'),guardBlocked:!!blocked,
      account:budget.meta('account'),rates:budget.meta('rates')};
  }
  function overview() {
    const t=now();
    const gate=budget.check(t,'analyst',0);
    const testGate=budget.check(t,'test',0);
    return {...status(),...budget.overview(t),configuration:{...AI_LIMITS,output:limits.output,compact:compactRequest},gate,testGate};
  }
  const test=()=>analyze({kind:'test',task:'test',question:'Co można wnioskować o zależności między ceną ropy a ruchem statków?',
    evidence:testEvidence,target:{scope:'',title:'Test Connection'}});
  return {analyze,test,status,overview,reconcile,backfill:()=>budget.backfill(MODEL),gate:(kind,options)=>budget.check(now(),kind,0,null,options),publish:budget.publish,prune:budget.prune,ready:tested};
}
