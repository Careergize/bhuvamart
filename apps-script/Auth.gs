const AUTH_SCHEMA_VERSION = "1";
const AUTH_ROLES = ["OWNER", "ADMIN", "STAFF"];
const AUTH_TABLES = {
  Users: "user_id email role active google_subject revision created_at updated_at username password_hash",
  Sessions: "token_hash user_id created_at expires_at revoked_at login_nonce_hash mode",
  AuditLogs: "event_id event outcome timestamp actor target details",
};
const OWNER_ACTIONS = ["listUsers", "provisionUser", "updateUser", "setUserPassword", "listSecurityAuditLogs",
  "listAuditLogs", "getSettings", "updateSettings"];
const STAFF_ACTIONS = ["listAdminProducts", "getAdminProduct", "createProduct", "updateProduct",
  "archiveProduct", "publishProduct", "duplicateProduct", "listAdminCategories", "listOrders", "getOrder",
  "updateOrderStatus", "updateTrackingDetails", "getInventory", "adjustStock", "getInventoryLogs", "recordCodPayment"];
const MANAGER_ACTIONS = ["updateOrderDetails", "archiveOrder", "restoreOrder", "createCategory", "updateCategory", "archiveCategory", "exportOrders",
  "listCustomers", "getCustomer", "listCoupons", "createCoupon", "updateCoupon", "archiveCoupon",
  "getDashboardMetrics", "getSalesReport", "getStorefrontSettings", "updateStorefrontSettings",
  "createBanner", "updateBanner", "archiveBanner", "updateHomepageSections"];

function authEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

function authProfile(row) {
  return { id: row[0], email: row[1], role: row[2], active: row[3] === true, revision: row[5], ...(row[8] && { username: row[8] }) };
}

function passwordCredential(value) {
  return typeof value === "string" && /^pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(value);
}

function passwordAccount(input, services) {
  const { Users } = services.read(["Users"]);
  const matches = Users.filter(row => row[8] && row[8] === input.username);
  const row = matches.length === 1 && matches[0];
  return row && row[3] === true && AUTH_ROLES.includes(row[2]) && passwordCredential(row[9]) ? row : null;
}

function authPasswordLogin(input, props, services) {
  const user = passwordAccount(input, services);
  if (!user || input.id !== user[0] || input.revision !== user[5] ||
      typeof input.tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(input.tokenHash)) authDenied();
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
    fail("UNAVAILABLE", "The workbook has an unsupported administrator schema. Run setupAdminLogin using the updated Apps Script code.");
  }
  if (version === AUTH_SCHEMA_VERSION && Object.keys(AUTH_TABLES).every(name => Number.isInteger(services.tabs[name]))) return;

  const workbook = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  for (const [name, fields] of Object.entries(AUTH_TABLES)) {
    const tab = workbook.getSheetByName(name);
    if (!tab) fail("UNAVAILABLE", "Missing " + name + " tab. Run setupAdminLogin in Apps Script.");
    const columns = (name === "Users" && simpleUsersEnabled(props) ? "username password" : fields).split(" ");
    if (tab.getMaxColumns() < columns.length) fail("UNAVAILABLE", "Incomplete " + name + " headers. Run setupAdminLogin in Apps Script.");
    const headers = tab.getRange(1, 1, 1, columns.length).getValues()[0];
    if (!columns.every((column, index) => headers[index] === column)) {
      fail("UNAVAILABLE", "Incorrect " + name + " headers. Run setupAdminLogin in Apps Script and check its execution log.");
    }
    services.tabs[name] = tab.getSheetId();
  }
}

