import { useEffect } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { useCatalogue } from "./useCatalogue";

const site = "https://bhuvamart.com";
const homeTitle = "BhuvaMart | Shop Everyday Essentials";
const homeDescription = "Shop wardrobe staples, home goods and everyday essentials at BhuvaMart.";

export function StorefrontMetadata() {
  const { pathname } = useLocation();
  const productRoute = useMatch("/product/:id");
  const { products, data } = useCatalogue();
  const product = productRoute && products.find(item => item.id === Number(productRoute.params.id));
  const record = product && data?.products.find(item => item.id === product.backendId);
  const path = product ? `/product/${product.id}` : "/";
  const title = product ? record?.seoTitle || `${product.title} | BhuvaMart` : homeTitle;
  const description = (record?.seoDescription || record?.shortDescription || homeDescription).trim();
  const image = product?.images[0] || "/bhuvamart-logo.png";

  useEffect(() => {
    document.title = title;
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", site + path);
    for (const [attribute, key, content] of [
      ["name", "description", description],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:url", site + path],
      ["property", "og:image", new URL(image, site).href],
      ["property", "og:image:alt", product ? product.title : "BhuvaMart"],
    ]) {
      document.querySelector(`meta[${attribute}="${key}"]`)?.setAttribute("content", content);
    }
    if (pathname === "/" || product) return;
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    return () => robots.remove();
  }, [description, image, path, pathname, product, title]);

  return null;
}
