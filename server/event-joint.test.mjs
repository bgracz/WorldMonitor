import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY} from './statistics/policy.mjs';
import {eventJointVersion,studyJointEvent} from './statistics/event-study.mjs';
import {fSurvival} from './statistics/calibrated-discovery.mjs';

const origin=20_000*DAY;
const at=origin+338*DAY+12*60*60*1000;
const asOf=origin+347*DAY;

function fixture(effect=.3){
  let seed=0x187ef213, bench=100, asset=70;
  const noise=()=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return ((seed>>>0)/2**32-.5)*.02;
  };
  const market=[],own=[];
  for(let i=0;i<347;i++){
    const marketMove=noise()+(i===339?.1:0);
    bench*=Math.exp(marketMove);
    asset*=Math.exp(1.4*marketMove+noise()+(i===339?effect:0));
    const period_start=origin+i*DAY,period_end=period_start+DAY;
    const row={period_start,period_end,indexed_at:period_end};
    market.push({...row,value:bench,evidence:'market:'+i});
    own.push({...row,value:asset,evidence:'asset:'+i});
  }
  return {event:{at,available:at+10,precision:'exact',evidence:'announcement'},
    overlaps:[],train:[own,market],outcome:[own,market],asOf};
}

test('joint maxima give one attainable rank from identical blocks and retain evidence, with no formal status',()=>{
  const input=fixture(), value=studyJointEvent(input);
  assert.equal(value.version,eventJointVersion);
  assert.equal(value.status,'OBSERVED');
  assert.equal(value.placebo.count,48);
  assert.equal(value.placebo.diagnosticRank,1/49);
  assert.deepEqual(value.windows.map(w=>w.horizon),[1,3,5]);
  assert.ok(value.windows.every(w=>w.diagnosticRank>=value.placebo.diagnosticRank));
  assert.ok(value.modelDiagnostic.p<1e-10);
  assert.ok(value.proof.includes('announcement'));
  assert.ok(value.proof.includes('asset:338'));
  assert.ok(!value.proof.includes('asset:344'));
});

test('common benchmark movement is not mistaken for an instrument-specific effect',()=>{
  const value=studyJointEvent(fixture(0));
  assert.equal(value.status,'OBSERVED');
  assert.ok(value.windows[0].targetChange>.13);
  assert.ok(Math.abs(value.windows[0].effect)<.02);
  assert.ok(value.modelDiagnostic.p>.05);
});

test('regression guards cover overlaps, cutoff, timestamp revisions and minimum complete placebos',()=>{
  const input=fixture();
  const valid=studyJointEvent(input);
  const oldEvent=valid.placebo.from+DAY;
  assert.equal(studyJointEvent({...input,overlaps:[oldEvent]}).placebo.count,47);
  assert.equal(studyJointEvent({...input,overlaps:[valid.start]}).status,'INCONCLUSIVE');
  const crowded=Array.from({length:25},(_,i)=>valid.placebo.from+(5*i+2)*DAY);
  assert.equal(studyJointEvent({...input,overlaps:crowded}).status,'INCONCLUSIVE');
  const delayed={...input.outcome[0][339],indexed_at:asOf+10};
  assert.equal(studyJointEvent({...input,outcome:[[...input.outcome[0],delayed],input.outcome[1]]}).placebo.diagnosticRank,1/49);
  assert.equal(studyJointEvent({...input,outcome:[[...input.outcome[0],{...delayed,indexed_at:asOf}],input.outcome[1]]}).status,'INVALIDATED');
  assert.equal(studyJointEvent({...input,asOf:valid.start+DAY}).status,'VALIDATION_PENDING');
  assert.equal(studyJointEvent({...input,train:[input.train[0].slice(100),input.train[1]]}).status,'INSUFFICIENT_HISTORY');
});

test('F survival probabilities, including small tails, match scipy.stats.f.sf',()=>{
  const expected=[[.01,.9986134150458521],[4,.011731753144938897],[17,4.8566318990695123e-08],
    [200,1.5160999601954156e-30],[100_000,1.2292107483986048e-107]];
  for(const [x,p] of expected)assert.ok(Math.abs(fSurvival(x,3,58)/p-1)<1e-12);
  assert.equal(fSurvival(-1,3,58),null);
});
