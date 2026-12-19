/* Saturday kitchen ordering for the Weekly Deli.
   The store is in Jasper, so "today" is America/Indiana/Vincennes,
   even when the customer's phone is in another time zone.
   On Saturday the kitchen only has Grab & Go. Paninis, Nutrition Bowls,
   soups, and the Custom Bar are made to order Monday through Friday. */
var DeliSaturday = (function () {
  var ZONE = "America/Indiana/Vincennes";
  var MENU_NOTE =
    "Saturdays: Grab & Go only · no Paninis or Nutrition Bowls";
  var NOTICE =
    "On Saturdays we only have Grab & Go. Paninis and Nutrition Bowls aren't available to order today — they'll be back on Monday. You can still order sandwiches, wraps, salads, and sides.";
  var WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function storeParts(now) {
    var date = now instanceof Date ? now : new Date();
    var parts = {};
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .forEach(function (part) {
        parts[part.type] = part.value;
      });
    var hour = Number(parts.hour);
    if (hour === 24) hour = 0;
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: hour,
      minute: Number(parts.minute),
      dow: WEEKDAYS[parts.weekday],
      iso:
        parts.year +
        "-" +
        parts.month +
        "-" +
        parts.day,
    };
  }

  // Local Date whose getters match the store clock, so existing
  // getDay()/getHours() checks follow Jasper time.
  function wallClock(now) {
    var parts = storeParts(now);
    return new Date(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      0,
      0
    );
  }

  function isSaturday(now) {
    return storeParts(now).dow === 6;
  }

  function todayISO(now) {
    return storeParts(now).iso;
  }

  function normalizeTitle(title) {
    return String(title || "")
      .toLowerCase()
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isGrabAndGoTitle(title) {
    var t = normalizeTitle(title);
    if (!t) return false;
    if (/\bgrab\s*(?:&|and)?\s*go\b/.test(t)) return true;
    return (
      t === "sandwiches" ||
      t === "wraps" ||
      t === "salads" ||
      t === "side salads"
    );
  }

  function isRestrictedBox(box) {
    if (!box) return true;
    if (box.followsPaniniRules) return true;
    return !isGrabAndGoTitle(box.title);
  }

  function isRestrictedLine(line) {
    if (!line) return false;
    switch (line.kind) {
      case "coffee":
      case "meatcheese":
        return false;
      case "custom":
      case "soup":
        return true;
      case "menu":
        if (line.followsPaniniRules) return true;
        return !isGrabAndGoTitle(line.boxTitle);
      default:
        return true;
    }
  }

  function cartHasRestrictedItems(cart) {
    return (Array.isArray(cart) ? cart : []).some(isRestrictedLine);
  }

  function saturdayOrderMessage(cart, now) {
    if (!isSaturday(now)) return "";
    if (!cartHasRestrictedItems(cart)) return "";
    return NOTICE;
  }

  return {
    ZONE: ZONE,
    MENU_NOTE: MENU_NOTE,
    NOTICE: NOTICE,
    storeParts: storeParts,
    wallClock: wallClock,
    isSaturday: isSaturday,
    todayISO: todayISO,
    isGrabAndGoTitle: isGrabAndGoTitle,
    isRestrictedBox: isRestrictedBox,
    isRestrictedLine: isRestrictedLine,
    cartHasRestrictedItems: cartHasRestrictedItems,
    saturdayOrderMessage: saturdayOrderMessage,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = DeliSaturday;
}
