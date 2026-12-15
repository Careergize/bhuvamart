import { useEffect, useState, type ReactNode } from "react";
import type { Product } from "../types";
import { commerceRequest, isCatalogue, type Catalogue } from "./api";
import { CatalogueContext, liveStorefrontEnabled, stagingPreviewEnabled, type useCatalogue } from "./useCatalogue";

const pending = { data: undefined, products: [], categories: ["All"], navigation: [], loading: true, error: "", staging: true };

function previewId(id: string) {
  // Keep legacy numeric cart IDs and preview records in distinct ranges.
  let hash = 0n;
  for (const char of id) hash = (hash * 131n + BigInt(char.charCodeAt(0))) & ((1n << 52n) - 1n);
  return -(Number(hash) + 1);
}

function adaptCatalogue(data: Catalogue) {
  const categories = data.categories || [];
  const byId = new Map(categories.map(category => [category.id, category.name]));
  const products = data.products.map((item): Product => ({
    id: previewId(item.id), backendId: item.id, title: item.name, category: byId.get(item.categoryId) || item.category,
    subcategory: item.subcategoryId ? byId.get(item.subcategoryId) : undefined,
    price: item.price, originalPrice: item.mrp ?? item.price,
    discountPercent: item.mrp && item.mrp > item.price ? Math.round(100 * (item.mrp - item.price) / item.mrp) : 0,
    images: item.images, rating: item.reviews?.length
      ? item.reviews.reduce((sum, review) => sum + review.rating, 0) / item.reviews.length : 0,
    reviews: item.reviews?.map((review, index) => ({ id: review.id || 'approved-' + index, userName: review.name,
      comment: review.comment, rating: review.rating, date: review.date ? new Date(review.date).toLocaleDateString("en-IN") : "",
      verifiedPurchase: false, helpfulCount: 0 })),
    reviewsCount: item.reviews?.length ?? 0, details: item.specifications ? { Specifications: item.specifications } : {},
    description: item.description || item.shortDescription, sizes: ["Free Size"],
    inStock: item.available, fastDelivery: false, codAvailable: data.settings.open && data.settings.cod,
  }));
  if (new Set(products.map(product => product.id)).size !== products.length) throw new Error("Duplicate preview product identifier");
  const root = categories.filter(category => !category.parentId);
  return {
    data, products, categories: ["All", ...root.map(category => category.name)],
    navigation: root.filter(category => category.navigation !== false).map(category => ({
      name: category.name,
      subcategories: category.id ? categories.filter(child => child.parentId === category.id).map(child => child.name) : [],
    })), loading: false, error: "", staging: true,
  };
}

function LivePreview({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ReturnType<typeof useCatalogue>>(pending);
  useEffect(() => {
    const cancel = new AbortController();
    let fetching = false;
    async function refresh() {
      if (fetching || document.hidden || cancel.signal.aborted) return;
      fetching = true;
      try {
        const data = await commerceRequest("catalogue", isCatalogue, undefined, cancel.signal);
        if (!cancel.signal.aborted) setState(adaptCatalogue(data));
      } catch (error) {
        if (cancel.signal.aborted) return;
        const status = error && typeof error === "object" && "status" in error ? error.status : null;
        const message = stagingPreviewEnabled && status === 401
          ? "Sign in to preview the staging catalogue."
          : "The catalogue is unavailable. Refresh to try again.";
        setState({ ...pending, loading: false, error: message });
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancel.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return <CatalogueContext.Provider value={state}>{children}</CatalogueContext.Provider>;
}

export function StagingCatalogue({ children }: { children: ReactNode }) {
  return stagingPreviewEnabled || liveStorefrontEnabled ? <LivePreview>{children}</LivePreview> : children;
}
