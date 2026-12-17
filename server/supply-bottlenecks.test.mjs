import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bottleneckReport,loadBottlenecks,parseTransitRows,transitWindow} from './supply-bottlenecks.mjs';
import {openStore} from './store.mjs';

const actual=JSON.parse(readFileSync(new URL('./fixtures/portwatch-transits.json',import.meta.url)));
const from='2026-12-07',to='2026-12-13',now=Date.parse('2026-12-17T05:00:00Z');

test('Recorded ArcGIS response is paginated and rejects repeats or error envelopes',async()=>{
  const sizes=[];
  const twoPages=url=>async()=>{
    const args=new URL(url).searchParams;
    sizes.push(+args.get('resultRecordCount'));
    return +args.get('resultOffset')===0?{features:actual.features.slice(0,2),exceededTransferLimit:true}
      :{features:actual.features.slice(2)};
  };
  assert.equal((await transitWindow(twoPages,from,to,2)).length,3);
  assert.deepEqual(sizes,[2,2]);
  await assert.rejects(transitWindow(()=>async()=>({features:actual.features.slice(0,2),exceededTransferLimit:true}),from,to,2),/powtórzona/);
  await assert.rejects(transitWindow(()=>async()=>({error:{code:429,message:'retry after 90 sec'}}),from,to),
    e=>e.message==='HTTP 429'&&e.retryAfter===90000);
  await assert.rejects(transitWindow(()=>async()=>({features:[],exceededTransferLimit:true}),from,to),/niekompletna/);
  assert.deepEqual(await transitWindow(()=>async()=>({features:[]}),from,to),[]);
});

test('Null is omitted and an explicit provider zero is preserved',()=>{
  const row=actual.features[0].attributes;
  assert.deepEqual(parseTransitRows([{...row,n_total:null}],from,to),[]);
  assert.equal(parseTransitRows([{...row,n_total:0}],from,to)[0].value,0);
  assert.throws(()=>parseTransitRows([{...row,n_total:'0'}],from,to),/niespójny/);
});

test('A pending Hub export or an empty latest REST response never replaces the last good record',async()=>{
  const store=openStore(':memory:');
  try{
    store.record('portwatch-bottlenecks',{transits:[{route:'chokepoint1',date:to,value:40}],transitTransport:'REST'},now);
    const value=(url,kind)=>async()=>kind==='text'?'{"status":"ConvertingData"}':{features:[]};
    await assert.rejects(loadBottlenecks(value,store.latestTransitDate(),now),/brak daty/);
    const report=bottleneckReport(store.transitRows(),{error:'HTTP 503',last:now-86400000},now);
    assert.equal(report.stale,true);
    assert.equal(report.items[0].value,40);
    assert.equal(report.items[0].average,null);
    assert.equal(report.items[1].value,null);
  } finally {store.close();}
});

test('Year-on-year compares matching complete seven-day windows without missing denominators',()=>{
  const rows=[];
  for(let offset=0;offset<7;offset++){
    rows.push({route:'chokepoint1',date:'2026-12-'+(13-offset).toString().padStart(2,'0'),value:8,transport:'REST'});
    rows.push({route:'chokepoint1',date:'2025-12-'+(13-offset).toString().padStart(2,'0'),value:4,transport:'REST'});
  }
  const report=bottleneckReport(rows,{last:now},now);
  assert.equal(report.items[0].average,8);
  assert.equal(report.items[0].previousAverage,4);
  assert.equal(report.items[0].change,100);
  assert.equal(bottleneckReport(rows.slice(0,-1),null,now).items[0].change,null);
  assert.equal(bottleneckReport([],null,now).items[0].value,null);
});
