const SCHEMA_VERSION = "2";
const EXTRA_COLUMNS = {
  Products: "publication reserved low_threshold weight dimensions seo_title seo_description version catalogue_details",
  Orders: "customer_id coupon_id discount courier notes version archived_at",
  Inventory_Logs: "notes",
  Audit_Logs: "actor",
  Settings: "business_name business_address logo delivery_text shipping_enabled pixel_id ga4_id maintenance announcement storefront_content",
};
const ADMIN_TABLES = {
  Categories: "category_id name slug active updated_at parent_id category_details",
  Customers: "customer_id name phone email updated_at",
  Discounts: "coupon_id code kind value minimum maximum starts_on expires_on usage_limit active archived_at",
  Payments: "payment_id order_id method status amount_paise evidence timestamp",
  Admins: "admin_id email active",
  System_Logs: "event_id action status timestamp",
  Order_Timeline: "event_id order_id status actor timestamp",
  Write_Receipts: "receipt_id actor action request_hash response timestamp",
  Notification_Queue: "notification_id order_id kind status attempts timestamp",
};
function tableColumns(name) {
  return [TABLES[name], EXTRA_COLUMNS[name], ADMIN_TABLES[name], AUTH_TABLES[name]].filter(Boolean).join(" ").split(" ");
}
function tableColumnIndexes(name) {
  return Object.fromEntries(tableColumns(name).map((header, index) => [header, index]));
}

function columnLetters(number) {
  let result = "";
  while (number > 0) {
    number--;
    result = String.fromCharCode(65 + number % 26) + result;
    number = Math.floor(number / 26);
  }
  return result;
}
function setupDatabase() {
  const props = PropertiesService.getScriptProperties();
  const configured = props.getProperty("SPREADSHEET_ID");
  const file = configured ? SpreadsheetApp.openById(configured) : SpreadsheetApp.getActiveSpreadsheet();
  if (!file) throw new Error("Configure SPREADSHEET_ID for a standalone project.");
  const names = [...Object.keys(TABLES), ...Object.keys(ADMIN_TABLES)];
  return scriptLock(() => {
    const version = props.getProperty("SCHEMA_VERSION");
    if (version && !["1", SCHEMA_VERSION].includes(version)) throw new Error("Unsupported database version.");
    if (props.getProperty("UNCERTAIN_ORDER")) throw new Error("Reconcile the pending write before setup.");
    const legacyWidths = { Orders: [20, 26], Products: [15, 23], Settings: [14, 23], Categories: [5, 6] };
    for (const name of names) {
      const sheet = file.getSheetByName(name);
      if (!sheet || !sheet.getLastRow()) continue;
      const columns = tableColumns(name);
      const widths = legacyWidths[name] || (TABLES[name] ? [TABLES[name].split(" ").length] : []);
      const actual = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].join(" ");
      if (![columns.length, ...widths].some(width => actual === columns.slice(0, width).join(" "))) {
        throw new Error("Unexpected headers in " + name + ". Back up the sheet and migrate its columns explicitly.");
      }
    }
    const tabIds = JSON.parse(props.getProperty("TAB_IDS") || "{}");
    for (const name of names) {
      const sheet = file.getSheetByName(name) || file.insertSheet(name);
      const columns = tableColumns(name);
      if (sheet.getMaxColumns() < columns.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), columns.length - sheet.getMaxColumns());
      const headers = sheet.getRange(1, 1, 1, columns.length);
      headers.setValues([columns]).setBackground("#00545B").setFontColor("#FFFFFF").setFontWeight("bold");
      sheet.setFrozenRows(1);
      protectedRange(headers, "BhuvaMart headers");
      protectedRange(sheet.getRange("A:A"), "BhuvaMart record IDs");
      if (["Customers", "Orders", "Payments", "Admins", "Settings", "Write_Receipts", "Inventory_Logs", "Audit_Logs", "Order_Timeline", "Notification_Queue", "Order_Items", "System_Logs"].includes(name)) {
        protectedRange(sheet.getRange(1, 1, sheet.getMaxRows(), columns.length), "BhuvaMart managed data");
      }
      if (name === "Products") protectedRange(sheet.getRange("J:J"), "BhuvaMart stock");
      columns.forEach((column, index) => {
        sheet.setColumnWidth(index + 1, /description|notes|content|address/.test(column) ? 240 : 150);
        const label = columnLetters(index + 1);
        const range = sheet.getRange(label + "2:" + label);
        if (/(_at$|^timestamp$|^starts_on$|^expires_on$)/.test(column)) range.setNumberFormat("@");
        if (/^(selling_price|mrp|subtotal|shipping_charge|total_amount|unit_price|total_price|discount|free_shipping_threshold|minimum|maximum)$/.test(column)) range.setNumberFormat("₹#,##0.00");
      });
      tabIds[name] = sheet.getSheetId();
    }
    validation(file.getSheetByName("Payments").getRange("D2:D"), SpreadsheetApp.newDataValidation().requireValueInList(["Pending", "Paid", "Failed", "Refunded"]));
    validation(file.getSheetByName("Notification_Queue").getRange("D2:D"), SpreadsheetApp.newDataValidation().requireValueInList(["pending", "sending", "sent", "failed", "skipped"]));
    validation(file.getSheetByName("Products").getRange("P2:P"), SpreadsheetApp.newDataValidation().requireValueInList(["Draft", "Active", "Archived"]));
    validation(file.getSheetByName("Orders").getRange("O2:O"), SpreadsheetApp.newDataValidation().requireValueInList(["received", "confirmed", "packed", "shipped", "delivered", "cancelled", "returned"]));
    validation(file.getSheetByName("Orders").getRange("N2:N"), SpreadsheetApp.newDataValidation().requireValueInList(["pending", "paid", "collected", "failed", "refunded"]));
    const settings = file.getSheetByName("Settings");
    if (settings.getLastRow() === 1) settings.getRange("A2:K2").setValues([[
      initialStoreName(props), "", "", "", 49, 999, false, false, "closed", "", false,
    ]]);
    file.setSpreadsheetTimeZone("Asia/Kolkata");
    SpreadsheetApp.flush();
    props.setProperties({ SPREADSHEET_ID: file.getId(), TAB_IDS: JSON.stringify(tabIds), SCHEMA_VERSION,
      STORE_TIMEZONE: "Asia/Kolkata" });
    if (!props.getProperty("ORDER_HASH_SECRET")) props.setProperty("ORDER_HASH_SECRET", Utilities.getUuid() + Utilities.getUuid());
  });
}
function patchCells(sheetId, index, fields) {
  return Object.entries(fields).map(([column, value]) => ({ updateCells: {
    start: { sheetId, rowIndex: index + 1, columnIndex: Number(column) },
    rows: [{ values: [cell(value)] }], fields: "userEnteredValue",
  } }));
}
function recoverPending(services, rows) {
  const pending = services.pending();
  if (!pending) return;
  let marker;
  try { marker = JSON.parse(pending); } catch { marker = null; }
  const tables = ["Orders", "Inventory_Logs", "Write_Receipts"];
  const relevant = marker?.table ? tables.filter(name => name === marker.table) : tables;
  if (!relevant.length) return;
  const known = rows || services.read(relevant);
  if (relevant.some(name => known[name]?.some(row => row[0] === (marker?.id || pending)))) services.setPending(null);
}
function setupTestDatabase() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("ENVIRONMENT") !== "test" || !props.getProperty("SPREADSHEET_ID") || props.getProperty("TEST_SPREADSHEET_ID") !== props.getProperty("SPREADSHEET_ID")) {
    throw new Error("Use a separate project and spreadsheet with ENVIRONMENT=test.");
  }
  setupDatabase();
}
function reconcilePendingWrite() {
  const services = sheetServices(PropertiesService.getScriptProperties());
  return services.lock(() => {
    recoverPending(services);
    return { blocked: Boolean(services.pending()) };
  });
}

