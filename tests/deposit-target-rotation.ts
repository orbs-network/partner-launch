import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { depositTargetOptions, recordPaymentTarget } from "../src/features/onboarding/deposit-target-query";

const client = new QueryClient();
const previous = globalThis.fetch;
const original = "0x1111111111111111111111111111111111111111";
const replacement = "0x2222222222222222222222222222222222222222";
let current = original;
const requests: number[] = [];
globalThis.fetch = async url => {
  const chainId = Number(new URL(String(url), "http://localhost").searchParams.get("chainId"));
  requests.push(chainId);
  return Response.json({ chainId, rollup: current, token: original, decimals: 6 });
};
try {
  const selection = client.prefetchQuery(depositTargetOptions(42161));
  assert.equal((await recordPaymentTarget(client, 42161)).rollup, original);
  await selection;
  current = replacement;
  assert.equal((await recordPaymentTarget(client, 42161)).rollup, original);
  assert.equal((await recordPaymentTarget(client, 8453)).rollup, replacement);
  assert.equal((await recordPaymentTarget(client, 42161)).rollup, original);
  client.setQueryData(depositTargetOptions(42161).queryKey, old => old && ({ ...old, expiresAt: 0 }));
  await assert.rejects(recordPaymentTarget(client, 42161), /Refresh the page/);
  assert.deepEqual(requests, [42161, 8453]);
} finally { client.clear(); globalThis.fetch = previous; }
