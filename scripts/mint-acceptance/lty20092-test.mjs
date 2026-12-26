import assert from 'node:assert/strict';
import test from 'node:test';
import {addresses,plan,AMOUNT,TOTAL,batchId,callFor,fresh,validate,INTERVAL,dueAt} from './lty20092-core.mjs';
import {compact,hydrate} from './lty20092-store.mjs';
test('immutable campaign, 20092 distinct addresses, 101 batches, exact 1 token',()=>{
 assert.equal(addresses.length,20092); assert.equal(new Set(addresses).size,20092); assert.equal(plan.length,101);
 assert.ok(plan.slice(0,100).every(x=>x.length===200));
 assert.equal(plan[100].length,92); assert.equal(INTERVAL,120);assert.equal(AMOUNT,10n**18n);assert.equal(TOTAL,20092n*AMOUNT);
 assert.equal(new Set(plan.map((_,i)=>batchId(i))).size,101);
 assert.ok(callFor({kind:'send',batch:0}).data.startsWith('0x'));
 assert.throws(()=>callFor({kind:'send',batch:101}));
});
test('checkpoint binds campaign and rejects invalid budget',()=>{
 const j=fresh(); validate(hydrate(compact(j)));
 assert.throws(()=>validate({...j,gasBudget:'0'}));
 assert.throws(()=>validate({...j,id:'0x0'}));
});
test('the next batch waits two minutes after verification of the previous batch',()=>{
 const j={entries:[{kind:'send',settled:true,success:true,confirmedAt:1000,verifiedAt:1006}]};
 assert.equal(dueAt(j),1126);
});