function initialStoreName(props) {
  const value = String(props.getProperty("STORE_NAME") || "").trim();
  return value && value.length <= 100 && !/^[=+@-]|[\x00-\x1f]/.test(value) ? value : "BhuvaMart";
}

function seedTestCatalogue() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("SPREADSHEET_ID");
  if (props.getProperty("ENVIRONMENT") !== "test" || !id || props.getProperty("TEST_SPREADSHEET_ID") !== id
      || acceptsOrders(props) || props.getProperty("ENABLE_EMAIL_NOTIFICATIONS") === "true") {
    throw new Error("Point TEST_SPREADSHEET_ID at an isolated configured workbook, with orders and email disabled.");
  }
  setupTestDatabase();
  const actor = Session.getEffectiveUser().getEmail().trim().toLowerCase();
  if (!authEmail(actor)) throw new Error("Run test seeding from the authorized Apps Script editor.");
  const product = {
    name: "Test kitchen tray", slug: "isolated-test-kitchen-tray", sku: "ISOLATED-TEST-TRAY",
    category: "Kitchen", summary: "Test workbook fixture", description: "Temporary test catalogue item.",
    mrp: 500, price: 400, stock: 3, threshold: 1, images: [], status: "Draft",
    specifications: "", weight: "", dimensions: "", seoTitle: "", seoDescription: "",
  };
  return runAdmin("createProduct", { key: "f7f734d6-a555-447d-9ca2-58fc99036c08", product }, actor, props, sheetServices(props));
}
