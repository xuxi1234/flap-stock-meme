import {requireThat,equal,ACCOUNT,DISTRIBUTOR} from './lty8789-bridge-core.mjs';
import { TOKEN as BLACKHOLE, ID as BLACKHOLE_ID, deliveries,validate,completed,erc20 } from './blackhole1800-core.mjs';
import {hydrate,blobSha} from './blackhole1800-store.mjs';
import {verifyOldBlackholePrefix} from './blackhole1800-gate.mjs';
const runId=53276921344;
let verified;
export async function verifyBlackholeBridge(api,clients){
 if(verified)return verified;
 const [r,l]=await Promise.all([api('GET','/actions/runs/'+runId),api('GET','/contents/journal.json?ref=automation%2Fairdrop-blackhole1800-ledger')]);
 requireThat(r.id===runId&&r.head_sha==='7782d335d047666c50af5a60d707aca460f3af7f'&&r.status==='completed'&&r.conclusion==='success'&&l.encoding==='base64','黑洞优先任务尚未完整结算。');
 await verifyOldBlackholePrefix(api,clients);
 const raw=Buffer.from(l.content,'base64').toString('utf8');requireThat(blobSha(raw)===l.sha,'黑洞账本哈希无效。');
 const j=hydrate(JSON.parse(raw));validate(j);
 requireThat(j.id===BLACKHOLE_ID&&j.active===false&&completed(j)===9&&j.baseNonce===4392&&j.entries.length===9&&j.entries.every((e,i)=>e.settled&&e.success&&e.transaction.nonce===4392+i&&e.kind==='send'&&e.batch===i),'黑洞续跑账本非完全、连续且唯一的9笔交易。');
 requireThat(j.entries.reduce((n,e)=>n+BigInt(e.feeWei||0),0n)<=8511287340000000n,'黑洞Gas预算异常。');
 for(const e of j.entries){
  const pairs=await Promise.all(clients.map(async c=>Promise.all([c.request({method:'eth_getTransactionReceipt',params:[e.hash]}),c.request({method:'eth_getTransactionByHash',params:[e.hash]})])));
  const fp=([a,b])=>JSON.stringify([a.transactionHash,a.blockHash,a.status,a.gasUsed,a.effectiveGasPrice,a.logs,b.hash,b.blockHash,b.nonce,b.from,b.to,b.input,b.value,b.chainId,b.gas,b.gasPrice]);
  requireThat(pairs.every(([a,b])=>a&&b)&&fp(pairs[0])===fp(pairs[1]),'黑洞链上双节点回执不一致。');
  for(const [a,b] of pairs){
   const t=e.transaction;
   requireThat(a.status==='0x1'&&equal(a.transactionHash,e.hash)&&equal(b.hash,e.hash)&&equal(b.from,ACCOUNT)&&equal(b.to,t.to)&&equal(b.input,t.data)&&BigInt(b.value)===0n&&Number(BigInt(b.nonce))===t.nonce&&BigInt(b.chainId)===56n&&BigInt(b.gas)===BigInt(t.gas)&&BigInt(b.gasPrice)===BigInt(t.gasPrice)&&BigInt(a.gasUsed)*BigInt(a.effectiveGasPrice)===BigInt(e.feeWei),'黑洞桥接交易与账本不一致。');
   if(e.kind==='send')requireThat(deliveries(e,a.logs).length===200,'黑洞实际到账不符。');
  }
 }
 const allowances=await Promise.all(clients.map(c=>c.readContract({address:BLACKHOLE,abi:erc20,functionName:'allowance',args:[ACCOUNT,DISTRIBUTOR]})));
 requireThat(allowances.every(a=>a===0n),'黑洞发送授权尚未清零。');
 verified=Object.freeze({first:4390,last:4400,run:runId,ledgerSha:l.sha});return verified;
}
