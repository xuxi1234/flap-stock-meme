export const PRIOR_ID='0x01bfb434db34da6faa210069bc3bb3118acaa72e811f8d2633a0b27d4b39f46b';
const PRIOR_SHA='396b6f333aeb6268b84e23d5078ee67bfadc24e61be44abbfd9d689504a10149';
export function checkPredecessor(j){
 const ok=x=>{if(!x)throw new Error('上轮空投尚未通过最终核验。');};
 ok(j.id===PRIOR_ID&&j.sourceSha===PRIOR_SHA&&j.active===false&&j.account==='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa'&&j.token==='0xe6013abc2afedfa1846af1efe3ee4dbe63047777'&&Array.isArray(j.entries));
 const e=j.entries.filter(x=>x.kind==='send');
 ok(e.length===73&&e.every((x,i)=>x.batch===i)&&e.at(-1)===j.entries.at(-1));
 ok(j.entries.every((x,i)=>x.settled&&x.success&&/^\d+$/.test(x.feeWei)&&/^0x[\da-f]{64}$/.test(x.hash)&&Number.isSafeInteger(x.transaction?.nonce)&&x.transaction.nonce>=(i?j.entries[i-1].transaction.nonce+1:3397)));
 const tail=e.at(-1);ok(Number.isSafeInteger(tail.verifiedAt));return {tail};
}
