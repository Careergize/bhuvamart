const AUTH_SCHEMA_VERSION = "2";
const AUTH_ROLES = ["OWNER", "ADMIN", "STAFF"];
const AUTH_TABLES = {
  Users: "user_id email role active google_subject revision created_at updated_at username password_hash reset_token_hash reset_expires_at",
  Sessions: "token_hash user_id created_at expires_at revoked_at login_nonce_hash mode",
  AuditLogs: "event_id event outcome timestamp actor target details",
};
const OWNER_ACTIONS = ["listUsers", "provisionUser", "updateUser", "issuePasswordReset", "listSecurityAuditLogs",
  "listAuditLogs", "getSettings", "updateSettings"];
const STAFF_ACTIONS = ["listAdminProducts", "getAdminProduct", "createProduct", "updateProduct",
  "archiveProduct", "publishProduct", "duplicateProduct", "listAdminCategories", "listOrders", "getOrder",
  "updateOrderStatus", "updateTrackingDetails", "getInventory", "adjustStock", "getInventoryLogs", "recordCodPayment"];
const MANAGER_ACTIONS = ["createCategory", "updateCategory", "archiveCategory", "exportOrders",
  "listCustomers", "getCustomer", "listCoupons", "createCoupon", "updateCoupon", "archiveCoupon",
  "getDashboardMetrics", "getSalesReport", "getStorefrontSettings", "updateStorefrontSettings",
  "createBanner", "updateBanner", "archiveBanner", "updateHomepageSections"];

function authEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

function authProfile(row) {
  return { id: row[0], email: row[1], role: row[2], active: row[3] === true, revision: row[5] };
}

function passwordCredential(value) {
  return typeof value === "string" && /^pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(value);
}

function activeAuthAccount(email, users) {
  if (!email) return null;
  const matches = users.filter(row => authEmail(row[1]) === email);
  const row = matches.length === 1 && matches[0];
  return row && row[3] === true && AUTH_ROLES.includes(row[2]) ? row : null;
}

function replaceAuthPassword(user, passwordHash, event, props, services, users, sessions) {
  if (!passwordCredential(passwordHash)) fail("INVALID", "Invalid password verifier.");
  const now = services.now();
  const changes = { 5: user[5] + 1, 7: now, 9: passwordHash, 10: "", 11: "" };
  const revocations = sessions.flatMap((row, index) => row[1] === user[0] && !row[4]
    ? patchCells(services.tabs.Sessions, index, { 4: now }) : []);
  commitAuthChange(props, services, [...patchCells(services.tabs.Users, users.indexOf(user), changes), ...revocations], event, user[1]);
  return null;
}

function redeemPasswordReset(input, props, services) {
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const user = activeAuthAccount(authEmail(input.email), Users);
  if (!user || typeof input.resetHash !== "string" || !/^[a-f0-9]{64}$/.test(input.resetHash) ||
      typeof user[10] !== "string" || !equalSignature(input.resetHash, user[10]) ||
      !(Date.parse(user[11]) > Date.parse(services.now()))) {
    services.batch([authAudit(services, "password_reset", "denied")]);
    authDenied();
  }
  return replaceAuthPassword(user, input.passwordHash, "password_reset", props, services, Users, Sessions);
}

function authPasswordLogin(input, props, services) {
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const user = activeAuthAccount(authEmail(input.email), Users);
  if (!user || !passwordCredential(user[9]) || input.id !== user[0] || input.revision !== user[5] ||
      typeof input.tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
      Sessions.some(row => row[0] === input.tokenHash)) authDenied();
  const now = services.now();
  const expires = new Date(Date.parse(now) + 28800000).toISOString();
  commitAuthChange(props, services, [appends(services.tabs.Sessions, [[input.tokenHash, user[0], now, expires, "", "", "password"]])],
    "password_login", user[1]);
  return authProfile(user);
}

function authAudit(services, event, outcome, actor = "", target = "", details = "") {
  return appends(services.tabs.AuditLogs, [[services.uuid(), event, outcome, services.now(), actor, target, details]]);
}

