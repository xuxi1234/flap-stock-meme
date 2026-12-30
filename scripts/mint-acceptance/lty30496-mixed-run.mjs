import {CUTOVER,covered,estimateFuel} from './lty30496-mixed-policy.mjs';
import {expectedNonce,isGapBoundary,verifyStockGap} from './lty30496-stock-gap.mjs';
import {toFunctionSelector} from 'viem';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createPublicClient,http,formatEther,parseEther} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {bsc} from 'viem/chains';
import {limitedFetch} from './stock1222-backoff.mjs';
import {Stop,requireThat,equal,ACCOUNT,TOKEN,DISTRIBUTOR,AMOUNT,TOTAL,CONFIRM,BATCHES,plan,artifact,erc20,callFor,completed,dueAt,next,validate,deliveries,persistThenBroadcast,batchId,legacyBatchId} from './lty30496-mixed-core.mjs';
import {githubApi,openGitHubStore,REPOSITORY} from './lty30496-mixed-store.mjs';
import {checkPredecessor,PRIOR_ID} from './lty30496-gate.mjs';
import {budgetFor} from './lty30496-ten-funding.mjs';
import {keccak256,toHex} from 'viem';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function guarded(label,fn){
 try{return await fn();}catch(e){
  if(e instanceof Stop)throw e;
  const chain=[];let cur=e;
  for(let i=0;cur&&i<8;i++,cur=cur.cause){
   const kind=String(cur.name||'Error').replace(/[^A-Za-z0-9_-]/g,'').slice(0,50);
   const status=Number(cur.status)||0,code=Number(cur.code)||0;
   chain.push(kind+(status?':HTTP'+status:'')+(code?':code'+code:''));
  }
  throw new Stop(label+'失败（'+chain.join(' > ')+'）；停止继续操作，已有交易哈希与检查点保留。');
 }
}
async function retry(fn){for(let i=0;i<3;i++){try{return await fn();}catch(e){if(e instanceof Stop||i===2)throw e;await sleep(1500);}}}
const groups=async(items,fn)=>{const out=[];for(let i=0;i<items.length;i+=4)out.push(...await Promise.all(items.slice(i,i+4).map(fn)));return out;};
const read=(c,f,args=[])=>c.readContract({address:TOKEN,abi:erc20,functionName:f,args});
export const PUBLIC_RPCS=Object.freeze(['https://bsc-dataseed.bnbchain.org','https://bsc-dataseed1.defibit.io']);
export const createRpcClients=()=>PUBLIC_RPCS.map(u=>createPublicClient({chain:bsc,transport:http(u,{timeout:25000,retryCount:0,fetchFn:limitedFetch({onLimit:({attempt,delay})=>console.log('公共RPC限流退避：第'+attempt+'次，等待'+delay+'毫秒。')})})}));
export async function inspect(clients){
 const states=await Promise.all(clients.map(async(c,index)=>guarded(index===0?'主公共RPC读取':'备用公共RPC读取',async()=>{
  const [chain,code,decimals,balance,allowance,bnb]=await Promise.all([c.getChainId(),c.getCode({address:DISTRIBUTOR}),read(c,'decimals'),read(c,'balanceOf',[ACCOUNT]),read(c,'allowance',[ACCOUNT,DISTRIBUTOR]),c.getBalance({address:ACCOUNT})]);
  requireThat(chain===56&&equal(code,artifact.runtime)&&decimals===18,'网络、分发合约或代币精度不符。');
  return {balance,allowance,bnb};
 })));
 requireThat(states.every(s=>s.balance===states[0].balance&&s.allowance===states[0].allowance&&s.bnb===states[0].bnb),'双节点余额或授权不一致。');return states[0];
}
const receiptFingerprint=r=>r&&JSON.stringify([r.transactionHash,r.blockHash,r.blockNumber,r.status,r.gasUsed,r.effectiveGasPrice,r.logs.map(l=>[l.address,l.topics,l.data])]);
export async function confirmedBlocks(clients,r,{pause=sleep,now=Date.now,timeout=120000}={}){
 const deadline=now()+timeout;
 for(;;){
  try{
   const blocks=await Promise.all(clients.map(c=>c.getBlock({blockNumber:BigInt(r.blockNumber)})));
   requireThat(blocks.every(b=>equal(b.hash,r.blockHash)&&b.timestamp===blocks[0].timestamp),'交易区块不一致，停止核验。');
   const heads=await Promise.all(clients.map(c=>c.getBlockNumber({cacheTime:0})));
   if(heads.every(h=>h-BigInt(r.blockNumber)+1n>=12n))return blocks;
  }catch(e){if(e instanceof Stop)throw e;}
  requireThat(now()<deadline,'等待双节点12确认超时；交易哈希已保存，禁止当成未发放重新转账。');
  await pause(3000);
 }
}
export async function waitConfirmedReceipts(clients,hash,{pause=sleep,now=Date.now,timeout=300000}={}){
 const deadline=now()+timeout;
 for(;;){
  try{
   const receipts=await Promise.all(clients.map(c=>c.request({method:'eth_getTransactionReceipt',params:[hash]})));
   if(receipts.every(Boolean)){
    requireThat(receipts.every(r=>equal(r.transactionHash,hash)),'回执哈希不符，停止核验。');
    requireThat(receipts.every(r=>receiptFingerprint(r)===receiptFingerprint(receipts[0])),'双节点回执不一致，停止核验。');
    await confirmedBlocks(clients,receipts[0],{pause,now,timeout:Math.max(0,deadline-now())});
    return receipts;
   }
  }catch(e){if(e instanceof Stop)throw e;}
  requireThat(now()<deadline,'回执确认超时；交易哈希已保存，恢复时先核对链上结果，禁止重复发放。');
  await pause(3000);
 }
}
export async function reconcile(clients,j,save){
 const lastSettled=j.entries.findLast(e=>e.settled);
 await groups(j.entries.filter(e=>!e.settled||e===lastSettled),async e=>{
  if(!e.hash)return;
  let rs=await retry(()=>Promise.all(clients.map(c=>c.request({method:'eth_getTransactionReceipt',params:[e.hash]}))));
  if(rs.every(r=>!r)){requireThat(!e.settled,'已确认回执暂不可用。');return;}
  if(rs.some(r=>!r)&&!e.settled)rs=await waitConfirmedReceipts(clients,e.hash);
  const fp=receiptFingerprint;
  requireThat(rs[0]&&rs[1]&&fp(rs[0])===fp(rs[1]),'双节点回执不一致。');
  const r=rs[0],t=e.transaction;
  const txs=await Promise.all(clients.map(c=>c.request({method:'eth_getTransactionByHash',params:[e.hash]})));
  requireThat(txs.every(x=>x&&equal(x.hash,e.hash)&&equal(x.from,ACCOUNT)&&equal(x.to,t.to)&&equal(x.input,t.data)&&BigInt(x.value)===0n&&Number(BigInt(x.nonce))===t.nonce&&BigInt(x.chainId)===56n&&BigInt(x.gas)===BigInt(t.gas)&&BigInt(x.gasPrice)===BigInt(t.gasPrice)&&equal(x.blockHash,r.blockHash)),'交易与保存参数不符。');
  const blocks=await confirmedBlocks(clients,r);
  if(!e.settled)e.verifiedAt=Math.max(Number(blocks[0].timestamp),Math.floor(Date.now()/1000));
  e.settled=true;e.success=r.status==='0x1';e.confirmedAt=Number(blocks[0].timestamp);e.feeWei=(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)).toString();
  if(e.success)e.received=deliveries(e,r.logs);
 });
 validate(j);await save(j);requireThat(j.entries.every(e=>!e.settled||e.success),'已有失败交易，已保存回执，停止自动重试。');
}
async function mappings(clients,j){
 const done=completed(j);
 if(done===CUTOVER){const flags=await Promise.all(clients.map(c=>c.readContract({address:DISTRIBUTOR,abi:artifact.abi,functionName:'completed',args:[ACCOUNT,legacyBatchId(CUTOVER)]})));requireThat(flags.every(f=>f===false),'旧方案下一批链上已存在，禁止继续。');}
 await groups([done-1,done].filter(i=>i>=0&&i<BATCHES),async i=>{
  const flags=await Promise.all(clients.map(c=>c.readContract({address:DISTRIBUTOR,abi:artifact.abi,functionName:'completed',args:[ACCOUNT,batchId(i)]})));
  const expected=j.entries.some(e=>e.kind==='send'&&e.batch===i&&e.settled&&e.success);
  requireThat(flags.every(f=>f===expected),'链上批次与记录不一致；禁止重发。');
 });
}
const gapChecked=new WeakSet();
export async function nonceCheck(clients,j){
 const pending=j.entries.find(e=>!e.settled);
 const prev=j.entries.at(pending?-2:-1);
 const n=expectedNonce(prev,j.baseNonce);
 requireThat(!pending||pending.transaction.nonce===n,'待确认交易序号不符。');
 const counts=await Promise.all(clients.map(async c=>Promise.all(['latest','pending'].map(blockTag=>c.getTransactionCount({address:ACCOUNT,blockTag})))));
 if(!pending)requireThat(counts.every(([a,b])=>a===n&&b===n),'钱包存在未经核对的交易，停止。');
 else requireThat(counts.every(([a,b])=>a===n&&(b===n||Boolean(pending.hash)&&b===n+1)),'钱包出现未知待处理交易，停止。');
 if(isGapBoundary(prev)&&!gapChecked.has(clients)){
  await verifyStockGap(clients,{account:ACCOUNT,stock:'0x4b112e1ed0c0cb332d2b39e5dae3bba882f67777',distributor:DISTRIBUTOR,selector:toFunctionSelector('distribute(address,bytes32,address[],uint256[])'),confirm:confirmedBlocks});
  gapChecked.add(clients);
 }
 return n;
}
export function executionAllowed(env){
 return env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===REPOSITORY&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.LTY30496_CONFIRM===CONFIRM;
}
function report(j){
 const done=completed(j),n=covered(plan,done);
 const gas=j.entries.reduce((sum,e)=>sum+BigInt(e.feeWei||0),0n);
 const note='领头羊：已确认 '+done+'/'+BATCHES+' 批（旧742批，新'+(done-CUTOVER)+'/116批），'+n+'/30496 地址；本任务已确认 Gas '+formatEther(gas)+' BNB。';
 const overall="领头羊历史七轮加本轮已确认链上 Gas "+formatEther(237198460820000000n+gas)+" BNB。";
 console.log(overall);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,overall+"\n");
 console.log(note);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,note+'\n');
}
export async function main(env=process.env){
 const execute=env.LTY30496_EXECUTE==='true';
 requireThat(!execute||executionAllowed(env),'执行必须由用户在main手动确认启动。');
 if(!execute){
  let checkKey=(env.FLAP_MINT_PRIVATE_KEY||'').trim();delete env.FLAP_MINT_PRIVATE_KEY;
  if(!checkKey.startsWith('0x'))checkKey='0x'+checkKey;
  requireThat(/^0x[0-9a-fA-F]{64}$/.test(checkKey),'缺少FLAP_MINT_PRIVATE_KEY钱包Secret。');
  const checkAccount=privateKeyToAccount(checkKey);checkKey='';
  requireThat(equal(checkAccount.address,ACCOUNT),'FLAP_MINT_PRIVATE_KEY钱包Secret与指定地址不匹配。');
  console.log('指定钱包Secret地址核验通过：'+ACCOUNT);
 }
 const clients=createRpcClients();
 const api=githubApi(env.GITHUB_TOKEN);
 const cancelled=await api('GET','/actions/runs/52587584545');
 requireThat(cancelled.id===52587584545&&cancelled.status==='completed'&&cancelled.conclusion==='cancelled','原10地址任务尚未完全停止。');
 const [prev,prun]=await Promise.all([api('GET','/contents/journal.json?ref=automation%2Fairdrop-lty3624-ledger'),api('GET','/actions/runs/52315951489')]);
 requireThat(prun.id===52315951489&&prun.head_sha==='791c534d43757de47bb1e7a6af9f240721d5064d'&&prun.status==='completed'&&prun.conclusion==='success'&&prev.encoding==='base64','上一轮 GitHub 发送未成功收尾。');
 const {tail}=checkPredecessor(JSON.parse(Buffer.from(prev.content,'base64')));
 const budget=budgetFor(execute?env.LTY30496_GAS_LIMIT||'':'0.15');
 const store=await guarded('GitHub检查点读取',()=>openGitHubStore({api,readOnly:!execute,reportDirectory:env.LTY30496_REPORT_DIR}));
 const j=store.journal;
 const superseded=await api('GET','/contents/journal.json?ref=automation%2Fairdrop-lty30496-ledger',undefined,true);
 requireThat(!superseded,'旧50地址方案存在账本，须人工查实以防两种分批相互重发。');
 const gasSpent=()=>j.entries.reduce((sum,e)=>sum+BigInt(e.feeWei||0),0n);
 // The shared workflow concurrency lock serializes wallet use with previous campaigns.
 let state=await retry(()=>inspect(clients));
 console.log('代币 '+TOKEN+'；余额 '+formatEther(state.balance)+'；BNB '+formatEther(state.bnb));
 if(j.baseNonce===null){
  const ns=await Promise.all(clients.map(async c=>Promise.all(['latest','pending'].map(blockTag=>c.getTransactionCount({address:ACCOUNT,blockTag})))));
  requireThat(ns.flat().every(n=>n===ns[0][0]),'钱包有待处理交易或双节点不一致。');const previousId=keccak256(toHex(PRIOR_ID+':72'));
  const flags=await Promise.all(clients.map(c=>c.readContract({address:DISTRIBUTOR,abi:artifact.abi,functionName:'completed',args:[ACCOUNT,previousId]})));
  const receipts=await Promise.all(clients.map(c=>c.request({method:'eth_getTransactionReceipt',params:[tail.hash]})));
  requireThat(ns[0][0]===tail.transaction.nonce+1&&state.allowance===0n&&flags.every(Boolean)&&receipts.every(r=>r?.status==='0x1'&&equal(r.from,ACCOUNT)&&equal(r.to,DISTRIBUTOR)&&equal(r.transactionHash,tail.hash))&&receiptFingerprint(receipts[0])===receiptFingerprint(receipts[1]),'上一轮末笔回执或当前钱包状态不符，停止防重核对。');
  j.baseNonce=ns[0][0];
 }
 await retry(()=>reconcile(clients,j,store.save));
 if(j.entries.some(e=>!e.settled&&e.hash)){
  const e=j.entries.find(e=>!e.settled);
  const known=await clients[0].request({method:'eth_getTransactionByHash',params:[e.hash]});
  if(known){requireThat(execute,'已保存交易尚待确认，请稍后查看。');await waitConfirmedReceipts(clients,e.hash);await retry(()=>reconcile(clients,j,store.save));}
 }
 await nonceCheck(clients,j);await retry(()=>mappings(clients,j));
 state=await retry(()=>inspect(clients));
 const remaining=BigInt(plan.slice(completed(j)).flat().length)*AMOUNT;
 requireThat(state.balance>=remaining,'领头羊余额不足，剩余需要 '+formatEther(remaining)+' 枚。');
 console.log('固定30496名单、双节点、交易序号和批次状态通过；剩余需要 '+formatEther(remaining)+' 枚。');
 const fuel=remaining>0n?estimateFuel(BATCHES-completed(j),(await Promise.all(clients.map(c=>c.getGasPrice()))).reduce((a,b)=>a>b?a:b)):0n;
 console.log('剩余全量 Gas 预留 '+formatEther(fuel)+' BNB；钱包当前 '+formatEther(state.bnb)+' BNB；本轮剩余预算 '+formatEther(budget-gasSpent())+' BNB。');
 if(!execute){const action=next({...j,entries:j.entries.filter(e=>e.settled)},state.allowance);if(action&&!j.entries.some(e=>!e.settled)){const est=await Promise.all(clients.map(c=>c.estimateGas({account:ACCOUNT,...callFor(action),value:0n})));requireThat(est.every(x=>x*130n/100n+10000n<=16777216n),'模拟Gas超出BSC单交易安全上限。');console.log('下一步 '+action.kind+' 双节点只读模拟通过：'+est.map(String).join('/'));}report(j);return;}

 requireThat(state.bnb>=fuel&&fuel<=budget-gasSpent(),'钱包余额或本轮剩余上限不足以覆盖全量 Gas，暂不续跑。');
 requireThat(gasSpent()<=budget,'已确认Gas超过本次填写的总上限。');
 if(j.gasBudget!==undefined)requireThat(BigInt(j.gasBudget)===budget,'续跑须沿用首次填写的Gas总上限。');
 j.gasBudget=budget.toString();j.active=true;await store.save(j);
 const chainNow=async()=>Math.min(...(await Promise.all(clients.map(c=>c.getBlock()))).map(b=>Number(b.timestamp)));
 const deadline=Date.now()+80*60*1000;
 while(await chainNow()<dueAt(j)){requireThat(Date.now()<deadline,'等待到期超时。');console.log('等待至少20分钟间隔，目标UTC '+new Date(dueAt(j)*1000).toISOString());await sleep(5000);}
 let key=(env.FLAP_MINT_PRIVATE_KEY||'').trim();delete env.FLAP_MINT_PRIVATE_KEY;if(!key.startsWith('0x'))key='0x'+key;
 requireThat(/^0x[0-9a-fA-F]{64}$/.test(key),'缺少有效钱包Secret。');
 const account=privateKeyToAccount(key);key='';requireThat(equal(account.address,ACCOUNT),'钱包Secret地址不匹配。');
 for(let step=0;step<4;step++){
  state=await retry(()=>inspect(clients));const nonce=await nonceCheck(clients,j);
  const action=next({...j,entries:j.entries.filter(e=>e.settled)},state.allowance);
  if(!action){j.active=false;await store.save(j);report(j);return {done:true};}
  if(action.kind==='send')requireThat(await chainNow()>=dueAt(j),'尚未到下批时间。');
  let e=j.entries.find(x=>!x.settled);const call=callFor(action);
  if(!e){const estimates=await Promise.all(clients.map(c=>c.estimateGas({account:ACCOUNT,...call,value:0n}))),gas=estimates.reduce((a,b)=>a>b?a:b),price=await clients[0].getGasPrice();
   requireThat(gas*130n/100n+10000n<=16777216n,'下一笔预留Gas超过BSC单笔上限。');
   requireThat(price>0n&&price*120n/100n<=1000000000n,'Gas 单价超过 1 gwei，已停止。');
   e={...action,settled:false,transaction:{...call,chainId:56,type:'legacy',nonce,gas:(gas*130n/100n+10000n).toString(),gasPrice:(price*120n/100n).toString()}};requireThat(gasSpent()+BigInt(e.transaction.gas)*BigInt(e.transaction.gasPrice)<=budget,'下一笔最大Gas会突破任务上限。');j.entries.push(e);await store.save(j);
  }
  requireThat(e.kind===action.kind&&e.batch===action.batch&&e.amount===action.amount,'待恢复交易与当前计划不一致。');
  const t=e.transaction;
  requireThat(BigInt(t.gasPrice)<=1000000000n&&gasSpent()+BigInt(t.gas)*BigInt(t.gasPrice)<=budget,'下一笔最大Gas会突破任务上限。');
  requireThat(state.bnb>=BigInt(t.gas)*BigInt(t.gasPrice),'BNB余额不足以支付本笔最大Gas。');
  const tx={...t,value:0n,gas:BigInt(t.gas),gasPrice:BigInt(t.gasPrice)};
  await Promise.all(clients.map(c=>c.call({account:ACCOUNT,to:tx.to,data:tx.data,value:0n,gas:tx.gas})));
  const raw=await account.signTransaction(tx);
  const hash=await persistThenBroadcast({journal:j,entry:e,raw,save:store.save,broadcast:serializedTransaction=>clients[0].sendRawTransaction({serializedTransaction})});
  console.log('已广播 '+e.kind+' '+hash);
  await waitConfirmedReceipts(clients,hash);
  await retry(()=>reconcile(clients,j,store.save));await retry(()=>mappings(clients,j));
  if(e.kind==='send'){if(completed(j)===BATCHES){requireThat((await retry(()=>inspect(clients))).allowance===0n,'最后一批后授权额度未清零。');j.active=false;await store.save(j);}report(j);return {done:completed(j)===BATCHES};}
 }
 throw new Stop('本步骤操作数超限，保留记录。');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)(async()=>{const execute=process.env.LTY30496_EXECUTE==='true';for(let i=0;i<(execute?14:1);i++){const result=await main({...process.env});if(result?.done)break;}})().catch(async e=>{try{await guarded('任务执行',async()=>{throw e;});}catch(safe){console.error(safe.message);}process.exitCode=1;});

