import {parseEther} from 'viem';
export const PREV_FEES=136581294900000000n;
const PRIOR_ID='0xf0a5e97831fd910c9d2b60bb7fb03ce22ead05ecaefffedfd2aeca1a6b37bde7';
const PRIOR_TAIL='0x53b31027b2f09ced0b621efbcd2829738e7886f011e08acf1dc1f7540b0922cb';
export function checkPredecessor(j){
 const go=ok=>{if(!ok)throw new Error('上一轮账本未通过最终校验。');};
 go(j.id===PRIOR_ID&&j.active===false&&Array.isArray(j.entries));
 const e=j.entries.filter(x=>x.kind==='send');
 go(e.length===844&&e.every((x,i)=>x.batch===i)&&e.at(-1).hash===PRIOR_TAIL);
 go(j.entries.every(x=>x.settled===true&&x.success===true&&/^\d+$/.test(x.feeWei)));
 const fees=j.entries.reduce((s,x)=>s+BigInt(x.feeWei),0n);
 go(fees===PREV_FEES);return fees;
}
export function checkBudget(t){
 if(!/^0\.\d{1,8}$/.test(t)||parseEther(t)!==parseEther('0.06341870')||PREV_FEES+parseEther(t)>parseEther('0.2'))throw new Error('续发 Gas 上限必须固定为 0.06341870 BNB。');
 return parseEther(t);
}
