import {createHash} from 'node:crypto';
export const CUTOVER=742, PREFIX_COUNT=7420, PREFIX_ENTRIES=743, FINAL_COUNT=30496;
const stop=(ok,msg)=>{if(!ok)throw new Error(msg);};
export function buildPlan(a){
 stop(a.length===FINAL_COUNT,'固定名单长度错误');
 return [...Array.from({length:CUTOVER},(_,i)=>a.slice(i*10,(i+1)*10)),...Array.from({length:Math.ceil((a.length-PREFIX_COUNT)/200)},(_,i)=>a.slice(PREFIX_COUNT+i*200,PREFIX_COUNT+(i+1)*200))];
}
export function covered(p,n){stop(Number.isSafeInteger(n)&&n>=0&&n<=p.length,'批数无效');return p.slice(0,n).reduce((sum,b)=>sum+b.length,0);}
export const intervalFor=i=>i<CUTOVER?180:1200;
export function estimateFuel(batches,price){
 stop(Number.isSafeInteger(batches)&&batches>=0&&typeof price==='bigint'&&price>0n,'Gas报价或批数无效');
 return batches===0?0n:(BigInt(batches)*13500000n+100000n)*(price*120n/100n);
}
export const FROZEN_PREFIX_SHA='862fec695bfbc466c3bd7b5e12ac61d0274a593d39dda49a2850d0c8d714f435';
export const FROZEN_LAST='0xa966728f8c01e92893231373a89ecfa2d4f2cf276deb623706037db1e23be995';
export function assertFrozenPrefix(entries){
 stop(Array.isArray(entries)&&entries.length>=PREFIX_ENTRIES,'缺少冻结的旧任务账本');
 const prefix=entries.slice(0,PREFIX_ENTRIES).map(({received,...e})=>{const {data,...transaction}=e.transaction;return {...e,transaction};});
 stop(prefix.at(-1).hash===FROZEN_LAST&&prefix.every(e=>e.settled===true&&e.success===true),'旧任务未完整确认');
 stop(createHash('sha256').update(JSON.stringify(prefix)).digest('hex')===FROZEN_PREFIX_SHA,'已核实旧任务前缀不匹配，禁止继续');
}
