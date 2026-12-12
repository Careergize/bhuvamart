function reconcileCodPayment(input, ctx) {
  if (ctx.props.getProperty("ALLOW_COD_RECONCILIATION") !== "true") fail("FORBIDDEN", "COD reconciliation requires merchant approval.");
  const { row, index } = lookup(ctx.rows.Orders, input.id);
  const evidence = text(input.evidence, 120, true);
  versionCheck(row[25], input.version);
  if (row[12] !== "cod" || ctx.rows.Payments.some(payment => payment[5] === evidence)) {
    fail("CONFLICT", "Payment method or evidence is already recorded.");
  }
  const collecting = input.status === "Paid" && row[13] === "pending" && row[14] === "delivered";
  const refunding = input.status === "Refunded" && row[13] === "collected" && row[14] === "returned";
  const failed = input.status === "Failed" && row[13] === "pending" && ["cancelled", "returned"].includes(row[14]);
  if (!collecting && !refunding && !failed) fail("INVALID", "This order cannot move to the requested payment status.");
  if (integer(input.amountPaise) !== (failed ? 0 : money(row[11]))) fail("INVALID", "Evidence must match the payment amount.");
  const payment = [ctx.uuid(), row[0], "COD", input.status, input.amountPaise, evidence, ctx.now];
  ctx.append("Payments", payment);
  ctx.patch("Orders", index, { 13: collecting ? "collected" : refunding ? "refunded" : "failed", 17: ctx.now, 25: Number(row[25] || 0) + 1 });
  return { id: payment[0], orderId: row[0], status: payment[3], amountPaise: payment[4], timestamp: payment[6] };
}

function razorpayRequest(props, path, body) {
  const key = props.getProperty("RAZORPAY_KEY_ID");
  const secret = props.getProperty("RAZORPAY_KEY_SECRET");
  if (!key || !secret) fail("CLOSED", "Online payments are not configured.");
  const response = UrlFetchApp.fetch("https://api.razorpay.com/v1/" + path, {
    method: body ? "post" : "get", muteHttpExceptions: true,
    headers: { Authorization: "Basic " + Utilities.base64Encode(key + ":" + secret) },
    ...(body && { contentType: "application/json", payload: JSON.stringify(body) }),
  });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) fail("RETRY", "Payment provider is unavailable. Retry this checkout.");
  try { return JSON.parse(response.getContentText()); }
  catch (_) { fail("RETRY", "Payment provider returned an invalid response. Retry this checkout."); }
}

function prepareRazorpayOrder(input, services, clientKey) {
  if (!services.schema2 || !services.razorpayEnabled) fail("CLOSED", "Online payments are not configured.");
  if (!Number.isSafeInteger(input.total) || input.total < 100) fail("INVALID", "Razorpay requires an order total of at least ₹1. Choose cash on delivery for this order.");
  // Persist the store order and deduct inventory before opening payment checkout.
  // The same submission key always recovers the same store order.
  const receipt = createOrder({ ...input, paymentMethod: "razorpay" }, services, clientKey);
  return services.lock(() => {
    const rows = services.read(["Orders", "Payments", "Order_Items"]);
    const order = rows.Orders.find(row => row[0] === receipt.orderId);
    if (!order || ["cancelled", "returned"].includes(order[14])) fail("CONFLICT", "This order is no longer payable. Contact the store.");
    if (order[13] === "paid") return { receipt: receiptFrom(order, rows.Order_Items) };
    const index = rows.Payments.findIndex(row => row[1] === order[0] && row[2] === "Razorpay" && row[3] === "Pending");
    if (index < 0) fail("RETRY", "The payment record is unavailable. Contact the store with order " + order[0]);
    const payment = rows.Payments[index];
    let providerOrderId = String(payment[5] || "");
    if (!providerOrderId) {
      const result = services.razorpay("orders", { amount: receipt.total, currency: "INR", receipt: order[0], notes: { store_order_id: order[0] } });
      if (!/^order_[a-zA-Z0-9]+$/.test(result.id || "") || result.amount !== receipt.total || result.currency !== "INR") fail("RETRY", "Payment order could not be created.");
      providerOrderId = result.id;
      services.batch(patchCells(services.tabs.Payments, index, { 5: providerOrderId }));
    }
    return { keyId: services.razorpayKeyId, razorpayOrderId: providerOrderId, orderId: order[0], amount: receipt.total, currency: "INR" };
  });
}

