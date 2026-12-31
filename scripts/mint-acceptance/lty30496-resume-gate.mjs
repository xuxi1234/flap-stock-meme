import {createHash} from 'node:crypto';
import {keccak256,toHex} from 'viem';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const PREV_BATCH_ID=keccak256(toHex('0x60d536569e12955fdf1906f8301dab4d68f1df5bfdb55343251d5925a3a25d78:7'));
export function checkPrior1460(j){
 const ok=x=>{if(!x)throw Error('上一轮1460检查点不符，禁止发送。');};
 ok(createHash('sha256').update(JSON.stringify(canonical(j))).digest('hex')==='be5f74d742b079352e42de64448f35d29002e9003c6dbae95b76de3171f08a69');
 const tail=j.entries.at(-1),fees=j.entries.reduce((a,e)=>a+BigInt(e.feeWei),0n);
 ok(!j.active&&j.entries.length===9&&j.entries.every(e=>e.settled===true&&e.success===true)&&tail.hash==='0xbdc64a906f1709cc180c75d7f5b0e42e453338f3eb26776d3991ece28d9c86e8'&&tail.transaction.nonce===4294&&fees===3426760320000000n);
 return {tail,fees};
}
export function limit(s,priorFees){if(s!=='0.08278976568'||priorFees!==67210234320000000n||priorFees+82789765680000000n!==150000000000000000n)throw Error('原0.15 BNB累计上限不符。');return 82789765680000000n;}
