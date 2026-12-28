import {parseEther} from 'viem';
export const PRIOR_ID='0xd663f23f6c6e919e3948e4a7ba84fb8168f1976c75072809bedbeb9f5e4f3b5f';
const PRIOR_SHA='a7927c020835dde45199178e0fe935cc4abefe33d1847b30f7320cf58c909ca5';
const PRIOR_FIRST_FEE=143342299320000000n;
export function checkPredecessor(j){
 const ok=x=>{if(!x)throw new Error('上轮空投尚未通过最终核验。');};
 ok(j.id===PRIOR_ID&&j.sourceSha===PRIOR_SHA&&j.active===false&&j.account==='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa'&&j.token==='0xe6013abc2afedfa1846af1efe3ee4dbe63047777'&&Array.isArray(j.entries));
 const e=j.entries.filter(x=>x.kind==='send');
 ok(e.length===91&&e.every((x,i)=>x.batch===i)&&e.at(-1)===j.entries.at(-1));
 ok(j.entries.every((x,i)=>x.settled&&x.success&&/^\d+$/.test(x.feeWei)&&/^0x[\da-f]{64}$/.test(x.hash)&&Number.isSafeInteger(x.transaction?.nonce)&&x.transaction.nonce>=(i?j.entries[i-1].transaction.nonce+1:3305)));
 const tail=e.at(-1);ok(Number.isSafeInteger(tail.verifiedAt)&&tail.hash==='0xcdf32f98c48a3b102fd7d40ab3aeebcf5fa86debfe7be1c671254c0fe933d9f5'&&tail.transaction.nonce===3396);
 const priorFees=j.entries.reduce((s,x)=>s+BigInt(x.feeWei),0n);ok(priorFees===14461146540000000n);return {tail,priorFees};
}
export function limit(s,priorFees) {
 if(!/^0\.\d{1,8}$/.test(s)||parseEther(s)!==parseEther('0.04')||priorFees<0n||PRIOR_FIRST_FEE+priorFees+parseEther(s)>parseEther('0.20'))throw new Error('新轮 Gas 预算不符或会超过四轮合计 0.20 BNB。');
 return parseEther(s);
}
