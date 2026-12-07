/* Time-off requests and the weekly schedule they land on.
   A schedule period is the Monday–Sunday week already used by the
   schedule grid (the publishedWeeks document id is that Monday).
   Sunday belongs to the week that started the previous Monday, including
   when the grid is hiding the Sunday column.
   A request belongs to every week its start/end dates touch. */
var ScheduleRequests = (function () {
  var MAX_TIME_OFF_WEEKS = 7;
  var ZONE = "America/Indiana/Vincennes";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var THIS_WEEK_MESSAGE =
    "The schedule for this week has been published; talk to Christy directly.";
  var LONG_RANGE_MESSAGE =
    "That request covers more than 7 weeks; talk to Christy directly.";

  function pad(n) {
    return n < 10 ? "0" + n : "" + n;
  }

  function utcMidnight(iso) {
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!parts) return null;
    var y = Number(parts[1]);
    var m = Number(parts[2]);
    var d = Number(parts[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var utc = Date.UTC(y, m - 1, d);
    var check = new Date(utc);
    if (
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      return null;
    }
    return utc;
  }

  function isoFromUTC(utc) {
    var date = new Date(utc);
    return (
      date.getUTCFullYear() +
      "-" +
      pad(date.getUTCMonth() + 1) +
      "-" +
      pad(date.getUTCDate())
    );
  }

  function addDaysISO(iso, n) {
    var utc = utcMidnight(iso);
    if (utc == null) return "";
    return isoFromUTC(utc + n * 86400000);
  }

  // 1970-01-01 was a Thursday. (days since epoch + 3) % 7 is 0 on Mondays.
  // The same formula is in firestore.rules (daysSinceMonday).
  function weekKeyForISO(iso) {
    var utc = utcMidnight(iso);
    if (utc == null) return "";
    var days = Math.round(utc / 86400000);
    var sinceMonday = (days + 3) % 7;
    return isoFromUTC(utc - sinceMonday * 86400000);
  }

  function rangeWeeks(startDate, endDate) {
    var start = startDate || "";
    var end = endDate || start;
    if (!start || utcMidnight(start) == null) {
      return { invalid: true, tooLong: false, weeks: [] };
    }
    if (!end) end = start;
    if (utcMidnight(end) == null) {
      return { invalid: true, tooLong: false, weeks: [] };
    }
    if (end < start) end = start;
    var first = weekKeyForISO(start);
    var last = weekKeyForISO(end);
    var index = Math.round((utcMidnight(last) - utcMidnight(first)) / (7 * 86400000));
    if (index > MAX_TIME_OFF_WEEKS - 1) {
      return { invalid: false, tooLong: true, weeks: [] };
    }
    var weeks = [];
    for (var i = 0; i <= index; i++) weeks.push(addDaysISO(first, i * 7));
    return { invalid: false, tooLong: false, weeks: weeks };
  }

  function formatMonthDay(iso) {
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!parts) return "";
    return MONTHS[Number(parts[2]) - 1] + " " + Number(parts[3]);
  }

  function weekSpanLabel(weekKey) {
    return formatMonthDay(weekKey) + " – " + formatMonthDay(addDaysISO(weekKey, 6));
  }

  function lateTimeOffMessage(startDate, endDate, publishedWeekIds, today) {
    var range = rangeWeeks(startDate, endDate);
    if (range.invalid) return "";
    if (range.tooLong) return LONG_RANGE_MESSAGE;
    var published = {};
    (publishedWeekIds || []).forEach(function (id) {
      published[id] = true;
    });
    var hits = range.weeks.filter(function (week) {
      return published[week];
    });
    if (!hits.length) return "";
    var current = today ? weekKeyForISO(today) : "";
    if (hits.length === 1 && current && hits[0] === current) return THIS_WEEK_MESSAGE;
    var labels = hits.map(weekSpanLabel);
    var list =
      labels.length === 1
        ? labels[0]
        : labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1];
    return "The schedule for " + list + " has been published; talk to Christy directly.";
  }

  function submittedMillis(value) {
    if (value == null || value === "") return null;
    if (typeof value.toMillis === "function") {
      var fromTimestamp = value.toMillis();
      return typeof fromTimestamp === "number" && !isNaN(fromTimestamp) ? fromTimestamp : null;
    }
    if (typeof value.toDate === "function") {
      var date = value.toDate();
      var fromDate = date && date.getTime();
      return typeof fromDate === "number" && !isNaN(fromDate) ? fromDate : null;
    }
    if (Object.prototype.toString.call(value) === "[object Date]") {
      var time = value.getTime();
      return isNaN(time) ? null : time;
    }
    if (typeof value === "number") return isNaN(value) ? null : value;
    if (typeof value === "string") {
      var parsed = Date.parse(value);
      return isNaN(parsed) ? null : parsed;
    }
    if (typeof value === "object" && typeof value.seconds === "number") {
      var nanos = typeof value.nanoseconds === "number" ? value.nanoseconds : 0;
      return value.seconds * 1000 + Math.floor(nanos / 1e6);
    }
    return null;
  }

  function formatSubmitted(value) {
    var ms = submittedMillis(value);
    if (ms == null) return "Submitted: unknown";
    var formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ms));
    formatted = formatted.replace(/\u202f/g, " ").replace(/\u00a0/g, " ");
    return "Submitted " + formatted;
  }

  function rangesOverlap(weekKey, startUtc, endUtc) {
    var weekUtc = utcMidnight(weekKey);
    if (weekUtc == null) return false;
    var weekEnd = weekUtc + 6 * 86400000;
    return weekUtc <= endUtc && weekEnd >= startUtc;
  }

  function isAfterPublish(request, publishedAtByWeek) {
    if (!request || !publishedAtByWeek) return false;
    var submitted = submittedMillis(request.submittedAt || request.createdAt);
    if (submitted == null) return false;
    var start = request.startDate || request.date || "";
    var end = request.endDate || request.date || request.startDate || start;
    if (end < start) end = start;
    var startUtc = utcMidnight(start);
    var endUtc = utcMidnight(end);
    if (startUtc == null || endUtc == null) return false;
    var keys = Object.keys(publishedAtByWeek);
    for (var i = 0; i < keys.length; i++) {
      if (!rangesOverlap(keys[i], startUtc, endUtc)) continue;
      var publishedMs = submittedMillis(publishedAtByWeek[keys[i]]);
      if (publishedMs != null && submitted > publishedMs) return true;
    }
    return false;
  }

  return {
    MAX_TIME_OFF_WEEKS: MAX_TIME_OFF_WEEKS,
    THIS_WEEK_MESSAGE: THIS_WEEK_MESSAGE,
    LONG_RANGE_MESSAGE: LONG_RANGE_MESSAGE,
    weekKeyForISO: weekKeyForISO,
    rangeWeeks: rangeWeeks,
    lateTimeOffMessage: lateTimeOffMessage,
    formatSubmitted: formatSubmitted,
    submittedMillis: submittedMillis,
    isAfterPublish: isAfterPublish,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = ScheduleRequests;
}
