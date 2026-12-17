import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aisProviders,createAisCache,digitrafficPositions,nmeaPosition,openWatersPosition} from './ais.mjs';
import {openStore} from './store.mjs';
import {migrate,registerInputs} from './knowledge/storage.mjs';
import {initIntelligence} from './intelligence/storage.mjs';
import {snapshot} from './knowledge/normalization.mjs';

const start=1_800_000_000_000;
const open=(source='aishub',time=start)=>({type:'event',source,msg_type:'PositionReport',mmsi:257123456,lat:58.71,lon:9.12,time:new Date(time).toISOString()});
test('Open Waters validates licensed positional events and freshness',()=>{
  assert.equal(openWatersPosition(open(),start)?.mmsi,'257123456');
  for(const source of ['aisstream','unknown','udp:test'])assert.equal(openWatersPosition(open(source),start),null);
  const volunteer={...open('udp:test'),license:'CC0-1.0',synthesized:false};
  assert.ok(openWatersPosition(volunteer,start));
  assert.equal(openWatersPosition({...volunteer,synthesized:true},start),null);
  assert.equal(openWatersPosition(open('kystverket',start-480001),start),null);
  assert.equal(openWatersPosition({...open(),msg_type:'ShipStaticData'},start),null);
  assert.equal(openWatersPosition({...open(),lon:181},start),null);
});

test('Digitraffic converts GeoJSON coordinates and uses the external timestamp',()=>{
  const geometry={type:'Point',coordinates:[25.2,60.9]};
  const f=(t,mmsi=257123456)=>({mmsi,geometry,properties:{mmsi,timestamp:25,timestampExternal:t}});
  const out=digitrafficPositions({type:'FeatureCollection',features:[f(start),f(start-480001),f(start+16000)]},start);
  assert.deepEqual(out,[{mmsi:'257123456',lat:60.9,lon:25.2,ts:start}]);
  assert.throws(()=>digitrafficPositions({features:[]},start),/Digitraffic/);
});

test('Kystverket decodes a checksummed dynamic AIS position and rejects malformed frames',()=>{
  const payload='13HOI:0P0000VOHLCnHQKwvL05Ip';
  const base='AIVDM,1,1,,A,'+payload+',0';
  const checksum=Buffer.from(base).reduce((a,b)=>a^b,0).toString(16).padStart(2,'0');
  const line='!'+base+'*'+checksum;
  const point=nmeaPosition('\\s:2573010,c:1787234980*2E\\'+line,start);
  assert.equal(point?.ts,start);
  assert.equal(point?.mmsi.length,9);
  assert.ok(Number.isFinite(point.lat)&&Number.isFinite(point.lon));
  assert.equal(nmeaPosition(line.slice(0,-2)+'zz',start),null);
  assert.equal(nmeaPosition(line.replace('VDM,1','VDM,2'),start),null);
});

test('AIS cache merges MMSIs across providers, hides sparse cells and expires positions',()=>{
  let t=start;
  const cache=createAisCache(()=>t);
  const position=(id,lat=58.71,ts=t)=>({mmsi:String(id),lat,lon:9.12,ts,area:'skagerrak'});
  cache.commit(aisProviders[0].id,[position(257123456),position(257123457)]);
  cache.commit(aisProviders[1].id,[position(257123456,58.71,t+1)]);
  assert.deepEqual(cache.grid(),[]);
  cache.commit(aisProviders[2].id,[position(257123459)]);
  const [row]=cache.grid();
  assert.equal(row.value,3);
  assert.equal(row.lat,58.75);
  assert.ok(!JSON.stringify(row).includes('257123456'));
  t+=480002;
  assert.equal(cache.grid().length,0);
});

test('Only one aggregate per area and provider per hour enters Knowledge Graph',()=>{
  const store=openStore(':memory:');
  try {
    initIntelligence(store.db);migrate(store.db);registerInputs(store.db);
    const value={layer:'ais-area-sample',title:'Bałtyk',ts:start,value:7,detail:'Próbka',url:'https://www.digitraffic.fi/en/marine-traffic/'};
    store.record('ais-digitraffic',{snapshots:[value]},start);
    store.record('ais-digitraffic',{snapshots:[{...value,ts:start+1,value:20}]},start+1);
    const row=store.db.prepare("SELECT * FROM snapshots WHERE layer='ais-area-sample'").get();
    assert.equal(row.value,7);
    assert.equal(store.db.prepare("SELECT count(*) n FROM kg_inbox WHERE kind='snapshot'").get().n,1);
    assert.equal(snapshot(row,start)[0].metric,'sampled-ais-vessels');
    assert.equal(snapshot(row,start)[0].frequency,'snapshot');
  } finally {store.close();}
});
