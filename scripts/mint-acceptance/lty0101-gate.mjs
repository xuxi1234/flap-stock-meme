import {createHash} from 'node:crypto';
import {keccak256,toHex} from 'viem';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const PREV_BATCH_ID=keccak256(toHex('0xaa2d131bdf3df7aa6c1fbe4e78386f2aa96e81ef8d1c929f812cfda410b02213:12'));
export function checkPrior2417(j){
 const ok=x=>{if(!x)throw new Error('上一轮2417检查点不符，禁止发送。');};
 ok(createHash('sha256').update(JSON.stringify(canonical(j))).digest('hex')==='60db8e76c081b7e18b1949de9f4a5d0f46938ddcf035b2e2585b42e61d135b9e');
 const tail=j.entries.at(-1),fees=j.entries.reduce((a,e)=>a+BigInt(e.feeWei),0n);
 ok(!j.active&&j.entries.length===15&&j.entries.every(e=>e.settled===true&&e.success===true)&&tail.hash==='0x12affd3439e938edda9362d8d5427ace0e6f9a463367fe2e614999ebed793153'&&tail.transaction.nonce===4285&&fees===7602569400000000n);
 return {tail,fees};
}
export function limit(s,priorFees){if(s!=='0.01'||priorFees!==63783474000000000n||priorFees+10000000000000000n>150000000000000000n)throw new Error('Gas总预算不符。');return 10000000000000000n;}
