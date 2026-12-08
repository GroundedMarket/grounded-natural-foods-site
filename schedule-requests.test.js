const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");
const SR = require("./schedule-requests.js");

const root = __dirname;

test("a request's week is the Monday of each date, and Sunday stays with that week", () => {
  assert.equal(SR.weekKeyForISO("2026-12-07"), "2026-12-07");
  assert.equal(SR.weekKeyForISO("2026-12-06"), "2026-11-30");
  assert.equal(SR.weekKeyForISO("2026-12-13"), "2026-12-07");
  assert.equal(SR.weekKeyForISO("2027-01-01"), "2026-12-28");
  assert.equal(SR.weekKeyForISO("2026-01-01"), "2025-12-29");
  assert.equal(SR.weekKeyForISO(""), "");
  assert.equal(SR.weekKeyForISO("2026-02-31"), "");
});

test("a time-off range lists every Monday it touches, up to 7 weeks", () => {
  assert.deepEqual(SR.rangeWeeks("2026-12-11", "2026-12-15").weeks, [
    "2026-12-07",
    "2026-12-14",
  ]);
  const seven = SR.rangeWeeks("2026-12-07", "2027-01-24");
  assert.equal(seven.tooLong, false);
  assert.equal(seven.weeks.length, 7);
  assert.equal(seven.weeks[0], "2026-12-07");
  assert.equal(seven.weeks[6], "2027-01-18");
  assert.equal(SR.rangeWeeks("2026-12-07", "2027-01-25").tooLong, true);
  assert.deepEqual(SR.rangeWeeks("2026-12-09", "").weeks, ["2026-12-07"]);
  assert.equal(SR.rangeWeeks("", "2026-12-09").invalid, true);
});

test("employees are blocked only for weeks that are already published", () => {
  const published = ["2026-12-07"];
  assert.equal(
    SR.lateTimeOffMessage("2026-12-09", "2026-12-09", published, "2026-12-07"),
    SR.THIS_WEEK_MESSAGE
  );
  assert.equal(
    SR.lateTimeOffMessage("2026-12-13", "2026-12-13", published, "2026-12-07"),
    SR.THIS_WEEK_MESSAGE
  );
  assert.equal(
    SR.lateTimeOffMessage("2026-12-16", "2026-12-18", published, "2026-12-07"),
    ""
  );
  assert.equal(
    SR.lateTimeOffMessage("2026-12-16", "2026-12-18", ["2026-12-14"], "2026-12-07"),
    "The schedule for Dec 14 – Dec 20 has been published; talk to Christy directly."
  );
  assert.equal(
    SR.lateTimeOffMessage("2026-12-11", "2026-12-15", ["2026-12-07", "2026-12-14"], "2026-12-20"),
    "The schedule for Dec 7 – Dec 13 and Dec 14 – Dec 20 has been published; talk to Christy directly."
  );
  assert.equal(
    SR.lateTimeOffMessage("2026-12-07", "2027-02-01", [], "2026-12-07"),
    SR.LONG_RANGE_MESSAGE
  );
  assert.equal(SR.lateTimeOffMessage("", "", published, "2026-12-07"), "");
});

test("submitted time is Eastern wall time, and a missing stamp stays unknown", () => {
  const instant = "2026-12-07T18:57:00.000Z";
  assert.equal(SR.formatSubmitted(instant), "Submitted Dec 7, 1:57 PM");
  assert.equal(SR.formatSubmitted(new Date(instant)), "Submitted Dec 7, 1:57 PM");
  assert.equal(
    SR.formatSubmitted({ seconds: Math.floor(Date.parse(instant) / 1000), nanoseconds: 0 }),
    "Submitted Dec 7, 1:57 PM"
  );
  assert.equal(
    SR.formatSubmitted({ toMillis: () => Date.parse(instant) }),
    "Submitted Dec 7, 1:57 PM"
  );
  assert.equal(SR.formatSubmitted(new Date("2026-07-07T17:57:00.000Z")), "Submitted Jul 7, 1:57 PM");
  assert.equal(SR.formatSubmitted(null), "Submitted: unknown");
  assert.equal(SR.formatSubmitted(""), "Submitted: unknown");
  assert.equal(SR.formatSubmitted("not-a-date"), "Submitted: unknown");
});

