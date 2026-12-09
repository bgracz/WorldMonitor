import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, openStore } from './store.mjs';

const now=Date.UTC(2026,11,9,10);
const item={title:'Breaking: an international event',url:'https://example.com/a',ts:now-600,cat:'geo'};
const filters={since:now-DAY,cat:[],search:'',mode:'list',limit:50,offset:0};
test('Syndicated headlines are deduplicated and invalid locations are omitted',()=>{
  const store=openStore(':memory:');
  try {
    assert.equal(store.record('a',{events:[item]},now),1);
    assert.equal(store.record('b',{events:[{...item,title:'BREAKING — an international event!',url:'https://example.org/b'}]},now),0);
    store.record('usgs',{events:[
      {...item,cat:'earthquake',id:'1',lat:0,lon:0,accuracy:'Epicentrum USGS',high:true},
      {...item,cat:'earthquake',id:'2',lat:500,lon:0,accuracy:'Invalid'},
      {...item,cat:'earthquake',id:'3',lat:10,lon:15},
      {...item,title:'bad',url:'javascript:alert(1)'},
    ]},now);
    assert.equal(store.events(filters).length,4);
    assert.equal(store.events({...filters,mode:'map'}).length,1);
    assert.equal(store.dashboard(now).counts.high,1);
  } finally {store.close();}
});
test('Retention removes details first and keeps daily counts until their own cutoff',()=>{
  const store=openStore(':memory:');
  try {
    store.record('a',{events:[item]},now);
    store.maintain(now+31*DAY);
    assert.equal(store.events(filters).length,0);
    assert.equal(store.dashboard(now+31*DAY).daily[0].n,1);
    store.maintain(now+366*DAY);
    assert.deepEqual(store.dashboard(now+366*DAY).daily,[]);
  } finally {store.close();}
});
test('Updates moving a natural event across days preserve totals and new priority',()=>{
  const store=openStore(':memory:');
  try {
    const event={...item,id:'1',cat:'fire',lat:10,lon:10,accuracy:'Wg NASA'};
    store.record('eonet',{events:[{...event,ts:now-DAY-1}]},now);
    store.record('eonet',{events:[{...event,high:true}]},now);
    store.maintain(now);
    assert.equal(store.dashboard(now).counts.high,1);
    assert.equal(store.dashboard(now).daily.reduce((total,row)=>total+row.n,0),1);
  } finally {store.close();}
});
test('Source failure keeps the last successful read and counts',()=>{
  const store=openStore(':memory:');
  try {
    store.report('a',now,now+1,12,null);
    store.report('a',now+1,now+2,0,'HTTP 503');
    assert.equal(store.status('a').count,12);
    assert.equal(store.status('a').last,now);
    assert.equal(store.status('a').failures,1);
  } finally {store.close();}
});
