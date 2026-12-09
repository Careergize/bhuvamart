import { onRequest } from "../functions/api/admin.js";

const adminAppsScriptUrl = "https://script.google.com/macros/s/AKfycbzt5cqjpA9zLlvo7XEm_mJk1-Lu5wU_d2QG6zwIG5chkLc2IDVRNBBoIoMtzI3X9VpVRQ/exec";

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
