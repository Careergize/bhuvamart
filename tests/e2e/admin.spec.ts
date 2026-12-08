import { readdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { livePort, productionPort, testOrigin } from "./origins";

const admin = "/admin";
const production = testOrigin(productionPort);
const live = testOrigin(livePort);
async function enter(page: Page) {
  await page.goto(admin);
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByLabel("Username", { exact: true }).fill("demo");
  await page.getByLabel("Password", { exact: true }).fill("bhuvamart-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true, level: 1 })).toBeVisible();
}
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Admin navigation" }).getByRole("link", { name });

test("production builds reject admin even with the flag set", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("bhuvamart-admin-demo", "1"));
  for (const route of ["/admin", "/admin/login", "/admin/orders/BM-0050"]) {
    await page.goto(production + route);
    await expect(page.getByRole("heading", { name: "Administration unavailable" })).toBeVisible();
    await expect(page.getByText("Demo mode")).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Return to storefront" }).click();
  await expect(page.locator("#startup-loader")).toHaveCount(0);
  await expect(page.locator("header").first()).toBeVisible();
});

const owner = { id: "owner", email: "owner@gmail.com", role: "OWNER", active: true, revision: 1 };
const staff = { id: "staff", email: "staff@gmail.com", role: "STAFF", active: true, revision: 1 };
const pageData = { items: [], total: 0, page: 1, size: 10 };

test("live build ships no demo fixture or runtime secret and requires a valid session", async ({ page }) => {
  const assets = new URL("../../dist/phase1-live/assets/", import.meta.url);
  for (const script of (await readdir(assets)).filter(name => name.endsWith(".js"))) {
    const source = await readFile(new URL(script, assets), "utf8");
    for (const forbidden of ["fictional store data", "mock-backend-secret-must-not-ship-to-a-browser",
      "mock-local-access-key-must-not-ship-to-a-browser", "BHUVAMART_PROXY_SECRET", "BHUVAMART_LOCAL_ADMIN_KEY", "/api/local/session"]) {
      expect(source).not.toContain(forbidden);
    }
    expect(script).not.toMatch(/demo-services|fixtures/);
  }
  await page.addInitScript(() => sessionStorage.setItem("bhuvamart-admin-demo", "1"));
  let signedIn = false;
  await page.route("**/api/admin", async route => {
    const { action, input } = route.request().postDataJSON();
    switch (action) {
      case "passwordLogin":
        expect(input).toEqual({ email: owner.email, password: "browser-fixture-password" });
        signedIn = true;
        return route.fulfill({ json: { success: true, data: owner } });
      case "resetPassword":
        expect(input).toEqual({ email: owner.email, password: "changed-browser-fixture", resetCode: "a".repeat(64) });
        return route.fulfill({ json: { success: true, data: null } });
      case "logout":
        signedIn = false;
        return route.fulfill({ json: { success: true, data: null } });
      case "adminSession":
        return signedIn ? route.fulfill({ json: { success: true, data: owner } }) :
          route.fulfill({ status: 401, json: { success: false } });
      case "listAdminCategories":
        return route.fulfill({ json: { success: true, data: [] } });
      default:
        return route.fulfill({ status: 503, json: { success: false } });
    }
  });
  await page.goto(live + "/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByLabel("Email", { exact: true }).fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill("browser-fixture-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("complementary").getByText(owner.email)).toBeVisible();
  await page.goto(live + "/admin/categories");
  await expect(page.getByRole("heading", { name: "Categories", exact: true, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email", { exact: true }).fill(owner.email);
  await page.getByLabel("Reset code").fill("a".repeat(64));
  await page.getByLabel("New password").fill("changed-browser-fixture");
  await page.getByRole("button", { name: "Reset password", exact: true }).click();
  await expect(page.getByText("Password reset. Sign in with your new password.")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("browser-fixture-password");
});

test("staff navigation, direct route guard and session expiry", async ({ page }) => {
  let expired = false;
  await page.route("**/api/admin", route => {
    const { action } = route.request().postDataJSON();
    if (action === "adminSession") return route.fulfill({ json: { success: true, data: staff } });
    if (expired) return route.fulfill({ status: 401, json: { success: false } });
    return route.fulfill({ json: { success: true, data: pageData } });
  });
  await page.goto(live + "/admin/users");
  await expect(page).toHaveURL(/\/admin\/unauthorized$/);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await expect(nav(page, "Users")).toHaveCount(0);
  await expect(nav(page, "Categories")).toHaveCount(0);
  await expect(nav(page, "Settings")).toHaveCount(0);
  await nav(page, "Orders").click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  expired = true;
  await nav(page, "Products").click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByText("Your session ended. Sign in again to continue.")).toBeVisible();
});

test("owner provisions an account and updates role and activation", async ({ page }) => {
  let users = [owner];
  await page.route("**/api/admin", route => {
    const { action, input } = route.request().postDataJSON();
    if (action === "adminSession") return route.fulfill({ json: { success: true, data: owner } });
    if (action === "provisionUser") {
      expect(input).toEqual({ email: staff.email, role: "STAFF", active: true });
      users = [...users, staff];
      return route.fulfill({ json: { success: true, data: staff } });
    }
    if (action === "updateUser") {
      expect(input).toEqual({ id: staff.id, role: "ADMIN", active: false, revision: 1 });
      const updated = { ...staff, ...input, revision: 2 };
      users = [owner, updated];
      return route.fulfill({ json: { success: true, data: updated } });
    }
    return route.fulfill({ json: { success: true, data: users } });
  });
  await page.goto(live + "/admin/users");
  await expect(page.getByRole("heading", { name: "User management" })).toBeVisible();
  await page.getByLabel("Account email").fill(staff.email);
  await page.getByRole("button", { name: "Provision account" }).click();
  const row = page.getByRole("row").filter({ hasText: staff.email });
  await row.getByLabel("Role").selectOption("ADMIN");
  await row.getByLabel("Active").uncheck();
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(row.getByLabel("Active")).not.toBeChecked();
});

test("live admin outage shows retry and cannot use a saved demo session", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("bhuvamart-admin-demo", "1"));
  let requests = 0;
  await page.route("**/api/admin", async route => {
    requests += 1;
    await route.fulfill({ status: 503, json: { success: false, error: {
      code: "UNAVAILABLE", message: "The administrator service is temporarily unavailable.",
    } } });
  });
  await page.goto(live + "/admin/products");
  const error = page.getByRole("alert");
  await expect(error).toContainText("temporarily unavailable");
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(error).toContainText("temporarily unavailable");
  expect(requests).toBe(2);
});

test("demo access, overview metrics, desktop sidebar and sign out", async ({ page }) => {
  await enter(page);
  await expect(page.getByText("Demo mode")).toBeVisible();
  await expect(page.locator(".ad-metric").filter({ hasText: /^Total orders/ })).toHaveText("Total orders50");
  await expect(page.locator(".ad-metric").filter({ hasText: /^Pending orders/ })).toHaveText("Pending orders7");
  await expect(page.locator(".ad-metric").filter({ hasText: /^Low-stock products/ })).toHaveText("Low-stock products2");
  await expect(page.locator(".ad-metric").filter({ hasText: /^Confirmed revenue/ })).toHaveText("Confirmed revenue₹18,825");
  await expect(page.locator(".ad-metric").filter({ hasText: /^Total order value/ })).toHaveText("Total order value₹38,787");
  await page.getByLabel("Date range").selectOption("1");
  await expect(page.locator(".ad-metric").filter({ hasText: /^Total orders/ })).toHaveText("Total orders2");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  for (const name of ["Orders", "Products", "Inventory", "Customers", "Discounts", "Analytics", "Settings"]) {
    await nav(page, name).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await nav(page, "Customers").click();
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/customers\/[^/]+$/);
  await expect(page.getByRole("link", { name: "Back to customers" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("mobile drawer opens, navigates and closes without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Admin menu" })).toBeVisible();
  await nav(page, "Products").click();
  await expect(page.getByRole("dialog", { name: "Admin menu" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("product creation, publication, preview and editing", async ({ page }) => {
  await enter(page);
  await page.getByRole("link", { name: "Add product" }).click();
  for (const [label, value] of Object.entries({ "Product name": "Demo desk mat", SKU: "MAT-01", Category: "Home", "Short description": "A desk accessory", "Detailed description": "A fictional desk mat for review.", "Selling price": "400", MRP: "500", "Stock quantity": "9" })) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await expect(page.getByLabel("URL slug")).toHaveValue("demo-desk-mat");
  await expect(page.getByText("20% discount")).toBeVisible();
  await page.getByRole("button", { name: "Preview product" }).click();
  await expect(page.getByRole("heading", { name: "Product preview" })).toBeVisible();
  await page.getByRole("button", { name: "Save product" }).click();
  const product = page.getByRole("row").filter({ hasText: "Demo desk mat" });
  await expect(product.getByText("Draft")).toBeVisible();
  await product.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Publication status").selectOption("Active");
  await page.getByLabel("Selling price").fill("425");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(product.getByText("Active")).toBeVisible();
  await expect(product.getByText("₹425")).toBeVisible();
});

test("order search, payment filters, CSV and valid fulfilment transitions", async ({ page }) => {
  await enter(page);
  await nav(page, "Orders").click();
  await page.getByLabel("Search orders").fill("BM-0050");
  await page.getByLabel("Payment status").selectOption("Failed");
  await expect(page.getByText("No records match this view.")).toBeVisible();
  await page.getByLabel("Payment status").selectOption("Paid");
  await page.getByLabel("Fulfilment status").selectOption("Pending");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("bhuvamart-orders.csv");
  await page.getByRole("link", { name: "#BM-0050", exact: true }).click();
  await expect(page.getByLabel("Fulfilment status").locator("option")).toHaveText(["Pending", "Confirmed", "Cancelled"]);
  await page.getByLabel("Fulfilment status").selectOption("Confirmed");
  await page.getByRole("button", { name: "Save order" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByLabel("Fulfilment status")).toHaveValue("Confirmed");
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();
});

test("inventory rejects negative availability and records valid adjustments", async ({ page }) => {
  await enter(page);
  await nav(page, "Inventory").click();
  await page.getByRole("button", { name: "Adjust Everyday Canvas Tote" }).click();
  await page.getByLabel("Quantity change").fill("-22");
  await page.getByLabel("Adjustment reason").selectOption("Stock count");
  await page.getByRole("button", { name: "Save adjustment" }).click();
  await expect(page.getByRole("alert")).toHaveText("Available stock cannot become negative.");
  await page.getByLabel("Quantity change").fill("3");
  await page.getByLabel("Notes").fill("Test stock count");
  await page.getByRole("button", { name: "Save adjustment" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Test stock count" })).toContainText("+3");
  await expect(page.getByRole("row").filter({ hasText: "BM-101" })).toContainText("24");
});

test("coupon validation and settings form persistence across navigation", async ({ page }) => {
  await enter(page);
  await nav(page, "Discounts").click();
  await page.getByRole("button", { name: "Add coupon" }).click();
  await page.getByLabel("Coupon code").fill("TEST105");
  await page.getByLabel("Discount value").fill("105");
  await page.getByRole("button", { name: "Save coupon" }).click();
  await expect(page.getByRole("alert")).toContainText("Percentage discounts");
  await page.getByLabel("Discount value").fill("15");
  await page.getByRole("button", { name: "Save coupon" }).click();
  await expect(page.getByRole("row").filter({ hasText: "TEST105" })).toContainText("15%");
  await nav(page, "Settings").click();
  await page.getByLabel("Support email").fill("support@example.invalid");
  await page.getByLabel("Standard shipping charge").fill("65");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await nav(page, "Overview").click();
  await nav(page, "Settings").click();
  await expect(page.getByLabel("Support email")).toHaveValue("support@example.invalid");
  await expect(page.getByText("Not connected", { exact: true })).toHaveCount(4);
});

test("loading skeleton, missing record error and retry", async ({ page }) => {
  await enter(page);
  await expect(page.getByRole("link", { name: "#BM-0050", exact: true })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await page.getByRole("link", { name: "#BM-0050", exact: true }).click();
  await expect(page.getByRole("status", { name: "" }).filter({ hasText: "Loading" })).toBeVisible();
  await page.clock.resume();
  await expect(page.getByRole("heading", { name: "Ordered products" })).toBeVisible();
  await page.goto(admin + "/orders/missing");
  await expect(page.getByRole("alert")).toHaveText("This record could not be found.");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("alert")).toHaveText("This record could not be found.");
});

test("storefront editor saves ordered banner and announcement fields in demo", async ({ page }) => {
  await enter(page);
  await nav(page, "Storefront").click();
  await page.getByRole("button", { name: "Add banner" }).click();
  await page.getByRole("group", { name: "Banner 1" }).getByLabel("Heading", { exact: true }).fill("Browse this week's collection");
  await page.getByLabel("Announcement text").fill("Catalogue updated");
  await page.getByLabel("Announcement active").check();
  await page.getByRole("button", { name: "Save storefront" }).click();
  await expect(page.getByRole("status")).toHaveText("Storefront saved");
  await nav(page, "Categories").click();
  await page.getByLabel("Category name", { exact: true }).fill("Accessories");
  await page.getByLabel("Category slug", { exact: true }).fill("accessories");
  await page.getByRole("button", { name: "Save category" }).click();
  await expect(page.getByRole("status")).toHaveText("Category saved");
  await nav(page, "Storefront").click();
  await expect(page.getByRole("group", { name: "Banner 1" }).getByLabel("Heading", { exact: true })).toHaveValue("Browse this week's collection");
});
