import {
  BaseError, ChainMismatchError, ContractFunctionRevertedError, ExecutionRevertedError, HttpRequestError,
  InsufficientFundsError, TimeoutError, UserRejectedRequestError,
} from "viem";

export const WALLET_CANCELLED = "You cancelled the wallet request. You can try again.";
export const CONNECTION_FAILED = "We couldn’t connect just now. Check your connection and try again.";
const TIMED_OUT = "The request took too long. Check your connection and try again.";
const NOT_ENOUGH_FUNDS = "Your wallet doesn’t have enough funds for this transaction and its network fee.";
const WRONG_NETWORK = "Your wallet is on a different network. Switch networks in your wallet and try again.";
const TRANSACTION_FAILED = "The transaction couldn’t be completed. Check your wallet and try again.";
const WALLET_UNAVAILABLE = "Connect your wallet and try again.";
const GENERIC = "Something went wrong. Please try again.";

const rules: [RegExp, string][] = [
  [/user (rejected|denied|cancell?ed)|rejected the request|request (was )?rejected|denied (transaction|message) signature|action_rejected|\b4001\b/i, WALLET_CANCELLED],
  [/insufficient funds|exceeds (the )?balance|gas required exceeds allowance/i, NOT_ENOUGH_FUNDS],
  [/does not match the target chain|chain ?mismatch|unrecognized chain|chain .* not (configured|supported)/i, WRONG_NETWORK],
  [/connector not (connected|found)|provider not found|no (injected )?provider/i, WALLET_UNAVAILABLE],
  [/timed? ?out|timeout|signal is aborted|operation was aborted|aborterror/i, TIMED_OUT],
  [/failed to fetch|fetch failed|load failed|networkerror|network error|network request failed|http request failed|rpc request failed|econn|enotfound|socket hang up|err_[a-z_]+/i, CONNECTION_FAILED],
  [/execution reverted|reverted with|transaction (failed|reverted)/i, TRANSACTION_FAILED],
];

/** Text that reads as a stack trace, request dump or protocol detail rather than a sentence for people. */
const technical = /unexpected (token|end)|json|\bat \w+ \(|request arguments|docs: https|version: viem|details:|status code|\bhttp \d{3}\b|\b[45]\d\d\b (error|status)|[{}[\]<>]|0x[0-9a-f]{16,}|undefined|null\b|\w+Error\b/i;

function rawText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    if ("shortMessage" in error && typeof error.shortMessage === "string" && error.shortMessage) return error.shortMessage;
    if ("message" in error && typeof error.message === "string") return error.message;
  }
  return "";
}

/**
 * The message a person should see for `error`. Wallet, network and RPC failures map to plain actionable copy;
 * the app’s own sentences pass through unchanged; anything technical becomes `fallback`.
 */
export function userErrorMessage(error: unknown, fallback = GENERIC): string {
  if (error instanceof BaseError) {
    if (error.walk(cause => cause instanceof UserRejectedRequestError)) return WALLET_CANCELLED;
    if (error.walk(cause => cause instanceof InsufficientFundsError)) return NOT_ENOUGH_FUNDS;
    if (error.walk(cause => cause instanceof ChainMismatchError)) return WRONG_NETWORK;
    if (error.walk(cause => cause instanceof TimeoutError)) return TIMED_OUT;
    if (error.walk(cause => cause instanceof HttpRequestError)) return CONNECTION_FAILED;
    if (error.walk(cause => cause instanceof ExecutionRevertedError || cause instanceof ContractFunctionRevertedError)) {
      return /exceeds (the )?balance/i.test(rawText(error)) ? NOT_ENOUGH_FUNDS : TRANSACTION_FAILED;
    }
  }
  if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) return TIMED_OUT;
  const text = rawText(error).split("\n")[0].trim();
  if (!text) return fallback;
  for (const [pattern, message] of rules) if (pattern.test(text)) return message;
  if (technical.test(text) || text.length > 200) return fallback;
  const sentence = text[0].toUpperCase() + text.slice(1);
  return /[.!?…]$/.test(sentence) ? sentence : sentence + ".";
}
