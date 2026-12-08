function normalizeCoupon(value) {
  if (typeof value !== "string" || !/^[A-Z0-9_-]{3,32}$/i.test(value.trim())) fail("INVALID", "Enter a valid coupon code.");
  return value.trim().toUpperCase();
}
function enabledCoupon(code, rows, timestamp) {
  const row = (rows.Discounts || []).find(item => item[1] === code && item[9] === true && !item[10]);
  const day = Utilities.formatDate(new Date(timestamp), "Asia/Kolkata", "yyyy-MM-dd");
  if (!row || day < row[6] || day > row[7] ||
      rows.Orders.filter(order => order[21] === row[0]).length >= Number(row[8])) {
    fail("INVALID", "This coupon is unavailable or has reached its usage limit.");
  }
  return couponRecord(row);
}
function discountFor(coupon, subtotal) {
  if (subtotal < money(coupon.minimum)) fail("INVALID", "The order does not meet the coupon minimum.");
  const discount = coupon.kind === "Fixed" ? money(coupon.value) : Math.round(subtotal * coupon.value / 100);
  const cap = coupon.kind === "Percentage" && coupon.maximum ? money(coupon.maximum) : subtotal;
  return Math.min(subtotal, discount, cap);
}
