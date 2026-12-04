const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Expirations = require("./expirations.js");

const root = __dirname;

function entry(id, date, extra) {
  return Object.assign({
    id: id,
    upc: "012345678905",
    brand: "Organic Valley",
    description: "Whole milk",
    date: date,
    count: 1,
    done: false,
    crossedOff: false,
  }, extra);
}

test("removing one same-day duplicate leaves the other entry", () => {
  const items = [
    entry("doc-a", "2026-12-04"),
    entry("doc-b", "2026-12-04"),
    entry("doc-c", "2026-12-05"),
  ];
  const left = Expirations.removeOne(items, "doc-a");
  assert.deepEqual(left.map((item) => item.id), ["doc-b", "doc-c"]);
  assert.equal(items.length, 3);
  const sharedId = [
    entry("same", "2026-12-04"),
    entry("same", "2026-12-04"),
  ];
  assert.deepEqual(Expirations.removeOne(sharedId, "same").map((item) => item.id), ["same"]);
});

test("a stored id cannot make two expiration documents the same record", () => {
  const first = Expirations.withDocumentId("doc-a", {
    id: "012345678905-2026-12-04",
    upc: "012345678905",
    date: "2026-12-04",
  });
  const second = Expirations.withDocumentId("doc-b", {
    id: "012345678905-2026-12-04",
    upc: "012345678905",
    date: "2026-12-04",
  });
  assert.equal(first.id, "doc-a");
  assert.equal(second.id, "doc-b");
  assert.deepEqual(Expirations.removeOne([first, second], first.id).map((item) => item.id), ["doc-b"]);
});

test("the day on screen lists each entry once, including a past day", () => {
  const items = [
    entry("doc-a", "2026-12-01"),
    entry("doc-b", "2026-12-01"),
    entry("doc-c", "2026-11-20"),
    entry("doc-d", "2026-12-04"),
  ];
  const past = Expirations.sectionsForCategory(items, "2026-12-01", "2026-12-04");
  assert.deepEqual(past.day.map((item) => item.id), ["doc-a", "doc-b"]);
  assert.deepEqual(past.overdue.map((item) => item.id), ["doc-c"]);
  const today = Expirations.sectionsForCategory(items, "2026-12-04", "2026-12-04");
  assert.deepEqual(today.day.map((item) => item.id), ["doc-d"]);
  assert.deepEqual(today.overdue.map((item) => item.id), ["doc-a", "doc-b", "doc-c"]);
});

test("expiration rules let any staff member edit and only management delete", () => {
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const start = rules.indexOf("match /expirationItems/{id}");
  const end = rules.indexOf("match /localUpcDb/{id}");
  assert.ok(start > 0 && end > start);
  const block = rules.slice(start, end);
  assert.match(block, /allow read, create: if isStaff\(\)/);
  assert.match(block, /allow delete: if isMaster\(\) \|\| isManagement\(\)/);
  assert.match(block, /allow update: if isMaster\(\) \|\| isManagement\(\)/);
  assert.match(block, /allow update: if isStaff\(\) && !expirationMarkedDeleted\(\)/);
  assert.equal(block.includes("expirationCrossOffOnly"), false);
  assert.equal(block.includes("allow read, write: if isStaff()"), false);
  const fn = rules.slice(
    rules.indexOf("function expirationMarkedDeleted()"),
    rules.indexOf("function deliHhmm(")
  );
  assert.match(fn, /keys\(\)\.hasAny\(\['deleted'\]\)/);
  assert.match(fn, /request\.resource\.data\.deleted == true/);
  assert.equal(rules.includes("function expirationCrossOffOnly"), false);
  assert.equal((rules.match(/function isManagement\(\)/g) || []).length, 1);
});

