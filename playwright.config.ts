import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "playwright/test";

function loadLocalEnvFile(fileName: string) {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return false;

  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;

    const key = match[1];
    let value = match[2] ?? "";
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) process.env[key] = value;
  }
  return true;
}

function currentEnvWith(overrides: Record<string, string>) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") env[key] = value;
  }
  return { ...env, ...overrides };
}

const loadedTestEnv = !process.env.CI && loadLocalEnvFile(".env.test");
if (loadedTestEnv && !process.env.E2E_FIXTURES_READY) process.env.E2E_FIXTURES_READY = "1";

// «Publicar solicitud» and «Cotizar» from one sentence: on in the suites (off in production).
// REQUEST_SENTENCE_ENABLED=false runs the previous flow (publicar-solicitud-interruptor.spec.ts).
process.env.REQUEST_SENTENCE_ENABLED ??= "true";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const localBaseURL = `http://localhost:${port}`;
const baseURL = process.env.PLAYWRIGHT_BASE_URL || localBaseURL;
const useLocalServer = !process.env.PLAYWRIGHT_BASE_URL;
const useProductionServer = process.env.PLAYWRIGHT_LOCAL_PRODUCTION === "1";
const webServerEnv = useProductionServer
  ? currentEnvWith({ NODE_ENV: "production" })
  : loadedTestEnv
    ? currentEnvWith({ NODE_ENV: "test" })
    : undefined;
const vercelBypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const vercelBypassHeaders = vercelBypassSecret
  ? {
      "x-vercel-protection-bypass": vercelBypassSecret,
      "x-vercel-set-bypass-cookie": "true",
    }
  : undefined;

export default defineConfig({
  tsconfig: "./tsconfig.json",
  testDir: "./tests/e2e",
  // OneDrive can transiently lock Playwright's default test-results directory.
  // Local focal runs may redirect artifacts to a disposable directory without
  // changing CI's canonical report paths.
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? "test-results",
  // pro-*.spec.ts need their own dev server and local-only Supabase (playwright.pro-local.config.ts).
  // Exhaustive native chat/gesture suites use playwright.mobile.config.ts.
  // Shared web/native inbox contracts run here in web-chat-parity.spec.ts.
  testIgnore: ["**/.tmp-*.spec.ts", "**/direct-chat.spec.ts", "**/mobile-native-shell.spec.ts", "**/pro-*.spec.ts"],
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  // Certification requires every case to pass on its first attempt. Retrying a
  // failure only burns CI time and would be rejected as flaky by the result gate.
  retries: 0,
  workers: 1,
  reporter: process.env.CI
    ? [["github"], ["list"], ["json", { outputFile: process.env.PLAYWRIGHT_JSON_REPORT ?? "test-results/results.json" }], ["html", { open: "never" }]]
    : "list",
  use: {
    baseURL,
    // Most regression journeys begin after a prior necessary-only choice.
    // Consent-specific specs explicitly clear these records and test first entry.
    storageState: { cookies: [], origins: [{ origin: new URL(baseURL).origin, localStorage: ["analytics", "advertising"].map(purpose => ({ name: `contratacr:consent:${purpose}:v1`, value: JSON.stringify({version:"2026-10-29",choice:"declined",at:new Date().toISOString()}) })) }] },
    // All date buckets in ContrataCR are defined in Costa Rica local time.
    // Pin the browser clock so CI (UTC) and local runs agree at day boundaries.
    timezoneId: "America/Costa_Rica",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    navigationTimeout: 30_000,
    actionTimeout: 15_000,
    extraHTTPHeaders: vercelBypassHeaders,
  },
  webServer: useLocalServer
    ? {
        command: useProductionServer
          ? `npm run start -- --hostname 127.0.0.1 --port ${port}`
          : `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
        url: localBaseURL,
        env: webServerEnv,
        reuseExistingServer: true,
        timeout: 120_000,
        // CI keeps the server output in the job log so a request that never
        // answers can be traced to what the server was doing at that moment.
        stdout: process.env.CI ? "pipe" : "ignore",
        stderr: "pipe",
      }
    : undefined,
  projects: [
    // Safari (WebKit) solo corre cuando se pide con PLAYWRIGHT_WEBKIT=1. Era el
    // único motor sin cobertura y es justo el de la app de iPhone, pero sumarlo
    // a cada corrida encarecería CI al triple sin necesidad: se despacha a mano
    // antes de publicar algo que toque diseño o gestos.
    ...(process.env.PLAYWRIGHT_WEBKIT === "1"
      ? [
          {
            name: "webkit-mobile",
            use: { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } },
          },
        ]
      : []),
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } },
    },
    {
      name: "chromium-mobile",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
});
