import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freightReading,parseFreightCsv} from './freight-csv.mjs';
import {freight} from './maritime-sources.mjs';
import {openStore} from './store.mjs';

const now=Date.parse('2026-12-17T06:00:00Z');
const index=freight[0];
const parse=csv=>parseFreightCsv(csv,index.id,index.symbol,now);
const header='observation_date,'+index.id+'\n';
const fixture=id=>readFileSync(new URL('./fixtures/fred-'+id+'.csv',import.meta.url),'utf8');

test('Recorded FRED CSVs retain their measured month and value',()=>{
  const results=freight.map(({id,symbol})=>parseFreightCsv(fixture(id),id,symbol,now).at(-1));
  assert.deepEqual(results.map(x=>[new Date(x.ts).toISOString().slice(0,7),x.value]),[['2026-11',587.672],['2026-09',135.8]]);
});
test('Missing rows are absent, zero is real, and malformed, duplicate or future periods fail',()=>{
  assert.deepEqual(parse(header+'2026-08-01,0\n2026-09-01,.\n2026-10-01,').map(x=>x.value),[0]);
  for(const rows of ['', '2026-10-01,.','2026-11-02,4','2026-14-01,3','2027-01-01,4','2026-11-01,5\n2026-11-01,6','2026-11-01,<html>'])
    assert.throws(()=>parse(header+rows),/FRED/);
  assert.throws(()=>parse(fixture(freight[1].id)),/nieprawidłowy/);
});
test('A later failure retains the SQLite value and period but marks it stale',()=>{
  const store=openStore(':memory:');
  const source='f-'+index.id.toLowerCase(),previous=now-86400000;
  try{
    store.record(source,{quotes:parse(fixture(index.id))},previous);
    store.report(source,previous,now,2,null);
    assert.throws(()=>parse(header+'2026-12-01,.'));
    store.report(source,now,now+86400000,0,'FRED · brak odczytów frachtu');
    const history=store.market(index.symbol.slice(0,40)),report=freightReading(index,history,store.status(source),now);
    assert.equal(report.value,587.672);
    assert.equal(report.at,Date.parse('2026-11-01'));
    assert.equal(report.freshness.fetched,previous);
    assert.equal(report.freshness.state,'nieaktualne');
    assert.equal(freightReading(index,[],null,now).value,null);
    assert.equal(freightReading(index,parse(header+'2026-09-01,2\n2026-11-01,6'),null,now).change,null);
  } finally {store.close();}
});
