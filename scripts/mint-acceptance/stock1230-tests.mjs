import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,decodeFunctionData} from 'viem';
import * as c from './stock1230-core.mjs';
import {executionAllowed,confirmedBlocks,waitConfirmedReceipts,main} from './stock1230-run.mjs';
import {compact,hydrate,openGitHubStore} from './stock1230-store.mjs';
import {limitedFetch} from './stock1222-backoff.mjs';
test('exact CSV: one file, 1,000 unique addresses, ten complete batches',()=>{
 assert.equal(c.addresses.length,1000);assert.equal(c.plan.length,10);assert.equal(c.plan[9].length,100);
 assert.equal(new Set(c.plan.flat()).size,1000);assert.equal(c.TOTAL,1000n*10n**18n);
 assert.ok(!c.addresses.includes(c.ACCOUNT));assert.deepEqual(c.plan.map(b=>b.length),Array(10).fill(100));
 assert.equal(new Set(c.plan.map((_,i)=>c.batchId(i))).size,10);
});
test('only manual main invocation can execute',()=>{
 const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'xuxi1234/flap-stock-meme',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',STOCK1230_CONFIRM:c.CONFIRM};
 assert.equal(executionAllowed(env),true);
 for(const event of ['push','schedule','pull_request'])assert.equal(executionAllowed({...env,GITHUB_EVENT_NAME:event}),false);
 assert.equal(executionAllowed({...env,STOCK1230_CONFIRM:''}),false);
 assert.equal(executionAllowed({...env,GITHUB_REF:'refs/heads/other'}),false);
});
test('60 seconds counted after observed confirmation',()=>{
 assert.equal(c.dueAt({entries:[{kind:'send',settled:true,success:true,confirmedAt:100,verifiedAt:120}]}),180);
});
const entry=()=>({kind:'send',batch:0,settled:false,transaction:{...c.callFor({kind:'send',batch:0}),nonce:7,chainId:56,type:'legacy',gas:'100000',gasPrice:'1000000000'}});
test('checkpoint round trip and rejection of altered nonce or batch',()=>{
 const j={...c.fresh(),baseNonce:7,entries:[entry()]};c.validate(j);assert.deepEqual(hydrate(compact(j)),j);
 assert.throws(()=>c.validate({...j,entries:[{...entry(),batch:1}]}));
 const e=entry();e.transaction.nonce=6;assert.throws(()=>c.validate({...j,entries:[e]}));
});
test('never broadcast if durable hash save fails; restart retains identical hash',async()=>{
 const j={...c.fresh(),baseNonce:7,entries:[entry()]};let sends=0;const raw='0x1234';
 await assert.rejects(c.persistThenBroadcast({journal:j,entry:j.entries[0],raw,save:async()=>{throw Error('unavailable')},broadcast:async()=>{sends++}}));assert.equal(sends,0);
 const hash=await c.persistThenBroadcast({journal:j,entry:j.entries[0],raw,save:async()=>{},broadcast:async()=>{sends++;return keccak256(raw)}});assert.equal(hash,keccak256(raw));assert.equal(sends,1);
 await assert.rejects(c.persistThenBroadcast({journal:j,entry:j.entries[0],raw:'0x5649',save:async()=>{},broadcast:async()=>{sends++}}));assert.equal(sends,1);
});
test('both RPCs must reach twelve confirmations',async()=>{
 let pauses=0;const clients=[0,1].map(()=>({getBlock:async()=>({hash:'0xabc',timestamp:100n}),getBlockNumber:async()=>pauses?111n:110n}));
 await confirmedBlocks(clients,{blockNumber:'0x64',blockHash:'0xabc'},{pause:async()=>pauses++,now:()=>0});assert.equal(pauses,1);
});
test('no state branch is written during read-only check',async()=>{
 const calls=[];const s=await openGitHubStore({api:async(method)=>{calls.push(method);return null},readOnly:true});await s.save(s.journal);assert.deepEqual(calls,['GET']);
});

