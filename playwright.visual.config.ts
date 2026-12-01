import { defineConfig } from "playwright/test";

// Pro visual review (2026-12-01): screenshots of every Pro screen of the demo company on https://test.contratacr.com.
// Runs ONLY in .github/workflows/pro-visual-review.yml (test environment secrets); never against production, never a
// local server. No trace, video or HAR: those would carry the session cookies into a downloadable artifact.
export default defineConfig({
  testDir: "./tests/visual",
  testMatch: "pro-visual-review.spec.ts",
  outputDir: process.env.PRO_VISUAL_OUTPUT_DIR || "test-results-visual",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: {
    baseURL: "https://test.contratacr.com",
    locale: "es-CR",
    timezoneId: "America/Costa_Rica",
    trace: "off",
    video: "off",
    screenshot: "off",
    ignoreHTTPSErrors: false,
  },
});
