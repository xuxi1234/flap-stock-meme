import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPredecessor, checkBudget} from './lty2319-gate.mjs';
const tail='0x53b31027b2f09ced0b621efbcd2829738e7886f011e08acf1dc1f7540b0922cb';
const fee='136581294900000000';
const fixture=()=>({id:'0xf0a5e97831fd910c9d2b60bb7fb03ce22ead05ecaefffedfd2aeca1a6b37bde7',active:false,entries:[{kind:'approve',settled:true,success:true,feeWei:fee},...Array.from({length:844},(_,batch)=>({kind:'send',batch,settled:true,success:true,feeWei:'0',...(batch===843?{hash:tail}:{})}))]});
test('require exact predecessor closeout and immutable fees',()=>{
 const p=fixture(); assert.equal(checkPredecessor(p),136581294900000000n);
 for (const edit of [x=>x.active=true,x=>x.entries.at(-1).settled=false,x=>x.entries.at(-1).batch=842,x=>x.entries[0].feeWei='0',x=>x.entries.at(-1).hash='0x0',x=>x.entries.pop()]){const a=fixture();edit(a);assert.throws(()=>checkPredecessor(a));}
});
test('hard cap is checked before any spend and cannot exceed combined budget',()=>{
 assert.equal(checkBudget('0.06341870'),63418700000000000n);
 assert.throws(()=>checkBudget('0.06341871'));
 assert.throws(()=>checkBudget('0.2'));
 assert.throws(()=>checkBudget(''));
});
