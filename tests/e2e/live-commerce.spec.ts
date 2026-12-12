import { expect, test } from "@playwright/test";
import { productionPort, testOrigin } from "./origins";

const origin = testOrigin(productionPort);
const settings = { open: true, cod: true };
const product = {
  id: "live-fixture", sku: "FIXTURE", slug: "fixture", name: "Gateway fixture",
  category: "Fixtures", price: 125, mrp: null, images: ["/bhuvamart-logo.png"],
  available: true, specifications: "", description: "", shortDescription: "",
};
const totals = { items: [{ productId: product.id, quantity: 1, unitPrice: 12500, sku: product.sku, name: product.name }],
  subtotal: 12500, shipping: 5000, total: 17500 };

test("production checkout uses server totals and retries the same submission after an uncertain response", async ({ page }) => {
  const orders: Record<string, unknown>[] = [];
  await page.route("**/api/commerce?*", async route => {
    const action = new URL(route.request().url()).searchParams.get("action");
    if (action === "catalogue") {
      return route.fulfill({ json: { success: true, data: { products: [product], settings, orderSubmissionEnabled: true } } });
    }
    const input = route.request().postDataJSON();
    expect(input.items).toEqual([{ productId: product.id, quantity: 1 }]);
    if (action === "quote") {
      return route.fulfill({ json: { success: true, data: { ...totals, token: "signed-quote" } } });
    }
    expect(action).toBe("order");
    orders.push(input);
    if (orders.length === 1) return route.fulfill({ status: 503, json: { success: false } });
    return route.fulfill({ json: { success: true, data: { ...totals, orderId: "backend-reference",
      paymentMethod: "cod", paymentStatus: "pending", codPurchase: false } } });
  });

  await page.goto(origin);
  await page.getByRole("heading", { name: product.name }).click();
  await page.getByRole("button", { name: "Add to Cart", exact: true }).first().click();
  await page.goto(origin + "/cart");
  const summary = page.getByRole("definition");
  await expect(summary.filter({ hasText: "₹125.00" })).toBeVisible();
  await expect(summary.filter({ hasText: "₹50.00" })).toBeVisible();
  await expect(summary.filter({ hasText: "₹175.00" })).toBeVisible();
  await page.goto(origin + "/checkout");
  await page.getByRole("button", { name: "Review cart total" }).click();
  await expect(page.getByText("Total ₹175.00", { exact: true })).toBeVisible();
  await page.getByLabel("Full name").fill("Test Buyer");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByLabel("Street address").fill("123 Test Street");
  await page.getByLabel("City", { exact: true }).fill("Kochi");
  await page.getByLabel("State", { exact: true }).fill("Kerala");
  await page.getByLabel("PIN code").fill("682001");
  await page.getByRole("button", { name: "Place COD order" }).click();
  await expect(page.getByRole("alert")).toContainText("pending");
  await page.getByRole("button", { name: "Retry order confirmation" }).click();
  await expect(page.getByText("backend-reference")).toBeVisible();
  expect(orders).toHaveLength(2);
  expect(orders[1]).toEqual(orders[0]);
  expect(orders[0]).toMatchObject({ total: 17500, token: "signed-quote", paymentMethod: "cod" });
  expect(orders[0].key).toMatch(/^[\da-f-]{36}$/);
});

test("production catalogue errors and direct confirmation visits render no fixture orders", async ({ page }) => {
  await page.route("**/api/commerce?*", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(origin);
  await expect(page.getByText("The catalogue is unavailable", { exact: false })).toBeVisible();
  await expect(page.locator("#catalog-section a[href^='/product/']")).toHaveCount(0);
  await page.goto(origin + "/order-success");
  await expect(page.getByRole("heading", { name: "No order confirmation available" })).toBeVisible();
});
