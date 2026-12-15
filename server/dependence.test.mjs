import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY} from './statistics/policy.mjs';
import {adjustFamily,assessPair,pearson,spearman} from './statistics/dependence.mjs';

const start=Date.UTC(2025,0,1), split=start+96*DAY, asOf=start+192*DAY;
function fixture(seed,transform=x=>x){
  let level=0;
  return Array.from({length:192},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    level+=seed/2**32-.5;
    const t=start+i*DAY;
    return {period_start:t,period_end:t+DAY,value:transform(level,i),indexed_at:t+DAY,evidence:'e'+i};
  });
}
function evaluate(x,y,more={}){
  return assessPair({train:[x,y],holdout:[x,y],frequency:'daily',split,asOf,...more});
}

test('Correlation matches reference values and handles ties and zero variance',()=>{
  // python statistics.correlation([1,2,3,7],[2,4,1,6]).
  assert.ok(Math.abs(pearson([1,2,3,7],[2,4,1,6])-.7287945631063639)<1e-12);
  assert.equal(pearson([1,1,1],[1,2,3]),null);
  assert.equal(spearman([1,1,3,4],[4,4,2,0]),-1);
  assert.ok(Math.abs(spearman([1,2,3,4],[4,1,3,2])+.4)<1e-12);
  const adjusted=adjustFamily([0,.01,undefined]);
  assert.equal(adjusted[0],0);
  assert.ok(Math.abs(adjusted[1]-.0275)<1e-12);
  assert.equal(adjusted[2],1);
});

test('Independent wandering levels do not validate and common drift is removed',()=>{
  const x=fixture(38009,(v,i)=>v+i*10),y=fixture(7901,(v,i)=>v+i*12);
  assert.ok(pearson(x.map(p=>p.value),y.map(p=>p.value))>.99);
  assert.equal(evaluate(x,y).status,'INCONCLUSIVE');
});

test('Positive, negative and exactly shifted relationships validate on separated histories',()=>{
  const x=fixture(38009);
  for(const sign of [-1,1]){
    const y=x.map((p,i)=>({...p,value:sign*(x[Math.max(0,i-1)].value)}));
    const result=evaluate(x,y);
    const match=result.tests.find(t=>t.method==='pearson'&&t.lag===1);
    assert.equal(match.status,'VALIDATED');
    assert.ok(Math.abs(match.discovery.r-sign)<1e-12);
    assert.ok(match.discovery.last<=split);
    assert.ok(match.validation.first>=split);
  }
});

test('Regime break, missing periods, incompatible frequency and future revisions cannot validate',()=>{
  const x=fixture(38009),y=x.map((p,i)=>({...p,value:i<96?p.value:-p.value}));
  assert.equal(evaluate(x,y).status,'INCONCLUSIVE');
  assert.equal(evaluate(x,x.filter((_,i)=>i%20!==0)).status,'INCONCLUSIVE');
  assert.equal(evaluate(x,x,{holdoutFrequency:'weekly'}).status,'INCOMPATIBLE');
  const late=x.map(p=>({...p,indexed_at:asOf+DAY}));
  assert.ok(evaluate(late,late).tests.every(t=>t.status==='INSUFFICIENT_HISTORY'));
  assert.equal(evaluate(x,[...x,x[0]]).status,'INVALIDATED');
});

test('Autocorrelated and zero-variance differences are not assigned inferential p-values',()=>{
  const trend=fixture(38009,(_,i)=>i*i),flat=fixture(7901,(_,i)=>i);
  assert.ok(evaluate(trend,trend).tests.every(t=>t.discovery.p==null));
  assert.ok(evaluate(flat,flat).tests.every(t=>t.discovery.p==null));
});
