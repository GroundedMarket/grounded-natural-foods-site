const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ProduceOrder = require("./produce-order.js");

const root = __dirname;

function deal(id, order) {
  const row = { id: id, name: id, price: "1.00", unit: "lb", organic: false };
  if (arguments.length > 1) row.order = order;
  return row;
}

function ids(list) {
  return list.map((row) => row.id);
}

const CURRENT = [deal("kale"), deal("apples"), deal("carrots"), deal("lemons")];

test("deals without a saved order keep their current order", () => {
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(CURRENT)), [
    "kale",
    "apples",
    "carrots",
    "lemons",
  ]);
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(CURRENT.map((row) => ({ ...row })))), [
    "kale",
    "apples",
    "carrots",
    "lemons",
  ]);
  assert.deepEqual(ProduceOrder.orderProduceDeals([]), []);
  assert.deepEqual(ProduceOrder.orderProduceDeals(null), []);
  assert.deepEqual(ProduceOrder.orderProduceDeals(undefined), []);
});

test("a missing order is not treated as zero and does not jump to the front", () => {
  const saved = [
    deal("kale", 0),
    deal("apples", 1),
    deal("carrots", 2),
    deal("lemons", 3),
  ];
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(saved)), [
    "kale",
    "apples",
    "carrots",
    "lemons",
  ]);
  const withNew = saved.concat([deal("pears")]);
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(withNew)), [
    "kale",
    "apples",
    "carrots",
    "lemons",
    "pears",
  ]);
  // A new document can sort ahead of the others by id. It still stays at
  // the end once the rest of the ad has saved positions.
  const snapshotOrder = [deal("pears"), deal("kale", 0), deal("apples", 1)];
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(snapshotOrder)), [
    "kale",
    "apples",
    "pears",
  ]);
});

test("order zero is a real saved position", () => {
  assert.deepEqual(
    ids(
      ProduceOrder.orderProduceDeals([
        deal("kale", 2),
        deal("apples", 0),
        deal("carrots", 1),
      ])
    ),
    ["apples", "carrots", "kale"]
  );
});

test("blank or non-numeric order falls back to the current position", () => {
  assert.deepEqual(
    ids(
      ProduceOrder.orderProduceDeals([
        deal("kale", ""),
        deal("apples", "nope"),
        deal("carrots", null),
        deal("lemons", "  "),
      ])
    ),
    ["kale", "apples", "carrots", "lemons"]
  );
  assert.deepEqual(
    ids(
      ProduceOrder.orderProduceDeals([
        deal("kale", false),
        deal("apples", true),
        deal("carrots", {}),
      ])
    ),
    ["kale", "apples", "carrots"]
  );
});

test("a numeric string is a saved position and nothing is dropped", () => {
  const mixed = [
    deal("kale", "2"),
    deal("apples"),
    deal("carrots", "0"),
    deal("lemons", -4),
    deal("pears", 50),
    deal("beets", 0),
  ];
  const ordered = ProduceOrder.orderProduceDeals(mixed);
  assert.deepEqual(ids(ordered).sort(), [
    "apples",
    "beets",
    "carrots",
    "kale",
    "lemons",
    "pears",
  ]);
  assert.equal(ordered.length, mixed.length);
  assert.equal(ordered.includes(mixed[1]), true);
});

test("tied positions keep the earlier snapshot deal ahead", () => {
  assert.deepEqual(
    ids(
      ProduceOrder.orderProduceDeals([
        deal("kale", 1),
        deal("apples", 1),
        deal("carrots", 0),
      ])
    ),
    ["carrots", "kale", "apples"]
  );
});

test("unordered deals keep their relative order around a saved one", () => {
  const ordered = ProduceOrder.orderProduceDeals([
    deal("kale"),
    deal("apples"),
    deal("carrots"),
    deal("lemons", 1),
  ]);
  assert.deepEqual(ids(ordered), ["kale", "lemons", "apples", "carrots"]);
  assert.deepEqual(
    ids(ordered).filter((id) => id !== "lemons"),
    ["kale", "apples", "carrots"]
  );
});

test("ordering does not mutate the deals or their array", () => {
  const original = [deal("kale", 1), deal("apples")];
  const snapshot = JSON.parse(JSON.stringify(original));
  ProduceOrder.orderProduceDeals(original);
  assert.deepEqual(original, snapshot);
});

test("move steps one place and does not mutate the current list", () => {
  const original = CURRENT.map((row) => ({ ...row }));
  assert.equal(ProduceOrder.moveProduceDeal(CURRENT, "kale", -1), null);
  assert.equal(ProduceOrder.moveProduceDeal(CURRENT, "lemons", 1), null);
  assert.equal(ProduceOrder.moveProduceDeal(CURRENT, "missing", -1), null);
  assert.equal(ProduceOrder.moveProduceDeal(CURRENT, "apples", 2), null);
  assert.deepEqual(ids(ProduceOrder.moveProduceDeal(CURRENT, "carrots", -1)), [
    "kale",
    "carrots",
    "apples",
    "lemons",
  ]);
  assert.deepEqual(ids(ProduceOrder.moveProduceDeal(CURRENT, "apples", 1)), [
    "kale",
    "carrots",
    "apples",
    "lemons",
  ]);
  assert.deepEqual(CURRENT, original);
});

