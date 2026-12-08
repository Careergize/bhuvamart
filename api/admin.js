import { onRequest } from "../functions/api/admin.js";

const adminAppsScriptUrl = "https://script.google.com/macros/s/AKfycbx6FWhuh0Jy_tjVWfHLv_ygnjOMw5ki645r8T_RTPBNDNqWZ2-10RlW1ZRYeSbCWyrjHw/exec";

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