// Sheets applies a batch atomically, but the caller can lose the response.
function commitAuthChange(props, services, requests, event, actor, target, details) {
  const audit = authAudit(services, event, "success", actor, target, details);
  const id = audit.appendCells.rows[0].values[0].userEnteredValue.stringValue;
  props.setProperty("AUTH_PENDING_CHANGE", JSON.stringify({ id, event, at: services.now() }));
  try { services.batch([...requests, audit]); }
  catch { fail("RETRY", "An authentication change needs reconciliation."); }
  props.deleteProperty("AUTH_PENDING_CHANGE");
}

function reconcileAdminAuthChange() {
  const props = PropertiesService.getScriptProperties();
  return scriptLock(() => {
    const pending = JSON.parse(props.getProperty("AUTH_PENDING_CHANGE") || "null");
    if (!pending) return { blocked: false };
    const services = sheetServices(props);
    authTabsReady(props, services);
    const committed = services.read(["AuditLogs"]).AuditLogs.some(row => row[0] === pending.id);
    if (committed) {
      if (pending.event === "initialize_owner") props.deleteProperty("FIRST_OWNER_EMAIL");
      props.deleteProperty("AUTH_PENDING_CHANGE");
    }
    return { blocked: !committed, ...pending };
  });
}

function authDenied() { fail("UNAUTHORIZED", "Sign in with an approved administrator account."); }

function authTabsReady(props, services) {
  const version = props.getProperty("AUTH_SCHEMA_VERSION");
  if (version && version !== AUTH_SCHEMA_VERSION) {
    fail("UNAVAILABLE", "Run setupAdminLogin in Apps Script to upgrade administrator authentication.");
  }
  if (version === AUTH_SCHEMA_VERSION && Object.keys(AUTH_TABLES).every(name => Number.isInteger(services.tabs[name]))) return;

  const workbook = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  for (const [name, fields] of Object.entries(AUTH_TABLES)) {
    const tab = workbook.getSheetByName(name);
    if (!tab) fail("UNAVAILABLE", "Missing " + name + " tab. Run setupAdminLogin in Apps Script.");
    const columns = fields.split(" ");
    if (tab.getMaxColumns() < columns.length) fail("UNAVAILABLE", "Incomplete " + name + " headers. Run setupAdminLogin in Apps Script.");
    const headers = tab.getRange(1, 1, 1, columns.length).getValues()[0];
    if (!columns.every((column, index) => headers[index] === column)) {
      fail("UNAVAILABLE", "Incorrect " + name + " headers. Run setupAdminLogin in Apps Script and check its execution log.");
    }
    services.tabs[name] = tab.getSheetId();
  }
}

function authLogin(input, props, services) {
  const email = authEmail(input.email);
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const user = activeAuthAccount(email, Users);
  if (!user || input.local !== true || !localAdminEnabled(props, email) ||
      typeof input.tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
      Sessions.some(row => row[0] === input.tokenHash)) {
    services.batch([authAudit(services, "local_login", "denied")]);
    authDenied();
  }
  const now = services.now();
  const expires = new Date(Date.parse(now) + 3600000).toISOString();
  commitAuthChange(props, services, [appends(services.tabs.Sessions, [[input.tokenHash, user[0], now, expires, "", "", "local"]])],
    "local_login", email);
  return authProfile(user);
}

function localAdminEnabled(props, email) {
  return props.getProperty("ENVIRONMENT") === "test" && props.getProperty("ENABLE_LOCAL_ADMIN") === "true" &&
    props.getProperty("TEST_SPREADSHEET_ID") === props.getProperty("SPREADSHEET_ID") &&
    email === authEmail(props.getProperty("LOCAL_ADMIN_EMAIL"));
}

function authThrottle(props, clientKey, accountKey, now) {
  const minute = Math.floor(now / 60000);
  const stored = JSON.parse(props.getProperty("AUTH_LOGIN_RATE") || "null");
  const rate = stored?.minute === minute ? stored : { minute, total: 0, clients: {} };
  const count = rate.clients[clientKey] || 0;
  if (count >= 6 || rate.total >= 40) fail("RATE_LIMIT", "Too many attempts. Try again shortly.");
  rate.clients[clientKey] = count + 1;
  rate.total++;
  props.setProperty("AUTH_LOGIN_RATE", JSON.stringify(rate));
  if (typeof accountKey === "string" && /^[a-f0-9]{16}$/.test(accountKey)) {
    const window = Math.floor(now / 300000);
    const previous = JSON.parse(props.getProperty("AUTH_ACCOUNT_RATE") || "null");
    const accounts = previous?.window === window ? previous : { window, counts: {} };
    const attempts = accounts.counts[accountKey] || 0;
    if (attempts >= 8) fail("RATE_LIMIT", "Too many attempts. Try again shortly.");
    accounts.counts[accountKey] = attempts + 1;
    props.setProperty("AUTH_ACCOUNT_RATE", JSON.stringify(accounts));
  }
  return { allowed: true };
}

