import test from 'node:test';
import assert from 'node:assert/strict';
import {relevance,seismicMatch} from './intelligence/relevance.mjs';
const quake=m=>({title:'M '+m,cat:'earthquake',source:'usgs',verification:'official',detail:'M '+m,summary:'{"depth":10}',ts:100000,lat:60,lon:40});
test('seismic escalation, distinct aftershocks and a possible Russian duplicate',()=>{
  for(const m of [1,2.1,3,4.9,5.1])assert.equal(relevance(quake(m)).eligible,false);
  assert.ok(relevance({...quake(2),summary:'confirmed damage'}).urgent);
  assert.ok(relevance(quake(7)).urgent);
  const a=quake(4.5),b={...a,source:'emsc',ts:101082,lon:40.31};
  assert.equal(seismicMatch(a,b),'possible');
  assert.equal(seismicMatch(a,{...b,lon:40.01}),'shared');
  assert.equal(seismicMatch(a,{...b,ts:170000}),undefined);
  assert.equal(seismicMatch(a,{...a,ts:101000}),undefined);
});
test('routine FAA, CVSS and local readings do not displace substantive economic policy',()=>{
  const policy={cat:'economy',title:'Central bank raises interest rate'};
  for(const row of [quake(1),{source:'nvd',detail:'CVSS 9.9'}, {source:'faastatus',detail:'PPR'}]){
    assert.equal(relevance(row).eligible,false);
    assert.ok(relevance(policy).rank>relevance(row).rank);
  }
});
