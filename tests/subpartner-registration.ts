import assert from "node:assert/strict";
import { recoverTypedDataAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { generateSubpartnerId, readRegistrationConfig, registrationTypedData, signSubpartnerRegistration } from "../src/features/onboarding/subpartner-registration";
import { subpartnerNotification } from "../server/subpartner-notification";

const wallet = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const contractAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const vector = { user: wallet.address, partnerId: "thena", code: "SP-9F2C4A7B1D3E5F60718293A4", feeTenthsBps: 25, timestamp: 1764720000000 };
assert.equal(await wallet.signTypedData(registrationTypedData({ chainId: 56, contractAddress }, vector)),
  "0xe199749797d2899b6212b8591d892c5cba0cc1d6c62bac4ad7501e42594bb5ed05e365408793510e9d3df2bd6ad45765ef025d2a1fe3fc613d259631ef452fe01c");
for (let i = 0; i < 1000; i++) assert.match(generateSubpartnerId(), /^SP-[0-9A-F]{24}$/);
assert.throws(() => readRegistrationConfig({ chainId: 56, contractAddress }));
const lane = readRegistrationConfig({ chainId: 42161, contractAddress });
const previousFetch = globalThis.fetch;
globalThis.fetch = async input => {
  assert.equal(String(input), "https://perps-api.orbs.network/api/v1/partner-registry?partner=global&chainId=42161");
  return Response.json({ schemaVersion: 1, lanes: [{ ...lane, partnerId: "global", status: "enabled", collateralAddress: wallet.address, collateralDecimals: 6 }] });
};
try {
  const signed = await signSubpartnerRegistration(lane, wallet.address, 25, data => wallet.signTypedData(data));
  const setup = { ownerWallet: wallet.address, affiliateId: signed.code, builderFeeTenthsBps: 25 };
  const original = JSON.parse(signed.body);
  const { proof } = await subpartnerNotification(signed.body, undefined, setup);
  assert.deepEqual(proof.message, { user: wallet.address, partnerId: "global", code: signed.code, feeTenthsBps: 25, timestamp: original.timestamp });
  assert.equal(proof.signature, original.signature);
  assert.equal(await recoverTypedDataAddress({
    ...registrationTypedData(lane, proof.message), signature: proof.signature,
  }), wallet.address);
  await assert.rejects(subpartnerNotification(signed.body, undefined, { ...setup, builderFeeTenthsBps: 26 }));
  await assert.rejects(subpartnerNotification(JSON.stringify({ ...original, feeTenthsBps: 26 }), undefined, { ...setup, builderFeeTenthsBps: 26 }), /signature/);
  await assert.rejects(subpartnerNotification(JSON.stringify({ ...original, timestamp: String(original.timestamp) }), undefined, setup));
} finally { globalThis.fetch = previousFetch; }
console.log("Historical subpartner IDs, signed JSON and registration signature vectors passed.");
