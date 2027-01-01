import {createHash} from 'node:crypto';
import {keccak256,toHex} from 'viem';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const PREV_BATCH_ID=keccak256(toHex('0x3c5edbd9326dc89eb1a89c4d53c42032765d97711adc7c5a474cbdab0509d7a3:4'));
export function checkFinal(j){
 const ok=x=>{if(!x)throw new Error('上一轮974检查点不符，禁止发送。');};
 ok(createHash('sha256').update(JSON.stringify(canonical(j))).digest('hex')==='604685c92607690e153c8fc0696586e69252bda083afaa06fa00ad5b8b6cd3e7');
 const tail=j.entries.at(-1),fees=j.entries.reduce((a,e)=>a+BigInt(e.feeWei),0n);
 ok(j.active===false&&j.entries.length===6&&j.entries.filter(e=>e.kind==='send').length===5&&j.entries.every(e=>e.settled===true&&e.success===true)&&tail.hash==='0x025a0e2219bf0f4e4ae89b65cddef43485fcd907078e23b67b984aed4aa0ddfd'&&tail.transaction.nonce===4370&&tail.verifiedAt===1798828683&&fees===2333484420000000n);
 return {tail,fees};
}
export function limit(s,fees){if(s!=='0.025'||fees!==2333484420000000n||110346061800000000n+fees+25000000000000000n>150000000000000000n)throw new Error('Gas总预算不符。');return 25000000000000000n;}
