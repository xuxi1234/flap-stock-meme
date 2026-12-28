import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetFor, requiredFuelWei} from './lty30496-funding.mjs';
test('cap and funding estimate are separate',()=>{
 assert.equal(budgetFor('0.15'),150000000000000000n);
 assert.throws(()=>budgetFor('0.151'));
 assert.equal(requiredFuelWei(610,50000000n),109806000000000000n);
 assert.equal(requiredFuelWei(610,70000000n),153728400000000000n);
 assert.equal(requiredFuelWei(0,50000000n),0n);
});
