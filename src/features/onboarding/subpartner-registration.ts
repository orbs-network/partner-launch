import { isAddress, zeroAddress, type Address, type Hex } from "viem";
import { validateBuilderFee } from "./builder-fee.js";
import { isRecord } from "./terms-policy.js";

export const SUBPARTNER_CHAIN_ID = 42161;
export const SUBPARTNER_LANE = `global:${SUBPARTNER_CHAIN_ID}`;
export const SUBPARTNER_WINDOW_MS = 24 * 60 * 60 * 1000;
export const subpartnerIdPattern = /^SP-[0-9A-F]{24}$/;

export interface RegistrationConfig { chainId: number; contractAddress: Address }
export interface RegistrationValues {
  user: Address;
  partnerId: string;
  code: string;
  feeTenthsBps: number;
  timestamp: number;
}

export function readRegistrationConfig(data: unknown): RegistrationConfig {
  if (!isRecord(data) || typeof data.chainId !== "number" || `global:${data.chainId}` !== SUBPARTNER_LANE ||
    typeof data.contractAddress !== "string" || !isAddress(data.contractAddress) || data.contractAddress.toLowerCase() === zeroAddress)
    throw new Error("Dex ID signing configuration is unavailable. Try again.");
  return { chainId: data.chainId, contractAddress: data.contractAddress };
}

export function generateSubpartnerId(): string {
  return "SP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 24).toUpperCase();
}

export function registrationTypedData({ chainId, contractAddress }: RegistrationConfig, values: RegistrationValues) {
  return {
    domain: { name: "ProtocolTEE", version: "1", chainId, verifyingContract: contractAddress },
    primaryType: "RegisterSubpartner",
    types: { RegisterSubpartner: [
      { name: "user", type: "address" }, { name: "partnerId", type: "string" }, { name: "code", type: "string" },
      { name: "feeTenthsBps", type: "uint256" }, { name: "timestamp", type: "uint256" },
    ] },
    message: { ...values, feeTenthsBps: BigInt(values.feeTenthsBps), timestamp: BigInt(values.timestamp) },
  } as const;
}

export async function signSubpartnerRegistration(config: RegistrationConfig, user: Address, feeTenthsBps: number,
  sign: (typedData: ReturnType<typeof registrationTypedData>) => Promise<Hex>, code = generateSubpartnerId()) {
  if (validateBuilderFee(feeTenthsBps)) throw new Error("Check your trading fee share before signing.");
  const values = { user, partnerId: "global", code, feeTenthsBps, timestamp: Date.now() };
  const signature = await sign(registrationTypedData(config, values));
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) throw new Error("Your wallet returned an invalid signature. Sign again.");
  return { code: values.code, body: JSON.stringify({ ...values, signature }) };
}