function authSession(tokenHash, props, services) {
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) authDenied();
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const index = Sessions.findIndex(row => row[0] === tokenHash);
  const session = Sessions[index];
  const user = session && Users.find(row => row[0] === session[1]);
  if (!user || user[3] !== true || !AUTH_ROLES.includes(user[2]) || session[4] ||
      (session[6] !== "password" && !(session[6] === "local" && localAdminEnabled(props, user[1]))) ||
      !(Date.parse(session[3]) > Date.parse(services.now()))) authDenied();
  return { user, index, Users, Sessions };
}

function authPermission(role, action) {
  if (STAFF_ACTIONS.includes(action)) return;
  if (MANAGER_ACTIONS.includes(action) && (role === "ADMIN" || role === "OWNER")) return;
  if (OWNER_ACTIONS.includes(action) && role === "OWNER") return;
  fail("FORBIDDEN", "Your role does not allow this operation.");
}

function authManage(action, input, session, props, services) {
  const { user, Users, Sessions } = session;
  if (action === "listUsers") return Users.filter(row => row[0]).map(authProfile);
  if (action === "issuePasswordReset") {
    const { row, index } = lookup(Users, input.id);
    versionCheck(row[5], input.revision);
    if (row[3] !== true || typeof input.resetHash !== "string" || !/^[a-f0-9]{64}$/.test(input.resetHash)) {
      fail("INVALID", "Activate the account before issuing a password reset.");
    }
    const now = services.now();
    const expiresAt = new Date(Date.parse(now) + 900000).toISOString();
    commitAuthChange(props, services, patchCells(services.tabs.Users, index, {
      5: row[5] + 1, 7: now, 10: input.resetHash, 11: expiresAt,
    }), "password_reset_issued", user[1], row[1]);
    return { expiresAt, revision: row[5] + 1 };
  }
  if (action === "listSecurityAuditLogs") {
    const { AuditLogs } = services.read(["AuditLogs"]);
    return pagination(AuditLogs.slice().reverse().map(row => ({
      id: row[0], action: row[1], status: row[2], timestamp: row[3], actor: row[4], target: row[5], details: row[6] || "",
    })).filter(event => searchRecords(input.search, event.action, event.actor, event.target, event.status, event.details)), input);
  }
  const role = input.role;
  if (!AUTH_ROLES.includes(role) || typeof input.active !== "boolean") fail("INVALID", "Select a role and account status.");
  const now = services.now();
  if (action === "provisionUser") {
    const email = authEmail(input.email);
    if (!email) fail("INVALID", "Enter a valid email address.");
    const row = [services.uuid(), email, role, input.active, "", 1, now, now];
    if (Users.some(existing => authEmail(existing[1]) === email)) fail("CONFLICT", "That account is already provisioned.");
    commitAuthChange(props, services, [appends(services.tabs.Users, [row])], "provision_user", user[1], email, role + (input.active ? " active" : " inactive"));
    return authProfile(row);
  }
  const { row, index } = lookup(Users, input.id);
  versionCheck(row[5], input.revision);
  if (row[3] === input.active && row[2] === role) return authProfile(row);
  if (row[2] === "OWNER" && row[3] === true && (!input.active || role !== "OWNER") &&
      !Users.some(other => other !== row && other[2] === "OWNER" && other[3] === true)) {
    fail("CONFLICT", "Keep at least one active owner.");
  }
  const fields = { 2: role, 3: input.active, 5: row[5] + 1, 7: now, 10: "", 11: "" };
  const revocations = Sessions.flatMap((entry, i) => entry[1] === row[0] && !entry[4] && Date.parse(entry[3]) > Date.parse(now)
    ? patchCells(services.tabs.Sessions, i, { 4: now }) : []);
  commitAuthChange(props, services, [...patchCells(services.tabs.Users, index, fields), ...revocations],
    "update_user", user[1], row[1],
    row[2] + (row[3] ? " active" : " inactive") + " → " + role + (input.active ? " active" : " inactive"));
  Object.assign(row, fields);
  return authProfile(row);
}

