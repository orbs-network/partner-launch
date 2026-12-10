import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".", testMatch: "*.spec.mjs", workers: 1, retries: 0, timeout: 90_000,
  outputDir: process.env.QA_ARTIFACTS, reporter: "list",
  projects: [
    { name: "desktop", grepInvert: /ready-made UI deposits/, use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testMatch: ["navigation.spec.mjs", "onboarding.spec.mjs", "admin.spec.mjs"], grepInvert: /API deposits/, use: { browserName: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "tablet", testMatch: "navigation.spec.mjs", use: { browserName: "firefox", viewport: { width: 768, height: 1024 } } },
  ],
  use: { serviceWorkers: "block", reducedMotion: "reduce" },
});
