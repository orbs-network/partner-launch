import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("sync prompts select the correct skill and preserve workspace context", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { createSyncDexPrompt } = await server.ssrLoadModule("/src/features/pending-requests/sync-dex-prompt.ts");
    const perps = createSyncDexPrompt({ kind: "perps", appName: "Perps DEX", partnerId: "partner", appUrl: "https://perps.example" });
    const spot = createSyncDexPrompt({ kind: "spot", appName: "Spot DEX", dexUrl: "https://spot.example" });
    assert.match(perps, /perpetual-hub-dex-sync\/SKILL\.md/);
    assert.match(perps, /Partner ID: "partner"/);
    assert.match(perps, /Existing DEX URL: "https:\/\/perps\.example"/);
    assert.match(spot, /spot-dex-sync\/SKILL\.md/);
    assert.doesNotMatch(spot, /Partner ID:/);
    for (const prompt of [perps, spot]) {
      assert.match(prompt, /existing customized checkout and deployment/);
      assert.match(prompt, /no upstream changes, report that without redeploying/);
      assert.match(prompt, /Do not create a new site, push to Git/);
    }
  } finally { await server.close(); }
});
