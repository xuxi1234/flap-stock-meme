import { requireThat,equal,ACCOUNT,TOKEN,DISTRIBUTOR,plan as remaining } from './blackhole1800-core.mjs';
import { plan as priorPlan, ID as priorID, validate, deliveries } from './blackhole2000-core.mjs';
import { hydrate,blobSha } from './blackhole2000-store.mjs';
let verified=false;
export async function verifyOldBlackholePrefix(api,clients){
 if(verified)return;
 const [r,l]=await Promise.all([api('GET','/actions/runs/53276112274'),api('GET','/contents/journal.json?ref=automation%2Fairdrop-blackhole2000-ledger')]);
 requireThat(r.id===53276112274&&r.head_sha==='f7ad90881045d5da09cb6bff49f2de274b39eeb9'&&r.status==='completed'&&r.conclusion==='failure'&&l.encoding==='base64','原任务尚未停止。');
 const raw=Buffer.from(l.content,'base64').toString('utf8');requireThat(blobSha(raw)===l.sha,'原账本哈希无效。');
 const j=hydrate(JSON.parse(raw));validate(j);const [a,b]=j.entries;
 requireThat(j.id===priorID&&j.entries.length===2&&a.kind==='approve'&&a.hash==='0x65f5dfd8f1041604ef8730b2670972b472e2fb116c6fabda7e61e6b7280a41dd'&&a.transaction.nonce===4390&&b.kind==='send'&&b.batch===0&&b.hash==='0x2d8b76792f8ebb07948b0fa7febf9a2716c893c0c862b5ea30ba9b40b9856a8a'&&b.transaction.nonce===4391&&j.entries.every(e=>e.settled&&e.success)&&j.entries.reduce((n,e)=>n+BigInt(e.feeWei),0n)===488712660000000n,'原200地址断点或Gas不符。');
 const old=priorPlan.flat(),newList=remaining.flat();requireThat(newList.length===1800&&newList.every(x=>!old.slice(0,200).includes(x))&&newList.filter((x,i)=>x!==old[i+200]).length===1,'剩余名单必须保留原首批并仅替换模拟失败地址。');
 for(const e of j.entries){
  const pair=await Promise.all(clients.map(async c=>Promise.all([c.request({method:'eth_getTransactionReceipt',params:[e.hash]}),c.request({method:'eth_getTransactionByHash',params:[e.hash]})])));
  const fp=([a,b])=>JSON.stringify([a.transactionHash,a.blockHash,a.status,a.gasUsed,a.effectiveGasPrice,a.logs,b.hash,b.blockHash,b.nonce,b.from,b.to,b.input,b.value,b.chainId,b.gas,b.gasPrice]);
  requireThat(pair.every(([a,b])=>a&&b)&&fp(pair[0])===fp(pair[1]),'原交易双节点回执不一致。');
  for(const [a,b] of pair){const t=e.transaction;requireThat(a.status==='0x1'&&equal(a.transactionHash,e.hash)&&equal(b.hash,e.hash)&&equal(b.from,ACCOUNT)&&equal(b.to,t.to)&&equal(b.input,t.data)&&BigInt(b.value)===0n&&Number(BigInt(b.nonce))===t.nonce&&BigInt(b.chainId)===56n&&BigInt(a.gasUsed)*BigInt(a.effectiveGasPrice)===BigInt(e.feeWei),'原交易与账本不符。');if(e.kind==='send')requireThat(deliveries(e,a.logs).length===200,'首批实收不符。');}
 }
 verified=true;
}
