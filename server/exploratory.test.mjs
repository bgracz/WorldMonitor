import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY} from './statistics/policy.mjs';
import {exploreHistory} from './statistics/exploratory.mjs';
import {nysePublicationDay} from './freshness.mjs';

const def=(target,calendar,unit='point')=>({target,semantic:true,frequency:['weekday','nyse'].includes(calendar)?'daily':calendar,calendar,unit,metric:'level'});
const dates=Array.from({length:122},(_,i)=>Date.UTC(2026,0,i+1));
const row=(from,index,end=from+DAY)=>({period_start:from,period_end:end,value:(index%9)**2+15,evidence:'e'+index});

test('same NYSE sessions bridge exchange holidays, no interpolation or mixed-calendar lead',()=>{
  const continuous=dates.map((d,i)=>row(d,i));
  const sessions=continuous.filter(p=>nysePublicationDay(p.period_start));
  const same=exploreHistory([def('a','nyse'),def('b','nyse')],[sessions,sessions]);
  assert.equal(same.tests[0].n,sessions.length-1);
  assert.equal(same.tests[0].spearman,1);
  const mixed=exploreHistory([def('a','nyse'),def('b','daily')],[sessions,continuous]);
  assert.equal(mixed.tests.length,1);
  assert.ok(mixed.tests[0].n<same.tests[0].n);
  assert.equal(exploreHistory([def('a','market-unverified'),def('b','daily')],[sessions,continuous]).reason,'incompatible-frequency');
});

test('weekly and monthly retain periods and refuse gaps or incompatible frequencies',()=>{
  const months=Array.from({length:27},(_,i)=>row(Date.UTC(2024,i,1),i,Date.UTC(2024,i+1,1)));
  const mixed=exploreHistory([def('a','monthly','%'),def('b','monthly')],[months,months.filter((_,i)=>i!==10)]);
  assert.equal(mixed.tests[0].n,24);
  assert.equal(mixed.transformations[0],'percentage-point-change');
  assert.equal(mixed.tests[0].pearson,1);
  assert.equal('p' in mixed.tests[0],false);
  assert.equal(exploreHistory([def('a','weekly'),def('b','daily')],[[],[]]).reason,'incompatible-frequency');
});
