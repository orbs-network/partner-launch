import assert from "node:assert/strict";
import { createWalletClient, decodeFunctionData, erc20Abi, http, padHex } from "viem";
import { arbitrum } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const rollupAbi = [{ type: "function", name: "depositForAccount", stateMutability: "nonpayable", inputs: [
  { type: "bytes32", name: "account" }, { type: "uint256", name: "amount" }], outputs: [] }];

export async function installWallet(context, privateKey = generatePrivateKey()) {
  const account = privateKeyToAccount(privateKey);
  const rpc = new URL(process.env.QA_RPC);
  assert.equal(rpc.hostname, "127.0.0.1");
  const wallet = createWalletClient({ account, chain: arbitrum, transport: http(rpc.href) });
  await wallet.request({ method: "anvil_setBalance", params: [account.address, "0x100000000000000000"] });
  let rejectNext;
  let heldRequest;
  const transactions = [], signatures = [];
  await context.exposeBinding("walletCall", async ({ page }, { method, params = [] }) => {
    assert.equal(new URL(page.url()).origin, process.env.QA_URL);
    if (heldRequest?.method === method) {
      const { promise } = heldRequest;
      heldRequest = undefined;
      await promise;
    }
    if (method === rejectNext) { rejectNext = undefined; return { rejected: true }; }
    if (method === "wallet_switchEthereumChain") {
      assert.equal(params[0].chainId, "0xa4b1");
      return null;
    }
    if (method === "personal_sign") {
      const [data, address] = params;
      assert.equal(address.toLowerCase(), account.address.toLowerCase());
      signatures.push(method);
      return account.signMessage({ message: { raw: data } });
    }
    if (method === "eth_signTypedData_v4") {
      assert.equal(params[0].toLowerCase(), account.address.toLowerCase());
      const data = JSON.parse(params[1]);
      assert.equal(data.primaryType, "RegisterSubpartner");
      assert.equal(data.domain.verifyingContract.toLowerCase(), process.env.QA_ROLLUP);
      signatures.push(method);
      return account.signTypedData(data);
    }
    if (method === "eth_sendTransaction") {
      const [{ from, to, data, value }] = params;
      assert.equal(from.toLowerCase(), account.address.toLowerCase());
      assert.equal(BigInt(value ?? 0), 0n);
      const spot = to.toLowerCase() === process.env.QA_TOKEN.toLowerCase();
      if (!spot) assert.equal(to.toLowerCase(), process.env.QA_ROLLUP);
      const decoded = decodeFunctionData({ abi: spot ? erc20Abi : rollupAbi, data });
      assert.equal(decoded.functionName, spot ? "transfer" : "depositForAccount");
      assert.equal(decoded.args[1], spot ? 1000000n : 100000n);
      if (spot) assert.equal(decoded.args[0].toLowerCase(), "0x4677be1d35103d5a0c5951ad75a2caaaab67e4ee");
      else assert.equal(decoded.args[0].toLowerCase(), padHex(account.address).toLowerCase());
      const hash = await wallet.sendTransaction({ to, data });
      transactions.push({ hash, kind: spot ? "spot" : "perps" });
      return hash;
    }
    console.error("Unsupported wallet method " + method);
    throw new Error("Unsupported wallet method " + method);
  });
  const alternate = privateKeyToAccount(generatePrivateKey()).address;
  await context.addInitScript(initialAddress => {
    let chainId = sessionStorage.getItem("qa-chain") || "0xa4b1";
    let address = sessionStorage.getItem("qa-account") || initialAddress;
    let connected = sessionStorage.getItem("qa-connected") === "1";
    const handlers = {};
    const emit = (event, value) => { for (const listener of handlers[event] ?? []) listener(value); };
    window.selectTestChain = value => {
      chainId = value; sessionStorage.setItem("qa-chain", value);
      emit("chainChanged", value);
    };
    window.selectTestAccount = value => {
      address = value; sessionStorage.setItem("qa-account", value);
      emit("accountsChanged", [value]);
    };
    window.ethereum = {
      isMetaMask: true,
      on(event, fn) { (handlers[event] ??= new Set()).add(fn); return this; },
      removeListener(event, fn) { handlers[event]?.delete(fn); return this; },
      async request({ method, params = [] }) {
        if (method === "eth_requestAccounts" || method === "wallet_requestPermissions") {
          connected = true; sessionStorage.setItem("qa-connected", "1");
          return method === "eth_requestAccounts" ? [address] : [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: [address] }] }];
        }
        if (method === "eth_accounts") return connected ? [address] : [];
        if (method === "wallet_getPermissions") return connected ? [{ parentCapability: "eth_accounts" }] : [];
        if (method === "wallet_revokePermissions") {
          connected = false; sessionStorage.removeItem("qa-connected"); emit("accountsChanged", []); return null;
        }
        if (method === "eth_chainId") return chainId;
        if (method === "net_version") return String(Number(chainId));
        if (method === "eth_sendTransaction" && chainId !== "0xa4b1") throw new Error("Unexpected transaction network");
        const result = await window.walletCall({ method, params });
        if (result?.rejected) throw Object.assign(new Error("User rejected the request"), { code: 4001 });
        if (method === "wallet_switchEthereumChain") window.selectTestChain(params[0].chainId);
        return result;
      },
    };
    const detail = { info: { uuid: crypto.randomUUID(), name: "QA Wallet", rdns: "test.local.qawallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" }, provider: window.ethereum };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, account.address);
  async function loginProof(origin) {
    const address = account.address, nonce = crypto.randomUUID(), signedAt = new Date().toISOString();
    const message = ["Perpetual Hub — partner login", "", "Wallet: " + address, "Website: " + origin, "Created at: " + signedAt,
      "Request: " + nonce, "", "Sign in to the partner workspace.", "This signature does not transfer funds or approve token spending."].join("\n");
    return { version: 1, address, origin, signedAt, nonce, signature: await account.signMessage({ message }) };
  }
  return { address: account.address, alternate, transactions, signatures, loginProof, reject(method) { rejectNext = method; },
    hold(method) {
      const { promise, resolve } = Promise.withResolvers();
      heldRequest = { method, promise };
      return resolve;
    } };
}
