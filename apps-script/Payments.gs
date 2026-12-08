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
