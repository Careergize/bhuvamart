import { defineConfig } from "@playwright/test";
import { demoPort, livePort, productionPort, testOrigin } from "./tests/e2e/origins";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  use: {
    baseURL: testOrigin(demoPort),
    launchOptions: { args: ["--no-proxy-server"] },
    ...(process.env.PLAYWRIGHT_CHANNEL && { channel: process.env.PLAYWRIGHT_CHANNEL }),
  },
  webServer: [
    {
      command: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${demoPort} --strictPort --bypass-lock`,
      url: testOrigin(demoPort),
      env: { VITE_ENABLE_ADMIN_PREVIEW: "true", VITE_ENABLE_LIVE_ADMIN: "false" },
    },
    {
      command: `npm run build -- --outDir dist/phase1-closed && node node_modules/vite/bin/vite.js preview --outDir dist/phase1-closed --host 127.0.0.1 --port ${productionPort} --strictPort --bypass-lock`,
      url: testOrigin(productionPort),
      env: { VITE_ENABLE_ADMIN_PREVIEW: "true", VITE_ENABLE_LIVE_ADMIN: "false" },
    },
    {
      command: `npm run build -- --outDir dist/phase1-live && node node_modules/vite/bin/vite.js preview --outDir dist/phase1-live --host 127.0.0.1 --port ${livePort} --strictPort --bypass-lock`,
      url: testOrigin(livePort),
      env: { VITE_ENABLE_ADMIN_PREVIEW: "true", VITE_ENABLE_LIVE_ADMIN: "true",
        BHUVAMART_PROXY_SECRET: "mock-backend-secret-must-not-ship-to-a-browser",
        BHUVAMART_LOCAL_ADMIN_KEY: "mock-local-access-key-must-not-ship-to-a-browser",
      },
    },
  ],
});
