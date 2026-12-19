const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const DeliSaturday = require("./deli-saturday.js");

const root = __dirname;

test("Saturday is decided in Jasper store time, not the visitor clock", () => {
  // Friday 11:00 PM in Vincennes is already Saturday in UTC.
  assert.equal(
    DeliSaturday.isSaturday(new Date("2026-12-19T04:00:00.000Z")),
    false
  );
  // Saturday midnight in Vincennes.
  assert.equal(
    DeliSaturday.isSaturday(new Date("2026-12-19T05:00:00.000Z")),
    true
  );
  // Saturday 11:30 PM in Vincennes is already Sunday in UTC.
  assert.equal(
    DeliSaturday.isSaturday(new Date("2026-12-20T04:30:00.000Z")),
    true
  );
  // Sunday just after midnight in Vincennes.
  assert.equal(
    DeliSaturday.isSaturday(new Date("2026-12-20T05:30:00.000Z")),
    false
  );
  assert.equal(
    DeliSaturday.todayISO(new Date("2026-12-19T16:47:00.000Z")),
    "2026-12-19"
  );
});

test("Grab & Go boxes stay orderable on Saturday", () => {
  ["Sandwiches", "Wraps", "Salads", "Side Salads", "Grab & Go", "Grab and Go"].forEach(
    (title) => {
      assert.equal(DeliSaturday.isGrabAndGoTitle(title), true, title);
      assert.equal(
        DeliSaturday.isRestrictedBox({ title, followsPaniniRules: false }),
        false,
        title
      );
    }
  );
});

test("Paninis, Nutrition Bowls, and other made-to-order boxes are Saturday-restricted", () => {
  ["Panini", "Paninis", "Nutrition Bowls", "Soups"].forEach((title) => {
    assert.equal(DeliSaturday.isGrabAndGoTitle(title), false, title);
    assert.equal(DeliSaturday.isRestrictedBox({ title }), true, title);
  });
  assert.equal(
    DeliSaturday.isRestrictedBox({
      title: "Sandwiches",
      followsPaniniRules: true,
    }),
    true
  );
});

test("cart lines for coffee and meat & cheese stay allowed on Saturday", () => {
  assert.equal(DeliSaturday.isRestrictedLine({ kind: "coffee" }), false);
  assert.equal(DeliSaturday.isRestrictedLine({ kind: "meatcheese" }), false);
  assert.equal(
    DeliSaturday.isRestrictedLine({
      kind: "menu",
      boxTitle: "Sandwiches",
      followsPaniniRules: false,
    }),
    false
  );
  assert.equal(
    DeliSaturday.isRestrictedLine({
      kind: "menu",
      boxTitle: "Panini",
      followsPaniniRules: false,
    }),
    true
  );
  assert.equal(
    DeliSaturday.isRestrictedLine({
      kind: "menu",
      boxTitle: "Nutrition Bowls",
    }),
    true
  );
  assert.equal(DeliSaturday.isRestrictedLine({ kind: "custom" }), true);
  assert.equal(DeliSaturday.isRestrictedLine({ kind: "soup" }), true);
});

test("Saturday submit is blocked only when the cart has restricted items", () => {
  const saturday = new Date("2026-12-19T16:47:00.000Z");
  const friday = new Date("2026-12-18T16:47:00.000Z");
  const grabAndGo = [{ kind: "menu", boxTitle: "Wraps" }];
  const panini = [{ kind: "menu", boxTitle: "Panini" }];
  assert.equal(DeliSaturday.saturdayOrderMessage(grabAndGo, saturday), "");
  assert.equal(
    DeliSaturday.saturdayOrderMessage(panini, saturday),
    DeliSaturday.NOTICE
  );
  assert.equal(DeliSaturday.saturdayOrderMessage(panini, friday), "");
  assert.match(DeliSaturday.NOTICE, /Grab & Go/);
  assert.match(DeliSaturday.MENU_NOTE, /Saturdays: Grab & Go only/);
});

test("the weekly deli page shows the Saturday note and loads the helper before app.js", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /Saturdays: Grab &amp; Go only/);
  assert.match(html, /no Paninis or Nutrition Bowls/);
  assert.match(html, /deli-saturday\.js\?v=1/);
  assert.match(html, /app\.js\?v=95/);
  const helper = html.indexOf("deli-saturday.js");
  const app = html.indexOf("app.js?v=95");
  assert.ok(helper > 0 && app > helper);

  const appSrc = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(appSrc, /DeliSaturday\.saturdayOrderMessage/);
  assert.match(appSrc, /showSaturdayKitchenNotice/);
  assert.match(appSrc, /storeWallClock\(/);
});
