import {parseEther} from 'viem';
export function budgetFor(input) {
 if (!/^0\.\d{1,8}$/.test(input) || parseEther(input)!==parseEther('0.15')) throw new Error('本轮硬上限必须为 0.15 BNB。');
 return parseEther(input);
}
// Conservative whole-run estimate. 720,000 gas per 10-recipient send (including short final batch)
// plus up to 100,000 gas for the allowance operation, at 120% of network quote.
export function requiredFuelWei(batches, price) {
 if (!Number.isSafeInteger(batches) || batches<0 || typeof price!=='bigint' || price<=0n) throw new Error('Gas 报价或剩余批数无效。');
 return batches===0?0n:(BigInt(batches)*720000n+100000n)*(price*120n/100n);
}
