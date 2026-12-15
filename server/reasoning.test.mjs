import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './knowledge/storage.mjs';
import {migrateStatistics} from './statistics/storage.mjs';
import {assessEvidence,evidenceFromPacket,reasoningPacket} from './reasoning/packet.mjs';

const day=86_400_000, now=Date.UTC(2026,11,14,10);
function fixture(t) {
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  t.after(()=>db.close());
  migrate(db);
  migrateStatistics(db);
  const place=db.prepare("INSERT INTO kg_entities(id,type,name,norm,first_seen,last_seen,confidence) VALUES(?,?,?,?,?,?,?)");
  for(const [id,type] of [['brent','COMMODITY'],['coal','COMMODITY'],['group:now','EVENT_GROUP'],['group:past','EVENT_GROUP'],
    ['group:copy','EVENT_GROUP'],['group:future','EVENT_GROUP'],['group:other','EVENT_GROUP']])
    place.run(id,type,id,id,now-day,now,90);
  const evidence=db.prepare(`INSERT INTO kg_evidence(id,source,origin,fingerprint,title,url,excerpt,kind,quality,event_at,published_at,available_at,indexed_at,precision,version)
     VALUES(?,?,?,?,?,'https://example.test/data','Dokument źródłowy','article',90,?,?,?,?,'day','source-1')`);
  const source=db.prepare("INSERT INTO kg_sources(id,label,kind,last_seen) VALUES(?,?,'media',?)");
  const link=db.prepare('INSERT INTO kg_mentions VALUES(?,?,?,?)');
  function add(id,entity,when,known,origin,hash){
    source.run(id,id,when);
    evidence.run(id,id,origin,hash,id,when,when,known,known);
    link.run(entity,'group:'+id,id,when);
  }
  add('now','brent',now-2000,now-1000,'issuer-a','current');
  add('past','brent',now-3*day,now-3*day,'issuer-b','past');
  add('copy','brent',now-day,now-day,'issuer-a','current');
  add('future','brent',now-day,now+day,'issuer-c','unknown');
  add('other','coal',now-day,now-day,'issuer-d','other');
  return db;
}

test('Retrieval uses named entities, evidence clocks and publisher origins',t=>{
  const db=fixture(t);
  const pack=reasoningPacket(db,{scope:'now',question:'Brent',cutoff:now});
  assert.deepEqual(pack.facts.map(f=>f.evidence),['now','past']);
  assert.deepEqual(pack.knownOrigins,['issuer-a','issuer-b']);
  assert.equal(pack.links[0].kind,'shared-entity');
  assert.equal(pack.links[0].causal,false);
  assert.equal(pack.useful,true);
  assert.ok(evidenceFromPacket(pack).every(e=>/^F[0-9a-f]{20}$/.test(e.fact.id)&&e.key&&e.url));
  const historical=reasoningPacket(db,{scope:'now',question:'Brent',cutoff:now-2*day});
  assert.equal(historical.facts.length,0);
  assert.equal(historical.useful,false);
  assert.ok(historical.gaps.length>0);
});

test('Assessment distinguishes duplicate copies, incomparable measures and independent discrepancies',()=>{
  const base={entity:'SP500',predicate:'close',period:now-day,periodEnd:now,value:40,unit:'pt',currency:null};
  const items=[
    {...base,id:'a',origin:'a',fingerprint:'release-a'},
    {...base,id:'copy',origin:'b',fingerprint:'release-a'},
    {...base,id:'conflicting',origin:'b',fingerprint:'release-b',value:42},
    {...base,id:'other-currency',origin:'c',fingerprint:'release-c',unit:'USD',currency:'USD'},
    {...base,id:'other-series',origin:'d',fingerprint:'release-d',entity:'NASDAQ',value:420}
  ];
  const result=assessEvidence(items);
  assert.equal(result.distinctFingerprints,4);
  assert.deepEqual(result.issues.find(x=>x.kind==='different-values'),{kind:'different-values',facts:['a','conflicting'],resolved:false});
  assert.ok(!result.issues.some(x=>x.facts.includes('other-series')));
  assert.ok(result.issues.some(x=>x.kind==='incompatible-units'&&x.facts.includes('other-currency')));
});

test('Qualitative priority requires a new verifiable source report and distinguishes preparation failures',async()=>{
 const {packetDecision}=await import('./reasoning/packet.mjs');
 const cutoff=Date.UTC(2026,11,15,12),fact={kind:'source-report',quality:90,published:cutoff-1000,evidence:'e1',url:'https://example.test/1'};
 const input={cutoff,facts:[fact],useful:false,gaps:[]};
 assert.equal(packetDecision(input,{kind:'analysis',important:true}).reason,'istotne-nowe-doniesienie');
 assert.equal(packetDecision(input,{kind:'analysis',important:false}).allowed,false);
 assert.equal(packetDecision({...input,facts:[{...fact,published:cutoff+1}]},{kind:'analysis',important:true}).allowed,false);
 assert.equal(packetDecision({...input,error:true},{kind:'analysis',important:true}).reason,'błąd-przygotowania-pakietu');
 assert.equal(packetDecision({...input,facts:[]},{kind:'analysis',important:true}).reason,'brak-danych-dowodowych');
});
