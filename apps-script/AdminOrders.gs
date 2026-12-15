function setupOrderEditing() {
  return scriptLock(() => {
    const props = PropertiesService.getScriptProperties();
    const sheet = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")).getSheetByName("Orders");
    const expected = tableColumns("Orders");
    if (!sheet || expected[26] !== "archived_at") throw new Error("Update Database.gs before migrating orders.");
    const actual = sheet.getRange(1, 1, 1, 26).getValues()[0];
    if (actual.join(" ") !== expected.slice(0, 26).join(" ")) throw new Error("Unexpected Orders headers; migration stopped.");
    if (sheet.getMaxColumns() < 27) sheet.insertColumnsAfter(sheet.getMaxColumns(), 27 - sheet.getMaxColumns());
    const header = sheet.getRange(1, 27);
    if (header.getValue() && header.getValue() !== "archived_at") throw new Error("Column AA is already in use; migration stopped.");
    header.setValue("archived_at").setBackground("#00545B").setFontColor("#FFFFFF").setFontWeight("bold");
    sheet.getRange("AA2:AA").setNumberFormat("@");
    SpreadsheetApp.flush();
    return { migrated: true };
  });
}

function editOrderDetails(input, ctx) {
  const { row, index } = lookup(ctx.rows.Orders, input.id);
  if (row[26]) fail("INVALID", "Restore this deleted order before editing it.");
  versionCheck(row[25], input.update?.version);
  const update = input.update || {};
  const oldItems = ctx.rows.Order_Items.map((item, index) => ({ item, index })).filter(({ item }) => item[0] === row[0]);
  const fields = {};
  if (update.delivery !== undefined) {
    const customer = customerDetails(update.delivery);
    Object.assign(fields, { 2: customer.name, 3: customer.phone, 4: customer.email,
      5: customer.address, 6: customer.city, 7: customer.state, 8: customer.pincode });
  }
  if (update.items !== undefined) {
    if (!Array.isArray(update.items) || !update.items.length || update.items.length > 20) fail("INVALID", "Add between 1 and 20 products.");
    const seen = new Set();
    const items = update.items.map(item => {
      const id = text(item?.productId, 64, true);
      if (seen.has(id)) fail("INVALID", "Each product can appear only once.");
      seen.add(id);
      const product = lookup(ctx.rows.Products, id).row;
      const quantity = integer(item.quantity, 1, 999);
      const price = money(item.price);
      if (price === null) fail("INVALID", "Enter a valid unit price with up to two decimal places.");
      if (!oldItems.some(({item}) => String(item[1]) === id) && (product[12] !== true || product[15] !== "Active")) fail("INVALID", "Only active products can be added.");
      return [row[0], id, product[1], product[3], quantity, price / 100, quantity * price / 100];
    });
    const shipping = money(update.shipping ?? row[10]);
    const discount = money(update.discount ?? row[22] ?? 0);
    const subtotal = items.reduce((sum, item) => sum + money(item[5]) * item[4], 0);
    if (shipping === null || discount === null || discount > subtotal + shipping || !Number.isSafeInteger(subtotal + shipping)) fail("INVALID", "Check shipping and discount amounts.");
    const changed = items.length !== oldItems.length || items.some(item => !oldItems.some(({item: old}) =>
      String(old[1]) === item[1] && old[4] === item[4] && money(old[5]) === money(item[5]))) || shipping !== money(row[10]) || discount !== money(row[22] || 0);
    if (changed) {
      if (ctx.role === "STAFF") fail("FORBIDDEN", "Only a manager can change order products or prices.");
      if (row[12] !== "cod" || row[13] !== "pending" || !["received", "pending", "confirmed", "packed"].includes(row[14])) {
        fail("INVALID", "Products and amounts can be changed only on unshipped, unpaid COD orders. Online payments keep their original order amounts.");
      }
      const oldQuantities = new Map(oldItems.map(({item}) => [String(item[1]), item[4]]));
      const quantities = new Map(items.map(item => [String(item[1]), item[4]]));
      for (const id of new Set([...oldQuantities.keys(), ...quantities.keys()])) {
        const change = (oldQuantities.get(id) || 0) - (quantities.get(id) || 0);
        if (!change) continue;
        const product = lookup(ctx.rows.Products, id);
        const stock = integer(product.row[9]);
        const next = integer(stock + change);
        if (next < Number(product.row[16] || 0)) fail("STOCK", "Not enough available stock for " + product.row[3] + ".");
        ctx.patch("Products", product.index, { 9: next, 14: ctx.now, 22: Number(product.row[22] || 0) + 1 });
        inventoryLog(id, stock, change, "Order edit", "Administrator updated quantities", row[0], ctx);
      }
      items.forEach((item, i) => i < oldItems.length ? ctx.replace("Order_Items", oldItems[i].index, item) : ctx.append("Order_Items", item));
      oldItems.slice(items.length).forEach(({index}) => ctx.replace("Order_Items", index, ["", "", "", "", "", "", ""]));
      Object.assign(fields, { 9: subtotal / 100, 10: shipping / 100, 11: (subtotal + shipping - discount) / 100, 22: discount / 100 });
    }
  }
  ctx.patch("Orders", index, fields);
  return updateOrder(input, ctx);
}

function archiveAdminOrder(input, ctx, restore) {
  if (ctx.role === "STAFF") fail("FORBIDDEN", "Only a manager can delete or restore orders.");
  const { row, index } = lookup(ctx.rows.Orders, input.id);
  versionCheck(row[25], input.version);
  if (Boolean(row[26]) === restore) {
    ctx.patch("Orders", index, { 26: restore ? "" : ctx.now, 17: ctx.now, 25: Number(row[25] || 0) + 1 });
  }
  // Deletion archives the record. Fulfilment, inventory and payment history stay intact.
  return { id: row[0], archived: !restore };
}
