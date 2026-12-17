import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadNavigationWarnings,parseNgaMemo,warningCoverage} from './navigation-warnings.mjs';
import {transitRoutes} from './supply-bottlenecks.mjs';
import {openStore} from './store.mjs';

const memo=readFileSync(new URL('./fixtures/nga-memo-pac-excerpt.txt',import.meta.url),'utf8');
const now=Date.parse('2026-12-17T06:00:00Z');
const config=['PAC','P','HYDROPAC'];
const unchanged=s=>s;

test('Saved official memo supplies a publication date and an unambiguous point near Hormuz',()=>{
  const parsed=parseNgaMemo(memo,config,now);
  assert.equal(parsed.asOf,Date.parse('2026-12-16T19:05:00Z'));
  assert.equal(parsed.notices[0].msgNumber,'3692');
  assert.equal(parsed.notices[0].issueDate,'140428Z DEC 2026');
  assert.ok(parseNgaMemo(memo.replace('3692/26.','3692/26'),config,now).notices.length);
  assert.ok(parseNgaMemo(memo.replace('3692/26.','3692/26(GEN).'),config,now).notices.length);
  assert.throws(()=>parseNgaMemo('<!doctype html>',config,now),/niepełny/);
  assert.throws(()=>parseNgaMemo(memo,config,now+5*86400000),/brak aktualnego/);
});

test('Failed JSON and a missing memo retain the last verified batch in SQLite',async()=>{
  const fail=Error('HTTP 503');
  const json={'broadcast-warn':[{
    navArea:'P',msgYear:2026,msgNumber:3692,issueDate:'140428Z DEC 2026',status:'A',
    text:'STRAIT OF HORMUZ. 26-20.20N 056-30.90E.'
  }]};
  const store=openStore(':memory:');
  try{
    const good=await loadNavigationWarnings(()=>async()=>json,unchanged,now);
    store.record('nga-navigation',good,now);
    assert.equal(store.db.prepare("SELECT count(*) n FROM snapshots WHERE layer='navigation-warnings'").get().n,0);
    assert.equal(store.layerStats(now).find(x=>x.id==='navigation-warnings').n,1);
    const value=(url)=>async()=>{
      if(url.includes('broadcast-warn')||url.includes('DailyMemARC'))throw fail;
      return memo;
    };
    await assert.rejects(loadNavigationWarnings(value,unchanged,now),{message:'HTTP 503'});
    const coverage=warningCoverage(transitRoutes,store.snapshots('navigation-warnings'),{error:fail.message},store.ngaBatch(),now);
    assert.equal(coverage.stale,true);
    assert.equal(coverage.routes.chokepoint6.length,1);
    assert.deepEqual(coverage.routes.chokepoint1,[]);
    const later=now+3600000;
    store.record('nga-navigation',await loadNavigationWarnings(()=>async()=>({'broadcast-warn':[]}),unchanged,later),later);
    assert.equal(store.snapshots('navigation-warnings').length,0);
    assert.equal(store.ngaBatch().asOf,later);
  } finally {store.close();}
});

test('Unknown data, no point and known-empty proximity remain distinct',()=>{
  const row={title:'NGA · test',ts:now,lat:null,lon:null};
  assert.equal(warningCoverage(transitRoutes,[row],null,null,now).routes.chokepoint1,null);
  assert.deepEqual(warningCoverage(transitRoutes,[row],{last:now},null,now).routes.chokepoint1,[]);
});