test("employees can edit and flag an expiration, and only management can delete", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const row = app.slice(app.indexOf("function expItemRow"), app.indexOf("function openEditExpItem"));
  assert.match(row, /expirationIsCrossedOff\(item\)/);
  assert.match(row, /openEditExpItem/);
  assert.match(row, /toggleFlag/);
  assert.match(row, /toggleDone/);
  assert.equal(row.includes("canManageExpirations"), false);
  const editor = app.slice(app.indexOf("function openEditExpItem"), app.indexOf("function saveExpItemDoc"));
  assert.match(editor, /canManageExpirations\(\)/);
  assert.match(editor, /btn danger/);
  assert.match(editor, /Delete/);
  assert.match(editor, /eex-count/);
  assert.match(editor, /eex-date/);
  assert.match(editor, /eex-brand/);
  const save = app.slice(app.indexOf("function saveEditExpItem"), app.indexOf("function deleteExpItem(id)"));
  assert.equal(save.includes("canManageExpirations"), false);
  assert.match(save, /i\.count = count/);
  assert.match(save, /i\.date = /);
  assert.match(save, /i\.aisles = aisleDraft/);
  const remove = app.slice(app.indexOf("function deleteExpItem(id)"), app.indexOf("function expirationActorName"));
  assert.match(remove, /if \(!canManageExpirations\(\)\) return/);
  assert.match(remove, /Expirations\.removeOne\(db\.expirationItems, removed\.id\)/);
  assert.match(remove, /deleteExpItemDoc\(removed\.id\)/);
  assert.equal(remove.includes("upc"), false);
  assert.equal(remove.includes(".date"), false);
  const listener = app.slice(app.indexOf("function bindRecordCollection"), app.indexOf("function bindOrdersCollection"));
  assert.match(listener, /expirationItems/);
  assert.match(listener, /Expirations\.withDocumentId\(d\.id, d\.data\(\)\)/);
  const docDelete = app.slice(app.indexOf("function deleteExpItemDoc"), app.indexOf("function saveEditExpItem"));
  assert.match(docDelete, /\.delete\(\)/);
  const flag = app.slice(app.indexOf("function toggleFlag"), app.indexOf("function applyCustomMarkdown"));
  assert.equal(flag.includes("canManageExpirations"), false);
  const markdown = app.slice(app.indexOf("function applyMarkdown"), app.indexOf("function addItemFlow"));
  assert.equal(markdown.includes("canManageExpirations"), false);
  assert.match(markdown, /item\.flagged = true/);
  const toggle = app.slice(app.indexOf("function toggleDone"), app.indexOf("function escAttr"));
  assert.match(toggle, /i\.done = nowDone/);
  assert.match(toggle, /i\.crossedOff = nowDone/);
  assert.match(toggle, /nowDone = !wasDone/);
  const manage = app.slice(
    app.indexOf("function canManageExpirations"),
    app.indexOf("function expirationIsCrossedOff")
  );
  assert.match(manage, /session\.isMaster/);
  assert.match(manage, /\/management\/i/);
});

test("the schedule name column is sticky inside the horizontal scroller", () => {
  const css = [
    fs.readFileSync(path.join(root, "styles.css"), "utf8"),
    fs.readFileSync(path.join(root, "closure.css"), "utf8"),
  ].join("\n");
  assert.match(css, /\.sched-scroll\{[^}]*overflow-x:auto/);
  assert.match(
    css,
    /\.sched-grid > \.sched-head:first-child,\s*\.sched-grid > \.sched-name\{[^}]*position:sticky[^}]*left:0/
  );
  assert.match(
    css,
    /\.week-box \.sched-grid > \.sched-head:first-child \{[^}]*position: sticky[^}]*left: 0/
  );
  assert.match(css, /\.week-box \.sched-grid > \.sched-name \{[^}]*position: sticky[^}]*background: var\(--cream\)/);
  assert.match(css, /\.week-box \.sched-grid > \.sched-name\.open-available-name \{[^}]*background: var\(--paper\)/);
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(app, /class="sched-scroll"/);
  assert.match(app, /sched-role-label/);
  const week = app.slice(app.indexOf("function weekBoxHTML"), app.indexOf("function placeClosureLanes"));
  assert.match(week, /sched-scroll/);
  assert.equal(week.includes('style="overflow-x:auto"'), false);
});
