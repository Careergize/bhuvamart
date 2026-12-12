import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createServer } from "vite";
import { onRequest as handleCommerceRequest } from "../functions/api/commerce.js";
import { handleAdminRequest } from "../functions/api/admin.js";
import { stagingPlugin } from "./staging-gateway.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const portIndex = process.argv.indexOf("--port");
const port = portIndex >= 0 ? Number(process.argv[portIndex + 1]) : 4180;
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid local port");
const origin = "http://localhost:" + port;
const defaultAppsScriptUrl = "https://script.google.com/macros/s/AKfycbzCAOZKD2G7wgn56y6NWL3rMcrlxywXZAmkToqaUN_XdRnE8hVk0qiUJno1NVYZC4NQww/exec";
async function readConfig() {
  try {
    return { ...process.env, ...parseEnv(await readFile(new URL("../.env.admin.local", import.meta.url), "utf8")) };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { ...process.env };
  }
}

process.env.NODE_ENV = "development";
process.env.VITE_ENABLE_LIVE_ADMIN = "true";
process.env.VITE_ENABLE_ADMIN_PREVIEW = "false";
process.env.VITE_LOCAL_STAGING = "false";
process.env.VITE_ENABLE_LIVE_STOREFRONT = "true";

const gateway = stagingPlugin(async request => {
  const current = await readConfig();
  if (new URL(request.url).pathname === "/api/commerce") {
    return handleCommerceRequest({ request, clientIp: "loopback-storefront", env: {
      BHUVAMART_ENABLE_COMMERCE: "true",
      BHUVAMART_ENABLE_ORDER_SUBMISSION: current.BHUVAMART_ENABLE_ORDER_SUBMISSION === "true" ? "true" : "false",
      BHUVAMART_APPS_SCRIPT_URL: current.BHUVAMART_APPS_SCRIPT_URL || current.BHUVAMART_ADMIN_APPS_SCRIPT_URL || defaultAppsScriptUrl,
      BHUVAMART_PROXY_SECRET: current.BHUVAMART_PROXY_SECRET || current.BHUVAMART_ADMIN_PROXY_SECRET,
    } });
  }
  return handleAdminRequest({
    request,
    env: {
      BHUVAMART_ENABLE_ADMIN: "true",
      BHUVAMART_ADMIN_ORIGIN: origin,
      BHUVAMART_APPS_SCRIPT_URL: current.BHUVAMART_ADMIN_APPS_SCRIPT_URL || defaultAppsScriptUrl,
      BHUVAMART_PROXY_SECRET: current.BHUVAMART_ADMIN_PROXY_SECRET,
    },
    clientIp: "loopback-admin",
    passwordOnly: true,
    loopbackOrigin: origin,
  });
}, { origin, matches: path => ["/api/admin", "/api/commerce"].includes(path) });

const server = await createServer({
  root,
  envDir: false,
  plugins: [gateway],
  server: {
    host: "localhost",
    port,
    strictPort: true,
    cors: false,
    fs: { deny: ["**/.env", "**/.env.*", "**/*.{crt,pem}", "**/.git/**", "**/.clasp.json", "**/.clasprc.json"] },
  },
});
await server.listen();
console.log(`Live Apps Script storefront: ${origin}/`);
console.log(`Apps Script admin login: ${origin}/login`);
