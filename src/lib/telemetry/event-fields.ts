export type Product = "perps" | "spot";

export interface StoryFields {
  product?: Product;
  launchPath?: "creator" | "api";
  policyVersion?: string;
  appName?: string;
  appUrl?: string;
  partnerId?: string;
  chainId?: number;
  dexUrl?: string;
  hasDexUrl?: boolean;
  feesWallet?: string;
  revenueWallet?: string;
  walletAddress?: string;
  integrationMode?: "ui" | "api" | "existing";
  extraTradingFeePercent?: string;
  builderFeeTenthsBps?: number;
  policyAccepted?: boolean;
  step?: string;
  stage?: string;
  amountUsdc?: string;
  transactionHash?: string;
  approvalHash?: string;
  blockNumber?: string;
  gasUsed?: string;
  paymentState?: "unpaid" | "pending" | "confirmed" | "invalid";
  notificationDelivered?: boolean;
  httpMethod?: string;
  httpStatus?: number;
  reason?: string;
  errorCode?: number;
  walletConnector?: string;
  errorType?: string;
  sourceAsset?: string;
  sourceLine?: number;
  sourceColumn?: number;
}

const fields = [
  "product", "launchPath", "policyVersion", "appName", "partnerId", "chainId", "hasDexUrl",
  "feesWallet", "revenueWallet", "walletAddress", "integrationMode", "extraTradingFeePercent",
  "builderFeeTenthsBps", "policyAccepted", "step", "stage", "amountUsdc", "transactionHash",
  "approvalHash", "blockNumber", "gasUsed", "paymentState", "notificationDelivered",
  "httpMethod", "httpStatus", "reason", "errorCode", "walletConnector", "errorType", "sourceAsset", "sourceLine", "sourceColumn",
] as const satisfies readonly (keyof StoryFields)[];

export function publicFields(details: StoryFields) {
  const result: Record<string, string | number | boolean> = {};
  for (const key of fields) {
    const value = details[key];
    if (value !== undefined) result[key] = value;
  }
  for (const key of ["dexUrl", "appUrl"] as const) {
    if (!details[key]) continue;
    try {
      const url = new URL(details[key]);
      if (url.protocol === "http:" || url.protocol === "https:") result[key] = url.origin;
    } catch { /* Omit malformed URLs. */ }
  }
  return result;
}

const errorTypes = new Set(["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "AbortError",
  "TimeoutError", "ChunkLoadError", "ContractFunctionExecutionError", "UserRejectedRequestError", "HttpRequestError",
  "TransactionExecutionError", "InsufficientFundsError", "ChainMismatchError", "TransactionReceiptNotFoundError"]);
const rules: [RegExp, string][] = [
  [/user.?rejected|reject(ed)? the request|user denied|cancelled|canceled|action_rejected/i, "cancelled"],
  [/timeout|timed out|took too long/i, "timeout"],
  [/abort/i, "aborted"],
  [/insufficient|exceeds balance|requires .*USDC|at least .*USDC|allowance is still too low/i, "insufficient-funds"],
  [/mismatch|different network|switch .*network|switch to arbitrum/i, "network-mismatch"],
  [/revert|transaction failed|approval failed/i, "transaction-failed"],
  [/already in progress|awaiting confirmation|already been confirmed/i, "existing-payment"],
  [/does not match|couldn.t verify|could not verify/i, "verification-failed"],
  [/storage/i, "storage-unavailable"],
  [/wallet .*changed|reconnect|connector not connected/i, "wallet-changed"],
  [/no longer available|already .*workspace|already .*assigned/i, "conflict"],
  [/failed to fetch|fetch failed|network|rpc|connection/i, "network-error"],
];

// Provider failures can embed signed calldata, request bodies, RPC URLs and credentials.
// Classify locally and send only stable labels and numeric codes.
export function errorFields(cause: unknown): StoryFields {
  let error = cause;
  let text = "";
  let errorCode: number | undefined;
  let errorType: string | undefined;
  for (let depth = 0; depth < 5 && error != null; depth++) {
    if (typeof error === "string") { text += " " + error.slice(0, 500); break; }
    if (typeof error !== "object") break;
    if (!errorType && "name" in error && typeof error.name === "string" && errorTypes.has(error.name)) errorType = error.name;
    for (const key of ["name", "shortMessage", "message"] as const) {
      if (key in error) {
        const value = (error as Record<string, unknown>)[key];
        if (typeof value === "string") text += " " + value.slice(0, 500);
      }
    }
    if ("code" in error && typeof error.code === "number" && Number.isSafeInteger(error.code)) errorCode = error.code;
    error = "cause" in error ? error.cause : undefined;
  }
  const reason = errorCode === 4001 ? "cancelled" : rules.find(([pattern]) => pattern.test(text))?.[1] ?? "unexpected";
  return { reason, errorCode, errorType };
}
