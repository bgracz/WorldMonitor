import express from 'express';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { DAY, openStore } from './store.mjs';
import { schedule } from './scheduler.mjs';
import { sources } from './sources.mjs';

const origin=new URL(process.env.GP_ORIGIN||'http://127.0.0.1:8793');
if (origin.protocol!=='https:' && origin.hostname!=='127.0.0.1') throw Error('GP_ORIGIN requires HTTPS');
const secure=origin.protocol==='https:';
const credential=JSON.parse(readFileSync(process.env.GP_CREDENTIAL||resolve(process.env.CREDENTIALS_DIRECTORY||'.','login.json'),'utf8'));
if (!/^[\da-f]{32}$/i.test(credential.salt)||!(/^[\da-f]{128}$/i.test(credential.hash))) throw Error('Invalid login credential');
const data=resolve(process.env.GP_DATA||'.gp-data');
mkdirSync(data,{recursive:true,mode:0o700});
const store=openStore(resolve(data,'globalpulse.sqlite'));
const scheduler=process.env.GP_PAUSE_SOURCES==='1'?null:schedule(store);
const app=express();
app.disable('x-powered-by');
const cookie=secure?'__Host-gp':'gp';
const sessions=new Map();
const attempts=[];
const ttl=12*3_600_000;
const hash=(token)=>createHash('sha256').update(token).digest('hex');
const derive=promisify(scrypt);
const dashboard=resolve('dist/index.html');
const headers=(req,res,next)=>{
  if (req.headers.host!==origin.host || (secure&&req.headers['x-forwarded-proto']!=='https')) return res.sendStatus(421);
  res.set({
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  });
  if (secure) res.set('Strict-Transport-Security','max-age=31536000');
  next();
};
app.use(headers);
app.use('/api',express.json({limit:'4kb',strict:true}));
app.use((req,res,next)=>{
  if (req.method==='POST' && (req.get('origin')!==origin.origin || !req.is('application/json'))) return res.sendStatus(403);
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
  if (token&&/^[\da-f]{64}$/.test(token)) {
    req.sessionKey=hash(token);
    req.authorized=(sessions.get(req.sessionKey)||0)>Date.now();
  }
  next();
});
const cookieOptions={httpOnly:true,secure,sameSite:'strict',path:'/'};
app.get('/api/session',(req,res)=>res.json({ok:Boolean(req.authorized)}));
app.post('/api/login',async(req,res)=>{
  const now=Date.now();
  while (attempts[0]&&attempts[0]<now-15*60_000) attempts.shift();
  if (attempts.length>=8) return res.status(429).json({error:'Limit prób. Spróbuj ponownie za 15 minut.'});
  attempts.push(now);
  const password=req.body?.password;
  if (typeof password!=='string'||password.length<1||password.length>256) return res.status(400).json({error:'Nieprawidłowe hasło.'});
  const actual=await derive(password,Buffer.from(credential.salt,'hex'),64);
  if (!timingSafeEqual(actual,Buffer.from(credential.hash,'hex'))) return res.status(401).json({error:'Nieprawidłowe hasło.'});
  attempts.splice(0,attempts.length);
  for (const [id,expiry] of sessions) if (expiry<now||sessions.size>=32) sessions.delete(id);
  if (req.sessionKey) sessions.delete(req.sessionKey);
  const token=randomBytes(32).toString('hex');
  sessions.set(hash(token),now+ttl);
  res.cookie(cookie,token,{...cookieOptions,maxAge:ttl}).json({ok:true});
});
app.use('/api',(req,res,next)=>req.authorized?next():res.status(401).json({error:'Zaloguj się.'}));
app.post('/api/logout',(req,res)=>{
  sessions.delete(req.sessionKey);
  res.clearCookie(cookie,cookieOptions).json({ok:true});
});
app.post('/api/refresh',(req,res)=>{
  if (!scheduler?.refresh()) return res.status(429).json({error:'Aktualizacja trwa lub obowiązuje limit. Spróbuj za 2 minuty.'});
  res.status(202).json({ok:true});
});
app.get('/api/events',(req,res)=>{
  const hours=Number(req.query.hours);
  if (![1,6,24,72,168,720].includes(hours)) return res.status(400).json({error:'Nieobsługiwany okres.'});
  const cat=String(req.query.cat||'').split(',').filter(x=>/^[a-z]{2,20}$/.test(x)).slice(0,16);
  const search=String(req.query.q||'').trim().slice(0,100);
  const mode=req.query.mode==='map'?'map':'list';
  const pageLimit=mode==='map'?2000:51;
  const offset=Math.min(10_000,Math.max(0,Math.floor(Number(req.query.offset)||0)));
  const rows=store.events({since:Date.now()-hours*DAY/24,cat,search,mode,limit:pageLimit,offset});
  res.json({items:mode==='map'?rows:rows.slice(0,50),more:rows.length===pageLimit});
});
app.get('/api/dashboard',(req,res)=>{
  const now=Date.now();
  const status=sources.map(({id,name,interval})=>{
    const row=store.status(id);
    return {id,name,last:row?.last??null,count:row?.count??0,error:row?.error??null,
      state:!row?'pending':row.error?'error':now-row.last>interval*2.5?'stale':'ok'};
  });
  res.json({...store.dashboard(now),status,busy:scheduler?.active()??false,lastManual:scheduler?.lastManual()??0,
    version:process.env.GP_RELEASE||'dev'});
});
app.use('/api',(req,res)=>res.sendStatus(404));
app.use('/assets',express.static(resolve('dist/assets'),{index:false,immutable:true,maxAge:'1y',setHeaders(res){res.setHeader('Cache-Control','public, max-age=31536000, immutable');}}));
app.get('/world.geojson',(req,res)=>req.authorized?res.sendFile(resolve('dist/world.geojson')):res.sendStatus(401));
app.get('/',(req,res)=>res.sendFile(dashboard));
app.use((req,res)=>res.sendStatus(404));
app.use((error,req,res,next)=>{
  if (res.headersSent) return next(error);
  if (!error.status) console.error('HTTP:',error.code||error.name);
  res.status(error.status||500).json({error:'Nie udało się wykonać żądania.'});
});
const port=Number(process.env.GP_PORT||8793);
const listener=app.listen(port,'127.0.0.1',()=>console.log('GlobalPulse listening on loopback',port));
listener.requestTimeout=15_000;
process.on('SIGTERM',()=>{
  scheduler?.stop();
  listener.close(()=>process.exit(0));
});
