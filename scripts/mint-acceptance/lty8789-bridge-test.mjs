import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,validate,batchId,plan,callFor,AMOUNT,ID,next} from './lty8789-bridge-core.mjs';
import {readFileSync} from 'node:fs';
import {compact,hydrate} from './lty8789-bridge-store.mjs';
import {verifyBlackholeBridge} from './lty8789-bridge-gate.mjs';
const prefix=JSON.parse(readFileSync(new URL('./data/lty8789/previous.json',import.meta.url)));// prior completed unrelated campaign retained only for template test
test('same 8789 roster plan, exact 26 remaining batches, original campaign ID',()=>{
 assert.equal(ID,'0x8c7d113b15f59e38afadf35699290396802d9d9afc79c8b8550849f18adf5f05');
 assert.equal(plan.slice(18).flat().length,5189);assert.equal(plan.length,44);assert.equal(AMOUNT,10n**18n);assert.equal(new Set(plan.map((_,i)=>batchId(i))).size,44);
});
const make=()=>{
 const j=fresh();j.baseNonce=4371;j.gasBudget='37000000000000000';
 const mk=(e,nonce,time,hash)=>({...e,settled:true,success:true,hash,confirmedAt:time,verifiedAt:time,feeWei:'100000000000000',transaction:{...callFor(e),chainId:56,type:'legacy',nonce,gas:'1000000',gasPrice:'60000000'}});
 j.entries.push(mk({kind:'approve',amount:String(8789n*AMOUNT)},4371,1798828683,'0x'+'1'.repeat(64)));
 for(let i=0;i<18;i++)j.entries.push(mk({kind:'send',batch:i},4372+i,1798829883+i*1200,i===17?'0xdf10444d68f76ed12740bcb148db96c82e1dbe050ead83b993194ac6047efaa9':'0x'+String(i+2).padStart(64,'0')));
 return {j,mk};
};
test('uninterrupted prefix stays valid; only fixed verified bridge allows next nonce4401',()=>{
 const {j,mk}=make();validate(j);assert.equal(next(j,5189n*AMOUNT).batch,18);
 const nextEntry=mk({kind:'send',batch:18},4401,1798829883+18*1200,'0x'+'2'.repeat(64));j.entries.push(nextEntry);assert.throws(()=>validate(j));
 j.bridge={first:4390,last:4400,run:53276921344,ledgerSha:'a'.repeat(40)};validate(j);validate(hydrate(compact(j)));
 j.bridge.last=4401;assert.throws(()=>validate(j));j.bridge.last=4400;nextEntry.transaction.nonce=4402;assert.throws(()=>validate(j));
});
test('unfinished blackhole run is rejected before receipt reads',async()=>{
 await assert.rejects(verifyBlackholeBridge(async(_m,p)=>p.includes('/actions/')?{id:53276921344,status:'in_progress'}:{encoding:'base64'},[]),/尚未完整结算/);
});
