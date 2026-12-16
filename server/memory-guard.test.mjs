import test from 'node:test';
import assert from 'node:assert/strict';
import {MiB,guardDecision,makeResourceGuard,thresholds} from './knowledge/resources.mjs';

const sample={disk:{total:600*MiB,free:4000*MiB},available:470*MiB,memoryMax:512*MiB,
  memoryCurrent:430*MiB,memoryHigh:448*MiB,load:.2,cores:1,cpu:10,
  memoryStat:{anon:213*MiB,inactive_file:74*MiB,file:190*MiB,shmem:0,file_dirty:0,file_writeback:0},
  memoryPsi:{some:0,full:0},memoryEvents:{high:400,max:0,oom:0,oom_kill:0}};

test('clean cache restricts history, dirty cache and a larger working set reduce batches',()=>{
  const clean=guardDecision(sample);
  assert.equal(clean.pause,false);
  assert.equal(clean.backfill,false);
  assert.equal(clean.memory.stage,2);
  assert.equal(clean.memory.working,393*MiB);
  const dirty=guardDecision({...sample,memoryStat:{...sample.memoryStat,anon:280*MiB,file_dirty:74*MiB}});
  assert.equal(dirty.memory.stage,3);
  assert.equal(dirty.batchScale,.5);
  assert.equal(guardDecision({...sample,memoryCurrent:484*MiB}).batchScale,.25);
});
test('real cgroup pressure, low VPS headroom, kernel fallback and disk stop',()=>{
  assert.equal(guardDecision({...sample,memoryPsi:{some:3,full:1}}).pause,true);
  assert.equal(guardDecision({...sample,available:135*MiB}).memory.stage,5);
  assert.equal(guardDecision({...sample,available:180*MiB,hostMemoryPsi:{some:20,full:10}}).memory.stage,2);
  assert.equal(guardDecision({...sample,available:90*MiB}).memory.stage,6);
  assert.equal(guardDecision({...sample,memoryCurrent:499*MiB}).memory.stage,6);
  assert.equal(guardDecision({...sample,memoryPsi:null}).pause,false);
  assert.equal(guardDecision({...sample,memoryPsi:null,memoryCurrent:465*MiB}).pause,true);
  assert.equal(guardDecision({...sample,memoryStat:null}).pause,true);
  assert.equal(guardDecision({...sample,disk:{...sample.disk,total:thresholds.stop}}).resource,'rezerwa-zapisu');
});
test('counter deltas, recovery after stable samples, restart and gaps',()=>{
  const check=makeResourceGuard();
  assert.equal(check(sample,0).pause,false);
  const high={...sample,memoryEvents:{...sample.memoryEvents,high:402}};
  assert.equal(check(high,1000).memory.stage,3);
  const max={...high,memoryEvents:{...high.memoryEvents,max:1}};
  assert.equal(check(max,5000).memory.stage,6);
  assert.equal(check(max,20000).memory.pauseMs,15000);
  assert.equal(check(max,35000).memory.recovering,true);
  assert.equal(check(max,50000).pause,true);
  const resumed=check(max,65000);
  assert.equal(resumed.pause,false);
  assert.equal(resumed.memory.lastResume,65000);
  assert.equal(makeResourceGuard()(max,66000).pause,false);
  assert.equal(check({...max,available:90*MiB},70000).pause,true);
  assert.equal(check(max,85000).pause,true);
  assert.equal(check(max,130000).pause,true);
});

test('local PSI can pause or slow independently of global host pressure',()=>{
  const local={service:{memory:{some:.2,full:.1}},container:{memory:{some:2,full:1}},host:{memory:{some:20,full:10}}};
  assert.equal(guardDecision({...sample,available:180*MiB,psi:local}).pause,true);
  assert.equal(guardDecision({...sample,available:510*MiB,psi:local}).pause,false);
  const io={...local,service:{...local.service,io:{some:4,full:2}}};
  assert.equal(guardDecision({...sample,psi:io}).backfill,false);
  assert.equal(guardDecision({...sample,psi:io}).pause,false);
});
