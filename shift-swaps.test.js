const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;

test("firestore rules let the signed-in employee create a pickup or swap", () => {
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const block = rules.slice(rules.indexOf("function employeeShiftSwapCreateOk("));
  assert.match(block, /request\.resource\.data\.requesterId == request\.auth\.token\.employeeId/);
  assert.equal(block.includes("request.resource.data.employeeId"), false);
  assert.match(block, /allow create: if isMaster\(\);/);
  assert.match(block, /allow create: if employeeShiftSwapCreateOk\(\);/);
  assert.match(block, /allow update: if isMaster\(\);/);
  assert.match(block, /allow update: if targetEmployeeShiftSwapRespondOk\(\);/);
  assert.match(block, /resource\.data\.status == 'pending_employee'/);
  assert.match(block, /resource\.data\.targetId == request\.auth\.token\.employeeId/);
  assert.match(
    block,
    /hasOnly\(\['status', 'targetComment', 'keyholderConflict'\]\)/
  );
  assert.match(block, /status in \['pending_master', 'denied_by_employee'\]/);
  assert.match(block, /request\.auth\.token\.keys\(\)\.hasAny\(\['employeeId'\]\)/);
});

test("pickup and swap writes roll back and alert when Firestore rejects them", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const pickup = app.slice(
    app.indexOf("function requestOpenShift("),
    app.indexOf("function openShiftSwapFlow(")
  );
  assert.match(pickup, /requesterId: session\.employeeId/);
  assert.match(pickup, /rejectShiftSwapWrite\(id, err\)/);
  assert.equal(pickup.includes("console.error(\"Save open shift request failed:\""), false);

  const submit = app.slice(
    app.indexOf("function submitShiftSwap("),
    app.indexOf("function respondShiftSwapAsEmployee(")
  );
  assert.match(submit, /requesterId: session\.employeeId/);
  assert.match(submit, /rejectShiftSwapWrite\(id, err\)/);

  const reject = app.slice(
    app.indexOf("function rejectShiftSwapWrite("),
    app.indexOf("function submitTimeOff(")
  );
  assert.match(reject, /db\.shiftSwaps = db\.shiftSwaps\.filter/);
  assert.match(reject, /permission-denied/);
  assert.match(reject, /Couldn't save this shift request/);

  const respond = app.slice(
    app.indexOf("function respondShiftSwapAsEmployee("),
    app.indexOf("function respondShiftSwapAsMaster(")
  );
  assert.match(respond, /Couldn't save this response/);
  assert.match(respond, /current\.status = previous\.status/);
});

test("master scheduling tab badges pending requests and notifies in-tab", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const tabs = app.slice(
    app.indexOf("function renderPortalTabs("),
    app.indexOf("function updatePortalStickyState(")
  );
  assert.match(tabs, /pendingSchedulingRequestCount\(\)/);
  assert.match(tabs, /portal-tab-badge/);
  assert.match(tabs, /t === "Scheduling"/);

  const count = app.slice(
    app.indexOf("function pendingSchedulingRequestCount("),
    app.indexOf("function employeeNameById(")
  );
  assert.match(count, /r\.status === "pending"/);
  assert.match(count, /r\.status === "pending_master"/);

  assert.match(app, /function bindTimeOffRequestsCollection\(/);
  assert.match(app, /function bindShiftSwapsCollection\(/);
  assert.match(app, /handleNewTimeOffRequest\(req\)/);
  assert.match(app, /handleShiftSwapForMasterNotice\(req/);
  assert.match(app, /new Notification\(title, \{ body \}\)/);
  assert.match(app, /requested an open shift/);
  assert.match(app, /requested time off/);

  const scheduling = app.slice(
    app.indexOf("if (session.isMaster) {\n    let html ="),
    app.indexOf("const pendingTimeOff")
  );
  assert.match(scheduling, /chatNotifPermissionHTML\(\)/);

  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /\.portal-tab-badge/);
});

test("master scheduling puts pending pickup requests beside time off", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const board = app.slice(
    app.indexOf("const pendingTimeOff"),
    app.indexOf("html += shiftSwapSectionHTML")
  );
  assert.match(board, /schedule-request-boards/);
  assert.match(board, /Time Off Requests/);
  assert.match(board, /pickupRequestsSectionHTML\(\)/);
  assert.ok(board.indexOf("Time Off Requests") < board.indexOf("pickupRequestsSectionHTML()"));

  const section = app.slice(
    app.indexOf("function pickupRequestsSectionHTML("),
    app.indexOf("function shiftSwapSectionHTML(")
  );
  assert.match(section, /Pickup Requests/);
  assert.match(section, /pendingPickupRequests\(\)/);
  assert.match(section, /pickupRequestCardHTML/);
  assert.match(app, /function pickupRequestCardHTML\(/);
  const card = app.slice(
    app.indexOf("function pickupRequestCardHTML("),
    app.indexOf("function pickupRequestsSectionHTML(")
  );
  assert.match(card, /pickupShiftWhenLabel\(r\)/);
  assert.match(card, /timeOffSubmittedHTML\(r\)/);
  assert.match(card, /respondShiftSwapAsMaster\('\$\{r.id\}',true\)/);
  assert.match(card, /respondShiftSwapAsMaster\('\$\{r.id\}',false\)/);

  const swaps = app.slice(
    app.indexOf("function shiftSwapSectionHTML("),
    app.indexOf("function myTimeOffListHTML(")
  );
  assert.match(swaps, /!isOpenShiftPickup\(r\) \|\| r\.status !== "pending_master"/);

  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /\.schedule-request-boards/);
});
