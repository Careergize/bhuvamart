import { expect, test } from "@playwright/test";
import { demoPort, testOrigin } from "./origins";

const demo = testOrigin(demoPort);

test("development fixture storefront browses, retains cart and opens local checkout without an API", async ({ page }) => {
  const apiCalls: string[] = [];
  await page.route("**/api/**", route => {
    apiCalls.push(route.request().url());
    return route.abort();
  });
  await page.goto(demo + "/product/1");
  await expect(page.getByRole("heading", { name: "Heavyweight Boxy Cotton Tee" })).toBeVisible();
  await page.getByRole("button", { name: "Add to Cart", exact: true }).first().click();
  await page.goto(demo + "/cart");
  await expect(page.getByText("Heavyweight Boxy Cotton Tee", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Place Order", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  for (const method of [/Cash on Delivery/, /UPI/, /Credit.*Debit/, /Net\s?banking/i]) {
    await expect(page.getByText(method).filter({ visible: true }).first()).toBeVisible();
  }
  await page.getByRole("button", { name: /Place Order/ }).click();
  await expect(page).toHaveURL(/\/order-success$/);
  expect(apiCalls).toEqual([]);
});
