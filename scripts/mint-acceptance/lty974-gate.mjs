import {createHash} from 'node:crypto';
import {keccak256,toHex} from 'viem';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const PREV_BATCH_ID=keccak256(toHex('0xae1e7c11e09fdbbb58a12e93b3e7e9aad58d0468819ee266df2eddfc14157427:68'));
export function checkFinal(j){
 const ok=x=>{if(!x)throw new Error('上一轮30496检查点不符，禁止发送。');};
 ok(createHash('sha256').update(JSON.stringify(canonical(j))).digest('hex')==='a228943c326fe1a495beeb65b76d1897157b7ca34fc9406462c83ee9b6432b79');
 const tail=j.entries.at(-1),fees=j.entries.reduce((a,e)=>a+BigInt(e.feeWei),0n);
 ok(j.active===false&&j.entries.length===70&&j.entries.filter(e=>e.kind==='send').length===69&&j.entries.every(e=>e.settled===true&&e.success===true)&&tail.hash==='0xa69447f41d5d091556d13858cdc50ee7cc9e52feedbf4b6992a560a0593a10e7'&&tail.transaction.nonce===4364&&tail.verifiedAt===1798822555&&fees===43135827480000000n);
 return {tail,fees};
}
export function limit(s,fees){if(s!=='0.005'||fees!==43135827480000000n||67210234320000000n+fees+5000000000000000n>150000000000000000n)throw new Error('Gas总预算不符。');return 5000000000000000n;}
