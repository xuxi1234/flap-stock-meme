const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const READS=new Set(['eth_chainId','eth_blockNumber','eth_getBlockByNumber','eth_getCode','eth_call','eth_getBalance','eth_getTransactionCount','eth_getTransactionReceipt','eth_getTransactionByHash']);
export function limitedFetch({fetcher=fetch,wait=sleep,now=Date.now,spacing=500,attempts=4,onLimit=()=>{},onQuota=()=>console.log('RPC返回月度额度或计费限制；请在节点服务后台检查。')}={}){
 let tail=Promise.resolve(),lastStart=0;
 return (input,init)=>{
  let method='';try{method=JSON.parse(init?.body||'{}').method;}catch{}
  const work=async()=>{
   for(let attempt=0;attempt<attempts;attempt++){
    await wait(Math.max(0,lastStart+spacing-now()));lastStart=now();
    const response=await fetcher(input,init);
    let json;try{json=await response.clone().json();}catch{}
    const limited=response.status===429||json?.error?.code===429;
    if(!limited||!READS.has(method)||attempt===attempts-1)return response;
    const message=String(json?.error?.message||'');
    if(/monthly|monthly limit|billing|payment required|out of credits|quota exhausted/i.test(message)){onQuota();return response;}
    const after=Number(response.headers.get('retry-after'))||0;
    const delay=Math.max(2000*2**attempt,Math.min(10000,after*1000));
    onLimit({attempt:attempt+1,delay});await wait(delay);
   }
  };
  const result=tail.then(work);tail=result.then(()=>{},()=>{});return result;
 };
}
