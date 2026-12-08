export { validImage } from "./model";
import { liveServices } from "./live-services";

export const isLocalStaging = import.meta.env.DEV && import.meta.env.VITE_LOCAL_STAGING === "true" &&
  import.meta.env.VITE_ENABLE_LIVE_ADMIN === "true";
export const isDemoAdmin = import.meta.env.DEV &&
  import.meta.env.VITE_ENABLE_ADMIN_PREVIEW === "true" &&
  import.meta.env.VITE_ENABLE_LIVE_ADMIN !== "true";
export const isLiveAdmin = !isDemoAdmin;
export const services = import.meta.env.DEV &&
  import.meta.env.VITE_ENABLE_ADMIN_PREVIEW === "true" &&
  import.meta.env.VITE_ENABLE_LIVE_ADMIN !== "true"
  ? (await import("./demo-services")).demoServices
  : liveServices;

