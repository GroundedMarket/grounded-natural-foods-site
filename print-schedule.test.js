const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

const root = __dirname;

test("Print Schedule calls window.print on that click and fits a landscape page", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const fn = app.slice(app.indexOf("function printSchedule("), app.indexOf("function applyTypical("));
  assert.match(fn, /window\.print\(\)/);
  assert.equal(fn.includes("Schedule Ready to Print"), false);
  assert.equal(fn.includes(".focus("), false);
  assert.match(fn, /fitPrintedSchedule\(container\)/);
  assert.match(fn, /class="print-scale"/);
  assert.match(fn, /scheduleIsHomeScreen\(\)/);
  assert.match(app, /function printFromHomeScreen/);
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /@page schedule-sheet/);
  assert.match(css, /size:\s*letter landscape/);
  assert.match(css, /body\.printing-schedule\{ page:schedule-sheet/);
  assert.match(css, /visibility:hidden !important/);
  assert.match(css, /border-right:1px solid #555/);
  assert.match(css, /border-bottom:1px solid #555/);
  assert.match(css, /print-shade/);
  assert.equal(
    css.includes("body.printing-schedule > *:not(#print-schedule-container){ display:none"),
    false
  );
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /app\.js\?v=94/);
  assert.match(html, /styles\.css\?v=55/);
});
