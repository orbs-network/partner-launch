import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export async function localPort() {
  const socket = createServer();
  await new Promise((res, rej) => socket.once("error", rej).listen(0, "127.0.0.1", res));
  const value = socket.address().port;
  await new Promise(res => socket.close(res));
  return value;
}

export async function waitUntilReady(url, childExit, init = {}) {
  const deadline = Date.now() + 40_000;
  let ended = false;
  childExit.then(() => { ended = true; }, () => { ended = true; });
  while (!ended && Date.now() < deadline) {
    if (await fetch(url, { ...init, signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false)) return;
    await delay(200);
  }
  throw new Error("Local service did not become ready at " + url);
}

// Every browser case gets the normal production rate limits and a fresh process-local cache.
export async function localOrigin({}, use) {
  const port = await localPort(), url = "http://127.0.0.1:" + port;
  const { QA_GOOGLE_PRIVATE: privateKey, QA_CREDIT_KEY: creditKey, ...env } = process.env;
  if (!privateKey || !creditKey || !env.QA_APP) throw new Error("Start the suite with npm run test:e2e.");
  const upstreams = fileURLToPath(new URL("./upstreams.cjs", import.meta.url));
  const child = spawn(process.execPath, [join(env.QA_APP, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: env.QA_APP, env: { ...env, NODE_OPTIONS: "--require=" + JSON.stringify(upstreams) }, stdio: ["ignore", "ignore", "inherit"],
  });
  const exit = new Promise((res, rej) => { child.once("error", rej); child.once("exit", res); });
  try {
    await waitUntilReady(url, exit);
    process.env.QA_URL = url;
    await use(url);
  } finally {
    delete process.env.QA_URL;
    child.kill();
    await exit;
  }
}
