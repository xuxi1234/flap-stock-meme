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

import {encodeAbiParameters,encodeEventTopics} from 'viem';
import {ACCOUNT,TOKEN,DISTRIBUTOR,artifact,deliveries,next} from './lty20092-core.mjs';
const observedHash='0xcfff5b9dc4a788fd25c0a00b375f78fc1ac0a3144ed33fe89a999a480a5ee746';
const taxedRecipient='0x238a358808379702088667322f80ac48bad5e6c4';
const observedAmount=97n*10n**16n;
const fixture=(batch,exception)=>{
 const recipients=plan[batch];
 const events=recipients.map((recipient,i)=>{
  const eventName='Delivered';
  const abi=artifact.abi.find(x=>x.type==='event'&&x.name===eventName);
  const args={sender:ACCOUNT,token:TOKEN,batchId:batchId(batch),recipient,requested:AMOUNT,received:exception(recipient,i)};
  return {address:DISTRIBUTOR,topics:encodeEventTopics({abi:[abi],eventName,args}),data:encodeAbiParameters(abi.inputs.filter(x=>!x.indexed),abi.inputs.filter(x=>!x.indexed).map(x=>args[x.name]))};
 });
 const eventName='BatchCompleted';
 const abi=artifact.abi.find(x=>x.type==='event'&&x.name===eventName);
 const args={sender:ACCOUNT,token:TOKEN,batchId:batchId(batch),count:BigInt(recipients.length),total:BigInt(recipients.length)*AMOUNT};
 return [...events,{address:DISTRIBUTOR,topics:encodeEventTopics({abi:[abi],eventName,args}),data:encodeAbiParameters(abi.inputs.filter(x=>!x.indexed),abi.inputs.filter(x=>!x.indexed).map(x=>args[x.name]))}];
};
test('confirmed batch 15 books the exact observed 0.97 transfer without allowing a resend',()=>{
 const batch=14, entry={kind:'send',batch,hash:observedHash};
 assert.ok(plan[batch].includes(taxedRecipient));
 const logs=fixture(batch,recipient=>recipient===taxedRecipient?observedAmount:AMOUNT);
 const booked=deliveries(entry,logs);
 assert.equal(booked.length,200);
 assert.deepEqual(booked.filter(x=>x.received!==AMOUNT.toString()).map(x=>[x.address.toLowerCase(),x.received]),[[taxedRecipient,observedAmount.toString()]]);
 const entries=Array.from({length:15},(_,i)=>({kind:'send',batch:i,settled:true,success:true}));
 assert.deepEqual(next({entries},(20092n-3000n)*AMOUNT),{kind:'send',batch:15});
 assert.throws(()=>deliveries({...entry,hash:'0x'+'1'.repeat(64)},logs));
 assert.throws(()=>deliveries(entry,fixture(batch,(recipient,i)=>i===0||recipient===taxedRecipient?observedAmount:AMOUNT)));
 assert.throws(()=>deliveries(entry,fixture(batch,recipient=>recipient===taxedRecipient?0n:AMOUNT)));
});
