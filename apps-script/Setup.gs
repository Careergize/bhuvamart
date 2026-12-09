function setupStore() { return setupDatabase(); }

function setupAdminLogin() {
  migrateAdminAuthSchema();
  console.log("Admin login setup complete. Users, Sessions and AuditLogs are registered.");
}

function validation(range, builder) {
  range.setDataValidation(builder.setAllowInvalid(false).build());
}

function protectedRange(range, description) {
  const sheet = range.getSheet();
  const existing = sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE)
    .find(item => item.getDescription() === description);
  if (existing) {
    existing.setRange(range);
    return;
  }
  const protection = range.protect().setDescription(description);
  const current = Session.getEffectiveUser();
  protection.addEditor(current);
  protection.removeEditors(protection.getEditors().filter((user) => user.getEmail() !== current.getEmail()));
  if (protection.canDomainEdit()) protection.setDomainEdit(false);
}


function migrateAdminAuthSchema() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("SPREADSHEET_ID");
  if (!id || props.getProperty("SCHEMA_VERSION") !== SCHEMA_VERSION ||
      (props.getProperty("ENVIRONMENT") === "test" && id !== props.getProperty("TEST_SPREADSHEET_ID"))) {
    throw new Error("Configure and initialize the intended workbook first.");
  }
  return scriptLock(() => {
    const version = props.getProperty("AUTH_SCHEMA_VERSION");
    // For the two-column layout, validate every auth table below before
    // registering the current version. Preserve accounts and session data.
    if (version && version !== AUTH_SCHEMA_VERSION && !simpleUsersEnabled(props)) {
      throw new Error("Unsupported authentication schema version.");
    }
    const file = SpreadsheetApp.openById(id);
    const tabs = JSON.parse(props.getProperty("TAB_IDS") || "{}");
    for (const [name, fields] of Object.entries(AUTH_TABLES)) {
      const sheet = file.getSheetByName(name);
      if (!sheet || !sheet.getLastRow()) continue;
      const expected = (name === "Users" && simpleUsersEnabled(props) ? "username password" : fields).split(" ");
      const actual = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const minimum = name === "Users" && !simpleUsersEnabled(props) ? 8 : expected.length;
      if (!actual[0] || actual.length < minimum || actual.slice(0, expected.length).some((value, index) => value !== expected[index])) {
        throw new Error("Unexpected headers in " + name + ". Back up and reconcile the columns before migrating.");
      }
    }
    for (const [name, fields] of Object.entries(AUTH_TABLES)) {
      const columns = (name === "Users" && simpleUsersEnabled(props) ? "username password" : fields).split(" ");
      const sheet = file.getSheetByName(name) || file.insertSheet(name);
      if (sheet.getMaxColumns() < columns.length) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), columns.length - sheet.getMaxColumns());
      }
      sheet.getRange(1, 1, 1, columns.length).setValues([columns]).setFontWeight("bold");
      sheet.setFrozenRows(1);
      protectedRange(sheet.getRange(1, 1, sheet.getMaxRows(), columns.length), "BhuvaMart authentication data");
      tabs[name] = sheet.getSheetId();
    }
    SpreadsheetApp.flush();
    props.setProperties({ TAB_IDS: JSON.stringify(tabs), AUTH_SCHEMA_VERSION });
  });
}
