export function remainderPlan(original,priority2417,priority1460){
 const norm=x=>x.map(a=>a.toLowerCase());
 const orig=norm(original),a=norm(priority2417),b=norm(priority1460);
 if(orig.length!==30496||new Set(orig).size!==30496||a.length!==2417||new Set(a).size!==2417||b.length!==1460||new Set(b).size!==1460)throw Error('名单长度不符，禁止发送。');
 const excluded=new Set([...a,...b]),unpaid=orig.slice(16620);
 const addresses=unpaid.filter(x=>!excluded.has(x)),overlap=unpaid.length-addresses.length;
 if(!addresses.length||addresses.some(x=>excluded.has(x))||new Set(addresses).size!==addresses.length||addresses.length+overlap!==13876)throw Error('剩余名单核对不符。');
 const plan=Array.from({length:Math.ceil(addresses.length/200)},(_,i)=>addresses.slice(i*200,(i+1)*200));
 return {addresses,plan,overlap};
}