test('only exact remaining allowance permits a send, never an unlimited approval',()=>{
 const j=c.fresh();
 assert.equal(c.next(j,0n).amount,c.TOTAL.toString());
 assert.equal(c.next(j,c.TOTAL).kind,'send');
 assert.equal(c.next(j,2n**256n-1n).kind,'reset');
 assert.throws(()=>c.callFor({kind:'approve',amount:(c.TOTAL+1n).toString()}));
});
test('end-of-list does not start a fresh campaign',()=>{
 const j={entries:c.plan.map((_,batch)=>({kind:'send',batch,settled:true,success:true}))};
 assert.equal(c.next(j,0n),null);
});
test('on-chain delivery evidence must match every expected recipient',()=>{
 assert.throws(()=>c.deliveries({kind:'send',batch:0},[]));
});

test('every batch calldata uses the pinned stock token and exactly 1 per recipient',()=>{
 for(let batch=0;batch<c.BATCHES;batch++){
  const call=c.callFor({kind:'send',batch});
  const decoded=decodeFunctionData({abi:c.artifact.abi,data:call.data});
  assert.equal(call.to,c.DISTRIBUTOR);assert.equal(call.value,'0');assert.equal(decoded.functionName,'distribute');
  assert.ok(c.equal(decoded.args[0],c.TOKEN));assert.equal(decoded.args[1],c.batchId(batch));
  assert.deepEqual(decoded.args[2].map(a=>a.toLowerCase()),c.plan[batch]);
  assert.deepEqual(decoded.args[3],c.plan[batch].map(()=>10n**18n));
 }
});
test('push event cannot invoke executable runner even with execute flag',async()=>{
 await assert.rejects(main({STOCK1230_EXECUTE:'true',GITHUB_EVENT_NAME:'push'}),/手动确认/);
});

test('HTTP and JSON-RPC 429 read responses back off; retry count is bounded',async()=>{
 let calls=0;const waits=[];
 const fetcher=async()=>{calls++;return new Response(JSON.stringify(calls<3?{error:{code:429}}:{result:'0x38'}),{status:calls===1?429:200});};
 const f=limitedFetch({fetcher,wait:async ms=>waits.push(ms),spacing:0,now:()=>100});
 const r=await f('https://example.invalid',{body:JSON.stringify({method:'eth_chainId'})});
 assert.equal((await r.json()).result,'0x38');assert.equal(calls,3);assert.ok(waits.includes(2000));assert.ok(waits.includes(4000));
 let failures=0;
 const bounded=limitedFetch({fetcher:async()=>{failures++;return new Response('{}',{status:429})},wait:async()=>{},spacing:0,attempts:4});
 assert.equal((await bounded('x',{body:'{"method":"eth_call"}'})).status,429);assert.equal(failures,4);
});
test('rate-limit helper never retries transaction broadcasting or payment/quota errors',async()=>{
 let calls=0;
 const f=limitedFetch({fetcher:async()=>{calls++;return new Response('{}',{status:429})},wait:async()=>{},spacing:0});
 await f('x',{body:'{"method":"eth_sendRawTransaction"}'});assert.equal(calls,1);
 const quota=limitedFetch({fetcher:async()=>{calls++;return new Response(JSON.stringify({error:{code:429,message:'monthly quota exhausted'}}))},wait:async()=>{},spacing:0});
 await quota('x',{body:'{"method":"eth_call"}'});assert.equal(calls,2);
});
test('RPC error diagnostics never include credential-bearing error messages',async()=>{
 const {guarded}=await import('./stock1230-run.mjs');
 const err=Object.assign(new Error('https://secret.invalid/private-key'),{code:429});
 await assert.rejects(guarded('付费RPC读取',async()=>{throw err}),e=>!e.message.includes('private-key')&&!e.message.includes('secret.invalid')&&e.message.includes('429'));
});

