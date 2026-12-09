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
    store.maintain(now+91*DAY);
    assert.equal(store.events(filters).length,0);
    assert.equal(store.dashboard(now+91*DAY).daily[0].n,1);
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

test('Search preserves original language and supports distinct publisher and country filters',()=>{
  const store=openStore(':memory:');
  try {
    const report={...item,title:'Ważna decyzja dla gospodarki',news:true,language:'pl',publisherCountry:'PL'};
    store.record('publisher-a',{events:[report]},now);
    store.record('publisher-b',{events:[{...report,title:'Ważna decyzja dla gospodarki!',publisherCountry:'DE'}]},now);
    assert.equal(store.events({...filters,search:'wazna gospod',publisher:'DE'})[0].sourceCount,2);
    assert.equal(store.events({...filters,country:'PL'}).length,0);
    assert.equal(store.events({...filters,source:'publisher-b'}).length,1);
    store.toggle('publisher-b',true);
    assert.equal(store.disabled().has('publisher-b'),true);
    store.toggle('publisher-b',false);
    assert.equal(store.disabled().has('publisher-b'),false);
  } finally {store.close();}
});

test('Map bounds, snapshot expiry and source counters use recorded data',()=>{
  const store=openStore(':memory:');
  try {
    store.record('alerts',{events:[{...item,id:'ab',lat:7,lon:179,accuracy:'Punkt źródłowy',country:'NZ'}],
      snapshots:[{layer:'temp',title:'Miasto testowe',value:25,lat:12,lon:15,ts:now,expires:1000}]},now);
    assert.equal(store.events({...filters,mode:'map',bbox:[160,0,-160,15]}).length,1);
    assert.equal(store.events({...filters,mode:'map',bbox:[-20,0,20,15]}).length,0);
    assert.equal(store.coverage(now).receivedHour,2);
    assert.equal(store.countryStats('NZ',now).counts.day,1);
    store.maintain(now+1500);
    assert.equal(store.snapshots('temp').length,0);
  } finally {store.close();}
});

test('Map density limits include multiple visible categories before filling with points from one category',()=>{
  const store=openStore(':memory:');
  try {
    const pt={...item,lat:50,lon:20,accuracy:'Punkt źródłowy'};
    store.record('quakes',{events:[1,2,3].map(id=>({...pt,id:String(id),ts:now-10*id,cat:'earthquake'}))},now);
    store.record('storms',{events:[{...pt,id:'storm-1',ts:now-500,cat:'storm'}]},now);
    assert.deepEqual(store.events({...filters,mode:'map',limit:2}).map(e=>e.cat),['earthquake','storm']);
  } finally {store.close();}
});
