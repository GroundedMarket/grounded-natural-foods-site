/* Expiration list identity. Each Firestore document is one entry, even
   when two entries have the same UPC and the same day. A stored `id`
   field must not replace the document id, or every copy looks like the
   same record and one delete removes all of them. */
var Expirations = (function () {
  function isCrossedOff(item) {
    return !!(item && (item.done || item.crossedOff));
  }

  function withDocumentId(docId, data) {
    var record = {};
    var source = data && typeof data === "object" ? data : {};
    Object.keys(source).forEach(function (key) {
      record[key] = source[key];
    });
    record.id = docId;
    return record;
  }

  function removeOne(items, id) {
    var list = Array.isArray(items) ? items.slice() : [];
    var index = -1;
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) {
        index = i;
        break;
      }
    }
    if (index < 0) return list;
    list.splice(index, 1);
    return list;
  }

  /* The day on screen lists that day's entries once. Past due is every
     other overdue day, so a past day is not also repeated above itself. */
  function sectionsForCategory(items, viewDate, today) {
    var overdue = [];
    var day = [];
    (items || []).forEach(function (item) {
      if (!item) return;
      if (item.date === viewDate) day.push(item);
      else if (item.date < today && !isCrossedOff(item)) overdue.push(item);
    });
    return { overdue: overdue, day: day };
  }

  return {
    isCrossedOff: isCrossedOff,
    withDocumentId: withDocumentId,
    removeOne: removeOne,
    sectionsForCategory: sectionsForCategory,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = Expirations;
}
