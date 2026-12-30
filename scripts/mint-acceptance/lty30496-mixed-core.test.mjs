import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {addresses,plan,AMOUNT,TOTAL,batchId,legacyBatchId,callFor,fresh,validate,INTERVAL,dueAt} from './lty30496-mixed-core.mjs';
import {encodeJournal,decodeJournal} from './lty30496-mixed-store.mjs';
test('all 30496 recipients preserved, old prefix 742 batches and new suffix 116 batches',()=>{
 assert.equal(addresses.length,30496);assert.equal(new Set(addresses).size,30496);assert.equal(plan.length,858);
 assert.ok(plan.slice(0,742).every(x=>x.length===10));assert.ok(plan.slice(742,-1).every(x=>x.length===200));
 assert.equal(plan[857].length,76);assert.deepEqual(plan.flat(),addresses);assert.equal(INTERVAL,1200);assert.equal(AMOUNT,10n**18n);assert.equal(TOTAL,30496n*AMOUNT);
 assert.equal(new Set(plan.map((_,i)=>batchId(i))).size,858);assert.equal(batchId(741),legacyBatchId(741));assert.notEqual(batchId(742),legacyBatchId(742));
 assert.ok(callFor({kind:'send',batch:742}).data.startsWith('0x'));assert.throws(()=>callFor({kind:'send',batch:858}));
});
test('checkpoint binds campaign and rejects invalid budget',()=>{
 const j=fresh(); assert.throws(()=>validate(j));
 assert.throws(()=>validate({...j,gasBudget:'0'}));
 assert.throws(()=>validate({...j,id:'0x0'}));
});
test('the next batch waits twenty minutes after verification of the previous batch',()=>{
 const j={entries:[{kind:'send',settled:true,success:true,confirmedAt:1000,verifiedAt:1006}]};
 assert.equal(dueAt(j),2206);
});

import {encodeAbiParameters,encodeEventTopics} from 'viem';
import {ACCOUNT,TOKEN,DISTRIBUTOR,artifact,deliveries,next} from './lty30496-mixed-core.mjs';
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
 assert.equal(booked.length,10);
 assert.equal(booked[5].received,observedAmount.toString());
 assert.deepEqual(next({entries:[{kind:'send',batch,settled:true,success:true}]},30486n*AMOUNT),{kind:'send',batch:1});
});
test('future batches can have multiple verified 3% taxes but reject unsupported shortfalls and broken token records',()=>{
 const batch=857,entry={kind:'send',batch,hash:'0x'+'1'.repeat(64)};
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
 const runner=await import('./lty30496-mixed-run.mjs');
 assert.equal(typeof runner.main,'function');
 assert.equal(runner.executionAllowed({}),false);
});
test('journal persist succeeds before synthetic broadcast and failed persist prevents broadcast',async()=>{
 const {persistThenBroadcast}=await import('./lty30496-mixed-core.mjs');
 const entry={}, journal={entries:[entry]},raw='0x1234',order=[];
 const hash=await persistThenBroadcast({journal,entry,raw,save:async j=>{
  assert.equal(j,journal);assert.match(entry.hash,/^0x[0-9a-f]{64}$/);order.push('save');
 },broadcast:async v=>{assert.equal(v,raw);order.push('broadcast');return entry.hash;}});
 assert.equal(hash,entry.hash);
 assert.deepEqual(order,['save','broadcast']);
 await assert.rejects(persistThenBroadcast({journal,entry,raw,save:async()=>{throw new Error('write failed');},broadcast:async()=>assert.fail('broadcast must not run')}),/write failed/);
});

test('new 200 recipient batch verifies all 200 transfers and refuses invalid data',()=>{
 const batch=742,entry={kind:'send',batch};const logs=fixture(batch,(_a,i)=>i===199?observedAmount:AMOUNT);
 assert.equal(deliveries(entry,logs).length,200);
 assert.throws(()=>deliveries(entry,logs.slice(0,-1)));
});

test('compressed progress cannot silently disagree with its journal',()=>{
 const parsed=JSON.parse(encodeJournal(fresh()));
 parsed.recipients=10;
 assert.throws(()=>decodeJournal(JSON.stringify(parsed)),/进度汇总/);
});
