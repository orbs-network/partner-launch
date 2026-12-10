import { isStoredAffiliateId } from "../onboarding/affiliate-id";
import { isSpotFee } from "../onboarding/spot/spot-fee";
import { isAddress, isHash, zeroAddress } from "viem";
import { normalizeWorkspaceEdit, type WorkspaceEdit } from "./workspace-edit";
import { isStoredDexUrl } from "../../lib/dex-url";

interface RequestBase {
  id: string;
  savedAt: string;
  appName: string;
  status: "pending" | "ready" | "approved" | "created";
  ownerWallets?: string[];
  workspaceVersion?: number;
  approvalRevision?: number;
  deliveryPending?: true;
  notificationSkipped?: true;
  hasPendingEdit?: true;
  pendingEdit?: WorkspaceEdit;
}
export interface SpotRequest extends RequestBase {
  kind: "spot";
  integrationMode?: "ui" | "existing";
  partnerId?: string;
  feesWallet: string;
  feeTxHash?: string;
  spotNetworks?: { id: number; name: string }[];
  tradingFeeTenthsBps?: number;
  dexUrl?: string;
  notification?: "telegram";
}
export interface PerpsRequest extends RequestBase {
  kind: "perps";
  reviewOnly?: true;
  registrationExpiresAt?: number;
  registrationFee?: number;
  partnerId: string;
  affiliateId?: string;
  depositTxHash?: string;
  depositChainId?: number;
  integrationMode?: "ui" | "api";
  appUrl?: string;
  appUrlVersion?: number;
  chainIds: number[];
  revenueWallet: string;
  extraFeePercent?: string;
  notification?: "telegram";
}
export type PendingRequest = SpotRequest | PerpsRequest;

export function isReviewOnlyPerps(request: PendingRequest | undefined): request is PerpsRequest & { reviewOnly: true } {
  return request?.kind === "perps" && request.reviewOnly === true;
}

const text = (value: unknown, max: number): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const wallet = (value: unknown): value is string => typeof value === "string" && isAddress(value) && value.toLowerCase() !== zeroAddress;

