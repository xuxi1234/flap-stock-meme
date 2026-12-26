import assert from 'node:assert/strict';
import test from 'node:test';
import {addresses,plan,AMOUNT,TOTAL,batchId,callFor,fresh,validate,INTERVAL,dueAt} from './lty625-core.mjs';
import {compact,hydrate} from './lty625-store.mjs';
test('immutable campaign, 625 distinct addresses, 4 batches, exact 1 token',()=>{
 assert.equal(addresses.length,625); assert.equal(new Set(addresses).size,625); assert.equal(plan.length,4);
 assert.ok(plan.slice(0,3).every(x=>x.length===200));
 assert.equal(plan[3].length,25); assert.equal(INTERVAL,120);assert.equal(AMOUNT,10n**18n);assert.equal(TOTAL,625n*AMOUNT);
 assert.equal(new Set(plan.map((_,i)=>batchId(i))).size,4);
 assert.ok(callFor({kind:'send',batch:0}).data.startsWith('0x'));
 assert.throws(()=>callFor({kind:'send',batch:4}));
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
import {ACCOUNT,TOKEN,DISTRIBUTOR,artifact,deliveries,next} from './lty625-core.mjs';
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
test('known three-percent tax is checked against actual transfers, then advances safely',()=>{
 const batch=0,recipient=plan[batch][5],entry={kind:'send',batch};
 const booked=deliveries(entry,fixture(batch,a=>a===recipient?observedAmount:AMOUNT));
 assert.equal(booked.length,200);
 assert.equal(booked[5].received,observedAmount.toString());
 assert.deepEqual(next({entries:[{kind:'send',batch,settled:true,success:true}]},425n*AMOUNT),{kind:'send',batch:1});
});
test('future batches can have multiple verified 3% taxes but reject unsupported shortfalls and broken token records',()=>{
 const batch=3,entry={kind:'send',batch,hash:'0x'+'1'.repeat(64)};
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
 const runner=await import('./lty625-run.mjs');
 assert.equal(typeof runner.main,'function');
 assert.equal(runner.executionAllowed({}),false);
});
test('journal persist succeeds before synthetic broadcast and failed persist prevents broadcast',async()=>{
 const {persistThenBroadcast}=await import('./lty625-core.mjs');
 const entry={}, journal={entries:[entry]},raw='0x1234',order=[];
 const hash=await persistThenBroadcast({journal,entry,raw,save:async j=>{
  assert.equal(j,journal);assert.match(entry.hash,/^0x[0-9a-f]{64}$/);order.push('save');
 },broadcast:async v=>{assert.equal(v,raw);order.push('broadcast');return entry.hash;}});
 assert.equal(hash,entry.hash);
 assert.deepEqual(order,['save','broadcast']);
 await assert.rejects(persistThenBroadcast({journal,entry,raw,save:async()=>{throw new Error('write failed');},broadcast:async()=>assert.fail('broadcast must not run')}),/write failed/);
});
