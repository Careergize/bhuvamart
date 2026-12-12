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
  subtotal: 12500, shipping: 0, total: 12500 };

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
  await expect(summary.filter({ hasText: "₹125.00" })).toHaveCount(2);
  await expect(page.getByText("Delivery Charges", { exact: true })).toHaveCount(0);
  await page.goto(origin + "/checkout");
  await page.getByRole("button", { name: "Review cart total" }).click();
  await expect(page.getByText("Total ₹125.00", { exact: true })).toBeVisible();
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
  expect(orders[0]).toMatchObject({ total: 12500, token: "signed-quote", paymentMethod: "cod" });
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

test("cart shows the quote failure and retries totals without refreshing", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/commerce?*", async route => {
    const action = new URL(route.request().url()).searchParams.get("action");
    if (action === "catalogue") return route.fulfill({ json: { success: true, data: { products: [product], settings, orderSubmissionEnabled: true } } });
    expect(action).toBe("quote");
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 409, json: { success: false, error: { code: "STOCK", message: "Stock changed. Please update your cart." } } });
    return route.fulfill({ json: { success: true, data: { ...totals, token: "signed-quote" } } });
  });
  await page.goto(origin);
  await page.getByRole("heading", { name: product.name }).click();
  await page.getByRole("button", { name: "Add to Cart", exact: true }).first().click();
  await page.goto(origin + "/cart");
  await expect(page.getByRole("alert")).toHaveText("Stock changed. Please update your cart.");
  await expect(page.getByRole("button", { name: "Checkout", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Retry totals" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "₹125.00" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Checkout", exact: true })).toBeEnabled();
  expect(attempts).toBe(2);
});

test("checkout popup gives way to Razorpay and shows the verified order-received popup", async ({ page }) => {
  let savedKey = "";
  await page.addInitScript(() => {
    window.Razorpay = class {
      constructor(private options: { handler: (result: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void }) {}
      open() {
        const complete = document.createElement("button");
        complete.textContent = "Complete simulated payment";
        complete.onclick = () => {
          complete.remove();
          this.options.handler({ razorpay_order_id: "order_fixture", razorpay_payment_id: "pay_fixture", razorpay_signature: "fixture-signature" });
        };
        document.body.appendChild(complete);
      }
    };
  });
  await page.route("**/api/commerce?*", async route => {
    const action = new URL(route.request().url()).searchParams.get("action");
    if (action === "catalogue") return route.fulfill({ json: { success: true, data: { products: [product], settings: { ...settings, online: true }, orderSubmissionEnabled: true } } });
    if (action === "quote") return route.fulfill({ json: { success: true, data: { ...totals, token: "signed-quote" } } });
    const input = route.request().postDataJSON();
    if (action === "payment-order") {
      expect(input).toMatchObject({ paymentMethod: "razorpay", total: 12500, items: [{ productId: product.id, quantity: 1 }] });
      savedKey = input.key;
      return route.fulfill({ json: { success: true, data: { keyId: "rzp_test_fixture", razorpayOrderId: "order_fixture", orderId: "store-fixture", amount: 12500, currency: "INR" } } });
    }
    expect(action).toBe("payment-verify");
    expect(input).toMatchObject({ key: savedKey, razorpay_order_id: "order_fixture", razorpay_payment_id: "pay_fixture" });
    return route.fulfill({ json: { success: true, data: { ...totals, orderId: "store-fixture", paymentMethod: "razorpay", paymentStatus: "paid", codPurchase: false } } });
  });
  await page.goto(origin);
  await page.getByRole("heading", { name: product.name }).click();
  await page.getByRole("button", { name: "Add to Cart", exact: true }).first().click();
  await page.goto(origin + "/cart");
  await page.getByRole("button", { name: "Checkout", exact: true }).click();
  const popup = page.getByRole("dialog", { name: "Checkout", exact: true });
  await expect(popup).toBeVisible();
  await popup.getByLabel("Full name").fill("Integration Test");
  await popup.getByLabel("Mobile number").fill("9876543210");
  await popup.getByLabel("Street address").fill("Test Street");
  await popup.getByLabel("City", { exact: true }).fill("Kochi");
  await popup.getByLabel("State", { exact: true }).fill("Kerala");
  await popup.getByLabel("PIN code").fill("682001");
  await popup.getByRole("button", { name: "Place Order", exact: true }).click();
  await expect(popup).not.toBeVisible();
  await page.getByRole("button", { name: "Complete simulated payment" }).click();
  await expect(page.getByRole("dialog", { name: "Order received!", exact: true })).toBeVisible();
  await expect(page.getByText("Paid via Razorpay", { exact: true })).toBeVisible();
  await expect(page.getByText("store-fixture", { exact: true })).toBeVisible();
});
