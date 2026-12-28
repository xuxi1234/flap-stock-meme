import assert from 'node:assert/strict';
import test from 'node:test';
import {checkPredecessor, limit, PRIOR_ID} from './lty3624-gate.mjs';
const fixture=()=>({id:PRIOR_ID,active:false,account:'0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa',token:'0xe6013abc2afedfa1846af1efe3ee4dbe63047777',sourceSha:'a7927c020835dde45199178e0fe935cc4abefe33d1847b30f7320cf58c909ca5',entries:[{kind:'approve',settled:true,success:true,feeWei:'14461146540000000',hash:'0x'+'a'.repeat(64),transaction:{nonce:3305}},...Array.from({length:91},(_,batch)=>({kind:'send',batch,settled:true,success:true,feeWei:'0',hash:batch===90?'0xcdf32f98c48a3b102fd7d40ab3aeebcf5fa86debfe7be1c671254c0fe933d9f5':'0x'+String(batch+1).padStart(64,'0'),transaction:{nonce:3306+batch},verifiedAt:1000+batch*120}))]});
test('only the exact fully closed 91-batch predecessor can permit initial execution',()=>{
 const p=fixture(); const {tail,priorFees}=checkPredecessor(p); assert.equal(tail.batch,90); assert.equal(priorFees,14461146540000000n);assert.equal(tail.transaction.nonce,3396);
 for (const edit of [x=>x.active=true,x=>x.entries.at(-1).settled=false,x=>x.entries.at(-1).success=false,x=>x.entries.at(-1).batch=89,x=>x.entries.at(-1).transaction.nonce=0,x=>x.entries.pop(),x=>x.sourceSha='x']){
  const q=fixture();edit(q);assert.throws(()=>checkPredecessor(q));
 }
});
test('do not allow the new 0.04 BNB cap to exceed the four-round envelope',()=>{
 assert.equal(limit('0.04',14461146540000000n),40000000000000000n);
 assert.throws(()=>limit('0.06341870',14461146540000000n));assert.throws(()=>limit('0.04',19000000000000000n));
});