// Called inside the signed request lock. The edge verifies the Google signature,
// issuer, audience and browser nonce before asserting identity to Apps Script.
function authLogin(input, props, services) {
  const { email: address, subject, tokenHash, nonceHash, local } = input;
  const email = authEmail(address);
  const localAllowed = local === true && localAdminEnabled(props, email);
  const googleAllowed = local === undefined && typeof subject === "string" && /^[\w-]{1,255}$/.test(subject) &&
    typeof nonceHash === "string" && /^[a-f0-9]{64}$/.test(nonceHash);
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const matching = Users.filter(row => authEmail(row[1]) === email);
  const user = matching[0];
  if (!email || matching.length !== 1 || user[3] !== true || !AUTH_ROLES.includes(user[2]) ||
      (!localAllowed && !googleAllowed) || typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash) ||
      (!localAllowed && ((user[4] && user[4] !== subject) ||
        Users.some(row => row !== user && row[4] === subject))) ||
      Sessions.some(row => row[0] === tokenHash || (googleAllowed && row[5] === nonceHash))) {
    services.batch([authAudit(services, "login", "denied")]);
    authDenied();
  }
  const now = services.now();
  const lifetime = localAllowed ? 3600 : 28800;
  const requests = [
    appends(services.tabs.Sessions, [[tokenHash, user[0], now, new Date(Date.parse(now) + lifetime * 1000).toISOString(), "", nonceHash || "", localAllowed ? "local" : "google"]]),
  ];
  if (!localAllowed && !user[4]) requests.push(...patchCells(services.tabs.Users, Users.indexOf(user), { 4: subject }));
  commitAuthChange(props, services, requests, localAllowed ? "local_login" : "login", email);
  return authProfile(user);
}

function localAdminEnabled(props, email) {
  return props.getProperty("ENVIRONMENT") === "test" && props.getProperty("ENABLE_LOCAL_ADMIN") === "true" &&
    props.getProperty("TEST_SPREADSHEET_ID") === props.getProperty("SPREADSHEET_ID") &&
    email === authEmail(props.getProperty("LOCAL_ADMIN_EMAIL"));
}

function authThrottle(props, clientKey, now) {
  const minute = Math.floor(now / 60000);
  const stored = JSON.parse(props.getProperty("AUTH_LOGIN_RATE") || "null");
  const rate = stored?.minute === minute ? stored : { minute, total: 0, clients: {} };
  const count = rate.clients[clientKey] || 0;
  if (count >= 6 || rate.total >= 40) fail("RATE_LIMIT", "Too many sign-in attempts. Try again in a minute.");
  rate.clients[clientKey] = count + 1;
  rate.total++;
  props.setProperty("AUTH_LOGIN_RATE", JSON.stringify(rate));
  return { allowed: true };
}

