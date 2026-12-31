import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
export const PRIOR_ID='0x262a0486637cc83a1049824e171c1e5f85594fdc375a31246a255838dd1db694';
export const PRIOR_HASH='0xe6f806754edfc395fb44e83cd4b99ff9db94eea56ef9801d0f223fc4be772851';
export const PRIOR_HEX='d5f5b0de17459f5ce709b8c89d058b741ddedff9836c646bd65178b948b5d310';
export function checkPredecessor(j){
 const ok=x=>{if(!x)throw new Error('原30496任务暂停检查点不符，禁止发送。');};
 ok(j.format==='lty30496-mixed-v2'&&j.active===true&&j.pending===false&&j.recipients===16620&&j.batches===788&&j.gasWei==='56180904600000000'&&j.lastHash===PRIOR_HASH&&createHash('sha256').update(j.payload).digest('hex')===PRIOR_HEX);
 const decoded=JSON.parse(gunzipSync(Buffer.from(j.payload,'base64')));const es=decoded.entries;const tail=es.at(-1);ok(decoded.account==='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa'&&decoded.token==='0xe6013abc2afedfa1846af1efe3ee4dbe63047777'&&es.length===789&&es.every(e=>e.settled===true&&e.success===true)&&tail.hash===PRIOR_HASH&&tail.transaction.nonce===4270&&tail.batch===787);
 return {tail,priorFees:BigInt(j.gasWei)};
}
export function limit(s,priorFees=56180904600000000n){if(s!=='0.015'||priorFees!==56180904600000000n||priorFees+15000000000000000n>150000000000000000n)throw new Error('Gas总预算不符。');return 15000000000000000n;}
