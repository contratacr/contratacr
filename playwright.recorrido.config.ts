import "./tests/soporte/server-only.cjs";
import base from "./playwright.config";
import { existsSync, readFileSync } from "node:fs";
import { refusal } from "./tests/recorrido/solo-local";
import { defineConfig, devices } from "playwright/test";

// Short «smoke» journey with an account (sign in, publish a request, contact), only against the stack of this computer:
//   npm run recorrido:local
// It needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY of the local stack
// (the .env.test that scripts/pro/prepare-supabase-local.mjs writes has them). It never starts or restarts the stack.
const why = refusal(process.env, existsSync(".env.test") ? readFileSync(".env.test", "utf8") : null);
if (why) throw new Error(why);

// The e2e helpers ask for this on any database that is not the test project; here it was just checked to be local.
process.env.E2E_ALLOW_NON_TEST_SUPABASE = "1";
// The same request flow as the regression of CI and the test site.
process.env.REQUEST_SENTENCE_ENABLED ??= "true";

export default defineConfig({
  ...base,
  testDir: "./tests/recorrido",
  globalSetup: undefined,
  // A server already running could point at another database: this run always starts its own.
  // webpack: with node_modules as a link (the work copies) Turbopack does not find Next. The first compile is slow.
  webServer: !base.webServer || Array.isArray(base.webServer) ? undefined
    : { ...base.webServer, command: `npm run dev -- --hostname 127.0.0.1 --port ${process.env.PLAYWRIGHT_PORT ?? 3000} --webpack`, reuseExistingServer: false, timeout: 300_000, env: { ...base.webServer.env, E2E_ALLOW_NON_TEST_SUPABASE: "1", REQUEST_SENTENCE_ENABLED: process.env.REQUEST_SENTENCE_ENABLED } },
  projects: [{ name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } }],
});
