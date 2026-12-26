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
const observedAmount=97n*10n**16n;
const observedTax=AMOUNT-observedAmount;
const transferAbi=[{type:'event',name:'Transfer',inputs:[
 {name:'from',type:'address',indexed:true},{name:'to',type:'address',indexed:true},{name:'value',type:'uint256',indexed:false}]}];
const transfer=(to,value,from=ACCOUNT)=>({address:TOKEN,topics:encodeEventTopics({abi:transferAbi,eventName:'Transfer',args:{from,to}}),data:encodeAbiParameters([{type:'uint256'}],[value])});
const event=(eventName,args)=>{
 const abi=artifact.abi.find(x=>x.type==='event'&&x.name===eventName);
 const fields=abi.inputs.filter(x=>!x.indexed);
 return {address:DISTRIBUTOR,topics:encodeEventTopics({abi:[abi],eventName,args}),data:encodeAbiParameters(fields,fields.map(x=>args[x.name]))};
};
const fixture=(batch,net)=>{
 const recipients=plan[batch];
 const args={sender:ACCOUNT,token:TOKEN,batchId:batchId(batch)};
 return [...recipients.flatMap((recipient,i)=>{
  const received=net(recipient,i);
  return [...(received<AMOUNT?[transfer(TOKEN,AMOUNT-received)]:[]),transfer(recipient,received),event('Delivered',{...args,recipient,requested:AMOUNT,received})];
 }),event('BatchCompleted',{...args,count:BigInt(recipients.length),total:BigInt(recipients.length)*AMOUNT})];
};
for(const [batch,recipient,hash] of [
 [14,'0x238a358808379702088667322f80ac48bad5e6c4','0xcfff5b9dc4a788fd25c0a00b375f78fc1ac0a3144ed33fe89a999a480a5ee746'],
 [17,'0x28e2ea090877bf75740558f6bfb36a5ffee9e9df','0x5302bcea3938d7945a4ce58b10eda8d5e1a28a20d1e1642834f9d39688d90be9'],
]){
 test('batch '+(batch+1)+' books verified 3% tax and resumes from the next batch',()=>{
  const entry={kind:'send',batch,hash};
  assert.ok(plan[batch].includes(recipient));
  const booked=deliveries(entry,fixture(batch,addr=>addr===recipient?observedAmount:AMOUNT));
  assert.equal(booked.length,200);
  assert.deepEqual(booked.filter(x=>x.received!==AMOUNT.toString()).map(x=>[x.address.toLowerCase(),x.received]),[[recipient,observedAmount.toString()]]);
  const entries=Array.from({length:batch+1},(_,i)=>({kind:'send',batch:i,settled:true,success:true}));
  assert.deepEqual(next({entries},(20092n-BigInt(batch+1)*200n)*AMOUNT),{kind:'send',batch:batch+1});
 });
}
test('future batches can have multiple verified 3% taxes but reject unsupported shortfalls and broken token records',()=>{
 const batch=20,entry={kind:'send',batch,hash:'0x'+'1'.repeat(64)};
 const taxed=(_a,i)=>i<2?observedAmount:AMOUNT;
 const logs=fixture(batch,taxed);
 assert.equal(deliveries(entry,logs).filter(x=>x.received===observedAmount.toString()).length,2);
 assert.throws(()=>deliveries(entry,fixture(batch,(_a,i)=>i===0?0n:AMOUNT)));
 assert.throws(()=>deliveries(entry,fixture(batch,(_a,i)=>i===0?AMOUNT-2n*observedTax:AMOUNT)));
 assert.throws(()=>deliveries(entry,logs.slice(1)));
 const invalid=logs.slice();invalid[1]=transfer(plan[batch][0],AMOUNT,plan[batch][1]);
 assert.throws(()=>deliveries(entry,invalid));
});

test('the actual workflow entry module loads with the bookkeeping and broadcast exports',async()=>{
 const runner=await import('./lty20092-run.mjs');
 assert.equal(typeof runner.main,'function');
 assert.equal(runner.executionAllowed({}),false);
});
test('journal persist succeeds before synthetic broadcast and failed persist prevents broadcast',async()=>{
 const {persistThenBroadcast}=await import('./lty20092-core.mjs');
 const entry={}, journal={entries:[entry]},raw='0x1234',order=[];
 const hash=await persistThenBroadcast({journal,entry,raw,save:async j=>{
  assert.equal(j,journal);assert.match(entry.hash,/^0x[0-9a-f]{64}$/);order.push('save');
 },broadcast:async v=>{assert.equal(v,raw);order.push('broadcast');return entry.hash;}});
 assert.equal(hash,entry.hash);
 assert.deepEqual(order,['save','broadcast']);
 await assert.rejects(persistThenBroadcast({journal,entry,raw,save:async()=>{throw new Error('write failed');},broadcast:async()=>assert.fail('broadcast must not run')}),/write failed/);
});
