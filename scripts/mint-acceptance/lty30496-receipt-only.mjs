import { ACCOUNT,DISTRIBUTOR,artifact,batchId,completed,requireThat } from './lty30496-ten-core.mjs';
import { createRpcClients,reconcile,nonceCheck,inspect } from './lty30496-ten-run.mjs';
import { githubApi,openGitHubStore,STATE_BRANCH,REPOSITORY } from './lty30496-ten-store.mjs';
import { LTY347_HASH,isGapBoundary } from './lty30496-stock-gap.mjs';
import { requiredFuelWei } from './lty30496-ten-funding.mjs';
import {formatEther} from 'viem';
const expectedBlob='e2b76d55893b17b57f2723b4fd98e270fe77d83d';
const expectedGas=12655385760000000n;
async function main(){
 requireThat(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===REPOSITORY&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch'&&process.env.LTY_RECEIPT_ONLY==='true','只允许主分支手动补记回执。');
 requireThat(!process.env.FLAP_MINT_PRIVATE_KEY,'补记任务不可访问签名密钥。');
 const api=githubApi(process.env.GITHUB_TOKEN);
 const checkpoint='/contents/journal.json?ref='+encodeURIComponent(STATE_BRANCH);
 requireThat((await api('GET',checkpoint)).sha===expectedBlob,'原检查点已移动，停止并重新核对。');
 const store=await openGitHubStore({api,readOnly:false});
 const j=store.journal,e=j.entries.at(-1);
 requireThat(completed(j)===346&&j.entries.filter(x=>!x.settled).length===1&&e?.batch===346&&e?.transaction?.nonce===3818&&e?.hash===LTY347_HASH,'已保存尾部交易不符。');
 const clients=createRpcClients();
 await reconcile(clients,j,async value=>{
  requireThat(completed(value)===347&&isGapBoundary(value.entries.at(-1))&&value.entries.every(x=>x.settled&&x.success)&&value.entries.reduce((n,x)=>n+BigInt(x.feeWei??0),0n)===expectedGas,'第347批回执核验不符，不写入。');
  const flags=await Promise.all(clients.map(c=>c.readContract({address:DISTRIBUTOR,abi:artifact.abi,functionName:'completed',args:[ACCOUNT,batchId(346)]})));
  requireThat(flags.every(Boolean),'分发合约批次状态不符。');
  requireThat(await nonceCheck(clients,value)===3830,'钱包当前序号必须为3830。');
  requireThat((await api('GET',checkpoint)).sha===expectedBlob,'写入前原检查点已移动。');
  await store.save(value);
 });
 const saved=(await openGitHubStore({api,readOnly:true})).journal;
 requireThat(completed(saved)===347&&isGapBoundary(saved.entries.at(-1))&&saved.entries.every(x=>x.settled&&x.success)&&saved.entries.reduce((n,x)=>n+BigInt(x.feeWei??0),0n)===expectedGas,'重新读取未证实补记。');
 console.log('已补记第 347 批回执，3,470 个地址，本轮 Gas '+formatEther(expectedGas)+' BNB，无签名或广播。');
 const state=await inspect(clients);
 const price=(await Promise.all(clients.map(c=>c.getGasPrice()))).reduce((a,b)=>a>b?a:b);
 const fuel=requiredFuelWei(2703,price),cap=150000000000000000n-expectedGas;
 console.log('剩余预留 '+formatEther(fuel)+' BNB；钱包 '+formatEther(state.bnb)+' BNB；剩余预算 '+formatEther(cap)+' BNB；领头羊余额 '+formatEther(state.balance)+' 枚。');
 requireThat(state.bnb>=fuel&&cap>=fuel&&state.balance>=27026n*10n**18n,'回执已补记，但全量续跑余额或预算不足。');
}
main().catch(e=>{console.error(e instanceof Error&&/^[\u4e00-\u9fff]/.test(e.message)?e.message:'回执核验失败；未签名或广播。');process.exitCode=1;});
