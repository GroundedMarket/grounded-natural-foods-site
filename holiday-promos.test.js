const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("public homepage has no Christmas ham or turkey promo", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.equal(html.includes('class="ham-banner"'), false);
  assert.equal(html.includes("christmas-hams-banner.webp"), false);
  assert.equal(html.includes('id="turkey-banner"'), false);
  assert.equal(html.includes('href="reserve-turkey.html"'), false);
  assert.equal(html.includes("Reserve Your Christmas Turkey"), false);
  assert.equal(html.includes("christmas-turkey-banner.webp"), false);
  assert.match(html, /turkey-catalog\.js/);
  assert.match(html, /turkey-portal\.js/);
  assert.match(html, /Saturdays: Grab &amp; Go only/);
  assert.match(html, /Produce Deals/);
});

test("public turkey reservation page is closed and cannot submit", () => {
  const html = fs.readFileSync("reserve-turkey.html", "utf8");
  assert.match(html, /Reservations closed/);
  assert.equal(html.includes("reserve-form"), false);
  assert.equal(html.includes('src="reserve-turkey.js'), false);
  assert.equal(html.includes("firebase"), false);
  assert.equal(html.includes("Tap a weight to reserve it"), false);
  const js = fs.readFileSync("reserve-turkey.js", "utf8");
  assert.match(js, /const PUBLIC_TURKEY_RESERVATIONS_OPEN = false;/);
  assert.match(js, /showClosedPublicTurkeyReservations/);
});

test("staff Turkeys tab code path is still wired", () => {
  const app = fs.readFileSync("app.js", "utf8");
  const portal = fs.readFileSync("turkey-portal.js", "utf8");
  assert.match(app, /ensureTurkeyPortal/);
  assert.match(app, /canSeeTurkeys/);
  assert.match(app, /case "Turkeys":/);
  assert.match(app, /turkeysTabHTML\(\)/);
  assert.match(portal, /function canSeeTurkeys/);
  assert.match(portal, /turkeyInventory/);
  assert.match(portal, /turkeyReservations/);
  const index = fs.readFileSync("index.html", "utf8");
  assert.match(index, /src="turkey-catalog\.js/);
  assert.match(index, /src="turkey-portal\.js/);
});
