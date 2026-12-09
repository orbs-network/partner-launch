import type { IncomingMessage, ServerResponse } from "node:http";
import { getAddress, isAddress, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { registryLanes } from "./partner-registry.js";

export async function resolvePerpsDepositTarget(chainId: number) {
  const lanes = (await registryLanes("global", chainId)).filter((value): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value) && (value as Record<string, unknown>).partnerId === "global" && String((value as Record<string, unknown>).chainId) === String(chainId) && (value as Record<string, unknown>).status === "enabled");
  if (lanes.length !== 1) throw new Error("Trading lane unavailable");
  const lane = lanes[0];
  if (typeof lane.contractAddress !== "string" || !isAddress(lane.contractAddress) || lane.contractAddress.toLowerCase() === zeroAddress || typeof lane.collateralAddress !== "string" || !isAddress(lane.collateralAddress) || lane.collateralAddress.toLowerCase() === zeroAddress || !Number.isInteger(lane.collateralDecimals) || Number(lane.collateralDecimals) < 0 || Number(lane.collateralDecimals) > 18) throw new Error("Invalid trading lane");
  return { chainId, rollup: getAddress(lane.contractAddress), token: getAddress(lane.collateralAddress), decimals: lane.collateralDecimals as number };
}

/** Resolve the current enabled global trading lane from the Perps registry. */
export async function perpsDepositTargetHandler(request: IncomingMessage, response: ServerResponse) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET" && request.method !== "POST") { response.setHeader("Allow", "GET, POST"); response.writeHead(405).end(); return; }
  const values = new URL(request.url ?? "/", "http://localhost").searchParams.getAll("chainId");
  const chainId = values.length === 1 && /^[1-9]\d*$/.test(values[0]) ? Number(values[0]) : 0;
  if (!Number.isSafeInteger(chainId) || !chainById(chainId)) { response.writeHead(400).end(JSON.stringify({ error: "Invalid network." })); return; }
  try {
    const target = await resolvePerpsDepositTarget(chainId);
    response.writeHead(200).end(JSON.stringify(target));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "Perps deposit configuration is unavailable for this network." })); }
}
