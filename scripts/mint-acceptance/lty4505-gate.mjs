import {parseEther} from 'viem';
export const PRIOR_ID='0xac9a18928794cc41319f84d76541945aedd94c5902ff06faf3a8b2f10ce3cb24';
const PRIOR_SHA='5ce2cee1fcf50468caa9775d5e1252d173d2a916e41e5a8cd61aef56cdeb3a84';
const PRIOR_FIRST_FEE=136581294900000000n;
export function checkPredecessor(j){
 const ok=x=>{if(!x)throw new Error('上轮空投尚未通过最终核验。');};
 ok(j.id===PRIOR_ID&&j.sourceSha===PRIOR_SHA&&j.active===false&&j.account==='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa'&&j.token==='0xe6013abc2afedfa1846af1efe3ee4dbe63047777'&&Array.isArray(j.entries));
 const e=j.entries.filter(x=>x.kind==='send');
 ok(e.length===47&&e.every((x,i)=>x.batch===i)&&e.at(-1)===j.entries.at(-1));
 ok(j.entries.every((x,i)=>x.settled&&x.success&&/^\d+$/.test(x.feeWei)&&/^0x[\da-f]{64}$/.test(x.hash)&&Number.isSafeInteger(x.transaction?.nonce)&&x.transaction.nonce>=(i?j.entries[i-1].transaction.nonce+1:3257)));
 const tail=e.at(-1);ok(Number.isSafeInteger(tail.verifiedAt));
 return {tail,priorFees:j.entries.reduce((s,x)=>s+BigInt(x.feeWei),0n)};
}
export function limit(s,priorFees) {
 if(!/^0\.\d{1,8}$/.test(s)||parseEther(s)!==parseEther('0.05')||priorFees<0n||PRIOR_FIRST_FEE+priorFees+parseEther(s)>parseEther('0.20'))throw new Error('新轮 Gas 预算不符或会超过三轮合计 0.20 BNB。');
 return parseEther(s);
}
