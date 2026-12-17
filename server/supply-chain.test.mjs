import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.mjs';
import {hubFallback,hubRows,ngaWarnings} from './maritime-sources.mjs';
import {englishArticle} from './news-language.mjs';
import {sources} from './sources.mjs';
import {quote} from './knowledge/normalization.mjs';

const now=Date.now();
test('Editorial views distinguish language, aviation, alerts and historical records',()=>{
  const store=openStore(':memory:');
  const event={title:'Freight rates rise as port delays worsen',ts:now-600,cat:'maritime',url:'https://example.com/',news:true,language:'en'};
  try {
    store.record('news',{events:[event,{...event,title:'Les ports sont confrontés à une hausse du coût du transport'},
      {...event,title:'Airlines suspend flights after a severe winter storm',cat:'aviation'},
      {...event,title:'The government announces new investment in freight corridors',language:'pl'},
      {...event,title:'Technical warning sent after the grounding of a ship',news:false,verification:'official'}].map((x,i)=>({...x,url:x.url+i}))},now);
    const query={since:now-86_400_000,cat:[],limit:50,offset:0};
    assert.equal(store.events(query).length,5);
    assert.deepEqual(store.events({...query,section:'news'}).map(x=>x.title),[event.title]);
    assert.equal(store.events({...query,section:'natural',cat:['aviation']}).length,1);
    assert.equal(englishArticle(event.title,'Les navires attendent depuis plusieurs jours avant de pouvoir entrer dans le port.'),false);
    assert.ok(sources.filter(x=>x.kind==='rss').every(x=>!x.language||x.language==='en'));
    assert.ok(!sources.some(x=>x.id==='rmf'));
  } finally {store.close();}
});

test('PortWatch Hub validates dates, identities, missing values and CSV quoting',async()=>{
  const header='portid,portname,lat,lon\n';
  assert.deepEqual(hubRows(header+'1,"Port, West",4,9',['portid','portname','lat','lon']),[{portid:'1',portname:'Port, West',lat:4,lon:9}]);
  const d='2026-12-14',at=Date.parse('2026-12-16');
  const rows='date_,portid,portcalls\n'+d+',1,0';
  const original=Error('ArcGIS');
  const value=url=>async()=>url.includes('83b1bbc')?rows:header+'1,West,4,9';
  const result=await hubFallback(value,'PortWatch_ports_database','Daily_Ports_Data',
    ['portid','portname','lat','lon'],['date','portid','portcalls'],original,at);
  assert.equal(result.rows[0].portcalls,0);
  assert.throws(()=>hubRows(rows+'\n'+d+',1,2',['date','portid','portcalls'],d),/niekompletny/);
  assert.throws(()=>hubRows(rows,['date','portid','portcalls'],'2026-12-13'),/niekompletny/);
  assert.equal(hubRows(rows.slice(0,-1),['date','portid','portcalls'],d)[0].portcalls,null);
  await assert.rejects(hubFallback(value,'PortWatch_ports_database','Daily_Ports_Data',
    ['portid'],['date','portid','portcalls'],original,at+1000),error=>error===original);
});

test('NGA verifies active dates and maps only single sourced coordinates',()=>{
  const store=openStore(':memory:');
  const when=Date.UTC(2026,11,16,12);
  const base={navArea:'IV',msgYear:2026,msgNumber:321,issueDate:'151200Z DEC 2026',status:'A',
    text:'Hazard at 12-45.5N 048-20.4W'};
  const envelope=(...items)=>({'broadcast-warn':items});
  try {
    const active=ngaWarnings(envelope(base,{...base,msgNumber:322,status:'C'},
      {...base,msgNumber:323,text:'Warning in approaches to the harbour.'}),x=>x,when);
    assert.equal(active.events.length,2);
    assert.equal(active.events[0].verification,'official');
    assert.equal(active.events[0].lon,-(48+20.4/60));
    assert.equal(active.events[1].lat,undefined);
    assert.throws(()=>ngaWarnings(envelope({...base,issueDate:'311200Z NOV 2026'}),x=>x,when),/data/);
    store.record('nga-navigation',active,when);
    store.record('nga-navigation',ngaWarnings(envelope(),x=>x,when),when);
    assert.equal(store.db.prepare("SELECT count(*) n FROM snapshots WHERE source='nga-navigation'").get().n,0);
    assert.equal(store.events({since:when-172800000,cat:['maritime'],limit:10,offset:0}).length,2);
  } finally {store.close();}
});

test('FRED freight observations retain their monthly index dimensions',()=>{
  for(const [code,symbol] of [['PCU483111483111','USA · Ceny producentów frachtu oceanicznego'],['TSIFRGHT','USA · Indeks usług transportu towarowego']]){
    const source='f-'+code.toLowerCase(),ts=Date.UTC(2026,8,1);
    assert.ok(sources.some(x=>x.id===source));
    const observation=quote({source,symbol:symbol.slice(0,40),ts,value:100,fetched:ts+60*86400000});
    assert.equal(observation.frequency,'monthly');
    assert.equal(observation.unit,'index-point');
  }
});
