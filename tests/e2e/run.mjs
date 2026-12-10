import { cp, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { saveDatabase } from "./inspect-db.mjs";
import { createRecordingDatabase } from "./record-database.mjs";
import { localPort, waitUntilReady } from "./server.mjs";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { installContracts, localDatabase, rollup, token } from "./local-services.mjs";

const suite = dirname(fileURLToPath(import.meta.url));
const root = resolve(suite, "../..");
const directory = await mkdtemp(join(tmpdir(), "partner-portal-e2e-"));
const app = join(directory, "app");
const cleanup = [];
const args = process.argv.slice(2);
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), NEXT_TELEMETRY_DISABLED: "1" };
function run(command, args, options = {}) {
  const child = spawn(command, args, { cwd: app, env, stdio: "inherit", ...options });
  const exit = new Promise((res, rej) => { child.once("error", rej); child.once("exit", code => res(code)); });
  cleanup.push(async () => { if (child.exitCode === null && !child.signalCode) child.kill(); await exit; });
  return { exit };
}
let interrupted = false;
async function stop() {
  while (cleanup.length) await cleanup.pop()();
  await rm(directory, { recursive: true, force: true });
}
for (const event of ["SIGINT", "SIGTERM"]) process.once(event, async () => {
  interrupted = true;
  await stop();
  process.exit(130);
});
try {
  // Copy only build inputs. In particular, .env.local, .vercel, previous builds and private data stay outside.
  for (const file of ["src", "server", "vendor", "public", "package.json", "tsconfig.json", "next.config.mjs", "postcss.config.mjs"]) {
    await cp(join(root, file), join(app, file), { recursive: true });
  }
  await symlink(join(root, "node_modules"), join(app, "node_modules"), "dir");
  // Only the isolated build trusts this ephemeral signer. The production app has no override.
  const creditKey = generatePrivateKey();
  const signerFile = join(app, "src/features/admin/credit-authorization.ts");
  const signerSource = await readFile(signerFile, "utf8");
  const productionSigner = "0x50015A452E644F5511fbeeac6B2aD2bf154E40E4";
  if (!signerSource.includes(productionSigner)) throw new Error("Check the configured credit signer before running the admin fixture.");
  await writeFile(signerFile, signerSource.replace(productionSigner, privateKeyToAccount(creditKey).address));
  const recordInDb = args.includes("--record-in-db");
  if (recordInDb && args.includes("--keep-db")) throw new Error("Choose one database retention option.");
  const db = recordInDb ? undefined : await localDatabase(join(directory, "db"), await localPort(), root, randomBytes(16).toString("hex"));
  if (db) cleanup.push(db.stop);
  const chainPort = await localPort();
  const rpc = "http://127.0.0.1:" + chainPort;
  const chain = run("anvil", ["--host", "127.0.0.1", "--port", String(chainPort), "--chain-id", "42161", "--accounts", "0", "--silent"]);
  await waitUntilReady(rpc, chain.exit, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) });
  await installContracts(rpc);
  const issuer = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(env, { QA_REGISTRY_DIR: directory, QA_GOOGLE_PUBLIC: JSON.stringify(issuer.publicKey.export({ format: "jwk" })), QA_ROLLUP: rollup, QA_TOKEN: token, RPC_URL: rpc,
    SPOT_PAYMENT_RECEIPT_KEY: randomBytes(32).toString("hex"), ADMIN_SESSION_SIGNING_KEY: randomBytes(32).toString("hex"),
    SPOT_TELEGRAM_BOT_TOKEN: "123:synthetic", SPOT_TELEGRAM_CHAT_ID: "-123", VITE_WALLETCONNECT_PROJECT_ID: "0".repeat(32),
    NODE_OPTIONS: "--require=" + JSON.stringify(join(suite, "upstreams.cjs")) });
  const next = join(root, "node_modules/next/dist/bin/next");
  if (await run(process.execPath, [next, "build", "--webpack"]).exit) throw new Error("Local test build failed");
  env.PORTAL_DATABASE_URL = db?.connectionString ?? await createRecordingDatabase(process.env.PORTAL_DATABASE_URL);
  const results = join(directory, "results");
  const testEnv = { ...env, NODE_OPTIONS: "", QA_APP: app, QA_RPC: rpc, QA_ARTIFACTS: results,
    QA_CREDIT_KEY: creditKey, QA_GOOGLE_PRIVATE: JSON.stringify(issuer.privateKey.export({ format: "jwk" })) };
  process.exitCode = await run(process.execPath, [join(suite, "node_modules/@playwright/test/cli.js"), "test", ...args.filter(arg => arg !== "--keep-db" && arg !== "--record-in-db")],
    { cwd: suite, env: testEnv }).exit ?? 1;
  if (process.exitCode === 0 && args.includes("--keep-db")) await saveDatabase(db, join(directory, "db"));
  if (process.exitCode) {
    const evidence = await mkdtemp(join(tmpdir(), "portal-playwright-failure-"));
    await rename(results, join(evidence, "results")).catch(error => { if (error.code !== "ENOENT") throw error; });
    console.error("Playwright failure evidence: " + evidence);
  }
} finally { if (!interrupted) await stop(); }
