import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import { onRequest } from "../functions/api/commerce.js";

const code = (await Promise.all(["Commerce", "Payments", "Server"].map(name => readFile(new URL(`../apps-script/${name}.gs`, import.meta.url), "utf8")))).join("\n");
const signature = message => createHmac("sha256", "test-secret").update(message).digest("hex");
function fixture() {
  const order = ["store-order", "submission-key", "Buyer", "9876543210", "", "Street", "City", "State", "682001", 350, 50, 400, "razorpay", "pending", "received"];
  order[25] = 1;
  const db = { Orders: [order], Payments: [["payment-row", order[0], "Razorpay", "Pending", 40000, "order_test123", "now"]],
    Order_Items: [[order[0], "p1", "SKU", "Pad", 1, 350]], Audit_Logs: [] };
  let payment = { id: "pay_test123", order_id: "order_test123", amount: 40000, currency: "INR", status: "captured", captured: true };
  let writes = 0;
  const runtime = vm.runInNewContext(code + `
    patchCells = (table, index, fields) => [{table,index,fields}];
    appends = (table, rows) => ({table,rows});
    createOrder = () => receiptFrom(testOrder, testItems);
    ({ verifyRazorpayPayment, prepareRazorpayOrder, quoteCart, processRazorpayPayments });
  `, { testOrder: order, testItems: db.Order_Items, console });
  const services = { schema2: true, razorpayEnabled: true, razorpayKeyId: "rzp_test_key", lock: work => work(),
    read: () => db, tabs: Object.fromEntries(Object.keys(db).map(key => [key, key])), now: () => "now", uuid: () => "audit-id",
    razorpaySignature: signature, razorpay: path => path === "orders" ? { id: "order_new123", amount: 40000, currency: "INR" } : payment,
    batch: requests => { writes++; for (const request of requests) {
      if (request.rows) db[request.table].push(...request.rows);
      else Object.assign(db[request.table][request.index], request.fields);
    } },
  };
  const input = { key: order[1], razorpay_order_id: "order_test123", razorpay_payment_id: "pay_test123", razorpay_signature: signature("order_test123|pay_test123") };
  return { runtime, services, input, db, writes: () => writes, setPayment: value => { payment = { ...payment, ...value }; } };
}

test("only a signed, captured payment with matching amount and stored order marks an order paid", () => {
  const f = fixture();
  const receipt = f.runtime.verifyRazorpayPayment(f.input, f.services);
  assert.equal(receipt.paymentStatus, "paid");
  assert.equal(receipt.total, 40000);
  assert.equal(f.db.Payments[0][3], "Paid");
  assert.equal(f.writes(), 1);
  f.runtime.verifyRazorpayPayment(f.input, f.services);
  assert.equal(f.writes(), 1, "duplicate verification must not repeat writes");
});

for (const [name, change] of [
  ["forged signature", f => { f.input.razorpay_signature = "0".repeat(64); }],
  ["different provider order", f => { f.input.razorpay_order_id = "order_other"; f.input.razorpay_signature = signature("order_other|pay_test123"); }],
  ["different submission", f => { f.input.key = "other-key"; }],
  ["wrong amount", f => f.setPayment({ amount: 1 })],
  ["wrong currency", f => f.setPayment({ currency: "USD" })],
  ["authorized but uncaptured", f => f.setPayment({ status: "authorized", captured: false })],
]) test(`rejects ${name} without marking paid`, () => {
  const f = fixture(); change(f);
  assert.throws(() => f.runtime.verifyRazorpayPayment(f.input, f.services));
  assert.equal(f.db.Orders[0][13], "pending");
  assert.equal(f.writes(), 0);
});

test("resume payment reuses persisted provider order; already-paid order returns receipt", () => {
  const f = fixture();
  const session = f.runtime.prepareRazorpayOrder({ total: 40000 }, f.services, "client");
  assert.equal(session.razorpayOrderId, "order_test123");
  assert.equal(session.amount, 40000);
  f.runtime.verifyRazorpayPayment(f.input, f.services);
  assert.equal(f.runtime.prepareRazorpayOrder({ total: 40000 }, f.services, "client").receipt.paymentStatus, "paid");
});

test("closed store can quote item prices with no delivery charge, regardless of shipping settings", () => {
  const f = fixture();
  const products = [{ id: "p1", stock: 2, price: 350, name: "Pad", sku: "SKU" }];
  const settings = { open: false, cod: false, shipping: 5000, threshold: null };
  assert.equal(f.runtime.quoteCart([{ productId: "p1", quantity: 1 }], products, settings).total, 35000);
  assert.equal(f.runtime.quoteCart([{ productId: "p1", quantity: 1 }], products, { ...settings, shipping: null }).shipping, 0);
});

test("payment endpoints remain gated by order submission switch and same origin", async () => {
  for (const action of ["payment-order", "payment-verify"]) {
    const request = new Request(`https://shop.example/api/commerce?action=${action}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://other.example" }, body: "{}" });
    assert.equal((await onRequest({ request: request.clone(), env: { BHUVAMART_ENABLE_COMMERCE: "true" } })).status, 404);
    assert.equal((await onRequest({ request, env: { BHUVAMART_ENABLE_COMMERCE: "true", BHUVAMART_ENABLE_ORDER_SUBMISSION: "true" } })).status, 403);
  }
});
