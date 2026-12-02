import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, padHex, parseUnits } from "viem";
import { createServer } from "vite";

test("a recovered deposit must credit the same wallet, contract and configured amount", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { matchesTradingDeposit, PERPS_DEPOSIT_AMOUNT } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const { depositAbi } = await vite.ssrLoadModule("/src/features/onboarding/funding.ts");
    const payer = "0x1111111111111111111111111111111111111111";
    const rollup = "0x2222222222222222222222222222222222222222";
    const other = "0x3333333333333333333333333333333333333333";
    assert.equal(PERPS_DEPOSIT_AMOUNT, "0.1");
    const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, 6);
    const input = encodeFunctionData({ abi: depositAbi, functionName: "depositForAccount", args: [padHex(payer, { size: 32 }), amount] });
    const tx = { from: payer, to: rollup, input };
    assert.equal(matchesTradingDeposit(tx, payer, rollup, amount), true);
    assert.equal(matchesTradingDeposit({ ...tx, from: other }, payer, rollup, amount), false);
    assert.equal(matchesTradingDeposit({ ...tx, to: other }, payer, rollup, amount), false);
    assert.equal(matchesTradingDeposit(tx, other, rollup, amount), false);
    assert.equal(matchesTradingDeposit(tx, payer, rollup, amount + 1n), false);
    assert.equal(matchesTradingDeposit({ ...tx, input: "0x" }, payer, rollup, amount), false);
  } finally { await vite.close(); }
});

test("balance check blocks an insufficient deposit and skips unnecessary approval", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { depositNeedsApproval, InsufficientDepositBalanceError } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const preflight = { target: { decimals: 6 }, balance: 100_000n, allowance: 0n };
    assert.equal(depositNeedsApproval(preflight), true);
    assert.equal(depositNeedsApproval({ ...preflight, allowance: 100_000n }), false);
    assert.throws(() => depositNeedsApproval({ ...preflight, balance: 99_999n }), InsufficientDepositBalanceError);
  } finally { await vite.close(); }
});
