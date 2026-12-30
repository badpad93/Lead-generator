import { defineConfig } from "@playwright/test";

/**
 * Local, isolated end-to-end suite (Phase 0B release verification).
 *
 * The real Next.js app runs against e2e/mock-backend (an in-memory stand-in
 * for Supabase auth, database and storage) with synthetic personas. Payment,
 * email, accounting and map providers are unconfigured, outbound DNS is
 * blocked in the server (e2e/guard-network.mjs) and every non-local browser
 * request is aborted (e2e/support.ts). Never point this at a real project.
 *
 *   pnpm e2e:build && pnpm e2e
 */
const MOCK_PORT = 54399;
const APP_PORT = 3100;

export const e2eEnv = {
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "e2e-service-role-key",
  NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${APP_PORT}`,
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${APP_PORT}`,
  CRON_SECRET: "e2e-cron-secret",
  // Emails go to the local mock's outbox, never to the real provider.
  RESEND_API_KEY: "re_e2e_local_only",
  RESEND_BASE_URL: `http://127.0.0.1:${MOCK_PORT}/resend`,
  NEXT_TELEMETRY_DISABLED: "1",
  // S4-01E: server registration against the mock's synthetic OpenID
  // provider (loopback only; placeholder client values, not credentials).
  AUTH_OIDC_TEST_BASE: `http://127.0.0.1:${MOCK_PORT}`,
  GOOGLE_SIGNIN_CLIENT_ID: "e2e-google-client",
  GOOGLE_SIGNIN_CLIENT_SECRET: "e2e-local-only",
  MICROSOFT_SIGNIN_CLIENT_ID: "e2e-microsoft-client",
  MICROSOFT_SIGNIN_CLIENT_SECRET: "e2e-local-only",
  YAHOO_CLIENT_ID: "e2e-yahoo-client",
  YAHOO_CLIENT_SECRET: "e2e-local-only",
};

export default defineConfig({
  testDir: "e2e/specs",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: "e2e/results/results.json" }]],
  outputDir: "e2e/results/artifacts",
  use: {
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node e2e/mock-backend/server.mjs",
      url: `http://127.0.0.1:${MOCK_PORT}/__mock/outbox`,
      reuseExistingServer: false,
      env: { MOCK_SUPABASE_PORT: String(MOCK_PORT) },
    },
    {
      // Drop cached server data (e.g. marketplace previews) from earlier runs
      // so every run reads the fresh synthetic seed.
      command: `node -e "require('node:fs').rmSync('.next/cache/fetch-cache',{recursive:true,force:true})" && node node_modules/next/dist/bin/next start -p ${APP_PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${APP_PORT}/`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { ...e2eEnv, NODE_OPTIONS: "--import ./e2e/guard-network.mjs" },
    },
  ],
});
