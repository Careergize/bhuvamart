import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { createStagingGateway, stagingConfig, stagingOrigin, stagingPlugin } from "./staging-gateway.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let config;
try {
  config = stagingConfig(parseEnv(await readFile(join(root, ".env.staging.local"), "utf8")));
} catch {
  console.error("Local staging is not configured. Follow LOCAL_STAGING_SETUP.md.");
  process.exit(1);
}

process.env.NODE_ENV = "development";
process.env.VITE_ENABLE_LIVE_ADMIN = "true";
process.env.VITE_ENABLE_ADMIN_PREVIEW = "false";
process.env.VITE_LOCAL_STAGING = "true";
const { hostname, port } = new URL(stagingOrigin);
const server = await createServer({
  root,
  envDir: false,
  plugins: [stagingPlugin(createStagingGateway(config))],
  server: {
    host: hostname, port: Number(port), strictPort: true, cors: false,
    fs: { deny: ["**/.env", "**/.env.*", "**/*.{crt,pem}", "**/.git/**", "**/.clasp.json", "**/.clasprc.json"] },
  },
});
await server.listen();
console.log(`Local staging administrator: ${stagingOrigin}/admin`);
