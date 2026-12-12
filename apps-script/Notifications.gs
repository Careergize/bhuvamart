function processNotificationQueue() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("ENABLE_EMAIL_NOTIFICATIONS") !== "true") return;
  const services = sheetServices(props);
  for (let sent = 0; sent < 10 && MailApp.getRemainingDailyQuota() > 0; sent++) {
    const job = services.lock(() => {
      if (services.pending()) return null;
      const rows = services.read(["Notification_Queue", "Orders", "Settings"]);
      const index = rows.Notification_Queue.findIndex(row => Number(row[4]) < 3 && (row[3] === "pending" ||
        (row[3] === "failed" && Date.parse(services.now()) - Date.parse(row[5]) >= 15 * 60000)));
      if (index < 0) return null;
      const row = rows.Notification_Queue[index];
      services.batch(patchCells(services.tabs.Notification_Queue, index, { 3: "sending", 4: Number(row[4]) + 1, 5: services.now() }));
      const order = rows.Orders.find(item => item[0] === row[1]);
      const owner = props.getProperty("NOTIFICATION_EMAIL") || rows.Settings[0]?.[9];
      const kind = String(row[2]);
      const to = kind === "owner" || kind === "low-stock" ? owner : order?.[4];
      const subject = kind === "low-stock" ? "BhuvaMart low stock" : "BhuvaMart order " + row[1];
      const message = kind === "low-stock" ? "Product " + row[1] + " crossed its low stock threshold."
        : kind.startsWith("status:") ? "Order " + row[1] + " status: " + kind.slice(7)
        : "Order received: " + row[1] + "\n" + (order?.[12] === "razorpay" ? "Online payment: " + order[13] + ". Total: INR " : "Total payable on delivery: INR ") + Number(order?.[11] || 0).toFixed(2);
      return { id: row[0], to, subject, message };
    });
    if (!job) return;
    let status = "skipped";
    if (job.to) {
      try {
        MailApp.sendEmail(job.to, job.subject, job.message);
        status = "sent";
      } catch { status = "failed"; }
    }
    services.lock(() => {
      const rows = services.read(["Notification_Queue"]).Notification_Queue;
      const { index } = lookup(rows, job.id);
      const requests = patchCells(services.tabs.Notification_Queue, index, { 3: status, 5: services.now() });
      if (status === "failed") requests.push(appends(services.tabs.System_Logs, [[job.id, "notification_delivery", status, services.now()]]));
      services.batch(requests);
    });
  }
}
function setupTriggers() {
  return scriptLock(() => {
    for (const handler of ["processNotificationQueue", "processRazorpayPayments"]) {
    const triggers = ScriptApp.getProjectTriggers().filter(trigger =>
      trigger.getHandlerFunction() === handler && trigger.getEventType() === ScriptApp.EventType.CLOCK);
    if (!triggers.length) ScriptApp.newTrigger(handler).timeBased().everyMinutes(15).create();
    for (const duplicate of triggers.slice(1)) ScriptApp.deleteTrigger(duplicate);
    }
    return { scheduled: true, intervalMinutesForNewTriggers: 15 };
  });
}
