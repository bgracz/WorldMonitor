import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {collectOpen,openWatersCompatFrame,openWatersSubscription} from './ais.mjs';

const frame=JSON.parse(readFileSync(new URL('./fixtures/openwaters-v0-position.json',import.meta.url)));
const now=Date.parse('2026-08-20T15:22:00Z');

test('v0 uses lat/lon corner pairs and passes the key in the subscription',()=>{
  const subscription=openWatersSubscription('v0','test-token',[[25,55,27,58]]);
  assert.equal(subscription.APIKey,'test-token');
  assert.deepEqual(subscription.BoundingBoxes,[[[25,55],[27,58]]]);
  assert.ok(subscription.FilterMessageTypes.includes('PositionReport'));
});

test('Documented compatibility position has no redistributable provenance',()=>{
  assert.deepEqual(openWatersCompatFrame(frame,now),{unattributed:true});
  assert.deepEqual(openWatersCompatFrame(frame,now+600000),{});
  assert.deepEqual(openWatersCompatFrame({MessageType:'SubscriptionConfirmation'}),{ready:true});
  assert.deepEqual(openWatersCompatFrame({error:'Api Key Is Not Valid'}),{error:true});
  assert.equal(openWatersCompatFrame({...frame,MetaData:{...frame.MetaData,source:'digitraffic'}},now).point.mmsi,'227006760');
});

test('Missing v0 token stays offline and upstream errors are sanitized',async()=>{
  let constructed=false;
  class Socket extends EventTarget {
    readyState=1;
    constructor(url){
      super();
      constructed=true;
      assert.equal(String(url),'wss://ais.openwaters.io/v0/stream');
      queueMicrotask(()=>this.dispatchEvent(new Event('open')));
    }
    send(content){
      const params=JSON.parse(content);
      assert.equal(params.APIKey,'test-token');
      this.dispatchEvent(new MessageEvent('message',{data:'{"error":"untrusted response"}'}));
    }
    close(){this.readyState=3;}
  }
  await assert.rejects(collectOpen('',()=>assert.fail(),{mode:'v0',Socket}),/wymaga tokenu/);
  assert.equal(constructed,false);
  await assert.rejects(collectOpen('test-token',()=>assert.fail(),{mode:'v0',Socket}),{message:'AIS · Open Waters odrzucił subskrypcję'});
});
