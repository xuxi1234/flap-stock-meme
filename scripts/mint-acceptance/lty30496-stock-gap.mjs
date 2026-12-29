export const LTY347_HASH='0x5291158aec49c9c2ed2ad555a6514c5f28beaf84bac862184dc738651e12ee01';
export const STOCK_TXS=Object.freeze(["0xadddecc20f46ca5a489046fc150757ad60f453825e7f7a9ee815536d0c52d60c","0xabeeb1379ba3c296e1ef692084a12e4523ced286115a76a082c90992c03ac06d","0xeb694f21db30713553cdd2a64d825fc3091f8477ee62115b9bb5653b0bd262e5","0x341c356adbd37a1b8ebe083c591fae2d3f8471bdcdab89254e5cd5cc9b1fbae8","0x461f7edf1a5a9f5e7d3a7eac1e0158869875fb75c905ba2177784d313a17075f","0x6889643dc5411dd1dcb49d19f2fd92e4bfa209aa0953d5a3ee4f2a903e116ccc","0x8d174873278c6fdeb0a919f2f14585e28ab40e9d70280b8886314e54fcb0eb20","0xe2eca28f86f59c577e07ae26c07c065f896aaa3265cc021d1056e4d6dfacf2d4","0x95151b8ff72d29cc7e8dc4af1918a3d8f30f639a514f907e41aeb4c291f27bc7","0x8e0fada8fe3cfa3e4cfcad9f55712d91e2271c4cfaeb3fbc9ea78c7187d1bd40","0x05b4dbb063c1bd1fa91f1fc04a330d2dc941bab0516ce6ffd9f784a2bc5dd193"]);
export const FIRST_RESUME=3830;
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export const isGapBoundary=e=>Boolean(e?.kind==='send'&&e.batch===346&&e.settled===true&&e.success===true&&eq(e.hash,LTY347_HASH)&&e.transaction?.nonce===3818);
export const expectedNonce=(prev,base)=>isGapBoundary(prev)?FIRST_RESUME:prev?prev.transaction.nonce+1:base;
const check=(b,msg)=>{if(!b)throw Error(msg);};
export async function verifyStockGap(clients,{account,stock,distributor,selector,confirm}){
 check(clients.length===2&&STOCK_TXS.length===11&&new Set(STOCK_TXS).size===11,'蝴蝶股票间隔配置错误');
 const pad=s=>s.replace(/^0x/,'').padStart(64,'0');
 const approve='0x095ea7b3'+pad(distributor)+pad((1000n*10n**18n).toString(16));
 for(const [i,hash] of STOCK_TXS.entries()){
  const to=i===0?stock:distributor;
  const views=await Promise.all(clients.map(c=>Promise.all(['eth_getTransactionByHash','eth_getTransactionReceipt'].map(method=>c.request({method,params:[hash]})))));
  for(const [t,r] of views){
   check(t&&r&&eq(t.hash,hash)&&eq(r.transactionHash,hash)&&eq(t.from,account)&&eq(r.from,account)&&eq(t.to,to)&&eq(r.to,to)&&eq(t.blockHash,r.blockHash)&&r.status==='0x1'&&BigInt(t.chainId)===56n&&BigInt(t.nonce)===BigInt(3819+i)&&BigInt(t.value)===0n,'蝴蝶股票交易与已授权的间隔不符');
   check(i===0?eq(t.input,approve):eq(t.input?.slice(0,74),selector+pad(stock)),'蝴蝶股票合约调用与任务不符');
  }
  const [[t0,r0],[t1,r1]]=views;
  check(eq(t0.input,t1.input)&&eq(r0.blockHash,r1.blockHash)&&eq(r0.blockNumber,r1.blockNumber)&&eq(r0.gasUsed,r1.gasUsed)&&eq(r0.effectiveGasPrice,r1.effectiveGasPrice),'蝴蝶股票双节点回执不一致');
  await confirm(clients,r0);
 }
 return true;
}
