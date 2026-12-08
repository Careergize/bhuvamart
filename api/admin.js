import { onRequest } from "../functions/api/admin.js";

export default {
  fetch(request) {
    return onRequest({
      request,
      env: process.env,
      clientIp: request.headers.get("x-vercel-forwarded-for") || "unknown",
    });
  },
};