function runAuthenticatedAdmin(action, input, tokenHash, clientKey, props, services) {
  authTabsReady(props, services);
  if (props.getProperty("AUTH_PENDING_CHANGE")) fail("RETRY", "An authentication change needs reconciliation.");
  if (action === "loginAttempt") return authThrottle(props, clientKey, input.accountKey, Date.now());
  if (action === "passwordLookup") {
    const user = activeAuthAccount(authEmail(input.email), services.read(["Users"]).Users);
    return user && passwordCredential(user[9]) ? { id: user[0], revision: user[5], hash: user[9] } : null;
  }
  if (action === "resetPassword") return redeemPasswordReset(input, props, services);
  if (action === "passwordSession") return authPasswordLogin(input, props, services);
  if (action === "loginDenied") {
    services.batch([authAudit(services, "login", "denied")]);
    authDenied();
  }
  if (action === "login") return authLogin(input, props, services);
  const session = authSession(tokenHash, props, services);
  const { user, index } = session;
  if (action === "adminSession") return authProfile(user);
  if (action === "passwordForSession") return { email: user[1], revision: user[5], hash: user[9] || null };
  if (action === "changePassword") {
    versionCheck(user[5], input.revision);
    return replaceAuthPassword(user, input.passwordHash, "password_changed", props, services, session.Users, session.Sessions);
  }
  if (action === "logout") {
    commitAuthChange(props, services, patchCells(services.tabs.Sessions, index, { 4: services.now() }), "logout", user[1]);
    return null;
  }
  try {
    authPermission(user[2], action);
    if (["listUsers", "provisionUser", "updateUser", "issuePasswordReset", "listSecurityAuditLogs"].includes(action)) {
      return authManage(action, input, session, props, services);
    }
    return runAdmin(action, input, user[1], props, services, user[2]);
  } catch (error) {
    if (error.publicCode === "FORBIDDEN") services.batch([authAudit(services, action, "forbidden", user[1])]);
    throw error;
  }
}

// Editor-only bootstrap. Never routed through the web app.
function initializeFirstOwner() {
  const props = PropertiesService.getScriptProperties();
  return scriptLock(() => {
    const services = sheetServices(props);
    authTabsReady(props, services);
    if (props.getProperty("AUTH_PENDING_CHANGE")) throw new Error("Reconcile the pending authentication change first.");
    const email = authEmail(props.getProperty("FIRST_OWNER_EMAIL"));
    if (!email) throw new Error("Set FIRST_OWNER_EMAIL before initializing the owner.");
    if (services.read(["Users"]).Users.some(row => row.some(value => value !== ""))) {
      throw new Error("Owner initialization requires an empty Users sheet.");
    }
    const now = services.now();
    const row = [services.uuid(), email, "OWNER", true, "", 1, now, now];
    commitAuthChange(props, services, [appends(services.tabs.Users, [row])], "initialize_owner", "", email);
    props.deleteProperty("FIRST_OWNER_EMAIL");
    return authProfile(row);
  });
}

// Editor-only maintenance. Retain revoked sessions until their original expiry.
function pruneExpiredAdminSessions() {
  const props = PropertiesService.getScriptProperties();
  return scriptLock(() => {
    const services = sheetServices(props);
    authTabsReady(props, services);
    const now = Date.parse(services.now());
    const { Sessions } = services.read(["Sessions"]);
    const requests = [];
    // Keep the login nonce beyond the gateway's maximum credential age.
    for (let index = Sessions.length - 1; index >= 0 && requests.length < 500; index--) {
      if (Date.parse(Sessions[index][3]) + 3600000 > now) continue;
      if (!Number.isFinite(Date.parse(Sessions[index][3]))) continue;
      requests.push({ deleteDimension: { range: { sheetId: services.tabs.Sessions, dimension: "ROWS",
        startIndex: index + 1, endIndex: index + 2 } } });
    }
    if (requests.length) services.batch(requests);
    return requests.length;
  });
}
