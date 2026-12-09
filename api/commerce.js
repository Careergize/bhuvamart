import { onRequest } from "../functions/api/commerce.js";

export default {
  fetch(request) {
    return onRequest({
      request,
      env: { ...process.env, BHUVAMART_APPS_SCRIPT_URL: process.env.BHUVAMART_APPS_SCRIPT_URL || "https://script.google.com/macros/s/AKfycbzCAOZKD2G7wgn56y6NWL3rMcrlxywXZAmkToqaUN_XdRnE8hVk0qiUJno1NVYZC4NQww/exec" },
      clientIp: request.headers.get("x-vercel-forwarded-for") || "unknown",
    });
  },
};
