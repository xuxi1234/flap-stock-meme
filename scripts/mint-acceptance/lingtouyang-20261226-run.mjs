import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Interface, Wallet, keccak256, parseUnits, formatEther } from 'ethers';
import { TOKEN,SENDER,BATCH,digest,parseList,batchAt,remainingDelay,requireMatchingState } from './core.mjs';
const send=process.argv.includes('--send');
const ledger=process.env.LEDGER_DIR;
if (!ledger) throw Error('Missing ledger directory');
const statePath=`${ledger}/state.json`;
const ledgerRef='refs/heads/automation/lingtouyang-20261226-ledger';
const csv=fs.readFileSync('data/recipients.csv','utf8');
const recipients=parseList(csv),report=JSON.parse(fs.readFileSync('data/merge-report.json'));
if(digest(csv)!==report.recipients_sha256||recipients.length!==470||report.recipients!==470)throw Error('Recipient manifest mismatch');
const id=digest(JSON.stringify({chain:56,token:TOKEN,sender:SENDER,amount:'1',csv}));
const abi=new Interface(['function decimals() view returns(uint8)','function symbol() view returns(string)','function balanceOf(address) view returns(uint256)','function transfer(address,uint256) returns(bool)','event Transfer(address indexed from,address indexed to,uint256 value)']);
const urls=(process.env.RPC_URLS||'https://bsc-dataseed-public.bnbchain.org,https://bsc-dataseed.bnbchain.org,https://bsc-dataseed1.bnbchain.org').split(',').map(x=>x.trim()).filter(Boolean);
let cursor=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(method,params){
 for(let round=0;round<3;round++){
  for(let j=0;j<urls.length;j++){
   const url=urls[cursor++%urls.length];
   try{
    const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});
    if(!res.ok)continue;
    const data=await res.json();
    if(data.error)continue;
    if('result' in data)return data.result;
   }catch{}
  }
  await sleep(1000*(round+1));
 }
 throw Error(`Public RPC unavailable for ${method}; stopped without changing transaction nonce`);
}
async function call(name,args=[]){return abi.decodeFunctionResult(name,await rpc('eth_call',[{to:TOKEN,data:abi.encodeFunctionData(name,args)},'latest']))[0];}
let state=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,'utf8')):{version:2,id,offset:0,transactions:[],batch:null,halted:null};
requireMatchingState(state,id);
if(state.version!==2)throw Error('Unexpected journal version');
function git(args){return execFileSync('git',['-C',ledger,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();}
function persist(){
 fs.writeFileSync(`${statePath}.tmp`,JSON.stringify(state,null,2)+'\n');fs.renameSync(`${statePath}.tmp`,statePath);
 if(send){
  git(['add','state.json']);
  if(git(['status','--porcelain','--','state.json']))git(['commit','-m',`checkpoint ${state.offset}/${recipients.length} [skip ci]`]);
  // Must succeed BEFORE any signed transaction is broadcast. A push failure stops sending.
  git(['push','origin',`HEAD:${ledgerRef}`]);
 }
}
function halt(reason){state.halted=reason;persist();throw Error(reason);}
async function receiptFor(tx,raw){
 const deadline=Date.now()+240000;
 while(Date.now()<deadline){
  const r=await rpc('eth_getTransactionReceipt',[tx.hash]);
  if(r){
   if(BigInt(r.status)!==1n)halt(`Transaction reverted: ${tx.hash}`);
   const height=BigInt(await rpc('eth_blockNumber',[]));
   if(height<BigInt(r.blockNumber)+2n){await sleep(1500);continue;}
   const second=await rpc('eth_getTransactionReceipt',[tx.hash]);
   if(!second||second.blockHash!==r.blockHash)continue;
   let credited=0n;
   for(const log of r.logs||[]){
    if(log.address.toLowerCase()!==TOKEN)continue;
    try{const p=abi.parseLog(log);if(p?.name==='Transfer'&&p.args.to.toLowerCase()===tx.recipient)credited+=p.args.value;}catch{}
   }
   if(credited!==BigInt(tx.amount))halt(`Recipient credited unexpected amount (possible transfer tax): ${tx.hash}. No automatic top-up.`);
   return {blockNumber:r.blockNumber,blockHash:r.blockHash,gasUsed:r.gasUsed};
  }
  // Rebroadcast EXACT saved bytes only. Timeout never allocates a new nonce.
  try{await rpc('eth_sendRawTransaction',[raw]);}catch{}
  await sleep(1500);
 }
 throw Error(`Pending transaction ${tx.hash}; rerun to reconcile the same transaction`);
}
async function main(){
 console.log(`Recipients ${recipients.length}; batches ${Math.ceil(recipients.length/BATCH)}; total ${recipients.length} tokens`);
 for(const url of urls){
  const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]}),signal:AbortSignal.timeout(12000)}).then(r=>r.json()).catch(()=>null);
  if(res?.result&&BigInt(res.result)!==56n)throw Error('Wrong chain RPC');
 }
 if(BigInt(await rpc('eth_chainId',[]))!==56n)throw Error('Wrong chain');
 if(await rpc('eth_getCode',[TOKEN,'latest'])==='0x')throw Error('Token contract missing');
 const decimals=Number(await call('decimals')),amount=parseUnits('1',decimals);
 console.log(`Token ${await call('symbol')} / decimals ${decimals}`);
 const balance=await call('balanceOf',[SENDER]);
 const bnb=BigInt(await rpc('eth_getBalance',[SENDER,'latest']));
 console.log(`Wallet BNB ${formatEther(bnb)}; token raw balance ${balance}`);
 if(!process.env.PRIVATE_KEY)throw Error('Missing FLAP_MINT_PRIVATE_KEY repository secret');
 const wallet=new Wallet(process.env.PRIVATE_KEY.trim());
 if(wallet.address.toLowerCase()!==SENDER)throw Error('FLAP_MINT_PRIVATE_KEY does not match required sender');
 if(!send){console.log('Wallet address matches. Read-only check passed. No transaction signed or sent.');return;}
 const sign=(recipient,nonce,gasLimit,gasPrice)=>wallet.signTransaction({type:0,chainId:56,nonce,to:TOKEN,data:abi.encodeFunctionData('transfer',[recipient,amount]),value:0n,gasLimit:BigInt(gasLimit),gasPrice:BigInt(gasPrice)});
 if(process.env.GITHUB_ACTIONS!=='true')throw Error('Run sending through the serialized GitHub workflow');
 // Recreate deterministic signatures in memory only; commit hashes and parameters, never signed bytes.
 for(const [i,t] of state.transactions.entries()){
  if(t.recipient!==recipients[i]||t.amount!==amount.toString()||!Number.isSafeInteger(t.nonce)||t.nonce<0||BigInt(t.gasPrice)<=0n||BigInt(t.gasPrice)>parseUnits('1','gwei')||BigInt(t.gasLimit)<=0n||BigInt(t.maximumFee)!==BigInt(t.gasLimit)*BigInt(t.gasPrice)||keccak256(await sign(t.recipient,t.nonce,t.gasLimit,t.gasPrice))!==t.hash)throw Error('Invalid journal transaction');
 }
 if(state.offset>state.transactions.length||state.offset>recipients.length||state.transactions.reduce((n,t)=>n+BigInt(t.maximumFee),0n)>parseUnits('0.05','ether'))throw Error('Invalid checkpoint offset');
 while(state.offset<recipients.length){
  if(!state.batch){
   if(state.lastBatchStarted)await sleep(remainingDelay(state.lastBatchStarted,Date.now()));
   const selected=batchAt(recipients,state.offset);
   if(await call('balanceOf',[SENDER])<amount*BigInt(recipients.length-state.offset))throw Error('Insufficient token balance for remaining recipients');
   const latest=Number(BigInt(await rpc('eth_getTransactionCount',[SENDER,'latest'])));
   const pending=Number(BigInt(await rpc('eth_getTransactionCount',[SENDER,'pending'])));
   if(latest!==pending)throw Error('Sender has other pending transactions; wait before retrying');
   if(state.transactions.length&&latest!==state.transactions.at(-1).nonce+1)throw Error('Wallet nonce changed outside campaign; manual review required');
   const price=BigInt(await rpc('eth_gasPrice',[]));
   if(price<=0n||price>parseUnits('1','gwei'))throw Error('Gas price exceeds 1 gwei cap');
   const prepared=[];
   for(let i=0;i<selected.length;i++){
    const recipient=selected[i],data=abi.encodeFunctionData('transfer',[recipient,amount]);
    const estimated=BigInt(await rpc('eth_estimateGas',[{from:SENDER,to:TOKEN,data,value:'0x0'}]));
    const gasLimit=(estimated*130n+99n)/100n;
    const raw=await sign(recipient,latest+i,gasLimit,price);
    prepared.push({recipient,nonce:latest+i,amount:amount.toString(),gasLimit:gasLimit.toString(),gasPrice:price.toString(),hash:keccak256(raw),maximumFee:(gasLimit*price).toString(),status:'prepared'});
   }
   const maximumTotal=[...state.transactions,...prepared].reduce((n,t)=>n+BigInt(t.maximumFee),0n);
   if(maximumTotal>parseUnits('0.05','ether'))throw Error('Campaign gas budget exceeds 0.05 BNB cap');
   const fees=prepared.reduce((n,t)=>n+BigInt(t.maximumFee),0n);
   if(BigInt(await rpc('eth_getBalance',[SENDER,'latest']))<fees)throw Error('Insufficient BNB gas');
   state.batch={start:state.offset,end:state.offset+selected.length,startedAt:Date.now()};
   state.lastBatchStarted=state.batch.startedAt;state.transactions.push(...prepared);persist();
  }
  console.log(`Processing batch ${state.batch.start+1}-${state.batch.end}`);
  while(state.offset<state.batch.end){
   const tx=state.transactions[state.offset];
   const raw=await sign(tx.recipient,tx.nonce,tx.gasLimit,tx.gasPrice);
   if(keccak256(raw)!==tx.hash)throw Error('Saved transaction hash mismatch');
   tx.receipt=await receiptFor(tx,raw);tx.status='confirmed';state.offset++;
   console.log(`Confirmed ${state.offset}/${recipients.length}: ${tx.hash}`);
   if(state.offset%10===0||state.offset===state.batch.end)persist();
  }
  state.batch=null;persist();
 }
 console.log('COMPLETE: all recipients confirmed');
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,`\n已完成 ${state.offset}/${recipients.length} 个地址，每地址 1 枚。\n`);
}
main().catch(e=>{console.error(e.message?.includes('PRIVATE_KEY')?e.message:'Stopped: '+(e.shortMessage||e.message||'unknown error').slice(0,400));process.exitCode=1;});
