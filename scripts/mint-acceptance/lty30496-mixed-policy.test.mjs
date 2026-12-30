import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan,covered,intervalFor,CUTOVER,assertFrozenPrefix,estimateFuel} from './lty30496-mixed-policy.mjs';
const addresses=Array.from({length:30496},(_,i)=>String(i));
const plan=buildPlan(addresses);
test('mixed partition preserves all original 7,420 addresses and sends only the ordered suffix',()=>{
 assert.equal(CUTOVER,742);assert.equal(plan.length,858);
 assert.deepEqual(plan.slice(0,742).flat(),addresses.slice(0,7420));
 assert.ok(plan.slice(0,742).every(p=>p.length===10));
 assert.ok(plan.slice(742,-1).every(p=>p.length===200));assert.equal(plan.at(-1).length,76);
 assert.deepEqual(plan.flat(),addresses);assert.equal(new Set(plan.flat()).size,30496);
});
test('counts and spacing at the transition',()=>{
 assert.equal(covered(plan,742),7420);assert.equal(covered(plan,743),7620);assert.equal(covered(plan,858),30496);
 assert.equal(intervalFor(741),180);assert.equal(intervalFor(742),1200);assert.equal(intervalFor(743),1200);
});
test('fuel reserve uses new batch size and never extends budget',()=>{assert.equal(estimateFuel(116,50000000n),93966000000000000n);assert.equal(estimateFuel(0,50000000n),0n);});
