const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ProduceOrder = require("./produce-order.js");
const ProduceSeason = require("./produce-season.js");

const root = __dirname;

test("only a boolean true is in season", () => {
  assert.equal(ProduceSeason.isInSeason({ id: "kale", inSeason: true }), true);
  assert.equal(ProduceSeason.isInSeason({ id: "kale", inSeason: false }), false);
  assert.equal(ProduceSeason.isInSeason({ id: "kale" }), false);
  assert.equal(ProduceSeason.isInSeason({ id: "kale", inSeason: null }), false);
  assert.equal(ProduceSeason.isInSeason({ id: "kale", inSeason: "true" }), false);
  assert.equal(ProduceSeason.isInSeason({ id: "kale", inSeason: 1 }), false);
  assert.equal(ProduceSeason.isInSeason(null), false);
  assert.equal(ProduceSeason.isInSeason(undefined), false);
});

test("reordering keeps the in-season flag on that deal", () => {
  const deals = [
    { id: "kale", name: "kale", inSeason: true },
    { id: "apples", name: "apples" },
    { id: "carrots", name: "carrots", inSeason: false },
  ];
  const moved = ProduceOrder.moveProduceDeal(deals, "kale", 1);
  const saved = ProduceOrder.withSequentialOrder(moved);
  assert.equal(deals[0].inSeason, true);
  assert.equal(deals[0].order, undefined);
  const byId = {};
  saved.forEach((row) => {
    byId[row.id] = row;
  });
  const snapshot = ["carrots", "apples", "kale"].map((id) => ({ ...byId[id] }));
  const ordered = ProduceOrder.orderProduceDeals(snapshot);
  assert.deepEqual(
    ordered.map((deal) => deal.id),
    ["apples", "kale", "carrots"]
  );
  assert.deepEqual(ordered.map((deal) => ProduceSeason.isInSeason(deal)), [
    false,
    true,
    false,
  ]);
});

test("the in-season box is saved on the produce deal and the stamp follows that flag", () => {
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const start = rules.indexOf("match /produce/{id}");
  assert.ok(start > 0);
  const line = rules.slice(start, rules.indexOf("\n", start));
  assert.equal(
    line.trim(),
    "match /produce/{id}          { allow read: if signedIn(); allow write: if isMaster(); }"
  );
  assert.equal(line.includes("hasOnly"), false);
  assert.equal(line.includes("inSeason"), false);

  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const render = app.slice(
    app.indexOf("function renderProduceList"),
    app.indexOf("async function attemptLogin")
  );
  assert.match(render, /ProduceSeason\.isInSeason\(p\)/);
  assert.match(render, /class="produce-in-season"/);
  assert.match(
    render,
    /toggleProduceInSeason\(this\.closest\('\.produce-admin-row'\)\.dataset\.produceId, this\.checked\)/
  );
  assert.match(render, /!editable && inSeason/);
  assert.match(render, /class="ledger-season ledger-stampin"/);
  assert.match(render, /In<br>season/);

  const add = app.slice(app.indexOf("function addProduceFlow"), app.indexOf("async function saveProduce"));
  assert.match(add, /id="pd-in-season"/);
  const save = app.slice(app.indexOf("async function saveProduce"), app.indexOf("function editProduceDeal"));
  assert.match(save, /inSeason: document\.getElementById\("pd-in-season"\)\.checked/);

  const edit = app.slice(app.indexOf("function editProduceDeal"), app.indexOf("async function updateProduce"));
  assert.match(edit, /id="pd-in-season"/);
  assert.match(edit, /ProduceSeason\.isInSeason\(p\)/);
  const update = app.slice(app.indexOf("async function updateProduce"), app.indexOf("function toggleProduceInSeason"));
  assert.match(update, /p\.inSeason = document\.getElementById\("pd-in-season"\)\.checked/);
  assert.match(update, /inSeason: p\.inSeason/);

  const toggle = app.slice(
    app.indexOf("function toggleProduceInSeason"),
    app.indexOf("function deleteProduceDeal")
  );
  assert.match(toggle, /collection\("produce"\)/);
  assert.match(toggle, /\{ inSeason: p\.inSeason \}/);
  assert.match(toggle, /\{ merge: true \}/);
  assert.match(toggle, /renderProduceList\("produce-list", false\)/);

  const motion = fs.readFileSync(path.join(root, "ledger-motion.js"), "utf8");
  assert.equal(motion.includes("i % 2"), false);
  assert.equal(motion.includes("In<br>season"), false);
  assert.match(motion, /ledger-stampin/);

  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /produce-season\.js\?v=1/);
  assert.match(html, /app\.js\?v=91/);
  assert.match(html, /ledger-motion\.js\?v=3/);
  const seasonSrc = html.indexOf("produce-season.js");
  const appSrc = html.indexOf("app.js?v=91");
  assert.ok(seasonSrc > 0 && appSrc > seasonSrc);
});