test("a request is after publish only when its stamp is later than a week it touches", () => {
  const publishedAt = { "2026-12-07": "2026-12-08T14:00:00.000Z" };
  const late = {
    startDate: "2026-12-09",
    endDate: "2026-12-09",
    submittedAt: "2026-12-08T15:00:00.000Z",
  };
  assert.equal(SR.isAfterPublish(late, publishedAt), true);
  assert.equal(
    SR.isAfterPublish(
      Object.assign({}, late, { submittedAt: "2026-12-08T14:00:00.000Z" }),
      publishedAt
    ),
    false
  );
  assert.equal(
    SR.isAfterPublish(
      { startDate: "2026-12-09", endDate: "2026-12-09", createdAt: late.submittedAt },
      publishedAt
    ),
    true
  );
  assert.equal(
    SR.isAfterPublish(
      { startDate: "2026-12-14", endDate: "2026-12-14", submittedAt: late.submittedAt },
      publishedAt
    ),
    false
  );
  assert.equal(
    SR.isAfterPublish({ startDate: "2026-12-09", endDate: "2026-12-09" }, publishedAt),
    false
  );
  assert.equal(SR.isAfterPublish(late, { "2026-12-07": null }), false);
  assert.equal(
    SR.isAfterPublish(
      { startDate: "2026-12-13", endDate: "2026-12-13", submittedAt: late.submittedAt },
      publishedAt
    ),
    true
  );
});

test("the schedule page stamps requests, shows them, and blocks published weeks", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const flow = app.slice(
    app.indexOf("function timeOffLateBlockMessage("),
    app.indexOf("function respondRequest(")
  );
  const submit = flow.slice(flow.indexOf("function submitTimeOff("));
  assert.match(submit, /timeOffLateBlockMessage\(startDate, endDate\)/);
  assert.match(submit, /firebase\.firestore\.FieldValue\.serverTimestamp\(\)/);
  assert.match(submit, /weekKeys: ScheduleRequests\.rangeWeeks\(startDate, endDate\)\.weeks/);
  assert.match(flow, /permission-denied/);
  const master = app.slice(
    app.indexOf("function submitMasterTimeOff("),
    app.indexOf("function addEmployeeFlow(")
  );
  assert.match(master, /firebase\.firestore\.FieldValue\.serverTimestamp\(\)/);
  assert.equal(master.includes("timeOffLateBlockMessage"), false);
  const publish = app.slice(
    app.indexOf("function toggleWeekPublished("),
    app.indexOf("function employeeShowsInWeek(")
  );
  assert.match(publish, /publishedAt: firebase\.firestore\.FieldValue\.serverTimestamp\(\)/);
  const edit = app.slice(
    app.indexOf("function saveTimeOffRequestEdit("),
    app.indexOf("function deleteTimeOffRequest(")
  );
  assert.match(edit, /submittedAt: r\.submittedAt/);
  const board = app.slice(app.indexOf("const pendingTimeOff"), app.indexOf("html += shiftSwapSectionHTML"));
  assert.match(board, /timeOffSubmittedHTML\(r\)/);
  assert.match(app, /ScheduleRequests\.formatSubmitted/);
  assert.match(app, /ScheduleRequests\.isAfterPublish/);
  assert.match(app, /After publish/);
  const listener = app.slice(
    app.indexOf("function bindRecordCollection"),
    app.indexOf("function bindOrdersCollection")
  );
  assert.match(listener, /_createTime: d\.createTime/);
  assert.match(app, /d\.publishedAt \|\| d\._createTime/);
  const form = app.slice(app.indexOf("function requestTimeOffFlow("), app.indexOf("function submitTimeOff("));
  assert.match(form, /refreshTimeOffLateNote\(\)/);
  assert.match(form, /id="to-late-note"/);
});

test("firestore rules reject employee time off on a published week and still let master write", () => {
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const block = rules.slice(rules.indexOf("function parseYmd("), rules.indexOf("match /shiftSwaps/"));
  assert.match(block, /allow create: if isMaster\(\);/);
  assert.match(block, /employeeTimeOffCreateOk\(\)/);
  assert.match(block, /data\.submittedAt == request\.time/);
  assert.match(block, /data\.weekKeys/);
  assert.match(block, /publishedWeeks\/\$\(keys\[0\]\)/);
  assert.match(block, /\(daysSinceEpoch\(t\) \+ 3\) % 7/);
  assert.match(block, /keys\.size\(\) <= 7/);
  [7, 14, 21, 28, 35, 42].forEach((days) => {
    assert.match(block, new RegExp("duration\\.value\\(" + days + ", 'd'\\)"));
  });
  assert.equal(block.includes("duration.value(49, 'd')"), false);
  assert.match(block, /allow update: if isMaster\(\);/);
  assert.equal(block.includes("function digit"), false);
  assert.equal(block.includes("match /shiftSwaps/"), false);
  assert.equal(SR.MAX_TIME_OFF_WEEKS, 7);
});

test("the page loads the request helper before app.js", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /schedule-requests\.js\?v=1/);
  assert.match(html, /app\.js\?v=93/);
  assert.match(html, /styles\.css\?v=54/);
  const helper = html.indexOf("schedule-requests.js?v=1");
  const app = html.indexOf("app.js?v=93");
  assert.ok(helper > 0 && app > helper);
});