function authSession(tokenHash, props, services) {
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) authDenied();
  const { Users, Sessions } = services.read(["Users", "Sessions"]);
  const index = Sessions.findIndex(row => row[0] === tokenHash);
  const session = Sessions[index];
  const user = session && Users.find(row => row[0] === session[1]);
  if (!user || user[3] !== true || !AUTH_ROLES.includes(user[2]) || session[4] ||
      (session[6] !== "google" && session[6] !== "password" && !(session[6] === "local" && localAdminEnabled(props, user[1]))) ||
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
  if (action === "setUserPassword") {
    const { row, index } = lookup(Users, input.id);
    versionCheck(row[5], input.revision);
    if (typeof input.username !== "string" || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(input.username) ||
        !passwordCredential(input.passwordHash)) fail("INVALID", "Enter a valid username and password.");
    if (Users.some(existing => existing[0] !== row[0] && existing[8] === input.username)) fail("CONFLICT", "That username is already in use.");
    const now = services.now();
    const fields = { 5: row[5] + 1, 7: now, 8: input.username, 9: input.passwordHash };
    const revocations = Sessions.flatMap((entry, i) => entry[1] === row[0] && entry[6] === "password" && !entry[4]
      ? patchCells(services.tabs.Sessions, i, { 4: now }) : []);
    commitAuthChange(props, services, [...patchCells(services.tabs.Users, index, fields), ...revocations],
      "set_user_password", user[1], row[1]);
    Object.assign(row, fields);
    return authProfile(row);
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
    if (!email) fail("INVALID", "Enter a valid Google account email.");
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
  const fields = { 2: role, 3: input.active, 5: row[5] + 1, 7: now };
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
  if (simpleUsersEnabled(props)) return runSimpleAdmin(action, input, tokenHash, clientKey, props, services);
  if (action === "simplePasswordLogin") fail("NOT_FOUND", "Simple login is not enabled.");
  if (props.getProperty("AUTH_PENDING_CHANGE")) fail("RETRY", "An authentication change needs reconciliation.");
  if (action === "loginAttempt") return authThrottle(props, clientKey, Date.now());
  if (action === "passwordLookup") {
    const user = passwordAccount(input, services);
    return user ? { id: user[0], revision: user[5], hash: user[9] } : null;
  }
  if (action === "passwordSession") return authPasswordLogin(input, props, services);
  if (action === "loginDenied") {
    services.batch([authAudit(services, "login", "denied")]);
    authDenied();
  }
  if (action === "login") return authLogin(input, props, services);
  const session = authSession(tokenHash, props, services);
  const { user, index } = session;
  if (action === "adminSession") return authProfile(user);
  if (action === "logout") {
    commitAuthChange(props, services, patchCells(services.tabs.Sessions, index, { 4: services.now() }), "logout", user[1]);
    return null;
  }
  try {
    authPermission(user[2], action);
    if (["listUsers", "provisionUser", "updateUser", "setUserPassword", "listSecurityAuditLogs"].includes(action)) {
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

// Simple accounts are selected by the Users header, without role/status columns.
function simpleUsersEnabled(props) {
  const sheet = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")).getSheetByName("Users");
  if (!sheet) return false;
  const headers = sheet.getRange(1, 1, 1, 2).getValues()[0];
  return headers[0] === "username" && headers[1] === "password";
}

function runSimpleAdmin(action, input, tokenHash, clientKey, props, services) {
  if (action === "loginAttempt") return { ...authThrottle(props, clientKey, Date.now()), simpleLogin: true };
  const accounts = services.read(["Users"]).Users.filter(row => String(row[0]).trim() && String(row[1])).map(row => {
    const username = String(row[0]).trim().toLowerCase();
    const password = String(row[1]);
    const id = hmac(JSON.stringify([username, password]), props.getProperty("API_SHARED_SECRET") || props.getProperty("PROXY_SECRET"));
    return { username, password, id };
  });
  const unique = account => accounts.filter(other => other.username === account.username).length === 1;
  const profile = account => ({ id: account.id, username: account.username, email: account.username,
    role: "OWNER", active: true, revision: 1, simpleLogin: true });
  if (action === "simplePasswordLogin") {
    const account = accounts.find(account => account.username === input.username);
    if (!account || !unique(account) || typeof input.password !== "string" ||
        !equalSignature(hmac(input.password, account.id), hmac(account.password, account.id)) ||
        typeof input.tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(input.tokenHash)) {
      services.batch([authAudit(services, "login", "denied")]);
      fail("UNAUTHORIZED", "Incorrect username or password.");
    }
    const now = services.now();
    services.batch([appends(services.tabs.Sessions, [[input.tokenHash, account.id, now,
      new Date(Date.parse(now) + 28800000).toISOString(), "", "", "password"]]),
      authAudit(services, "password_login", "success", account.username)]);
    return profile(account);
  }
  if (["login", "passwordLookup", "passwordSession", "loginDenied"].includes(action)) authDenied();
  const sessions = services.read(["Sessions"]).Sessions;
  const index = sessions.findIndex(row => row[0] === tokenHash);
  const session = sessions[index];
  const account = session && accounts.find(account => account.id === session[1]);
  if (!account || !unique(account) || session[4] || session[6] !== "password" ||
      !(Date.parse(session[3]) > Date.parse(services.now()))) authDenied();
  if (action === "adminSession") return profile(account);
  if (action === "logout") {
    services.batch(patchCells(services.tabs.Sessions, index, { 4: services.now() }));
    return null;
  }
  if (action === "listUsers") return accounts.filter(unique).map(profile);
  if (["provisionUser", "updateUser", "setUserPassword"].includes(action)) {
    fail("INVALID", "Edit username and password directly in the Users sheet.");
  }
  if (action === "listSecurityAuditLogs") {
    const logs = services.read(["AuditLogs"]).AuditLogs;
    return pagination(logs.slice().reverse().map(row => ({ id: row[0], action: row[1], status: row[2], timestamp: row[3], actor: row[4], target: row[5], details: row[6] || "" })), input);
  }
  authPermission("OWNER", action);
  return runAdmin(action, input, account.username, props, services, "OWNER");
}
