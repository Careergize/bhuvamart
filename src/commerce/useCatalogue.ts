import { createContext, useContext } from "react";
import type { Catalogue } from "./api";
import { CATEGORIES, CATEGORY_NAV_ITEMS, mockProducts } from "../data/mockProducts";

export const liveStorefrontEnabled = import.meta.env.PROD || import.meta.env.VITE_ENABLE_LIVE_STOREFRONT === "true";

export const CatalogueContext = createContext({
  products: liveStorefrontEnabled ? [] : mockProducts,
  categories: import.meta.env.PROD ? ["All"] : CATEGORIES,
  navigation: import.meta.env.PROD ? [] : CATEGORY_NAV_ITEMS,
  data: undefined as Catalogue | undefined,
  loading: false, error: "", staging: false,
});

export const stagingPreviewEnabled = import.meta.env.DEV && import.meta.env.VITE_LOCAL_STAGING === "true";

export function useCatalogue() {
  return useContext(CatalogueContext);
}
