import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { depositTargetOptions, recordPaymentTarget, registrationTarget } from "../src/features/onboarding/deposit-target-query";

const client = new QueryClient();
const previous = globalThis.fetch;
const original = "0x1111111111111111111111111111111111111111";
const replacement = "0x2222222222222222222222222222222222222222";
let current = original;
globalThis.fetch = async () => Response.json({ chainId: 42161, rollup: current, token: original, decimals: 6 });
try {
  await client.prefetchQuery(depositTargetOptions(42161));
  current = replacement;
  await assert.rejects(() => recordPaymentTarget(client, 42161), /Deposit settings changed/);
  assert.equal((await recordPaymentTarget(client, 42161)).rollup, replacement);
  assert.equal((await registrationTarget(client, 42161)).rollup, replacement);
  current = original;
  assert.equal((await registrationTarget(client, 42161)).rollup, original);
} finally { client.clear(); globalThis.fetch = previous; }