test('two independent public BSC endpoints require no paid RPC secret',async()=>{
 const {PUBLIC_RPCS}=await import('./stock1230-run.mjs');
 assert.equal(PUBLIC_RPCS.length,2);assert.notEqual(new URL(PUBLIC_RPCS[0]).hostname,new URL(PUBLIC_RPCS[1]).hostname);
 assert.ok(PUBLIC_RPCS.every(u=>new URL(u).protocol==='https:'&&!new URL(u).search&&!new URL(u).username&&!new URL(u).password));
 const fs=await import('node:fs');
 const source=fs.readFileSync(new URL('./stock1230-run.mjs',import.meta.url),'utf8');
 assert.ok(!source.includes('FLAP_BSC_RPC_URL'));assert.ok(!source.includes('alchemy.com'));
});

test('receipt polling survives transient node errors and propagation lag without broadcasting',async()=>{
 const hash='0x123',r={transactionHash:hash,blockHash:'0xabc',blockNumber:'0x64',status:'0x1',gasUsed:'0x1',effectiveGasPrice:'0x1',logs:[]};
 let time=0;const calls=[0,0],methods=[];
 const clients=[0,1].map(i=>({
  request:async({method})=>{methods.push(method);calls[i]++;if(i===0&&calls[i]===1)throw Error('temporary outage');if(i===1&&calls[i]===2)return null;return structuredClone(r);},
  getBlock:async()=>({hash:'0xabc',timestamp:100n}),
  getBlockNumber:async()=>111n
 }));
 const receipts=await waitConfirmedReceipts(clients,hash,{pause:async ms=>{time+=ms},now:()=>time,timeout:30000});
 assert.equal(receipts.length,2);assert.ok(time>=6000);assert.ok(methods.every(m=>m==='eth_getTransactionReceipt'));
});
test('conflicting receipts and reorganized block hashes stop recovery',async()=>{
 const r={transactionHash:'0x123',blockHash:'0xabc',blockNumber:'0x64',status:'0x1',gasUsed:'0x1',effectiveGasPrice:'0x1',logs:[]};
 const bad=[0,1].map(i=>({request:async()=>({...r,status:i?'0x0':'0x1'})}));
 await assert.rejects(waitConfirmedReceipts(bad,'0x123'),/双节点回执不一致/);
 const reorg=[0,1].map(()=>({getBlock:async()=>({hash:'0xchanged',timestamp:100n}),getBlockNumber:async()=>111n}));
 await assert.rejects(confirmedBlocks(reorg,r),/交易区块不一致/);
});
test('unavailable receipts time out safely without treating a sent batch as new',async()=>{
 let time=0,calls=0;
 const clients=[0,1].map(()=>({request:async()=>{calls++;return null;}}));
 await assert.rejects(waitConfirmedReceipts(clients,'0x123',{pause:async ms=>{time+=ms},now:()=>time,timeout:6000}),/禁止重复发放/);
 assert.equal(time,6000);assert.equal(calls,6);
});
test('temporary block lookup failures are retried without relaxing twelve confirmations',async()=>{
 let time=0,reads=0;
 const clients=[0,1].map(()=>({getBlock:async()=>{if(reads++<1)throw Error('not available yet');return {hash:'0xabc',timestamp:100n}},getBlockNumber:async()=>111n}));
 const blocks=await confirmedBlocks(clients,{blockNumber:'0x64',blockHash:'0xabc'},{pause:async ms=>{time+=ms},now:()=>time,timeout:30000});
 assert.equal(blocks.length,2);assert.equal(time,3000);
});

test('recovering three successful batches resumes at batch four with only 700 recipients left',()=>{
 const j={...c.fresh(),entries:[0,1,2].map(batch=>({kind:'send',batch,settled:true,success:true}))};
 assert.deepEqual(c.next(j,700n*10n**18n),{kind:'send',batch:3});
 assert.deepEqual(c.plan.slice(3).map(b=>b.length),Array(7).fill(100));
});

test('stock ledger separates this campaign and enforces gas headroom',async()=>{
 const {STATE_BRANCH}=await import('./stock1230-store.mjs');
 assert.equal(STATE_BRANCH,'automation/airdrop-stock1230-ledger');
 assert.ok(c.gasWithinBudget({entries:[{feeWei:'9990000000000000'}]},10000000000000n));
 assert.ok(!c.gasWithinBudget({entries:[{feeWei:'9990000000000000'}]},10000000000001n));
});
