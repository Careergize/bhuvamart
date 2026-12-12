import { expect, test } from "@playwright/test";
import { createServer } from "vite";

test("staging catalogue drives search, categories, price refresh and browser-local cart", async ({ page }) => {
  const server = await createServer({
    envDir: false,
    define: { "import.meta.env.VITE_LOCAL_STAGING": JSON.stringify("true") },
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  });
  await server.listen();
  try {
    const origin = new URL(server.resolvedUrls!.local[0]).origin;
    const title = "Synthetic Stage Product";
    let price = 425;
    const calls: string[] = [];
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      calls.push(route.request().method() + " " + url.pathname);
      return route.fulfill({ json: { success: true, data: {
        settings: { open: false, cod: false },
        categories: [{ id: "home", name: "Synthetic Category", slug: "synthetic" }],
        products: [{ id: "synthetic-product", sku: "SYNTHETIC", name: title, categoryId: "home",
          category: "Synthetic Category", description: "Staging browser fixture", shortDescription: "", price, mrp: 500,
          images: ["/bhuvamart-logo.png"], specifications: "", available: true }],
      } } });
    });
    await page.goto(origin);
    const catalog = page.locator("#catalog-section");
    const product = catalog.getByRole("heading", { name: title });
    await expect(product).toBeVisible();
    await page.getByRole("button", { name: "Synthetic Category", exact: true }).first().click();
    await expect(product).toBeVisible();
    const search = page.getByPlaceholder("Search products, styles, collections...");
    await search.fill("unmatched-test-query");
    await expect(product).toHaveCount(0);
    await search.fill("Synthetic Stage");
    await expect(product).toBeVisible();
    await product.click();
    await expect(page).toHaveURL(/\/product\/-\d+$/);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    price = 435;
    await page.reload();
    await expect(page.getByText("₹435", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Add to Cart", exact: true }).first().click();
    await page.goto(origin + "/cart");
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Place Order", exact: true }).click();
    await page.getByRole("button", { name: /Place Order/ }).click();
    await expect(page).toHaveURL(/\/order-success$/);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(call => call === "GET /api/commerce")).toBe(true);
  } finally {
    server.httpServer?.closeAllConnections();
    await server.close();
  }
});
