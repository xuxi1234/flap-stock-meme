import {buildPlan,CUTOVER,intervalFor,assertFrozenPrefix} from './lty30496-mixed-policy.mjs';
import {expectedNonce} from './lty30496-stock-gap.mjs';
import fs from 'node:fs';
import {createHash,createDecipheriv} from 'node:crypto';
import {isAddress,keccak256,toHex,encodeFunctionData,parseAbi,decodeEventLog} from 'viem';
export class Stop extends Error {}
export const requireThat=(ok,message)=>{if(!ok)throw new Stop(message);};
export const equal=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
export const ACCOUNT='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa';
export const TOKEN='0xe6013abc2afedfa1846af1efe3ee4dbe63047777';
export const DISTRIBUTOR='0x369890cb7a233be14d33fd4265b26afadce00bc0';
export const SOURCE_SHA='c4b5739366f6d5c2f4c0467131bffbee8814fab209b65bd58b67549f7dc34062';
export const AMOUNT=10n**18n,INTERVAL=1200,TOTAL=30496n*AMOUNT;
export const CONFIRM='lty30496:1:200:1200seconds:cutover742';
const keyText=(process.env.LTY30496_WRAP_KEY??'').trim();
delete process.env.LTY30496_WRAP_KEY;
requireThat(/^[0-9a-f]{64}$/i.test(keyText),'缺少有效名单解密密钥。');
const parts=Array.from({length:26},(_,i)=>fs.readFileSync(new URL('./data/lty30496/part-'+String(i).padStart(2,'0')+'.b64',import.meta.url),'utf8').trim()).join('');
const encrypted=Buffer.from(parts,'base64');
function open(key,b,aad){
 const d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
 d.setAAD(Buffer.from(aad));d.setAuthTag(b.subarray(-16));
 return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]);
}
function loadRecipientList(){
 try{
  const wrapped=Buffer.from(fs.readFileSync(new URL('./data/lty30496/key-envelope.b64',import.meta.url),'utf8').trim(),'base64');
  const freshKey=open(Buffer.from(keyText,'hex'),wrapped,'lty30496:key:v1:'+SOURCE_SHA);
  requireThat(freshKey.length===32,'名单密钥不符。');
  try{return open(freshKey,encrypted,'lty30496:roster:v1:'+SOURCE_SHA);}finally{freshKey.fill(0);}
 }catch{throw new Stop('收件名单未通过完整性检查。');}
}
const source=loadRecipientList();
requireThat(source.length===30496*20&&createHash('sha256').update(source).digest('hex')===SOURCE_SHA,'固定名单长度或哈希不符。');
export const addresses=Array.from({length:30496},(_,i)=>'0x'+source.subarray(i*20,(i+1)*20).toString('hex'));
requireThat(new Set(addresses).size===30496&&addresses.every(a=>isAddress(a)&&![ACCOUNT,TOKEN,DISTRIBUTOR,'0x'+'0'.repeat(40)].some(b=>equal(a,b))),'名单无效。');
export const plan=buildPlan(addresses);
export const BATCHES=plan.length;
// Preserve historical ID and calldata, with a new namespace only for the remaining suffix.
export const ID=keccak256(toHex('lty30496:56:'+TOKEN+':'+ACCOUNT+':'+SOURCE_SHA+':1:10:180:v1'));
export const legacyBatchId=i=>keccak256(toHex(ID+':'+i));
export const SUFFIX_ID=keccak256(toHex(ID+':cutover:742:200:1200:v2'));
export const batchId=i=>{requireThat(Number.isInteger(i)&&i>=0&&i<BATCHES,'批次无效。');return i<CUTOVER?legacyBatchId(i):keccak256(toHex(SUFFIX_ID+':'+(i-CUTOVER)));};
export const artifact=JSON.parse(fs.readFileSync(new URL('../../src/airdrop/distributor.json',import.meta.url)));
export const erc20=parseAbi(['function decimals() view returns(uint8)','function name() view returns(string)','function symbol() view returns(string)','function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)']);
export const fresh=()=>({version:1,id:ID,account:ACCOUNT,token:TOKEN,sourceSha:SOURCE_SHA,active:false,baseNonce:null,entries:[]});
const callCache=new Map();
export function callFor(e){
 if(e.kind==='send'){const id=batchId(e.batch);if(!callCache.has(e.batch))callCache.set(e.batch,Object.freeze({to:DISTRIBUTOR,value:'0',data:encodeFunctionData({abi:artifact.abi,functionName:'distribute',args:[TOKEN,id,plan[e.batch],plan[e.batch].map(()=>AMOUNT)]})}));return callCache.get(e.batch);}
 requireThat(['reset','approve'].includes(e.kind),'操作无效。');
 const amount=BigInt(e.amount);requireThat(e.kind==='reset'?amount===0n:amount>0n&&amount<=TOTAL,'授权数量无效。');
 return {to:TOKEN,value:'0',data:encodeFunctionData({abi:erc20,functionName:'approve',args:[DISTRIBUTOR,amount]})};
}
export const completed=j=>j.entries.filter(e=>e.kind==='send'&&e.settled&&e.success).length;
export const dueAt=j=>Math.max(0,...j.entries.filter(e=>e.kind==='send'&&e.settled&&e.success).map(e=>(e.verifiedAt??e.confirmedAt)+INTERVAL));
export function next(j,allowance){
 requireThat(j.entries.every(e=>e.settled&&e.success),'请先核对未完成交易。');
 const done=completed(j),remaining=BigInt(plan.slice(done).flat().length)*AMOUNT;
 if(done===BATCHES)return allowance===0n?null:{kind:'reset',amount:'0'};
 if(allowance!==remaining)return allowance===0n?{kind:'approve',amount:remaining.toString()}:{kind:'reset',amount:'0'};
 return {kind:'send',batch:done};
}
export function validate(j){
 requireThat(j.version===1&&j.id===ID&&equal(j.account,ACCOUNT)&&equal(j.token,TOKEN)&&j.sourceSha===SOURCE_SHA&&typeof j.active==='boolean','任务记录不匹配。');
 requireThat(Number.isSafeInteger(j.baseNonce)&&j.baseNonce===3471,'起始序号无效。');
 requireThat(Array.isArray(j.entries)&&j.entries.length<=BATCHES+30,'交易记录异常。');
 requireThat(j.gasBudget===undefined||typeof j.gasBudget==='string'&&/^[0-9]+$/.test(j.gasBudget)&&BigInt(j.gasBudget)>0n&&BigInt(j.gasBudget)<10n**18n,'Gas总上限异常。');
 assertFrozenPrefix(j.entries);
 requireThat(j.gasBudget==='150000000000000000','本轮原Gas总上限不可修改。');
 let done=0,prevSend;
 j.entries.forEach((e,i)=>{
  const c=callFor(e),t=e.transaction;
  requireThat(j.baseNonce!==null&&Number.isSafeInteger(t.nonce)&&t.nonce===expectedNonce(j.entries[i-1],j.baseNonce)&&t.chainId===56&&t.type==='legacy'&&equal(t.to,c.to)&&equal(t.data,c.data)&&t.value==='0','交易参数或序号不匹配。');
  requireThat(BigInt(t.gas)>0n&&BigInt(t.gas)<=16777216n&&BigInt(t.gasPrice)>0n,'Gas参数无效。');
  requireThat(!e.hash||/^0x[0-9a-f]{64}$/.test(e.hash),'哈希无效。');
  requireThat(e.settled===true||i===j.entries.length-1,'未完成交易必须在末尾。');
  if(e.settled)requireThat(e.hash&&typeof e.success==='boolean'&&Number.isSafeInteger(e.confirmedAt)&&Number.isSafeInteger(e.verifiedAt)&&e.verifiedAt>=e.confirmedAt,'回执信息缺失。');
  if(e.settled&&!e.success)requireThat(i===j.entries.length-1,'失败后禁止继续。');
  if(e.kind==='send'){requireThat(e.batch===done,'批次重复或跳跃。');if(e.settled&&e.success){if(done>0){requireThat(e.confirmedAt-prevSend.confirmedAt>=intervalFor(done),'历史批次间隔不足。');}prevSend=e;done++;}}
 });
}
export function deliveries(e,logs){
 if(e.kind!=='send')return [];
 const events=logs.filter(l=>equal(l.address,DISTRIBUTOR)).map(l=>decodeEventLog({abi:artifact.abi,data:l.data,topics:l.topics,strict:true}));
 const ds=events.filter(x=>x.eventName==='Delivered'),bs=events.filter(x=>x.eventName==='BatchCompleted');
 requireThat(ds.length===plan[e.batch].length&&bs.length===1,'空投事件数量不符。');
 const same=a=>equal(a.sender,ACCOUNT)&&equal(a.token,TOKEN)&&equal(a.batchId,batchId(e.batch));
 requireThat(same(bs[0].args)&&bs[0].args.count===BigInt(ds.length)&&bs[0].args.total===BigInt(ds.length)*AMOUNT,'汇总事件不符。');
 const tax=AMOUNT*3n/100n;
 const booked=ds.map((x,i)=>{
  const a=x.args;
  requireThat(same(a)&&equal(a.recipient,plan[e.batch][i])&&a.requested===AMOUNT,'逐地址发放对象或发送额不符。');
  requireThat(a.received===AMOUNT||a.received===AMOUNT-tax,`第 ${e.batch+1} 批地址 序号 ${i+1} 实收 ${a.received}（最小单位），非全额或 3% 税后金额，禁止重发。`);
  return {address:a.recipient,received:a.received.toString()};
 });
 const taxed=booked.filter(r=>BigInt(r.received)!==AMOUNT);
 if(taxed.length){
  // A Delivered event alone is insufficient to accept a shortfall. Reconcile
  // the actual token Transfers to every recipient and the token tax collector.
  const transferAbi=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
  const transferTopic=keccak256(toHex('Transfer(address,address,uint256)'));
  const outgoing=new Map();
  for(const log of logs){
   if(!equal(log.address,TOKEN)||!equal(log.topics[0],transferTopic))continue;
   const {args}=decodeEventLog({abi:transferAbi,data:log.data,topics:log.topics,strict:true});
   if(!equal(args.from,ACCOUNT))continue;
   const to=args.to.toLowerCase();
   outgoing.set(to,(outgoing.get(to)??0n)+args.value);
  }
  requireThat(outgoing.size===booked.length+1
   && outgoing.get(TOKEN)===BigInt(taxed.length)*tax
   && booked.every(r=>outgoing.get(r.address.toLowerCase())===BigInt(r.received)),
   `第 ${e.batch+1} 批代币到账或税款流水不匹配，禁止重发。`);
 }
 return booked;
}
export async function persistThenBroadcast({journal,entry,raw,save,broadcast}){
 const hash=keccak256(raw);requireThat(!entry.hash||equal(entry.hash,hash),'恢复交易签名不一致。');entry.hash=hash;await save(journal);
 requireThat(equal(await broadcast(raw),hash),'广播返回哈希不一致。');return hash;
}

