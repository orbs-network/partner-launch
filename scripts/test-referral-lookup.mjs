import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const dir = await mkdtemp(join(tmpdir(), "referral-lookup-test-"));
try {
  const outfile = join(dir, "test.mjs");
  await build({ entryPoints: ["tests/referral-lookup.ts"], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent",
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' } });
  const result = spawnSync(process.execPath, [outfile], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally { await rm(dir, { recursive: true, force: true }); }