function recordRazorpayPayment(services, orderId, providerOrderId, paymentId) {
  return services.lock(() => {
    const rows = services.read(["Orders", "Payments", "Order_Items"]);
    const orderIndex = rows.Orders.findIndex(row => row[0] === orderId && row[12] === "razorpay");
    const paymentIndex = rows.Payments.findIndex(row => row[1] === orderId && row[2] === "Razorpay" && row[5] === providerOrderId);
    if (orderIndex < 0 || paymentIndex < 0) fail("INVALID", "Payment does not match this order.");
    const order = rows.Orders[orderIndex];
    const payment = services.razorpay("payments/" + encodeURIComponent(paymentId));
    if (payment.id !== paymentId || payment.order_id !== providerOrderId || payment.amount !== money(order[11]) || payment.currency !== "INR") fail("INVALID", "Payment amount or order did not match.");
    if (payment.status !== "captured" || payment.captured !== true) fail("RETRY", "Payment is awaiting confirmation. Retry confirmation without paying again.");
    if (order[13] !== "paid") {
      services.batch([
        ...patchCells(services.tabs.Orders, orderIndex, { 13: "paid", 17: services.now(), 25: Number(order[25] || 0) + 1 }),
        ...patchCells(services.tabs.Payments, paymentIndex, { 3: "Paid", 6: services.now() }),
        appends(services.tabs.Audit_Logs, [[services.uuid(), "razorpay_captured:" + paymentId, "committed", services.now(), ""]]),
      ]);
      order[13] = "paid";
    }
    return receiptFrom(order, rows.Order_Items);
  });
}

function verifyRazorpayPayment(input, services) {
  const { key, razorpay_order_id: providerOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = input;
  if (typeof key !== "string" || !/^order_[a-zA-Z0-9]+$/.test(providerOrderId || "") ||
      !/^pay_[a-zA-Z0-9]+$/.test(paymentId || "") || !/^[a-f0-9]{64}$/.test(signature || "")) fail("INVALID", "Invalid payment confirmation.");
  const rows = services.read(["Orders", "Payments"]);
  const order = rows.Orders.find(row => row[1] === key && row[12] === "razorpay");
  const storedPayment = rows.Payments.find(row => row[1] === order?.[0] && row[2] === "Razorpay" && row[5] === providerOrderId);
  if (!storedPayment || !equalSignature(signature, services.razorpaySignature(String(storedPayment[5]) + "|" + paymentId))) fail("INVALID", "Payment verification failed.");
  return recordRazorpayPayment(services, order[0], String(storedPayment[5]), paymentId);
}

// A server reconciliation job also handles browser closure or a lost callback.
function processRazorpayPayments() {
  const services = sheetServices(PropertiesService.getScriptProperties());
  if (!services.razorpayEnabled) return;
  const payments = services.read(["Payments"]).Payments.filter(row => row[2] === "Razorpay" && row[3] === "Pending" && /^order_[a-zA-Z0-9]+$/.test(row[5] || ""));
  // Rotate the scan so older abandoned orders do not starve recent payments.
  const offset = payments.length ? Math.floor(Date.now() / (15 * 60000)) * 10 % payments.length : 0;
  for (const row of [...payments.slice(offset), ...payments.slice(0, offset)].slice(0, 10)) {
    try {
      const result = services.razorpay("orders/" + encodeURIComponent(row[5]) + "/payments");
      const captured = (result.items || []).find(item => item.status === "captured");
      if (captured) recordRazorpayPayment(services, row[1], row[5], captured.id);
    } catch (_) { console.warn("Razorpay reconciliation pending for store order " + row[1]); }
  }
}

function verifyRazorpayConnection() {
  const result = razorpayRequest(PropertiesService.getScriptProperties(), "orders?count=1");
  console.log("Razorpay API connection verified: " + (result.entity === "collection"));
}