test("a drag takes the target slot and keeps every deal", () => {
  const original = CURRENT.map((row) => ({ ...row }));
  assert.equal(ProduceOrder.reorderProduceDeal(CURRENT, "kale", "kale"), null);
  assert.equal(ProduceOrder.reorderProduceDeal(CURRENT, "missing", "apples"), null);
  assert.deepEqual(ids(ProduceOrder.reorderProduceDeal(CURRENT, "kale", "carrots")), [
    "apples",
    "carrots",
    "kale",
    "lemons",
  ]);
  assert.deepEqual(ids(ProduceOrder.reorderProduceDeal(CURRENT, "lemons", "apples")), [
    "kale",
    "lemons",
    "apples",
    "carrots",
  ]);
  assert.deepEqual(CURRENT, original);
});

test("a move's saved order reproduces the new sequence from a document-id snapshot", () => {
  const moved = ProduceOrder.moveProduceDeal(CURRENT, "lemons", -1);
  const saved = ProduceOrder.withSequentialOrder(moved);
  assert.deepEqual(
    saved.map((row) => row.order),
    [0, 1, 2, 3]
  );
  assert.equal(CURRENT[0].order, undefined);
  const byId = {};
  saved.forEach((row) => {
    byId[row.id] = row.order;
  });
  const snapshot = CURRENT.map((row) => ({ ...row, order: byId[row.id] })).sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(snapshot)), ids(moved));
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(saved)), ids(moved));
});

test("a drag's saved order reproduces the new sequence", () => {
  const moved = ProduceOrder.reorderProduceDeal(CURRENT, "carrots", "kale");
  const saved = ProduceOrder.withSequentialOrder(moved);
  const byId = {};
  saved.forEach((row) => {
    byId[row.id] = row.order;
  });
  const snapshot = [deal("lemons"), deal("apples"), deal("kale"), deal("carrots")].map(
    (row) => ({ ...row, order: byId[row.id] })
  );
  assert.deepEqual(ids(moved), ["carrots", "kale", "apples", "lemons"]);
  assert.deepEqual(ids(ProduceOrder.orderProduceDeals(snapshot)), ids(moved));
});

test("the produce ad editor saves order on the deal documents masters already write", () => {
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const start = rules.indexOf("match /produce/{id}");
  assert.ok(start > 0);
  const line = rules.slice(start, rules.indexOf("\n", start));
  assert.equal(
    line.trim(),
    "match /produce/{id}          { allow read: if signedIn(); allow write: if isMaster(); }"
  );
  assert.equal(line.includes("hasOnly"), false);
  assert.equal(line.includes("order"), false);

  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const bind = app.slice(
    app.indexOf('bindRecordCollection("produce"'),
    app.indexOf('bindRecordCollection("customBarBoxes"')
  );
  assert.match(bind, /ProduceOrder\.orderProduceDeals\(arr\)/);

  const render = app.slice(
    app.indexOf("function renderProduceList"),
    app.indexOf("async function attemptLogin")
  );
  assert.match(render, /produce-admin-row/);
  assert.match(render, /class="produce-drag-handle"/);
  assert.match(render, /onpointerdown="produceDragStart\(event\)"/);
  assert.match(render, /class="btn small outline produce-move-up"/);
  assert.match(render, /class="btn small outline produce-move-down"/);
  assert.match(render, /moveProduceDeal\(this\.closest\('\.produce-admin-row'\)\.dataset\.produceId,-1\)/);
  assert.match(render, /moveProduceDeal\(this\.closest\('\.produce-admin-row'\)\.dataset\.produceId,1\)/);
  assert.match(render, /title="Move up"/);
  assert.match(render, /title="Move down"/);
  assert.match(render, /i === 0 \? "disabled" : ""/);
  assert.match(render, /i === deals\.length - 1 \? "disabled" : ""/);
  assert.match(render, /editProduceDeal\('\$\{\s*p\.id\s*\}'\)/);
  const handleAt = render.indexOf("produce-drag-handle");
  assert.ok(handleAt > 0);
  assert.match(render.slice(handleAt - 220, handleAt), /editable\s*\?/);

  const admin = app.slice(
    app.indexOf("function produceAdminHTML"),
    app.indexOf("function uploadProduceImage")
  );
  assert.match(admin, /produce-order-note/);
  assert.match(admin, /id="produce-admin-list"/);

  const apply = app.slice(
    app.indexOf("function applyProduceOrder"),
    app.indexOf("function moveProduceDeal(")
  );
  assert.match(apply, /ProduceOrder\.withSequentialOrder\(next\)/);
  assert.match(apply, /collection\("produce"\)/);
  assert.match(apply, /\{ order: item\.order \}/);
  assert.match(apply, /\{ merge: true \}/);
  assert.match(apply, /renderProduceList\("produce-list", false\)/);

  const move = app.slice(
    app.indexOf("function moveProduceDeal("),
    app.indexOf("function moveProduceDealTo")
  );
  assert.match(move, /ProduceOrder\.moveProduceDeal/);

  const drop = app.slice(
    app.indexOf("function moveProduceDealTo"),
    app.indexOf("function produceDragStart")
  );
  assert.match(drop, /ProduceOrder\.reorderProduceDeal/);

  const drag = app.slice(
    app.indexOf("function produceDragStart"),
    app.indexOf("function matchesEmployeeSearch")
  );
  assert.match(drag, /setPointerCapture/);
  assert.match(drag, /pointermove/);
  assert.match(drag, /pointerup/);
  assert.match(drag, /pointercancel/);
  assert.match(drag, /produce-drag-handle/);

  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /produce-order\.js\?v=1/);
  assert.match(html, /app\.js\?v=90/);
  const orderSrc = html.indexOf("produce-order.js");
  const appSrc = html.indexOf("app.js?v=90");
  assert.ok(orderSrc > 0 && appSrc > orderSrc);
});
