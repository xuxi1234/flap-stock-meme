import assert from 'node:assert/strict';
import test from 'node:test';
import {checkPredecessor, limit, PRIOR_ID} from './lty4505-gate.mjs';
const fixture=()=>({id:PRIOR_ID,active:false,account:'0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa',token:'0xe6013abc2afedfa1846af1efe3ee4dbe63047777',sourceSha:'5ce2cee1fcf50468caa9775d5e1252d173d2a916e41e5a8cd61aef56cdeb3a84',entries:[{kind:'approve',settled:true,success:true,feeWei:'5000000000000000',hash:'0x'+'a'.repeat(64),transaction:{nonce:3257}},...Array.from({length:47},(_,batch)=>({kind:'send',batch,settled:true,success:true,feeWei:'0',hash:'0x'+String(batch+1).padStart(64,'0'),transaction:{nonce:3258+batch},verifiedAt:1000+batch*120}))]});
test('only the exact fully closed 47-batch predecessor can permit initial execution',()=>{
 const p=fixture(); const {tail,priorFees}=checkPredecessor(p); assert.equal(tail.batch,46); assert.equal(priorFees,5000000000000000n);assert.equal(tail.transaction.nonce,3304);
 for (const edit of [x=>x.active=true,x=>x.entries.at(-1).settled=false,x=>x.entries.at(-1).success=false,x=>x.entries.at(-1).batch=45,x=>x.entries.at(-1).transaction.nonce=0,x=>x.entries.pop(),x=>x.sourceSha='x']){
  const q=fixture();edit(q);assert.throws(()=>checkPredecessor(q));
 }
});
test('do not allow the new 0.05 BNB cap to exceed the three-round envelope',()=>{
 assert.equal(limit('0.05',5000000000000000n),50000000000000000n);
 assert.throws(()=>limit('0.06341870',5000000000000000n));assert.throws(()=>limit('0.05',14000000000000000n));
});
