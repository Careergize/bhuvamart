function runBackendSmokeTests() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("ENABLE_EMAIL_NOTIFICATIONS") === "true" || acceptsOrders(props)
      || props.getProperty("ALLOW_COD_RECONCILIATION") === "true") {
    throw new Error("Disable checkout, COD reconciliation and email for the isolated smoke test.");
  }
  setupTestDatabase();
  const services = sheetServices(props);
  const names = [...Object.keys(TABLES), ...Object.keys(ADMIN_TABLES)];
  const before = services.read(names);
  setupTestDatabase();
  const after = services.read(names);
  if (JSON.stringify(before) !== JSON.stringify(after) || after.Settings.length !== 1) {
    throw new Error("Initialization changed business data or did not create the Settings row.");
  }
  const file = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  if (file.getSpreadsheetTimeZone() !== "Asia/Kolkata") throw new Error("Unexpected spreadsheet timezone.");
  const reloaded = sheetServices(props);
  for (const name of names) {
    const sheet = file.getSheetByName(name);
    const columns = tableColumns(name);
    if (!sheet || sheet.getSheetId() !== services.tabs[name] || sheet.getSheetId() !== reloaded.tabs[name] ||
        sheet.getLastColumn() !== columns.length ||
        sheet.getRange(1, 1, 1, columns.length).getValues()[0].join(" ") !== columns.join(" ")) {
      throw new Error("Unexpected worksheet or headers in " + name + ".");
    }
  }
  return { passed: true, schema: SCHEMA_VERSION, worksheets: names.length, names };
}
