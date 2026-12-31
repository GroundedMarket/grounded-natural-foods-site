const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

const root = __dirname;

test("Print Schedule calls window.print on that click and fits a portrait page", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const fn = app.slice(app.indexOf("function printSchedule("), app.indexOf("function applyTypical("));
  assert.match(fn, /window\.print\(\)/);
  assert.equal(fn.includes("Schedule Ready to Print"), false);
  assert.equal(fn.includes(".focus("), false);
  assert.equal(fn.includes("window.open("), false);
  assert.match(fn, /fitPrintedSchedule\(container\)/);
  assert.match(fn, /class="print-scale"/);
  assert.match(fn, /scheduleIsAppleTouch\(\)/);
  assert.match(fn, /openPrintPreview\(container\)/);
  assert.match(fn, /weekBoxHTML\(weekKey, monday, true\)/);
  assert.match(app, /function closePrintSchedule/);
  assert.match(app, /onclick="window\.print\(\);"/);
  assert.match(app, /onclick="closePrintSchedule\(\);"/);
  assert.match(app, /Back to Schedule/);
  assert.match(app, /onclick="printSchedule\(\);"/);
  assert.match(app, /placeClosureLanes\(\)/);
  assert.match(app, /MacIntel/);
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /@page schedule-sheet/);
  assert.match(css, /size:\s*letter portrait/);
  assert.match(css, /width:7\.8in/);
  assert.match(app, /PRINT_PAGE_WIDTH = 7\.8 \* 96/);
  assert.match(app, /PRINT_PAGE_HEIGHT = 10\.3 \* 96/);
  assert.match(css, /body\.printing-schedule\{/);
  assert.match(css, /visibility:hidden !important/);
  assert.match(css, /print-color-adjust:exact/);
  assert.match(css, /#print-schedule-container \.sched-hours-label/);
  assert.match(css, /#print-schedule-container \.sched-keyholder/);
  assert.match(css, /#print-schedule-container\.print-preview-open/);
  assert.match(css, /\.print-toolbar\{/);
  assert.equal(css.includes("border-right:1px solid #555"), false);
  assert.equal(css.includes("#print-schedule-container .sched-cell{ background:#fff !important; }"), false);
  assert.equal(
    css.includes("body.printing-schedule > *:not(#print-schedule-container){ display:none"),
    false
  );
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /app\.js\?v=99/);
  assert.match(html, /styles\.css\?v=60/);
});