/** Rebuild display-only records from allowed fields; never hydrate proofs or permissions. */
export function readRequest(value: unknown): PendingRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.reviewOnly !== undefined && (row.reviewOnly !== true || row.kind !== "perps" || row.status !== "pending")) return null;
  if (!text(row.id, 220) || !text(row.appName, 80) || !text(row.savedAt, 30) ||
    !Number.isFinite(Date.parse(row.savedAt)) || (row.status !== "pending" && row.status !== "ready" && row.status !== "approved" && !(row.kind === "perps" && row.status === "created")) ||
    (row.status === "ready" && (row.kind !== "perps" || (row.notification !== "telegram" && row.notificationSkipped !== true)))) return null;
  if (row.ownerWallets !== undefined && (!Array.isArray(row.ownerWallets) || row.ownerWallets.length > 11 || !row.ownerWallets.every(wallet))) return null;
  let pendingEdit: WorkspaceEdit | undefined;
  const savedPerpsId = row.kind === "perps" ? row.affiliateId ?? row.partnerId : undefined;
  try { if (row.pendingEdit !== undefined && row.pendingEdit !== null) pendingEdit = normalizeWorkspaceEdit(row.pendingEdit, typeof savedPerpsId === "string" ? savedPerpsId : undefined, true); }
  catch { return null; }
  if (pendingEdit && pendingEdit.product !== row.kind) return null;
  if (row.workspaceVersion !== undefined && (!Number.isSafeInteger(row.workspaceVersion) || (row.workspaceVersion as number) < 0)) return null;
  if (row.approvalRevision !== undefined && (!Number.isSafeInteger(row.approvalRevision) || (row.approvalRevision as number) < 0)) return null;
  const base: RequestBase = { id: row.id, appName: row.appName, savedAt: row.savedAt, status: row.status,
    ...(row.notificationSkipped === true ? { notificationSkipped: true } : {}),
    ...(Array.isArray(row.ownerWallets) ? { ownerWallets: row.ownerWallets as string[] } : {}),
    ...(typeof row.workspaceVersion === "number" ? { workspaceVersion: row.workspaceVersion } : {}), ...(typeof row.approvalRevision === "number" ? { approvalRevision: row.approvalRevision } : {}), ...(row.deliveryPending === true ? { deliveryPending: true as const } : {}), ...(row.hasPendingEdit === true ? { hasPendingEdit: true as const } : {}), ...(pendingEdit ? { pendingEdit } : {}) };
  if (row.kind === "spot" && wallet(row.feesWallet) &&
    (row.spotNetworks === undefined || (Array.isArray(row.spotNetworks) && row.spotNetworks.length > 0 && row.spotNetworks.length <= 100 && row.spotNetworks.every(item => item && typeof item === "object" && Number.isSafeInteger(item.id) && item.id > 0 && text(item.name, 100)) && new Set(row.spotNetworks.map(item => item.id)).size === row.spotNetworks.length)) &&
    (row.integrationMode === undefined || row.integrationMode === "ui" || row.integrationMode === "existing") &&
    (row.partnerId === undefined || text(row.partnerId, 80)) &&
    (row.tradingFeeTenthsBps === undefined || isSpotFee(row.tradingFeeTenthsBps)) &&
    (row.dexUrl === undefined || (typeof row.dexUrl === "string" && isStoredDexUrl(row.dexUrl)))) return { ...base, kind: "spot", feesWallet: row.feesWallet,
    ...(typeof row.feeTxHash === "string" && isHash(row.feeTxHash) ? { feeTxHash: row.feeTxHash } : {}),
    ...(row.integrationMode === "ui" || row.integrationMode === "existing" ? { integrationMode: row.integrationMode } : {}),
    ...(Array.isArray(row.spotNetworks) ? { spotNetworks: row.spotNetworks.map(item => ({ id: item.id as number, name: item.name as string })) } : {}),
    ...(isSpotFee(row.tradingFeeTenthsBps) ? { tradingFeeTenthsBps: row.tradingFeeTenthsBps } : {}),
    ...(typeof row.partnerId === "string" ? { partnerId: row.partnerId } : {}),
    ...(typeof row.dexUrl === "string" && row.dexUrl.trim() ? { dexUrl: row.dexUrl.trim() } : {}),
    ...(row.notification === "telegram" ? { notification: "telegram" as const } : {}) };
  if (row.kind !== "perps" || !text(row.partnerId, 80) || (row.affiliateId !== undefined && (typeof row.affiliateId !== "string" || !isStoredAffiliateId(row.affiliateId))) || !wallet(row.revenueWallet) ||
    (row.depositTxHash !== undefined && (typeof row.depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(row.depositTxHash) || !Number.isSafeInteger(row.depositChainId) || Number(row.depositChainId) <= 0)) ||
    !Array.isArray(row.chainIds) || !row.chainIds.length || row.chainIds.length > 30 ||
    !row.chainIds.every(id => Number.isSafeInteger(id) && id > 0) ||
    (row.integrationMode !== undefined && row.integrationMode !== "ui" && row.integrationMode !== "api") ||
    (row.appUrl !== undefined && (typeof row.appUrl !== "string" || !row.appUrl.trim() || !isStoredDexUrl(row.appUrl))) ||
    (row.appUrlVersion !== undefined && (!Number.isSafeInteger(row.appUrlVersion) || (row.appUrlVersion as number) < 0)) ||
    (row.extraFeePercent !== undefined && (typeof row.extraFeePercent !== "string" || !/^0\.(?:0\d{2}|100)$/.test(row.extraFeePercent)))) return null;
  if (row.reviewOnly === true) return { id: base.id, appName: base.appName, savedAt: base.savedAt, status: "pending",
    kind: "perps", reviewOnly: true, partnerId: row.partnerId, chainIds: [...new Set(row.chainIds as number[])], revenueWallet: row.revenueWallet,
    ...(row.notification === "telegram" ? { notification: "telegram" as const } : {}),
    ...(typeof row.extraFeePercent === "string" ? { extraFeePercent: row.extraFeePercent } : {}) };
  return { ...base, kind: "perps",
    ...(typeof row.registrationExpiresAt === "number" && Number.isSafeInteger(row.registrationExpiresAt) && typeof row.registrationFee === "number" && Number.isInteger(row.registrationFee) ? { registrationExpiresAt: row.registrationExpiresAt, registrationFee: row.registrationFee } : {}), ...(typeof row.affiliateId === "string" ? { affiliateId: row.affiliateId } : {}), ...(typeof row.depositTxHash === "string" && typeof row.depositChainId === "number" ? { depositTxHash: row.depositTxHash, depositChainId: row.depositChainId } : {}), ...(typeof row.appUrlVersion === "number" ? { appUrlVersion: row.appUrlVersion } : {}), ...(typeof row.appUrl === "string" ? { appUrl: row.appUrl } : {}), ...(row.integrationMode === "ui" || row.integrationMode === "api" ? { integrationMode: row.integrationMode } : {}), partnerId: row.partnerId, chainIds: [...new Set(row.chainIds as number[])], revenueWallet: row.revenueWallet,
    ...(row.notification === "telegram" ? { notification: "telegram" as const } : {}),
    ...(row.extraFeePercent === undefined ? {} : { extraFeePercent: row.extraFeePercent as string }) };
}

export function readRequests(raw: string | null): PendingRequest[] {
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object" || !("version" in data) || data.version !== 1 ||
    !("requests" in data) || !Array.isArray(data.requests)) throw new Error("Your saved requests could not be read. Keep this tab open and try again after restoring browser storage.");
  const result = data.requests.map(readRequest);
  if (result.some(row => row === null)) throw new Error("Your saved requests could not be read. Keep this tab open and try again after restoring browser storage.");
  return [...new Map(result.map(row => [row!.id, row!])).values()].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}
