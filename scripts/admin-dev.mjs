import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createServer } from "vite";
import { handleAdminRequest } from "../functions/api/admin.js";
import { stagingPlugin } from "./staging-gateway.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://localhost:4180";
async function readConfig() {
  try {
    return parseEnv(await readFile(new URL("../.env.admin.local", import.meta.url), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return {};
  }
}

const config = await readConfig();
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(config.BHUVAMART_ADMIN_APPS_SCRIPT_URL || "") ||
    (config.BHUVAMART_ADMIN_PROXY_SECRET?.length ?? 0) < 32) {
  console.warn("Set BHUVAMART_ADMIN_APPS_SCRIPT_URL and BHUVAMART_ADMIN_PROXY_SECRET in .env.admin.local to test sign-in.");
}

process.env.NODE_ENV = "development";
process.env.VITE_ENABLE_LIVE_ADMIN = "true";
process.env.VITE_ENABLE_ADMIN_PREVIEW = "false";
process.env.VITE_LOCAL_STAGING = "false";

const gateway = stagingPlugin(async request => {
  const current = await readConfig();
  return handleAdminRequest({
    request,
    env: {
      BHUVAMART_ENABLE_ADMIN: "true",
      BHUVAMART_ADMIN_ORIGIN: origin,
      BHUVAMART_APPS_SCRIPT_URL: current.BHUVAMART_ADMIN_APPS_SCRIPT_URL,
      BHUVAMART_PROXY_SECRET: current.BHUVAMART_ADMIN_PROXY_SECRET,
    },
    clientIp: "loopback-admin",
    passwordOnly: true,
    loopbackOrigin: origin,
  });
}, { origin, matches: path => path === "/api/admin" });

const server = await createServer({
  root,
  envDir: false,
  plugins: [gateway],
  server: {
    host: "localhost",
    port: 4180,
    strictPort: true,
    cors: false,
    fs: { deny: ["**/.env", "**/.env.*", "**/*.{crt,pem}", "**/.git/**", "**/.clasp.json", "**/.clasprc.json"] },
  },
});
await server.listen();
console.log(`Apps Script admin login: ${origin}/login`);
