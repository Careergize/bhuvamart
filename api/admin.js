import { onRequest } from "../functions/api/admin.js";

const adminAppsScriptUrl = "https://script.google.com/macros/s/AKfycbz-lNh3hYhcIXk-k8gdd0XcC9Agbq7PXpsXLzQYwNUjUF4AvEjV9MZGI4ooeVEMSGhWoQ/exec";

export default {
  fetch(request) {
    return onRequest({
      request,
      env: {
        ...process.env,
        BHUVAMART_APPS_SCRIPT_URL: process.env.BHUVAMART_ADMIN_APPS_SCRIPT_URL || adminAppsScriptUrl,
        BHUVAMART_PROXY_SECRET: process.env.BHUVAMART_ADMIN_PROXY_SECRET,
      },
      clientIp: request.headers.get("x-vercel-forwarded-for") || "unknown",
      passwordOnly: true,
    });
  },
};
