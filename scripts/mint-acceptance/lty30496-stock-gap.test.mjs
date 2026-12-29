import assert from 'node:assert/strict';
import test from 'node:test';
import {expectedNonce,isGapBoundary,verifyStockGap,LTY347_HASH,STOCK_TXS} from './lty30496-stock-gap.mjs';
const prior={kind:'send',batch:346,settled:true,success:true,hash:LTY347_HASH,transaction:{nonce:3818}};
test('permits only a single exact boundary after confirmed batch 347',()=>{
 assert.equal(isGapBoundary(prior),true);
 assert.equal(expectedNonce(prior,0),3830);
 for(const bad of [{...prior,hash:'0x1'},{...prior,settled:false},{...prior,success:false},{...prior,batch:345},{...prior,transaction:{nonce:3817}}]){
  assert.equal(isGapBoundary(bad),false);assert.equal(expectedNonce(bad,0),bad.transaction.nonce+1);
 }
 assert.equal(expectedNonce({transaction:{nonce:3830}},0),3831);
 assert.equal(expectedNonce(undefined,12),12);
});
const account='0x74a7d3198905c3b4ba53574c2dffef3aa4e569aa', stock='0x4b112e1ed0c0cb332d2b39e5dae3bba882f67777', distributor='0x369890cb7a233be14d33fd4265b26afadce00bc0';
const pad=s=>s.replace(/^0x/,'').padStart(64,'0');
function rpc(tamper){
 return {request:async({method,params:[hash]})=>{
   const i=STOCK_TXS.indexOf(hash);assert.ok(i>=0);const to=i===0?stock:distributor;
   const t={hash,from:account,to,blockHash:'0xa',chainId:'0x38',nonce:'0x'+(3819+i).toString(16),value:'0x0',input:i===0?'0x095ea7b3'+pad(distributor)+pad((1000n*10n**18n).toString(16)):'0x11111111'+pad(stock)};
   const r={transactionHash:hash,blockNumber:'0x80',blockHash:'0xa',status:'0x1',from:account,to,gasUsed:'0x3',effectiveGasPrice:'0x4'};
   return tamper?.(method,i,t,r)??(method==='eth_getTransactionByHash'?t:r);
 }};
}
test('11 pinned contiguous receipts must succeed and match on both nodes',async()=>{
 await verifyStockGap([rpc(),rpc()],{account,stock,distributor,selector:'0x11111111',confirm:async()=>true});
 for(const fn of [(m,i,t,r)=>i===3&&m==='eth_getTransactionByHash'?{...t,nonce:'0x0'}:null,(m,i,t,r)=>i===8&&m==='eth_getTransactionReceipt'?{...r,status:'0x0'}:null,(m,i,t,r)=>i===0&&m==='eth_getTransactionByHash'?{...t,input:'0x'}:null]){
  await assert.rejects(verifyStockGap([rpc(),rpc(fn)],{account,stock,distributor,selector:'0x11111111',confirm:async()=>true}));
 }
});
